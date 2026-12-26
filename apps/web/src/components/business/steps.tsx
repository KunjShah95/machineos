"use client";

import { useState } from "react";
import { Check, Play } from "@phosphor-icons/react";
import { useT } from "@/lib/i18n";
import { mayFinish, mayStart, type Step } from "@/lib/jobs";
import { Field, field, primary, quiet } from "../crm/parts";

export type Doing = { action: "start" | "finish" | "undo"; step: number; bad: number; note: string };
const count = (v: string) => Math.max(0, Number(v.replaceAll(",", "")) || 0);

/** The steps of one card, with large buttons on the ones that can be done now. Used by workers and by the office. */
export function Steps({ steps, qty, unit, busy, onDo, undo }: { steps: Step[]; qty: number; unit: string; busy?: boolean; onDo: (d: Doing) => void; undo?: boolean }) {
  const t = useT();
  const [closing, setClosing] = useState<number>();
  return (
    <ol className="space-y-2">{steps.map((s, i) => {
      const start = mayStart(steps, i), finish = mayFinish(steps, i), latest = s.started && (s.finished ? !steps[i + 1]?.finished : !steps[i + 1]?.started);
      return (
        <li key={s.position} aria-current={s.started && !s.finished ? "step" : undefined} className={`rounded-2xl border p-3.5 ${s.finished ? "border-transparent bg-ok-tint" : s.started ? "border-thread bg-thread-tint" : "border-line bg-paper"}`}>
          <div className="flex min-h-11 flex-wrap items-center gap-3">
            <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold ${s.finished ? "bg-ok text-white" : s.started ? "bg-thread text-white" : "bg-cloth-deep text-ink-soft"}`}>{s.finished ? <Check size={18} weight="bold" /> : i + 1}</span>
            <span className="min-w-36 flex-1"><strong className="block text-lg font-semibold">{t(s.name)}</strong><span className="text-ink-soft">{t(s.finished ? "Finished" : s.started ? "Working on it" : "Not started")}{s.bad > 0 && `, ${t("{n} with a fault", { n: s.bad })}`}</span></span>
            {start && <button type="button" disabled={busy} className={primary} onClick={() => onDo({ action: "start", step: i, bad: 0, note: "" })}><Play size={18} weight="fill" aria-hidden="true" />{t("Start")}</button>}
            {finish && closing !== i && <button type="button" disabled={busy} className={`${primary} bg-ok! hover:brightness-90`} onClick={() => qty > 1 ? setClosing(i) : onDo({ action: "finish", step: i, bad: 0, note: "" })}><Check size={18} weight="bold" aria-hidden="true" />{t("Finish")}</button>}
            {undo && latest && <button type="button" disabled={busy} className={quiet} onClick={() => onDo({ action: "undo", step: i, bad: 0, note: "" })}>{t("Undo")}</button>}
          </div>
          {finish && closing === i && <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setClosing(undefined); onDo({ action: "finish", step: i, bad: count(String(f.get("bad"))), note: String(f.get("note")) }); }}>
            <Field label={`${t("How many have a fault?")} (${unit})`}><input name="bad" autoFocus inputMode="decimal" pattern="[0-9,]*(\.[0-9]{1,3})?" defaultValue="0" className={field} /></Field>
            <Field label={t("Note")}><input name="note" maxLength={300} className={field} /></Field>
            <div className="flex gap-2"><button disabled={busy} className={`${primary} flex-1`}>{t("Finish this step")}</button><button type="button" className={quiet} onClick={() => setClosing(undefined)}>{t("Cancel")}</button></div>
          </form>}
        </li>);
    })}</ol>
  );
}
