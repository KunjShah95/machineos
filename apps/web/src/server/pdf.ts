/** Draws the PDFs customers and accountants get. Always in English; names can be in English, Hindi or Gujarati. */
import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { inWords, lineGst, lineTaxable, states, withCharges, type Charge, type Line, type Mode, type ShipTo } from "../lib/money.ts";
import { cellText, type Report } from "./report.ts";

export type Seller = { legal_name: string; address: string; gstin: string; state_code: string; bank: string; terms: string; lut_no?: string; upi?: string; logo?: Buffer | null };
export type Buyer = { name: string; company: string; address: string; city: string; phone: string | null; gstin: string; state_code: string; email?: string; designation?: string };
type Style = { size?: number; bold?: boolean; color?: string; right?: boolean; step?: number };
type Face = "Hind" | "HindVadodara" | "Times";
type Col = { label: string; w: number; right?: boolean };

const INK = "#12161f", SOFT = "#5b6472", BLUE = "#1b3fd6", RED = "#b3261e", LINE = "#d9dee6", PALE = "#f1f4f9";
const LEFT = 40, WIDE = 515, BOTTOM = 785;
const font = (name: string) => path.join(/* turbopackIgnore: true */ process.cwd(), "src/server/fonts", `${name}.ttf`);
const amount = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (paise: number) => amount.format(paise / 100);
const money = (paise: number) => `₹${plain(paise)}`;
const signed = (paise: number) => `${paise < 0 ? "-" : "+"} ${money(Math.abs(paise))}`;
export const longDay = (d: string | Date) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const stateName = (code: string) => (code ? `${states[code]} (${code})` : "");

