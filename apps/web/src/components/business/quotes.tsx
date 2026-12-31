"use client";

import feedback from "../feedback.module.css";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { ArrowCounterClockwise, ArrowLeft, ChatCircle, CopySimple, Factory, FileText, IdentificationCard, PencilSimple, Plus, PaperPlaneTilt, Trash } from "@phosphor-icons/react";
import { useHas, api, dayOf, dueDay, useApi, useMe, type Customer } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { setKept, useKept } from "@/lib/keep";
import { payMethods, rupees, sources, states, toPaise, totals, units, type Line, type ShipTo } from "@/lib/money";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, SearchField, soft, Tabs } from "../crm/parts";
import { act, amount, card, Empty, Figures, inDays, Pill, Ready, row, today, type Product, type Quotation } from "./bits";
import { ChartCard, Rows } from "./charts";
import { DocRow, SendDocument } from "./documents";
import { Balance, Charges, decimal, fromCharge, num, ShipFields, Sum, toCharge, UnitSelect, type ChargeDraft } from "./papers";
import { PoDialog, TermFields, termText } from "./po";
import { termKeys, termNames, type Terms } from "@/lib/po";
import { ask } from "../crm/confirm";

const names = { draft: "Draft", sent: "Sent", accepted: "Accepted", lost: "Lost" } as const;
const tone = { draft: "plain", sent: "blue", accepted: "ok", lost: "bad" } as const;
/** Sent, but the price is no longer promised. */
const expired = (q: Quotation) => q.status === "sent" && q.valid_until < today();
const State = ({ q }: { q: Quotation }) => { const t = useT(); return q.blocked && q.status === "draft" ? <Pill tone="wait">{t("Needs approval")}</Pill> : expired(q) ? <Pill tone="wait">{t("Expired")}</Pill> : <Pill tone={tone[q.status]}>{t(names[q.status])}</Pill>; };

export function Quotes() {
  const id = useSearchParams().get("q");
  const quote = useApi<Quotation>(id && id !== "new" ? `quotes/${id}` : null);
  const from = useSearchParams().get("from");
  if (id === "new") return from ? <Copied key={from} from={from} /> : <Editor />;
  return id ? <Ready key={id} from={quote}>{(q) => <Detail q={q} refresh={() => quote.mutate()} />}</Ready> : <List />;
}

