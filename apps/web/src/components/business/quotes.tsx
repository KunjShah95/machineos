"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Plus, PaperPlaneTilt, Trash } from "@phosphor-icons/react";
import { useHas, api, dayOf, dueDay, useApi, useMe, type Customer } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { setKept, useKept } from "@/lib/keep";
import { payMethods, rupees, sources, states, toPaise, totals, type Line } from "@/lib/money";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, soft, Tabs } from "../crm/parts";
import { act, amount, card, Empty, inDays, Pill, Ready, type Product, type Quotation } from "./bits";
import { PdfLink, SendDocument } from "./documents";
import { PoDialog, TermFields, termText } from "./po";
import { termKeys, termNames, type Terms } from "@/lib/po";

const names = { draft: "Draft", sent: "Sent", accepted: "Accepted", lost: "Lost" } as const;
const tone = { draft: "plain", sent: "blue", accepted: "ok", lost: "bad" } as const;
const State = ({ q }: { q: Quotation }) => { const t = useT(); return q.blocked && q.status === "draft" ? <Pill tone="wait">{t("Needs approval")}</Pill> : <Pill tone={tone[q.status]}>{t(names[q.status])}</Pill>; };

export function Quotes() {
  const id = useSearchParams().get("q");
  const quote = useApi<Quotation>(id && id !== "new" ? `quotes/${id}` : null);
  if (id === "new") return <Editor />;
  return id ? <Ready key={id} from={quote}>{(q) => <Detail q={q} refresh={() => quote.mutate()} />}</Ready> : <List />;
}

function List() {
  const t = useT();
  const me = useMe();
  const quotes = useApi<Quotation[]>("quotes", 15000);
  const [show, setShow] = useState("all");
  const [prices, setPrices] = useState(false);
  return (
    <>
      <PageHead title={t("Quotations")}>
        {me && me.role !== "accounts" && <div className="flex gap-2"><button type="button" className={quiet} onClick={() => setPrices(true)}>{t("Price list")}</button><Link href="/quotes?q=new" transitionTypes={["nav-forward"]} className={primary}><Plus size={20} weight="bold" aria-hidden="true" />{t("New quotation")}</Link></div>}
      </PageHead>
      <Ready from={quotes}>{(all) => {
        const rows = all.filter((q) => show === "all" || q.status === show);
        const n = (s: string) => all.filter((q) => q.status === s).length;
        return <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
          <div className="overflow-x-auto"><Tabs value={show} onChange={setShow} options={[["all", t("All"), all.length], ["draft", t("Draft"), n("draft")], ["sent", t("Sent"), n("sent")], ["accepted", t("Accepted"), n("accepted")], ["lost", t("Lost"), n("lost")]]} /></div>
          <div className={card}>{rows.length ? <ul className="divide-y divide-line">{rows.map((q) => (
            <li key={q.id}><Link href={`/quotes?q=${q.id}`} transitionTypes={["nav-forward"]} className="flex min-h-18 items-center gap-4 px-4 py-3 hover:bg-cloth sm:px-5">
              <span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{q.customer}</strong><span className="block truncate text-ink-soft">{q.number}, {dayOf(q.created_at)}</span></span>
              <span className="flex flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-5"><span className={amount}>{rupees(q.total)}</span><State q={q} /></span>
            </Link></li>))}</ul> : <Empty>{t(all.length ? "Nothing here." : "Make your first quotation. It takes a customer and one machine.")}</Empty>}</div>
        </div>;
      }}</Ready>
      {prices && <Dialog title={t("Price list")} onClose={() => setPrices(false)}><Prices admin={me?.role === "admin"} /></Dialog>}
    </>
  );
}

