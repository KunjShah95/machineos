"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useState, useSyncExternalStore } from "react";
import { Copy, Printer, QrCode, Truck, Wrench, X } from "@phosphor-icons/react";
import { api, dayOf, dueDay, useApi, useHas, useMe, when } from "@/lib/crm";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { isOpen, orderStages, stageNames, statusText, type OrderStage } from "@/lib/orders";
import { langs } from "@/lib/reminders";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, SearchField, soft, Tabs } from "../crm/parts";
import { toast } from "../crm/toast";
import { act, card, Empty, Figures, Pill, Ready, today } from "./bits";
import { ChartCard, Columns } from "./charts";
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
const shortStage: Record<OrderStage, string> = { confirmed: "New", material: "Material", making: "Making", testing: "Testing", ready: "Ready", dispatched: "Sent", installed: "Installed" };

const wideQuery = "(min-width: 80rem)"; // Tailwind's xl, where the list and an order fit side by side
const watchWide = (changed: () => void) => { const m = window.matchMedia(wideQuery); m.addEventListener("change", changed); return () => m.removeEventListener("change", changed); };
/** Only one of the panel and the dialog may exist: an open dialog blocks the page even when CSS hides it. */
const useWide = () => useSyncExternalStore(watchWide, () => window.matchMedia(wideQuery).matches, () => false);

