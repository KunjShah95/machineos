/** Direct sales, the fuller invoice, and credit notes. */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, it } from "node:test";
import { company, day } from "./testing.ts";
const { sql } = await import("./db.ts"), { beforeGst, placeOfSupply, totals } = await import("../lib/money.ts");
let c: Awaited<ReturnType<typeof company>>, tee = "", machine = "";
type Row = Record<string, never>;
const ok = async (who: string, method: string, url: string, body?: object) => { const r = await c.call(who, method, url, body); assert.equal(r.status, 200, `${method} ${url}: ${JSON.stringify(r.data)}`); return r.data; };
const fails = async (status: number, who: string, method: string, url: string, body?: object, says?: RegExp) => { const r = await c.call(who, method, url, body); assert.equal(r.status, status, `${method} ${url}: ${JSON.stringify(r.data)}`); if (says) assert.match(r.data.message, says); };
const have = async () => (await ok("admin", "GET", "stock/products")).find((p: Row) => p.id === tee).have;
const line = (x = {}) => ({ product_id: tee, name: "Oil bottle", hsn: "2710", unit: "Nos", qty: 1, price: 99900, gst_pct: 18, ...x });
const sale = (x = {}) => ({ channel: "Counter", lines: [line()], deliver: false, invoice: true, paid: { amount: 99900, method: "UPI" }, ...x });
const pdf = async (who: string, url: string, name: string) => { const r = await c.call(who, "GET", url); assert.equal(r.status, 200, JSON.stringify(r.data)); const b = Buffer.from(r.data); assert.equal(b.subarray(0, 4).toString(), "%PDF"); if (process.env.SAMPLES) writeFileSync(path.join(process.env.SAMPLES, `${name}.pdf`), b); };
const month = day(0).slice(0, 7);
before(async () => {
  c = await company("sales", "sales2", "accounts", "service");
  await ok("admin", "PUT", "business", { legal_name: "Sahyog Works", address: "GIDC, Vatva\nAhmedabad", gstin: "24AAACS1234K1Z9", state_code: "24", bank: "HDFC\nA/c 50100001234", terms: "Goods once sold are not taken back.", upi: "sahyog@hdfcbank", min_margin: 10, lut_no: "AD240326001234X" });
  await ok("admin", "POST", "products", [{ name: "Oil bottle", hsn: "2710", price: 84661, cost: 40000, gst_pct: 18, unit: "Nos" }, { name: "ST 100", hsn: "8452", price: 10000000, cost: 6000000, gst_pct: 18, unit: "Nos", about: "Double needle, 550 W servo motor" }]);
  const list = await ok("admin", "GET", "products");
  tee = list.find((p: Row) => p.name === "Oil bottle").id; machine = list.find((p: Row) => p.name === "ST 100").id;
  await ok("admin", "POST", `stock/products/${tee}/count`, { qty: 20 });
});
after(() => sql.end());

