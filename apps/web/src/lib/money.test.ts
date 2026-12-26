import assert from "node:assert/strict";
import { it } from "node:test";
import { belowMargin, financialYear, GSTIN, lineGst, toPaise, totals, type Line } from "./money.ts";
const line = (x: Partial<Line> = {}): Line => ({ product_id: null, name: "Machine", hsn: "8452", qty: 1, price: 100_00, gst_pct: 18, discount_pct: 0, cost: 80_00, ...x });
it("adds discount and GST, and splits GST evenly", () => {
  assert.deepEqual(totals([line({ qty: 2, price: 1000_00, discount_pct: 5, cost: 700_00 })], false), { taxable: 1900_00, gst: 342_00, round_off: 0, total: 2242_00, cost: 1400_00 });
  for (let price = 1; price < 500; price++) assert.equal(lineGst(line({ price }), false) % 2, 0);
  assert.equal(totals([line()], true).gst, 0);
});
it("flags low margins and unknown costs only when a lowest margin is set", () => {
  assert.equal(belowMargin([line()], 20), false);
  assert.equal(belowMargin([line({ discount_pct: 1 })], 20), true);
  assert.equal(belowMargin([line({ cost: 0 })], 20), true);
  assert.equal(belowMargin([line({ cost: 0 })], 0), false);
});
it("reads years, rupees and GSTINs", () => {
  assert.equal(financialYear("2027-03-31"), "26-27");
  assert.equal(financialYear("2027-04-01"), "27-28");
  assert.equal(toPaise("₹1,85,000.50"), 18500050);
  assert.ok(GSTIN.test("24AAACC1206D1ZM") && !GSTIN.test("24AAACC1206D1XM"));
});
