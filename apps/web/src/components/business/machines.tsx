"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { DownloadSimple, Plus } from "@phosphor-icons/react";
import { api, dayOf, dueDay, fullDay, isLate, taskStages, useApi, useMe, type Customer } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, SearchField, Tabs } from "../crm/parts";
import { toast } from "../crm/toast";
import { act, card, Empty, Figures, inDays, Pill, Ready } from "./bits";
import { ChartCard, Donut } from "./charts";
import { ask } from "../crm/confirm";

type Machine = { id: string; batch: string | null; serial: string; model: string; customer_id: string | null; quote_id: string | null; installed_on: string | null; warranty_until: string | null; service_months: number | null; next_service_on: string | null; customer: string | null; company: string | null; city: string | null; open: number };
type Full = Machine & { link: string; history: { id: string; title: string; stage: string; created_at: string; done_at: string | null; from_qr: boolean; assignee: string | null }[] };
const dueSoon = (m: Machine) => !!m.next_service_on && m.next_service_on <= inDays(14);

export function Machines() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const me = useMe();
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const list = useApi<Machine[]>(`machines?q=${encodeURIComponent(q)}`);
  const id = params.get("m");
  const back = () => router.replace("/machines", { scroll: false });
  return (
    <>
      <PageHead title={t("Machines")}>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={q} onChange={setQ} label={t("Search")} placeholder={t("Serial, model or customer")} />
          {me?.role === "admin" && <button type="button" className={quiet} onClick={() => setImporting(true)}>{t("Bring in from Excel")}</button>}
          <button type="button" className={primary} onClick={() => setAdding(true)}><Plus size={20} weight="bold" aria-hidden="true" />{t("Add machine")}</button>
        </div>
      </PageHead>
      <div className="flex max-w-[88rem] flex-col gap-5 p-4 lg:p-6">
        <Ready from={list}>{(all) => {
          const groups: Record<string, Machine[]> = { all, due: all.filter(dueSoon), open: all.filter((m) => m.open) }, rows = groups[show];
          const overdue = all.filter((m) => !!m.next_service_on && isLate(m.next_service_on)).length;
          const schedule = [
            { label: t("Overdue"), value: overdue, tone: "block" as const },
            { label: t("Due in 14 days"), value: all.filter((m) => dueSoon(m) && !isLate(m.next_service_on!)).length, tone: "review" as const },
            { label: t("Later"), value: all.filter((m) => !!m.next_service_on && !dueSoon(m)).length, tone: "thread" as const },
            { label: t("No service date"), value: all.filter((m) => !m.next_service_on).length, tone: "quiet" as const },
          ];
          return <>
            <Figures items={[
              [t("Machines"), String(all.length)],
              [t("Service due"), String(groups.due.length)],
              [t("Overdue"), String(overdue), overdue > 0],
              [t("Open requests"), String(groups.open.length), groups.open.length > 0],
            ]} />
            {all.some((m) => m.next_service_on) && <ChartCard className="max-sm:order-last" title={t("Service schedule")} note={t("When each machine is next due for service.")}><Donut data={schedule} format={String} center={t("Machines")} /></ChartCard>}
            <div className="overflow-x-auto"><Tabs value={show} onChange={setShow} options={[["all", t("All"), all.length], ["due", t("Service due"), groups.due.length], ["open", t("Open requests"), groups.open.length]]} /></div>
            <div className={`${card} overflow-hidden`}>{rows.length ? <ul className="divide-y divide-line">{rows.map((m) => (
              <li key={m.id}><Link href={`/machines?m=${m.id}`} scroll={false} className="flex min-h-18 items-center gap-4 px-4 py-3 transition-colors duration-150 hover:bg-cloth/70 active:bg-cloth sm:px-5">
                <span className="min-w-0 flex-1"><strong className="flex gap-x-2 font-semibold text-ink max-sm:flex-col"><span className="truncate">{m.model}</span><span className="type-data shrink-0">{m.serial}</span></strong><span className="block truncate text-[0.9375rem] text-ink-soft">{[m.customer, m.company, m.city, m.batch && `${t("Batch")} ${m.batch}`].filter(Boolean).join(", ") || t("No customer yet")}</span></span>
                <span className="flex flex-col items-end gap-1">{m.open > 0 && <Pill tone="wait">{t("{n} open", { n: m.open })}</Pill>}{m.next_service_on && <span className={`type-data text-sm ${isLate(m.next_service_on) ? "font-semibold text-block" : "text-ink-soft"}`}>{t("Service {day}", { day: dueDay(m.next_service_on) })}</span>}</span>
              </Link></li>))}</ul> : <Empty>{t(q || all.length ? "Nothing here." : "Add a machine, then stick its QR code on it. Your customer scans it to ask for service.")}</Empty>}</div>
          </>;
        }}</Ready>
      </div>
      {(adding || params.has("add")) && <MachineForm from={params} onClose={() => { setAdding(false); if (params.has("add")) back(); }} onSaved={(made) => { setAdding(false); list.mutate(); router.replace(`/machines?m=${made}`, { scroll: false }); }} />}
      {importing && <Dialog title={t("Bring in from Excel")} onClose={() => setImporting(false)}><Import onDone={() => { setImporting(false); list.mutate(); }} /></Dialog>}
      {id && <MachineDialog key={id} id={id} changed={() => list.mutate()} onClose={back} />}
    </>
  );
}

