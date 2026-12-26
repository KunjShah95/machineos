/** Shared by tests: a fresh company with one signed-in person per role, talking to the real routes. Needs `npm run db`. */
import { randomBytes, randomUUID } from "node:crypto";
process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY ||= randomBytes(32).toString("base64");
process.env.STORAGE_DIR ||= ".data/test-files";

export async function company(...roles: string[]) {
  const { handle } = await import("./routes.ts"), { sql, tenantDb } = await import("./db.ts"), { sha256 } = await import("./security.ts");
  const run = randomUUID().slice(0, 8), ids: Record<string, string> = {}, cookies: Record<string, string> = {};
  const signIn = async (who: string, id: string) => { const token = randomUUID(); await sql`select session_start(${sha256(token)}, ${id})`; ids[who] = id; cookies[who] = `machineos_session=${token}`; };
  await signIn("admin", (await sql`select create_workspace('Test Works', 'Boss', ${`boss-${run}@x.test`}, 'x.x') as id`)[0].id);
  const call = async (who: string, method: string, path: string, body?: object | FormData) => {
    const draft = new Request(`http://x/api/${path}`, { method, body: body instanceof FormData ? body : body && JSON.stringify(body) });
    const data = body ? Buffer.from(await draft.arrayBuffer()) : undefined; // a browser sends the length, so this does too
    const headers = { ...(cookies[who] && { cookie: cookies[who] }), ...(data && { "content-length": String(data.length), "content-type": body instanceof FormData ? draft.headers.get("content-type")! : "application/json" }) };
    const res = await handle(new Request(`http://x/api/${path}`, { method, headers, body: data }));
    return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : await res.arrayBuffer() };
  };
  const tenant = (await call("admin", "GET", "auth/me")).data.tenant_id as string;
  for (const role of roles) await signIn(role, (await tenantDb(tenant, (tx) => tx`insert into users ${tx({ tenant_id: tenant, name: role, role: role.replace(/\d$/, ""), email: `${role}-${run}@x.test`, password_hash: "x.x" })} returning id`))[0].id);
  return { call, tenant, ids, db: <T>(work: (tx: import("./db.ts").Tx) => Promise<T>) => tenantDb(tenant, work) };
}
export const day = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
