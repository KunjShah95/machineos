/** Our own admin screen. Separate logins, separate cookie, and always a code from the phone. */
import { z } from "zod";
import { record } from "./activity.ts";
import { sql } from "./db.ts";
import { must, read } from "./http.ts";
import { HttpError, newToken, passwordOk, sha256, throttle, unseal } from "./security.ts";
import { supportSession } from "./accounts.ts";
import { matchingStep } from "./totp.ts";

const COOKIE = "machineos_owner";
const cookie = (value: string, age: number) => `${COOKIE}=${value}; Path=/api/owner; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
const tokenOf = (r: Request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(r.headers.get("cookie") ?? "")?.[1];
type Owner = { hash: string; name: string; request: Request; id: string };

const routes: Record<string, (o: Owner) => Promise<unknown>> = {
  "GET owner/me": async ({ name }) => ({ name }),
  "GET owner/companies": async ({ hash }) => sql`select *, paid_until::text from owner_companies(${hash})`,
  "GET owner/companies/:id": async ({ hash, id }) => (await sql`select owner_company(${hash}, ${id}) as c`)[0].c,
  "POST owner/companies/:id/sales": async ({ hash, id, request }) => {
    const b = await read(request, z.object({ amount: z.number().int().min(100).max(1e12), paid_until: z.iso.date(), note: z.string().trim().max(300) }));
    await sql`select owner_sale(${hash}, ${id}, ${b.amount}, ${b.paid_until}, ${b.note})`;
    return { ok: true };
  },
  "POST owner/sales/:id/void": async ({ hash, id }) => { must((await sql`select owner_sale_void(${hash}, ${id}) as ok`)[0].ok || undefined, "payment"); return { ok: true }; },
  "POST owner/companies/:id/open": async ({ hash, id, name }) => {
    const token = newToken();
    const [{ person }] = await sql`select owner_open(${hash}, ${sha256(token)}, ${id}) as person`;
    if (!person) throw new HttpError(403, "This company hasn't allowed support. Ask its admin to allow it in Settings, Help and buying.");
    await record({ id: person, tenant_id: id }, "support/open", { subject: `MachineOS support (${name})` });
    return supportSession(token);
  },
  "GET owner/errors": async ({ hash }) => sql`select * from owner_errors(${hash})`,
};

export async function handleOwner(request: Request, route: string, id: string): Promise<Response> {
  if (route === "POST owner/login") {
    const b = await read(request, z.object({ email: z.string().max(200), password: z.string().max(200), code: z.string().max(20) }));
    throttle("owner", 30);
    throttle(`owner:${b.email.toLowerCase()}`, 5);
    const [o] = await sql`select * from owner_login(${b.email})`;
    const right = await passwordOk(o?.password_hash, b.password);
    const step = right ? matchingStep(Buffer.from(unseal(o.totp), "base64"), b.code.replace(/\s/g, ""), Number(o.totp_step)) : 0;
    const token = newToken();
    // One message for all three, so a guesser can't tell which part was right.
    if (!step || !(await sql`select owner_start(${sha256(token)}, ${o.id}, ${step}) as ok`)[0].ok) throw new HttpError(401, "Email, password or code isn't right.");
    return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(token, 8 * 3600) } });
  }
  const token = tokenOf(request), hash = sha256(token ?? "");
  const [owner] = token ? await sql`select * from owner_find(${hash})` : [];
  if (!owner) throw new HttpError(401, "Sign in to continue.");
  if (route === "POST owner/logout") { await sql`select owner_end(${hash})`; return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie("", 0) } }); }
  if (!Object.hasOwn(routes, route)) throw new HttpError(404, "Not found.");
  const result = await routes[route]({ hash, name: owner.name, request, id });
  return result instanceof Response ? result : Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
