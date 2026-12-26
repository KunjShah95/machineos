"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Copy, Printer, QrCode, Truck, Wrench } from "@phosphor-icons/react";
import { api, dueDay, useApi, useHas, useMe, when } from "@/lib/crm";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { isOpen, orderStages, stageNames, statusText, type OrderStage } from "@/lib/orders";
import { langs } from "@/lib/reminders";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, soft, Tabs } from "../crm/parts";
import { toast } from "../crm/toast";
import { act, card, Empty, Pill, Ready, today } from "./bits";
import { CardFields, cardsFrom } from "./factory";

type Order = {
  id: string; quote_id: string; number: string; stage: OrderStage; promised_on: string | null; transporter: string; lr_no: string; stage_at: string; created_at: string; materials_used_at: string | null;
  customer_id: string; customer: string; company: string; city: string; items: { name: string; qty: number; unit: string }[]; channel: string; work: { cards: number; done: number; stopped: number };
};
type Card = { id: string; number: string; line: number; qty: number; serial: string; done_at: string | null; problem: string; steps: number; finished: number; bad: number };
type Load = { id: string; number: string; sent_at: string | null; transporter: string; vehicle_no: string; pieces: number };
type Full = Order & { link: string; jobs: Card[]; loads: Load[]; gone: { line: number; qty: number }[]; events: { id: number; stage: OrderStage; note: string; told: boolean; at: string; by: string }[] };
const late = (o: Order) => isOpen(o.stage) && !!o.promised_on && o.promised_on < today();
const what = (o: Order) => o.items.map((l) => `${l.qty}${l.unit && l.unit !== "Nos" ? ` ${l.unit}` : " x"} ${l.name}`).join(", ");

export function Orders() {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const id = useSearchParams().get("o");
  const orders = useApi<Order[]>("orders", 15000);
  const [show, setShow] = useState("open");
  return (
    <>
      <PageHead title={t("Orders")} />
      <Ready from={orders}>{(all) => {
        const groups: Record<string, Order[]> = { open: all.filter((o) => isOpen(o.stage)), late: all.filter(late), done: all.filter((o) => !isOpen(o.stage)) };
        const rows = groups[show];
        return <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
          <div className="overflow-x-auto"><Tabs value={show} onChange={setShow} options={[["open", t("In progress"), groups.open.length], ["late", t("Late"), groups.late.length], ["done", t("Sent out"), groups.done.length]]} /></div>
          <div className={`${card} overflow-hidden`}>{rows.length ? <ul className="divide-y divide-line">{rows.map((o) => (
            <li key={o.id}><Link href={`/orders?o=${o.id}`} scroll={false} className="flex min-h-18 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-cloth sm:flex-nowrap sm:px-5">
              <span className="min-w-0 basis-full sm:flex-1 sm:basis-0"><strong className="block truncate font-semibold">{o.customer}</strong><span className="block truncate text-ink-soft">{o.number}, {what(o)}</span></span>
              {o.promised_on && isOpen(o.stage) && <span className={`type-data ${late(o) ? "font-semibold text-block" : "text-ink-soft"}`}>{t(late(o) ? "Late, {day}" : "Due {day}", { day: dueDay(o.promised_on) })}</span>}
              {isOpen(o.stage) && o.work.cards > 0 && <Pill tone={o.work.stopped ? "bad" : "plain"}>{t(o.work.stopped ? "Problem" : "{done} of {all} made", { done: o.work.done, all: o.work.cards })}</Pill>}
              <Pill tone={o.stage === "installed" ? "ok" : o.stage === "ready" ? "wait" : "blue"}>{stageNames[o.stage][lang]}</Pill>
            </Link></li>))}</ul> : <Empty>{t(all.length ? "Nothing here." : "An order appears here when a customer accepts a quotation.")}</Empty>}</div>
        </div>;
      }}</Ready>
      {id && <OrderDialog key={id} id={id} changed={() => orders.mutate()} onClose={() => router.replace("/orders", { scroll: false })} />}
    </>
  );
}

