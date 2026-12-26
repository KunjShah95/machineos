/** A company's own WhatsApp templates: making them, fixing rejected ones, and sending ones that carry a picture or PDF. */
import { z } from "zod";
import { only } from "./access.ts";
import { env } from "./env.ts";
import { type Ctx, type Handler, read } from "./http.ts";
import { HttpError } from "./security.ts";
import { readUpload, type Upload } from "./storage.ts";
import { account, graph, uploadMedia } from "./whatsapp.ts";
import { bodyProblem, holes, langs, slug, stopOffers, type Lang } from "../lib/reminders.ts";
import { compose, reopen, type Component, type Draft } from "../lib/template-library.ts";

export type Remote = { id: string; name: string; language: string; status: string; category: string; rejected_reason?: string; components?: Component[] };
export async function remote(db: Ctx["db"]) {
  const wa = await db(account);
  const found = await graph("GET", `${wa.wabaId}/message_templates?fields=id,name,language,status,category,rejected_reason,components&limit=250`, wa.token);
  return { wa, list: (found.data ?? []) as Remote[] };
}

const label = z.string().trim().min(1).max(40);
const draft = z.object({
  category: z.enum(["UTILITY", "MARKETING"]), body: z.string().trim().min(1).max(1024),
  examples: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  footer: z.string().trim().max(60).refine((v) => !/[{}]/.test(v), "blanks can't be used here").default(""),
  media: z.enum(["IMAGE", "DOCUMENT"]).nullable().default(null),
  site: z.object({ label, url: z.url({ protocol: /^https?$/ }).max(2000) }).nullable().default(null),
  call: z.object({ label, phone: z.string().transform((v) => v.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^\+\d{8,15}$/, "start the phone number with + and the country code")) }).nullable().default(null),
});
const fresh = draft.extend({
  name: z.string().trim().max(60).transform(slug).refine((v) => v.length > 0 && !v.startsWith("machineos_"), "use a different name, in English letters"),
  language: z.enum(Object.keys(langs) as [Lang, ...Lang[]]),
});

