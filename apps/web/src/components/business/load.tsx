"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, CheckCircle, FilePdf, Trash, Truck, WarningCircle } from "@phosphor-icons/react";
import { api, useApi, when } from "@/lib/crm";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { langs } from "@/lib/reminders";
import { Field, field, PageHead, primary, Problem, quiet, soft } from "../crm/parts";
import { toast } from "../crm/toast";
import { act, card, Ready } from "./bits";
import { Scanner } from "./scan";
import { ask } from "../crm/confirm";

export type LoadRow = { id: string; number: string; order_id: string; sent_at: string | null; created_at: string; vehicle_no: string; transporter: string; order_number: string; customer: string; city: string; pieces: number };
type Travel = { transporter: string; vehicle_no: string; lr_no: string; eway_no: string };
type Item = { id: number; line: number; qty: number; serial: string; scanned: boolean };
type Line = { line: number; name: string; unit: string; ordered: number; gone: number; loaded: number };
type Load = Travel & { id: string; number: string; order_id: string; driver_phone: string; sent_at: string | null; order_number: string; customer: string; company: string; city: string; ship_city: string; invoice: string | null; items: Item[]; left: Line[] };
const tidy = (n: number) => Math.round(n * 1000) / 1000;

export function TravelFields({ v }: { v: Partial<Travel> }) {
  const t = useT();
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field label={t("Vehicle number")}><input name="vehicle_no" maxLength={20} defaultValue={v.vehicle_no} autoCapitalize="characters" className={`${field} uppercase`} /></Field>
    <Field label={t("Transporter")}><input name="transporter" maxLength={120} defaultValue={v.transporter} className={field} /></Field>
    <Field label={t("LR number")}><input name="lr_no" maxLength={60} defaultValue={v.lr_no} className={field} /></Field>
    <Field label={t("E-way bill number")}><input name="eway_no" inputMode="numeric" pattern="\d{12}" title={t("12 digits")} defaultValue={v.eway_no} className={field} /></Field>
  </div>;
}
export const travelFrom = (f: FormData) => Object.fromEntries(["vehicle_no", "transporter", "lr_no", "eway_no"].map((k) => [k, String(f.get(k) ?? "").trim()]));

/** Stand at the truck and scan. Anything that belongs to another order is refused here, not at the customer's gate. */
export function LoadPage({ id }: { id: string }) {
  const t = useT();
  const load = useApi<Load>(`dispatches/${id}`, 8000);
  return <Ready from={load}>{(l) => <>
    <PageHead title={l.number}><Link href={`/orders?o=${l.order_id}`} transitionTypes={["nav-back"]} className={quiet}><ArrowLeft size={20} aria-hidden="true" />{t("Batch")} {l.order_number}</Link></PageHead>
    <div className="max-w-2xl space-y-4 p-4 lg:p-6">
      <div><h2 className="text-xl font-semibold">{l.customer}</h2><p className="text-ink-soft">{[l.company, l.ship_city || l.city].filter(Boolean).join(", ")}</p></div>
      {l.sent_at ? <Gone l={l} refresh={() => load.mutate()} /> : <Loading l={l} refresh={() => load.mutate()} />}
    </div></>}</Ready>;
}