function OrderDialog({ id, changed, onClose }: { id: string; changed: () => void; onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const me = useMe();
  const has = useHas();
  const order = useApi<Full>(`orders/${id}`);
  const [unsent, setUnsent] = useState(""); // shown here, because a toast would sit behind the dialog
  const may = me?.role === "admin" || me?.role === "sales";
  const refresh = () => { order.mutate(); changed(); };
  const [making, setMaking] = useState(false);
  if (making && order.data) return <MakeCards o={order.data} onClose={() => setMaking(false)} onDone={() => { setMaking(false); refresh(); }} />;
  return (
    <Dialog title={order.data?.number ?? t("Order")} onClose={onClose}>
      <Ready from={order}>{(o) => <div className="space-y-6">
        <div><p className="text-xl font-semibold">{o.customer}</p><p className="text-ink-soft">{[o.company, o.city].filter(Boolean).join(", ")}</p><p className="mt-2">{what(o)}</p>{(o.transporter || o.lr_no) && <p className="mt-1 text-ink-soft">{[o.transporter, o.lr_no && `LR ${o.lr_no}`].filter(Boolean).join(", ")}</p>}</div>
        {may ? <Field label={t("Promised date")}><input key={o.promised_on} type="date" defaultValue={o.promised_on ?? ""} onBlur={(e) => { const v = e.target.value || null; if (v !== o.promised_on) act(() => api(`orders/${id}`, "PATCH", { promised_on: v }).then(refresh), "Saved", t); }} className={field} /></Field>
          : o.promised_on && <p>{t("Promised date")}: <strong>{dueDay(o.promised_on)}</strong></p>}
        {unsent && <p role="alert" className="rounded-label bg-review-tint px-4 py-2.5 text-review">{t("The order moved, but the message didn't go.")} {t(unsent)}</p>}
        {may && <Move key={o.stage} o={o} after={(problem) => { setUnsent(problem); refresh(); }} />}
        <Work o={o} may={may} onMake={() => setMaking(true)} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={quiet} onClick={() => navigator.clipboard.writeText(o.link).then(() => toast(t("Link copied")), () => window.prompt(t("Copy link"), o.link))}><Copy size={20} aria-hidden="true" />{t("Copy tracking link")}</button>
          {me?.role !== "service" && <Link href={o.channel ? "/sales" : `/quotes?q=${o.quote_id}`} transitionTypes={["nav-forward"]} className={quiet}>{t(o.channel ? "Direct sales" : "Quotation")}</Link>}
          {has("service") && me?.role !== "accounts" && <Link href={`/machines?${new URLSearchParams({ add: "1", c: o.customer_id, quote: o.quote_id, model: o.items[0]?.name ?? "" })}`} transitionTypes={["nav-forward"]} className={quiet}><Wrench size={20} aria-hidden="true" />{t("Add serial number")}</Link>}
        </div>
        <section><h3 className="font-semibold">{t("What happened")}</h3><ol className="mt-2 divide-y divide-line">{o.events.map((e) => <li key={e.id} className="py-2.5"><p className="flex justify-between gap-3"><strong className="font-medium">{stageNames[e.stage][lang]}</strong><span className="type-data shrink-0 text-ink-soft">{when(e.at)}</span></p><p className="text-ink-soft">{e.by}{e.told && `, ${t("customer told on WhatsApp")}`}</p>{e.note && <p className="whitespace-pre-line">{e.note}</p>}</li>)}</ol></section>
      </div>}</Ready>
    </Dialog>
  );
}

const still = (o: Full, line: number) => Math.round((o.items[line].qty - o.jobs.filter((j) => j.line === line).reduce((n, j) => n + j.qty - j.bad, 0)) * 1000) / 1000;
/** Making it and sending it. */
function Work({ o, may, onMake }: { o: Full; may: boolean; onMake: () => void }) {
  const t = useT();
  const router = useRouter();
  const open = o.jobs.filter((j) => !j.done_at), gone = o.gone.reduce((n, g) => n + g.qty, 0) >= o.items.reduce((n, l) => n + l.qty, 0) - 1e-6;
  const load = () => act(() => api<{ id: string }>(`orders/${o.id}/dispatches`, "POST").then((r) => router.push(`/factory?d=${r.id}`)), "Scan each item as it goes on the truck", t);
  if (!isOpen(o.stage) && !o.jobs.length && !o.loads.length) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-line p-4">
      <h3 className="font-semibold">{t("Making and sending")}</h3>
      {o.jobs.length > 0 && <ul className="max-h-56 divide-y divide-line overflow-y-auto">{o.jobs.map((j) => <li key={j.id}><Link href={`/factory?j=${j.id}`} className="flex min-h-11 items-center justify-between gap-3 py-1.5 hover:underline"><span className="min-w-0 truncate">{j.number}{j.serial && `, ${j.serial}`}</span>{j.done_at ? <Pill tone="ok">{t("Finished")}</Pill> : j.problem ? <Pill tone="bad">{t("Problem")}</Pill> : <Pill tone={j.finished ? "blue" : "plain"}>{t("{done} of {all} steps", { done: j.finished, all: j.steps })}</Pill>}</Link></li>)}</ul>}
      {o.loads.length > 0 && <ul className="divide-y divide-line border-t border-line">{o.loads.map((l) => <li key={l.id}><Link href={`/factory?d=${l.id}`} className="flex min-h-11 items-center justify-between gap-3 py-1.5 hover:underline"><span className="min-w-0 truncate"><Truck size={20} className="mr-2 inline text-thread" aria-hidden="true" />{[l.number, l.vehicle_no || l.transporter].filter(Boolean).join(", ")}</span><Pill tone={l.sent_at ? "ok" : "wait"}>{l.sent_at ? t("Sent {day}", { day: when(l.sent_at) }) : t("Loading")}</Pill></Link></li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        {may && isOpen(o.stage) && o.items.some((_, i) => still(o, i) > 0) && <button type="button" className={o.jobs.length ? quiet : soft} onClick={onMake}><QrCode size={20} aria-hidden="true" />{t("Make job cards")}</button>}
        {open.length > 0 && <a href={`/api/orders/${o.id}/jobs/pdf`} target="_blank" rel="noopener" className={quiet}><Printer size={20} aria-hidden="true" />{t("Print cards")}</a>}
        {!gone && o.stage !== "installed" && <button type="button" className={o.stage === "ready" ? primary : quiet} onClick={load}><Truck size={20} aria-hidden="true" />{t("Load by scanning")}</button>}
      </div>
    </section>
  );
}
function MakeCards({ o, onClose, onDone }: { o: Full; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const open = o.items.map((l, i) => ({ ...l, i, left: still(o, i) })).filter((l) => l.left > 0);
  const [line, setLine] = useState(open[0]?.i ?? 0);
  return <Dialog title={t("Make job cards")} onClose={onClose}><Saver submit={t("Make job cards")} after={onDone} save={async (v) => { const r = await api<{ made: number }>(`orders/${o.id}/jobs`, "POST", { line, ...cardsFrom(v) }); toast(t("{n} job cards made", { n: r.made })); }}>
    <p className="text-ink-soft">{t("Print the cards and keep each one with its machine. Workers scan the code to start and finish a step, and the order moves by itself.")}</p>
    <Field label={t("Item")}><select value={line} onChange={(e) => setLine(Number(e.target.value))} className={field}>{open.map((l) => <option key={l.i} value={l.i}>{l.name} ({l.left} {l.unit})</option>)}</select></Field>
    <CardFields key={line} left={open.find((l) => l.i === line)?.left} />
  </Saver></Dialog>;
}

function Move({ o, after }: { o: Full; after: (problem: string) => void }) {
  const t = useT();
  const mine = useLang();
  const has = useHas();
  const next = orderStages[orderStages.indexOf(o.stage) + 1];
  const [stage, setStage] = useState<OrderStage | "">(next ?? "");
  const [tell, setTell] = useState(false);
  const [language, setLanguage] = useState<Lang>(mine);
  const [sent, setSent] = useState({ transporter: o.transporter, lr_no: o.lr_no });
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const note = String(new FormData(e.currentTarget).get("note"));
    setState({ busy: true });
    try {
      const r = await api<{ told: boolean; problem: string }>(`orders/${o.id}/stage`, "POST", { stage, was: o.stage, note, tell, language, ...(stage === "dispatched" && sent) });
      if (!r.problem) toast(t(r.told ? "Moved, and the customer was told" : "Order moved"));
      after(r.problem);
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  const makes = has("stock") && !o.materials_used_at && stage && orderStages.indexOf(stage) >= orderStages.indexOf("making");
  return (
    <form onSubmit={save} className="space-y-4 rounded-2xl bg-cloth p-4 sm:p-5">
      <p>{t("Now")}: <strong>{stageNames[o.stage][mine]}</strong></p>
      <Field label={t("Move to")}><select required value={stage} onChange={(e) => setStage(e.target.value as OrderStage)} className={field}><option value="">{t("Choose a stage")}</option>{orderStages.filter((s) => s !== o.stage).map((s) => <option key={s} value={s}>{stageNames[s][mine]}</option>)}</select></Field>
      {stage === "dispatched" && <div className="grid grid-cols-2 gap-4"><Field label={t("Transporter")}><input value={sent.transporter} maxLength={120} onChange={(e) => setSent({ ...sent, transporter: e.target.value })} className={field} /></Field><Field label={t("LR number")}><input value={sent.lr_no} maxLength={60} onChange={(e) => setSent({ ...sent, lr_no: e.target.value })} className={field} /></Field></div>}
      <Field label={t("Note for your team")}><input name="note" maxLength={500} className={field} /></Field>
      {makes && <p className="text-ink-soft">{t("This takes the material for this order out of stock.")}</p>}
      <label className="flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} className="size-5 accent-thread" />{t("Tell the customer on WhatsApp")}</label>
      {tell && stage && <><Field label={t("Language")}><select value={language} onChange={(e) => setLanguage(e.target.value as Lang)} className={field}>{Object.entries(langs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <p lang={language} className="rounded-label bg-ok-tint px-3 py-2">{statusText({ stage, promised_on: o.promised_on, ...(stage === "dispatched" && sent) }, language)}</p></>}
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={state.busy || !stage} className={`${primary} w-full`}>{t(state.busy ? "Saving" : tell ? "Move and send message" : "Move order")}</button>
    </form>
  );
}
