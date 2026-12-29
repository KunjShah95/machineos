"use client";

import Link from "next/link";
import { useState } from "react";
import { FilePdf, PaperPlaneTilt, Plus } from "@phosphor-icons/react";
import { api, dueDay, useApi, useHas, useMe } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { payMethods, rupees, sources, toPaise } from "@/lib/money";
import { Dialog, Field, field, Loading, PageHead, primary, quiet, Saver, soft, Tabs } from "../crm/parts";
import { act, amount, card, Empty, Figures, Pill, Ready, today, type Company, type Invoice } from "./bits";
import { ChartCard, Columns, Donut } from "./charts";
import { Downloads, SendDocument } from "./documents";
import { CreditDialog, CreditList, InvoicePdf, TransportDialog } from "./papers";
import { Payment, StateSelect } from "./quotes";
import { ask } from "../crm/confirm";

type Bill = { id: string; payee: string; category: string; amount: number; gst: number; bill_no: string; billed_on: string; due_on: string | null; paid_on: string | null; paid_by: string; paid_ref: string };
type Books = { month: string; last: string; closed_through: string | null; sales: number; cgst: number; sgst: number; igst: number; input: number; invoices: Invoice[]; bills: Bill[]; missing: { id: string; number: string; customer: string }[] };
type Paid = { id: string; number: string; amount: number; paid_on: string; method: string; note: string; voided_at: string | null };
const views = [["in", "To collect"], ["out", "To pay"], ["gst", "GST and accounts"], ["company", "Company details"]] as const;
const left = (i: Invoice) => (i.cancelled_at ? 0 : Math.max(0, i.total - i.credited - i.paid));

export function Money() {
  const t = useT();
  const [view, setView] = useState<string>("in");
  const admin = useMe()?.role === "admin"; // only admins change what prints on invoices
  return (
    <>
      <PageHead title={t("Money")} />
      <div className="max-w-[88rem] space-y-5 p-4 lg:p-6">
        <div className="overflow-x-auto"><Tabs value={view} onChange={setView} options={views.filter(([k]) => admin || k !== "company").map(([k, l]) => [k, t(l)])} /></div>
        {view === "in" ? <Collect /> : view === "out" ? <Bills /> : view === "gst" ? <Accounts /> : <CompanyDetails />}
      </div>
    </>
  );
}