/** A form that may carry a file: the fields arrive as JSON, beside it. */
async function withFile<T extends z.ZodType>(request: Request, schema: T): Promise<{ b: z.infer<T>; file?: Upload }> {
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) return { b: await read(request, schema) };
  const file = await readUpload(request.clone()); // also refuses anything too large
  const data = String((await request.formData()).get("data") ?? "");
  return { b: await read(new Request("http://form", { method: "POST", body: data }), schema), file };
}
/** WhatsApp shows only these as the top of a message. */
function fits(media: Draft["media"], file?: Upload): Upload | undefined {
  if (!media) return undefined;
  if (!file) throw new HttpError(422, media === "IMAGE" ? "Choose a picture." : "Choose a PDF.");
  if (media === "DOCUMENT" ? file.mime !== "application/pdf" : !["image/jpeg", "image/png"].includes(file.mime)) throw new HttpError(415, media === "IMAGE" ? "Choose a JPG or PNG picture." : "Choose a PDF.");
  if (media === "IMAGE" && file.data.length > 5 * 1024 * 1024) throw new HttpError(413, "WhatsApp takes pictures up to 5 MB. Choose a smaller one.");
  return file;
}
function check(d: Draft) {
  const wrong = bodyProblem(d.body);
  if (wrong) throw new HttpError(422, wrong);
  if (d.examples.length !== holes(d.body)) throw new HttpError(422, "Give an example for every blank.");
}
/** Meta reviews a sample file. It goes through Meta's upload service, which is separate from message attachments. */
async function sample(token: string, file: Upload): Promise<string> {
  const app = await graph("GET", "app?fields=id", token);
  const query = new URLSearchParams({ file_name: file.name, file_length: String(file.data.length), file_type: file.mime });
  const session = await graph("POST", `${app.id}/uploads?${query}`, token);
  const res = await fetch(`https://graph.facebook.com/${env.graphVersion}/${session.id}`, {
    method: "POST", headers: { Authorization: `OAuth ${token}`, file_offset: "0" }, body: new Uint8Array(file.data), signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  const handle = (await res?.json().catch(() => null))?.h;
  if (!handle) throw new HttpError(502, "WhatsApp didn't accept the file. Try again in a moment.");
  return handle;
}

type Deliver = (c: Ctx, kind: string, body: string, freeForm: boolean, content: (wa: { phoneNumberId: string; token: string }) => Promise<object> | object, file?: Upload) => Promise<{ id: string }>;
export const templateRoutes = (deliver: Deliver): Record<string, Handler> => ({
  /** Templates this workspace made itself, here or in Meta's WhatsApp Manager. */
  "GET whatsapp/templates/own": async ({ user, db }) => {
    only(user, "admin");
    const { list } = await remote(db);
    return list.filter((r) => !r.name.startsWith("machineos_")).map((r) => ({ id: r.id, name: r.name, language: r.language, status: r.status, reason: r.rejected_reason ?? null, ...reopen(r.category, r.components) }));
  },
  "POST whatsapp/templates": async ({ request, user, db }) => {
    only(user, "admin");
    const { b, file } = await withFile(request, fresh);
    check(b);
    const top = fits(b.media, file);
    const { wa, list } = await remote(db);
    if (list.some((r) => r.name === b.name && r.language === b.language)) throw new HttpError(409, "You already have a template with this name in this language.");
    const components = compose(b, stopOffers[b.language], top && await sample(wa.token, top));
    const made = await graph("POST", `${wa.wabaId}/message_templates`, wa.token, { name: b.name, language: b.language, category: b.category, components });
    return { status: made.status ?? "PENDING" };
  },
  /** Meta keeps the name and language, and replaces everything else. */
  "POST whatsapp/templates/fix": async ({ request, user, db }) => {
    only(user, "admin");
    const { b, file } = await withFile(request, draft.extend({ id: z.string().regex(/^\d{1,30}$/) }));
    check(b);
    const top = fits(b.media, file);
    const { wa, list } = await remote(db);
    const old = list.find((r) => r.id === b.id && !r.name.startsWith("machineos_"));
    if (!old) throw new HttpError(404, "This template doesn't exist any more.");
    if (old.status !== "REJECTED" && old.status !== "PAUSED") throw new HttpError(409, "Only a rejected or paused template can be fixed here.");
    const components = compose(b, stopOffers[old.language as Lang] ?? stopOffers.en, top && await sample(wa.token, top));
    await graph("POST", b.id, wa.token, { ...(b.category !== old.category && { category: b.category }), components });
    return { ok: true };
  },
  /** Approved templates that can be sent from a chat, with what each needs. */
  "GET whatsapp/templates/ready": async ({ user, db }) => {
    only(user, "admin", "sales", "service");
    const { list } = await remote(db);
    return list.flatMap((r) => {
      const header = r.components?.find((c) => c.type === "HEADER"), d = reopen(r.category, r.components);
      // Videos, locations, named blanks and links with blanks need inputs this screen doesn't have.
      const odd = (header && !d.media && (header.format !== "TEXT" || header.text?.includes("{{"))) || /\{\{\D/.test(d.body) || d.site?.url.includes("{{");
      return r.status !== "APPROVED" || odd ? [] : [{ name: r.name, language: r.language, body: d.body, media: d.media }];
    });
  },
  "POST customers/:id/template-file": async (c) => {
    const { b, file } = await withFile(c.request, z.object({
      name: z.string().regex(/^[a-z0-9_]{1,512}$/), language: z.string().max(15), body: z.string().trim().max(4096), media: z.enum(["IMAGE", "DOCUMENT"]),
      params: z.array(z.string().trim().min(1).max(1024)).max(20),
    }));
    const top = fits(b.media, file)!;
    const preview = b.body.replace(/\{\{(\d+)\}\}/g, (hole, n) => b.params[n - 1] ?? hole);
    return deliver(c, "template", preview || b.name, false, async (wa) => {
      const id = await uploadMedia(wa.phoneNumberId, wa.token, top);
      return { type: "template", template: { name: b.name, language: { code: b.language }, components: [
        { type: "header", parameters: [b.media === "IMAGE" ? { type: "image", image: { id } } : { type: "document", document: { id, filename: top.name } }] },
        ...(b.params.length ? [{ type: "body", parameters: b.params.map((text) => ({ type: "text", text })) }] : []),
      ] } };
    }, top);
  },
});