export class Sheet {
  doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true, font: font("Hind-Regular") });
  y = 40;
  private serif: boolean;
  /** `serif` sets English in Times. Hindi, Gujarati and ₹ still come from Hind. */
  constructor(serif = false) { this.serif = serif; }
  private use(face: Face, s: Style) {
    const name = face === "Times" ? (s.bold ? "Times-Bold" : "Times-Roman") : font(`${face}-${s.bold ? "SemiBold" : "Regular"}`);
    return this.doc.font(name).fontSize(s.size ?? 9.5);
  }
  /** Each font covers one Indian script, so a line is drawn in pieces. */
  private pieces(text: string): { t: string; face: Face }[] {
    return text.split(/([\u0A80-\u0AFF][\u0A80-\u0AFF\u200c\u200d]*)/).filter(Boolean).flatMap((t): { t: string; face: Face }[] => {
      if (/[\u0A80-\u0AFF]/.test(t)) return [{ t, face: "HindVadodara" }];
      if (!this.serif) return [{ t, face: "Hind" }];
      return t.split(/([\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]+)/).map((p, i) => ({ t: p, face: i % 2 ? "Times" as const : "Hind" as const })).filter((p) => p.t);
    });
  }
  measure(text: string, s: Style) { return this.pieces(text).reduce((n, p) => n + this.use(p.face, s).widthOfString(p.t, { lineBreak: false }), 0); }
  wrap(text: string, w: number, s: Style = {}) {
    const lines: string[] = [];
    for (const part of text.replace(/\r/g, "").split("\n")) {
      let line = "";
      for (let word of part.split(/\s+/)) {
        if (line && this.measure(`${line} ${word}`, s) <= w) { line += ` ${word}`; continue; }
        if (line) lines.push(line);
        while (this.measure(word, s) > w && word.length > 1) {
          let n = word.length;
          while (n > 1 && this.measure(word.slice(0, n), s) > w) n--;
          lines.push(word.slice(0, n));
          word = word.slice(n);
        }
        line = word;
      }
      lines.push(line);
    }
    return lines;
  }
  /** Draws wrapped text and returns its height. */
  text(text: string, x: number, y: number, w: number, s: Style = {}) {
    const step = s.step ?? (s.size ?? 9.5) * 1.45;
    const lines = this.wrap(text, w, s);
    lines.forEach((line, i) => {
      let at = s.right ? x + w - this.measure(line, s) : x;
      for (const p of this.pieces(line)) {
        this.use(p.face, s).fillColor(s.color ?? INK).text(p.t, at, y + i * step + (this.serif ? (s.size ?? 9.5) * 0.93 : 0), { lineBreak: false, ...(this.serif && { baseline: "alphabetic" }) }); // two typefaces on a line share a baseline
        at += this.doc.widthOfString(p.t, { lineBreak: false });
      }
    });
    return lines.length * step;
  }
  put(text: string, s: Style = {}, gap = 0, w = WIDE) { if (text) this.y += this.text(text, LEFT, this.y, w, s) + gap; }
  room(h: number) { if (this.y + h > BOTTOM) { this.doc.addPage(); this.y = 40; return true; } return false; }
  rule(color = LINE) { this.doc.moveTo(LEFT, this.y).lineTo(LEFT + WIDE, this.y).lineWidth(0.7).strokeColor(color).stroke(); }
  table(cols: Col[], rows: string[][], size = 9) {
    const unit = WIDE / cols.reduce((n, c) => n + c.w, 0);
    const row = (cells: string[], s: Style) => {
      let x = LEFT, h = 0;
      cols.forEach((c, i) => { h = Math.max(h, this.text(cells[i], x + 4, this.y + 5, c.w * unit - 8, { ...s, right: c.right })); x += c.w * unit; });
      this.y += h + 8;
    };
    const height = (cells: string[], s: Style) => Math.max(...cols.map((c, i) => this.wrap(cells[i], c.w * unit - 8, s).length)) * size * 1.45 + 8;
    const head = { size, bold: true, color: SOFT };
    const labels = cols.map((c) => c.label);
    const top = () => { this.doc.rect(LEFT, this.y, WIDE, height(labels, head)).fill(PALE); row(labels, head); };
    this.room(height(labels, head) + 24);
    top();
    for (const cells of rows) {
      if (this.room(height(cells, { size }))) top();
      row(cells, { size });
      this.rule();
    }
  }
  /** Label and amount pairs at the right edge. */
  sums(rows: [string, string][]) {
    this.room(rows.length * 17 + 10);
    rows.forEach(([label, value], i) => {
      const last = i === rows.length - 1, s = { size: last ? 12 : 9.5, bold: last };
      if (last) { this.doc.moveTo(LEFT + 295, this.y + 2).lineTo(LEFT + WIDE, this.y + 2).lineWidth(0.9).strokeColor(INK).stroke(); this.y += 6; }
      this.text(label, LEFT + 299, this.y, 90, s);
      this.y += this.text(value, LEFT + 389, this.y, 122, { ...s, right: true }) + 2;
    });
  }
  /** Each copy of a document counts its own pages. */
  private starts = [0];
  copy() { this.doc.addPage(); this.y = 40; this.starts.push(this.doc.bufferedPageRange().count - 1); }
  qr(text: string, x: number, y: number, size: number, level: "M" | "Q" = "M") {
    const code = QRCode.create(text, { errorCorrectionLevel: level }).modules, dot = size / code.size;
    for (let r = 0; r < code.size; r++) for (let c = 0; c < code.size; c++) if (code.data[r * code.size + c]) this.doc.rect(x + c * dot, y + r * dot, dot + 0.05, dot + 0.05);
    this.doc.fill("#000000");
  }
  /** `quiet` leaves the foot off when there is only one page. */
  finish(foot: string, quiet = false): Promise<Buffer> {
    const { count } = this.doc.bufferedPageRange();
    for (let i = 0; i < count && !(quiet && count === 1); i++) {
      this.doc.switchToPage(i);
      const from = this.starts.filter((s) => s <= i).at(-1)!, to = this.starts.find((s) => s > i) ?? count;
      this.text(foot, LEFT, 806, 380, { size: 8, color: SOFT });
      this.text(`Page ${i - from + 1} of ${to - from}`, LEFT + 395, 806, 120, { size: 8, color: SOFT, right: true });
    }
    const parts: Buffer[] = [];
    return new Promise((resolve, reject) => {
      this.doc.on("data", (d: Buffer) => parts.push(d)).on("end", () => resolve(Buffer.concat(parts))).on("error", reject);
      this.doc.end();
    });
  }
}

