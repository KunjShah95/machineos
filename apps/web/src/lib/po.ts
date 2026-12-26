/** Compares a customer's purchase order with what was quoted. Plain rules, no AI: the same input always gives the same answer. */
import { lineTaxable, type Line } from "./money.ts";

export const termKeys = ["advance", "delivery_days", "warranty_months", "installation", "freight"] as const;
export type TermKey = (typeof termKeys)[number];
export type Terms = Partial<{ advance: number; delivery_days: number; warranty_months: number; installation: "included" | "excluded"; freight: "included" | "excluded" }>;
export const termNames: Record<TermKey, string> = { advance: "Advance payment", delivery_days: "Delivery", warranty_months: "Warranty", installation: "Installation", freight: "Freight" };
/** `at` is the line of the quotation this belongs to. Null when the quotation has no such item. */
export type PoLine = { at: number | null; name: string; qty: number; price: number };
export type Po = { lines: PoLine[]; total: number | null; terms: Terms };
export type Level = "ok" | "review" | "block";
type Value = number | string | null;
export type Row = { field: "Quantity" | "Price" | "Total" | "Item" | TermKey; about: string; quote: Value; po: Value; level: Level };

/** Half a percent, so rounding on their side doesn't hold up an order. */
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.005;

export function comparePo(quote: { lines: Line[]; taxable: number; total: number; terms: Terms }, po: Po): { rows: Row[]; level: Level } {
  const rows: Row[] = [];
  const add = (field: Row["field"], about: string, q: Value, p: Value, level: Level) => rows.push({ field, about, quote: q, po: p, level });
  quote.lines.forEach((line, i) => {
    const theirs = po.lines.filter((l) => l.at === i);
    if (!theirs.length) return add("Item", line.name, line.name, null, "block");
    const qty = theirs.reduce((n, l) => n + l.qty, 0), each = Math.round(lineTaxable(line) / line.qty);
    add("Quantity", line.name, line.qty, qty, qty === line.qty ? "ok" : "block");
    for (const l of theirs) add("Price", line.name, each, l.price, near(each, l.price) ? "ok" : "review");
  });
  for (const l of po.lines) if (l.at === null || !quote.lines[l.at]) add("Item", l.name, null, l.name, "block");
  // Some buyers write the total with GST and some without. Either is fine.
  if (po.total !== null) { const before = near(quote.taxable, po.total); add("Total", "", before ? quote.taxable : quote.total, po.total, before || near(quote.total, po.total) ? "ok" : "review"); }
  for (const key of termKeys) {
    const q = quote.terms[key] ?? null, p = po.terms[key] ?? null;
    if (p === null) continue; // the purchase order doesn't change it
    add(key, "", q, p, q === p || (key === "delivery_days" && q !== null && p > q) ? "ok" : "review");
  }
  return { rows, level: rows.some((r) => r.level === "block") ? "block" : rows.some((r) => r.level === "review") ? "review" : "ok" };
}
/** The agreed terms as lines of text for the printed quotation. */
export const termLines = (t: Terms) => [
  t.advance !== undefined && `Advance payment: ${t.advance}%`, t.delivery_days !== undefined && `Delivery: ${t.delivery_days} days`, t.warranty_months !== undefined && `Warranty: ${t.warranty_months} months`,
  t.installation && `Installation: ${t.installation}`, t.freight && `Freight: ${t.freight}`,
].filter(Boolean) as string[];
