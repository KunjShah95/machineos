"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CheckCircle, Circle, SlidersHorizontal } from "@phosphor-icons/react";
import { useApi, useHas, useMe, useOverview, useView, type Overview, type Role } from "@/lib/crm";
import { useT, type T } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { useStored } from "@/lib/stored";
import { about, useNow, type Now } from "../today/data";
import { Hero } from "../today/hero";
import { Jobs } from "../today/jobs";
import { ComingPanel, MachinesPanel, MoneyPanel, OrdersPanel, Panel, SalesPanel, TeamPanel } from "../today/panels";
import { Todo, todoCount } from "../today/todo";
import { Dialog, Loading, primary, Problem } from "./parts";

/** Everyone starts on the same page: the day in a sentence, what to do next, then the parts that belong to their work. */
export function Today() {
  const { view } = useView();
  return view ? <Day key={view} view={view} /> : <DayLoading />;
}

/** The day in up to three short sentences. The most pressing first. */
function story(t: T, view: Role, data: Overview, now: Now) {
  const late = now.todo.filter((n) => n.kind === "order_late").length, chats = data.waiting.length, week = now.money?.days.slice(7).reduce((n, d) => n + d.amount, 0) ?? 0;
  const many = (n: number, one: string, more: string) => n > 0 && t(n === 1 ? one : more, { n });
  return [
    view === "service" && many(data.jobs.length, "You have 1 open job.", "You have {n} open jobs."),
    many(chats, "1 customer is waiting for a reply.", "{n} customers are waiting for a reply."),
    many(late, "1 order is late.", "{n} orders are late."),
    view === "accounts" && now.money && now.money.owed.late > 0 && t("{amount} is late from customers.", { amount: about(now.money.owed.late) }),
    view !== "service" && many(data.due.length, "1 task is due.", "{n} tasks are due."),
    week > 0 && t("{amount} came in over the last 7 days.", { amount: about(week) }),
  ].filter((x): x is string => !!x).slice(0, 3);
}

/** The shape of the page while it loads, so nothing jumps when the day arrives. */
function DayLoading() {
  const bone = "animate-pulse rounded-label bg-cloth-deep", sheet = "rounded-2xl border border-line bg-paper p-5";
  return (
    <div role="status" aria-label="Loading" className="mx-auto max-w-7xl space-y-5 p-4 sm:p-5 lg:p-6">
      <div className="space-y-3"><div className={`${bone} h-5 w-40`} /><div className={`${bone} h-10 w-72 max-w-full`} /><div className={`${bone} h-6 w-[28rem] max-w-full`} /></div>
      <div className="flex flex-wrap gap-2">{[32, 34, 24, 32, 32].map((w, i) => <div key={i} className={`${bone} h-12`} style={{ width: `${w / 4}rem` }} />)}</div>
      <div className="grid items-start gap-5 xl:grid-cols-[1.7fr_1fr]">
        <div className={`${sheet} space-y-5`}><div className={`${bone} h-7 w-36`} />{[60, 72, 54, 66].map((w) => <div key={w} className="flex items-center gap-3.5"><div className={`${bone} size-11 shrink-0`} /><div className={`${bone} h-6`} style={{ width: `${w}%` }} /></div>)}</div>
        <div className={`${sheet} space-y-5`}><div className={`${bone} h-7 w-36`} /><div className={`${bone} h-11 w-28`} /><div className={`${bone} h-32`} /></div>
      </div>
    </div>
  );
}