/** Tries a logo out before it is saved, so a broken one can never stop an invoice. JPEG only: it goes in as it is, without unpacking. */
export async function canPrint(logo: Buffer) {
  try { const s = new Sheet(); s.doc.image(logo, LEFT, 40, { fit: [160, 48] }); await s.finish("Logo"); return true; } catch { return false; }
}
/** Seller on the left; title, number and dates on the right. */
function letterhead(s: Sheet, seller: Seller, title: string, facts: string[], stamp = "") {
  let left = s.y, right = s.y;
  if (seller.logo) { s.doc.image(seller.logo, LEFT, left, { fit: [160, 48] }); left += 56; }
  left += s.text(seller.legal_name || "Your company", LEFT, left, 300, { size: 16, bold: true });
  for (const line of [seller.address, seller.gstin && `GSTIN ${seller.gstin}`, seller.state_code && `State: ${stateName(seller.state_code)}`]) if (line) left += s.text(line, LEFT, left, 290);
  right += s.text(title, LEFT + 305, right, 210, { size: 16, bold: true, color: BLUE, right: true });
  facts.forEach((f, i) => { right += s.text(f, LEFT + 305, right, 210, { bold: !i, right: true }); });
  if (stamp) right += s.text(stamp, LEFT + 305, right, 210, { size: 14, bold: true, color: RED, right: true });
  s.y = Math.max(left, right) + 10;
  s.rule(BLUE);
  s.y += 12;
}
/** Columns of facts side by side: who pays, where it goes, and the references. */
function columns(s: Sheet, cols: { label: string; title?: string; lines: (string | false | null | undefined)[] }[]) {
  const shown = cols.filter((c) => c.title || c.lines.some(Boolean)), w = WIDE / Math.max(shown.length, 2), top = s.y;
  let low = top;
  shown.forEach((c, i) => {
    const x = LEFT + i * w;
    let y = top + s.text(c.label, x, top, w - 12, { bold: true, color: SOFT, size: 9 });
    if (c.title) y += s.text(c.title, x, y, w - 12, { size: 11.5, bold: true });
    for (const line of c.lines) if (line) y += s.text(line, x, y, w - 12, { size: 9 });
    low = Math.max(low, y);
  });
  s.y = low + 10;
}
const party = (label: string, b: Buyer) => ({ label, title: b.company || b.name, lines: [b.company && b.name, [b.address, b.address.includes(b.city) ? "" : b.city].filter(Boolean).join("\n") || b.city, b.gstin && `GSTIN ${b.gstin}`, b.state_code && `State: ${stateName(b.state_code)}`, b.phone && `Phone ${b.phone}`] });
function signature(s: Sheet, seller: Seller) {
  s.room(62);
  s.y += 12;
  s.y += s.text(`For ${seller.legal_name || "Your company"}`, LEFT + 255, s.y, 260, { right: true, bold: true }) + 24;
  s.y += s.text("Authorised signatory", LEFT + 255, s.y, 260, { right: true, color: SOFT });
}

