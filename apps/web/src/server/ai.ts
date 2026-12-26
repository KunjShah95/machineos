/** Asks an AI service to read something and answer in a fixed shape. It only ever reads: prices, approvals and sending stay with code and people. */
import { z } from "zod";
import { env } from "./env.ts";
import type { Ctx } from "./http.ts";
import { HttpError } from "./security.ts";
import type { Upload } from "./storage.ts";

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } } | { type: "file"; file: { filename: string; file_data: string } };
export const words = (text: string): Part => ({ type: "text", text });
/** A photo or a PDF. The file's own name stays here: it can hold a customer's name. */
export const paper = (f: Upload): Part => {
  const url = `data:${f.mime};base64,${f.data.toString("base64")}`;
  return f.mime === "application/pdf" ? { type: "file", file: { filename: "document.pdf", file_data: url } } : { type: "image_url", image_url: { url } };
};
/** OpenRouter only: use hosts that follow the answer's shape and don't keep what customers wrote. Other services refuse this field. */
const routing = new URL(env.aiUrl).hostname === "openrouter.ai" ? { provider: { require_parameters: true, data_collection: "deny" } } : {};

export async function askAi<T extends z.ZodType>({ user, db }: Pick<Ctx, "user" | "db">, task: string, shape: T, rules: string, parts: Part[]): Promise<z.infer<T>> {
  if (!env.aiKey) throw new HttpError(503, "AI reading isn't set up on this server yet.");
  const run = await db(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`ai:${user.tenant_id}`}))`; // so requests at the same moment can't pass the limit together
    const [{ n }] = await tx`select count(*)::int as n from ai_runs where at >= (now() at time zone 'Asia/Kolkata')::date::timestamp at time zone 'Asia/Kolkata'`;
    if (n >= env.aiDaily) throw new HttpError(429, "Your company has used today's AI reading. It starts again tomorrow.");
    return (await tx`insert into ai_runs ${tx({ tenant_id: user.tenant_id, user_id: user.id, task, model: env.aiModel })} returning id`)[0].id as string;
  });
  const began = Date.now();
  const schema: Record<string, unknown> = z.toJSONSchema(shape, { override: ({ jsonSchema }) => { delete jsonSchema.minimum; delete jsonSchema.maximum; } }); // Claude refuses limits; the answer is still checked against them below
  delete schema.$schema; // some services refuse keys they do not know
  const res = await fetch(`${env.aiUrl}/chat/completions`, {
    method: "POST", headers: { Authorization: `Bearer ${env.aiKey}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({ ...routing, model: env.aiModel, messages: [{ role: "system", content: rules }, { role: "user", content: parts }], response_format: { type: "json_schema", json_schema: { name: task, strict: true, schema } } }),
  }).catch(() => null);
  const answer = await res?.json().catch(() => null);
  let made: z.ZodSafeParseResult<z.infer<T>> | null = null;
  try { made = res?.ok ? shape.safeParse(JSON.parse(answer.choices[0].message.content)) : null; } catch { /* not JSON: handled below */ }
  await db((tx) => tx`update ai_runs set ok = ${!!made?.success}, ms = ${Date.now() - began}, tokens_in = ${answer?.usage?.prompt_tokens ?? null}, tokens_out = ${answer?.usage?.completion_tokens ?? null} where id = ${run}`);
  if (made?.success) return made.data;
  // The status only. An error body can repeat what the customer wrote.
  console.warn(`AI ${task} failed: ${res ? res.status : "no answer"}`);
  if (res?.ok) throw new HttpError(502, "The AI's answer couldn't be used. Try again, or fill it in yourself.");
  throw new HttpError(502, res?.status === 429 ? "The AI service is busy. Try again in a minute." : "The AI service didn't answer. Try again, or fill it in yourself.");
}
/** True when these words really are in the text, whatever the spacing or capitals. */
export const isIn = (text: string, piece: string) => {
  const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return flat(piece).length > 0 && flat(text).includes(flat(piece));
};
