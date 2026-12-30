"use client";

import feedback from "../feedback.module.css";

import { useState } from "react";
import { useSWRConfig } from "swr";
import { Plus, Trash } from "@phosphor-icons/react";
import { api, dueDay, useApi } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { chargeNames, lineTaxable, payMethods, rupees, states, toPaise, units, withCharges, type Charge, type ShipTo } from "@/lib/money";
import { Dialog, Field, field, Problem, quiet, Saver, soft } from "../crm/parts";
import { amount, Pill, Ready, today, type Credit, type Invoice } from "./bits";
import { TravelFields } from "./load";
import { ask } from "../crm/confirm";

export const decimal = { inputMode: "decimal", pattern: "[0-9,]+(\\.[0-9]{1,3})?" } as const;
export const money = { inputMode: "decimal", pattern: "[0-9,]+(\\.[0-9]{1,2})?" } as const;
export const num = (v: string) => Number(v.replaceAll(",", "")) || 0;
export function UnitSelect({ value, onChange, name }: { value?: string; onChange?: (v: string) => void; name?: string }) {
  const t = useT();
  const props = onChange ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value) } : { name, defaultValue: value };
  return <select {...props} className={field}>{Object.keys(units).map((u) => <option key={u} value={u}>{t(u)}</option>)}</select>;
}

export type ChargeDraft = { name: string; amount: string; gst: string };
export const toCharge = (c: ChargeDraft): Charge => ({ name: c.name.trim(), amount: toPaise(c.amount) || 0, gst_pct: num(c.gst), hsn: "" });
export const fromCharge = (c: Charge): ChargeDraft => ({ name: c.name, amount: String(c.amount / 100), gst: String(c.gst_pct) });
/** Freight, packing and so on. */
export function Charges({ rows, onChange, label = "Amount (₹)", noGst }: { rows: ChargeDraft[]; onChange: (r: ChargeDraft[]) => void; label?: string; noGst?: boolean }) {
  const t = useT();
  const change = (i: number, c: Partial<ChargeDraft>) => onChange(rows.map((r, n) => (n === i ? { ...r, ...c } : r)));
  const next = chargeNames.find((n) => !rows.some((r) => r.name === n)) ?? "";
  return <div className="space-y-3">
    <datalist id="charge-names">{chargeNames.map((n) => <option key={n} value={n} />)}</datalist>
    {rows.map((r, i) => <div key={i} className="grid grid-cols-[1fr_7.5rem_4.5rem_auto] items-end gap-2">
      <Field label={t("Charge")}><input required list="charge-names" maxLength={80} value={r.name} onChange={(e) => change(i, { name: e.target.value })} className={field} /></Field>
      <Field label={t(label)}><input required {...money} value={r.amount} onChange={(e) => change(i, { amount: e.target.value })} className={field} /></Field>
      <Field label={t("GST %")}><input {...money} disabled={noGst} value={noGst ? "0" : r.gst} onChange={(e) => change(i, { gst: e.target.value })} className={field} /></Field>
      <button type="button" aria-label={`${t("Remove")} ${r.name}`} onClick={() => onChange(rows.filter((_, n) => n !== i))} className="grid size-11 place-items-center rounded-label hover:bg-cloth"><Trash size={20} /></button></div>)}
    <button type="button" className={soft} onClick={() => onChange([...rows, { name: next, amount: "", gst: "18" }])}><Plus size={18} weight="bold" aria-hidden="true" />{t("Add freight, packing or another charge")}</button>
  </div>;
}

export const noShip: ShipTo = { name: "", address: "", city: "", state_code: "", gstin: "", phone: "" };
/** Off means the goods go to the billing address. */
export function ShipFields({ ship, onChange }: { ship: ShipTo | null; onChange: (s: ShipTo | null) => void }) {
  const t = useT();
  const set = (c: Partial<ShipTo>) => onChange({ ...(ship ?? noShip), ...c });
  return <div className="space-y-4">
    <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={!!ship} onChange={(e) => onChange(e.target.checked ? noShip : null)} className="size-5 accent-thread" />{t("Deliver to a different address")}</label>
    {ship && <><div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("Name at that address")}><input required maxLength={200} value={ship.name} onChange={(e) => set({ name: e.target.value })} className={field} /></Field>
      <Field label={t("Phone number")}><input type="tel" maxLength={30} value={ship.phone} onChange={(e) => set({ phone: e.target.value })} className={field} /></Field>
      <div className="sm:col-span-2"><Field label={t("Address")}><textarea required rows={2} maxLength={2000} value={ship.address} onChange={(e) => set({ address: e.target.value })} className={field} /></Field></div>
      <Field label={t("City")}><input maxLength={120} value={ship.city} onChange={(e) => set({ city: e.target.value })} className={field} /></Field>
      <Field label={t("State")}><select required value={ship.state_code} onChange={(e) => set({ state_code: e.target.value })} className={field}><option value="">{t("Choose a state")}</option>{Object.entries(states).map(([k, s]) => <option key={k} value={k}>{s}</option>)}</select></Field>
    </div><p className="text-ink-soft">{t("A customer with a GSTIN is taxed in their own state. Without one, GST follows the delivery state.")}</p></>}
  </div>;
}

