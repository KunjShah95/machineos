"use client";

import { useState } from "react";
import { api, useApi, useHas, when } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { autoKinds, langs, templates, type Kind, type Lang } from "@/lib/reminders";
import { Ready } from "../business/bits";
import { Dialog, Field, field, primary, Problem } from "./parts";
import { toast } from "./toast";

export type Automation = { kinds: Kind[]; lang: Lang; hour: number; gap_days: number; max_times: number; service_tasks: boolean; last_at: string | null; last_sent: number; last_failed: number; last_problem: string; by: string };

export function AutomationDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const now = useApi<Automation | null>("automation");
  return <Dialog title={t("Automatic sending")} onClose={onClose}><Ready from={now}>{(a) => <Form a={a} after={() => { toast(t("Saved")); onSaved(); onClose(); }} />}</Ready></Dialog>;
}

function Form({ a, after }: { a: Automation | null; after: () => void }) {
  const t = useT();
  const has = useHas();
  const mine = useLang();
  const [v, setV] = useState({ kinds: a?.kinds ?? [], lang: a?.lang ?? mine, hour: a?.hour ?? 10, gap_days: a?.gap_days ?? 3, max_times: a?.max_times ?? 3, service_tasks: a?.service_tasks ?? false });
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const save = async (e: React.FormEvent) => { e.preventDefault(); setState({ busy: true }); try { await api("automation", "PUT", v); after(); } catch (err) { setState({ error: (err as Error).message }); } };
  const row = "flex min-h-12 cursor-pointer items-center gap-3 font-medium";
  const pick = (key: "hour" | "gap_days" | "max_times", from: number, to: number, text: (n: number) => string) => <select value={v[key]} onChange={(e) => setV({ ...v, [key]: Number(e.target.value) })} className={field}>{Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => <option key={n} value={n}>{text(n)}</option>)}</select>;
  return (
    <form onSubmit={save} className="space-y-5">
      <p>{t("Once a day the app sends the reminders you tick, using the wording Meta approved. It stops for anyone who replied STOP. Untick everything to turn it off.")}</p>
      <fieldset><legend className="font-semibold">{t("Send automatically")}</legend><div className="mt-1 divide-y divide-line">{autoKinds.filter((k) => has("money") || k.startsWith("quote")).map((k) => <label key={k} className={row}><input type="checkbox" checked={v.kinds.includes(k)} onChange={(e) => setV({ ...v, kinds: e.target.checked ? [...v.kinds, k] : v.kinds.filter((x) => x !== k) })} className="size-5 accent-thread" /><span>{t(templates[k].label)}{templates[k].category === "MARKETING" && <span className="block text-sm font-normal text-ink-soft">{t("Only to people who have written to you")}</span>}</span></label>)}</div></fieldset>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Language")}><select value={v.lang} onChange={(e) => setV({ ...v, lang: e.target.value as Lang })} className={field}>{Object.entries(langs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t("Time")}>{pick("hour", 8, 18, (n) => `${n > 12 ? n - 12 : n} ${n < 12 ? "AM" : "PM"}`)}</Field>
        <Field label={t("Days between two messages")}>{pick("gap_days", 1, 30, String)}</Field>
        <Field label={t("Most messages for one bill or quotation")}>{pick("max_times", 1, 10, String)}</Field>
      </div>
      {has("service") && <label className={row}><input type="checkbox" checked={v.service_tasks} onChange={(e) => setV({ ...v, service_tasks: e.target.checked })} className="size-5 accent-thread" />{t("Make a task a week before a machine's service date")}</label>}
      {a?.last_at && <div className="rounded-label bg-cloth px-3 py-2"><p>{t("Last run")} {when(a.last_at)}: {t("{sent} sent, {failed} failed", { sent: a.last_sent, failed: a.last_failed })}</p>{a.last_problem && <p className="text-review">{t(a.last_problem)}</p>}</div>}
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={state.busy} className={`${primary} w-full`}>{t(state.busy ? "Saving" : "Save")}</button>
    </form>
  );
}