function MachineForm({ m, from, onClose, onSaved }: { m?: Machine; from?: URLSearchParams; onClose: () => void; onSaved: (id: string) => void }) {
  const t = useT();
  const { data: customers } = useApi<Customer[]>("customers?q=");
  const who = m?.customer_id ?? from?.get("c") ?? "";
  const save = async (v: Record<string, string>) => {
    const body = { serial: v.serial, model: v.model, customer_id: v.customer_id || null, installed_on: v.installed_on || null, warranty_until: v.warranty_until || null, service_months: v.service_months ? Number(v.service_months) : null, next_service_on: v.next_service_on || null };
    onSaved(m ? (await api(`machines/${m.id}`, "PATCH", body), m.id) : (await api<{ id: string }>("machines", "POST", { ...body, quote_id: from?.get("quote") || null })).id);
  };
  return (
    <Dialog title={t(m ? "Edit machine" : "Add machine")} onClose={onClose}>
      <Saver submit={t("Save")} save={save} after={() => {}}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Serial number")}><input name="serial" required autoFocus maxLength={80} defaultValue={m?.serial} className={field} /></Field>
          <Field label={t("Model")}><input name="model" required maxLength={200} defaultValue={m?.model ?? from?.get("model") ?? ""} className={field} /></Field>
        </div>
        <Field label={t("Customer")}><select key={customers?.length} name="customer_id" defaultValue={who} className={field}><option value="">{t("None")}</option>{m?.customer_id && customers && !customers.some((c) => c.id === m.customer_id) && <option value={m.customer_id}>{m.customer}</option>}{customers?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company && `, ${c.company}`}</option>)}</select></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Installed on")}><input name="installed_on" type="date" defaultValue={m?.installed_on ?? ""} className={field} /></Field>
          <Field label={t("Warranty until")}><input name="warranty_until" type="date" defaultValue={m?.warranty_until ?? ""} className={field} /></Field>
          <Field label={t("Service every (months)")}><input name="service_months" inputMode="numeric" pattern="[1-9][0-9]?" defaultValue={m?.service_months ?? ""} className={field} /></Field>
          <Field label={t("Next service")}><input name="next_service_on" type="date" defaultValue={m?.next_service_on ?? ""} className={field} /></Field>
        </div>
      </Saver>
    </Dialog>
  );
}

