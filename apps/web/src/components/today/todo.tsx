"use client";

import Link from "next/link";
import { useState } from "react";
import { CaretRight, Check, CheckCircle, Clock, CurrencyInr, Factory, FileText, Package, Tag, UserFocus, WarningCircle, Wrench, type Icon } from "@phosphor-icons/react";
import { api, dueDay, snippet, when, type Overview } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { noticeKinds, type Notice, type NoticeKind } from "@/lib/notices";
import { Avatar, soft } from "../crm/parts";
import { toast } from "../crm/toast";
import { about } from "./data";

/** How a kind reads when there are several, the button on it, and where the whole list is. */
const looks: Partial<Record<NoticeKind, { icon: Icon; many: string; go: string; list: string; urgent?: boolean }>> = {
  job_problem: { icon: Factory, many: "{n} jobs are stopped in the factory", go: "Open", list: "/factory", urgent: true },
  order_late: { icon: Clock, many: "{n} orders are past their date", go: "Open", list: "/orders", urgent: true },
  request: { icon: Wrench, many: "{n} new service requests", go: "Give to someone", list: "/tasks", urgent: true },
  approval: { icon: Tag, many: "{n} prices need your approval", go: "Check price", list: "/quotes" },
  po: { icon: FileText, many: "{n} purchase orders changed something", go: "Compare", list: "/quotes" },
  invoice_late: { icon: CurrencyInr, many: "{n} payments are late", go: "Collect", list: "/money", urgent: true },
  order: { icon: FileText, many: "{n} orders need an invoice", go: "Make invoice", list: "/quotes" },
  bill_due: { icon: CurrencyInr, many: "{n} bills to pay soon", go: "Pay", list: "/money" },
  stock: { icon: Package, many: "{n} materials are running low", go: "Order", list: "/stock" },
  lead: { icon: UserFocus, many: "{n} new customers without a source", go: "Fill in", list: "/marketing" },
};
const names = (rows: Notice[]) => { const all = [...new Set(rows.map((r) => r.who))]; return all.slice(0, 3).join(", ") + (all.length > 3 ? ` +${all.length - 3}` : ""); };
const forward = ["nav-forward"];
const row = "flex min-h-18 items-center gap-3.5 px-4 py-3 transition-colors hover:bg-cloth/60 sm:px-5";
const badge = "grid size-11 shrink-0 place-items-center rounded-label";
export const todoCount = (todo: Notice[], data: Overview) => new Set(todo.map((n) => n.kind)).size + data.waiting.length + data.failed.length + data.due.length;