function List() {
  const t = useT();
  const me = useMe();
  const quotes = useApi<Quotation[]>("quotes", 15000);
  const [show, setShow] = useState("all");
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim().toLowerCase());
  const [prices, setPrices] = useState(false);
  return (
    <>
      <PageHead title={t("Quotations")}>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={search} onChange={setSearch} label={t("Search quotations")} placeholder={t("Customer or number")} />
          {me && me.role !== "accounts" && <><button type="button" className={quiet} onClick={() => setPrices(true)}>{t("Price list")}</button><Link href="/quotes?q=new" transitionTypes={["nav-forward"]} className={primary}><Plus size={20} weight="bold" aria-hidden="true" />{t("New quotation")}</Link></>}
        </div>
      </PageHead>
      <Ready from={quotes}>{(all) => {
        const matches = (x: Quotation) => !q || `${x.customer} ${x.company} ${x.number}`.toLowerCase().includes(q);
        const rows = all.filter((x) => (show === "all" || x.status === show) && matches(x));
        const n = (s: string) => all.filter((x) => x.status === s).length;
        const sum = (items: Quotation[]) => rupees(items.reduce((acc, x) => acc + x.total, 0));
        const awaiting = all.filter((x) => x.blocked && x.status === "draft").length;
        const pipeline = ([["draft", "Draft", "quiet"], ["sent", "Sent", "thread"], ["accepted", "Accepted", "ok"], ["lost", "Lost", "block"]] as const).map(([s, label, tone]) => ({ label: t(label), value: all.filter((x) => x.status === s).reduce((acc, x) => acc + x.total, 0), tone, note: t(n(s) === 1 ? "1 quotation" : "{n} quotations", { n: n(s) }) }));
        return <div className="flex max-w-[88rem] flex-col gap-5 p-4 lg:p-6">
          <Figures items={[
            [t("Sent & open"), sum(all.filter((x) => x.status === "sent"))],
            [t("Accepted"), sum(all.filter((x) => x.status === "accepted"))],
            [t("Drafts"), String(n("draft"))],
            [t("Needs approval"), String(awaiting), awaiting > 0],
          ]} />
          {all.length > 0 && <ChartCard className="max-sm:order-last" title={t("Quotes by stage")} note={t("Quotation value at each stage.")}><Rows data={pipeline} format={rupees} labelWidth={100} /></ChartCard>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="overflow-x-auto"><Tabs value={show} onChange={setShow} options={[["all", t("All"), all.length], ["draft", t("Draft"), n("draft")], ["sent", t("Sent"), n("sent")], ["accepted", t("Accepted"), n("accepted")], ["lost", t("Lost"), n("lost")]]} /></div>
            {q && <span className="text-sm text-ink-soft">{t("{n} found", { n: rows.length })}</span>}
          </div>
          <div className={`${card} overflow-hidden`}>{rows.length ? <ul className="divide-y divide-line">{rows.map((item) => (
            <li key={item.id}><Link href={`/quotes?q=${item.id}`} transitionTypes={["nav-forward"]} className="flex min-h-18 items-center gap-4 px-4 py-3 transition-colors duration-150 hover:bg-cloth/70 active:bg-cloth sm:px-5">
              <span className="min-w-0 flex-1"><strong className="block truncate font-semibold text-ink">{item.customer}{item.company && <span className="font-normal text-ink-soft">, {item.company}</span>}</strong><span className="type-data block truncate text-[0.9375rem] text-ink-soft">{item.number}, {dayOf(item.created_at)}</span></span>
              <span className="flex flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-5"><span className={amount}>{rupees(item.total)}</span><State q={item} /></span>
            </Link></li>))}</ul> : <Empty action={!all.length && me && me.role !== "accounts" && <Link href="/quotes?q=new" transitionTypes={["nav-forward"]} className={soft}><Plus size={18} weight="bold" aria-hidden="true" />{t("New quotation")}</Link>}>{q ? <span className="space-y-2"><span className="block">{t("No quotations match that search.")}</span><button type="button" onClick={() => setSearch("")} className="font-semibold text-thread hover:underline">{t("Clear search")}</button></span> : t(all.length ? "Nothing here." : "Make your first quotation. It takes a customer and one machine.")}</Empty>}</div>
        </div>;
      }}</Ready>
      {prices && <Dialog title={t("Price list")} onClose={() => setPrices(false)}><Prices admin={me?.role === "admin"} /></Dialog>}
    </>
  );
}

