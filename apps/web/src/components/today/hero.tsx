"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, GearSix, MagnifyingGlass, Plus, SlidersHorizontal, CalendarBlank, CurrencyInr, Factory, FileText, Checks, ChatsCircle, Wrench, type Icon } from "@phosphor-icons/react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { longDay, useHas, useMe, type Overview, type Role } from "@/lib/crm";
import { rupees } from "@/lib/money";
import { useT } from "@/lib/i18n";
import { actionsFor, openFinder, openScanner, pagesFor } from "../crm/menu";
import { Dialog } from "../crm/parts";
import { Bell } from "../crm/notices";
import { about, type MoneyNow, type Now } from "./data";

export function Hero({ view, customize }: { view: Role; customize?: () => void }) {
  const t = useT(), has = useHas();
  const [open, setOpen] = useState(false);
  const name = useMe()?.name.split(/\s+/)[0] ?? "";
  const button = "grid size-11 place-items-center rounded-xl border border-line bg-paper transition-colors hover:bg-cloth";
  return <header className="flex flex-wrap items-center justify-between gap-4">
    <div>
      <p className="flex items-center gap-2 text-sm font-medium text-ink-soft"><CalendarBlank size={17}/>{longDay()}</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-[-.045em] sm:text-4xl">{t("Welcome back, {name}", { name })}</h1>
    </div>
    <div className="flex items-center gap-2 max-sm:w-full">
      <button className={button} onClick={openFinder} aria-label={t("Search")}><MagnifyingGlass size={20}/></button>
      {customize && <button className={button} onClick={customize} aria-label={t("Choose what you see here")}><SlidersHorizontal size={20}/></button>}
      <Bell />
      <Link href="/settings" className={button+" lg:hidden"} aria-label={t("Settings")}><GearSix size={21}/></Link>
      <button onClick={() => setOpen(true)} className="ml-auto flex min-h-11 items-center gap-2 rounded-xl bg-thread px-4 font-medium text-white shadow-md shadow-thread/20 hover:bg-thread-deep"><Plus weight="bold"/>{t("New")}</button>
    </div>
    {open && <Dialog title={t("Start something")} onClose={() => setOpen(false)}>
      {actionsFor(view, has).map(({key,label,icon: Mark,href}) => {
        const content = <><Mark size={21} className="text-thread"/>{t(label)}</>;
        const style = "flex w-full items-center gap-3 rounded-xl p-3 hover:bg-cloth";
        return href ? <Link key={key} href={href} className={style} onClick={() => setOpen(false)}>{content}</Link> :
          <button key={key} className={style} onClick={() => { setOpen(false); openScanner(); }}>{content}</button>;
      })}
    </Dialog>}
  </header>;
}

const total = (days: MoneyNow["days"]) => days.reduce((sum,d) => sum+d.amount,0);
const date = (day: string) => new Date(day.slice(0,10)+"T12:00:00").toLocaleDateString("en-IN",{day:"numeric",month:"short"});