/** One list, most urgent first. Several of the same kind are one line, so ten late payments don't hide a waiting customer. */
export function Todo({ data, todo, refresh, tasks = true }: { data: Overview; todo: Notice[]; refresh: () => void; tasks?: boolean }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const finish = async (task: Overview["due"][number]) => {
    try {
      await api(`tasks/${task.id}`, "PATCH", { stage: "done" });
      toast(t("Moved to {stage}", { stage: t("Done") }), { label: t("Undo"), run: () => api(`tasks/${task.id}`, "PATCH", { stage: task.stage }).then(refresh, (e) => toast(t(e.message))) });
    } catch (e) { toast(t((e as Error).message)); }
    refresh();
  };
  const kinds = [...Map.groupBy(todo, (n) => n.kind)].map(([kind, rows]) => {
    const look = looks[kind]!, one = rows.length === 1, Icon = look.icon, sum = rows.reduce((n, r) => n + (r.amount ?? 0), 0);
    const detail = one ? [rows[0].about, rows[0].amount !== null && rupees(rows[0].amount)].filter(Boolean).join(", ") : [names(rows), sum > 0 && about(sum)].filter(Boolean).join(". ");
    return { urgent: !!look.urgent, item: (
      <li key={kind} className={row}>
        <span className={`${badge} ${look.urgent ? "bg-block-tint text-block" : "bg-review-tint text-review"}`}><Icon size={24} aria-hidden="true" /></span>
        <p className="min-w-0 flex-1"><strong className="block font-semibold">{one ? t(noticeKinds[kind].text, { who: rows[0].who }) : t(look.many, { n: rows.length >= 20 ? "20+" : rows.length })}</strong>{detail && <span className="block truncate text-ink-soft">{detail}</span>}</p>
        <Link href={one ? noticeKinds[kind].href(rows[0].id) : look.list} transitionTypes={forward} className={`${soft} max-sm:px-3`}>{t(one ? look.go : "See all")}</Link>
      </li>) };
  });
  const items = [
    ...data.failed.map((m) => <li key={`f${m.id}`} className={row}><span className={`${badge} bg-block-tint text-block`}><WarningCircle size={24} aria-hidden="true" /></span><p className="min-w-0 flex-1"><strong className="block font-semibold">{t("Your message to {who} was not delivered", { who: m.name })}</strong><span className="block truncate text-ink-soft">{t(snippet(m.kind, m.body))}</span></p><Link href={`/inbox?c=${m.id}`} transitionTypes={forward} className={soft}>{t("Check")}</Link></li>),
    ...kinds.filter((k) => k.urgent).map((k) => k.item),
    ...data.waiting.map((w) => <li key={w.id} className={row}><span className="grid size-11 shrink-0 place-items-center"><Avatar name={w.name} /></span><p className="min-w-0 flex-1"><strong className="font-semibold">{w.name}</strong> <span className="type-data text-ink-soft">{when(w.at)}</span><span className="block truncate text-ink-soft">{t(snippet(w.kind, w.body))}</span></p><Link href={`/inbox?c=${w.id}`} transitionTypes={forward} className={soft}>{t("Reply")}</Link></li>),
    ...(tasks ? data.due.map((d) => <li key={`t${d.id}`} className={row}><button type="button" onClick={() => finish(d)} aria-label={`${t("Done")}: ${d.title}`} title={t("Done")} className="group grid size-11 shrink-0 place-items-center rounded-2xl"><span className="grid size-8 place-items-center rounded-full border-2 border-[#8b94a3] text-transparent transition-colors group-hover:border-ok group-hover:bg-ok group-hover:text-white group-focus-visible:border-ok group-focus-visible:text-ok"><Check size={18} weight="bold" aria-hidden="true" /></span></button><Link href={`/tasks?t=${d.id}`} transitionTypes={forward} className="min-w-0 flex-1"><strong className="block font-semibold">{d.title}</strong>{d.customer && <span className="block truncate text-ink-soft">{d.customer}</span>}</Link><span className={`shrink-0 rounded-full px-2.5 py-0.5 font-medium ${d.due_on < data.today ? "bg-block-tint text-block" : "bg-review-tint text-review"}`}>{d.due_on < data.today ? t("Late, {day}", { day: dueDay(d.due_on) }) : t("Today")}</span></li>) : []),
    ...kinds.filter((k) => !k.urgent).map((k) => k.item),
  ];
  const shown = all ? items : items.slice(0, 7);
  return (
    <section aria-labelledby="todo" className="overflow-hidden rounded-2xl border border-line bg-paper shadow-[0_1px_2px_rgb(18_22_31/0.04)]">
      <h2 id="todo" className="flex items-baseline gap-2.5 px-4 pt-5 pb-2 text-xl font-semibold tracking-tight sm:px-5">{t("Do this next")}{items.length > 0 && <span className="type-data text-base font-medium text-ink-soft">{items.length}</span>}</h2>
      {items.length ? <ul className="divide-y divide-line">{shown}</ul> : <div className="px-5 pt-4 pb-10 text-center"><CheckCircle size={52} weight="fill" className="mx-auto text-ok" aria-hidden="true" /><p className="mt-3 text-lg font-semibold">{t("You're all caught up")}</p><p className="text-ink-soft">{t("New messages, late orders and payments show up here.")}</p></div>}
      {items.length > shown.length && <button type="button" onClick={() => setAll(true)} className="flex min-h-13 w-full items-center justify-center gap-1 border-t border-line font-semibold text-thread hover:bg-cloth">{t("Show {n} more", { n: items.length - shown.length })}<CaretRight size={16} weight="bold" aria-hidden="true" /></button>}
    </section>
  );
}