/** Rows copied from Excel arrive separated by tabs. */
function parseRows(text: string) {
  return text.split(/\r?\n/).filter((r) => r.trim()).map((row, i) => {
    const [name = "", hsn = "", price = "", cost = "", gst = "", unit = "", code = "", category = ""] = row.split("\t").map((c) => c.trim());
    const p = { name, hsn, price: toPaise(price), cost: toPaise(cost || "0"), gst_pct: Number(gst.replace("%", "") || 18), ...(unit in units && { unit }), ...(code && { code }), ...(category && { category }) };
    if (!name || !price || ![p.price, p.cost, p.gst_pct].every(Number.isFinite)) return i ? row : null; // a first row of headings is skipped
    return p;
  }).filter((r) => r !== null);
}
function Prices({ admin }: { admin: boolean }) {
  const t = useT();
  const list = useApi<Product[]>("products");
  const own = useMe()?.settings.fields?.product ?? [];
  const [pasted, setPasted] = useState("");
  const groups = [...new Set(list.data?.map((p) => p.category).filter(Boolean))];
  const rows = parseRows(pasted);
  const bad = rows.find((r) => typeof r === "string");
  const [made, setMade] = useState(0);
  const [editing, setEditing] = useState<Product>();
  return (
    <div className="space-y-6">
      <Ready from={list}>{(items) => items.length ? <ul className="divide-y divide-line">{items.map((p, i) => <li key={p.id}>{groups.length > 0 && p.category !== items[i - 1]?.category && <h3 className="pt-4 pb-1 font-semibold text-ink-soft">{p.category || t("No group")}</h3>}<div className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1"><strong className="block font-semibold">{p.name}</strong><span className="text-ink-soft">{p.extra.code && `${p.extra.code}, `}HSN {p.hsn || "-"}, GST {p.gst_pct}%{p.unit && `, ${t(p.unit)}`}{own.filter((f) => p.extra[f.key]).map((f) => `, ${f.label}: ${p.extra[f.key]}`).join("")}{p.cost !== undefined && `, ${t("cost")} ${p.cost ? rupees(p.cost) : t("not set")}`}</span>{(p.price_from || p.next_price) && <span className="block text-ink-soft">{[p.price_from && t("Price from {day}", { day: dueDay(p.price_from) }), p.next_price && t("{price} from {day}", { price: rupees(p.next_price.price), day: dueDay(p.next_price.from_on) })].filter(Boolean).join(", ")}</span>}</span><span className={amount}>{rupees(p.price)}</span>
        {admin && <button type="button" aria-label={`${t("Edit")} ${p.name}`} className="grid size-11 place-items-center rounded-label hover:bg-cloth" onClick={() => { setEditing(p); setMade(made + 1); }}><PencilSimple size={20} /></button>}
        {admin && <button type="button" aria-label={`${t("Remove")} ${p.name}`} className="grid size-11 place-items-center rounded-label hover:bg-cloth" onClick={async () => await ask(t("Remove {name} from the price list?", { name: p.name }), t("Remove")) && act(() => api(`products/${p.id}`, "PATCH", { active: false }).then(() => list.mutate()), "Removed from the price list", t)}><Trash size={20} /></button>}</div></li>)}</ul> : <Empty>{t("No machines or parts yet.")}</Empty>}</Ready>
      {admin && <>
        <h3 className="border-t border-line pt-5 text-xl font-semibold">{editing ? t("Edit {name}", { name: editing.name }) : t("Add to the price list")}</h3>
        <Saver key={made} submit={t(editing ? "Save changes" : "Save to price list")} after={() => { list.mutate(); setEditing(undefined); setMade(made + 1); }} save={(v) => {
          const p = { ...((!editing || toPaise(v.price) !== editing.price || v.from !== today()) && { price_from: v.from }), category: v.category, name: v.name, code: v.code, unit: v.unit, about: v.about, hsn: v.hsn, price: toPaise(v.price), cost: toPaise(v.cost || "0"), gst_pct: Number(v.gst) };
          return editing ? api(`products/${editing.id}`, "PATCH", p) : api("products", "POST", [{ ...p, extra: Object.fromEntries(own.map((f) => [f.key, v[`x_${f.key}`] ?? ""])) }]);
        }}>
          <Field label={t("Machine or part")}><input name="name" required autoFocus={!!editing} defaultValue={editing?.name} className={field} /></Field>
          <datalist id="groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
          <Field label={t("Product group (optional)")}><input name="category" list="groups" maxLength={120} defaultValue={editing?.category} className={field} /></Field>
          <Field label={t("Model number or product code (optional)")}><input name="code" maxLength={40} defaultValue={editing?.extra.code} className={field} /></Field>
          <Field label={t("Description that prints under it (optional)")}><textarea name="about" rows={2} maxLength={2000} defaultValue={editing?.about} className={field} /></Field>
          <div className="grid grid-cols-2 gap-4"><Field label={t("Selling price (₹)")}><input name="price" required inputMode="decimal" defaultValue={editing && editing.price / 100} className={field} /></Field><Field label={t("Price applies from")}><input name="from" type="date" required defaultValue={today()} className={field} /></Field><Field label={t("Your cost (₹)")}><input name="cost" inputMode="decimal" defaultValue={editing && (editing.cost ?? 0) / 100} className={field} /></Field><Field label={t("Unit")}><UnitSelect name="unit" value={editing?.unit || "Nos"} /></Field><Field label={t("HSN code")}><input name="hsn" maxLength={8} inputMode="numeric" defaultValue={editing?.hsn} className={field} /></Field><Field label={t("GST %")}><input name="gst" required defaultValue={editing?.gst_pct ?? "18"} inputMode="decimal" className={field} /></Field>{!editing && own.map((f) => <Field key={f.key} label={f.label}><input name={`x_${f.key}`} maxLength={500} className={field} /></Field>)}</div>
        </Saver>
        {editing && <PriceHistory key={editing.id} id={editing.id} />}
        <details><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Paste a list from Excel")}</summary>
          <Field label={t("Columns in this order: name, HSN, selling price, cost, GST %, unit, product code, group")}><textarea rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} className={field} /></Field>
          <Problem>{bad && `${t("Check this row:")} ${String(bad)}`}</Problem>
          <button type="button" disabled={!rows.length || !!bad} className={`${soft} mt-3`} onClick={() => act(() => api("products", "POST", rows as object[]).then(() => { setPasted(""); list.mutate(); }), "Price list saved", t)}>{t("Save {n} rows", { n: rows.length })}</button>
        </details>
      </>}
    </div>
  );
}