function Collections({ money }: { money: MoneyNow }) {
  const t = useT();
  const [range,setRange] = useState(7);
  const days = money.days.slice(-range);
  const previous = total(money.days.slice(-14,-7));
  const amount = total(days);
  const change = previous && Math.round(100*(amount-previous)/previous);
  return <section className="relative isolate flex min-w-0 flex-col overflow-hidden rounded-3xl bg-[#080b12] p-5 text-white shadow-xl shadow-blue-950/15 sm:p-7">
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_85%_0%,#25439980,transparent_65%)]"/>
    <div aria-hidden className="absolute inset-0 -z-10 opacity-15 [background:radial-gradient(#adcaff_1px,transparent_1px)_0_0/16px_16px] [mask-image:linear-gradient(to_left,black,transparent)]"/>
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-medium text-blue-100">{t("Money received")}</h2>
      <div className="flex rounded-xl border border-white/15 bg-black/25 p-1">
        {[7,14].map(n => <button key={n} aria-pressed={range===n} onClick={() => setRange(n)} className="rounded-lg px-3 py-2 text-xs font-semibold text-blue-100 transition-colors hover:bg-white/10 aria-pressed:bg-white aria-pressed:text-black">{t("{n} days",{n})}</button>)}
      </div>
    </div>
    <p className="mt-1 break-words text-4xl font-semibold tracking-[-.05em] tabular-nums sm:text-5xl">{rupees(amount)}</p>
    <p className="mt-2 text-sm text-blue-100/85">{range===7 && previous>0 ? <><span className="mr-2 rounded-md bg-white/10 px-2 py-1 font-semibold text-white">{change>0?"+":""}{change}%</span>{t("vs previous 7 days")}</> : days.length>0 && date(days[0].day)+" – "+date(days[days.length-1].day)}</p>
    <div className="mt-6 h-44 grow text-xs" aria-label={t("Money received")}>
      {days.some(d=>d.amount) ? <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={days} margin={{top:10,right:10,bottom:0,left:0}}>
          <defs><linearGradient id="receipts" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#568cff" stopOpacity=".6"/><stop offset="1" stopColor="#3968ff" stopOpacity=".01"/></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="#ffffff20" strokeDasharray="4 5"/>
          <XAxis dataKey="day" tickFormatter={date} tickLine={false} axisLine={false} stroke="#b5c2dc" minTickGap={15} tickMargin={10}/>
          <YAxis tickFormatter={about} width={50} tickLine={false} axisLine={false} stroke="#b5c2dc" tickCount={4}/>
          <Tooltip labelFormatter={v=>date(String(v))} formatter={v=>[rupees(Number(v)),t("Money received")]} contentStyle={{background:"#10182a",border:"1px solid #374667",borderRadius:12}} itemStyle={{color:"white"}}/>
          <Area type="monotone" dataKey="amount" stroke="#80adff" strokeWidth={3} fill="url(#receipts)" isAnimationActive={false} activeDot={{r:5}}/>
        </AreaChart>
      </ResponsiveContainer> : <p className="grid h-full place-items-center text-blue-100">{t("No payments received in this period.")}</p>}
    </div>
  </section>;
}

export function Snapshot({data,now,view,left,off}:{data: Overview;now: Now;view: Role;left:number;off:string[]}) {
  const t = useT(), has = useHas();
  const allowed = new Set(pagesFor(view,has).map(p=>p.href));
  const money = allowed.has("/money") && !off.includes("money") && now.money;
  const rows: [Icon,string,string|number,string][] = [];
  if(now.orders && !off.includes("orders")) rows.push([Factory,"Orders",now.orders.stages.reduce((s,d)=>s+d.n,0),"/orders"]);
  if(now.sales && !off.includes("sales")) rows.push([FileText,"Open quotations",now.sales.open.n,"/quotes"]);
  if(money) rows.push([CurrencyInr,"Outstanding",about(money.owed.late+money.owed.later),"/money"]);
  if(now.machines && !off.includes("machines")) rows.push([Wrench,"Service due",now.machines.length,"/machines"]);
  rows.push([ChatsCircle,"Waiting for reply",data.waiting.length,"/inbox"],[Checks,"Tasks due",data.due.length,"/tasks"]);
  return <div className="grid min-w-0 gap-4 xl:grid-cols-[1.65fr_1fr]">
    {money ? <Collections money={money}/> : <section className="grid content-center rounded-3xl bg-[radial-gradient(ellipse_at_top_right,#23459a,#080b12_75%)] p-7 text-white">
      <h2 className="text-lg">{t("Today")}</h2>
      <p className="my-4 text-5xl font-semibold tracking-tight">{now.done} / {left+now.done}</p>
      <progress className="w-full accent-blue-400" value={now.done} max={left+now.done||1}/>
      <p className="mt-3">{t("{n} done today",{n:now.done})}</p>
    </section>}
    <section className="rounded-3xl border border-line bg-paper px-5 py-3 shadow-sm sm:px-6">
      <h2 className="py-3 text-xl font-semibold tracking-tight">{t("Overview")}</h2>
      <div className="divide-y divide-line">{rows.filter(r=>allowed.has(r[3])).slice(0,4).map(([Mark,label,value,href])=>
        <Link key={href} href={href} className="group flex min-h-18 items-center gap-3 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-thread-tint text-thread transition-colors group-hover:bg-thread group-hover:text-white"><Mark size={22} weight="duotone"/></span>
          <span className="grow text-ink-soft group-hover:text-thread">{t(label)}</span>
          <strong className="text-2xl font-semibold tracking-tight tabular-nums">{value}</strong><ArrowUpRight className="shrink-0 text-ink-soft group-hover:text-thread"/>
        </Link>)}</div>
    </section>
  </div>;
}