type Sums = { goods?: number; charges?: Charge[]; taxable: number; gst: number; round_off?: number; total: number };
export function Sum({ goods, charges = [], taxable, gst, round_off = 0, total }: Sums) {
  const t = useT();
  const rows: [string, number][] = [...(charges.length ? [[t("Goods"), goods ?? 0] as [string, number], ...charges.map((c) => [t(c.name), c.amount] as [string, number])] : []), [t("Before GST"), taxable], [t("GST"), gst], ...(round_off ? [[t("Round off"), round_off] as [string, number]] : [])];
  return <dl className="space-y-2">{rows.map(([l, v], i) => <div key={i} className="flex justify-between text-ink-soft"><dt>{l}</dt><dd className="type-data">{rupees(v)}</dd></div>)}<div className="flex items-baseline justify-between border-t border-line pt-3"><dt className="font-semibold">{t("Total")}</dt><dd className="type-data text-2xl font-semibold">{rupees(total)}</dd></div></dl>;
}

export function TransportDialog({ i, onClose }: { i: Invoice; onClose: () => void }) {
  const t = useT();
  return <Dialog title={t("Transport details")} onClose={onClose}><Saver submit={t("Save")} after={onClose} save={(v) => api(`invoices/${i.id}/transport`, "PATCH", v)}><p>{t("These print on the invoice. A load you sent by scanning fills them in by itself.")}</p><TravelFields v={i.transport} /></Saver></Dialog>;
}