/** Rows copied from Excel arrive separated by tabs. */
function parseRows(text: string) {
  return text.split(/\r?\n/).filter((r) => r.trim()).map((row, i) => {
    const [name = "", hsn = "", price = "", cost = "", gst = ""] = row.split("\t").map((c) => c.trim());
    const p = { name, hsn, price: toPaise(price), cost: toPaise(cost || "0"), gst_pct: Number(gst.replace("%", "") || 18) };
    if (!name || !price || ![p.price, p.cost, p.gst_pct].every(Number.isFinite)) return i ? row : null; // a first row of headings is skipped
    return p;
  }).filter((r) => r !== null);
}
function Prices({ admin }: { admin: boolean }) {
  const t = useT();
  const list = useApi<Product[]>("products");
  const own = useMe()?.settings.fields?.product ?? [];
  const [pasted, setPasted] = useState("");
  const rows = parseRows(pasted);
  const bad = rows.find((r) => typeof r === "string");
  const [made, setMade] = useState(0);
  return (
    <div className="space-y-6">
      <Ready from={list}>{(items) => items.length ? <ul className="divide-y divide-line">{items.map((p) => <li key={p.id} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1"><strong className="block font-semibold">{p.name}</strong><span className="text-ink-soft">HSN {p.hsn || "-"}, GST {p.gst_pct}%{own.filter((f) => p.extra[f.key]).map((f) => `, ${f.label}: ${p.extra[f.key]}`).join("")}{p.cost !== undefined && `, ${t("cost")} ${p.cost ? rupees(p.cost) : t("not set")}`}</span></span><span className={amount}>{rupees(p.price)}</span>
        {admin && <button type="button" aria-label={`${t("Remove")} ${p.name}`} className="grid size-11 place-items-center rounded-label hover:bg-cloth" onClick={() => act(() => api(`products/${p.id}`, "PATCH", { active: false }).then(() => list.mutate()), "Removed from the price list", t)}><Trash size={20} /></button>}</li>)}</ul> : <Empty>{t("No machines or parts yet.")}</Empty>}</Ready>
      {admin && <>
        <Saver key={made} submit={t("Save to price list")} after={() => { list.mutate(); setMade(made + 1); }} save={(v) => api("products", "POST", [{ name: v.name, hsn: v.hsn, price: toPaise(v.price), cost: toPaise(v.cost || "0"), gst_pct: Number(v.gst), extra: Object.fromEntries(own.map((f) => [f.key, v[`x_${f.key}`] ?? ""])) }])}>
          <Field label={t("Machine or part")}><input name="name" required className={field} /></Field>
          <div className="grid grid-cols-2 gap-4"><Field label={t("Selling price (₹)")}><input name="price" required inputMode="decimal" className={field} /></Field><Field label={t("Your cost (₹)")}><input name="cost" inputMode="decimal" className={field} /></Field><Field label={t("HSN code")}><input name="hsn" maxLength={8} inputMode="numeric" className={field} /></Field><Field label={t("GST %")}><input name="gst" required defaultValue="18" inputMode="decimal" className={field} /></Field>{own.map((f) => <Field key={f.key} label={f.label}><input name={`x_${f.key}`} maxLength={500} className={field} /></Field>)}</div>
        </Saver>
        <details><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Paste a list from Excel")}</summary>
          <Field label={t("Columns in this order: name, HSN, selling price, cost, GST %")}><textarea rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} className={field} /></Field>
          <Problem>{bad && `${t("Check this row:")} ${String(bad)}`}</Problem>
          <button type="button" disabled={!rows.length || !!bad} className={`${soft} mt-3`} onClick={() => act(() => api("products", "POST", rows as object[]).then(() => { setPasted(""); list.mutate(); }), "Price list saved", t)}>{t("Save {n} rows", { n: rows.length })}</button>
        </details>
      </>}
    </div>
  );
}

type Draft = { product_id: string | null; name: string; hsn: string; qty: string; price: string; gst: string; discount: string };
const blank: Draft = { product_id: null, name: "", hsn: "", qty: "1", price: "", gst: "18", discount: "0" };
const toDraft = (l: Line): Draft => ({ product_id: l.product_id, name: l.name, hsn: l.hsn, qty: String(l.qty), price: String(l.price / 100), gst: String(l.gst_pct), discount: String(l.discount_pct) });
const toLine = (d: Draft): Line => ({ product_id: d.product_id, name: d.name.trim(), hsn: d.hsn.trim(), qty: Number(d.qty) || 0, price: toPaise(d.price) || 0, gst_pct: Number(d.gst) || 0, discount_pct: Number(d.discount) || 0 });