function PriceHistory({ id }: { id: string }) {
  const t = useT();
  const list = useApi<{ from_on: string; price: number; by: string }[]>(`products/${id}/prices`);
  if (!list.data?.length) return null;
  return <div><h4 className="font-semibold">{t("Price history")}</h4><ul className="divide-y divide-line">{list.data.map((r) => <li key={r.from_on} className="flex justify-between gap-3 py-2"><span>{dayOf(r.from_on)}<span className="text-ink-soft">, {r.by}</span></span><span className={amount}>{rupees(r.price)}</span></li>)}</ul></div>;
}

type Draft = { product_id: string | null; name: string; about?: string; unit?: string; hsn: string; qty: string; price: string; gst: string; discount: string };
const blank: Draft = { product_id: null, name: "", hsn: "", qty: "1", price: "", gst: "18", discount: "0" };
const toDraft = (l: Line): Draft => ({ product_id: l.product_id, name: l.name, about: l.about, unit: l.unit, hsn: l.hsn, qty: String(l.qty), price: String(l.price / 100), gst: String(l.gst_pct), discount: String(l.discount_pct) });
const toLine = (d: Draft): Line => ({ product_id: d.product_id, name: d.name.trim(), about: d.about?.trim() ?? "", unit: d.unit || "Nos", hsn: d.hsn.trim(), qty: num(d.qty), price: toPaise(d.price) || 0, gst_pct: Number(d.gst) || 0, discount_pct: Number(d.discount) || 0 });