export type Paper = {
  title: string; number: string; dates: [string, string | Date][]; seller: Seller; buyer: Buyer; lines: Line[]; charges?: Charge[]; mode: Mode | null; round_off?: number;
  gst: number; total: number; paid?: number; credited?: number; notes?: string; stamp?: string;
  /** What to ask for with the UPI code. Null when there is nothing to pay. */
  due?: { amount: number; label: string } | null;
  ship?: ShipTo | null; place?: string; refs?: [string, string | null | undefined][]; declare?: string[]; copies?: string[];
};
const count = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const pieces = (l: { qty: number; unit?: string }) => `${count.format(l.qty)}${l.unit ? ` ${l.unit}` : ""}`;
/** A quotation, a proforma, an invoice or a credit note. `copies` prints it once for each name. */
export async function paperPdf(p: Paper) {
  const s = new Sheet();
  (p.copies?.length ? p.copies : [""]).forEach((copy, i) => { if (i) s.copy(); drawPaper(s, p, copy); });
  return s.finish(`${p.title} ${p.number}`);
}
function drawPaper(s: Sheet, p: Paper, copy: string) {
  const exporting = p.mode === "export", all = withCharges(p);
  if (copy) s.put(copy, { size: 8, bold: true, color: SOFT, right: true });
  letterhead(s, p.seller, p.title, [p.number, ...p.dates.map(([l, d]) => `${l}: ${longDay(d)}`)], p.stamp);
  const refs = [["Place of supply", !exporting && p.place ? stateName(p.place) : ""], ...(p.refs ?? [])].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  columns(s, [party("Bill to", p.buyer), ...(p.ship ? [party("Deliver to", { ...p.ship, company: "" })] : []), { label: "References", lines: refs }]);
  s.table([{ label: "#", w: 4 }, { label: "Item", w: 34 }, { label: "HSN", w: 10 }, { label: "Qty", w: 11, right: true }, { label: "Rate", w: 15, right: true }, { label: "Disc", w: 8, right: true }, { label: "GST", w: 7, right: true }, { label: "Before GST", w: 16, right: true }],
    p.lines.map((l, i) => [String(i + 1), l.about ? `${l.name}\n${l.about}` : l.name, l.hsn, pieces(l), plain(l.price), l.discount_pct ? `${l.discount_pct}%` : "", exporting ? "0%" : `${l.gst_pct}%`, plain(lineTaxable(l))]));
  s.y += 8;
  const goods = p.lines.reduce((n, l) => n + lineTaxable(l), 0), extra = p.charges ?? [];
  const tax: [string, string][] = exporting ? [] : p.mode === "intra" ? [["CGST", money(p.gst / 2)], ["SGST", money(p.gst / 2)]] : [[p.mode === "inter" ? "IGST" : "GST", money(p.gst)]];
  s.sums([...(extra.length ? [["Goods", money(goods)] as [string, string], ...extra.map((c) => [c.name, money(c.amount)] as [string, string])] : []), ["Before GST", money(p.total - p.gst - (p.round_off ?? 0))], ...tax, ...(p.round_off ? [["Round off", signed(p.round_off)] as [string, string]] : []), ["Total", money(p.total)]]);
  s.y += 4;
  s.put(inWords(p.total), { bold: true }, 8);
  const left = p.total - (p.paid ?? 0) - (p.credited ?? 0);
  if (p.paid || p.credited) s.put([p.paid ? `Received ${money(p.paid)}.` : "", p.credited ? `Credit notes ${money(p.credited)}.` : "", left > 0 ? `Still to pay ${money(left)}.` : "Nothing left to pay."].filter(Boolean).join(" "), {}, 8);
  if (p.mode && !exporting && p.gst > 0) {
    const intra = p.mode === "intra";
    s.room(70);
    s.put("GST by HSN", { bold: true, color: SOFT, size: 9 }, 2);
    s.table([{ label: "HSN", w: 20 }, { label: "Rate", w: 10, right: true }, { label: "Before GST", w: 20, right: true }, ...(intra ? [{ label: "CGST", w: 16, right: true }, { label: "SGST", w: 16, right: true }] : [{ label: "IGST", w: 32, right: true }]), { label: "Total GST", w: 18, right: true }],
      byHsn([{ lines: all, mode: p.mode }]).map((h) => [h.hsn || "Not given", `${h.rate}%`, plain(h.taxable), ...(intra ? [plain(h.gst / 2), plain(h.gst / 2)] : [plain(h.gst)]), plain(h.gst)]), 8.5);
    s.y += 10;
  }
  if (p.due && p.due.amount > 0 && p.seller.upi && !exporting) {
    s.room(110);
    s.qr(`upi://pay?${Object.entries({ pa: p.seller.upi, pn: p.seller.legal_name, am: (p.due.amount / 100).toFixed(2), cu: "INR", tn: p.number }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`, LEFT, s.y, 88);
    s.text(`${p.due.label} ${money(p.due.amount)} by UPI`, LEFT + 104, s.y + 20, 380, { bold: true, size: 11 });
    s.text(p.seller.upi, LEFT + 104, s.y + 40, 380, { color: SOFT });
    s.y += 102;
  }
  // The signature sits beside the bank details and terms, so it never lands alone on a page.
  s.room(74);
  const top = s.y, page = s.doc.page;
  signature(s, p.seller);
  const low = s.y;
  s.y = top;
  for (const [label, value] of [["Notes", p.notes], ["Bank details", p.seller.bank], ["Terms", p.seller.terms], ["Declaration", p.declare?.join("\n")]]) {
    if (!value) continue;
    s.room(34);
    s.put(label!, { bold: true, color: SOFT, size: 9 });
    for (const line of value.split("\n")) { s.room(16); s.put(line, {}, 0, 300); }
    s.y += 6;
  }
  if (s.doc.page === page) s.y = Math.max(s.y, low);
}

