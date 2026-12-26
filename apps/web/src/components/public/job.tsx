"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { dueDay } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import type { Step } from "@/lib/jobs";
import { useStored } from "@/lib/stored";
import { card } from "../business/bits";
import { Steps } from "../business/steps";
import { LanguagePicker } from "../crm/language";
import { Field, field, Loading, primary, Problem, quiet } from "../crm/parts";
import { publicApi, usePublic } from "./use-public";

type Job = { company: string; number: string; name: string; about: string; qty: number; unit: string; serial: string; due_on: string | null; problem: string; done: boolean; steps: Step[] };

/** What a worker sees after scanning a card. The PIN is kept on the phone, so the next card needs only a tap. */
export function JobPage() {
  const t = useT();
  const token = useSearchParams().get("t") ?? "";
  const path = `job?t=${encodeURIComponent(token)}`;
  const { data: j, error } = usePublic<Job>(path);
  const { mutate } = useSWRConfig();
  const [pin, setPin] = useStored("job-pin", "");
  const [who, setWho] = useStored("job-name", "");
  const [state, setState] = useState<{ busy?: boolean; error?: string; said?: string }>({});
  const [telling, setTelling] = useState(false);
  if (error) return <Problem>{t(error)}</Problem>;
  if (!j) return <Loading />;
  const send = async (body: object, said: string, use = pin) => {
    setState({ busy: true });
    try {
      const r = await publicApi<{ worker: string; job: Job }>("job", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t: token, pin: use, ...body }) });
      mutate(`public/${path}`, r.job, { revalidate: false }); setWho(r.worker); setTelling(false); setState({ said });
    } catch (e) {
      const error = (e as Error).message;
      if (/PIN/.test(error)) setPin("");
      setState({ error });
    }
  };
  const ready = /^\d{4}$/.test(pin);
  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-4"><div><p className="text-ink-soft">{j.company}, {j.number}</p><h1 className="text-2xl font-semibold tracking-tight">{j.name}</h1></div><div className="w-32 shrink-0"><LanguagePicker /></div></header>
      <dl className="grid grid-cols-2 gap-3">{([["Quantity", `${j.qty} ${j.unit}`], ["Serial number", j.serial], ["Finish by", j.due_on && dueDay(j.due_on)]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className={`${card} px-4 py-3`}><dt className="text-ink-soft">{t(k)}</dt><dd className="type-data text-lg font-semibold">{v}</dd></div>)}</dl>
      {j.about && <p className="whitespace-pre-line text-ink-soft">{j.about}</p>}
      {j.problem && <p className="flex gap-2 rounded-2xl bg-block-tint p-4 font-medium text-block"><WarningCircle size={24} className="shrink-0" aria-hidden="true" />{t("Problem")}: {j.problem}</p>}
      {j.done ? <div role="status" className={`${card} p-6 text-center`}><CheckCircle size={48} weight="fill" aria-hidden="true" className="mx-auto text-ok" /><h2 className="mt-3 text-xl font-semibold">{t("All steps are finished")}</h2><p className="mt-1 text-ink-soft">{t("Thank you. This can go to loading.")}</p></div>
        : !ready ? <form className={`${card} space-y-4 p-5`} onSubmit={(e) => { e.preventDefault(); setState({}); setPin(String(new FormData(e.currentTarget).get("pin"))); }}>
          <Field label={t("Enter your PIN to start")}><input name="pin" required autoFocus inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" className={`${field} type-data py-4 text-center text-3xl tracking-[0.5em]`} /></Field>
          <p className="text-ink-soft">{t("The office gives you this number. This phone remembers it.")}</p>
          <Problem>{state.error && t(state.error)}</Problem>
          <button className={`${primary} min-h-14 w-full text-lg`}>{t("Continue")}</button>
        </form> : <>
          <Steps steps={j.steps} qty={j.qty} unit={j.unit} busy={state.busy} onDo={({ action, ...d }) => send({ action, ...d }, action === "start" ? "Started" : "Finished")} />
          <Problem>{state.error && t(state.error)}</Problem>
          {state.said && <p role="status" className="font-medium text-ok">{t(state.said)}</p>}
          {telling ? <form className={`${card} space-y-3 p-4`} onSubmit={(e) => { e.preventDefault(); send({ action: "problem", note: String(new FormData(e.currentTarget).get("note")) }, "The office can see it now"); }}>
            <Field label={t("What is wrong?")}><textarea name="note" required autoFocus minLength={3} maxLength={300} rows={3} className={field} /></Field>
            <div className="flex gap-2"><button disabled={state.busy} className={`${primary} flex-1`}>{t("Tell the office")}</button><button type="button" className={quiet} onClick={() => setTelling(false)}>{t("Cancel")}</button></div>
          </form> : <button type="button" className={`${quiet} w-full`} onClick={() => setTelling(true)}><WarningCircle size={20} aria-hidden="true" />{t("Report a problem")}</button>}
          <p className="text-center text-ink-soft">{who && `${who}. `}<button type="button" className="min-h-11 font-medium text-thread underline" onClick={() => { setPin(""); setWho(""); setState({}); }}>{t("Not you? Change PIN")}</button></p>
        </>}
    </div>
  );
}
