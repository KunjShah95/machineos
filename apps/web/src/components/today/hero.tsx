"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddressBook, CalendarCheck, ChatsCircle, CurrencyInr, FileText, GearSix, Kanban, MagnifyingGlass, Megaphone, QrCode, Storefront, UserPlus, Wrench, type Icon } from "@phosphor-icons/react";
import { longDay, useHas, useMe, type Role } from "@/lib/crm";
import type { Part } from "@/lib/features";
import { useT } from "@/lib/i18n";
import { setKept } from "@/lib/keep";
import { FindDialog } from "../business/factory";
import { Bell } from "../crm/notices";

type Action = { label: string; icon: Icon; href: string; part?: Part };
const actions: Record<string, Action> = {
  quote: { label: "Quotation", icon: FileText, href: "/quotes?q=new", part: "quotes" }, sale: { label: "Direct sale", icon: Storefront, href: "/sales?s=new", part: "money" },
  scan: { label: "Scan", icon: QrCode, href: "", part: "orders" }, customer: { label: "Customer", icon: UserPlus, href: "/customers?add=1" }, task: { label: "Task", icon: Kanban, href: "/tasks?add=1" },
  money: { label: "Payments", icon: CurrencyInr, href: "/money", part: "money" }, people: { label: "Customers", icon: AddressBook, href: "/customers" }, machines: { label: "Machines", icon: Wrench, href: "/machines", part: "service" },
  chats: { label: "Chats", icon: ChatsCircle, href: "/inbox" }, marketing: { label: "Marketing", icon: Megaphone, href: "/marketing", part: "marketing" }, attendance: { label: "Attendance", icon: CalendarCheck, href: "/attendance", part: "attendance" },
};
const mine: Record<Role, (keyof typeof actions)[]> = {
  admin: ["quote", "sale", "scan", "money", "customer", "task"], sales: ["quote", "sale", "customer", "scan", "task"], service: ["scan", "machines", "people", "chats", "task"],
  accounts: ["money", "sale", "attendance", "scan", "task"], marketing: ["marketing", "chats", "task"],
};
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning, {name}" : h < 17 ? "Good afternoon, {name}" : "Good evening, {name}"; };

/** The day in a sentence, the usual jobs one tap away, and a seam that fills as things get done. */
export function Hero({ view, lines, done, left }: { view: Role; lines: string[]; done: number; left: number }) {
  const t = useT();
  const router = useRouter();
  const has = useHas();
  const name = useMe()?.name.split(/\s+/)[0] ?? "";
  const [scanning, setScanning] = useState(false);
  const all = done + left, share = all ? done / all : 1;
  const find = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setKept("customers:q", String(new FormData(e.currentTarget).get("q"))); setKept("customers:stage", "");
    router.push("/customers", { transitionTypes: ["nav-forward"] });
  };
  const button = "group flex w-20 flex-col items-center gap-2 text-center font-medium sm:w-24";
  const face = "grid size-14 place-items-center rounded-2xl bg-white text-thread-deep transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-95 sm:size-16";
  return (
    <header className="day-sheet px-4 pt-5 pb-6 text-white sm:rounded-3xl sm:px-7 sm:pt-6 sm:pb-7">
      <div className="flex items-center justify-between gap-3">
        <p className="text-white/85">{longDay()}</p>
        <div className="flex items-center gap-1 [&_button:hover]:bg-white/15 [&_svg]:text-white">
          {(view === "admin" || view === "sales" || view === "service") && <form role="search" onSubmit={find} className="relative hidden w-60 md:block"><MagnifyingGlass size={20} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" /><input name="q" type="search" aria-label={t("Search customers")} placeholder={t("Search customers")} className="min-h-11 w-full rounded-full bg-white/15 pr-4 pl-11 text-white placeholder:text-white/80 focus:bg-white/25 focus:outline-2 focus:outline-white" /></form>}
          <Bell /><Link href="/settings" aria-label={t("Settings")} transitionTypes={["nav-forward"]} className="grid size-11 place-items-center lg:hidden"><GearSix size={26} /></Link>
        </div>
      </div>
      <h1 className="mt-2 text-3xl leading-tight font-semibold tracking-tight sm:text-[2.5rem]">{t(greeting(), { name })}</h1>
      <p className="mt-2 max-w-2xl text-lg text-white/95 sm:text-xl">{lines.length ? lines.join(" ") : left ? t(left === 1 ? "1 thing to do today." : "{n} things to do today.", { n: left }) : t("Everything is done. Nothing is waiting for you.")}</p>
      <nav aria-label={t("Start something")} className="mt-6 -mx-1 flex gap-x-1 gap-y-4 overflow-x-auto px-1 pt-1 pb-1 sm:-ml-4 sm:gap-x-3">
        {mine[view].filter((k) => !actions[k].part || has(actions[k].part!)).map((k) => {
          const { label, icon: Icon, href } = actions[k], inside = <><span className={face}><Icon size={28} aria-hidden="true" /></span>{t(label)}</>;
          return href ? <Link key={k} href={href} transitionTypes={["nav-forward"]} className={`${button} shrink-0`}>{inside}</Link> : <button key={k} type="button" onClick={() => setScanning(true)} className={`${button} shrink-0`}>{inside}</button>;
        })}
      </nav>
      {all > 0 && <div className="mt-6"><div role="img" aria-label={t("{done} done today, {left} to go", { done, left })} className="relative"><span className="day-seam block text-white/35" /><span className="day-seam absolute inset-y-0 left-0 block transition-[width] duration-700" style={{ width: `${share * 100}%` }} /></div><p aria-hidden="true" className="mt-2 text-white/85">{t("{done} done today, {left} to go", { done, left })}</p></div>}
      {scanning && <div className="text-ink"><FindDialog onClose={() => setScanning(false)} /></div>}
    </header>
  );
}
