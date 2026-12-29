"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, TrendDown, TrendUp, Truck } from "@phosphor-icons/react";
import { dueDay, isLate, roles, weekday, type Overview } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { stageNames, type OrderStage } from "@/lib/orders";
import { Avatar } from "../crm/parts";
import { about, type MachineDue, type MoneyNow, type OrdersNow, type SalesNow } from "./data";

const forward = ["nav-forward"];
export function Panel({ title, href, more = "Open", children, className = "" }: { title: string; href?: string; more?: string; children: ReactNode; className?: string }) {
  const t = useT();
  return (
    <section className={`rounded-2xl border border-line bg-paper p-5 shadow-[0_1px_2px_rgb(18_22_31/0.04)] ${className}`}>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3"><h2 className="text-lg font-semibold tracking-tight sm:text-xl">{t(title)}</h2>{href && <Link href={href} transitionTypes={forward} aria-label={`${t(more)}: ${t(title)}`} className="flex min-h-10 items-center gap-1 rounded-full px-2.5 text-[0.95rem] font-semibold text-thread transition-colors hover:bg-thread-tint">{t(more)}<ArrowRight size={15} weight="bold" aria-hidden="true" /></Link>}</div>
      {children}
    </section>
  );
}
function Change({ now, before, than }: { now: number; before: number; than: string }) {
  const t = useT();
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100), Icon = pct < 0 ? TrendDown : TrendUp;
  return <p className="mt-1 flex items-center gap-1.5 text-ink-soft"><Icon size={20} weight="bold" className={pct < 0 ? "text-block" : "text-ok"} aria-hidden="true" /><span>{pct ? t(pct < 0 ? "{n}% less than {when}" : "{n}% more than {when}", { n: Math.abs(pct), when: t(than) }) : t("The same as {when}", { when: t(than) })}</span></p>;
}

