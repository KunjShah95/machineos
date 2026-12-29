"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CheckCircle, Circle, SlidersHorizontal } from "@phosphor-icons/react";
import { useApi, useHas, useMe, useOverview, useView, type Overview, type Role } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { useStored } from "@/lib/stored";
import { useNow } from "../today/data";
import { Hero, Snapshot } from "../today/hero";
import { Jobs } from "../today/jobs";
import { ComingPanel, MachinesPanel, MoneyPanel, OrdersPanel, Panel, SalesPanel, TeamPanel } from "../today/panels";
import { Todo, todoCount } from "../today/todo";
import { Dialog, Loading, primary, Problem } from "./parts";

export function Today() {
  const { view } = useView();
  return view ? <Day key={view} view={view} /> : <DayLoading />;
}

function DayLoading() {
  return <div role="status" aria-label="Loading" className="mx-auto max-w-[82rem] space-y-5 p-4 sm:p-7">
    <div className="h-16 w-64 rounded-xl bg-cloth-deep" />
    <div className="grid gap-4 xl:grid-cols-[1.65fr_1fr] motion-safe:animate-pulse">
      <div className="h-90 rounded-3xl bg-[#080b12]" /><div className="h-90 rounded-3xl bg-paper" />
    </div>
  </div>;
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
  const service = view === "service";
  const blocks: Block[] = [
    ...(now.orders && !service ? [{ key: "orders", label: "What goes out next?", show: <OrdersPanel o={now.orders} /> }] : []),
    ...(view === "marketing" ? [{ key: "reach", label: "People to contact", show: <Reach /> }] : []),
    ...(now.money ? [{ key: "money", label: "How much money came in?", side: true, show: <MoneyPanel m={now.money} /> }] : []),
    ...(now.sales ? [{ key: "sales", label: "How much did we sell?", show: <SalesPanel s={now.sales} /> }] : []),
    ...(now.machines && (service || now.machines.length) ? [{ key: "machines", label: "Which machines need service?", side: true, show: <MachinesPanel list={now.machines} /> }] : []),
    ...(data.workload.length > 1 ? [{ key: "team", label: "Who is busy?", show: <TeamPanel people={data.workload} /> }] : []),
    ...(data.later.length ? [{ key: "later", label: "What is coming up?", side: !service, show: <ComingPanel tasks={data.later} /> }] : []),
  ];
  const on = blocks.filter((b) => !off.includes(b.key)), main = on.filter((b) => !b.side), right = on.filter((b) => b.side);
  const todo = todoCount(now.todo, service ? { ...data, due: [] } : data) + (service ? data.jobs.length : 0);
  const calm = service && !now.todo.length && !data.waiting.length && !data.failed.length;
  return (
    <div className="mx-auto max-w-[82rem] space-y-5 px-4 py-5 sm:px-6 lg:p-8">
      <Hero view={view} customize={blocks.length ? () => setChoosing(true) : undefined} />
      <Snapshot data={data} now={now} view={view} left={todo} off={off} />
      <div className="grid gap-6 ">
        {view === "admin" && !todo && <Ready data={data} />}
        {!calm && <Todo data={data} todo={now.todo} done={now.done} refresh={refresh} tasks={!service} />}
        {service && <Jobs data={data} refresh={refresh} />}
      </div>
      {view === "admin" && todo > 0 && <div className="empty:hidden"><Ready data={data} /></div>}
      {on.length > 0 && <div className={`grid items-start gap-6  ${main.length && right.length ? "xl:grid-cols-[1.45fr_1fr]" : ""}`}>
        {main.length > 0 && <div className="grid min-w-0 gap-6">{main.map((b) => <div key={b.key} className="min-w-0">{b.show}</div>)}</div>}
        {right.length > 0 && <div className={`grid min-w-0 items-start gap-6 ${main.length ? "max-xl:md:grid-cols-2" : "md:grid-cols-2"}`}>{right.map((b) => <div key={b.key} className="min-w-0">{b.show}</div>)}</div>}
      </div>}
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
