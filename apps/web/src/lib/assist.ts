/** Entries made from what someone said, typed, pasted or photographed. The AI only reads; everything here is plain code. */
import type { Part } from "./features.ts";

export const billTypes = ["Parts and material", "Marketing", "Transport", "Salary", "Rent and power", "Repairs", "Other"] as const;
export const entryKinds = ["customer", "quote", "sale", "payment", "bill", "stock", "supply", "material", "product", "task"] as const;
export type EntryKind = (typeof entryKinds)[number];
export type Item = { name: string; id: string; qty: string; unit: string; price: string; /** Filled from the price list or by the person, never by AI. */ gst?: string; hsn?: string; sku?: string };
/** Every value is text, and empty when it was not said. `check` names the values that are not word for word in the text. */
export type Entry = { kind: EntryKind; said: string; who: string; who_latin: string; company: string; phone: string; city: string; items: Item[]; amount: string; gst: string; on: string; due: string; method: string; ref: string; category: string; move: string; channel: string; note: string; check: string[] };

const needs: Record<EntryKind, { roles: string[]; part?: Part }> = {
  customer: { roles: ["admin", "sales"] }, quote: { roles: ["admin", "sales"], part: "quotes" },
  sale: { roles: ["admin", "sales"], part: "money" }, supply: { roles: ["admin", "accounts"], part: "stock" },
  payment: { roles: ["admin", "accounts"], part: "money" }, bill: { roles: ["admin", "accounts"], part: "money" },
  stock: { roles: ["admin", "accounts"], part: "stock" }, material: { roles: ["admin", "accounts"], part: "stock" },
  product: { roles: ["admin"], part: "quotes" }, task: { roles: ["admin", "sales", "service", "marketing", "accounts"] },
};
/** What this person could also enter by hand. */
export const kindsFor = (role: string, parts: string[]) => entryKinds.filter((k) => needs[k].roles.includes(role) && (!needs[k].part || parts.includes(needs[k].part)));

const flat = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
/** The one record these names clearly mean. With two possible answers there is none, and a person picks. */
export function findOne<R>(list: readonly R[], names: string[], of: (r: R) => string[]): R | undefined {
  const wanted = names.map(flat).filter((n) => n.length > 1);
  const own = list.map((r) => ({ r, names: of(r).map(flat).filter(Boolean) }));
  const exact = own.filter((x) => x.names.some((n) => wanted.includes(n)));
  if (exact.length) return exact.length === 1 ? exact[0].r : undefined;
  const near = own.filter((x) => wanted.some((w) => { const words = w.split(" ").filter((p) => !["ji", "bhai", "ben", "sir", "madam", "जी", "भाई", "ભાઈ", "બેન"].includes(p)); return words.length > 0 && x.names.some((n) => words.every((p) => n.split(" ").includes(p))); }));
  return near.length === 1 ? near[0].r : undefined;
}

export const PIECE = 15, MOST = 300;
/** A long list goes to the AI in pieces, each with the headings, so no row is dropped. Ordinary writing stays whole. */
export function pieces(text: string): string[] {
  const rows = text.split(/\r?\n/).filter((r) => r.trim());
  if (rows.length <= PIECE + 1 || rows.filter((r) => r.includes("\t") || r.includes(",")).length < rows.length * 0.8) return [text.trim()];
  const heading = /\d/.test(rows[0]) ? "" : rows[0], body = heading ? rows.slice(1) : rows;
  return Array.from({ length: Math.ceil(body.length / PIECE) }, (_, i) => [heading, ...body.slice(i * PIECE, (i + 1) * PIECE)].filter(Boolean).join("\n"));
}
