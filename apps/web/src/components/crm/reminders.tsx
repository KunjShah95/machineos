"use client";

import Link from "next/link";
import { useState } from "react";
import { useHas, api, useApi, useMe, when } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { fill, langs, templates, type Facts, type Kind, type Lang } from "@/lib/reminders";
import { AutomationDialog, type Automation } from "./automation";
import { stageNames } from "@/lib/orders";
import { OwnTemplates } from "./new-template";
import { Avatar, Dialog, Field, field, Loading, PageHead, primary, Problem, quiet, soft } from "./parts";
import { toast } from "./toast";

type Due = Facts & { id: string; kind: Kind; customer_id: string; company: string; phone: boolean; stopped: boolean; auto_off: boolean; last_at: string | null; today: boolean };
type State = { kind: Kind; lang: Lang; status: string; category: string | null; reason: string | null };
const status: Record<string, string> = { APPROVED: "Approved", PENDING: "Waiting for Meta", REJECTED: "Rejected", MISSING: "Not sent to Meta", PAUSED: "Paused by Meta", DISABLED: "Stopped by Meta" };

export function Reminders() {
  const t = useT();
  const me = useMe();
  const list = useApi<Due[]>("reminders", 30000);
  const states = useApi<State[]>("reminders/templates");
  const [open, setOpen] = useState<Due | null>(null);
  const [wording, setWording] = useState(false);
  const [auto, setAuto] = useState(false);
  const admin = me?.role === "admin";
  const automation = useApi<Automation | null>(admin ? "automation" : null);
  const on = !!automation.data?.kinds.length;
  return (
    <>
      <PageHead title={t("Reminders")}><div className="flex gap-2"><button type="button" className={quiet} onClick={() => setWording(true)}>{t("Message templates")}</button>{admin && <button type="button" className={soft} onClick={() => setAuto(true)}>{t(on ? "Automatic: on" : "Automatic: off")}</button>}</div></PageHead>
      <div className="mx-auto max-w-4xl space-y-4 p-4 lg:p-6">
        <p className="text-ink-soft">{t(on ? "The app sends the reminders you chose once a day. You can still send any of them now." : "Read each message, then send it. An admin can also let the app send them once a day.")}</p>
        {states.error && <p className="rounded-2xl bg-review-tint p-4 text-review">{t(states.error.message)}</p>}
        {list.error && <Problem>{t(list.error.message)}</Problem>}
        {!list.data ? !list.error && <Loading /> : !list.data.length ? <p className="rounded-2xl border border-line bg-paper p-8 text-center text-ink-soft">{t("No reminders are due.")}</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-paper">{list.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:px-5">
              <Avatar name={r.name} />
              <span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{r.name}</strong><span className="block text-ink-soft">{t(templates[r.kind].label)}, {r.number}</span>{r.last_at && <span className="block text-sm text-ink-soft">{t("Last sent")} {when(r.last_at)}</span>}{r.auto_off && <span className="block text-sm text-review">{t("Never sent automatically")}</span>}</span>
              <span className="type-data font-semibold">{rupees(r.amount)}</span>
              {r.stopped ? <span className="text-ink-soft">{t("Asked to stop")}</span> : r.today ? <span className="font-medium text-ok">{t("Sent")}</span> : !r.phone ? me?.role === "accounts" ? <span className="text-ink-soft">{t("No WhatsApp number")}</span> : <Link href="/customers" className={quiet}>{t("Add number")}</Link> : <button type="button" className={soft} onClick={() => setOpen(r)}>{t("Read and send")}</button>}
            </li>))}</ul>
        )}
      </div>
      {open && <Send r={open} states={states.data} onClose={() => { setOpen(null); list.mutate(); }} />}
      {auto && <AutomationDialog onClose={() => setAuto(false)} onSaved={() => automation.mutate()} />}
      {wording && <Dialog title={t("Message templates")} onClose={() => setWording(false)}><Wording states={states.data} admin={me?.role === "admin"} refresh={() => states.mutate()} /></Dialog>}
    </>
  );
}

