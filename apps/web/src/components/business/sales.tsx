"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, PaperPlaneTilt, Plus, Trash } from "@phosphor-icons/react";
import { api, dayOf, useApi, useHas, useMe, type Customer } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { channels, payMethods, rupees, states, toPaise } from "@/lib/money";
import { stageNames, type OrderStage } from "@/lib/orders";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, soft, Tabs } from "../crm/parts";
import { toast } from "../crm/toast";
import { amount, card, Empty, Figures, Pill, Ready, today, type Product } from "./bits";
import { ChartCard, Columns } from "./charts";
import { PdfLink, SendDocument } from "./documents";
import { Charges, decimal, money, num, ShipFields, UnitSelect, type ChargeDraft } from "./papers";
import { Payment } from "./quotes";
import type { ShipTo } from "@/lib/money";

type Sale = { id: string; number: string; channel: string; channel_ref: string; status: string; total: number; paid: number; credited: number; created_at: string; customer: string; city: string; by: string; order_id: string | null; stage: OrderStage | null; invoice_id: string | null; invoice: string | null; items: { name: string; qty: number; unit: string }[] };
const left = (s: Sale) => (s.status === "lost" ? 0 : Math.max(0, s.total - s.credited - s.paid));
const day = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const what = (s: Sale) => s.items.map((l) => `${l.qty} x ${l.name}`).join(", ");

export function Sales() {
  return useSearchParams().get("s") === "new" ? <NewSale /> : <List />;
}

function List() {
  const t = useT();
  const lang = useLang();
  const me = useMe();
  const list = useApi<Sale[]>("sales", 20000);
  const [show, setShow] = useState("all");
  const [open, setOpen] = useState<string>();
  const [importing, setImporting] = useState(false);
  return <>
    <PageHead title={t("Direct sales")}><div className="flex flex-wrap gap-2">{me?.role === "admin" && <button type="button" className={quiet} onClick={() => setImporting(true)}>{t("Bring in from Excel")}</button>}<Link href="/sales?s=new" transitionTypes={["nav-forward"]} className={primary}><Plus size={20} weight="bold" aria-hidden="true" />{t("New sale")}</Link></div></PageHead>
    <Ready from={list}>{(all) => {
      const live = all.filter((s) => s.status !== "lost"), now = today(), sum = (rows: Sale[]) => rupees(rows.reduce((n, s) => n + s.total - s.credited, 0));
      const groups: Record<string, Sale[]> = { all, unpaid: live.filter((s) => left(s) > 0), send: live.filter((s) => s.stage && s.stage !== "dispatched" && s.stage !== "installed") }, rows = groups[show], picked = all.find((s) => s.id === open);
      const [y, m] = now.split("-").map(Number);
      const byMonth = Array.from({ length: 6 }, (_, i) => new Date(y, m - 1 - (5 - i), 1)).map((d) => ({ label: d.toLocaleDateString("en-IN", { month: "short" }), value: live.filter((s) => day(s.created_at).startsWith(d.toLocaleDateString("en-CA").slice(0, 7))).reduce((n, s) => n + s.total - s.credited, 0) }));
      return <div className="flex max-w-[88rem] flex-col gap-5 p-4 lg:p-6">
        <Figures items={[[t("Sold today"), sum(live.filter((s) => day(s.created_at) === now))], [t("Sold this month"), sum(live.filter((s) => day(s.created_at).startsWith(now.slice(0, 7))))], [t("Still to collect"), rupees(live.reduce((n, s) => n + left(s), 0))], [t("To deliver"), String(groups.send.length)]]} />
        {byMonth.some((d) => d.value > 0) && <ChartCard className="max-sm:order-last" title={t("Sales by month")} note={t("Direct sales over the last 6 months.")}><Columns data={byMonth} format={rupees} /></ChartCard>}
        <div className="overflow-x-auto"><Tabs value={show} onChange={setShow} options={[["all", t("All"), all.length], ["unpaid", t("Not paid"), groups.unpaid.length], ["send", t("To deliver"), groups.send.length]]} /></div>
        <div className={`${card} overflow-hidden`}>{rows.length ? <ul className="divide-y divide-line">{rows.map((s) => (
          <li key={s.id}><button type="button" onClick={() => setOpen(s.id)} className="flex min-h-18 w-full items-center gap-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-cloth/70 active:bg-cloth sm:px-5"><span className="min-w-0 flex-1"><strong className="block truncate font-semibold text-ink">{s.customer}</strong><span className="block truncate text-[0.9375rem] text-ink-soft">{[t(s.channel), s.channel_ref || s.number, dayOf(s.created_at), what(s)].join(", ")}</span></span>
            <span className="flex flex-col items-end gap-1"><span className={amount}>{rupees(s.total)}</span>{s.status === "lost" ? <Pill tone="plain">{t("Cancelled")}</Pill> : left(s) ? <Pill tone="wait">{t(s.paid ? "Part paid" : "Not paid")}</Pill> : <Pill tone="ok">{t("Paid")}</Pill>}</span></button></li>))}</ul> : <Empty>{t(all.length ? "Nothing here." : "Sell over the counter, by phone or online. One form makes the sale, the invoice and the payment.")}</Empty>}</div>
        {picked && <SaleDialog s={picked} stage={picked.stage && stageNames[picked.stage][lang]} changed={() => list.mutate()} onClose={() => setOpen(undefined)} />}
      </div>;
    }}</Ready>
    {importing && <Dialog title={t("Bring in from Excel")} onClose={() => setImporting(false)}><Import onDone={() => { setImporting(false); list.mutate(); }} /></Dialog>}
  </>;
}