export function Orders() {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const id = useSearchParams().get("o");
  const wide = useWide();
  const orders = useApi<Order[]>("orders", 15000);
  const [show, setShow] = useState("open");
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim().toLowerCase());
  const close = () => router.replace("/orders", { scroll: false });

  return (
    <>
      <PageHead title={t("Orders")}>
        <SearchField value={search} onChange={setSearch} label={t("Search orders")} placeholder={t("Customer, order no., city")} className="sm:w-72" />
      </PageHead>
      <Ready from={orders}>{(all) => {
        const groups: Record<string, Order[]> = {
          open: all.filter((o) => isOpen(o.stage)),
          late: all.filter(late),
          done: all.filter((o) => !isOpen(o.stage)),
        };
        const making = groups.open.filter((o) => o.work.cards > 0 && o.work.done < o.work.cards).length;
        const stopped = groups.open.filter((o) => o.work.stopped > 0).length;
        const matches = (o: Order) => !q || `${o.customer} ${o.company} ${o.city} ${o.number} ${what(o)}`.toLowerCase().includes(q);
        const rows = groups[show].filter(matches);
        const byStage = orderStages.map((s) => ({ label: t(shortStage[s]), value: all.filter((o) => o.stage === s).length, tone: s === "dispatched" || s === "installed" ? "ok" as const : "thread" as const, note: stageNames[s][lang] }));

        return (
          <div className="flex max-w-[88rem] flex-col gap-5 p-4 lg:p-6">
            <Figures
              items={[
                [t("In progress"), String(groups.open.length)],
                [t("Late"), String(groups.late.length), groups.late.length > 0],
                [t("On the floor"), String(making)],
                [t("Stopped"), String(stopped), stopped > 0],
              ]}
            />
            {all.length > 0 && <ChartCard className="max-sm:order-last" title={t("Orders by stage")} note={t("All orders, wherever they are now.")}><Columns data={byStage} format={String} /></ChartCard>}
            <div className={`grid items-start gap-5 ${id ? "xl:grid-cols-[minmax(0,1fr)_29rem]" : ""}`}>
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="overflow-x-auto">
                    <Tabs
                      value={show}
                      onChange={setShow}
                      options={[
                        ["open", t("In progress"), groups.open.length],
                        ["late", t("Late"), groups.late.length],
                        ["done", t("Sent out"), groups.done.length],
                      ]}
                    />
                  </div>
                  {q && (
                    <span className="text-sm text-ink-soft">
                      {t("{n} found", { n: rows.length })}
                    </span>
                  )}
                </div>
                <div className={`${card} overflow-hidden`}>
                  {rows.length ? (
                    <ul className="divide-y divide-line">
                      {rows.map((o) => {
                        const selected = o.id === id;
                        const pct = o.work.cards > 0 ? Math.min(100, Math.round((o.work.done / o.work.cards) * 100)) : null;
                        const stageIdx = orderStages.indexOf(o.stage);
                        const stagePct = stageIdx >= 0 ? Math.round(((stageIdx + 1) / orderStages.length) * 100) : 0;
                        const overdue = late(o);
                        return (
                          <li key={o.id}>
                            <Link
                              href={`/orders?o=${o.id}`}
                              scroll={false}
                              aria-current={selected ? "true" : undefined}
                              className={`grid min-h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 transition-colors duration-150 sm:grid-cols-[minmax(0,1.4fr)_minmax(10rem,0.9fr)_7.5rem] sm:px-5 ${
                                selected
                                  ? "bg-thread-tint/65 shadow-[inset_3px_0_0_var(--color-thread)]"
                                  : "hover:bg-cloth/70 active:bg-cloth"
                              }`}
                            >
                              <span className="min-w-0">
                                <span className="flex items-center gap-2">
                                  <strong className="truncate font-semibold text-ink">{o.customer}</strong>
                                  <span className="type-data shrink-0 text-sm text-ink-soft">{t("Batch")} {o.number}</span>
                                </span>
                                <span className="mt-0.5 block truncate text-[0.9375rem] text-ink-soft">
                                  {[o.city, what(o)].filter(Boolean).join(" · ")}
                                </span>
                              </span>
                              <span className="min-w-0 max-sm:order-3 max-sm:col-span-2">
                                <span className="flex items-center justify-between gap-2 text-sm">
                                  <span className="font-medium text-ink">{stageNames[o.stage][lang]}</span>
                                  {o.work.stopped > 0 ? (
                                    <Pill tone="bad">{t("Problem")}</Pill>
                                  ) : pct !== null ? (
                                    <span className="type-data text-ink-soft">{t("{done} of {all} made", { done: o.work.done, all: o.work.cards })}</span>
                                  ) : null}
                                </span>
                                <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-cloth-deep">
                                  <span
                                    className={`block h-full rounded-full ${
                                      o.work.stopped > 0 ? "bg-block" : o.stage === "installed" ? "bg-ok" : "bg-thread"
                                    }`}
                                    style={{ width: `${pct !== null ? pct : stagePct}%` }}
                                  />
                                </span>
                              </span>
                              <span className="type-data text-right whitespace-nowrap">
                                {overdue ? (
                                  <Pill tone="bad">{t("Late, {day}", { day: dueDay(o.promised_on!) })}</Pill>
                                ) : o.stage === "installed" ? (
                                  <Pill tone="ok">{t("Done")}</Pill>
                                ) : o.promised_on && isOpen(o.stage) ? (
                                  <span className="font-medium">{t("Due {day}", { day: dueDay(o.promised_on) })}</span>
                                ) : (
                                  <span className="text-ink-soft">{dayOf(o.stage_at)}</span>
                                )}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <Empty>
                      {q ? (
                        <span className="space-y-2">
                          <span className="block">{t("No orders match that search.")}</span>
                          <button type="button" onClick={() => setSearch("")} className="font-semibold text-thread hover:underline">
                            {t("Clear search")}
                          </button>
                        </span>
                      ) : (
                        t(all.length ? "Nothing here." : "Orders appear here once a customer accepts a quotation.")
                      )}
                    </Empty>
                  )}
                </div>
              </div>
              {id && wide && (
                <aside className={`sticky top-22 max-h-[calc(100dvh-7rem)] overflow-y-auto p-5 ${card}`}>
                  <OrderPanel key={id} id={id} changed={() => orders.mutate()} onClose={close} />
                </aside>
              )}
            </div>
          </div>
        );
      }}</Ready>
      {id && !wide && <OrderDialog key={id} id={id} changed={() => orders.mutate()} onClose={close} />}
    </>
  );
}

function OrderPanel({ id, changed, onClose }: { id: string; changed: () => void; onClose: () => void }) {
  const t = useT();
  const order = useApi<Full>(`orders/${id}`);
  const [making, setMaking] = useState(false);
  const refresh = () => { order.mutate(); changed(); };
  if (making && order.data) return <MakeCards o={order.data} onClose={() => setMaking(false)} onDone={() => { setMaking(false); refresh(); }} />;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-line pb-3">
        <h2 className="type-data text-xl font-semibold tracking-tight">{order.data ? `${t("Batch")} ${order.data.number}` : t("Order")}</h2>
        <button type="button" aria-label={t("Close")} onClick={onClose} className="grid size-9 place-items-center rounded-label text-ink-soft hover:bg-cloth hover:text-ink">
          <X size={20} />
        </button>
      </div>
      <OrderBody id={id} order={order} refresh={refresh} onMake={() => setMaking(true)} />
    </div>
  );
}

function OrderDialog({ id, changed, onClose }: { id: string; changed: () => void; onClose: () => void }) {
  const t = useT();
  const order = useApi<Full>(`orders/${id}`);
  const refresh = () => { order.mutate(); changed(); };
  const [making, setMaking] = useState(false);
  if (making && order.data) return <MakeCards o={order.data} onClose={() => setMaking(false)} onDone={() => { setMaking(false); refresh(); }} />;
  return (
    <Dialog title={order.data ? `${t("Batch")} ${order.data.number}` : t("Order")} onClose={onClose}>
      <OrderBody id={id} order={order} refresh={refresh} onMake={() => setMaking(true)} />
    </Dialog>
  );
}

function OrderBody({ id, order, refresh, onMake }: { id: string; order: ReturnType<typeof useApi<Full>>; refresh: () => void; onMake: () => void }) {
  const t = useT();
  const lang = useLang();
  const me = useMe();
  const has = useHas();
  const [unsent, setUnsent] = useState("");
  const may = me?.role === "admin" || me?.role === "sales";
  return (
    <Ready from={order}>{(o) => <div className="space-y-6">
      <div><p className="text-xl font-semibold">{o.customer}</p><p className="text-ink-soft">{[o.company, o.city].filter(Boolean).join(", ")}</p><p className="mt-2">{what(o)}</p>{(o.transporter || o.lr_no) && <p className="mt-1 text-ink-soft">{[o.transporter, o.lr_no && `LR ${o.lr_no}`].filter(Boolean).join(", ")}</p>}</div>
      {may ? <Field label={t("Promised date")}><input key={o.promised_on} type="date" defaultValue={o.promised_on ?? ""} onBlur={(e) => { const v = e.target.value || null; if (v !== o.promised_on) act(() => api(`orders/${id}`, "PATCH", { promised_on: v }).then(refresh), "Saved", t); }} className={field} /></Field>
        : o.promised_on && <p>{t("Promised date")}: <strong>{dueDay(o.promised_on)}</strong></p>}
      {unsent && <p role="alert" className="rounded-label bg-review-tint px-4 py-2.5 text-review">{t("The order moved, but the message didn't go.")} {t(unsent)}</p>}
      {may && <Move key={o.stage} o={o} after={(problem) => { setUnsent(problem); refresh(); }} />}
      <Work o={o} may={may} onMake={onMake} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={quiet} onClick={() => navigator.clipboard.writeText(o.link).then(() => toast(t("Link copied")), () => window.prompt(t("Copy link"), o.link))}><Copy size={20} aria-hidden="true" />{t("Copy tracking link")}</button>
        {me?.role !== "service" && <Link href={o.channel ? "/sales" : `/quotes?q=${o.quote_id}`} transitionTypes={["nav-forward"]} className={quiet}>{t(o.channel ? "Direct sales" : "Quotation")}</Link>}
        {has("service") && me?.role !== "accounts" && <Link href={`/machines?${new URLSearchParams({ add: "1", c: o.customer_id, quote: o.quote_id, model: o.items[0]?.name ?? "" })}`} transitionTypes={["nav-forward"]} className={quiet}><Wrench size={20} aria-hidden="true" />{t("Add serial number")}</Link>}
      </div>
      <section><h3 className="font-semibold">{t("What happened")}</h3><ol className="mt-2 divide-y divide-line">{o.events.map((e) => <li key={e.id} className="py-2.5"><p className="flex justify-between gap-3"><strong className="font-medium">{stageNames[e.stage][lang]}</strong><span className="type-data shrink-0 text-ink-soft">{when(e.at)}</span></p><p className="text-ink-soft">{e.by}{e.told && `, ${t("customer told on WhatsApp")}`}</p>{e.note && <p className="whitespace-pre-line">{e.note}</p>}</li>)}</ol></section>
    </div>}</Ready>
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
      {o.jobs.length > 0 && <ul className="max-h-56 divide-y divide-line overflow-y-auto">{o.jobs.map((j) => <li key={j.id}><Link href={`/factory?j=${j.id}`} className="flex min-h-11 items-center justify-between gap-3 py-1.5 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth"><span className="min-w-0"><span className="block truncate font-medium">{o.items[j.line]?.name}{j.serial && `, ${j.serial}`}</span><span className="type-data block truncate text-sm text-ink-soft">{j.number}</span></span>{j.done_at ? <Pill tone="ok">{t("Finished")}</Pill> : j.problem ? <Pill tone="bad">{t("Problem")}</Pill> : <Pill tone={j.finished ? "blue" : "plain"}>{t("{done} of {all} steps", { done: j.finished, all: j.steps })}</Pill>}</Link></li>)}</ul>}
      {o.loads.length > 0 && <ul className="divide-y divide-line border-t border-line">{o.loads.map((l) => <li key={l.id}><Link href={`/factory?d=${l.id}`} className="flex min-h-11 items-center justify-between gap-3 py-1.5 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth"><span className="min-w-0 truncate"><Truck size={20} className="mr-2 inline text-thread" aria-hidden="true" />{[l.number, l.vehicle_no || l.transporter].filter(Boolean).join(", ")}</span><Pill tone={l.sent_at ? "ok" : "wait"}>{l.sent_at ? t("Sent {day}", { day: when(l.sent_at) }) : t("Loading")}</Pill></Link></li>)}</ul>}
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
      <div className="relative">
        <div aria-hidden="true" className="absolute inset-x-[7%] top-4 h-1 rounded-full bg-line">
          <div className="h-full rounded-full bg-ok motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${100 * orderStages.indexOf(o.stage) / (orderStages.length - 1)}%` }} />
        </div>
        <div className="relative grid grid-cols-7">
          {orderStages.map((s, i) => <button key={s} type="button" title={stageNames[s][mine]} aria-label={stageNames[s][mine]} aria-current={s === o.stage ? "step" : undefined} aria-pressed={s === stage} disabled={s === o.stage || state.busy} onClick={() => setStage(s)} className="flex min-h-11 min-w-0 flex-col items-center gap-2 py-0.5 text-xs">
            <span className={`grid aspect-square w-8 max-w-[88%] place-items-center rounded-full border-2 font-semibold motion-safe:transition-transform ${s === stage ? "scale-110 border-thread bg-thread text-white" : i <= orderStages.indexOf(o.stage) ? "border-ok bg-ok-tint text-ok" : "border-line bg-paper"}`}>{i + 1}</span>
            <span className="hidden max-w-full truncate sm:block">{t(shortStage[s])}</span>
          </button>)}
        </div>
      </div>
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
