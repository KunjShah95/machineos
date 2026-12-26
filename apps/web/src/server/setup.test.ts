/** Business type, switching parts off, and importing customers. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
const { handle } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { sha256 } = await import("./security.ts");
const { partOf, toggle } = await import("../lib/features.ts");
const run = randomUUID().slice(0, 8), who: Record<string, string> = {};
async function call(method: string, path: string, person: string, body?: object) {
  const res = await handle(new Request(`http://x/api/${path}`, { method, headers: { cookie: who[person] }, body: body && JSON.stringify(body) }));
  return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : null };
}
before(async () => {
  const signIn = async (id: string) => { const token = randomUUID(); await sql`select session_start(${sha256(token)}, ${id})`; return `machineos_session=${token}`; };
  for (const name of ["admin", "other"]) who[name] = await signIn((await sql`select create_workspace('S', 'S', ${`${name}-${run}@x.test`}, 'x.x') as id`)[0].id);
  const tenant_id = (await call("GET", "auth/me", "admin")).data.tenant_id;
  who.sales = await signIn((await tenantDb(tenant_id, (tx) => tx`insert into users ${tx({ tenant_id, name: "Sal", role: "sales", email: `sal-${run}@x.test`, password_hash: "x.x" })} returning id`))[0].id);
});
after(() => sql.end());

it("puts every route in the right part", () => {
  const want = { "quotes/:id/pdf": "quotes", products: "quotes", "quotes/:id/payments": "money", "quotes/:id/invoice": "money", "invoices/:id/send": "money", "accounts/csv": "money", "marketing/pdf": "marketing", "reminders/:id/send": "reminders", "attendance/month": "attendance", customers: undefined, "customers/:id/documents": "quotes", business: undefined, "whatsapp/templates/own": undefined };
  for (const [path, part] of Object.entries(want)) assert.equal(partOf(path), part, path);
  assert.deepEqual(toggle(["quotes", "money", "reminders"], "quotes", false), []);
  assert.deepEqual(toggle([], "money", true), ["quotes", "money"]);
});
it("switches parts off for this company only, and keeps their data", async () => {
  assert.equal((await call("POST", "bills", "admin", { payee: "P", category: "Other", source: "", amount: 100, gst: 0, bill_no: "", billed_on: "2026-01-01", due_on: "2026-01-02", paid_on: null })).status, 200);
  assert.equal((await call("PUT", "setup", "sales", { kind: "trader", parts: [] })).status, 403);
  assert.equal((await call("PUT", "setup", "admin", { kind: "trader", parts: ["money"] })).status, 422);
  assert.equal((await call("PUT", "setup", "admin", { kind: "trader", parts: ["quotes"] })).status, 200);
  const me = (await call("GET", "auth/me", "sales")).data;
  assert.deepEqual([me.kind, me.parts], ["trader", ["quotes"]]);
  for (const path of ["bills", "invoices", "accounts", "marketing", "reminders", "attendance"]) assert.equal((await call("GET", path, "admin")).status, 403, path);
  for (const path of ["quotes", "products", "customers", "tasks", "business"]) assert.equal((await call("GET", path, "admin")).status, 200, path);
  const notices = (await call("GET", "notices", "admin")).data;
  assert.ok(!notices.kinds.includes("bill_due") && !notices.items.length);
  assert.equal((await call("GET", "bills", "other")).status, 200);
  await call("PUT", "setup", "admin", { kind: "trader", parts: ["quotes", "money"] });
  assert.equal((await call("GET", "bills", "admin")).data.length, 1);
});
it("brings customers in from Excel without duplicates", async () => {
  const rows = [{ name: "Ravi", phone: "98250 12345", company: "R", city: "Surat", email: "" }, { name: "Ravi again", phone: "+91 98250-12345" }, { name: "No phone" }];
  assert.deepEqual((await call("POST", "customers/import", "sales", rows)).data, { added: 2, skipped: 1 });
  const mine = (await call("GET", "customers", "sales")).data as { name: string; phone: string }[];
  assert.equal(mine.find((c) => c.name === "Ravi")?.phone, "919825012345");
  assert.equal((await call("POST", "customers/import", "admin", [{ name: "Bad", phone: "12" }])).status, 422);
  assert.equal((await call("GET", "customers", "other")).data.length, 0);
});
