/** Each person is told about their own work only. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
const { handle } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { sha256 } = await import("./security.ts");
const run = randomUUID().slice(0, 8), who: Record<string, string> = {};
const day = (n = 0) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
let quote = "", bill = "";

async function call(method: string, path: string, role: string, body?: object) {
  const res = await handle(new Request(`http://x/api/${path}`, { method, headers: { cookie: who[role] }, body: body && JSON.stringify(body) }));
  return { status: res.status, data: await res.json() };
}
const kinds = async (role: string) => ((await call("GET", "notices", role)).data.items as { kind: string }[]).map((n) => n.kind).sort();

before(async () => {
  const signIn = async (id: string) => { const token = randomUUID(); await sql`select session_start(${sha256(token)}, ${id})`; return `machineos_session=${token}`; };
  const [{ id: boss }] = await sql`select create_workspace('N', 'Boss', ${`n-${run}@x.test`}, 'x.x') as id`;
  who.admin = await signIn(boss);
  const tenant_id = (await call("GET", "auth/me", "admin")).data.tenant_id, ids: Record<string, string> = {};
  await tenantDb(tenant_id, async (tx) => {
    for (const role of ["sales", "service", "marketing", "accounts"]) ids[role] = (await tx`insert into users ${tx({ tenant_id, name: role, role, email: `${role}n-${run}@x.test`, password_hash: "x.x" })} returning id`)[0].id;
    const mine = (await tx`insert into customers ${tx({ tenant_id, name: "Mine", owner_id: ids.sales, source: "Website" })} returning id`)[0].id;
    const other = (await tx`insert into customers ${tx({ tenant_id, name: "Not theirs", owner_id: boss })} returning id`)[0].id;
    for (const customer_id of [mine, other]) await tx`insert into messages ${tx({ tenant_id, customer_id, direction: "in", kind: "text", body: "Price?", status: "received" })}`;
    await tx`insert into tasks ${tx({ tenant_id, title: "Repair", assignee_id: ids.service, created_by: boss, due_on: day(-2) })}`;
    quote = mine;
  });
  for (const role in ids) who[role] = await signIn(ids[role]);
  assert.equal((await call("PUT", "business", "admin", { legal_name: "N", address: "A", gstin: "", state_code: "24", bank: "", terms: "", min_margin: 10 })).status, 200);
  const made = await call("POST", "quotes", "sales", { customer_id: quote, export: false, notes: "", valid_until: "2099-01-01", lines: [{ product_id: null, name: "M", hsn: "", qty: 1, price: 100000, gst_pct: 0, discount_pct: 0 }] });
  quote = made.data.id;
  bill = (await call("POST", "bills", "accounts", { payee: "Power Co", category: "Rent and power", source: "", amount: 5000, gst: 0, bill_no: "7", billed_on: day(-3), due_on: day(1), paid_on: null })).data.id;
});
after(() => sql.end());

it("tells each role about its own work only", async () => {
  assert.deepEqual(await kinds("admin"), ["approval", "bill_due", "reply", "reply"]);
  assert.deepEqual(await kinds("sales"), ["reply"]);
  assert.deepEqual(await kinds("service"), ["task", "task_late"]);
  assert.deepEqual(await kinds("marketing"), ["lead"]);
  assert.deepEqual(await kinds("accounts"), ["bill_due"]);
});
it("follows a quotation from approval to payment by RTGS", async () => {
  assert.equal((await call("POST", `quotes/${quote}/approve`, "admin")).status, 200);
  assert.deepEqual(await kinds("sales"), ["approved", "reply"]);
  for (const status of ["sent", "accepted"]) assert.equal((await call("POST", `quotes/${quote}/status`, "sales", { status })).status, 200);
  assert.deepEqual(await kinds("accounts"), ["bill_due", "order"]);
  for (const [method, status] of [["RTGS", 200], ["Net banking", 200], ["Barter", 422]] as const) assert.equal((await call("POST", `quotes/${quote}/payments`, "accounts", { amount: 1000, paid_on: day(), method, note: "UTR 1" })).status, status);
  assert.deepEqual(await kinds("sales"), ["payment", "payment", "reply"]);
  assert.deepEqual(await kinds("accounts"), ["bill_due", "order"]); // not told about payments they entered
});
it("records how a bill was paid", async () => {
  assert.equal((await call("POST", `bills/${bill}/paid`, "accounts", { paid_on: day(), paid_by: "NEFT", paid_ref: "UTR 9" })).status, 200);
  const paid = (await call("GET", "bills", "accounts")).data[0];
  assert.deepEqual([paid.paid_by, paid.paid_ref], ["NEFT", "UTR 9"]);
  assert.deepEqual(await kinds("accounts"), ["order"]);
});
it("remembers what was seen and what is switched off", async () => {
  const { now, seen } = (await call("GET", "notices", "sales")).data;
  assert.ok(now > seen);
  await call("POST", "notices/seen", "sales", { at: now });
  assert.equal((await call("GET", "notices", "sales")).data.seen, now);
  assert.equal((await call("PUT", "notices/off", "sales", { off: ["payment", "approved"] })).status, 200);
  assert.deepEqual(await kinds("sales"), ["reply"]);
});
