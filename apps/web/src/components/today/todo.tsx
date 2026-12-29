"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { ArrowRight, CaretRight, Check, CheckCircle, Clock, CurrencyInr, Factory, FileText, Package, Tag, UserFocus, WarningCircle, Wrench, type Icon } from "@phosphor-icons/react";
import { api, dueDay, snippet, when, type Overview } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { noticeKinds, type Notice, type NoticeKind } from "@/lib/notices";
import { Avatar } from "../crm/parts";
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
type Item = { key: string; urgent: boolean; icon?: Icon; name?: string; title: string; detail?: ReactNode; note?: string; go: string; href: string; finish?: () => Promise<void> };
export const todoCount = (todo: Notice[], data: Overview) => new Set(todo.map((n) => n.kind)).size + data.waiting.length + data.failed.length + data.due.length;

/**
 * One thing at a time. The most urgent job is a card with one clear button; the rest wait in a short line beside it.
 * Several of the same kind are one line, so ten late payments don't hide a waiting customer.
 */
export function Todo({ data, todo, done, refresh, tasks = true }: { data: Overview; todo: Notice[]; done: number; refresh: () => void; tasks?: boolean }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const [later, setLater] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const finish = async (task: Overview["due"][number]) => {
    try {
      await api(`tasks/${task.id}`, "PATCH", { stage: "done" });
      toast(t("Moved to {stage}", { stage: t("Done") }), { label: t("Undo"), run: () => api(`tasks/${task.id}`, "PATCH", { stage: task.stage }).then(refresh, (e) => toast(t(e.message))) });
    } catch (e) { toast(t((e as Error).message)); }
    refresh();
  };
  const kinds: Item[] = [...Map.groupBy(todo, (n) => n.kind)].map(([kind, rows]) => {
    const look = looks[kind]!, one = rows.length === 1, sum = rows.reduce((n, r) => n + (r.amount ?? 0), 0);
    return {
      key: kind, urgent: !!look.urgent, icon: look.icon, title: one ? t(noticeKinds[kind].text, { who: rows[0].who }) : t(look.many, { n: rows.length >= 20 ? "20+" : rows.length }),
      detail: one ? [rows[0].about, rows[0].amount !== null && rupees(rows[0].amount)].filter(Boolean).join(", ") : [names(rows), sum > 0 && about(sum)].filter(Boolean).join(". "),
      go: t(one ? look.go : "See all"), href: one ? noticeKinds[kind].href(rows[0].id) : look.list,
    };
  });
  const found: Item[] = [
    ...data.failed.map((m) => ({ key: `f${m.id}`, urgent: true, icon: WarningCircle, title: t("Your message to {who} was not delivered", { who: m.name }), detail: t(snippet(m.kind, m.body)), go: t("Check"), href: `/inbox?c=${m.id}` })),
    ...kinds.filter((k) => k.urgent),
    ...data.waiting.map((w) => ({ key: w.id, urgent: false, name: w.name, title: t("{who} is waiting for a reply", { who: w.name }), detail: t(snippet(w.kind, w.body)), note: when(w.at), go: t("Reply"), href: `/inbox?c=${w.id}` })),
    ...(tasks ? data.due.map((d) => { const late = d.due_on < data.today; return { key: `t${d.id}`, urgent: late, icon: Check, title: d.title, detail: d.customer ?? undefined, note: late ? t("Late, {day}", { day: dueDay(d.due_on) }) : t("Today"), go: t("Open"), href: `/tasks?t=${d.id}`, finish: () => finish(d) }; }) : []),
    ...kinds.filter((k) => !k.urgent),
  ];
  const items = [...found.filter((x) => !later.includes(x.key)), ...later.flatMap((k) => found.find((x) => x.key === k) ?? [])];
  const [now, ...rest] = items, shown = all ? rest : rest.slice(0, 5);
  /** The card leaves the way it is going, then the next one comes up. No wait for people who prefer less motion. */
  const leave = async (then: () => void | Promise<void>, to: string) => {
    if (busy) return;
    setBusy(true);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) await card.current?.animate([{ transform: "none", opacity: 1 }, { transform: to, opacity: 0 }], { duration: 170, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" }).finished.catch(() => {});
    try { await then(); } finally { card.current?.getAnimations().forEach((a) => a.cancel()); setBusy(false); }
  };
  if (!now) return (
    <section aria-labelledby="todo" className="now-card flex flex-wrap items-center gap-6 rounded-3xl p-7 text-white sm:p-9">
      <CheckCircle size={64} weight="fill" className="shrink-0 text-[#8fd8b4]" aria-hidden="true" />
      <div><h2 id="todo" className="text-3xl font-semibold tracking-tight">{t("You're all caught up")}</h2><p className="mt-1 text-lg text-[#c3cdea]">{t("New messages, late orders and payments show up here.")}</p></div>
    </section>
  );
  const Mark = now.icon;
  return (
    <div className={`grid gap-5 ${rest.length ? "xl:grid-cols-[1.45fr_1fr]" : ""}`}>
      <section aria-labelledby="todo" className="relative min-w-0">
        {rest.length > 0 && <span aria-hidden="true" className="absolute inset-x-5 -bottom-2.5 h-12 rounded-3xl bg-[#c6cfe8]" />}
        <div ref={card} key={now.key} className="now-card swap relative flex h-full min-h-72 flex-col rounded-3xl p-6 text-white sm:p-8">
          <div className="flex items-center justify-between gap-4"><h2 id="todo" className="text-lg font-medium text-[#c3cdea]">{t("Do this now")}</h2>{done > 0 && <p className="type-data flex items-center gap-1.5 text-[#c3cdea]"><CheckCircle size={20} weight="fill" className="text-[#8fd8b4]" aria-hidden="true" />{t("{n} done today", { n: done })}</p>}</div>
          <div className="my-auto flex items-start gap-4 py-6 sm:gap-5">
            {Mark ? <span className="grid size-13 shrink-0 place-items-center rounded-2xl bg-white/12"><Mark size={28} aria-hidden="true" /></span> : <span className="mt-1 shrink-0"><Avatar name={now.name ?? ""} /></span>}
            <div className="min-w-0"><p className="type-now break-words">{now.title}</p>{(now.detail || now.note) && <p className="mt-2 line-clamp-2 text-lg text-[#d5dcf2]">{now.note && <span className={now.urgent ? "mr-2 rounded-full bg-[#ffd9d6] px-2.5 py-0.5 text-base font-semibold text-[#8a1a15]" : "mr-2 text-[#c3cdea]"}>{now.note}</span>}{now.detail}</p>}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {now.finish && <button type="button" disabled={busy} onClick={() => leave(now.finish!, "translateY(-14px) scale(0.98)")} className="press inline-flex min-h-13 items-center gap-2 rounded-xl bg-white px-6 text-lg font-semibold text-[#101a3d] hover:bg-[#e6ebfb] disabled:opacity-70"><Check size={20} weight="bold" aria-hidden="true" />{t("Mark as done")}</button>}
            <Link href={now.href} transitionTypes={forward} className={`press inline-flex min-h-13 items-center gap-2 rounded-xl px-6 text-lg font-semibold ${now.finish ? "hover:bg-white/10" : "bg-white text-[#101a3d] hover:bg-[#e6ebfb]"}`}>{now.go}<ArrowRight size={19} weight="bold" aria-hidden="true" /></Link>
            {rest.length > 0 && <button type="button" disabled={busy} onClick={() => leave(() => setLater([...later.filter((k) => k !== now.key), now.key]), "translateX(-22px)")} className="press min-h-13 rounded-xl px-5 text-lg font-medium text-[#d5dcf2] hover:bg-white/10 hover:text-white sm:ml-auto">{t("Not now")}</button>}
          </div>
        </div>
      </section>
      {rest.length > 0 && <section aria-labelledby="after" className="flex min-w-0 flex-col rounded-3xl bg-paper px-3 pt-5 pb-3 shadow-[0_0_0_1px_var(--color-line)] max-xl:mt-3">
        <h2 id="after" className="type-ask flex items-baseline gap-2.5 px-3">{t("After that")}<span className="type-data text-base font-medium text-ink-soft">{rest.length}</span></h2>
        <ul className="mt-2">{shown.map((x) => { const I = x.icon; return (
          <li key={x.key}><Link href={x.href} transitionTypes={forward} className="group flex min-h-16 items-center gap-3.5 rounded-2xl px-3 py-2 transition-colors hover:bg-cloth">
            {I ? <span className={`grid size-10 shrink-0 place-items-center rounded-full ${x.urgent ? "bg-block-tint text-block" : "bg-cloth text-ink-soft group-hover:bg-paper"}`}><I size={21} aria-hidden="true" /></span> : <Avatar name={x.name ?? ""} />}
            <span className="min-w-0 flex-1"><strong className="line-clamp-2 leading-snug font-semibold">{x.title}</strong>{(x.note || x.detail) && <span className={`block truncate ${x.urgent && x.note ? "font-medium text-block" : "text-ink-soft"}`}>{x.note || x.detail}</span>}</span>
            <CaretRight size={18} className="shrink-0 text-ink-soft" aria-hidden="true" />
          </Link></li>); })}</ul>
        {rest.length > shown.length && <button type="button" onClick={() => setAll(true)} className="mt-1 min-h-12 w-full rounded-2xl font-semibold text-thread hover:bg-cloth">{t("Show {n} more", { n: rest.length - shown.length })}</button>}
      </section>}
    </div>
  );
}