/** A new quotation, a change to one, or a new one that starts as a copy. */
function Copied({ from }: { from: string }) {
  const old = useApi<Quotation>(`quotes/${from}`);
  return <Ready from={old}>{(q) => <Editor from={q} />}</Ready>;
}
function Editor({ q, from, done }: { q?: Quotation; from?: Quotation; done?: () => void }) {
  const t = useT();
  const router = useRouter();
  const wanted = useSearchParams().get("c") ?? "", start = q ?? from;
  const { data: customers } = useApi<Customer[]>("customers?q=");
  const { data: products } = useApi<Product[]>("products");
  const [who, setWho] = useState(q?.customer_id ?? (wanted || from?.customer_id || ""));
  const [exporting, setExporting] = useState(start?.export ?? false);
  const [found] = useKept<{ lines: Draft[]; notes: string } | null>(`quote:${wanted}`, null); // read from the customer's messages
  const [lines, setLines] = useState<Draft[]>(start ? start.lines.map(toDraft) : found?.lines.length ? found.lines : [blank]);
  const [charges, setCharges] = useState<ChargeDraft[]>(start?.charges.map(fromCharge) ?? []);
  const [ship, setShip] = useState<ShipTo | null>(q?.ship_to ?? null);
  const [whole, setWhole] = useState(q ? !!q.round_off || q.total % 100 === 0 : true);
  const [terms, setTerms] = useState<Terms>(start?.terms ?? {});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (i: number, c: Partial<Draft>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...c } : l)));
  const goods = lines.map(toLine), extra = charges.map(toCharge), sum = totals(goods, exporting, extra, whole);
  const pick = (i: number, name: string) => {
    const p = products?.find((x) => x.name === name);
    change(i, p ? { product_id: p.id, name, about: p.about, unit: p.unit || "Nos", hsn: p.hsn, price: String(p.price / 100), gst: String(p.gst_pct) } : { product_id: null, name });
  };
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try {
      const body = { customer_id: who, export: exporting, lines: goods, charges: extra, ship_to: ship, round: whole, notes: String(f.get("notes")), terms, valid_until: String(f.get("valid")) };
      if (q) { await api(`quotes/${q.id}`, "PATCH", body); done?.(); }
      else {
        const made = await api<{ id: string }>("quotes", "POST", body);
        setKept(`quote:${wanted}`, null);
        router.replace(`/quotes?q=${made.id}&preview=1`);
      }
    } catch (e) {
      setError((e as Error).message); setBusy(false);
      requestAnimationFrame(() => document.getElementById("quote-problem")?.scrollIntoView({ block: "center" })); // Save is also at the top of the page
    }
  };
  return (
    <form onSubmit={save}>
      <PageHead title={q ? q.number : t("New quotation")}><div className="flex items-center gap-2"><span className="mr-2 hidden items-baseline gap-2 lg:flex"><span className="text-ink-soft">{t("Total")}</span><strong className="type-data text-xl font-semibold">{rupees(sum.total)}</strong></span>{q ? <button type="button" onClick={done} className={quiet}>{t("Cancel")}</button> : <Link href="/quotes" transitionTypes={["nav-back"]} className={quiet}><ArrowLeft size={20} aria-hidden="true" />{t("Quotations")}</Link>}<button disabled={busy} className={`${primary} max-lg:hidden`}>{t(busy ? "Saving" : "Save quotation")}</button></div></PageHead>
      <div className="grid max-w-5xl gap-5 p-4 lg:p-6">
        <div className={`${card} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>
          <Field label={t("Customer")}><select required value={who} onChange={(e) => setWho(e.target.value)} className={field}><option value="">{t("Choose a customer")}</option>{customers?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company && `, ${c.company}`}</option>)}</select></Field>
          <Field label={t("Price valid until")}><input name="valid" type="date" required defaultValue={q?.valid_until ?? inDays(15)} className={field} /></Field>
        </div>
        <datalist id="products">{products?.map((p) => <option key={p.id} value={p.name} label={[p.name, p.extra.code, p.category].filter(Boolean).join(", ")} />)}</datalist>
        <ul className="grid gap-3">{lines.map((l, i) => (
          <li key={i} className={`${card} grid grid-cols-2 items-end gap-3 p-4 sm:p-5 lg:grid-cols-[1fr_5.5rem_6.5rem_9rem_5.5rem_5rem_auto]`}>
            <div className="col-span-2 lg:col-span-1"><Field label={t("Machine or part")}><input required list="products" autoFocus={i > 0 && !l.name} value={l.name} onChange={(e) => pick(i, e.target.value)} className={field} /></Field></div>
            <Field label={t("Quantity")}><input required {...decimal} value={l.qty} onChange={(e) => change(i, { qty: e.target.value })} className={field} /></Field>
            <Field label={t("Unit")}><UnitSelect value={l.unit || "Nos"} onChange={(unit) => change(i, { unit })} /></Field>
            <Field label={t("Price each (₹)")}><input required inputMode="decimal" pattern="[0-9,]+(\.[0-9]{1,2})?" value={l.price} onChange={(e) => change(i, { price: e.target.value })} className={field} /></Field>
            <Field label={t("Discount %")}><input inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" value={l.discount} onChange={(e) => change(i, { discount: e.target.value })} className={field} /></Field>
            <Field label={t("GST %")}><input disabled={exporting} inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" value={exporting ? "0" : l.gst} onChange={(e) => change(i, { gst: e.target.value })} className={field} /></Field>
            {lines.length > 1 && <button type="button" aria-label={`${t("Remove")} ${l.name}`} onClick={() => setLines(lines.filter((_, n) => n !== i))} className="grid size-11 place-items-center justify-self-end rounded-label hover:bg-cloth"><Trash size={20} /></button>}
            <div className="relative col-span-full"><details open={!!l.about || undefined}><summary className="min-h-11 cursor-pointer py-2 font-medium text-thread">{t("Description and HSN")}</summary><div className="grid gap-3 sm:grid-cols-[1fr_9rem]"><Field label={t("Description that prints under it (optional)")}><textarea rows={2} maxLength={2000} value={l.about ?? ""} onChange={(e) => change(i, { about: e.target.value })} className={field} /></Field><Field label={t("HSN code")}><input maxLength={8} inputMode="numeric" value={l.hsn} onChange={(e) => change(i, { hsn: e.target.value })} className={field} /></Field></div></details><p className="absolute top-0 right-0 flex min-h-11 items-center gap-2"><span className="text-ink-soft">{t("Before GST")}</span><span className={amount}>{rupees(totals([goods[i]], true).taxable)}</span></p></div>
          </li>))}</ul>
        <button type="button" onClick={() => setLines([...lines, blank])} className={`${soft} justify-self-start`}><Plus size={18} weight="bold" aria-hidden="true" />{t("Add another item")}</button>
        <div className={`${card} space-y-4 p-4 sm:p-5`}><Charges rows={charges} onChange={setCharges} noGst={exporting} /><div className="border-t border-line pt-3"><ShipFields ship={ship} onChange={setShip} /></div></div>
        <div className={`${card} p-4 sm:p-5`}><h2 className="mb-3 font-semibold">{t("Terms")}</h2><TermFields terms={terms} onChange={setTerms} /></div>
        <div className={`${card} grid gap-5 p-4 sm:grid-cols-2 sm:p-5`}>
          <div className="grid content-start gap-3"><Field label={t("Other notes")}><textarea name="notes" rows={4} defaultValue={start?.notes ?? found?.notes} className={field} /></Field><label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={exporting} onChange={(e) => setExporting(e.target.checked)} className="size-5 accent-thread" />{t("Export order, without GST")}</label><label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} className="size-5 accent-thread" />{t("Round the total to the nearest rupee")}</label></div>
          <div><Sum {...sum} goods={totals(goods, true).taxable} charges={extra} /><div id="quote-problem" className="mt-4"><Problem>{error && t(error)}</Problem></div><button disabled={busy} className={`${primary} mt-4 w-full`}>{t(busy ? "Saving" : "Save quotation")}</button></div>
        </div>
      </div>
    </form>
  );
}

function Detail({ q, refresh }: { q: Quotation & { buyer?: { gstin: string; state_code: string; address: string } }; refresh: () => void }) {
  const t = useT();
  const role = useMe()?.role;
  const admin = role === "admin";
  const has = useHas();
  const books = has("money") && (admin || role === "accounts"); // invoices and payments
  const sells = admin || role === "sales";
  const [open, setOpen] = useState<"" | "po" | "edit" | "lost" | "invoice" | "pay" | "billing" | "send" | "sendInvoice" | "sendProforma">("");
  const preview = useSearchParams().get("preview") === "1";
  const [issued, setIssued] = useState(false);
  const summary = {
    customer: q.company || q.customer, reference: q.revision ? `${q.number} R${q.revision}` : q.number,
    taxable: q.taxable, gst: q.gst, round_off: q.round_off, total: q.total,
  };
  const close = () => { setOpen(""); refresh(); };
  const move = (status: string, done: string, reason = "") => act(() => api(`quotes/${q.id}/status`, "POST", { status, reason }).then(refresh), done, t);
  const goods = totals(q.lines, true), left = Math.max(0, q.total - q.credited - q.paid);
  if (open === "edit") return <Editor q={q} done={close} />;
  return (
    <>
      <PageHead title={q.revision ? `${q.number} R${q.revision}` : q.number}><Link href="/quotes" transitionTypes={["nav-back"]} className={quiet}><ArrowLeft size={20} aria-hidden="true" />{t("Quotations")}</Link></PageHead>
      <div className="grid max-w-5xl items-start gap-5 p-4 lg:grid-cols-[1fr_20rem] lg:p-6">
        <div className={card}>
          <div className="flex items-start justify-between gap-3 p-4 sm:p-5"><div><h2 className="text-xl font-semibold">{q.customer}</h2><p className="text-ink-soft">{q.company}</p></div>{q.status === "accepted" || (q.approved && !q.blocked && q.status === "draft") ? (
            <span className={`${feedback.stamp} shrink-0 text-ok`}>{t(q.status === "accepted" ? "Accepted" : "Approved")}</span>
          ) : <State q={q} />}</div>
          <ul className="divide-y divide-line border-y border-line">{q.lines.map((l, i) => <li key={i} className="flex justify-between gap-4 px-4 py-3 sm:px-5"><span><strong className="block font-semibold">{l.name}</strong>{l.about && <span className="block whitespace-pre-line text-ink-soft">{l.about}</span>}<span className="text-ink-soft">{l.qty} {l.unit && t(l.unit)} x {rupees(l.price)}{l.discount_pct > 0 && `, ${l.discount_pct}% ${t("off")}`}</span></span><span className={amount}>{rupees(totals([l], true).taxable)}</span></li>)}</ul>
          <div className="p-4 sm:p-5"><Sum {...q} goods={goods.taxable} />
            {q.cost !== undefined && <p className="mt-4 rounded-label bg-cloth px-3 py-2">{q.lines.some((l) => !l.cost) ? t("Margin unknown: some items have no cost.") : `${t("Margin")}: ${rupees(goods.taxable - q.cost)} (${goods.taxable ? Math.round(((goods.taxable - q.cost) / goods.taxable) * 100) : 0}%)`} <span className="text-ink-soft">{t("Only admins see this.")}</span></p>}
            {termKeys.some((k) => q.terms[k] !== undefined) && <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-4">{termKeys.filter((k) => q.terms[k] !== undefined).map((k) => <div key={k}><dt className="text-sm text-ink-soft">{t(termNames[k])}</dt><dd className="font-medium">{termText(k, q.terms[k]!, t)}</dd></div>)}</dl>}
            {q.ship_to && <div className="mt-4 border-t border-line pt-4"><p className="text-sm text-ink-soft">{t("Deliver to")}</p><p className="font-medium">{q.ship_to.name}</p><p className="whitespace-pre-line">{[q.ship_to.address, q.ship_to.city, states[q.ship_to.state_code]].filter(Boolean).join(", ")}</p></div>}
            {q.notes && <p className="mt-4 whitespace-pre-line">{q.notes}</p>}{q.lost_reason && <p className="mt-4"><strong>{t("Why it was lost")}:</strong> {q.lost_reason}</p>}</div>
        </div>
        <div className={`${card} divide-y divide-line lg:sticky lg:top-24`}>
          <div className="grid gap-2.5 p-4 sm:p-5">
            <p className={expired(q) ? "font-medium text-review" : "text-ink-soft"}>{t("Valid until")} {dueDay(q.valid_until)}</p>
            {q.blocked && q.status === "draft" && <p className="rounded-label bg-review-tint px-3 py-2 text-review">{t("Below the lowest margin. An admin must approve it before it is sent.")}</p>}
            {q.status === "accepted" && <Balance total={q.total} paid={q.paid} credited={q.credited} left={left} />}
            {q.status === "draft" && <>
              {q.blocked ? admin && <button type="button" className={primary} onClick={() => act(() => api(`quotes/${q.id}/approve`, "POST").then(refresh), "Approved", t)}>{t("Approve this price")}</button>
                : <><button type="button" className={primary} onClick={() => setOpen("send")}><PaperPlaneTilt size={20} aria-hidden="true" />{t("Send on WhatsApp")}</button><button type="button" className={soft} onClick={() => move("sent", "Marked as sent")}>{t("Mark as sent")}</button></>}
              <button type="button" className={quiet} onClick={() => setOpen("edit")}><PencilSimple size={20} aria-hidden="true" />{t("Edit")}</button></>}
            {q.status === "sent" && <>
              {sells && <button type="button" className={primary} onClick={() => move("accepted", "Order won")}>{t("Customer accepted")}</button>}
              {has("orders") && <button type="button" className={soft} onClick={() => setOpen("po")}>{t("Check purchase order")}</button>}
              <div className="flex flex-wrap gap-2.5"><button type="button" className={`${quiet} flex-auto px-3!`} onClick={() => move("draft", "Back to draft")}>{t("Make changes")}</button><button type="button" className={`${quiet} flex-auto px-3!`} onClick={() => setOpen("lost")}>{t("Order lost")}</button></div></>}
            {books && q.status === "accepted" && <>
              {q.invoice_id && left > 0 && <button type="button" className={primary} onClick={() => setOpen("pay")}>{t("Record payment")}</button>}
              {q.invoice_id ? <button type="button" className={left > 0 ? soft : primary} onClick={() => setOpen("sendInvoice")}><PaperPlaneTilt size={20} aria-hidden="true" />{t("Send invoice")}</button> : <button type="button" className={primary} onClick={() => setOpen("invoice")}>{t("Make invoice")}</button>}
              {!q.invoice_id && left > 0 && <button type="button" className={soft} onClick={() => setOpen("pay")}>{t("Record payment")}</button>}</>}
          </div>
          {!q.blocked && <div className="space-y-4 p-4 sm:p-5">
            <DocRow href={`quotes/${q.id}`} auto={preview} summary={{ ...summary, kind: "Quotation" }} onSend={q.status === "sent" || q.status === "accepted" ? () => setOpen("send") : undefined} />
            {!q.invoice_id && (q.status === "sent" || q.status === "accepted") && <DocRow href={`quotes/${q.id}/proforma`} summary={{ ...summary, kind: "Proforma invoice" }} note={t("Ask for the advance with this. It has a payment code, and it is not a tax invoice.")} onSend={() => setOpen("sendProforma")} />}
            {books && q.status === "accepted" && q.invoice_id && <DocRow href={`invoices/${q.invoice_id}`} auto={issued} copies summary={{ ...summary, kind: "Invoice", reference: `${t("Quotation")} ${summary.reference}` }} />}
          </div>}
          <div className="p-2 sm:p-3">
            {q.status === "accepted" && has("orders") && <><Link href="/orders" transitionTypes={["nav-forward"]} className={row}><Factory size={20} aria-hidden="true" />{t("Open orders")}</Link><button type="button" className={row} onClick={() => setOpen("po")}><FileText size={20} aria-hidden="true" />{t("Purchase order")}</button></>}
            {sells && <Link href={`/quotes?q=new&from=${q.id}`} transitionTypes={["nav-forward"]} className={row}><CopySimple size={20} aria-hidden="true" />{t("Copy to a new quotation")}</Link>}
            <button type="button" className={row} onClick={() => setOpen("billing")}><IdentificationCard size={20} aria-hidden="true" />{t("Billing details")}</button>
            {sells && <Link href={`/inbox?c=${q.customer_id}`} transitionTypes={["nav-forward"]} className={row}><ChatCircle size={20} aria-hidden="true" />{t("Open chat")}</Link>}
            {sells && (q.status === "lost" || (q.status === "accepted" && !q.invoice_id && !q.paid)) && <button type="button" className={row} onClick={() => move("sent", "Marked as sent")}><ArrowCounterClockwise size={20} aria-hidden="true" />{t("Undo")}: {t(names[q.status])}</button>}
          </div>
        </div>
      </div>
      {open === "lost" && <Dialog title={t("Order lost")} onClose={close}><Saver submit={t("Save")} after={close} save={(v) => api(`quotes/${q.id}/status`, "POST", { status: "lost", reason: v.reason })}><Field label={t("Why did they not order?")}><input name="reason" required autoFocus className={field} /></Field></Saver></Dialog>}
      {open === "invoice" && <Dialog title={t("Make invoice")} onClose={close}><Saver submit={t("Make invoice")} after={() => { setIssued(true); close(); }} save={(v) => api(`quotes/${q.id}/invoice`, "POST", { due_days: Number(v.days) })}><p>{t("An invoice can't be edited later, only cancelled. Check the amount and billing details first.")}</p><p className="type-data text-2xl font-semibold">{rupees(q.total)}</p><Field label={t("Days to pay")}><input name="days" required defaultValue="30" inputMode="numeric" pattern="[0-9]+" className={field} /></Field></Saver></Dialog>}
      {open === "po" && <PoDialog q={q} onClose={close} />}
      {open === "send" && <SendDocument customer={q.customer_id} doc={{ kind: "quotes", id: q.id, number: q.number }} onClose={close} />}
      {open === "sendProforma" && <SendDocument customer={q.customer_id} doc={{ kind: "proforma", id: q.id, number: q.number }} onClose={close} />}
      {open === "sendInvoice" && q.invoice_id && <SendDocument customer={q.customer_id} doc={{ kind: "invoices", id: q.invoice_id, number: "" }} onClose={close} />}
      {open === "pay" && <Payment q={{ id: q.id, left }} onClose={close} />}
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