type Block = { key: string; label: string; side?: boolean; show: ReactNode };
function Day({ view }: { view: Role }) {
  const t = useT();
  const overview = useOverview(), today = useNow();
  const [off, setOff] = useStored<string[]>(`today-off:${view}`, []);
  const [choosing, setChoosing] = useState(false);
  const error = overview.error ?? today.error, data = overview.data, now = today.data;
  if (!data || !now) return error ? <div className="p-8"><Problem>{t(error.message)}</Problem></div> : <DayLoading />;
  const refresh = () => { overview.mutate(); today.mutate(); };
  const service = view === "service", started = now.orders?.stages.length || now.money?.owed.n || now.money?.days.some((d) => d.amount) || now.sales?.open.n;
  const blocks: Block[] = [
    ...(now.orders && !service ? [{ key: "orders", label: "Your orders", show: <OrdersPanel o={now.orders} /> }] : []),
    ...(view === "marketing" ? [{ key: "reach", label: "People to contact", show: <Reach /> }] : []),
    ...(now.money ? [{ key: "money", label: "Money received", side: true, show: <MoneyPanel m={now.money} /> }] : []),
    ...(now.sales ? [{ key: "sales", label: "Sold this month", side: true, show: <SalesPanel s={now.sales} /> }] : []),
    ...(now.machines && (service || now.machines.length) ? [{ key: "machines", label: "Service coming up", side: true, show: <MachinesPanel list={now.machines} /> }] : []),
    ...(data.workload.length > 1 ? [{ key: "team", label: "Your team", side: true, show: <TeamPanel people={data.workload} /> }] : []),
    ...(data.later.length ? [{ key: "later", label: "Coming up", side: !service, show: <ComingPanel tasks={data.later} /> }] : []),
  ];
  const on = blocks.filter((b) => !off.includes(b.key)), main = on.filter((b) => !b.side), right = on.filter((b) => b.side);
  const todo = todoCount(now.todo, service ? { ...data, due: [] } : data) + (service ? data.jobs.length : 0);
  const calm = service && !now.todo.length && !data.waiting.length && !data.failed.length;
  return (
    <div className="rise mx-auto max-w-7xl space-y-5 pb-10 sm:p-5 lg:p-6">
      <Hero view={view} lines={story(t, view, data, now)} done={now.done} left={todo} />
      <div className={`grid items-start gap-5 px-4 sm:px-0 ${right.length ? "xl:grid-cols-[1.7fr_1fr]" : ""}`}>
        <div className="grid min-w-0 gap-5">
          {view === "admin" && !todo && <Ready data={data} />}
          {!calm && <Todo data={data} todo={now.todo} refresh={refresh} tasks={!service} />}
          {view === "admin" && todo > 0 && <Ready data={data} />}
          {service && <Jobs data={data} refresh={refresh} />}
          {main.map((b) => <div key={b.key} className="min-w-0">{b.show}</div>)}
        </div>
        {right.length > 0 && <div className="grid min-w-0 gap-5 max-xl:sm:grid-cols-2">{right.map((b) => <div key={b.key} className="min-w-0">{b.show}</div>)}</div>}
      </div>
      {blocks.length > 1 && !!started && <div className="text-center"><button type="button" onClick={() => setChoosing(true)} className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-medium text-ink-soft hover:bg-cloth hover:text-ink"><SlidersHorizontal size={20} aria-hidden="true" />{t("Choose what you see here")}</button></div>}
      {choosing && <Dialog title={t("Choose what you see here")} onClose={() => setChoosing(false)}><p className="mb-3 text-ink-soft">{t("Only this device changes. What you have to do always stays.")}</p>{blocks.map((b) => <label key={b.key} className="flex min-h-12 items-center gap-3 border-t border-line text-lg"><input type="checkbox" checked={!off.includes(b.key)} onChange={(e) => setOff(e.target.checked ? off.filter((k) => k !== b.key) : [...off, b.key])} className="size-5 accent-thread" />{t(b.label)}</label>)}</Dialog>}
    </div>
  );
}

/** For a new company: one next step at a time. Gone once everything is done. */
function Ready({ data }: { data: Overview }) {
  const t = useT();
  const me = useMe();
  const [hidden, setHidden] = useStored("setup-hidden", 0);
  const steps = [
    { done: !!me?.kind, title: "Choose your business type", text: "It decides which parts of the app you see.", href: "/setup" },
    { done: data.company_ready, title: "Add company details", text: "They print on your quotations and invoices.", href: "/settings?s=company" },
    { done: data.connected, title: "Connect WhatsApp", text: "Customer messages will arrive here.", href: "/settings?s=whatsapp" },
    { done: data.members > 1, title: "Add a teammate", text: "They get a link and choose their own password.", href: "/team" },
    { done: data.customers > 0, title: "Add a customer", text: "Start with someone you are quoting now.", href: "/customers?add=1" },
  ];
  const next = steps.find((s) => !s.done), done = steps.filter((s) => s.done).length;
  if (!next || hidden) return null;
  return (
    <section className="rounded-2xl border border-thread/20 bg-thread-tint p-5">
      <div className="flex min-h-8 items-center justify-between gap-4"><p className="font-medium text-thread-deep">{t("Getting ready: {done} of {all} done", { done, all: steps.length })}</p><button type="button" onClick={() => setHidden(1)} className="-my-2 -mr-2 min-h-11 shrink-0 rounded-label px-2 font-medium text-thread-deep hover:underline">{t("Hide this")}</button></div>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-4"><div><h2 className="text-xl font-semibold tracking-tight">{t(next.title)}</h2><p>{t(next.text)}</p></div><Link href={next.href} transitionTypes={["nav-forward"]} aria-label={`${t("Open")}: ${t(next.title)}`} className={primary}>{t("Open")}</Link></div>
      {!data.customers && <Link href="/settings?s=sample" transitionTypes={["nav-forward"]} className="mt-2 inline-flex min-h-11 items-center font-medium text-thread-deep underline">{t("Try it with sample data first")}</Link>}
      <ol className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-thread/15 pt-3 text-[0.95rem]">{steps.map((s) => { const Mark = s.done ? CheckCircle : Circle; return <li key={s.title} className={`flex items-center gap-1.5 ${s.done ? "text-ok" : s === next ? "font-medium" : "text-ink-soft"}`}><Mark size={18} weight={s.done ? "fill" : "regular"} aria-hidden="true" />{t(s.title)}{s.done && <span className="sr-only"> ({t("Done")})</span>}</li>; })}</ol>
    </section>
  );
}

type Report = { sources: { spent: number }[]; groups: Record<string, unknown[]> };
/** Marketing: who to write to today, and what was spent. */
function Reach() {
  const t = useT();
  const on = useHas()("marketing");
  const { data, error } = useApi<Report>(on ? "marketing" : null, 30000);
  if (!on) return null;
  if (!data) return error ? <Problem>{t(error.message)}</Problem> : <Loading />;
  const rows = [["Quoted, no order yet", "Ask if they have a question about the price.", data.groups.quoted.length], ["Quiet for 60 days", "Share something new with them.", data.groups.quiet.length], ["Source not known", "Fill it in, to see what works.", data.groups.unknown.length]] as const;
  return <Panel title="People to contact" href="/marketing" more="Lists"><ul className="divide-y divide-line">{rows.map(([label, text, n]) => <li key={label}><Link href="/marketing" transitionTypes={["nav-forward"]} className="flex min-h-18 items-center gap-4 py-2 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth"><span className="w-14 shrink-0 text-center text-3xl font-semibold">{n}</span><span><strong className="block font-semibold">{t(label)}</strong><span className="text-ink-soft">{t(text)}</span></span></Link></li>)}</ul><p className="flex justify-between gap-3 border-t border-line pt-3"><span>{t("Marketing spend")}</span><strong className="font-semibold">{rupees(data.sources.reduce((n, s) => n + s.spent, 0))}</strong></p></Panel>;
}