/** Money in, this week against last week, then what is still owed. */
export function MoneyPanel({ m }: { m: MoneyNow }) {
  const t = useT();
  const last = m.days.slice(0, 7), week = m.days.slice(7), sum = (d: MoneyNow["days"]) => d.reduce((n, x) => n + x.amount, 0);
  const most = Math.max(1, ...m.days.map((d) => d.amount)), owed = m.owed.late + m.owed.later, compare = sum(last) > 0;
  return (
    <Panel title="Money received" href="/money">
      <p className="type-data text-4xl font-semibold tracking-tight sm:text-5xl">{about(sum(week))}</p>
      <p className="text-ink-soft">{t("in the last 7 days")}</p>
      <Change now={sum(week)} before={sum(last)} than="the 7 days before" />
      {sum(m.days) > 0 && <>
        <ol className="mt-5 flex h-32 items-end border-b border-line">{week.map((d, i) => (
          <li key={d.day} tabIndex={0} aria-label={t("{day}: {now}. A week before: {before}", { day: dueDay(d.day), now: rupees(d.amount), before: rupees(last[i].amount) })} className="group relative flex h-full flex-1 items-end justify-center gap-0.5 rounded-t-lg px-1 hover:bg-cloth focus-visible:bg-cloth">
            {compare && <span className="max-w-4 flex-1 rounded-t-[4px] bg-[#c3cad5]" style={{ height: `${(last[i].amount / most) * 100}%` }} />}<span className={`flex-1 rounded-t-[4px] bg-thread ${compare ? "max-w-4" : "max-w-7"}`} style={{ height: `${(d.amount / most) * 100}%` }} />
            <span aria-hidden="true" className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-label bg-ink px-3 py-2 text-left whitespace-nowrap text-white group-hover:block group-focus:block ${i < 2 ? "left-0" : i > 4 ? "right-0" : ""}`}><strong className="block font-semibold">{rupees(d.amount)}</strong><span className="text-sm text-white/80">{t("A week before")}: {rupees(last[i].amount)}</span></span>
          </li>))}</ol>
        <ol aria-hidden="true" className="mt-1.5 flex text-sm text-ink-soft">{week.map((d, i) => <li key={d.day} className={`flex-1 text-center ${i === 6 ? "font-semibold text-ink" : ""}`}>{weekday(d.day)}</li>)}</ol>
        {compare && <p className="mt-2 flex gap-4 text-sm text-ink-soft"><span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-thread" />{t("These 7 days")}</span><span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-[#c3cad5]" />{t("The week before")}</span></p>}</>}
      {owed > 0 ? <div className="mt-5 border-t border-line pt-4">
        <p className="flex items-baseline justify-between gap-3"><span className="font-semibold">{t("Customers owe you")}</span><span className="text-2xl font-semibold">{about(owed)}</span></p>
        <div aria-hidden="true" className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full">{m.owed.late > 0 && <span className="bg-block" style={{ flexGrow: m.owed.late }} />}{m.owed.later > 0 && <span className="bg-thread" style={{ flexGrow: m.owed.later }} />}</div>
        <dl className="mt-2.5 space-y-1">{m.owed.late > 0 && <div className="flex justify-between gap-3"><dt className="flex items-center gap-2"><span aria-hidden="true" className="size-2.5 rounded-full bg-block" />{t("Late")} ({m.owed.late_n})</dt><dd className="font-semibold">{rupees(m.owed.late)}</dd></div>}{m.owed.later > 0 && <div className="flex justify-between gap-3"><dt className="flex items-center gap-2"><span aria-hidden="true" className="size-2.5 rounded-full bg-thread" />{t("Not due yet")}</dt><dd className="font-semibold">{rupees(m.owed.later)}</dd></div>}</dl>
      </div> : <p className="mt-4 text-ok">{t("No customer owes you money.")}</p>}
      {m.bills.n > 0 && <p className="mt-3 flex justify-between gap-3 border-t border-line pt-3"><span>{t("You have to pay")} ({m.bills.n})</span><span className="font-semibold">{rupees(m.bills.due)}</span></p>}
    </Panel>
  );
}

const line: [OrderStage, string][] = [["confirmed", "New"], ["material", "Material"], ["making", "Making"], ["testing", "Testing"], ["ready", "Ready"], ["dispatched", "Sent"]];
/** Every open order on its way through the factory, and the ones that go out next. */
export function OrdersPanel({ o }: { o: OrdersNow }) {
  const t = useT();
  const lang = useLang();
  const at = new Map(o.stages.map((s) => [s.stage, s]));
  return (
    <Panel title="Your orders" href="/orders" more="All orders">
      {!o.stages.length ? <p className="pb-3 text-ink-soft">{t("When a customer accepts a quotation, the order travels along here until it reaches them.")}</p> : <>
        <ol className="grid grid-cols-3 gap-1.5 lg:grid-cols-6 lg:gap-0">{line.map(([s, short]) => { const n = at.get(s)?.n ?? 0, late = at.get(s)?.late ?? 0; return (
          <li key={s} className={`station flex min-h-22 flex-col justify-center py-3 pr-3 pl-5 ${n ? s === "dispatched" ? "bg-ok-tint" : "bg-thread-tint" : "bg-cloth"}`}>
            <span className={`type-data leading-none ${n ? "text-3xl font-semibold" : "text-2xl text-ink-soft"}`}>{n}</span><span className={`mt-1.5 leading-tight ${n ? "font-medium" : "text-ink-soft"}`}>{t(short)}</span>{late > 0 && <span className="mt-1 text-sm font-semibold text-block">{t("{n} late", { n: late })}</span>}
          </li>); })}</ol>
        {(o.steps.length > 0 || o.finished > 0 || o.loading > 0) && <div className="mt-4 flex flex-wrap items-center gap-2"><span className="mr-1 font-semibold">{t("On the factory floor")}</span>{o.steps.map((s) => <Link key={s.name} href="/factory" transitionTypes={forward} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-3.5 hover:border-thread">{t(s.name)}<strong className="font-semibold">{s.n}</strong></Link>)}{o.finished > 0 && <span className="rounded-full bg-ok-tint px-3.5 py-2 font-medium text-ok">{t("{n} finished today", { n: o.finished })}</span>}{o.loading > 0 && <Link href="/factory" transitionTypes={forward} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-3.5 hover:border-thread"><Truck size={20} aria-hidden="true" />{t(o.loading === 1 ? "1 truck loading" : "{n} trucks loading", { n: o.loading })}</Link>}</div>}
        {o.next.length > 0 && <><h3 className="mt-5 font-semibold">{t("Next to go out")}</h3><ul className="mt-1 divide-y divide-line">{o.next.map((x) => (
          <li key={x.id}><Link href={`/orders?o=${x.id}`} transitionTypes={forward} className="grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-4 py-2.5 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth sm:grid-cols-[1.2fr_1fr_7rem]">
            <span className="min-w-0"><strong className="block truncate font-semibold">{x.customer}</strong><span className="block truncate text-ink-soft">{[x.number, x.city].filter(Boolean).join(", ")}</span></span>
            <span className="max-sm:order-3 max-sm:col-span-2 max-sm:mt-1.5"><span className="block text-ink-soft">{stageNames[x.stage][lang]}{x.cards > 0 && `, ${t("{done} of {all} made", { done: x.done, all: x.cards })}`}</span>{x.cards > 0 && <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-cloth-deep"><span className="block h-full rounded-full bg-thread" style={{ width: `${(x.done / x.cards) * 100}%` }} /></span>}</span>
            <span className={`text-right ${x.promised_on && isLate(x.promised_on) ? "font-semibold text-block" : ""}`}>{x.promised_on ? t(isLate(x.promised_on) ? "Late, {day}" : "Due {day}", { day: dueDay(x.promised_on) }) : t("No date")}</span>
          </Link></li>))}</ul></>}</>}
    </Panel>
  );
}

export function SalesPanel({ s }: { s: SalesNow }) {
  const t = useT();
  return (
    <Panel title="Sold this month" href="/quotes" more="Quotations">
      <p className="type-data text-3xl font-semibold tracking-tight sm:text-4xl">{about(s.month)}</p>
      <p className="text-ink-soft">{t(s.n === 1 ? "1 order and direct sale" : "{n} orders and direct sales", { n: s.n })}</p>
      <Change now={s.month} before={s.before} than="the same days last month" />
      {s.open.n > 0 && <div className="mt-4 border-t border-line pt-3"><p className="flex items-baseline justify-between gap-3"><span className="font-semibold">{t(s.open.n === 1 ? "1 quotation is waiting for an answer" : "{n} quotations are waiting for an answer", { n: s.open.n })}</span><span className="font-semibold">{about(s.open.total)}</span></p>
        <ul className="mt-1 divide-y divide-line">{s.open.waiting.map((q) => <li key={q.id}><Link href={`/quotes?q=${q.id}`} transitionTypes={forward} className="flex min-h-13 items-center justify-between gap-3 py-1.5 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth"><span className="min-w-0"><span className="block truncate font-medium">{q.customer}</span><span className={isLate(q.valid_until) ? "text-block" : "text-ink-soft"}>{t(isLate(q.valid_until) ? "Price ended {day}" : "Price valid until {day}", { day: dueDay(q.valid_until) })}</span></span><span className="shrink-0">{about(q.total)}</span></Link></li>)}</ul></div>}
    </Panel>
  );
}

export function MachinesPanel({ list }: { list: MachineDue[] }) {
  const t = useT();
  return <Panel title="Service coming up" href="/machines">{list.length ? <ul className="divide-y divide-line">{list.map((m) => <li key={m.id}><Link href={`/machines?m=${m.id}`} transitionTypes={forward} className="flex min-h-14 items-center justify-between gap-3 py-2 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth"><span className="min-w-0"><span className="block truncate font-medium">{m.customer ?? m.model}</span><span className="block truncate text-ink-soft">{[m.model, m.serial, m.city].filter(Boolean).join(", ")}</span></span><span className={`shrink-0 ${isLate(m.due) ? "font-semibold text-block" : ""}`}>{isLate(m.due) ? t("Late, {day}", { day: dueDay(m.due) }) : dueDay(m.due)}</span></Link></li>)}</ul> : <p className="text-ink-soft">{t("No machine needs service in the next 2 weeks.")}</p>}</Panel>;
}

/** Only people with something on their plate, in words. */
export function TeamPanel({ people }: { people: Overview["workload"] }) {
  const t = useT();
  const busy = people.filter((p) => p.open || p.replies || p.late), free = people.filter((p) => !busy.includes(p));
  return <Panel title="Your team" href="/tasks" more="Tasks"><ul className="divide-y divide-line">{busy.map((p) => <li key={p.id} className="flex min-h-15 items-center gap-3 py-2"><Avatar name={p.name} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="text-ink-soft">{[p.open > 0 && t(p.open === 1 ? "1 task" : "{n} tasks", { n: p.open }), p.replies > 0 && t(p.replies === 1 ? "1 reply waiting" : "{n} replies waiting", { n: p.replies })].filter(Boolean).join(", ") || t(roles[p.role])}</span></span>{p.late > 0 && <span className="rounded-full bg-block-tint px-2.5 py-0.5 font-medium text-block">{t("{n} late", { n: p.late })}</span>}</li>)}</ul>{free.length > 0 && <p className={`text-ink-soft ${busy.length ? "border-t border-line pt-3" : ""}`}>{t("Nothing open: {names}", { names: free.map((p) => p.name).join(", ") })}</p>}</Panel>;
}
export function ComingPanel({ tasks }: { tasks: Overview["later"] }) {
  return <Panel title="Coming up" href="/tasks" more="Tasks"><ul className="divide-y divide-line">{tasks.map((d) => <li key={d.id}><Link href={`/tasks?t=${d.id}`} transitionTypes={forward} className="flex min-h-12 items-center justify-between gap-4 py-2 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth"><span className="min-w-0 truncate">{d.title}</span><span className="shrink-0 text-ink-soft">{dueDay(d.due_on)}</span></Link></li>)}</ul></Panel>;
}
