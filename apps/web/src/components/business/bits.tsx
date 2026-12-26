"use client";

import type { ReactNode } from "react";
import type { KeyedMutator } from "swr";
import { useT } from "@/lib/i18n";
import type { Charge, Line, Mode, ShipTo } from "@/lib/money";
import type { Terms } from "@/lib/po";
import { Loading, Problem } from "../crm/parts";
import { toast } from "../crm/toast";

export type Product = { id: string; name: string; unit: string; about: string; hsn: string; price: number; cost?: number; gst_pct: number; extra: Record<string, string> };
export type Company = { legal_name: string; address: string; gstin: string; state_code: string; bank: string; terms: string; upi: string; lut_no: string; min_margin: number; closed_through: string | null; has_logo: boolean };
export type Party = { name: string; company: string; address: string; city: string; phone: string | null; gstin: string; state_code: string };
export type Quotation = {
  id: string; number: string; customer_id: string; customer: string; company: string; author: string; status: "draft" | "sent" | "accepted" | "lost"; export: boolean; blocked: boolean;
  lines: Line[]; charges: Charge[]; ship_to: ShipTo | null; revision: number; channel: string; credited: number;
  taxable: number; gst: number; round_off: number; total: number; cost?: number; paid: number; notes: string; terms: Terms; lost_reason: string; valid_until: string; created_at: string; invoice_id: string | null;
};
export type Invoice = {
  id: string; number: string; quote_id: string; customer_id: string; customer: string; company: string; mode: Mode; seller: Company; buyer: Party; lines: Line[];
  charges: Charge[]; ship_to: ShipTo | null; credited: number; channel: string; transport: { transporter?: string; vehicle_no?: string; lr_no?: string; eway_no?: string };
  taxable: number; gst: number; round_off: number; total: number; paid: number; issued_on: string; due_on: string; cancelled_at: string | null; cancel_reason: string;
};
export type Credit = { id: string; number: string; reason: string; total: number; issued_on: string; refunded: number; refund_method: string; restocked: boolean; cancelled_at: string | null };

export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const inDays = (n: number) => new Date(Date.parse(today()) + n * 864e5).toISOString().slice(0, 10);
export const card = "rounded-2xl border border-line bg-paper";
export const amount = "type-data shrink-0 text-right font-semibold tabular-nums";
const tones = { ok: "bg-ok-tint text-ok", wait: "bg-review-tint text-review", bad: "bg-block-tint text-block", plain: "bg-cloth-deep text-ink-soft", blue: "bg-thread-tint text-thread-deep" };
export function Pill({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-sm font-medium ${tones[tone]}`}>{children}</span>;
}
export function Figures({ items }: { items: [label: string, value: string, alert?: boolean][] }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map(([label, value, alert]) => <div key={label} className={`${card} p-4 sm:p-5`}><dt className="font-medium text-ink-soft">{label}</dt><dd className={`type-data mt-2 text-xl font-semibold break-words sm:text-2xl ${alert ? "text-block" : ""}`}>{value}</dd></div>)}</dl>;
}
/** Shows loading and errors, then the content. */
export function Ready<D>({ from, children }: { from: { data?: D; error?: Error; mutate: KeyedMutator<D> }; children: (data: D) => ReactNode }) {
  const t = useT();
  if (from.data !== undefined) return children(from.data);
  return from.error ? <div className="p-5"><Problem>{t(from.error.message)}</Problem></div> : <Loading />;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="p-8 text-center text-ink-soft">{children}</p>;
/** Runs an action, then says it worked or why it didn't. */
export const act = (work: () => Promise<unknown>, done: string, t: (s: string) => string) =>
  work().then(() => toast(t(done)), (e: Error) => toast(t(e.message)));
