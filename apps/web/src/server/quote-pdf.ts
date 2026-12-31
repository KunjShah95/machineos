/** The quotation, in the ruled one-page layout the trade is used to: letterhead, party box, item table, terms, bank details and signature. */
import { inWords, lineTaxable, placeOfSupply, type Charge, type Line, type ShipTo } from "../lib/money.ts";
import { Sheet, type Buyer, type Seller } from "./pdf.ts";

export type Quote = {
  number: string; date: string | Date; valid_until: string; seller: Seller; buyer: Buyer; ship: ShipTo | null; lines: Line[]; charges: Charge[];
  exporting: boolean; gst: number; round_off: number; total: number; reference?: string; terms: string[]; notes: string;
};
type Cell = { label?: string; text: string; bold?: boolean };

const L = 22.9, R = 572.4, MID = 294, BOTTOM = 801, SIZE = 9.8, STEP = 11.6, PAD = 3.3;
/** Column edges of the item table. The totals line up with the last few. */
const EDGES = [L, 39.5, 281.3, 325.8, 347.8, 380.7, 419.2, 474.1, 513.2, R];
const HEADS = ["Sr.\nNo.", "Item Name", "HSN/SAC\nCode", "GST\n(%)", "Unit", "Qty", "Unit Rate\n(INR)", "Discount", "Amount"];
const amount = (paise: number) => (paise / 100).toFixed(2);
const date = (d: string | Date) => new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }).replaceAll("/", "-");
const dayNumber = (d: string | Date) => Date.parse(new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })) / 864e5;

const alias: Record<string, string> = { "advance payment": "payment", freight: "forwarding" };
const keyOf = (line: string) => { const k = line.split(":")[0].trim().toLowerCase(); return line.includes(":") ? alias[k] ?? k : ""; };
/** The company's usual terms, with anything agreed on this quotation in place of the usual line. */
export function mergeTerms(usual: string, agreed: string[]) {
  const left = new Map(agreed.map((line) => [keyOf(line), line]));
  const lines = usual.split("\n").map((l) => l.trim().replace(/^\d+\s*[.)]\s*/, "")).filter(Boolean).map((line) => {
    const key = keyOf(line), ours = key ? left.get(key) : undefined;
    if (!ours) return line;
    left.delete(key);
    return ours;
  });
  return [...lines, ...left.values()];
}
export function validity(from: string | Date, until: string) {
  const days = dayNumber(until) - dayNumber(from);
  return `Validity : ${days > 0 ? `${days} days (till ${date(until)})` : `till ${date(until)}`}`;
}

