/** Draws the PDFs customers and accountants get. Always in English; names can be in English, Hindi or Gujarati. */
import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { inWords, lineGst, lineTaxable, states, totals, type Line, type Mode } from "../lib/money.ts";
import { cellText, type Report } from "./report.ts";

export type Seller = { legal_name: string; address: string; gstin: string; state_code: string; bank: string; terms: string; upi?: string; logo?: Buffer | null };
export type Buyer = { name: string; company: string; address: string; city: string; phone: string | null; gstin: string; state_code: string };
type Style = { size?: number; bold?: boolean; color?: string; right?: boolean };
type Col = { label: string; w: number; right?: boolean };

const INK = "#12161f", SOFT = "#5b6472", BLUE = "#1b3fd6", RED = "#b3261e", LINE = "#d9dee6", PALE = "#f1f4f9";
const LEFT = 40, WIDE = 515, BOTTOM = 785;
const font = (name: string) => path.join(/* turbopackIgnore: true */ process.cwd(), "src/server/fonts", `${name}.ttf`);
const amount = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (paise: number) => amount.format(paise / 100);
const money = (paise: number) => `₹${plain(paise)}`;
export const longDay = (d: string | Date) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const stateName = (code: string) => (code ? `${states[code]} (${code})` : "");

class Sheet {
  doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true, font: font("Hind-Regular") });
  y = 40;
  private use(gujarati: boolean, s: Style) {
    return this.doc.font(font(`${gujarati ? "HindVadodara" : "Hind"}-${s.bold ? "SemiBold" : "Regular"}`)).fontSize(s.size ?? 9.5);
  }
  /** Each font covers one Indian script, so a line is drawn in pieces. */
  private pieces(text: string) { return text.split(/([\u0A80-\u0AFF][\u0A80-\u0AFF\u200c\u200d]*)/).filter(Boolean).map((t) => ({ t, gu: /[\u0A80-\u0AFF]/.test(t) })); }
  private measure(text: string, s: Style) { return this.pieces(text).reduce((n, p) => n + this.use(p.gu, s).widthOfString(p.t, { lineBreak: false }), 0); }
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
    const step = (s.size ?? 9.5) * 1.45;
    const lines = this.wrap(text, w, s);
    lines.forEach((line, i) => {
      let at = s.right ? x + w - this.measure(line, s) : x;
      for (const p of this.pieces(line)) {
        this.use(p.gu, s).fillColor(s.color ?? INK).text(p.t, at, y + i * step, { lineBreak: false });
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
  finish(foot: string): Promise<Buffer> {
    const { count } = this.doc.bufferedPageRange();
    for (let i = 0; i < count; i++) {
      this.doc.switchToPage(i);
      this.text(foot, LEFT, 806, 380, { size: 8, color: SOFT });
      this.text(`Page ${i + 1} of ${count}`, LEFT + 395, 806, 120, { size: 8, color: SOFT, right: true });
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
function party(s: Sheet, label: string, b: Buyer) {
  s.put(label, { bold: true, color: SOFT, size: 9 });
  s.put(b.company || b.name, { size: 12, bold: true });
  if (b.company) s.put(b.name);
  s.put(b.address || b.city);
  s.put(b.gstin && `GSTIN ${b.gstin}`);
  s.y += 10;
}
function signature(s: Sheet, seller: Seller) {
  s.room(62);
  s.y += 12;
  s.y += s.text(`For ${seller.legal_name || "Your company"}`, LEFT + 255, s.y, 260, { right: true, bold: true }) + 24;
  s.y += s.text("Authorised signatory", LEFT + 255, s.y, 260, { right: true, color: SOFT });
}

export type Paper = {
  title: string; number: string; dates: [string, string | Date][]; seller: Seller; buyer: Buyer; lines: Line[]; mode: Mode | null;
  gst: number; total: number; paid?: number; notes?: string; stamp?: string; pay?: boolean;
};
/** A quotation or an invoice. */
export async function paperPdf(p: Paper) {
  const s = new Sheet(), exporting = p.mode === "export";
  letterhead(s, p.seller, p.title, [p.number, ...p.dates.map(([l, d]) => `${l}: ${longDay(d)}`)], p.stamp);
  const start = s.y;
  party(s, "Bill to", p.buyer);
  if (p.mode && !exporting && p.buyer.state_code) s.text(`Place of supply\n${stateName(p.buyer.state_code)}`, LEFT + 305, start, 210, { right: true });
  s.table([{ label: "#", w: 4 }, { label: "Item", w: 34 }, { label: "HSN", w: 11 }, { label: "Qty", w: 7, right: true }, { label: "Rate", w: 16, right: true }, { label: "Disc", w: 8, right: true }, { label: "GST", w: 8, right: true }, { label: "Before GST", w: 17, right: true }],
    p.lines.map((l, i) => [String(i + 1), l.name, l.hsn, String(l.qty), plain(l.price), `${l.discount_pct}%`, exporting ? "0%" : `${l.gst_pct}%`, plain(lineTaxable(l))]));
  s.y += 8;
  const tax: [string, string][] = exporting ? [] : p.mode === "intra" ? [["CGST", money(p.gst / 2)], ["SGST", money(p.gst / 2)]] : [[p.mode === "inter" ? "IGST" : "GST", money(p.gst)]];
  s.sums([["Before GST", money(totals(p.lines, true).taxable)], ...tax, ["Total", money(p.total)]]);
  s.y += 4;
  s.put(inWords(p.total), { bold: true }, 8);
  if (p.paid) s.put(`Received ${money(p.paid)}. Still to pay ${money(p.total - p.paid)}.`, {}, 8);
  if (p.mode && !exporting && p.gst > 0) {
    const intra = p.mode === "intra";
    s.room(70);
    s.put("GST by HSN", { bold: true, color: SOFT, size: 9 }, 2);
    s.table([{ label: "HSN", w: 20 }, { label: "Rate", w: 10, right: true }, { label: "Before GST", w: 20, right: true }, ...(intra ? [{ label: "CGST", w: 16, right: true }, { label: "SGST", w: 16, right: true }] : [{ label: "IGST", w: 32, right: true }]), { label: "Total GST", w: 18, right: true }],
      byHsn([{ lines: p.lines, mode: p.mode }]).map((h) => [h.hsn || "Not given", `${h.rate}%`, plain(h.taxable), ...(intra ? [plain(h.gst / 2), plain(h.gst / 2)] : [plain(h.gst)]), plain(h.gst)]), 8.5);
    s.y += 10;
  }
  const due = p.total - (p.paid ?? 0);
  if (p.pay && p.seller.upi && due > 0 && !exporting) {
    s.room(110);
    const code = QRCode.create(`upi://pay?${Object.entries({ pa: p.seller.upi, pn: p.seller.legal_name, am: (due / 100).toFixed(2), cu: "INR", tn: p.number }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`, { errorCorrectionLevel: "M" }).modules;
    const dot = 88 / code.size;
    for (let r = 0; r < code.size; r++) for (let c = 0; c < code.size; c++) if (code.data[r * code.size + c]) s.doc.rect(LEFT + c * dot, s.y + r * dot, dot + 0.05, dot + 0.05);
    s.doc.fill("#000000");
    s.text(`Scan to pay ${money(due)} by UPI`, LEFT + 104, s.y + 20, 380, { bold: true, size: 11 });
    s.text(p.seller.upi, LEFT + 104, s.y + 40, 380, { color: SOFT });
    s.y += 102;
  }
  // The signature sits beside the bank details and terms, so it never lands alone on a page.
  s.room(74);
  const top = s.y, page = s.doc.page;
  signature(s, p.seller);
  const signed = s.y;
  s.y = top;
  for (const [label, value] of [["Notes", p.notes], ["Bank details", p.seller.bank], ["Terms", p.seller.terms]]) {
    if (!value) continue;
    s.room(34);
    s.put(label!, { bold: true, color: SOFT, size: 9 });
    for (const line of value.split("\n")) { s.room(16); s.put(line, {}, 0, 300); }
    s.y += 6;
  }
  if (s.doc.page === page) s.y = Math.max(s.y, signed);
  return s.finish(`${p.title} ${p.number}`);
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
export function byHsn(docs: { lines: Line[]; mode: Mode }[]) {
  const found = new Map<string, { hsn: string; rate: number; qty: number; taxable: number; gst: number; half: number; igst: number }>();
  for (const { lines, mode } of docs) for (const l of lines) {
    const rate = mode === "export" ? 0 : l.gst_pct, key = `${l.hsn}|${rate}`, gst = lineGst(l, mode === "export");
    const h = found.get(key) ?? { hsn: l.hsn, rate, qty: 0, taxable: 0, gst: 0, half: 0, igst: 0 };
    found.set(key, { ...h, qty: h.qty + l.qty, taxable: h.taxable + lineTaxable(l), gst: h.gst + gst, half: h.half + (mode === "intra" ? gst / 2 : 0), igst: h.igst + (mode === "inter" ? gst : 0) });
  }
  return [...found.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate);
}