function Editor({ q, done }: { q?: Quotation; done?: () => void }) {
  const t = useT();
  const router = useRouter();
  const wanted = useSearchParams().get("c") ?? "";
  const { data: customers } = useApi<Customer[]>("customers?q=");
  const { data: products } = useApi<Product[]>("products");
  const [who, setWho] = useState(q?.customer_id ?? wanted);
  const [exporting, setExporting] = useState(q?.export ?? false);
  const [found] = useKept<{ lines: Draft[]; notes: string } | null>(`quote:${wanted}`, null); // read from the customer's messages
  const [lines, setLines] = useState<Draft[]>(q ? q.lines.map(toDraft) : found?.lines.length ? found.lines : [blank]);
  const [terms, setTerms] = useState<Terms>(q?.terms ?? {});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (i: number, c: Partial<Draft>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...c } : l)));
  const sum = totals(lines.map(toLine), exporting);
  const pick = (i: number, name: string) => {
    const p = products?.find((x) => x.name === name);
    change(i, p ? { product_id: p.id, name, hsn: p.hsn, price: String(p.price / 100), gst: String(p.gst_pct) } : { product_id: null, name });
  };
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try {
      const body = { customer_id: who, export: exporting, lines: lines.map(toLine), notes: String(f.get("notes")), terms, valid_until: String(f.get("valid")) };
      if (q) { await api(`quotes/${q.id}`, "PATCH", body); done?.(); }
      else { setKept(`quote:${wanted}`, null); router.replace(`/quotes?q=${(await api<{ id: string }>("quotes", "POST", body)).id}`); }
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <form onSubmit={save}>
      <PageHead title={q ? q.number : t("New quotation")}>{q ? <button type="button" onClick={done} className={quiet}>{t("Cancel")}</button> : <Link href="/quotes" transitionTypes={["nav-back"]} className={quiet}><ArrowLeft size={20} aria-hidden="true" />{t("Quotations")}</Link>}</PageHead>
      <div className="mx-auto grid max-w-5xl gap-5 p-4 lg:p-6">
        <div className={`${card} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>
          <Field label={t("Customer")}><select required value={who} onChange={(e) => setWho(e.target.value)} className={field}><option value="">{t("Choose a customer")}</option>{customers?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company && `, ${c.company}`}</option>)}</select></Field>
          <Field label={t("Price valid until")}><input name="valid" type="date" required defaultValue={q?.valid_until ?? inDays(15)} className={field} /></Field>
        </div>
        <datalist id="products">{products?.map((p) => <option key={p.id} value={p.name} />)}</datalist>
        <ul className="grid gap-3">{lines.map((l, i) => (
          <li key={i} className={`${card} grid grid-cols-2 items-end gap-3 p-4 sm:p-5 lg:grid-cols-[1fr_5rem_9rem_6rem_5.5rem_auto]`}>
            <div className="col-span-2 lg:col-span-1"><Field label={t("Machine or part")}><input required list="products" value={l.name} onChange={(e) => pick(i, e.target.value)} className={field} /></Field></div>
            <Field label={t("Quantity")}><input required inputMode="numeric" pattern="[1-9][0-9]*" value={l.qty} onChange={(e) => change(i, { qty: e.target.value })} className={field} /></Field>
            <Field label={t("Price each (₹)")}><input required inputMode="decimal" pattern="[0-9,]+(\.[0-9]{1,2})?" value={l.price} onChange={(e) => change(i, { price: e.target.value })} className={field} /></Field>
            <Field label={t("Discount %")}><input inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" value={l.discount} onChange={(e) => change(i, { discount: e.target.value })} className={field} /></Field>
            <Field label={t("GST %")}><input disabled={exporting} inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" value={exporting ? "0" : l.gst} onChange={(e) => change(i, { gst: e.target.value })} className={field} /></Field>
            {lines.length > 1 && <button type="button" aria-label={`${t("Remove")} ${l.name}`} onClick={() => setLines(lines.filter((_, n) => n !== i))} className="grid size-11 place-items-center justify-self-end rounded-label hover:bg-cloth"><Trash size={20} /></button>}
          </li>))}</ul>
        <button type="button" onClick={() => setLines([...lines, blank])} className={`${soft} justify-self-start`}><Plus size={18} weight="bold" aria-hidden="true" />{t("Add another item")}</button>
        <div className={`${card} p-4 sm:p-5`}><h2 className="mb-3 font-semibold">{t("Terms")}</h2><TermFields terms={terms} onChange={setTerms} /></div>
        <div className={`${card} grid gap-5 p-4 sm:grid-cols-2 sm:p-5`}>
          <div className="grid content-start gap-3"><Field label={t("Other notes")}><textarea name="notes" rows={4} defaultValue={q?.notes ?? found?.notes} className={field} /></Field><label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={exporting} onChange={(e) => setExporting(e.target.checked)} className="size-5 accent-thread" />{t("Export order, without GST")}</label></div>
          <div><Sum taxable={sum.taxable} gst={sum.gst} total={sum.total} /><Problem>{error && t(error)}</Problem><button disabled={busy} className={`${primary} mt-4 w-full`}>{t("Save quotation")}</button></div>
        </div>
      </div>
    </form>
  );
}
function Sum({ taxable, gst, total }: { taxable: number; gst: number; total: number }) {
  const t = useT();
  return <dl className="space-y-2">{([["Before GST", taxable], ["GST", gst]] as const).map(([l, v]) => <div key={l} className="flex justify-between text-ink-soft"><dt>{t(l)}</dt><dd className="type-data">{rupees(v)}</dd></div>)}<div className="flex items-baseline justify-between border-t border-line pt-3"><dt className="font-semibold">{t("Total")}</dt><dd className="type-data text-2xl font-semibold">{rupees(total)}</dd></div></dl>;
}

function Detail({ q, refresh }: { q: Quotation & { buyer?: { gstin: string; state_code: string; address: string } }; refresh: () => void }) {
  const t = useT();
  const role = useMe()?.role;
  const admin = role === "admin";
  const has = useHas();
  const books = has("money") && (admin || role === "accounts"); // invoices and payments
  const sells = admin || role === "sales";
  const [open, setOpen] = useState<"" | "po" | "edit" | "lost" | "invoice" | "pay" | "billing" | "send" | "sendInvoice">("");
  const close = () => { setOpen(""); refresh(); };
  const move = (status: string, done: string, reason = "") => act(() => api(`quotes/${q.id}/status`, "POST", { status, reason }).then(refresh), done, t);
  if (open === "edit") return <Editor q={q} done={close} />;
  return (
    <>
      <PageHead title={q.number}><Link href="/quotes" transitionTypes={["nav-back"]} className={quiet}><ArrowLeft size={20} aria-hidden="true" />{t("Quotations")}</Link></PageHead>
      <div className="mx-auto grid max-w-5xl items-start gap-5 p-4 lg:grid-cols-[1fr_20rem] lg:p-6">
        <div className={card}>
          <div className="flex items-start justify-between gap-3 p-4 sm:p-5"><div><h2 className="text-xl font-semibold">{q.customer}</h2><p className="text-ink-soft">{q.company}</p></div><State q={q} /></div>
          <ul className="divide-y divide-line border-y border-line">{q.lines.map((l, i) => <li key={i} className="flex justify-between gap-4 px-4 py-3 sm:px-5"><span><strong className="block font-semibold">{l.name}</strong><span className="text-ink-soft">{l.qty} x {rupees(l.price)}{l.discount_pct > 0 && `, ${l.discount_pct}% ${t("off")}`}</span></span><span className={amount}>{rupees(totals([l], true).taxable)}</span></li>)}</ul>
          <div className="p-4 sm:p-5"><Sum taxable={q.taxable} gst={q.gst} total={q.total} />
            {q.cost !== undefined && <p className="mt-4 rounded-label bg-cloth px-3 py-2">{q.lines.some((l) => !l.cost) ? t("Margin unknown: some items have no cost.") : `${t("Margin")}: ${rupees(q.taxable - q.cost)} (${q.taxable ? Math.round(((q.taxable - q.cost) / q.taxable) * 100) : 0}%)`} <span className="text-ink-soft">{t("Only admins see this.")}</span></p>}
            {termKeys.some((k) => q.terms[k] !== undefined) && <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-4">{termKeys.filter((k) => q.terms[k] !== undefined).map((k) => <div key={k}><dt className="text-sm text-ink-soft">{t(termNames[k])}</dt><dd className="font-medium">{termText(k, q.terms[k]!, t)}</dd></div>)}</dl>}
            {q.notes && <p className="mt-4 whitespace-pre-line">{q.notes}</p>}{q.lost_reason && <p className="mt-4"><strong>{t("Why it was lost")}:</strong> {q.lost_reason}</p>}</div>
        </div>
        <div className={`${card} grid gap-2.5 p-4 sm:p-5`}>
          <p className="text-ink-soft">{t("Valid until")} {dueDay(q.valid_until)}</p>
          {q.blocked && q.status === "draft" && <p className="rounded-label bg-review-tint px-3 py-2 text-review">{t("Below the lowest margin. An admin must approve it before it is sent.")}</p>}
          {q.blocked && admin && q.status === "draft" && <button type="button" className={primary} onClick={() => act(() => api(`quotes/${q.id}/approve`, "POST").then(refresh), "Approved", t)}>{t("Approve this price")}</button>}
          {!q.blocked && <><PdfLink href={`quotes/${q.id}`} />{q.status !== "lost" && <button type="button" className={quiet} onClick={() => setOpen("send")}><PaperPlaneTilt size={20} aria-hidden="true" />{t("Send on WhatsApp")}</button>}</>}
          {q.status === "draft" && <>{!q.blocked && <button type="button" className={primary} onClick={() => move("sent", "Marked as sent")}>{t("Mark as sent")}</button>}<button type="button" className={quiet} onClick={() => setOpen("edit")}>{t("Edit")}</button></>}
          {q.status === "sent" && <>{has("orders") && <button type="button" className={soft} onClick={() => setOpen("po")}>{t("Check purchase order")}</button>}{sells && <button type="button" className={primary} onClick={() => move("accepted", "Order won")}>{t("Customer accepted")}</button>}<button type="button" className={quiet} onClick={() => setOpen("lost")}>{t("Order lost")}</button><button type="button" className={quiet} onClick={() => move("draft", "Back to draft")}>{t("Make changes")}</button></>}
          {sells && (q.status === "lost" || (q.status === "accepted" && !q.invoice_id && !q.paid)) && <button type="button" className={quiet} onClick={() => move("sent", "Marked as sent")}>{t("Undo")}: {t(names[q.status])}</button>}
          {q.status === "accepted" && <p className="rounded-label bg-cloth px-3 py-2">{t("Received")} {rupees(q.paid)}<br />{t("Still to pay")} <strong>{rupees(q.total - q.paid)}</strong></p>}
          {q.status === "accepted" && has("orders") && <><Link href="/orders" transitionTypes={["nav-forward"]} className={quiet}>{t("Open orders")}</Link><button type="button" className={quiet} onClick={() => setOpen("po")}>{t("Purchase order")}</button></>}
          {books && q.status === "accepted" && <>
            {q.invoice_id ? <><PdfLink href={`invoices/${q.invoice_id}`} label="Open invoice" /><button type="button" className={primary} onClick={() => setOpen("sendInvoice")}><PaperPlaneTilt size={20} aria-hidden="true" />{t("Send invoice")}</button></> : <button type="button" className={primary} onClick={() => setOpen("invoice")}>{t("Make invoice")}</button>}
            {q.paid < q.total && <button type="button" className={soft} onClick={() => setOpen("pay")}>{t("Record payment")}</button>}</>}
          <button type="button" className={quiet} onClick={() => setOpen("billing")}>{t("Billing details")}</button>
          {sells && <Link href={`/inbox?c=${q.customer_id}`} transitionTypes={["nav-forward"]} className={quiet}>{t("Open chat")}</Link>}
        </div>
      </div>
      {open === "lost" && <Dialog title={t("Order lost")} onClose={close}><Saver submit={t("Save")} after={close} save={(v) => api(`quotes/${q.id}/status`, "POST", { status: "lost", reason: v.reason })}><Field label={t("Why did they not order?")}><input name="reason" required autoFocus className={field} /></Field></Saver></Dialog>}
      {open === "invoice" && <Dialog title={t("Make invoice")} onClose={close}><Saver submit={t("Make invoice")} after={close} save={(v) => api(`quotes/${q.id}/invoice`, "POST", { due_days: Number(v.days) })}><p>{t("An invoice can't be edited later, only cancelled. Check the amount and billing details first.")}</p><p className="type-data text-2xl font-semibold">{rupees(q.total)}</p><Field label={t("Days to pay")}><input name="days" required defaultValue="30" inputMode="numeric" pattern="[0-9]+" className={field} /></Field></Saver></Dialog>}
      {open === "po" && <PoDialog q={q} onClose={close} />}
      {open === "send" && <SendDocument customer={q.customer_id} doc={{ kind: "quotes", id: q.id, number: q.number }} onClose={close} />}
      {open === "sendInvoice" && q.invoice_id && <SendDocument customer={q.customer_id} doc={{ kind: "invoices", id: q.invoice_id, number: "" }} onClose={close} />}
      {open === "pay" && <Payment q={{ id: q.id, left: q.total - q.paid }} onClose={close} />}
      {open === "billing" && <Dialog title={t("Billing details")} onClose={close}><Saver submit={t("Save")} after={close} save={({ source, ...v }) => api(`customers/${q.customer_id}/billing`, "PATCH", source ? { ...v, source } : v)}>
        <Field label={t("Address")}><textarea name="address" rows={3} required defaultValue={q.buyer?.address} className={field} /></Field><Field label="GSTIN"><input name="gstin" defaultValue={q.buyer?.gstin} maxLength={15} className={`${field} uppercase`} /></Field>
        <Field label={t("State")}><StateSelect value={q.buyer?.state_code} /></Field>{sells && <Field label={t("Where did this customer come from?")}><select name="source" className={field}><option value="">{t("No change")}</option>{sources.map((s) => <option key={s} value={s}>{t(s)}</option>)}</select></Field>}</Saver></Dialog>}
    </>
  );
}
export function StateSelect({ value }: { value?: string }) {
  const t = useT();
  return <select name="state_code" defaultValue={value} className={field}><option value="">{t("Choose a state")}</option>{Object.entries(states).map(([k, s]) => <option key={k} value={k}>{s}</option>)}</select>;
}
export function Payment({ q, onClose }: { q: { id: string; left: number }; onClose: () => void }) {
  const t = useT();
  return <Dialog title={t("Record payment")} onClose={onClose}><Saver submit={t("Save payment")} after={onClose} save={(v) => api(`quotes/${q.id}/payments`, "POST", { amount: toPaise(v.amount), paid_on: v.day, method: v.method, note: v.note })}>
    <Field label={t("Amount received (₹)")}><input name="amount" required autoFocus inputMode="decimal" defaultValue={q.left / 100} className={field} /></Field>
    <div className="grid grid-cols-2 gap-4"><Field label={t("Date received")}><input name="day" type="date" required defaultValue={inDays(0)} max={inDays(0)} className={field} /></Field><Field label={t("How")}><select name="method" className={field}>{payMethods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field></div>
    <Field label={t("UTR, cheque number or note")}><input name="note" className={field} /></Field></Saver></Dialog>;
}