export async function quotePdf(q: Quote) {
  const s = new Sheet(true), { doc } = s, { seller, buyer } = q;
  const line = (x1: number, y1: number, x2: number, y2: number) => doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(0.75).strokeColor("#000000").stroke();
  const box = (top: number, bottom: number, edges = [L, R]) => { line(L, top, R, top); line(L, bottom, R, bottom); for (const x of edges) line(x, top, x, bottom); };
  const put = (text: string, x: number, y: number, w: number, o: { bold?: boolean; size?: number } = {}) => s.text(text, x, y, w, { size: SIZE, step: STEP, color: "#000000", ...o });
  const centre = (text: string, x1: number, x2: number, y: number, h: number, bold = false) => {
    const lines = s.wrap(text, x2 - x1 - 2, { size: SIZE, bold });
    lines.forEach((t, i) => { const w = s.measure(t, { size: SIZE, bold }); put(t, (x1 + x2 - w) / 2, y + (h - lines.length * STEP) / 2 + i * STEP, w + 1, { bold }); });
  };
  /** A bold label with its value after it. Returns the height. */
  const pair = (label: string, value: string, x: number, y: number, w: number, at = s.measure(`${label} `, { size: SIZE, bold: true })) => {
    put(label, x, y, w, { bold: true });
    return Math.max(STEP, value ? put(value, x + at, y, w - at) : 0);
  };
  const head = () => {
    const logo = seller.logo && (doc as unknown as { openImage(src: Buffer): PDFKit.Mixins.ImageSrc & { width: number; height: number } }).openImage(seller.logo); // missing from the types
    // A wide picture is a full letterhead. Anything else is a logo, with the name and address beside it.
    if (logo && logo.width >= 1000 && logo.width / logo.height >= 4) { doc.image(logo, L, 15, { fit: [R - L, 78], align: "center" }); s.y = 98; return; }
    if (logo) doc.image(logo, L, 18, { fit: [160, 60] });
    const x = logo ? MID : L, w = R - x;
    let y = 16 + s.text(seller.legal_name || "Your company", x, 16, w, { size: 16, bold: true, step: 19, color: "#000000" });
    if (seller.address) y += put(seller.address, x, y, w);
    s.y = Math.max(y, logo ? 80 : 0) + 6;
    line(L, s.y, R, s.y);
    s.y += 10;
  };
  const next = () => { doc.addPage(); head(); };
  const fits = (h: number) => s.y + h <= BOTTOM;

  head();
  const title = s.measure("QUOTATION", { size: 11.4, bold: true });
  put("QUOTATION", (L + R - title) / 2, s.y, title + 1, { bold: true, size: 11.4 });
  s.y += 22;

  // Who it is for, and the quotation's own details.
  const top = s.y, inner = MID - L - 2 * PAD;
  let left = top + 2, right = top + 2;
  left += put("TO,", L + PAD, left, inner, { bold: true });
  left += put(buyer.company || buyer.name, L + PAD, left + 1.5, inner, { bold: true }) + 8;
  if (buyer.address) left += put(buyer.address, L + PAD, left, inner) + 6;
  left += pair("City", `: ${buyer.city}`, L + PAD, left, inner, 43.6);
  if (q.ship) {
    left += 6 + pair("Deliver to :", q.ship.name, L + PAD, left + 6, inner);
    left += put([q.ship.address, q.ship.city, q.ship.gstin && `GST No. ${q.ship.gstin}`, q.ship.phone].filter(Boolean).join("\n"), L + PAD, left, inner);
  }
  const facts = [["Quotation No.", q.number], ["Quotation Date", date(q.date)], ["Contact Person", buyer.company ? [buyer.name, buyer.designation && `(${buyer.designation})`].filter(Boolean).join(" ") : ""], ["Mobile No.", buyer.phone ?? ""], ["E-mail", buyer.email ?? ""], ["Party GST No.", buyer.gstin]];
  facts.forEach(([label, value], i) => {
    put(label, MID + PAD, right, 70, { bold: true });
    put(":", MID + 72.6, right, 5, { bold: true });
    right += Math.max(STEP, value ? put(value, MID + 78, right, R - MID - 80, { bold: !i }) : 0) + 1.5;
  });
  s.y = Math.max(left, right) + 3;
  box(top, s.y, [L, MID, R]);

  const from = s.y;
  s.y += 2;
  s.y += pair("Reference", `: ${q.reference ?? ""}`, L + PAD, s.y, R - L - 7, 43.6) + 1.5;
  s.y += pair("Subject", ":", L + PAD, s.y, R - L - 7, 43.6) + 5;
  s.y += put("Dear Sir,\nWe thank you for giving us the opportunity to quote you.\nAs desired, we are attaching herewith our techno-commercial offer for your kind consideration.\nIn case you need further information or our assistance, please feel free to contact us.\nAssuring you of our best service at all times.", L + PAD, s.y, R - L - 7) + 5;
  box(from, s.y);

  // Items. A row moves to the next page whole, unless it is longer than a page.
  const columns = () => { box(s.y, s.y + 26, EDGES); HEADS.forEach((h, i) => centre(h, EDGES[i], EDGES[i + 1], s.y, 26, true)); s.y += 26; };
  const w = EDGES[2] - EDGES[1] - 2 * PAD, x = EDGES[1] + PAD;
  if (!fits(80)) next();
  columns();
  q.lines.forEach((l, i) => {
    const cells: Cell[] = s.wrap(l.name, w, { size: SIZE, bold: true }).map((text) => ({ text, bold: true }));
    for (const part of (l.about ?? "").split("\n").filter(Boolean)) {
      const code = /^Code: (.+)$/.exec(part)?.[1];
      if (code) cells.push(...s.wrap(code, w - 54, { size: SIZE }).map((text, n) => ({ label: n ? " " : "Model No. :", text })));
      else cells.push(...s.wrap(part, w, { size: SIZE }).map((text) => ({ text })));
    }
    const rest = [l.hsn, String(q.exporting ? 0 : l.gst_pct), l.unit || "", String(l.qty), amount(l.price), l.discount_pct ? `${l.discount_pct}%` : "", amount(lineTaxable(l))];
    if (!fits(cells.length * STEP + 3)) { next(); columns(); }
    for (let first = true; cells.length; first = false) {
      if (!first) { next(); columns(); }
      const now = cells.splice(0, Math.max(1, Math.floor((BOTTOM - s.y - 3) / STEP))), tall = Math.max(now.length, 2) * STEP + 3;
      now.forEach((c, n) => { const y = s.y + 1.5 + n * STEP; if (c.label) pair(c.label, c.text, x, y, w, 52); else put(c.text, x, y, w + 1, { bold: c.bold }); });
      if (first) [String(i + 1), "", ...rest].forEach((t, n) => { if (t) centre(t, EDGES[n], EDGES[n + 1], s.y, tall); });
      box(s.y, s.y + tall, EDGES);
      s.y += tall;
    }
  });

  // Totals, with the amount in words beside them.
  const place = placeOfSupply(seller, buyer, q.ship), known = seller.state_code && (buyer.state_code || q.ship?.state_code);
  const half = amount(q.gst / 2), goods = q.lines.reduce((n, l) => n + lineTaxable(l), 0);
  const tax = q.exporting ? [] : !known ? [["GST", amount(q.gst)]] : place === seller.state_code ? [["CGST", half], ["SGST", half]] : [["IGST", amount(q.gst)]];
  const sums = [...(q.charges.length ? [["Goods", amount(goods)], ...q.charges.map((c) => [c.name, amount(c.amount)])] : []), ["Total", amount(q.total - q.gst - q.round_off)], ...tax, ...(q.round_off ? [["Round off", amount(q.round_off)]] : [])];
  const heights = sums.map(([label]) => s.wrap(label, EDGES[8] - EDGES[5] - 2, { size: SIZE, bold: true }).length * STEP + 2.3);
  const all = heights.reduce((n, h) => n + h, 18);
  if (!fits(all)) next();
  const start = s.y, words = s.wrap(inWords(q.total), EDGES[5] - L - 62, { size: SIZE });
  sums.forEach(([label, value], i) => {
    centre(label, EDGES[5], EDGES[8], s.y, heights[i], true);
    centre(value, EDGES[8], R, s.y, heights[i]);
    s.y += heights[i];
    line(EDGES[5], s.y, R, s.y);
  });
  centre("TOTAL AMOUNT (INR)", EDGES[5], EDGES[8], s.y, 18, true);
  centre(amount(q.total), EDGES[8], R, s.y, 18, true);
  s.y += 18;
  pair("IN WORDS :", words.join("\n"), L + PAD, s.y - 4 - words.length * STEP, EDGES[5] - L - 4, 58);
  box(start, s.y, [L, EDGES[5], EDGES[8], R]);

  if (seller.gstin) {
    if (!fits(22)) next();
    pair("GST NO.   :", seller.gstin, L + 16, s.y + 5, 250);
    pair("PAN CARD NO.   :", seller.gstin.slice(2, 12), 394, s.y + 5, 178); // a GSTIN is the state, the PAN and three more
    box(s.y, s.y + 22);
    s.y += 22;
  }

  const small: Cell[] = [];
  const section = (label: string, lines: string[]) => { if (lines.length) small.push({ text: label, bold: true }, ...lines.flatMap((t) => s.wrap(t, R - L - 30, { size: SIZE })).map((text) => ({ text }))); };
  section("Terms & Conditions :", mergeTerms(seller.terms, q.terms).map((t, i) => `${i + 1}) ${t}`));
  section("Notes :", q.notes.split("\n").filter(Boolean));
  while (small.length) {
    if (!fits(Math.min(small.length, 3) * STEP + 12)) next();
    const now = small.splice(0, Math.floor((BOTTOM - s.y - 12) / STEP));
    now.forEach((c, i) => put(c.text, L + (c.bold ? 8.6 : 20), s.y + 6 + i * STEP, R - L - 28, { bold: c.bold }));
    box(s.y, s.y + now.length * STEP + 12);
    s.y += now.length * STEP + 12;
  }

  // Room above the signatory line for the stamp and signature.
  const bank = seller.bank ? s.wrap(seller.bank, 300, { size: SIZE }) : [], h = Math.max(106, (bank.length + 1) * STEP + 26);
  if (!fits(h)) next();
  if (bank.length) {
    put("Our Bank Details :", L + 5, s.y + 17, 300, { bold: true });
    line(L + 5, s.y + 28.5, L + 84, s.y + 28.5);
    put(bank.join("\n"), L + 5, s.y + 30, 301);
  }
  centre(`For ${seller.legal_name || "Your company"}`, 325.8, R, s.y + 3, 14, true);
  centre("(Authorised Signatory)", 325.8, R, s.y + h - 17, 14, true);
  box(s.y, s.y + h, [L, 325.8, R]);
  s.y += h;
  return s.finish(`Quotation ${q.number}`, true);
}