export type Challan = { number: string; date: string | Date; seller: Seller; buyer: Buyer; ship: ShipTo | null; lines: { name: string; about: string; hsn: string; qty: number; unit: string; serials: string[]; value: number; gst: number }[]; refs: [string, string | null | undefined][]; draft: boolean };
/** Goes with the goods. The value is on it because CGST rule 55 asks for it. */
export async function challanPdf(p: Challan) {
  const s = new Sheet();
  ["Original for consignee", "Duplicate for transporter", "Triplicate for consigner"].forEach((copy, i) => {
    if (i) s.copy();
    s.put(copy, { size: 8, bold: true, color: SOFT, right: true });
    letterhead(s, p.seller, "Delivery challan", [p.number, `Date: ${longDay(p.date)}`], p.draft ? "Not sent yet" : "");
    columns(s, [party("Consignee", p.buyer), ...(p.ship ? [party("Deliver to", { ...p.ship, company: "" })] : []), { label: "Transport", lines: p.refs.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`) }]);
    s.table([{ label: "#", w: 4 }, { label: "Item", w: 40 }, { label: "HSN", w: 10 }, { label: "Qty", w: 12, right: true }, { label: "Before GST", w: 17, right: true }, { label: "GST", w: 17, right: true }],
      p.lines.map((l, n) => [String(n + 1), [l.name, l.about, l.serials.length ? `Serial: ${l.serials.join(", ")}` : ""].filter(Boolean).join("\n"), l.hsn, pieces(l), plain(l.value), plain(l.gst)]));
    s.y += 8;
    s.sums([["Before GST", money(p.lines.reduce((n, l) => n + l.value, 0))], ["GST", money(p.lines.reduce((n, l) => n + l.gst, 0))], ["Value of goods", money(p.lines.reduce((n, l) => n + l.value + l.gst, 0))]]);
    s.y += 14;
    s.room(80);
    s.text("Received in good condition", LEFT, s.y + 12, 240, { bold: true });
    s.text("Name, date and signature", LEFT, s.y + 50, 240, { color: SOFT });
    signature(s, p.seller);
  });
  return s.finish(`Delivery challan ${p.number}`);
}

export type Card = { number: string; name: string; about: string; qty: number; unit: string; serial: string; due_on: string | null; order: string | null; steps: string[]; link: string };
/** Two job cards on each A4 page, to cut in half and hang on the job. */
export async function cardsPdf(company: string, cards: Card[]) {
  const s = new Sheet(), HALF = 421;
  cards.forEach((c, i) => {
    if (i && i % 2 === 0) s.doc.addPage();
    const top = (i % 2) * HALF + 26;
    s.qr(c.link, LEFT + WIDE - 118, top, 118, "Q");
    s.text(company, LEFT, top, 370, { size: 9, color: SOFT, bold: true });
    s.text(c.number, LEFT, top + 14, 370, { size: 20, bold: true, color: BLUE });
    let y = top + 46;
    y += s.text(c.name, LEFT, y, 380, { size: 13, bold: true });
    if (c.about) y += s.text(s.wrap(c.about, 380).slice(0, 3).join("\n"), LEFT, y, 380);
    y += s.text([`Quantity: ${pieces(c)}`, c.serial && `Serial: ${c.serial}`].filter(Boolean).join("  ·  "), LEFT, y + 2, 380, { size: 11, bold: true }) + 2;
    s.text([c.order ? `Batch ${c.order}` : "For stock", c.due_on && `Finish by ${longDay(c.due_on)}`].filter(Boolean).join("  ·  "), LEFT, y, 380);
    s.text("Scan to start or finish a step", LEFT + WIDE - 118, top + 121, 118, { size: 7.5, color: SOFT });
    const rows = c.steps.slice(0, 12), h = Math.min(24, 240 / rows.length), from = top + 138, half = rows.length > 6 ? Math.ceil(rows.length / 2) : rows.length;
    s.doc.lineWidth(0.7);
    rows.forEach((step, n) => {
      const col = Math.floor(n / half), w = rows.length > 6 ? WIDE / 2 - 8 : WIDE, x = LEFT + col * (w + 16), at = from + (n % half) * (h + 4);
      s.doc.rect(x, at + 2, 13, 13).strokeColor(SOFT).stroke();
      s.text(`${n + 1}. ${step}`, x + 20, at + 1, w * 0.55, { size: 10.5 });
      s.doc.moveTo(x + w * 0.62, at + 16).lineTo(x + w, at + 16).strokeColor(LINE).stroke();
    });
    if (i % 2 === 0) s.doc.moveTo(20, HALF).lineTo(575, HALF).dash(4, { space: 4 }).strokeColor(SOFT).stroke().undash();
  });
  return s.finish("");
}

/** A page with a few facts and one amount: payment receipts and expense vouchers. */
export async function slipPdf(p: { title: string; number: string; date: string; seller: Seller; amount: number; rows: [string, string][]; stamp?: string }) {
  const s = new Sheet();
  letterhead(s, p.seller, p.title, [p.number, `Date: ${longDay(p.date)}`], p.stamp);
  s.doc.rect(LEFT, s.y, WIDE, 62).fill(PALE);
  s.text(money(p.amount), LEFT + 14, s.y + 8, WIDE - 28, { size: 20, bold: true });
  s.text(inWords(p.amount), LEFT + 14, s.y + 40, WIDE - 28, { color: SOFT });
  s.y += 74;
  for (const [label, value] of p.rows) {
    if (!value) continue;
    s.room(24);
    s.text(label, LEFT, s.y + 4, 150, { color: SOFT });
    s.y += s.text(value, LEFT + 160, s.y + 4, WIDE - 160) + 8;
    s.rule();
  }
  signature(s, p.seller);
  return s.finish(`${p.title} ${p.number}`);
}

export async function reportPdf(r: Report) {
  const s = new Sheet();
  s.put(r.company, { bold: true, color: SOFT });
  s.put(r.title, { size: 18, bold: true, color: BLUE });
  s.put(r.about, { color: SOFT }, 10);
  for (const part of r.parts) {
    s.room(70);
    s.put(part.name, { size: 12, bold: true }, 3);
    if (part.rows.length) s.table(part.cols.map((c) => ({ label: c.label, w: c.w, right: c.kind !== "text" })), part.rows.map((row) => row.map((v, i) => cellText(v, part.cols[i].kind))), part.cols.length > 8 ? 7 : 9);
    else s.put("Nothing to show.", { color: SOFT });
    s.y += 16;
  }
  return s.finish(`${r.title}, made ${longDay(new Date())}`);
}

/** GST totals for each HSN code and rate, as a GST return asks for them. */
export function byHsn(docs: { lines: Line[]; mode: Mode; sign?: 1 | -1 }[]) {
  const found = new Map<string, { hsn: string; rate: number; qty: number; taxable: number; gst: number; half: number; igst: number }>();
  for (const { lines, mode, sign = 1 } of docs) for (const l of lines) {
    const rate = mode === "export" ? 0 : l.gst_pct, key = `${l.hsn}|${rate}`, gst = sign * lineGst(l, mode === "export");
    const h = found.get(key) ?? { hsn: l.hsn, rate, qty: 0, taxable: 0, gst: 0, half: 0, igst: 0 };
    found.set(key, { ...h, qty: h.qty + sign * l.qty, taxable: h.taxable + sign * lineTaxable(l), gst: h.gst + gst, half: h.half + (mode === "intra" ? gst / 2 : 0), igst: h.igst + (mode === "inter" ? gst : 0) });
  }
  return [...found.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate);
}
