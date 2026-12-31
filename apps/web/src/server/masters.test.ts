/** Party, product and material masters. Needs `npm run db`. */
import assert from "node:assert/strict";
import { after, it } from "node:test";
import { company } from "./testing.ts";

const c = await company("sales", "accounts"), { sql } = await import("./db.ts");
after(() => sql.end());
const day = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const ok = async (who: string, method: string, path: string, body?: object) => { const r = await c.call(who, method, path, body); assert.equal(r.status, 200, `${path} ${JSON.stringify(r.data)}`); return r.data; };

it("keeps the whole party in one form, and takes the state from the GSTIN", async () => {
  const { id } = await ok("sales", "POST", "customers", { name: "Meera", company: "Test Fab", designation: "Purchase manager", address: "Plot 1", city: "Jaipur", state_code: "24", gstin: "08abcde1234f1z5", email: "m@x.test" });
  const [p] = (await ok("sales", "GET", "customers?q=Test Fab"));
  assert.deepEqual([p.id, p.designation, p.address, p.state_code, p.gstin], [id, "Purchase manager", "Plot 1", "08", "08ABCDE1234F1Z5"]);
  assert.equal((await c.call("sales", "PATCH", `customers/${id}`, { gstin: "123" })).status, 422);
});
it("starts a price on its date and keeps the old ones", async () => {
  const add = { name: "ST 502 HD", hsn: "8452", unit: "Pcs", category: "Woven sack", code: "ST 502 HD", price: 6200000, cost: 0, gst_pct: 5 };
  await ok("admin", "POST", "products", [{ ...add, price_from: day(-5) }]);
  const get = async () => (await ok("sales", "GET", "products"))[0], { id } = await get();
  await ok("admin", "PATCH", `products/${id}`, { price: 7000000, price_from: day(10) });
  let p = await get();
  assert.deepEqual([p.category, p.unit, p.price, p.price_from, p.next_price], ["Woven sack", "Pcs", 6200000, day(-5), { price: 7000000, from_on: day(10) }]);
  await ok("admin", "PATCH", `products/${id}`, { price: 6500000 }); // no date means today
  p = await get();
  assert.deepEqual([p.price, p.price_from, p.next_price.price], [6500000, day(0), 7000000]);
  assert.equal((await c.call("admin", "PATCH", `products/${id}`, { price: 1, price_from: day(-2) })).status, 422);
  await sql.begin(async (tx) => { await tx`select set_config('app.tenant_id', ${c.tenant}, true)`; await tx`update product_prices set from_on = from_on - 10 where product_id = ${id}`; }); // ten days later
  assert.equal((await get()).price, 7000000);
  assert.equal((await ok("admin", "GET", `products/${id}/prices`)).length, 3);
  assert.equal((await c.call("sales", "GET", `products/${id}/prices`)).status, 403);
});
it("gives each material an ID for its stage", async () => {
  const m = (name: string, x = {}) => ({ name, unit: "kg", min_level: 0, supplier: "", supplier_phone: "", ...x });
  await ok("admin", "POST", "stock/materials", [m("Steel"), m("Hand-typed", { code: "PK-0001", stage: "packing" }), m("Carton", { stage: "packing" }), m("Paint", { stage: "colour" })]);
  await ok("admin", "POST", "stock/materials", [m("Steel", { min_level: 5 })]); // saved again, same ID
  const all = await ok("accounts", "GET", "stock") as { name: string; code: string; stage: string }[];
  assert.deepEqual(all.map((x) => [x.name, x.code, x.stage]), [["Carton", "PK-0002", "packing"], ["Hand-typed", "PK-0001", "packing"], ["Paint", "CL-0001", "colour"], ["Steel", "RM-0001", "raw"]]);
  assert.equal((await c.call("admin", "POST", "stock/materials", [m("Other", { code: "rm-0001" })])).status, 409);
});