function Send({ r, states, onClose }: { r: Due; states?: State[]; onClose: () => void }) {
  const t = useT();
  const mine = useLang() as Lang;
  const ready = (l: Lang) => states?.find((s) => s.kind === r.kind && s.lang === l)?.status === "APPROVED";
  const [lang, setLang] = useState<Lang>(ready(mine) ? mine : (Object.keys(langs) as Lang[]).find(ready) ?? mine);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const [off, setOff] = useState(r.auto_off);
  const send = async () => {
    setState({ busy: true });
    try { await api(`reminders/${r.id}/send`, "POST", { language: lang, kind: r.kind }); toast(t("Reminder sent")); onClose(); }
    catch (e) { setState({ error: (e as Error).message }); }
  };
  return (
    <Dialog title={r.name} onClose={onClose}>
      <Field label={t("Language")}><select value={lang} onChange={(e) => setLang(e.target.value as Lang)} className={field}>{Object.entries(langs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <p lang={lang} className="mt-4 rounded-2xl bg-ok-tint p-4 text-lg">{fill(r.kind, lang, r)}</p>
      {templates[r.kind].category === "MARKETING" && <p className="mt-3 text-ink-soft">{t("Send this only if the customer agreed to get WhatsApp messages from you. It has a stop button.")}</p>}
      {!ready(lang) && <p className="mt-3 rounded-label bg-review-tint px-3 py-2 text-review">{t("Meta has not approved this template in this language yet.")}</p>}
      <label className="mt-4 flex min-h-11 items-center gap-3"><input type="checkbox" checked={!off} onChange={async (e) => { const next = e.target.checked; setOff(!next); try { await api(`reminders/${r.customer_id}/automatic`, "PUT", { on: next }); } catch (err) { setOff(next); setState({ error: (err as Error).message }); } }} className="size-5 accent-thread" />{t("The app may remind this customer automatically")}</label>
      <Problem>{state.error && t(state.error)}</Problem>
      <button type="button" disabled={state.busy || !ready(lang)} onClick={send} className={`${primary} mt-5 w-full`}>{t(state.busy ? "Sending" : "Send on WhatsApp")}</button>
    </Dialog>
  );
}

/** The same templates, as a section of Settings. */
export function MessageTemplates() {
  const t = useT();
  const reminders = useHas()("reminders");
  const states = useApi<State[]>(reminders ? "reminders/templates" : null);
  return (
    <>
      <h2 className="text-xl font-semibold">{t("Message templates")}</h2>
      <p className="mt-2 mb-4 text-lg">{t("Ready-made WhatsApp messages. Meta must approve each one before you can send it.")}</p>
      {states.error && <p className="mb-4 rounded-label bg-review-tint px-3 py-2 text-review">{t(states.error.message === "Connect a WhatsApp number in Settings first." ? "Connect your WhatsApp number above first." : states.error.message)}</p>}
      <OwnTemplates statuses={status} />
      {reminders && <><h3 className="mb-3 text-lg font-semibold">{t("Payment and quotation reminders")}</h3>
        <Wording states={states.data} admin refresh={() => states.mutate()} /></>}
    </>
  );
}

function Wording({ states, admin, refresh }: { states?: State[]; admin: boolean; refresh: () => void }) {
  const t = useT();
  const [lang, setLang] = useState<Lang>(useLang() as Lang);
  const [state, setState] = useState<{ busy?: boolean; problems?: string[] }>({});
  const missing = states?.filter((s) => s.lang === lang && s.status === "MISSING").length ?? 0;
  const submit = async () => {
    setState({ busy: true });
    try { const r = await api<{ sent: number; problems: string[] }>("reminders/templates", "POST", { languages: [lang] }); setState({ problems: r.problems }); if (r.sent) toast(t("Sent to Meta for approval")); refresh(); }
    catch (e) { setState({ problems: [(e as Error).message] }); }
  };
  return (
    <div className="space-y-4">
      <Field label={t("Language")}><select value={lang} onChange={(e) => setLang(e.target.value as Lang)} className={field}>{Object.entries(langs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <ul className="divide-y divide-line">{(Object.keys(templates) as Kind[]).map((k) => {
        const s = states?.find((x) => x.kind === k && x.lang === lang);
        return <li key={k} className="py-4"><p className="flex flex-wrap justify-between gap-2"><strong className="font-semibold">{t(templates[k].label)}</strong><span className={s?.status === "APPROVED" ? "text-ok" : "text-ink-soft"}>{s ? t(status[s.status] ?? s.status) : t("Connect WhatsApp to see its status")}{s?.status === "REJECTED" && s.reason && `: ${s.reason}`}</span></p><p lang={lang} className="mt-1">{fill(k, lang, { name: "Meera Patel", seller: "Sahyog Stitching", status: k === "order_update" ? stageNames.ready[lang] : undefined, number: k.startsWith("quote") || k === "order_update" ? "QT/26-27/0001" : "INV/26-27/0001", amount: 1e7, date: "2027-01-25" })}</p></li>;
      })}</ul>
      {state.problems?.map((p) => <Problem key={p}>{t(p)}</Problem>)}
      {admin && missing > 0 && <><p className="text-ink-soft">{t("Ask someone who speaks this language to read these first. Approved wording can't be changed here.")}</p><button type="button" disabled={state.busy} onClick={submit} className={primary}>{t(state.busy ? "Sending" : "Send {n} to Meta for approval", { n: missing })}</button></>}
    </div>
  );
}