function Loading({ l, refresh }: { l: Load; refresh: () => void }) {
  const t = useT();
  const mine = useLang();
  const router = useRouter();
  const [said, setSaid] = useState<{ ok: boolean; text: string }>();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const [tell, setTell] = useState(false);
  const rest = tidy(l.left.reduce((n, x) => n + x.ordered - x.gone - x.loaded, 0));
  const add = async (path: string, body: object) => {
    setState({ busy: true });
    try {
      const r = await api<{ name?: string; serial?: string }>(`dispatches/${l.id}/${path}`, "POST", body);
      setSaid({ ok: true, text: r.serial ? `${t("Loaded")}: ${r.serial}, ${r.name}` : t("Loaded") });
    } catch (e) { navigator.vibrate?.([120, 60, 120]); setSaid({ ok: false, text: t((e as Error).message) }); }
    setState({}); refresh();
  };
  const go = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (rest > 0 && !(await ask(t("{n} are still not loaded. Send this load now and the rest later?", { n: rest }), t("Send"), true))) return;
    setState({ busy: true });
    try {
      const r = await api<{ all: boolean; told: boolean; problem: string }>(`dispatches/${l.id}/out`, "POST", { ...travelFrom(f), driver_phone: String(f.get("driver_phone")), tell, language: String(f.get("language") ?? mine) });
      toast(t(r.problem ? "The load is sent, but the message didn't go." : r.told ? "Sent, and the customer was told" : "The load is sent"));
      refresh();
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return <>
    <Scanner onCode={(code) => add("scan", { code })} busy={state.busy} />
    <div aria-live="assertive">{said && <p className={`flex items-center gap-3 rounded-2xl p-4 text-lg font-semibold ${said.ok ? "bg-ok-tint text-ok" : "bg-block-tint text-block"}`}>{said.ok ? <CheckCircle size={28} weight="fill" className="shrink-0" aria-hidden="true" /> : <WarningCircle size={28} weight="fill" className="shrink-0" aria-hidden="true" />}{said.text}</p>}</div>
    <ul className="space-y-3">{l.left.map((x) => {
      const need = tidy(x.ordered - x.gone), left = tidy(need - x.loaded), items = l.items.filter((i) => i.line === x.line);
      return <li key={x.line} className={`${card} p-4`}>
        <div className="flex items-start justify-between gap-3"><strong className="font-semibold">{x.name}</strong><span className={`type-data shrink-0 font-semibold ${left ? "" : "text-ok"}`}>{t("{n} of {all} loaded", { n: x.loaded, all: need })}</span></div>
        <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-cloth-deep"><div className="h-full origin-left bg-ok transition-transform duration-200 ease-out" style={{ transform: `scaleX(${need ? Math.min(1, x.loaded / need) : 1})` }} /></div>
        {items.length > 0 && <ul className="mt-2">{items.map((i) => <li key={i.id} className="flex min-h-11 items-center gap-2"><span className="flex-1">{i.serial || `${i.qty} ${x.unit}`}{!i.scanned && <span className="text-ink-soft">, {t("added by hand")}</span>}</span><button type="button" aria-label={`${t("Take off")} ${i.serial || i.qty}`} disabled={state.busy} onClick={() => act(() => api(`dispatches/${l.id}/remove`, "POST", { item: i.id }).then(refresh), "Taken off", t)} className="grid size-11 place-items-center rounded-label hover:bg-cloth"><Trash size={20} /></button></li>)}</ul>}
        {left > 0 && <details className="mt-1"><summary className="min-h-11 cursor-pointer py-2 font-medium text-thread">{t("No code on it? Add by hand")}</summary><form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); add("items", { line: x.line, qty: Number(String(new FormData(e.currentTarget).get("qty")).replaceAll(",", "")) }); }}><Field label={`${t("Quantity")}${x.unit && ` (${x.unit})`}`}><input key={left} name="qty" required inputMode="decimal" pattern="[0-9,]+(\.[0-9]{1,3})?" defaultValue={left} className={field} /></Field><button disabled={state.busy} className={soft}>{t("Add")}</button></form></details>}
      </li>;
    })}</ul>
    <form onSubmit={go} className={`${card} space-y-4 p-4 sm:p-5`}>
      <h3 className="text-xl font-semibold">{t("Send the truck")}</h3>
      {!l.invoice && <p className="rounded-label bg-review-tint px-3 py-2 text-review">{t("There is no invoice for this order yet. Goods that were sold must travel with one.")}</p>}
      <TravelFields v={l} />
      <Field label={t("Driver's phone")}><input name="driver_phone" type="tel" maxLength={20} defaultValue={l.driver_phone} className={field} /></Field>
      <p className="text-ink-soft">{t("Goods worth more than ₹50,000 usually need an e-way bill. You can add the numbers after the truck leaves.")}</p>
      {rest === 0 && <label className="flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} className="size-5 accent-thread" />{t("Tell the customer on WhatsApp")}</label>}
      {tell && <Field label={t("Language")}><select name="language" defaultValue={mine} className={field}>{(Object.keys(langs) as Lang[]).map((k) => <option key={k} value={k}>{langs[k]}</option>)}</select></Field>}
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={state.busy || !l.items.length} className={`${primary} min-h-14 w-full text-lg`}><Truck size={24} aria-hidden="true" />{t(rest ? "Send this part" : "Everything is loaded. Send")}</button>
      <button type="button" className={`${quiet} w-full text-block`} onClick={async () => { if (await ask(t("Cancel this load? Everything on it goes back."), t("Cancel load"))) act(() => api(`dispatches/${l.id}/cancel`, "POST").then(() => router.replace(`/orders?o=${l.order_id}`)), "Load cancelled", t); }}>{t("Cancel this load")}</button>
    </form>
  </>;
}

function Gone({ l, refresh }: { l: Load; refresh: () => void }) {
  const t = useT();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setState({ busy: true });
    try { await api(`dispatches/${l.id}`, "PATCH", travelFrom(new FormData(e.currentTarget))); setState({}); toast(t("Saved")); refresh(); } catch (err) { setState({ error: (err as Error).message }); }
  };
  return <>
    <p role="status" className="flex items-center gap-3 rounded-2xl bg-ok-tint p-4 text-lg font-semibold text-ok"><CheckCircle size={28} weight="fill" aria-hidden="true" />{t("Sent {day}", { day: when(l.sent_at!) })}</p>
    <a href={`/api/dispatches/${l.id}/pdf`} target="_blank" rel="noopener" className={`${primary} w-full`}><FilePdf size={20} aria-hidden="true" />{t("Delivery challan, 3 copies")}</a>
    <ul className={`${card} overflow-hidden divide-y divide-line px-4`}>{l.items.map((i) => <li key={i.id} className="flex justify-between gap-3 py-2.5"><span>{l.left[i.line]?.name}{i.serial && <span className="text-ink-soft">, {i.serial}</span>}</span><span className="type-data">{i.qty} {l.left[i.line]?.unit}</span></li>)}</ul>
    <form onSubmit={save} className={`${card} space-y-4 p-4 sm:p-5`}><h3 className="text-xl font-semibold">{t("Transport details")}</h3><TravelFields v={l} /><Problem>{state.error && t(state.error)}</Problem><button disabled={state.busy} className={primary}>{t("Save")}</button></form>
  </>;
}
