"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Camera, CheckCircle } from "@phosphor-icons/react";
import { dueDay, fullDay, isLate } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { fit } from "@/lib/photo";
import { card } from "../business/bits";
import { LanguagePicker } from "../crm/language";
import { Field, field, Loading, primary, Problem, quiet } from "../crm/parts";
import { publicApi, usePublic } from "./use-public";

type Seen = { company: string; serial: string; model: string; installed_on: string | null; warranty_until: string | null; next_service_on: string | null; serviced: string[] };

export function MachinePage() {
  const t = useT();
  const token = useSearchParams().get("t") ?? "";
  const { data: m, error } = usePublic<Seen>(`machine?t=${encodeURIComponent(token)}`);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string; sent?: boolean }>({});
  if (error) return <Problem>{t(error)}</Problem>;
  if (!m) return <Loading />;
  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = JSON.stringify({ ...Object.fromEntries(new FormData(e.currentTarget)), t: token });
    setState({ busy: true });
    const form = new FormData();
    try { if (file) { form.set("data", data); form.set("file", await fit(file)); } await publicApi("machine", { method: "POST", body: file ? form : data, headers: file ? undefined : { "Content-Type": "application/json" } }); setState({ sent: true }); }
    catch (err) { setState({ error: (err as Error).message }); }
  };
  const facts: [string, string][] = [["Serial number", m.serial]];
  if (m.installed_on) facts.push(["Installed", fullDay(m.installed_on)]);
  if (m.warranty_until) facts.push([isLate(m.warranty_until) ? "Warranty ended" : "In warranty until", fullDay(m.warranty_until)]);
  if (m.next_service_on) facts.push(["Next service", dueDay(m.next_service_on)]);
  if (m.serviced.length) facts.push(["Serviced on", m.serviced.map(fullDay).join(", ")]);
  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-4"><div><p className="text-ink-soft">{m.company}</p><h1 className="text-2xl font-semibold tracking-tight">{m.model}</h1></div><div className="w-32 shrink-0"><LanguagePicker /></div></header>
      <dl className={`${card} divide-y divide-line px-5`}>{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-3"><dt className="text-ink-soft">{t(k)}</dt><dd className="type-data text-right font-medium">{v}</dd></div>)}</dl>
      {state.sent ? <div role="status" className={`${card} p-6 text-center`}><CheckCircle size={44} weight="fill" aria-hidden="true" className="mx-auto text-ok" /><h2 className="mt-3 text-xl font-semibold">{t("We got your request")}</h2><p className="mt-1 text-ink-soft">{t("The service team will call you.")}</p></div> : (
        <form onSubmit={send} className={`${card} space-y-4 p-5`}>
          <h2 className="text-xl font-semibold">{t("Ask for service")}</h2>
          <Field label={t("What is wrong?")}><textarea name="problem" required minLength={3} maxLength={2000} rows={4} className={field} /></Field>
          <Field label={t("Your name")}><input name="name" required maxLength={120} autoComplete="name" className={field} /></Field>
          <Field label={t("Phone number")}><input name="phone" type="tel" required minLength={8} maxLength={20} autoComplete="tel" className={field} /></Field>
          <div aria-hidden="true" className="hidden"><input name="website" tabIndex={-1} autoComplete="off" /></div>
          <label className={`${quiet} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-thread`}><Camera size={20} aria-hidden="true" /><span className="max-w-60 truncate">{file ? file.name : t("Add a photo")}</span><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <Problem>{state.error && t(state.error)}</Problem>
          <button disabled={state.busy} className={`${primary} w-full`}>{t(state.busy ? "Sending" : "Send request")}</button>
        </form>)}
    </div>
  );
}
