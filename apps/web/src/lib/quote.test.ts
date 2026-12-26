import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateQuote, formatINR, type QuoteInput } from "./quote.ts";

const base: QuoteInput = {
  qty: 5, unitPrice: 18400000, unitCost: 13800000, discountPct: 0,
  destination: "domestic", installation: false, installPrice: 650000,
  installCost: 400000, gstPct: 18, minMarginPct: 18,
};

describe("calculateQuote", () => {
  it("adds 18% GST on a domestic order", () => {
    const r = calculateQuote(base);
    assert.equal(r.taxable, 92000000);
    assert.equal(r.gst, 16560000);
    assert.equal(r.total, 108560000);
    assert.ok(Math.abs(r.marginPct - 25) < 1e-9);
    assert.equal(r.status, "ok");
  });
  it("zero-rates an export order", () => {
    const r = calculateQuote({ ...base, destination: "export" });
    assert.equal(r.gst, 0);
    assert.equal(r.total, r.taxable);
  });
  it("taxes installation but does not discount it", () => {
    const r = calculateQuote({ ...base, installation: true, discountPct: 10 });
    assert.equal(r.taxable, 92000000 - 9200000 + 3250000);
  });
  it("blocks below the margin floor, and the shortfall exactly clears it", () => {
    const r = calculateQuote({ ...base, discountPct: 12 });
    assert.equal(r.status, "blocked");
    const cost = base.qty * base.unitCost;
    const fixed = r.taxable + r.shortfall;
    assert.ok((fixed - cost) / fixed >= 0.18);
    assert.ok((fixed - 1 - cost) / (fixed - 1) < 0.18);
  });
  it("formats with Indian digit grouping", () => {
    assert.equal(formatINR(108560000), "₹10,85,600");
  });
});
