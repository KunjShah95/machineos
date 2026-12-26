"use client";

import Link from "next/link";
import { ChatCircleText, Check, MapPin, Phone, Play, Wrench } from "@phosphor-icons/react";
import { api, dueDay, taskStages, useHas, useView, type Job, type Overview } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { primary, quiet } from "../crm/parts";
import { toast } from "../crm/toast";

/** The service day: open jobs, soonest first, each with the customer one tap away. The first one is the one to start. */
export function Jobs({ data, refresh }: { data: Overview; refresh: () => void }) {
  const t = useT();
  const { canSwitch } = useView();
  const has = useHas();
  const set = async (job: Job, stage: string) => {
    try {
      await api(`tasks/${job.id}`, "PATCH", { stage });
      toast(t("Moved to {stage}", { stage: t(taskStages[stage]) }), { label: t("Undo"), run: () => api(`tasks/${job.id}`, "PATCH", { stage: job.stage }).then(refresh, (e) => toast(t(e.message))) });
    } catch (e) { toast(t((e as Error).message)); }
    refresh();
  };
  return (
    <section aria-labelledby="jobs"><h2 id="jobs" className="mb-3 px-1 text-xl font-semibold">{t(canSwitch ? "Service jobs" : "Your jobs")}</h2>
      <ul className="space-y-3">{data.jobs.map((j, i) => (
        <li key={j.id} className={`rounded-3xl border bg-paper p-4 sm:p-5 ${j.stage === "doing" ? "border-thread" : "border-line"}`}>
          <div className="flex flex-wrap items-center gap-2">
            {j.due_on && <span className={`rounded-full px-2.5 py-0.5 font-medium ${j.due_on < data.today ? "bg-block-tint text-block" : j.due_on === data.today ? "bg-review-tint text-review" : "bg-cloth text-ink-soft"}`}>{j.due_on === data.today ? t("Today") : t(j.due_on < data.today ? "Late, {day}" : "Due {day}", { day: dueDay(j.due_on) })}</span>}
            {j.priority === "high" && <span className="rounded-full bg-review-tint px-2.5 py-0.5 font-medium text-review">{t("High priority")}</span>}
            <span className="ml-auto text-ink-soft">{canSwitch && `${j.assignee}, `}{t(taskStages[j.stage])}</span>
          </div>
          <Link href={`/tasks?t=${j.id}`} transitionTypes={["nav-forward"]} className="mt-2 block hover:underline"><h3 className="text-xl leading-snug font-semibold">{j.title}</h3></Link>
          {j.body && <p className="mt-1 line-clamp-3 whitespace-pre-wrap">{j.body}</p>}
          {j.customer && <p className="mt-2 flex flex-wrap gap-x-3 text-ink-soft"><span>{[j.customer, j.company].filter(Boolean).join(", ")}</span>{j.city && <span className="flex items-center gap-1"><MapPin size={18} aria-hidden="true" />{j.city}</span>}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {j.stage === "doing" ? <button type="button" onClick={() => set(j, "done")} className={primary}><Check size={18} weight="bold" aria-hidden="true" />{t("Mark done")}</button>
              : <button type="button" onClick={() => set(j, "doing")} className={i ? quiet : primary}><Play size={18} weight="fill" aria-hidden="true" />{t("Start task")}</button>}
            {j.phone && <a href={`tel:+${j.phone}`} className={quiet}><Phone size={20} aria-hidden="true" />{t("Call")}</a>}
            {j.customer_id && <Link href={`/inbox?c=${j.customer_id}`} transitionTypes={["nav-forward"]} className={quiet}><ChatCircleText size={20} aria-hidden="true" />{t("Chat")}</Link>}
            {j.machine_id && has("service") && <Link href={`/machines?m=${j.machine_id}`} transitionTypes={["nav-forward"]} className={quiet}><Wrench size={20} aria-hidden="true" />{t("Machine")}</Link>}
          </div>
        </li>))}
        {!data.jobs.length && <li className="rounded-3xl border border-line bg-paper px-5 py-10 text-center text-lg text-ink-soft">{t(canSwitch ? "Jobs assigned to the service team will appear here." : "Jobs assigned to you will appear here.")}</li>}
      </ul>
    </section>
  );
}