function SaleDialog({ s, stage, changed, onClose }: { s: Sale; stage: string | null; changed: () => void; onClose: () => void }) {
  const t = useT();
  const role = useMe()?.role;
  const books = role === "admin" || role === "accounts";
  const [then, setThen] = useState<"" | "send" | "pay">("");
  const [error, setError] = useState("");
  const sale = useApi<{ customer_id: string }>(then === "send" ? `quotes/${s.id}` : null);
  const close = () => { changed(); onClose(); };
  if (then === "send" && sale.data) return <SendDocument customer={sale.data.customer_id} doc={{ kind: "sales", id: s.id, number: s.invoice ?? s.number }} onClose={() => setThen("")} />;
  if (then === "pay") return <Payment q={{ id: s.id, left: left(s) }} onClose={close} />;
  return <Dialog title={s.number} onClose={onClose}>
    <p className="text-xl font-semibold">{s.customer}</p>
    <p className="text-ink-soft">{[t(s.channel), s.channel_ref, dayOf(s.created_at), s.by].filter(Boolean).join(", ")}</p>
    <ul className="mt-4 divide-y divide-line border-y border-line">{s.items.map((l, i) => <li key={i} className="flex justify-between gap-3 py-2.5"><span>{l.name}</span><span className="type-data">{l.qty} {l.unit}</span></li>)}</ul>
    <p className="mt-3 flex items-baseline justify-between"><span className="font-semibold">{t("Total")}</span><span className="type-data text-2xl font-semibold">{rupees(s.total)}</span></p>
    {s.credited > 0 && <p className="text-right text-ink-soft">{t("Credit notes")} {rupees(s.credited)}</p>}{left(s) > 0 && <p className="text-right font-medium text-review">{t("Still to pay")} {rupees(left(s))}</p>}
    <div className="mt-5 flex flex-wrap gap-2">
      <PdfLink href={`sales/${s.id}`} summary={s.invoice_id ? { kind: "Invoice", reference: s.number, customer: s.customer, total: s.total, cancelled: s.status === "lost" } : undefined} label={s.invoice_id ? "Open invoice" : "Open sales order"} />
      {s.status !== "lost" && <button type="button" className={quiet} onClick={() => setThen("send")}><PaperPlaneTilt size={20} aria-hidden="true" />{t("Send on WhatsApp")}</button>}
      {books && left(s) > 0 && <button type="button" className={primary} onClick={() => setThen("pay")}>{t("Record payment")}</button>}
      {books && !s.invoice_id && s.status !== "lost" && <button type="button" className={soft} onClick={() => api(`quotes/${s.id}/invoice`, "POST", { due_days: 0 }).then(() => { toast(t("Invoice made")); close(); }, (e) => setError(e.message))}>{t("Make invoice")}</button>}
      {s.order_id && <Link href={`/orders?o=${s.order_id}`} className={quiet}>{t("Order")}: {stage}</Link>}
    </div>
    <div className="mt-3"><Problem>{error && t(error)}</Problem></div>
    {role !== "accounts" && s.status !== "lost" && !s.invoice_id && !s.paid && <details className="mt-4 border-t border-line pt-2"><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Cancel this sale")}</summary><Saver submit={t("Cancel sale")} after={close} save={(v) => api(`sales/${s.id}/cancel`, "POST", v)}><Field label={t("Reason")}><input name="reason" required maxLength={300} className={field} /></Field></Saver></details>}
    {books && s.invoice_id && s.status !== "lost" && <p className="mt-4 text-ink-soft">{t("To take goods back, open the invoice in Money and make a credit note.")}</p>}
  </Dialog>;
}

type Row = { product_id: string | null; name: string; hsn: string; unit: string; qty: string; price: string; gst: string; discount: string };
const blank: Row = { product_id: null, name: "", hsn: "", unit: "Nos", qty: "1", price: "", gst: "18", discount: "0" };
const withGst = (p: Product) => Math.round((p.price * (100 + p.gst_pct)) / 100);
const online = ["Website", "Amazon", "Flipkart", "Meesho"];

function NewSale() {
  const t = useT();
  const router = useRouter();
  const has = useHas();
  const { data: customers } = useApi<Customer[]>(useMe()?.role === "accounts" ? null : "customers?q=");
  const { data: products } = useApi<Product[]>("products");
  const [rows, setRows] = useState<Row[]>([]);
  const [who, setWho] = useState("new");
  const [channel, setChannel] = useState<(typeof channels)[number]>("Counter");
  const [charges, setCharges] = useState<ChargeDraft[]>([]);
  const [ship, setShip] = useState<ShipTo | null>(null);
  const [deliver, setDeliver] = useState(false);
  const [invoice, setInvoice] = useState(true);
  const [paid, setPaid] = useState(true);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const change = (i: number, c: Partial<Row>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...c } : r)));
  const fromProduct = (p: Product): Row => ({ ...blank, product_id: p.id, name: p.name, hsn: p.hsn, unit: p.unit || "Nos", price: String(withGst(p) / 100), gst: String(p.gst_pct) });
  // Tapping the same product again adds one more.
  const tap = (p: Product) => { const i = rows.findIndex((r) => r.product_id === p.id); if (i < 0) setRows([...rows, fromProduct(p)]); else change(i, { qty: String(num(rows[i].qty) + 1) }); };
  const total = rows.reduce((n, r) => n + Math.round((num(r.qty) * (toPaise(r.price) || 0) * (100 - num(r.discount))) / 100), 0) + charges.reduce((n, c) => n + (toPaise(c.amount) || 0), 0);
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? "").trim();
    setState({ busy: true });
    try {
      const r = await api<{ number: string; invoice: string | null }>("sales", "POST", {
        customer_id: who === "new" ? null : who, buyer: who === "new" ? { name: v("name"), phone: v("phone"), address: v("address"), city: v("city"), state_code: v("state_code"), gstin: v("gstin") } : null,
        channel, ref: v("ref"), lines: rows.map((x) => ({ product_id: x.product_id, name: x.name.trim(), hsn: x.hsn, unit: x.unit, qty: num(x.qty), price: toPaise(x.price) || 0, gst_pct: num(x.gst), discount_pct: num(x.discount) })),
        charges: charges.map((c) => ({ name: c.name.trim(), amount: toPaise(c.amount) || 0, gst_pct: num(c.gst) })), deliver, ship_to: deliver ? ship : null, promised_on: v("promised_on") || null, invoice,
        due_days: num(v("due_days")), paid: paid ? { amount: toPaise(v("amount")), method: v("method"), note: v("note") } : null, notes: v("notes"),
      });
      toast(t("Sold. {number}", { number: r.invoice ?? r.number }));
      router.replace("/sales");
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={save}>
      <PageHead title={t("New sale")}><Link href="/sales" transitionTypes={["nav-back"]} className={quiet}><ArrowLeft size={20} aria-hidden="true" />{t("Direct sales")}</Link></PageHead>
      <div className="grid max-w-5xl items-start gap-5 p-4 lg:grid-cols-[1fr_21rem] lg:p-6">
        <div className="space-y-5">
          <section className={`${card} space-y-4 p-4 sm:p-5`}><h2 className="text-xl font-semibold">{t("What are they buying?")}</h2>
            {products && products.length > 0 && <ul className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">{products.map((p) => { const n = rows.filter((r) => r.product_id === p.id).reduce((s, r) => s + num(r.qty), 0); return <li key={p.id}><button type="button" onClick={() => tap(p)} className={`h-full w-full rounded-2xl border p-3 text-left hover:border-thread ${n ? "border-thread bg-thread-tint" : "border-line bg-white"}`}><strong className="line-clamp-2 font-semibold">{p.name}</strong><span className="mt-1 flex items-center justify-between gap-2"><span className="type-data text-ink-soft">{rupees(withGst(p))}</span>{n > 0 && <span className="type-data min-w-7 rounded-full bg-thread px-1.5 text-center font-semibold text-white">{n}</span>}</span></button></li>; })}</ul>}
            <ul className="space-y-3">{rows.map((r, i) => <li key={i} className="grid grid-cols-2 items-end gap-3 border-t border-line pt-3 sm:grid-cols-[5.5rem_1fr_6rem_auto]">
              <div className="col-span-2 sm:col-span-4">{r.product_id ? <strong className="font-semibold">{r.name}</strong> : <div className="grid gap-3 sm:grid-cols-[1fr_7rem_5rem]"><Field label={t("Item")}><input required maxLength={200} value={r.name} onChange={(e) => change(i, { name: e.target.value })} className={field} /></Field><Field label={t("Unit")}><UnitSelect value={r.unit} onChange={(unit) => change(i, { unit })} /></Field><Field label={t("GST %")}><input required {...money} value={r.gst} onChange={(e) => change(i, { gst: e.target.value })} className={field} /></Field></div>}</div>
              <Field label={t("Quantity")}><input required {...decimal} value={r.qty} onChange={(e) => change(i, { qty: e.target.value })} className={field} /></Field>
              <Field label={t("Price each with GST (₹)")}><input required {...money} value={r.price} onChange={(e) => change(i, { price: e.target.value })} className={field} /></Field>
              <Field label={t("Discount %")}><input {...money} value={r.discount} onChange={(e) => change(i, { discount: e.target.value })} className={field} /></Field>
              <button type="button" aria-label={`${t("Remove")} ${r.name}`} onClick={() => setRows(rows.filter((_, n) => n !== i))} className="grid size-11 place-items-center justify-self-end rounded-label hover:bg-cloth"><Trash size={20} /></button></li>)}</ul>
            <button type="button" className={quiet} onClick={() => setRows([...rows, blank])}><Plus size={18} weight="bold" aria-hidden="true" />{t("Something else")}</button>
            <Charges rows={charges} onChange={setCharges} label="With GST (₹)" /></section>
          <section className={`${card} space-y-4 p-4 sm:p-5`}><h2 className="text-xl font-semibold">{t("Who is buying?")}</h2>
            <div className="grid gap-4 sm:grid-cols-2"><Field label={t("Where was it sold?")}><select value={channel} onChange={(e) => { const c = e.target.value as (typeof channels)[number]; setChannel(c); if (online.includes(c) && has("orders")) setDeliver(true); }} className={field}>{channels.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></Field>
              {channel !== "Counter" && <Field label={t("Their order number")}><input name="ref" maxLength={80} className={field} /></Field>}</div>
            {customers && customers.length > 0 && <Field label={t("Customer")}><select value={who} onChange={(e) => setWho(e.target.value)} className={field}><option value="new">{t("Walk-in or new customer")}</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company && `, ${c.company}`}</option>)}</select></Field>}
            {who === "new" && <><div className="grid gap-4 sm:grid-cols-2"><Field label={t("Phone number (optional)")}><input name="phone" type="tel" maxLength={20} className={field} /></Field><Field label={t("Name (optional)")}><input name="name" maxLength={200} className={field} /></Field></div>
              <details open={deliver || total >= 5000000 || undefined}><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Address and GSTIN")}</summary><div className="grid gap-4 pt-2 sm:grid-cols-2"><div className="sm:col-span-2"><Field label={t("Address")}><textarea name="address" rows={2} maxLength={1000} required={invoice && total >= 5000000} className={field} /></Field></div><Field label={t("City")}><input name="city" maxLength={120} className={field} /></Field><Field label={t("State")}><select name="state_code" required={invoice && total >= 5000000} className={field}><option value="">{t("Choose a state")}</option>{Object.entries(states).map(([k, s]) => <option key={k} value={k}>{s}</option>)}</select></Field><Field label="GSTIN"><input name="gstin" maxLength={15} className={`${field} uppercase`} /></Field></div>
                {total >= 5000000 && <p className="mt-3 text-ink-soft">{t("From ₹50,000 an invoice needs the buyer's address and state.")}</p>}</details></>}
            {has("orders") && <label className="flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" checked={deliver} onChange={(e) => setDeliver(e.target.checked)} className="size-5 accent-thread" />{t("It has to be made or delivered")}</label>}
            {deliver && <><Field label={t("Promised date")}><input name="promised_on" type="date" className={field} /></Field><ShipFields ship={ship} onChange={setShip} /></>}
            <Field label={t("Note")}><input name="notes" maxLength={2000} className={field} /></Field></section>
        </div>
        <section className={`${card} space-y-4 p-4 sm:p-5 lg:sticky lg:top-4`}>
          <div><p className="text-ink-soft">{t("To pay, with GST")}</p><p className="type-data text-4xl font-semibold">{rupees(total)}</p></div>
          <label className="flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="size-5 accent-thread" />{t("They are paying now")}</label>
          {paid ? <><div className="grid grid-cols-2 gap-3"><Field label={t("Amount (₹)")}><input key={total} name="amount" required {...money} defaultValue={total / 100} className={field} /></Field><Field label={t("How")}><select name="method" className={field}>{payMethods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field></div><Field label={t("UTR, cheque number or note")}><input name="note" maxLength={200} className={field} /></Field></>
            : invoice && <Field label={t("Days to pay")}><input name="due_days" inputMode="numeric" pattern="[0-9]{1,3}" defaultValue="0" className={field} /></Field>}
          <label className="flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" checked={invoice} onChange={(e) => setInvoice(e.target.checked)} className="size-5 accent-thread" />{t("Make the GST invoice now")}</label>
          <Problem>{state.error && t(state.error)}</Problem>
          <button disabled={state.busy || !rows.length || !total} className={`${primary} min-h-14 w-full text-lg`}>{t(state.busy ? "Saving" : "Complete the sale")}</button>
        </section>
      </div>
    </form>
  );
}

