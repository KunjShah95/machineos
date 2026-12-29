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
import { field } from "../crm/parts";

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
  const button = "group flex min-h-18 min-w-0 grow basis-[30%] flex-col items-center justify-center gap-1.5 rounded-label border border-line bg-paper px-2 py-2.5 text-center text-[0.95rem] leading-tight font-medium shadow-[0_1px_2px_rgb(18_22_31/0.04)] transition-[border-color,background-color,transform] duration-150 hover:border-thread hover:bg-thread-tint active:scale-[0.98] sm:min-h-12 sm:grow-0 sm:basis-auto sm:flex-row sm:gap-2.5 sm:px-4";
  return (
    <header className="px-4 pt-4 sm:px-0 sm:pt-1">
      <div className="flex items-start justify-between gap-4">
        <p className="flex min-h-11 items-center text-ink-soft sm:min-h-0">{longDay()}</p>
        <div className="flex shrink-0 items-center gap-1">
          {(view === "admin" || view === "sales" || view === "service") && <form role="search" onSubmit={find} className="relative hidden w-60 md:block"><MagnifyingGlass size={20} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-soft" /><input name="q" type="search" aria-label={t("Search customers")} placeholder={t("Search customers")} className={`${field} pl-11!`} /></form>}
          <Bell /><Link href="/settings" aria-label={t("Settings")} transitionTypes={["nav-forward"]} className="grid size-11 place-items-center rounded-label hover:bg-cloth lg:hidden"><GearSix size={26} /></Link>
        </div>
      </div>
      <h1 className="text-3xl leading-tight font-semibold tracking-tight sm:-mt-4 sm:text-[2.25rem] md:max-w-[70%]">{t(greeting(), { name })}</h1>
      <p className="mt-1.5 max-w-[65ch] text-lg text-ink-soft">{lines.length ? lines.join(" ") : left ? t(left === 1 ? "1 thing to do today." : "{n} things to do today.", { n: left }) : t("Everything is done. Nothing is waiting for you.")}</p>
      <nav aria-label={t("Start something")} className="mt-5 flex flex-wrap gap-2">
        {mine[view].filter((k) => !actions[k].part || has(actions[k].part!)).map((k) => {
          const { label, icon: Icon, href } = actions[k], inside = <><Icon size={22} className="shrink-0 text-thread" aria-hidden="true" />{t(label)}</>;
          return href ? <Link key={k} href={href} transitionTypes={["nav-forward"]} className={button}>{inside}</Link> : <button key={k} type="button" onClick={() => setScanning(true)} className={button}>{inside}</button>;
        })}
      </nav>
      {all > 0 && <div className="mt-5 flex items-center gap-4">
        <div role="img" aria-label={t("{done} done today, {left} to go", { done, left })} className="relative flex-1"><span className="day-seam block text-[#c3cad5]" /><span className={`day-seam absolute inset-0 block transition-[clip-path] duration-700 ease-feed ${left ? "text-thread" : "text-ok"}`} style={{ clipPath: `inset(0 ${(1 - share) * 100}% 0 0)` }} /></div>
        <p aria-hidden="true" className="type-data shrink-0 text-ink-soft">{t("{done} done today, {left} to go", { done, left })}</p>
      </div>}
      {scanning && <FindDialog onClose={() => setScanning(false)} />}
    </header>
  );
}
