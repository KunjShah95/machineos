"use client";

import Link from "next/link";
import { ArrowUpRight, GearSix } from "@phosphor-icons/react";
import { dueDay, longDay, useApi, useHas, useOverview } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { today, type Invoice, type Quotation } from "../business/bits";
import { Bell } from "./notices";
import { Loading, Problem } from "./parts";

const forward = ["nav-forward"];
type Bill = { amount: number; paid_on: string | null };
type Report = { sources: { spent: number }[]; groups: Record<string, unknown[]> };
type Figure = [label: string, value: string | number, href: string];
const add = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** First screen for marketing and accounts: four figures from their own work, then their tasks. */
export function OfficeToday({ view }: { view: "marketing" | "accounts" }) {
  const t = useT();
  const money = view === "accounts";
  const on = useHas()(money ? "money" : "marketing");
  const tasks = useOverview();
  const report = useApi<Report>(money || !on ? null : "marketing", 30000);
  const invoices = useApi<Invoice[]>(money && on ? "invoices" : null, 30000);
  const bills = useApi<Bill[]>(money && on ? "bills" : null, 30000);
  const quotes = useApi<Quotation[]>(money && on ? "quotes" : null, 30000);
  const error = [tasks, report, invoices, bills, quotes].find((x) => x.error)?.error;
  let figures: Figure[] | undefined = on ? undefined : [];
  if (report.data) {
    const { groups, sources } = report.data;
    figures = [["Quoted, no order yet", groups.quoted.length, "/marketing"], ["Quiet for 60 days", groups.quiet.length, "/marketing"], ["Source not known", groups.unknown.length, "/marketing"], ["Marketing spend", rupees(add(sources.map((s) => s.spent))), "/marketing"]];
  } else if (invoices.data && bills.data && quotes.data) {
    const open = invoices.data.filter((i) => !i.cancelled_at && i.total > i.paid);
    const owed = (list: Invoice[]) => rupees(add(list.map((i) => i.total - i.paid)));
    figures = [["To collect", owed(open), "/money"], ["Overdue", owed(open.filter((i) => i.due_on < today())), "/money"], ["Bills to pay", rupees(add(bills.data.filter((b) => !b.paid_on).map((b) => b.amount))), "/money"], ["Orders without an invoice", quotes.data.filter((q) => q.status === "accepted" && !q.invoice_id).length, "/quotes"]];
  }
  if (error) return <div className="p-8"><Problem>{t(error.message)}</Problem></div>;
  if (!figures || !tasks.data) return <Loading />;
  const list = [...tasks.data.due, ...tasks.data.later];
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pt-6 pb-10 sm:px-6 lg:px-8 lg:pt-8">
      <header className="flex items-start justify-between gap-4"><div><p className="text-ink-soft">{longDay()}</p><h1 className="text-[2rem] leading-tight font-semibold tracking-tight">{t(money ? "Accounts" : "Marketing")}</h1></div><div className="flex shrink-0 items-center"><Bell /><Link href="/settings" aria-label={t("Settings")} transitionTypes={forward} className="grid size-11 place-items-center lg:hidden"><GearSix size={26} /></Link></div></header>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {figures.map(([label, value, href], i) => (
          <li key={label}><Link href={href} transitionTypes={forward} className={`flex h-full min-h-32 flex-col justify-between gap-3 rounded-2xl p-4 sm:p-5 ${i ? "border border-line bg-paper hover:shadow-[0_6px_18px_rgb(18_22_31/0.07)]" : "figure-lead text-white"}`}><span className="flex justify-between gap-2 font-medium">{t(label)}<ArrowUpRight size={18} weight="bold" className="shrink-0" aria-hidden="true" /></span><span className="type-data text-2xl leading-none font-semibold break-words sm:text-3xl">{value}</span></Link></li>
        ))}
      </ul>
      <section className="rounded-2xl border border-line bg-paper p-5">
        <h2 className="text-lg font-semibold">{t("Your tasks due")}</h2>
        {list.length ? <ul className="mt-2 divide-y divide-line">{list.map((d) => <li key={d.id}><Link href={`/tasks?t=${d.id}`} transitionTypes={forward} className="flex min-h-12 items-center justify-between gap-4 py-2 hover:underline"><span>{d.title}</span><span className={`type-data shrink-0 ${d.due_on < tasks.data!.today ? "font-semibold text-block" : "text-ink-soft"}`}>{dueDay(d.due_on)}</span></Link></li>)}</ul> : <p className="mt-2 text-ink-soft">{t("No task is due.")}</p>}
      </section>
    </div>
  );
}
