/** The quotation layout. Needs no database. Set SAMPLES to a folder to keep the files, and LETTERHEAD to a JPEG to print it on them. */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";
import { totals, type Line } from "../lib/money.ts";
import { mergeTerms, quotePdf, validity, type Quote } from "./quote-pdf.ts";

const usual = "1) Price Based On : Ex-Works, Factory.\n2) Payment : 100% Advance Payment\n3) Delivery : As Early As Possible.\n4) Validity : 30 days.\n5) Packing : Normal corrugated packing charges included. Wooden box and pallet charges would be extra as actual if needed.\n6) Forwarding : Extra as actual.\n7) Installation : Extra as actual.";
const line = (name: string, about: string, hsn: string, price: number, gst_pct = 5, discount_pct = 0): Line => ({ product_id: null, name, about, hsn, unit: "Nos", qty: 2, price, gst_pct, discount_pct });
const lines = [
  line("SEWING MACHINE", "Code: ST 502 HD\nDOUBLE NEEDLE FOUR THREAD CHAIN STITCH SEWING MACHINE.", "84522900", 6200000, 5, 29),
  line("SEWING MACHINE STAND", "Code: STAND\nSPECIALLY DESIGNED STEEL PRESSED SEWING MACHINE STAND", "84529011", 390000),
  line("SEWING MACHINE TABLE", "Code: TABLE\nDOUBLE SIDE LAMINATED SEWING MACHINE TABLE", "84529011", 270000),
  line("MOTOR", "Code: 0.5 HP SINGLE PHASE MOTOR\n0.5 HP SINGLE PHASE ELECTRIC CLUTCH MOTOR.", "85015190", 800000, 18),
];
const quote = (x: Partial<Quote> = {}): Quote => {
  const { gst, total, round_off } = totals(x.lines ?? lines, false, x.charges);
  return {
    number: "QT/26-27/0036-R1", date: "2026-12-16", valid_until: "2027-01-15", ship: null, lines, charges: [], exporting: false, gst, total, round_off, notes: "",
    seller: { legal_name: "SAMPLE MACHINES CO.", address: "GIDC Estate, Vatva\nAhmedabad 382445", gstin: "24AAACS1234K1Z9", state_code: "24", bank: "SAMPLE BANK LTD.\nVATVA BRANCH\nA/C NO. 0000 1234\nIFSC : SMPL0000123", terms: usual, logo: process.env.LETTERHEAD ? readFileSync(process.env.LETTERHEAD) : null },
    buyer: { name: "", company: "SAMPLE TEX FAB", address: "PLOT 1, INDUSTRIAL AREA, JAIPUR - 303801, RAJASTHAN.", city: "JAIPUR", phone: "+91 90000 00000", gstin: "08ABCDE1234F1Z5", state_code: "08" },
    terms: [validity("2026-12-16", "2027-01-15")], ...x,
  };
};
const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type \/Page\b(?!s)/g)?.length;
const keep = (name: string, pdf: Buffer) => { if (process.env.SAMPLES) writeFileSync(path.join(process.env.SAMPLES, name), pdf); };

it("adds up like the paper it copies, on one page", async () => {
  const q = quote();
  assert.deepEqual([q.total - q.gst, q.gst, q.total], [11724000, 794200, 12518200]);
  const pdf = await quotePdf(q);
  keep("quotation.pdf", pdf);
  assert.equal(pages(pdf), 1);
});
it("runs on to more pages, with Hindi, Gujarati, freight and a delivery address", async () => {
  const long = line("Double needle machine", "Every detail of this machine. ".repeat(130), "8452", 5200000, 18);
  const pdf = await quotePdf(quote({
    lines: [...Array.from({ length: 5 }, () => lines).flat(), long], charges: [{ name: "Freight", amount: 150000, gst_pct: 18, hsn: "9965" }], notes: "₹500 off on the next order\nડિલિવરી 7 દિવસમાં",
    buyer: { name: "હિતેશ શાહ", company: "श्री गणेश टेक्सटाइल्स & Sons", address: "પ્લોટ 14, રીંગ રોડ\nSurat 395002", city: "Surat", phone: null, gstin: "24ABCDE1234F1Z5", state_code: "24" },
    ship: { name: "Unit 2", address: "Sachin GIDC", city: "Surat", state_code: "24", gstin: "", phone: "" },
  }));
  keep("quotation-long.pdf", pdf);
  assert.ok(pages(pdf)! >= 4);
});
it("puts what was agreed in place of the usual term", () => {
  const terms = mergeTerms(usual, ["Advance payment: 40%", "Freight: included", "Warranty: 12 months", "Validity : 10 days"]);
  assert.deepEqual([terms.length, terms[0], terms[1], terms[3], terms[5], terms[7]], [8, "Price Based On : Ex-Works, Factory.", "Advance payment: 40%", "Validity : 10 days", "Freight: included", "Warranty: 12 months"]);
  assert.deepEqual(mergeTerms("", ["Delivery: 7 days"]), ["Delivery: 7 days"]);
  assert.equal(validity("2026-12-16", "2027-01-15"), "Validity : 30 days (till 15-01-2027)");
});
