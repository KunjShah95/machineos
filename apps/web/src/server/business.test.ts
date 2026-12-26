/** Quote to payment, and the rules that protect the books. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
const { handle } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { sha256 } = await import("./security.ts");
const run = randomUUID().slice(0, 8);
let tenant = "", boss = "", sales = "", service = "", stranger = "", customer = "", product = "", quote = "", invoice = "";
const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
async function call(who: string, method: string, path: string, body?: unknown) {
  const res = await handle(new Request(`http://x/api/${path}`, { method, headers: { cookie: `machineos_session=${who}` }, body: body === undefined ? undefined : JSON.stringify(body) }));
  return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text() };
}
const session = async (id: string) => { const t = randomUUID(); await sql`select session_start(${sha256(t)}, ${id})`; return t; };
const workspace = async (n: string) => (await sql`select create_workspace(${n}, ${n}, ${`${n}-${run}@x.test`}, 'unused.unused') as id`)[0].id as string;
const line = (x = {}) => ({ product_id: product, name: "Double needle", hsn: "8452", qty: 1, price: 100000_00, gst_pct: 18, discount_pct: 0, ...x });
const draft = (x = {}) => ({ customer_id: customer, export: false, lines: [line(x)], notes: "", valid_until: "2030-01-01" });
const pay = (amount: number, paid_on = day) => ({ amount, paid_on, method: "UPI", note: "" });

before(async () => {
  const id = await workspace("bossbiz");
  boss = await session(id);
  stranger = await session(await workspace("strangerbiz"));
  tenant = (await sql`select tenant_id from session_lookup(${sha256(boss)})`)[0].tenant_id;
  const hire = async (role: string) => session((await tenantDb(tenant, (tx) => tx`insert into users ${tx({ tenant_id: tenant, name: role, role, email: `${role}b-${run}@x.test`, password_hash: "unused.unused" })} returning id`))[0].id);
  sales = await hire("sales"); service = await hire("service");
  customer = (await call(sales, "POST", "customers", { name: "Meera" })).data.id;
  await call(boss, "POST", "products", [{ name: "Double needle", hsn: "8452", price: 100000_00, cost: 80000_00, gst_pct: 18 }]);
  product = (await call(boss, "GET", "products")).data[0].id;
});
after(() => sql.end());

it("keeps costs, money and other workspaces private", async () => {
  assert.equal("cost" in (await call(sales, "GET", "products")).data[0], false);
  for (const p of ["products", "quotes", "invoices", "bills", "accounts", "business", "marketing"]) assert.equal((await call(service, "GET", p)).status, 403, p);
  for (const p of ["invoices", "bills", "accounts", "accounts/csv", "business", "marketing"]) assert.equal((await call(sales, "GET", p)).status, 403, p);
  assert.equal((await call(stranger, "GET", "products")).data.length, 0);
  assert.equal((await call(stranger, "POST", "quotes", draft())).status, 404);
});
it("stops a low price until an admin approves, and again after a change", async () => {
  const details = { legal_name: "Test Machines", address: "Ahmedabad", gstin: "24AAACC1206D1ZM", state_code: "", bank: "", terms: "", min_margin: 15 };
  assert.equal((await call(boss, "PUT", "business", { ...details, gstin: "WRONG" })).status, 422);
  assert.equal((await call(boss, "PUT", "business", details)).status, 200);
  const made = await call(sales, "POST", "quotes", draft({ discount_pct: 10 }));
  quote = made.data.id;
  assert.match(made.data.number, /^QT\/\d\d-\d\d\/0001$/);
  const seen = JSON.stringify((await call(sales, "GET", `quotes/${quote}`)).data);
  assert.ok(!seen.includes('"cost"') && !seen.includes("min_margin"));
  assert.equal((await call(sales, "POST", `quotes/${quote}/status`, { status: "sent" })).status, 409);
  assert.equal((await call(sales, "POST", `quotes/${quote}/approve`)).status, 403);
  await call(boss, "POST", `quotes/${quote}/approve`);
  await call(sales, "PATCH", `quotes/${quote}`, draft({ discount_pct: 12 }));
  assert.equal((await call(sales, "POST", `quotes/${quote}/status`, { status: "sent" })).status, 409);
  await call(sales, "PATCH", `quotes/${quote}`, draft());
  assert.equal((await call(sales, "POST", `quotes/${quote}/status`, { status: "sent" })).status, 200);
  assert.equal((await call(sales, "PATCH", `quotes/${quote}`, draft())).status, 409);
});
it("invoices once, takes an advance, and never collects too much", async () => {
  assert.equal((await call(boss, "POST", `quotes/${quote}/payments`, pay(1))).status, 409);
  await call(sales, "POST", `quotes/${quote}/status`, { status: "accepted" });
  assert.equal((await call(sales, "POST", `quotes/${quote}/payments`, pay(1))).status, 403);
  assert.equal((await call(boss, "POST", `quotes/${quote}/payments`, pay(18000_00))).status, 200);
  assert.equal((await call(boss, "POST", `quotes/${quote}/invoice`, { due_days: 30 })).status, 422);
  await call(sales, "PATCH", `customers/${customer}/billing`, { address: "Pune", state_code: "27", source: "IndiaMART" });
  const both = await Promise.all([1, 2].map(() => call(boss, "POST", `quotes/${quote}/invoice`, { due_days: 30 })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  invoice = both.find((r) => r.status === 200)!.data.id;
  const i = (await call(boss, "GET", `invoices/${invoice}`)).data;
  assert.deepEqual([i.mode, i.total, i.paid, JSON.stringify(i).includes('"cost"')], ["inter", 118000_00, 18000_00, false]);
  const race = await Promise.all([1, 2].map(() => call(boss, "POST", `quotes/${quote}/payments`, pay(60000_00))));
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 422]);
  assert.equal((await call(boss, "POST", `invoices/${invoice}/cancel`, { reason: "Wrong" })).status, 409);
});
it("cancels without reusing the number", async () => {
  for (const p of (await call(boss, "GET", `quotes/${quote}/payments`)).data) assert.equal((await call(boss, "POST", `payments/${p.id}/void`)).status, 200);
  assert.equal((await call(boss, "POST", `invoices/${invoice}/cancel`, { reason: "Wrong" })).status, 200);
  assert.match((await call(boss, "POST", `quotes/${quote}/invoice`, { due_days: 0 })).data.number, /0002$/);
  await assert.rejects(tenantDb(tenant, (tx) => tx`update invoices set total = 1`), /permission denied/);
});
it("sums GST, protects the export, and locks a closed month", async () => {
  const bill = { payee: "=HYPERLINK(1)", category: "Marketing", source: "IndiaMART", amount: 11800, gst: 1800, bill_no: "A1", billed_on: day, due_on: null, paid_on: null };
  const { id } = (await call(boss, "POST", "bills", bill)).data;
  const a = (await call(boss, "GET", "accounts")).data;
  assert.deepEqual([a.sales, a.igst, a.cgst, a.input, a.missing.length], [100000_00, 18000_00, 0, 1800, 1]);
  const csv = (await call(boss, "GET", "accounts/csv")).data;
  assert.ok(csv.includes(`"'=HYPERLINK(1)"`) && csv.includes("Cancelled"));
  const m = (await call(boss, "GET", "marketing")).data.sources.find((s: { source: string }) => s.source === "IndiaMART");
  assert.deepEqual([m.people, m.won, m.orders, m.spent], [1, 1, 100000_00, 11800]);
  assert.equal((await call(boss, "POST", "accounts/close", { month: day.slice(0, 7) })).status, 422);
  assert.equal((await call(boss, "POST", "accounts/close", { month: "2026-01" })).status, 200);
  assert.equal((await call(boss, "POST", "bills", { ...bill, billed_on: "2026-01-31" })).status, 409);
  assert.equal((await call(boss, "POST", `bills/${id}/paid`, { paid_on: "2026-01-15" })).status, 409);
  assert.equal((await call(boss, "POST", `bills/${id}/paid`, { paid_on: "2099-01-01" })).status, 422);
});
