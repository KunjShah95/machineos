"use client";

import Link from "next/link";
import { ChatCircleText, Check, GearSix, MapPin, Phone, Play, Wrench } from "@phosphor-icons/react";
import { api, dueDay, longDay, snippet, taskStages, useHas, useOverview, useView, when, type Job } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Bell } from "./notices";
import { Avatar, Loading, primary, Problem, quiet, soft } from "./parts";
import { toast } from "./toast";

const card = "rounded-2xl border border-line bg-paper";
const forward = ["nav-forward"];

/** The service day: open jobs, soonest first, each with the customer one tap away. */
export function ServiceToday() {
  const t = useT();
  const { canSwitch } = useView();
  const has = useHas();
  const { data, error, mutate } = useOverview();
  if (!data) return error ? <div className="p-8"><Problem>{t(error.message)}</Problem></div> : <Loading />;
  const chats = [...data.failed.map((m) => ({ ...m, failed: true })), ...data.waiting.map((m) => ({ ...m, failed: false }))];
  const set = async (job: Job, stage: string) => {
    try {
      await api(`tasks/${job.id}`, "PATCH", { stage });
      toast(t("Moved to {stage}", { stage: t(taskStages[stage]) }), { label: t("Undo"), run: () => api(`tasks/${job.id}`, "PATCH", { stage: job.stage }).then(() => mutate(), (e) => toast(t(e.message))) });
    } catch (e) { toast(t((e as Error).message)); }
    mutate();
  };
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 pt-6 pb-10 sm:px-6 lg:pt-8">
      <header className="flex items-start justify-between gap-4">
        <div><p className="text-ink-soft">{longDay()}</p><h1 className="text-[2rem] leading-tight font-semibold tracking-tight">{data.jobs.length ? t(data.jobs.length === 1 ? "1 open job" : "{n} open jobs", { n: data.jobs.length }) : t("No open jobs")}</h1></div>
        <div className="flex shrink-0 items-center"><Bell /><Link href="/settings" aria-label={t("Settings")} transitionTypes={forward} className="grid size-11 shrink-0 place-items-center lg:hidden"><GearSix size={26} /></Link></div>
      </header>
      {chats.length > 0 && (
        <section className={card}>
          <h2 className="border-b border-line px-5 py-3 text-lg font-semibold">{t("Waiting for reply")}</h2>
          <ul className="divide-y divide-line">
            {chats.map((c) => (
              <li key={`${c.id}${c.failed}`} className="flex items-center gap-3.5 px-4 py-3 sm:px-5">
                <Avatar name={c.name} />
                <p className="min-w-0 flex-1"><strong className="text-lg font-semibold">{c.name}</strong><span className={`block truncate ${c.failed ? "text-block" : "text-ink-soft"}`}>{c.failed ? t("Not delivered: {text}", { text: t(snippet(c.kind, c.body)) }) : t(snippet(c.kind, c.body))}</span></p>
                <span className="type-data hidden shrink-0 text-ink-soft sm:block">{when(c.at)}</span>
                <Link href={`/inbox?c=${c.id}`} transitionTypes={forward} className={soft}>{t(c.failed ? "Check" : "Reply")}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul className="space-y-3">
        {data.jobs.map((j) => (
          <li key={j.id} className={`${card} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-center gap-2">
              {j.due_on && <span className={`type-data rounded-full px-2.5 py-0.5 font-medium ${j.due_on < data.today ? "bg-block-tint text-block" : j.due_on === data.today ? "bg-review-tint text-review" : "bg-cloth text-ink-soft"}`}>{j.due_on === data.today ? t("Today") : t(j.due_on < data.today ? "Late, {day}" : "Due {day}", { day: dueDay(j.due_on) })}</span>}
              {j.priority === "high" && <span className="rounded-full bg-review-tint px-2.5 py-0.5 font-medium text-review">{t("High priority")}</span>}
              <span className="ml-auto text-ink-soft">{canSwitch && `${j.assignee}, `}{t(taskStages[j.stage])}</span>
            </div>
            <Link href={`/tasks?t=${j.id}`} transitionTypes={forward} className="mt-2 block hover:underline"><h2 className="text-xl leading-snug font-semibold">{j.title}</h2></Link>
            {j.body && <p className="mt-1 line-clamp-3 whitespace-pre-wrap">{j.body}</p>}
            {j.customer && <p className="mt-2 flex flex-wrap gap-x-3 text-ink-soft"><span>{[j.customer, j.company].filter(Boolean).join(", ")}</span>{j.city && <span className="flex items-center gap-1"><MapPin size={18} aria-hidden="true" />{j.city}</span>}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {j.stage === "doing" ? <button type="button" onClick={() => set(j, "done")} className={primary}><Check size={18} weight="bold" aria-hidden="true" />{t("Mark done")}</button>
                : <button type="button" onClick={() => set(j, "doing")} className={primary}><Play size={18} weight="fill" aria-hidden="true" />{t("Start task")}</button>}
              {j.customer_id && <Link href={`/inbox?c=${j.customer_id}`} transitionTypes={forward} className={quiet}><ChatCircleText size={20} aria-hidden="true" />{t("Chat")}</Link>}
              {j.machine_id && has("service") && <Link href={`/machines?m=${j.machine_id}`} transitionTypes={forward} className={quiet}><Wrench size={20} aria-hidden="true" />{t("Machine")}</Link>}
              {j.phone && <a href={`tel:+${j.phone}`} className={quiet}><Phone size={20} aria-hidden="true" />{t("Call")}</a>}
            </div>
          </li>
        ))}
        {!data.jobs.length && <li className={`${card} px-5 py-10 text-center text-lg text-ink-soft`}>{t(canSwitch ? "Jobs assigned to the service team will appear here." : "Jobs assigned to you will appear here.")}</li>}
      </ul>
    </div>
  );
}
