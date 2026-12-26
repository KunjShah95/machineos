/** Our admin screen: separate login, no company data without permission, and support that can only look. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
import postgres from "postgres";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
const { handle } = await import("./routes.ts");
const { sql } = await import("./db.ts");
const { hashPassword, seal } = await import("./security.ts");
const { codeAt, newSecret } = await import("./totp.ts");
const root = postgres("postgres://owner@127.0.0.1:5544/machineos_test", { max: 1 });
const run = randomUUID().slice(0, 8), email = `own-${run}@x.test`, secret = newSecret(), pass = "long-enough-1", company = `Co ${run}`;
async function call(method: string, path: string, cookie = "", body?: object) {
  const res = await handle(new Request(`http://x/api/${path}`, { method, headers: { cookie, ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body) }));
  return { status: res.status, data: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
let boss = "", owner = "", id = "";
before(async () => {
  await root`insert into owners ${root({ email, name: "Us", password_hash: await hashPassword(pass), totp: seal(secret.toString("base64")) })}`;
  boss = (await call("POST", "auth/signup", "", { company, name: "Boss", email: `boss-${run}@x.test`, password: pass })).cookie;
  id = (await call("GET", "auth/me", boss)).data.tenant_id;
});
after(async () => { await root`delete from owners where email = ${email}`; await root.end(); await sql.end(); });

it("signs in only with password and a fresh code, and never with a company login", async () => {
  const code = codeAt(secret, Math.floor(Date.now() / 30_000)), go = (x = {}) => call("POST", "owner/login", "", { email, password: pass, code, ...x });
  assert.equal((await go({ password: "wrong" })).status, 401);
  assert.equal((await go({ code: "000000" })).status, 401);
  const tries = await Promise.all([go(), go()]);
  assert.deepEqual(tries.map((t) => t.status).sort(), [200, 401]);
  owner = tries.find((t) => t.status === 200)!.cookie;
  for (const cookie of ["", boss, boss.replace("machineos_session", "machineos_owner")]) assert.equal((await call("GET", "owner/companies", cookie)).status, 401);
  assert.equal((await call("GET", "customers", owner)).status, 401);
  await assert.rejects(sql`select * from owner_companies('made up')`, /owner session needed/);
  for (const table of ["owners", "sales", "owner_log", "errors", "tokens"]) await assert.rejects(sql`select 1 from ${sql(table)}`, /permission denied/);
});
it("records a payment at the agreed price and can cancel it", async () => {
  const mine = async () => (await call("GET", "owner/companies", owner)).data.find((c: { id: string }) => c.id === id);
  assert.equal((await mine()).paid_until, null);
  assert.equal((await call("POST", `owner/companies/${id}/sales`, owner, { amount: 0, paid_until: "2099-01-01", note: "" })).status, 422);
  assert.equal((await call("POST", `owner/companies/${id}/sales`, owner, { amount: 499900, paid_until: "2099-01-01", note: "UPI 1" })).status, 200);
  assert.equal((await mine()).paid_until, "2099-01-01");
  const [sale] = (await call("GET", `owner/companies/${id}`, owner)).data.sales;
  assert.deepEqual([sale.amount, sale.note, sale.owner, sale.paid_until], [499900, "UPI 1", "Us", "2099-01-01"]);
  assert.equal((await call("POST", `owner/sales/${sale.id}/void`, owner)).status, 200);
  assert.equal((await call("POST", `owner/sales/${sale.id}/void`, owner)).status, 404);
  assert.equal((await mine()).paid_until, null);
});
it("opens a company only while its admin allows it, and only to look", async () => {
  const open = () => call("POST", `owner/companies/${id}/open`, owner);
  assert.equal((await open()).status, 403);
  assert.equal((await call("POST", "support", boss)).status, 200);
  const seen = (await open()).cookie;
  assert.equal((await call("GET", "auth/me", seen)).data.support, "Us");
  assert.equal((await call("GET", "customers", seen)).status, 200);
  for (const [method, path] of [["POST", "customers"], ["POST", "auth/password"], ["POST", "support"], ["PATCH", "auth/me"], ["DELETE", "setup/sample"]]) assert.equal((await call(method, path, seen, { name: "x" })).status, 403, path);
  assert.ok((await call("GET", "activity", boss)).data.some((a: { action: string; subject: string }) => a.action === "support/open" && a.subject.includes("Us")));
  assert.equal((await call("DELETE", "support", boss)).status, 200);
  assert.equal((await call("GET", "customers", seen)).status, 401);
  assert.equal((await open()).status, 403);
  assert.equal((await call("GET", "auth/me", boss)).status, 200);
});
it("lists errors, and signs out", async () => {
  await sql`select error_add(${`GET test-${run}`}, ${id}, 'Broken')`;
  assert.ok((await call("GET", "owner/errors", owner)).data.some((e: { route: string; times: number }) => e.route === `GET test-${run}` && e.times === 1));
  assert.equal((await call("POST", "owner/logout", owner)).status, 200);
  assert.equal((await call("GET", "owner/me", owner)).status, 401);
});
