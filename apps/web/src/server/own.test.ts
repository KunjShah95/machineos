/** Logo, document numbers, own names, extra fields and sample data. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
const { handle } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { sha256 } = await import("./security.ts");
const run = randomUUID().slice(0, 8), who: Record<string, string> = {};
async function call(method: string, path: string, person: string, body?: object) {
  const res = await handle(new Request(`http://x/api/${path}`, { method, headers: { cookie: who[person] }, body: body instanceof FormData ? body : body && JSON.stringify(body) }));
  return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}
before(async () => {
  const signIn = async (id: string) => { const token = randomUUID(); await sql`select session_start(${sha256(token)}, ${id})`; return `machineos_session=${token}`; };
  for (const name of ["admin", "other"]) who[name] = await signIn((await sql`select create_workspace('O', 'O', ${`own-${name}-${run}@x.test`}, 'x.x') as id`)[0].id);
  const tenant_id = (await call("GET", "auth/me", "admin")).data.tenant_id;
  who.sales = await signIn((await tenantDb(tenant_id, (tx) => tx`insert into users ${tx({ tenant_id, name: "Sal", role: "sales", email: `own-sal-${run}@x.test`, password_hash: "x.x" })} returning id`))[0].id);
});
after(() => sql.end());

const quote = async (customer_id: string) => (await call("POST", "quotes", "admin", { customer_id, export: false, notes: "", valid_until: "2099-01-01", lines: [{ product_id: null, name: "M", hsn: "", qty: 1, price: 100, gst_pct: 18, discount_pct: 0 }] })).data;
// A 1x1 JPEG.
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64");
const upload = (data: Buffer, type = "image/jpeg") => { const f = new FormData(); f.set("file", new File([new Uint8Array(data)], "logo.jpg", { type })); return f; };

it("prints the logo and refuses a broken one", async () => {
  const id = (await quote((await call("POST", "customers", "admin", { name: "C" })).data.id)).id;
  const before = (await call("GET", `quotes/${id}/pdf`, "admin")).data as Buffer;
  assert.equal((await call("POST", "business/logo", "sales", upload(jpeg))).status, 403);
  assert.equal((await call("POST", "business/logo", "admin", upload(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3])))).status, 415);
  assert.equal((await call("POST", "business/logo", "admin", upload(Buffer.from("\x89PNG....", "latin1"), "image/png"))).status, 415);
  assert.equal((await call("POST", "business/logo", "admin", upload(jpeg))).status, 200);
  assert.deepEqual((await call("GET", "business/logo", "admin")).data, jpeg);
  assert.equal((await call("GET", "business/logo", "other")).status, 404);
  const after = (await call("GET", `quotes/${id}/pdf`, "admin")).data as Buffer;
  assert.ok(!before.includes("/DCTDecode") && after.includes("/DCTDecode"));
  assert.equal((await call("DELETE", "business/logo", "admin")).status, 200);
  assert.equal((await call("GET", "business", "admin")).data.has_logo, false);
});
it("continues another program's numbers and never repeats one", async () => {
  const customer = (await call("POST", "customers", "admin", { name: "D" })).data.id;
  type Row = { kind: string; prefix: string; next: number };
  const rows = (await call("GET", "business/series", "admin")).data as Row[];
  const put = (change: Partial<Row>, person = "admin") => call("PUT", "business/series", person, rows.map((r) => r.kind === "QT" ? { ...r, ...change } : r));
  assert.equal((await put({}, "sales")).status, 403);
  assert.equal((await put({ prefix: "INV" })).status, 422);
  assert.equal((await put({ prefix: "TOOLONG" })).status, 422);
  assert.equal((await put({ next: 1 })).status, 409);
  assert.equal((await put({ prefix: "abc", next: 151 })).status, 200);
  assert.match((await quote(customer)).number, /^ABC\/\d\d-\d\d\/0151$/);
  assert.match((await quote(customer)).number, /0152$/);
  assert.equal((await put({ prefix: "ABC", next: 152 })).status, 409);
  assert.equal((await call("GET", "business/series", "other")).data[0].prefix, "QT");
});
it("keeps own names and extra fields inside the company", async () => {
  const names = { stages: { won: "Order received" }, fields: { customer: [{ key: "f1", label: "Machine model" }, { key: "f2", label: "Area" }], product: [] } };
  assert.equal((await call("PUT", "setup/names", "sales", names)).status, 403);
  assert.equal((await call("PUT", "setup/names", "admin", names)).status, 200);
  assert.deepEqual((await call("GET", "auth/me", "sales")).data.settings, names);
  assert.deepEqual((await call("GET", "auth/me", "other")).data.settings, {});
  const { id } = (await call("POST", "customers", "admin", { name: "E", extra: { f1: "DN-2" } })).data;
  assert.equal((await call("PATCH", `customers/${id}`, "admin", { extra: { f2: "GIDC" } })).status, 200);
  assert.equal((await call("PATCH", `customers/${id}`, "other", { extra: { f2: "x" } })).status, 404);
  assert.equal((await call("PATCH", `customers/${id}`, "admin", { extra: { "bad key": "x" } })).status, 422);
  assert.deepEqual((await call("GET", "customers?q=E", "admin")).data.find((c: { id: string }) => c.id === id).extra, { f1: "DN-2", f2: "GIDC" });
  assert.equal((await call("POST", "products", "admin", [{ name: "P", hsn: "", price: 1, cost: 0, gst_pct: 18, extra: { f3: "Red" } }])).status, 200);
  await call("POST", "products", "admin", [{ name: "P", hsn: "", price: 2, cost: 0, gst_pct: 18 }]);
  assert.deepEqual((await call("GET", "products", "admin")).data.map((p: { price: number; extra: object }) => [p.price, p.extra]), [[2, { f3: "Red" }]]);
});
it("adds sample data once and removes only that", async () => {
  type C = { id: string; name: string; phone: string | null };
  const own = (await call("GET", "customers", "admin")).data.length;
  assert.equal((await call("POST", "setup/sample", "sales")).status, 403);
  await Promise.all([call("POST", "setup/sample", "admin"), call("POST", "setup/sample", "admin")]);
  const made = ((await call("GET", "customers", "admin")).data as C[]).filter((c) => c.name.endsWith("(sample)"));
  assert.deepEqual([made.length, made.filter((c) => c.phone).length], [3, 0]);
  assert.equal((await call("POST", `customers/${made[0].id}/messages`, "admin", { body: "hi" })).status >= 400, true);
  await quote(made[0].id);
  assert.deepEqual((await call("DELETE", "setup/sample", "admin")).data, { kept: 1 });
  assert.equal((await call("GET", "customers", "admin")).data.length, own + 1);
  assert.equal((await call("GET", "tasks", "admin")).data.length, 0);
  assert.equal((await call("GET", "products", "admin")).data.length, 1);
  assert.equal((await call("GET", "setup/sample", "admin")).data.on, false);
});