function Collect() {
  const t = useT();
  const list = useApi<Invoice[]>("invoices", 20000);
  const [id, setOpen] = useState<string>();
  return <Ready from={list}>{(all) => {
    const now = today(), open = all.find((i) => i.id === id);
    const late = all.filter((i) => left(i) > 0 && i.due_on < now);
    const sum = (rows: Invoice[]) => rows.reduce((n, i) => n + left(i), 0);
    const rows = [...all].sort((a, b) => Number(!left(a)) - Number(!left(b)) || a.due_on.localeCompare(b.due_on));
    const age = (i: Invoice) => Math.round((Date.parse(now) - Date.parse(i.due_on)) / 864e5);
    const unpaid = all.filter((i) => left(i) > 0);
    const buckets = [
      { label: t("Not due yet"), value: sum(unpaid.filter((i) => age(i) <= 0)), tone: "thread" as const },
      { label: t("1-30 days late"), value: sum(unpaid.filter((i) => age(i) > 0 && age(i) <= 30)), tone: "review" as const },
      { label: t("31-60 days late"), value: sum(unpaid.filter((i) => age(i) > 30 && age(i) <= 60)), tone: "block" as const },
      { label: t("Over 60 days late"), value: sum(unpaid.filter((i) => age(i) > 60)), tone: "block" as const },
    ];
    return <>
      <Figures items={[[t("Customers owe you"), rupees(sum(all))], [t("Late"), rupees(sum(late)), late.length > 0], [t("Unpaid invoices"), String(all.filter((i) => left(i) > 0).length)], [t("Late invoices"), String(late.length), late.length > 0]]} />
      {unpaid.length > 0 && <ChartCard title={t("What customers owe")} note={t("Unpaid invoices by how long they are due.")}><Columns data={buckets} format={rupees} /></ChartCard>}
      <div className={`${card} overflow-hidden`}>{rows.length ? <ul className="divide-y divide-line">{rows.map((i) => {
        const days = Math.round((Date.parse(now) - Date.parse(i.due_on)) / 864e5);
        return <li key={i.id}><button type="button" onClick={() => setOpen(i.id)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-cloth sm:px-5"><span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{i.customer}</strong><span className="block truncate text-ink-soft">{i.number}, {t("due")} {dueDay(i.due_on)}</span></span><span className="flex flex-col items-end gap-1"><span className={amount}>{rupees(left(i) || i.total)}</span>{i.cancelled_at ? <Pill tone="plain">{t("Cancelled")}</Pill> : !left(i) ? <Pill tone="ok">{t("Paid")}</Pill> : days > 0 ? <Pill tone="bad">{t("{n} days late", { n: days })}</Pill> : <Pill tone="wait">{t(i.paid ? "Part paid" : "Not paid")}</Pill>}</span></button></li>;
      })}</ul> : <Empty action={<Link href="/quotes" transitionTypes={["nav-forward"]} className={soft}>{t("Quotations")}</Link>}>{t("No invoices yet. Open an accepted quotation and choose Make invoice.")}</Empty>}</div>
      {open && <InvoiceDialog key={open.id} i={open} changed={() => list.mutate()} onClose={() => { setOpen(undefined); list.mutate(); }} />}
    </>;
  }}</Ready>;
}
function InvoiceDialog({ i, changed, onClose }: { i: Invoice; changed: () => void; onClose: () => void }) {
  const t = useT();
  const paid = useApi<Paid[]>(`quotes/${i.quote_id}/payments`);
  const [paying, setPaying] = useState(false);
  const [then, setThen] = useState<"" | "credit" | "transport">("");
  const has = useHas();
  const [sending, setSending] = useState<Parameters<typeof SendDocument>[0]["doc"]>();
  const chats = useMe()?.role === "admin"; // accounts has no customer chats
  if (sending) return <SendDocument customer={i.customer_id} doc={sending} onClose={() => setSending(undefined)} />;
  if (then === "credit") return <CreditDialog i={i} stock={has("stock")} onClose={() => { setThen(""); changed(); }} />;
  if (then === "transport") return <TransportDialog i={i} onClose={() => { setThen(""); changed(); }} />;
  if (paying) return <Payment q={{ id: i.quote_id, left: left(i) }} onClose={onClose} />;
  return <Dialog title={i.number} onClose={onClose}>
    <p className="text-xl font-semibold">{i.customer}</p><p className="mt-1 text-ink-soft">{t("Total")} {rupees(i.total)}, {i.credited > 0 && `${t("Credit notes")} ${rupees(i.credited)}, `}{t("still to pay")} {rupees(left(i))}</p>
    {Object.values(i.transport).some(Boolean) && <p className="mt-1 text-ink-soft">{[i.transport.transporter, i.transport.vehicle_no, i.transport.lr_no && `LR ${i.transport.lr_no}`, i.transport.eway_no].filter(Boolean).join(", ")}</p>}
    {i.cancelled_at && <p className="mt-2 text-block">{t("Cancelled")}: {i.cancel_reason}</p>}
    <div className="mt-4 flex flex-wrap gap-2">{left(i) > 0 && <button type="button" className={primary} onClick={() => setPaying(true)}>{t("Record payment")}</button>}<InvoicePdf id={i.id} />{!i.cancelled_at && <button type="button" className={quiet} onClick={() => setSending({ kind: "invoices", id: i.id, number: i.number })}><PaperPlaneTilt size={20} aria-hidden="true" />{t("Send on WhatsApp")}</button>}{!i.cancelled_at && <button type="button" className={quiet} onClick={() => setThen("transport")}>{t("Transport details")}</button>}{!i.cancelled_at && i.credited < i.total && <button type="button" className={quiet} onClick={() => setThen("credit")}>{t("Make credit note")}</button>}{chats && <Link href={`/inbox?c=${i.customer_id}`} className={quiet}>{t("Open chat")}</Link>}</div>
    <CreditList i={i} onSend={(c) => setSending({ kind: "credits", id: c.id, number: c.number })} changed={changed} />
    <h3 className="mt-6 mb-1 font-semibold">{t("Payments")}</h3>
    <Ready from={paid}>{(rows) => rows.length ? <ul className="divide-y divide-line">{rows.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-x-3 py-2"><span className={`flex-1 ${p.voided_at ? "text-ink-soft line-through" : ""}`}>{dueDay(p.paid_on)}, {t(p.method)} {p.note}</span><span className={`${amount} ${p.voided_at ? "text-ink-soft line-through" : ""}`}>{rupees(p.amount)}</span>{!p.voided_at && <><a href={`/api/payments/${p.id}/pdf`} target="_blank" rel="noopener" className="flex min-h-11 items-center px-2 font-medium text-thread hover:underline">{t("Receipt")}</a><button type="button" className="min-h-11 px-2 font-medium text-thread hover:underline" onClick={() => setSending({ kind: "payments", id: p.id, number: p.number })}>{t("Send")}</button></>}{!p.voided_at && <button type="button" className="min-h-11 px-2 font-medium text-block hover:underline" onClick={async () => await ask(t("Cross out this payment of {amount}? The customer owes it again.", { amount: rupees(p.amount) }), t("Cross out")) && act(() => api(`payments/${p.id}/void`, "POST").then(onClose), "Payment crossed out", t)}>{t("Cross out")}</button>}</li>)}</ul> : <p className="text-ink-soft">{t("No payments yet.")}</p>}</Ready>
    {!i.cancelled_at && !i.credited && <details className="mt-6 border-t border-line pt-2"><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Cancel this invoice")}</summary><Saver submit={t("Cancel invoice")} after={onClose} save={(v) => api(`invoices/${i.id}/cancel`, "POST", { reason: v.reason })}><Field label={t("Reason")}><input name="reason" required className={field} /></Field></Saver></details>}
  </Dialog>;
}

const categories = ["Parts and material", "Marketing", "Transport", "Salary", "Rent and power", "Repairs", "Other"];
function Bills() {
  const t = useT();
  const list = useApi<Bill[]>("bills");
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState(categories[0]);
  const [paying, setPaying] = useState<Bill>();
  const close = () => { setAdding(false); list.mutate(); };
  return <Ready from={list}>{(all) => {
    const due = all.filter((b) => !b.paid_on), late = due.filter((b) => (b.due_on ?? b.billed_on) < today());
    const sum = (rows: Bill[]) => rupees(rows.reduce((n, b) => n + b.amount, 0));
    const byCategory = [...new Set(all.map((b) => b.category))].map((category) => ({ label: t(category), value: all.filter((b) => b.category === category).reduce((n, b) => n + b.amount, 0) })).sort((a, b) => b.value - a.value);
    return <>
      <Figures items={[[t("You owe"), sum(due)], [t("Late"), sum(late), late.length > 0], [t("Unpaid bills"), String(due.length)], [t("Paid this month"), sum(all.filter((b) => b.paid_on?.startsWith(today().slice(0, 7))))]]} />
      {byCategory.length > 0 && <ChartCard title={t("Where money goes")} note={t("Bills and expenses by type.")}><Donut data={byCategory} format={rupees} center={t("Spent")} /></ChartCard>}
      <button type="button" className={primary} onClick={() => setAdding(true)}><Plus size={20} weight="bold" aria-hidden="true" />{t("Add bill or expense")}</button>
      <div className={card}>{all.length ? <ul className="divide-y divide-line">{all.map((b) => <li key={b.id} className="flex items-center gap-x-4 gap-y-1 px-4 py-3 max-sm:flex-wrap sm:px-5"><span className="min-w-0 flex-1 max-sm:basis-[58%]"><strong className="block truncate font-semibold">{b.payee}</strong><span className="block truncate text-ink-soft">{t(b.category)}, {b.paid_on ? `${t("paid")} ${dueDay(b.paid_on)}${b.paid_by && `, ${t(b.paid_by)}`}` : `${t("due")} ${dueDay(b.due_on ?? b.billed_on)}`}</span></span><span className={amount}>{rupees(b.amount)}</span>
        <span className="ml-auto flex shrink-0 items-center gap-2"><a href={`/api/bills/${b.id}/pdf`} target="_blank" rel="noopener" aria-label={`${t("Voucher")}: ${b.payee}`} title={t("Voucher")} className="grid size-11 shrink-0 place-items-center rounded-label text-ink-soft hover:bg-cloth hover:text-ink"><FilePdf size={22} aria-hidden="true" /></a>
        <button type="button" className={b.paid_on ? quiet : soft} onClick={() => b.paid_on ? act(() => api(`bills/${b.id}/paid`, "POST", { paid_on: null }).then(() => list.mutate()), "Marked as not paid", t) : setPaying(b)}>{t(b.paid_on ? "Undo" : "Paid")}</button></span></li>)}</ul> : <Empty>{t("No bills yet.")}</Empty>}</div>
      {paying && <Dialog title={t("Pay {name}", { name: paying.payee })} onClose={() => setPaying(undefined)}><Saver submit={t("Mark as paid")} after={() => { setPaying(undefined); list.mutate(); }} save={(v) => api(`bills/${paying.id}/paid`, "POST", { paid_on: v.day, paid_by: v.method, paid_ref: v.ref })}>
        <p className="type-data text-xl font-semibold">{rupees(paying.amount)}</p>
        <div className="grid grid-cols-2 gap-4"><Field label={t("Paid on")}><input name="day" type="date" required defaultValue={today()} max={today()} className={field} /></Field><Field label={t("How")}><select name="method" className={field}>{payMethods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field></div>
        <Field label={t("UTR, cheque number or note")}><input name="ref" maxLength={100} className={field} /></Field></Saver></Dialog>}
      {adding && <Dialog title={t("Add bill or expense")} onClose={close}><Saver submit={t("Save bill")} after={close} save={(v) => api("bills", "POST", { payee: v.payee, category: v.category, source: v.source ?? "", amount: toPaise(v.amount), gst: toPaise(v.gst || "0"), bill_no: v.bill_no, billed_on: v.billed_on, due_on: v.due_on || null, paid_on: v.paid_by ? v.billed_on : null, paid_by: v.paid_by })}>
        <Field label={t("Paid to")}><input name="payee" required autoFocus className={field} /></Field>
        <div className="grid grid-cols-2 gap-4"><Field label={t("Total with GST (₹)")}><input name="amount" required inputMode="decimal" className={field} /></Field><Field label={t("GST in it (₹)")}><input name="gst" inputMode="decimal" className={field} /></Field><Field label={t("Bill date")}><input name="billed_on" type="date" required defaultValue={today()} max={today()} className={field} /></Field><Field label={t("Pay by")}><input name="due_on" type="date" className={field} /></Field><Field label={t("Type")}><select name="category" value={kind} onChange={(e) => setKind(e.target.value)} className={field}>{categories.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></Field><Field label={t("Bill number")}><input name="bill_no" className={field} /></Field></div>
        {kind === "Marketing" && <Field label={t("Which source was this for?")}><select name="source" className={field}><option value="">{t("Not sure")}</option>{sources.map((s) => <option key={s} value={s}>{t(s)}</option>)}</select></Field>}
        <Field label={t("Already paid on the bill date?")}><select name="paid_by" className={field}><option value="">{t("Not paid yet")}</option>{payMethods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field></Saver></Dialog>}
    </>;
  }}</Ready>;
}

function Accounts() {
  const t = useT();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [closing, setClosing] = useState(false);
  const books = useApi<Books>(`accounts?month=${month}`);
  return <>
    <div className="flex flex-wrap items-end gap-3"><Field label={t("Month")}><input type="month" value={month} max={today().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className={field} /></Field><Downloads report="accounts" query={`?month=${month}`} /></div>
    <Ready from={books}>{(b) => <>
      <Figures items={[[t("Sales before GST"), rupees(b.sales)], [t("GST on sales"), rupees(b.cgst + b.sgst + b.igst)], [t("GST on bills"), rupees(b.input)], [t("Difference"), rupees(b.cgst + b.sgst + b.igst - b.input)]]} />
      <div className={`${card} p-4 sm:p-5`}><dl className="grid gap-3 sm:grid-cols-3">{([["CGST", b.cgst], ["SGST", b.sgst], ["IGST", b.igst]] as const).map(([l, v]) => <div key={l} className="flex justify-between sm:block"><dt className="text-ink-soft">{l}</dt><dd className="type-data font-semibold">{rupees(v)}</dd></div>)}</dl><p className="mt-4 text-ink-soft">{t("This is a working summary, not a GST return. Your accountant decides which GST on bills can be claimed.")}</p></div>
      {b.missing.length > 0 && <div className="rounded-2xl bg-review-tint p-4 text-review sm:p-5"><strong>{t("Invoices without the customer's GSTIN")}</strong><p>{b.missing.map((m) => `${m.number} (${m.customer})`).join(", ")}</p></div>}
      {b.closed_through && b.closed_through >= b.last ? <p className="font-medium text-ok">{t("This month is closed. Nothing in it can change.")}</p> : b.last < today() && <button type="button" className={quiet} onClick={() => setClosing(true)}>{t("Close this month")}</button>}
      {closing && <Dialog title={t("Close this month")} onClose={() => setClosing(false)}><p>{t("Entries in this month and all earlier months will be locked. This can't be undone here.")}</p><button type="button" className={`${primary} mt-5`} onClick={() => act(() => api("accounts/close", "POST", { month }).then(() => { setClosing(false); books.mutate(); }), "Month closed", t)}>{t("Close this month")}</button></Dialog>}
    </>}</Ready>
  </>;
}

export function CompanyDetails() {
  const t = useT();
  const info = useApi<Company>("business");
  if (info.isLoading) return <Loading />;
  return <Ready from={info}>{(b) => <div className={`${card} max-w-2xl p-4 sm:p-6`}><Saver submit={t("Save details")} after={() => { info.mutate(); act(async () => {}, "Company details saved", t); }} save={(v) => api("business", "PUT", { legal_name: v.legal_name, address: v.address, gstin: v.gstin, state_code: v.state_code, bank: v.bank, terms: v.terms, upi: v.upi, lut_no: v.lut_no, min_margin: Number(v.min_margin) })}>
    <p className="text-ink-soft">{t("These print on every quotation and invoice.")}</p>
    <Field label={t("Company name")}><input name="legal_name" required defaultValue={b.legal_name} className={field} /></Field><Field label={t("Address")}><textarea name="address" required rows={3} defaultValue={b.address} className={field} /></Field>
    <div className="grid gap-4 sm:grid-cols-2"><Field label="GSTIN"><input name="gstin" maxLength={15} defaultValue={b.gstin} className={`${field} uppercase`} /></Field><Field label={t("State")}><StateSelect value={b.state_code} /></Field></div>
    <Field label={t("UPI ID (prints a payment code on invoices)")}><input name="upi" defaultValue={b.upi} placeholder="name@bank" autoCapitalize="none" className={field} /></Field>
    <Field label={t("LUT number, for exports without GST (optional)")}><input name="lut_no" maxLength={40} defaultValue={b.lut_no} className={`${field} uppercase`} /></Field>
    <Field label={t("Bank details")}><textarea name="bank" rows={3} defaultValue={b.bank} className={field} /></Field><Field label={t("Terms")}><textarea name="terms" rows={3} defaultValue={b.terms} className={field} /></Field>
    <Field label={t("Lowest margin % without approval (0 turns this off)")}><input name="min_margin" required inputMode="numeric" pattern="[0-9]{1,2}" defaultValue={b.min_margin} className={field} /></Field></Saver></div>}</Ready>;
}
