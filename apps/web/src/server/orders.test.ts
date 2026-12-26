/** From purchase order to production: what is held back, what moves, and what leaves the store. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { company, day } from "./testing.ts";
const { sql } = await import("./db.ts"), { comparePo } = await import("../lib/po.ts"), { statusText } = await import("../lib/orders.ts");
let c: Awaited<ReturnType<typeof company>>, customer = "", product = "", steel = "";
const line = (x = {}) => ({ product_id: product || null, name: "ST 100", hsn: "8452", qty: 5, price: 100000, gst_pct: 18, discount_pct: 10, ...x });
const terms = { advance: 50, delivery_days: 45, warranty_months: 12, installation: "excluded" };
const po = (x = {}) => ({ number: "PO-7", po_on: day(-1), total: null, terms: {}, lines: [{ at: 0, name: "Machine ST100", qty: 5, price: 90000 }], ...x });
async function sentQuote(who = "sales") {
  const id = (await c.call(who, "POST", "quotes", { customer_id: customer, export: false, lines: [line()], notes: "", valid_until: day(10), terms })).data.id as string;
  assert.equal((await c.call(who, "POST", `quotes/${id}/status`, { status: "sent" })).status, 200);
  return id;
}
before(async () => {
  c = await company("sales", "sales2", "service", "accounts");
  customer = (await c.call("sales", "POST", "customers", { name: "Meera", phone: `9198${String(Date.now()).slice(-8)}` })).data.id;
  await c.call("admin", "POST", "products", [{ name: "ST 100", hsn: "8452", price: 100000, cost: 50000, gst_pct: 18 }]);
  product = (await c.call("admin", "GET", "products")).data[0].id;
});
after(() => sql.end());

it("compares a purchase order the way the plan says", () => {
  const quote = { lines: [line()], taxable: 450000, total: 531000, terms: terms as never };
  const levels = (p: object) => comparePo(quote, po(p) as never).rows.filter((r) => r.level !== "ok").map((r) => `${r.field}:${r.level}`);
  const plan = comparePo(quote, po({ terms: { advance: 30, delivery_days: 30, installation: "included", warranty_months: 18 } }) as never);
  assert.deepEqual([plan.level, plan.rows.filter((r) => r.level === "review").length], ["review", 4]);
  assert.deepEqual(levels({}), []);
  assert.deepEqual(levels({ total: 450000 }), []); // without GST
  assert.deepEqual(levels({ total: 531000 }), []); // with GST
  assert.deepEqual(levels({ total: 500000 }), ["Total:review"]);
  assert.deepEqual(levels({ terms: { delivery_days: 60 } }), []);          // more time is fine
  assert.deepEqual(levels({ terms: { freight: "included" } }), ["freight:review"]); // we never quoted freight
  assert.deepEqual(levels({ lines: [{ at: 0, name: "x", qty: 4, price: 90000 }] }), ["Quantity:block"]);
  assert.deepEqual(levels({ lines: [{ at: 0, name: "x", qty: 5, price: 90300 }] }), []);
  assert.deepEqual(levels({ lines: [{ at: 0, name: "x", qty: 5, price: 80000 }] }), ["Price:review"]);
  assert.deepEqual(levels({ lines: [{ at: null, name: "Other", qty: 5, price: 90000 }] }), ["Item:block", "Item:block"]);
});
it("holds an order whose purchase order doesn't match", async () => {
  const q = await sentQuote();
  assert.equal((await c.call("sales2", "PUT", `quotes/${q}/po`, po())).status, 404); // another salesperson's customer
  assert.equal((await c.call("sales", "PUT", `quotes/${q}/po`, po({ lines: [{ at: 0, name: "x", qty: 4, price: 90000 }] }))).data.level, "block");
  assert.equal((await c.call("admin", "POST", `quotes/${q}/po/accept`)).status, 409);
  assert.equal((await c.call("sales", "POST", `quotes/${q}/status`, { status: "accepted" })).status, 409); // no way round it
  assert.equal((await c.call("sales", "PUT", `quotes/${q}/po`, po({ terms: { advance: 30 } }))).data.level, "review");
  assert.ok((await c.call("admin", "GET", "notices")).data.items.some((n: { kind: string; id: string }) => n.kind === "po" && n.id === q));
  assert.equal((await c.call("sales", "POST", `quotes/${q}/po/accept`)).status, 403);
  const twice = await Promise.all([1, 2].map(() => c.call("admin", "POST", `quotes/${q}/po/accept`)));
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await c.call("sales", "PUT", `quotes/${q}/po`, po())).status, 409);
  const o = (await c.call("sales", "GET", "orders")).data.find((x: { quote_id: string }) => x.quote_id === q);
  assert.deepEqual([o.stage, o.promised_on, o.items], ["confirmed", day(45), [{ name: "ST 100", qty: 5, unit: "Nos" }]]);
  assert.ok(!("total" in o));
});
it("lets sales accept a match, and undo it only before production", async () => {
  const q = await sentQuote();
  await c.call("sales", "PUT", `quotes/${q}/po`, po());
  assert.equal((await c.call("sales", "POST", `quotes/${q}/po/accept`)).status, 200);
  assert.equal((await c.call("sales", "POST", `quotes/${q}/status`, { status: "sent" })).status, 200);
  assert.ok(!(await c.call("admin", "GET", "orders")).data.some((x: { quote_id: string }) => x.quote_id === q));
  assert.equal((await c.call("sales", "POST", `quotes/${q}/status`, { status: "accepted" })).status, 200);
  const o = (await c.call("sales", "GET", "orders")).data.find((x: { quote_id: string }) => x.quote_id === q);
  await c.call("sales", "POST", `orders/${o.id}/stage`, { stage: "making", was: "confirmed", tell: false });
  await c.call("sales", "POST", `orders/${o.id}/stage`, { stage: "material", was: "making", tell: false });
  assert.equal((await c.call("sales", "POST", `quotes/${q}/status`, { status: "sent" })).status, 409);
});
it("knows what orders need, and takes material once when production starts", async () => {
  await c.call("admin", "POST", "stock/materials", [{ name: "Steel", unit: "kg", min_level: 10, supplier: "Tata", supplier_phone: "9825012345", have: 100 }]);
  const steelNow = async () => (await c.call("accounts", "GET", "stock")).data.find((m: { name: string }) => m.name === "Steel");
  steel = (await steelNow()).id;
  assert.equal((await c.call("admin", "PUT", `stock/recipes/${product}`, [{ material_id: steel, qty: 2.5 }])).status, 200);
  const before = (await steelNow()).need; // the order from the earlier test still waits
  const q = await sentQuote();
  await c.call("sales", "POST", `quotes/${q}/status`, { status: "accepted" });
  assert.equal((await steelNow()).need - before, 12.5);
  const o = (await c.call("admin", "GET", "orders")).data.find((x: { quote_id: string }) => x.quote_id === q);
  const move = (stage: string, was: string) => c.call("admin", "POST", `orders/${o.id}/stage`, { stage, was, tell: false });
  const twice = await Promise.all([move("making", "confirmed"), move("making", "confirmed")]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409]);
  await move("material", "making"); await move("testing", "material");
  assert.deepEqual([(await steelNow()).have, (await steelNow()).need], [87.5, before]);
  assert.equal((await c.call("sales", "GET", "stock")).status, 403);
});
it("orders from a supplier and receives it once", async () => {
  const at = async () => (await c.call("admin", "GET", "stock")).data[0];
  await c.call("admin", "POST", `stock/materials/${steel}/move`, { why: "count", qty: 5 });
  assert.ok((await c.call("accounts", "GET", "notices")).data.items.some((n: { kind: string; who: string }) => n.kind === "stock" && n.who === "Steel"));
  const made = (await c.call("accounts", "POST", "stock/orders", { supplier: "Tata", phone: "9825012345", lines: [{ material_id: steel, qty: 40 }] })).data;
  assert.match(made.number, /^PUR\//);
  assert.deepEqual([(await at()).have, (await at()).coming], [5, 40]);
  const both = await Promise.all([1, 2].map(() => c.call("admin", "POST", `stock/orders/${made.id}/close`, { status: "received" })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual([(await at()).have, (await at()).coming], [45, 0]);
  const history = (await c.call("admin", "GET", `stock/materials/${steel}`)).data as { qty: number }[];
  assert.equal(history.reduce((n, h) => n + h.qty, 0), 45);
  await assert.rejects(c.db((tx) => tx`update stock_moves set qty = 1`), /permission denied/);
});
it("shows the public page nothing private", async () => {
  const o = (await c.call("admin", "GET", "orders")).data[0], { link } = (await c.call("admin", "GET", `orders/${o.id}`)).data;
  const token = new URL(link).searchParams.get("t");
  const page = await c.call("nobody", "GET", `public/track?t=${token}`);
  assert.deepEqual(Object.keys(page.data).sort(), ["company", "items", "lr_no", "number", "promised_on", "stage", "stage_at", "transporter"]);
  assert.ok(!JSON.stringify(page.data).match(/Meera|price|100000/));
  for (const t of ["", "0".repeat(64), "x' or 1=1"]) assert.equal((await c.call("nobody", "GET", `public/track?t=${encodeURIComponent(t)}`)).status, 404);
  assert.equal((await c.call("nobody", "GET", "orders")).status, 401);
});
it("keeps the move when the message can't be sent", async () => {
  const o = (await c.call("admin", "GET", "orders")).data.find((x: { stage: string }) => x.stage === "testing");
  const r = await c.call("admin", "POST", `orders/${o.id}/stage`, { stage: "ready", was: "testing", tell: true });
  assert.deepEqual([r.status, r.data.told], [200, false]);
  assert.match(r.data.problem, /Connect a WhatsApp number/);
  assert.equal((await c.call("service", "POST", `orders/${o.id}/stage`, { stage: "dispatched", was: "ready", tell: false })).status, 403);
  assert.equal(statusText({ stage: "making", promised_on: "2027-01-12" }, "en"), "In production, expected by 12 Jan 2027");
  assert.equal(statusText({ stage: "dispatched", promised_on: "2027-01-12", transporter: "VRL", lr_no: "55" }, "en"), "Dispatched, VRL, LR 55");
});
it("keeps companies apart", async () => {
  const other = await company();
  for (const path of ["orders", "stock", "stock/orders", "machines"]) assert.deepEqual((await other.call("admin", "GET", path)).data, []);
  assert.equal((await other.call("admin", "PUT", `stock/recipes/${product}`, [])).status, 404);
  assert.equal((await other.call("admin", "POST", "stock/orders", { supplier: "T", lines: [{ material_id: steel, qty: 1 }] })).status, 404);
});