function MachineDialog({ id, changed, onClose }: { id: string; changed: () => void; onClose: () => void }) {
  const t = useT();
  const me = useMe();
  const machine = useApi<Full>(`machines/${id}`);
  const [qrReady, setQrReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const refresh = () => { machine.mutate(); changed(); };
  if (editing && machine.data) return <MachineForm m={machine.data} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh(); }} />;
  return (
    <Dialog title={machine.data?.serial ?? t("Machine")} onClose={onClose}>
      <Ready from={machine}>{(m) => <div className="space-y-6">
        <div className="flex flex-col gap-5 sm:flex-row">
          <dl className="flex-1 space-y-2">{([["Model", m.model], ["Batch", m.batch], ["Customer", [m.customer, m.company].filter(Boolean).join(", ")], ["Installed on", m.installed_on && fullDay(m.installed_on)], ["Warranty until", m.warranty_until && fullDay(m.warranty_until)], ["Next service", m.next_service_on && dueDay(m.next_service_on)]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-sm text-ink-soft">{t(k)}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
          <div className="w-44 shrink-0 text-center">
            <div data-machine-label className="rounded-xl border border-line bg-white p-2 text-black">
              <p className="text-xs font-semibold uppercase tracking-wider">{t("Machine passport")}</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- made on the fly behind the session cookie */}
            <img src={`/api/machines/${id}/qr`} alt={t("QR code for {name}", { name: m.serial })} width={176} height={176} onLoad={() => setQrReady(true)} onError={() => setQrReady(false)} className="mx-auto" />
              <strong className="block font-mono wrap-anywhere">{m.serial}</strong>
              <p className="text-sm wrap-anywhere">{m.model}</p>
              <p className="mt-1 text-xs">{t("Scan for service")}</p>
            </div>
            <button type="button" disabled={!qrReady} onClick={() => window.print()} className={`${quiet} mt-2 w-full`}>{t("Print label")}</button>
            <a href={`/api/machines/${id}/qr`} download={`${m.serial}.png`} className={`${quiet} mt-2 w-full`}><DownloadSimple size={20} aria-hidden="true" />{t("Download")}</a>
          </div>
        </div>
        <p className="text-ink-soft">{t("Print this code and stick it on the machine. Anyone who scans it sees the warranty and can ask for service. It never shows the customer's name.")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={() => act(() => api(`machines/${id}/serviced`, "POST").then(refresh), "Service recorded", t)}>{t("Serviced today")}</button>
          <button type="button" className={quiet} onClick={() => setEditing(true)}>{t("Edit")}</button>
          {me?.role === "admin" && <button type="button" className={`${quiet} text-block`} onClick={async () => { if (await ask(t("Remove this machine? Its QR code stops working."), t("Remove"))) api(`machines/${id}`, "PATCH", { active: false }).then(() => { changed(); onClose(); }, (e) => toast(t(e.message))); }}>{t("Remove")}</button>}
        </div>
        <section><h3 className="font-semibold">{t("Service history")}</h3>{m.history.length ? <ul className="mt-2 divide-y divide-line">{m.history.map((h) => <li key={h.id}><Link href={`/tasks?t=${h.id}`} transitionTypes={["nav-forward"]} className="flex justify-between gap-3 py-2.5 -mx-2 rounded-label px-2 transition-colors hover:bg-cloth"><span className="min-w-0"><span className="block truncate font-medium">{h.title}</span><span className="text-ink-soft">{[t(taskStages[h.stage]), h.assignee, h.from_qr && t("from the QR code")].filter(Boolean).join(", ")}</span></span><span className="type-data shrink-0 text-ink-soft">{dayOf(h.done_at ?? h.created_at)}</span></Link></li>)}</ul> : <p className="mt-2 text-ink-soft">{t("No service yet.")}</p>}</section>
      </div>}</Ready>
    </Dialog>
  );
}

/** Excel writes 05-01-2026 or 5/1/26. The day comes first in India. */
const toDay = (v: string) => { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(v); return m ? `${m[3].length === 2 ? "20" : ""}${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v; };
const good = (v: string) => !v || (/^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)));
function Import({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const rows = text.split(/\r?\n/).filter((r) => r.trim()).map((r) => r.split("\t").map((c) => c.trim())).filter((c, i) => i || !/serial/i.test(c[0]))
    .map(([serial = "", model = "", phone = "", installed = "", warranty = "", months = ""]) => ({ serial, model, phone, installed_on: toDay(installed), warranty_until: toDay(warranty), months }));
  const bad = rows.find((r) => !r.serial || !r.model || !good(r.installed_on) || !good(r.warranty_until) || !/^([1-9]|[1-5]\d|60)?$/.test(r.months));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      const r = await api<{ added: number; skipped: number; unmatched: number }>("machines/import", "POST", rows.map(({ months, ...x }) => ({ ...x, installed_on: x.installed_on || null, warranty_until: x.warranty_until || null, service_months: months ? Number(months) : null })));
      toast(t("{added} added, {skipped} already there, {unmatched} without a customer", r));
      onDone();
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <p>{t("Copy the rows in Excel and paste them here. Use this column order: serial number, model, customer's phone, installed on, warranty until, months between services.")}</p>
      <Field label={t("Rows from Excel")}><textarea rows={8} required autoFocus value={text} onChange={(e) => setText(e.target.value)} className={field} /></Field>
      <Problem>{state.error ? t(state.error) : bad && `${t("Check this row:")} ${Object.values(bad).filter(Boolean).join(", ")}`}</Problem>
      {rows.length > 1000 && <Problem>{t("Bring in up to 1,000 rows at a time.")}</Problem>}
      <button disabled={state.busy || !rows.length || !!bad || rows.length > 1000} className={`${primary} w-full`}>{t("Add {n} machines", { n: rows.length })}</button>
    </form>
  );
}