function Import({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const rows = text.split(/\r?\n/).filter((r) => r.trim()).map((r) => r.split("\t").map((c) => c.trim())).filter((c, i) => i || !/order/i.test(c[0]) || /\d/.test(c[0]))
    .map(([ref = "", product = "", qty = "", price = "", name = "", phone = "", address = "", city = "", state = "", paid = ""]) => ({ ref, product, qty: num(qty), price: toPaise(price) || 0, name, phone, address, city, state, paid: /^(y|yes|paid|prepaid|हाँ|હા)$/i.test(paid) }));
  const bad = rows.find((r) => !r.ref || !r.product || !(r.qty > 0) || !(r.price > 0));
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState({ busy: true });
    try { toast(t("{added} added, {skipped} already there", await api<{ added: number; skipped: number }>("sales/import", "POST", { channel: f.get("channel"), invoice: f.get("invoice") === "on", rows }))); onDone(); }
    catch (err) { setState({ error: (err as Error).message }); }
  };
  return <form onSubmit={save} className="space-y-4">
    <p>{t("Download the order report from the marketplace, then copy the rows here. Use this column order: order number, product, quantity, price each with GST, customer, phone, address, city, state, paid (yes or no).")}</p>
    <Field label={t("Where was it sold?")}><select name="channel" defaultValue="Amazon" className={field}>{channels.filter((c) => c !== "Counter").map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></Field>
    <Field label={t("Rows from Excel")}><textarea rows={8} required autoFocus value={text} onChange={(e) => setText(e.target.value)} className={field} /></Field>
    <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="invoice" className="size-5 accent-thread" />{t("Make a GST invoice for each order")}</label>
    <p className="text-ink-soft">{t("Leave this off if the marketplace already makes your invoices. An order that is already here is skipped.")}</p>
    <Problem>{state.error ? t(state.error) : bad ? `${t("Check this row:")} ${[bad.ref, bad.product].filter(Boolean).join(", ")}` : rows.length > 500 && t("Bring in up to 500 rows at a time.")}</Problem>
    <button disabled={state.busy || !rows.length || !!bad || rows.length > 500} className={`${primary} w-full`}>{t("Bring in {n} rows", { n: rows.length })}</button>
  </form>;
}