/** Goods came back, or the price came down after the invoice was made. */
export function CreditDialog({ i, stock, onClose }: { i: Invoice; stock: boolean; onClose: () => void }) {
  const t = useT();
  const lines = withCharges(i), path = `invoices/${i.id}/credits`, { mutate } = useSWRConfig();
  const [why, setWhy] = useState<"back" | "price">("back");
  const [picked, setPicked] = useState<Record<number, string>>({});
  const items = Object.entries(picked).filter(([, v]) => num(v) > 0).map(([at, v]) => why === "back" ? { at: Number(at), qty: num(v) } : { at: Number(at), amount: toPaise(v) });
  return <Dialog title={t("Make credit note")} onClose={onClose}><Saver submit={t("Make credit note")} after={() => { mutate(path); onClose(); }} save={(v) => { if (!items.length) throw new Error("Fill in at least one item."); return api(path, "POST", { reason: v.reason, restock: v.restock === "on", items }); }}>
    <p className="text-ink-soft">{t("The invoice stays as it is. The credit note lowers what the customer owes and the GST you pay.")}</p>
    <Field label={t("What happened?")}><select value={why} onChange={(e) => { setWhy(e.target.value as "back"); setPicked({}); }} className={field}><option value="back">{t("Goods came back")}</option><option value="price">{t("The price came down")}</option></select></Field>
    <ul className="space-y-2">{lines.map((l, at) => <li key={at} className="grid grid-cols-[1fr_9rem] items-center gap-3"><span><strong className="block font-semibold">{t(l.name)}</strong><span className="text-ink-soft">{l.qty} {l.unit}, {rupees(lineTaxable(l))}</span></span>
      <input aria-label={`${l.name}: ${t(why === "back" ? "How many came back" : "Lower by, before GST (₹)")}`} {...(why === "back" ? decimal : money)} placeholder={t(why === "back" ? "How many" : "₹ before GST")} value={picked[at] ?? ""} onChange={(e) => setPicked({ ...picked, [at]: e.target.value })} className={field} /></li>)}</ul>
    <Field label={t("Reason")}><input name="reason" required maxLength={300} className={field} /></Field>
    {why === "back" && stock && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="restock" className="size-5 accent-thread" />{t("Put the goods back in finished stock")}</label>}
  </Saver></Dialog>;
}
/** The credit notes of one invoice. `owed` is what the customer paid beyond what they now owe. */
export function CreditList({ i, onSend, changed }: { i: Invoice; onSend: (c: Credit) => void; changed: () => void }) {
  const t = useT();
  const list = useApi<Credit[]>(`invoices/${i.id}/credits`);
  const [paying, setPaying] = useState<string>();
  const [error, setError] = useState("");
  const owed = Math.max(0, i.paid + i.credited - i.total);
  const link = "flex min-h-11 items-center px-2 font-medium text-thread hover:underline";
  const after = () => { setPaying(undefined); list.mutate(); changed(); };
  return <Ready from={list}>{(rows) => rows.length ? <section className="mt-6"><h3 className="mb-1 font-semibold">{t("Credit notes")}</h3><ul className="divide-y divide-line">{rows.map((c) => {
    const can = c.cancelled_at ? 0 : Math.min(owed, c.total - c.refunded);
    return <li key={c.id} className="py-2"><div className="flex flex-wrap items-center gap-x-3"><span className={`flex-1 ${c.cancelled_at ? "text-ink-soft line-through" : ""}`}>{c.number}, {dueDay(c.issued_on)}<span className="block text-ink-soft">{c.reason}</span></span><span className={amount}>{rupees(c.total)}</span>{c.cancelled_at ? <Pill tone="plain">{t("Cancelled")}</Pill> : <><a href={`/api/credits/${c.id}/pdf`} target="_blank" rel="noopener" className={link}>PDF</a><button type="button" className={link} onClick={() => onSend(c)}>{t("Send")}</button>
      {c.refunded === 0 && <button type="button" className={`${link} text-block!`} onClick={async () => { if (await ask(t("Cancel this credit note?"), t("Cancel credit note"))) api(`credits/${c.id}/cancel`, "POST").then(after, (e) => setError(e.message)); }}>{t("Cancel")}</button>}</>}</div>
      {c.refunded > 0 && <p className="text-ink-soft">{t("Paid back {amount} by {how}", { amount: rupees(c.refunded), how: t(c.refund_method) })}</p>}
      {can > 0 && (paying === c.id ? <Saver submit={t("Save")} after={after} save={(v) => api(`credits/${c.id}/refund`, "POST", { amount: toPaise(v.amount), on: v.on, method: v.method })}><div className="grid gap-4 sm:grid-cols-3"><Field label={t("Paid back (₹)")}><input name="amount" required {...money} defaultValue={can / 100} className={field} /></Field><Field label={t("Paid on")}><input name="on" type="date" required defaultValue={today()} max={today()} className={field} /></Field><Field label={t("How")}><select name="method" className={field}>{payMethods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field></div></Saver>
        : <button type="button" className={`${quiet} mt-1`} onClick={() => setPaying(c.id)}>{t("You owe the customer {amount}. Record paying it back", { amount: rupees(can) })}</button>)}</li>;
  })}</ul><Problem>{error && t(error)}</Problem></section> : null}</Ready>;
}
/** How much of a bill has come in. */
export function Balance({ total, paid, credited, left }: { total: number; paid: number; credited: number; left: number }) {
  const t = useT();
  const rows: [string, number][] = [["Received", paid], ...(credited > 0 ? [["Credit notes", credited] as [string, number]] : [])];
  return <div className="rounded-label bg-cloth p-3">
    {total > 0 && paid >= total && left === 0 && <div className="mb-3 flex justify-end"><span className={`${feedback.stamp} text-ok`}>{t("Paid")}</span></div>}
    <dl className="space-y-1">{rows.map(([l, v]) => <div key={l} className="flex justify-between gap-3 text-ink-soft"><dt>{t(l)}</dt><dd className="type-data">{rupees(v)}</dd></div>)}
      <div className="flex justify-between gap-3 font-semibold"><dt>{t("Still to pay")}</dt><dd className="type-data">{rupees(left)}</dd></div></dl>
    <div aria-hidden="true" className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-ok motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${total > 0 ? Math.min(100, Math.max(0, ((total - left) / total) * 100)) : 0}%` }} /></div>
  </div>;
}
