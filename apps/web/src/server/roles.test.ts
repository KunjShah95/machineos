/** Marketing and accounts see their own department only, and the admin's service screen. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
const { handle } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { sha256 } = await import("./security.ts");
const run = randomUUID().slice(0, 8);
const who: Record<string, string> = {};
let customer = "", accepted = "", sent = "";

async function call(method: string, path: string, role: string, body?: object) {
  const res = await handle(new Request(`http://x/api/${path}`, { method, headers: { cookie: who[role] }, body: body && JSON.stringify(body) }));
  return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : null };
}
before(async () => {
  const signIn = async (id: string) => { const token = randomUUID(); await sql`select session_start(${sha256(token)}, ${id})`; return `machineos_session=${token}`; };
  const [{ id: boss }] = await sql`select create_workspace('R', 'R', ${`r-${run}@x.test`}, 'x.x') as id`;
  who.admin = await signIn(boss);
  const tenant = (await call("GET", "auth/me", "admin")).data.tenant_id;
  await tenantDb(tenant, async (tx) => {
    for (const role of ["sales", "service", "marketing", "accounts"]) {
      const [u] = await tx`insert into users ${tx({ tenant_id: tenant, name: role, role, email: `${role}r-${run}@x.test`, password_hash: "x.x" })} returning id`;
      who[role] = u.id;
    }
    customer = (await tx`insert into customers ${tx({ tenant_id: tenant, name: "Buyer", owner_id: boss })} returning id`)[0].id;
    await tx`insert into tasks ${tx({ tenant_id: tenant, title: "Repair", customer_id: customer, assignee_id: who.service, created_by: boss })}`;
  });
  for (const role of ["sales", "service", "marketing", "accounts"]) who[role] = await signIn(who[role]);
  const make = async () => {
    const r = await call("POST", "quotes", "admin", { customer_id: customer, export: false, notes: "", valid_until: "2099-01-01", lines: [{ product_id: null, name: "Machine", hsn: "8452", qty: 1, price: 100000, gst_pct: 18, discount_pct: 0, cost: 0 }] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await call("POST", `quotes/${r.data.id}/approve`, "admin");
    assert.equal((await call("POST", `quotes/${r.data.id}/status`, "admin", { status: "sent" })).status, 200);
    return r.data.id;
  };
  [accepted, sent] = [await make(), await make()];
  assert.equal((await call("POST", `quotes/${accepted}/status`, "admin", { status: "accepted" })).status, 200);
});
after(() => sql.end());

it("gives each department its own pages and nothing else", async () => {
  const pages: Record<string, string[]> = {
    "invoices": ["admin", "accounts"], "bills": ["admin", "accounts"], "accounts?month=2026-12": ["admin", "accounts"],
    "marketing": ["admin", "marketing"], "quotes": ["admin", "sales", "accounts"], "products": ["admin", "sales"], "whatsapp": ["admin"],
  };
  for (const [path, allowed] of Object.entries(pages)) for (const role of Object.keys(who)) {
    assert.equal((await call("GET", path, role)).status, allowed.includes(role) ? 200 : 403, `${role} ${path}`);
  }
});
it("keeps customer chats and the pipeline away from marketing and accounts", async () => {
  for (const role of ["marketing", "accounts"]) {
    assert.deepEqual((await call("GET", "customers", role)).data, []);
    assert.equal((await call("GET", `customers/${customer}/messages`, role)).status, 404);
    assert.equal((await call("POST", `customers/${customer}/claim`, role)).status, 403);
    assert.equal((await call("PATCH", `customers/${customer}`, role, { name: "x" })).status, 403);
    assert.equal((await call("POST", "tasks", role, { title: "x", customer_id: customer })).status, 409);
    const o = (await call("GET", "overview?view=service", role)).data;
    assert.deepEqual([o.customers, o.waiting, o.stages, o.jobs, o.workload], [0, [], [], [], []]);
  }
});
it("shows accounts only accepted orders, without cost, and lets it bill but not sell", async () => {
  const { data } = await call("GET", "quotes", "accounts");
  assert.deepEqual(data.map((q: { id: string }) => q.id), [accepted]);
  assert.ok(!("cost" in data[0]));
  assert.equal((await call("GET", `quotes/${sent}`, "accounts")).status, 404);
  assert.equal((await call("POST", `quotes/${accepted}/status`, "accounts", { status: "sent" })).status, 403);
  assert.equal((await call("POST", `quotes/${accepted}/payments`, "marketing", {})).status, 403);
  assert.equal((await call("PATCH", `customers/${customer}/billing`, "accounts", { address: "Surat" })).status, 200);
  assert.equal((await call("PATCH", `customers/${customer}/billing`, "accounts", { source: "Website" })).status, 403);
  assert.equal((await call("PUT", "business", "accounts", {})).status, 403);
});
it("lets marketing set only where a customer came from", async () => {
  assert.equal((await call("PATCH", `customers/${customer}/billing`, "marketing", { source: "Website" })).status, 200);
  assert.equal((await call("PATCH", `customers/${customer}/billing`, "marketing", { address: "x" })).status, 403);
});
it("opens the whole service team's jobs for an admin only", async () => {
  assert.deepEqual((await call("GET", "overview?view=service", "admin")).data.jobs.map((j: { title: string }) => j.title), ["Repair"]);
  assert.deepEqual((await call("GET", "overview", "admin")).data.jobs, []);
  assert.deepEqual((await call("GET", "overview?view=service", "sales")).data.jobs, []);
});