it("does the maths of price tags, rounding and the state of supply", () => {
  for (const [tag, qty] of [[99900, 1], [99900, 500], [19900, 37], [100, 1000]]) { const t = totals([{ product_id: null, name: "", hsn: "", qty, price: beforeGst(tag, 18), gst_pct: 18, discount_pct: 0 }], false); assert.ok(Math.abs(t.total - tag * qty) <= 2, `${tag} x ${qty}: ${t.total}`); }
  const l = [{ product_id: null, name: "", hsn: "", qty: 2.5, price: 33333, gst_pct: 18, discount_pct: 0 }];
  const t = totals(l, false, [{ name: "Freight", amount: 50000, gst_pct: 18, hsn: "" }], true);
  assert.equal(t.total % 100, 0);
  assert.equal(t.taxable + t.gst + t.round_off, t.total);
  const ship = { name: "", address: "", city: "", state_code: "27", gstin: "", phone: "" }, seller = { state_code: "24" };
  assert.equal(placeOfSupply(seller, { gstin: "24ABCDE1234F1Z5", state_code: "24" }, ship), "24"); // a registered buyer: their own state
  assert.equal(placeOfSupply(seller, { gstin: "", state_code: "24" }, ship), "27");                 // anyone else: where it is delivered
  assert.equal(placeOfSupply(seller, { gstin: "", state_code: "" }, null), "24");
});
it("sells over the counter in one step", async () => {
  await fails(403, "service", "POST", "sales", sale());
  const s = await ok("sales", "POST", "sales", sale());
  assert.match(s.number, /^SO\/\d\d-\d\d\/0001$/); assert.match(s.invoice, /^INV\//);
  const row = (await ok("sales", "GET", "sales"))[0];
  assert.deepEqual([row.total, row.paid, row.customer, row.order_id], [99900, 99900, "Walk-in customer", null]);
  assert.equal(await have(), 19);
  await pdf("sales", `sales/${s.id}/pdf`, "counter-sale");
  await fails(403, "sales", "GET", `invoices/${row.invoice_id}/pdf`);
  await ok("sales", "POST", "sales", sale());
  assert.equal((await ok("admin", "GET", "customers?q=Walk-in")).length, 1);
  assert.ok(!(await ok("admin", "GET", "quotes")).some((q: Row) => q.id === s.id)); // not among quotations
  await fails(409, "sales", "POST", "sales", sale({ lines: [line({ qty: 19 })], paid: null }), /Only 18/);
  await fails(403, "sales", "POST", "sales", sale({ lines: [line({ price: 45000 })], paid: null }), /lowest margin/);
  await fails(422, "sales", "POST", "sales", sale({ lines: [line({ product_id: machine, name: "ST 100", price: 11800000 })], paid: null }), /address/); // from 50,000 the address is needed
  assert.equal(await have(), 18); // nothing half done
  const last = await Promise.all([1, 2].map(() => c.call("sales", "POST", "sales", sale({ lines: [line({ qty: 10 })], paid: null }))));
  assert.deepEqual(last.map((r) => r.status).sort(), [200, 409]);
});
it("delivers a web sale through the order screens, and undoes one", async () => {
  await ok("admin", "POST", `stock/products/${tee}/count`, { qty: 20 });
  const buyer = { name: "Ravi", phone: `98${String(Date.now()).slice(-8)}`, address: "4 MG Road", city: "Pune", state_code: "27" };
  const s = await ok("sales", "POST", "sales", sale({ channel: "Website", ref: "W-1", buyer, deliver: true, paid: null, lines: [line({ qty: 2 })] }));
  await fails(409, "sales", "POST", "sales", sale({ channel: "Website", ref: "W-1", buyer, paid: null }), /already/);
  const row = (await ok("sales", "GET", "sales")).find((x: Row) => x.id === s.id);
  assert.equal(row.stage, "ready");
  const load = (await ok("sales", "POST", `orders/${row.order_id}/dispatches`)).id;
  await ok("sales", "POST", `dispatches/${load}/items`, { line: 0, qty: 2 });
  await ok("sales", "POST", `dispatches/${load}/out`, { transporter: "Delhivery" });
  assert.equal(await have(), 18); // taken once, when it was sold
  assert.equal((await ok("accounts", "GET", `invoices/${row.invoice_id}`)).mode, "inter"); // Pune is in Maharashtra
  await fails(409, "sales", "POST", `sales/${s.id}/cancel`, { reason: "x" }, /credit note/);
  const plain = await ok("sales", "POST", "sales", sale({ invoice: false, paid: null, deliver: true }));
  await fails(409, "sales", "POST", `quotes/${plain.id}/status`, { status: "sent" });
  await ok("sales", "POST", `sales/${plain.id}/cancel`, { reason: "Changed their mind" });
  assert.equal(await have(), 18);
  await fails(409, "sales", "POST", `sales/${plain.id}/cancel`, { reason: "x" });
});
it("brings in marketplace orders once", async () => {
  const row = (ref: string, x = {}) => ({ ref, name: "Amit", phone: "", address: "", city: "Delhi", state: "Delhi", product: "oil bottle", qty: 1, price: 99900, paid: true, ...x });
  await fails(403, "sales", "POST", "sales/import", { channel: "Amazon", invoice: false, rows: [row("A1")] });
  await fails(422, "admin", "POST", "sales/import", { channel: "Amazon", invoice: false, rows: [row("A1", { product: "Nothing" })] }, /price list/);
  await fails(422, "admin", "POST", "sales/import", { channel: "Amazon", invoice: false, rows: [row("A1", { state: "Dilli" })] }, /A1/);
  assert.deepEqual(await ok("admin", "POST", "sales/import", { channel: "Amazon", invoice: true, rows: [row("A1"), row("A1", { qty: 2 }), row("A2")] }), { added: 2, skipped: 0 });
  assert.deepEqual(await ok("admin", "POST", "sales/import", { channel: "Amazon", invoice: true, rows: [row("A2"), row("A3", { qty: 30 })] }), { added: 1, skipped: 1 });
  const a1 = (await ok("admin", "GET", "sales")).find((s: Row) => s.channel_ref === "A1");
  assert.deepEqual([a1.total, a1.paid, a1.items.length], [299700, 299700, 2]);
  assert.ok(await have() < 0); // sold more than there is, and it shows
});
it("prints everything a tax invoice needs, and takes back goods with a credit note", async () => {
  const customer = (await ok("sales", "POST", "customers", { name: "Meera Patel", company: "Narmada Packaging" })).id;
  await ok("sales", "PATCH", `customers/${customer}/billing`, { gstin: "24ABCDE1234F1Z5", address: "Plot 8, Sachin\nSurat 394230" });
  const quote = { customer_id: customer, export: false, round: true, notes: "Three phase supply needed.", valid_until: day(15), terms: { advance: 40, delivery_days: 45, warranty_months: 12 },
    lines: [{ product_id: machine, name: "ST 100", about: "Double needle, 550 W servo motor", hsn: "8452", unit: "Nos", qty: 3, price: 10000033, gst_pct: 18, discount_pct: 5 }, { product_id: null, name: "Thread", hsn: "5402", unit: "Kg", qty: 12.5, price: 33000, gst_pct: 12, discount_pct: 0 }],
    charges: [{ name: "Freight", amount: 850000, gst_pct: 18 }, { name: "Packing", amount: 125050, gst_pct: 18 }], ship_to: { name: "Narmada Unit 2", address: "MIDC, Tarapur", city: "Boisar", state_code: "27", gstin: "", phone: "" } };
  await fails(422, "sales", "POST", "quotes", { ...quote, lines: [{ ...quote.lines[0], unit: "Bundle" }] });
  await fails(422, "sales", "POST", "quotes", { ...quote, lines: [{ ...quote.lines[0], qty: 0 }] });
  const q = (await ok("admin", "POST", "quotes", quote)).id;
  await fails(409, "sales", "GET", `quotes/${q}/proforma/pdf`); // still a draft, and the thread has no cost
  await ok("admin", "POST", `quotes/${q}/approve`);
  for (const status of ["sent", "draft"]) await ok("sales", "POST", `quotes/${q}/status`, { status });
  await ok("admin", "PATCH", `quotes/${q}`, quote);
  await ok("admin", "POST", `quotes/${q}/approve`);
  await ok("sales", "POST", `quotes/${q}/status`, { status: "sent" });
  const seen = await ok("sales", "GET", `quotes/${q}`);
  assert.deepEqual([seen.revision, seen.total % 100, seen.taxable + seen.gst + seen.round_off], [1, 0, seen.total]);
  await pdf("sales", `quotes/${q}/pdf`, "quotation"); await pdf("sales", `quotes/${q}/proforma/pdf`, "proforma");
  await ok("sales", "PUT", `quotes/${q}/po`, { number: "PO-77", po_on: day(-1), total: null, terms: {}, lines: [{ at: 0, name: "ST100", qty: 3, price: 9500031 }, { at: 1, name: "Thread", qty: 12.5, price: 33000 }] });
  await ok("sales", "POST", `quotes/${q}/po/accept`);
  const id = (await ok("accounts", "POST", `quotes/${q}/invoice`, { due_days: 30 })).id;
  await ok("accounts", "PATCH", `invoices/${id}/transport`, { transporter: "VRL Logistics", vehicle_no: "gj05ab1234", lr_no: "LR 889", eway_no: "123456789012" });
  const i = await ok("accounts", "GET", `invoices/${id}`);
  assert.deepEqual([i.mode, i.place, i.details.po_no, i.transport.vehicle_no, i.charges.length, i.ship_to.city], ["intra", "24", "PO-77", "GJ05AB1234", 2, "Boisar"]); // registered in Gujarat, so CGST and SGST
  assert.ok(!JSON.stringify(i.lines).includes("cost"));
  await pdf("accounts", `invoices/${id}/pdf?copies=3`, "invoice");
  await ok("accounts", "POST", `quotes/${q}/payments`, { amount: i.total, paid_on: day(0), method: "NEFT", note: "" });

  const was = await ok("accounts", "GET", `accounts?month=${month}`), credit = (x: object) => c.call("accounts", "POST", `invoices/${id}/credits`, { reason: "One machine came back", items: [{ at: 0, qty: 1 }], ...x });
  assert.equal((await credit({ items: [{ at: 0, qty: 4 }] })).status, 422);
  assert.equal((await credit({ items: [{ at: 2, amount: 850001 + 10 }] })).status, 422);
  const n = (await credit({})).data;
  assert.match(n.number, /^CN\//);
  const note = (await ok("accounts", "GET", `invoices/${id}/credits`))[0];
  assert.deepEqual([note.taxable, note.gst, note.total % 100], [9500031, 2 * Math.round(9500031 * 0.09), 0]);
  await pdf("accounts", `credits/${n.id}/pdf`, "credit-note");
  const now = await ok("accounts", "GET", `accounts?month=${month}`);
  assert.deepEqual([was.sales - now.sales, was.cgst - now.cgst, was.sgst - now.sgst], [note.taxable, note.gst / 2, note.gst / 2]);
  await fails(422, "accounts", "POST", `credits/${n.id}/refund`, { amount: note.total + 1, on: day(0), method: "NEFT" });
  await ok("accounts", "POST", `credits/${n.id}/refund`, { amount: note.total, on: day(0), method: "NEFT" });
  await fails(422, "accounts", "POST", `credits/${n.id}/refund`, { amount: 1, on: day(0), method: "NEFT" });
  await fails(409, "accounts", "POST", `credits/${n.id}/cancel`);
  await fails(422, "accounts", "POST", `quotes/${q}/payments`, { amount: 1, paid_on: day(0), method: "NEFT", note: "" }); // settled
  // Everything else back: the notes then add up to exactly the invoice.
  assert.equal((await credit({ items: [{ at: 0, qty: 2 }, { at: 1, qty: 12.5 }, { at: 2, qty: 1 }, { at: 3, qty: 1 }] })).status, 200);
  const all = await ok("accounts", "GET", `invoices/${id}/credits`);
  assert.equal(all.reduce((s: number, x: { total: number }) => s + x.total, 0), i.total);
  assert.equal((await credit({ items: [{ at: 0, amount: 100 }] })).status, 422);
  await fails(409, "accounts", "POST", `invoices/${id}/cancel`, { reason: "x" });
  assert.equal(Buffer.from((await c.call("accounts", "GET", `accounts/xlsx?month=${month}`)).data).subarray(0, 2).toString(), "PK");
});
it("lowers what is still to pay when a price comes down", async () => {
  await ok("admin", "POST", `stock/products/${tee}/count`, { qty: 5 });
  const s = await ok("sales", "POST", "sales", sale({ paid: null })), row = (await ok("sales", "GET", "sales")).find((x: Row) => x.id === s.id);
  await ok("accounts", "POST", `invoices/${row.invoice_id}/credits`, { reason: "Scratched", items: [{ at: 0, amount: 10000 }] });
  await fails(422, "accounts", "POST", `quotes/${s.id}/payments`, { amount: 99900, paid_on: day(0), method: "Cash", note: "" });
  await ok("accounts", "POST", `quotes/${s.id}/payments`, { amount: 88100, paid_on: day(0), method: "Cash", note: "" });
  const back = await ok("sales", "POST", "sales", sale({ paid: null })), b = (await ok("sales", "GET", "sales")).find((x: Row) => x.id === back.id), n = await have();
  const note = await ok("accounts", "POST", `invoices/${b.invoice_id}/credits`, { reason: "Returned", restock: true, items: [{ at: 0, qty: 1 }] });
  assert.equal(await have(), n + 1);
  await ok("accounts", "POST", `credits/${note.id}/cancel`);
  assert.equal(await have(), n);
});
