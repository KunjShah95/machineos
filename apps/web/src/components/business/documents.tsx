"use client";

import { useState } from "react";
import { DownloadSimple, Printer, FilePdf, PaperPlaneTilt } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { api, dayOf, useApi } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { Dialog, Field, field, Loading, primary, Problem, quiet } from "../crm/parts";
import { toast } from "../crm/toast";
import { Empty, Ready } from "./bits";

import { PrintPreview, type Summary } from "./print-preview";

type Kind = "quotes" | "invoices" | "payments" | "proforma" | "sales" | "credits";
type Doc = { kind: Kind; id: string; number: string; amount: number; at: string };
type Sendable = { name: string; reachable: boolean; open: boolean; documents: Doc[] };
type Template = { name: string; language: string; body: string };
const names: Record<Kind, string> = { quotes: "Quotation", invoices: "Invoice", payments: "Payment receipt", proforma: "Proforma invoice", sales: "Direct sale", credits: "Credit note" };
const pathOf = (d: Pick<Doc, "kind" | "id">) => d.kind === "proforma" ? `quotes/${d.id}/proforma` : `${d.kind}/${d.id}`;

export function PdfLink({ href, label = "Open PDF", summary }: { href: string; label?: string; summary?: Summary }) {
  const t = useT();
  const [show, setShow] = useState(false);
  const path = `/api/${href}/pdf`;
  return <>
    <a href={path} target="_blank" rel="noopener" className={quiet}><FilePdf size={20} aria-hidden="true" />{t(label)}</a>
    {summary && <button type="button" className={quiet} onClick={() => setShow(true)}><Printer size={20} />{t("Preview")} &middot; {t(summary.kind)}</button>}
    {summary && show && <PrintPreview path={path} summary={summary} close={() => setShow(false)} />}
  </>;
}

/** One paper with everything you can do to it. `auto` opens the preview straight after it is made. */
export function DocRow({ href, summary, note, auto = false, copies, onSend }: { href: string; summary: Summary; note?: string; auto?: boolean; copies?: boolean; onSend?: () => void }) {
  const t = useT();
  const [show, setShow] = useState(auto);
  const path = `/api/${href}/pdf`, name = t(summary.kind);
  const one = "flex min-h-11 flex-auto items-center justify-center bg-paper px-2.5 text-[0.95rem] font-medium transition-colors duration-150 hover:bg-cloth focus-visible:-outline-offset-2";
  return <div>
    <p className="font-medium">{name}</p>
    {note && <p className="mt-0.5 text-[0.95rem] leading-snug text-ink-soft">{note}</p>}
    <div className="mt-1.5 flex flex-wrap gap-px overflow-hidden rounded-label border border-line bg-line">
      <button type="button" aria-label={`${t("Preview")}: ${name}`} className={one} onClick={() => setShow(true)}>{t("Preview")}</button>
      <a href={path} target="_blank" rel="noopener" aria-label={`PDF: ${name}`} className={one}>PDF</a>
      {copies && <a href={`${path}?copies=3`} target="_blank" rel="noopener" aria-label={t("Print 3 copies")} className={one}>{t("3 copies")}</a>}
      {onSend && <button type="button" aria-label={`${t("Send on WhatsApp")}: ${name}`} className={one} onClick={onSend}>{t("Send")}</button>}
    </div>
    {show && <PrintPreview converting={auto && summary.kind === "Invoice"} path={path} summary={summary} close={() => setShow(false)} />}
  </div>;
}

/** The same report in each file type. */
export function Downloads({ report, query = "" }: { report: string; query?: string }) {
  const t = useT();
  return <div className="flex flex-wrap gap-2">{[["xlsx", "Excel"], ["pdf", "PDF"], ["csv", "CSV"]].map(([type, label]) => (
    <a key={type} href={`/api/${report}/${type}${query}`} download aria-label={`${t("Download")} ${label}`} className={quiet}><DownloadSimple size={20} aria-hidden="true" />{label}</a>
  ))}</div>;
}

/** Sends a PDF on WhatsApp. Without `doc`, the person first picks one of this customer's documents. */
export function SendDocument({ customer, doc, onClose, onSent }: { customer: string; doc?: Pick<Doc, "kind" | "id" | "number">; onClose: () => void; onSent?: () => void }) {
  const t = useT();
  const from = useApi<Sendable>(`customers/${customer}/documents`);
  const [picked, setPicked] = useState(doc);
  return (
    <Dialog title={t(picked ? "Send on WhatsApp" : "Choose a document")} onClose={onClose}>
      <Ready from={from}>{(d) => picked ? <Send to={d} doc={picked} onSent={() => { onSent?.(); onClose(); }} />
        : d.documents.length ? <ul className="divide-y divide-line">{d.documents.map((x) => <li key={x.kind + x.id}><button type="button" onClick={() => setPicked(x)} className="flex min-h-16 w-full items-center gap-4 rounded-label px-2 py-2 text-left hover:bg-cloth"><FilePdf size={26} className="shrink-0 text-thread" aria-hidden="true" /><span className="min-w-0 flex-1"><strong className="block font-semibold">{t(names[x.kind])}</strong><span className="block truncate text-ink-soft">{x.number}, {dayOf(x.at)}</span></span><span className="type-data font-semibold">{rupees(x.amount)}</span></button></li>)}</ul>
        : <Empty>{t("No documents for this customer yet. Make a quotation first.")}</Empty>}</Ready>
    </Dialog>
  );
}

function Send({ to, doc, onSent }: { to: Sendable; doc: Pick<Doc, "kind" | "id" | "number">; onSent: () => void }) {
  const t = useT();
  const { mutate } = useSWRConfig();
  const templates = useApi<Template[]>(to.open || !to.reachable ? null : "whatsapp/templates?document=1");
  const [pick, setPick] = useState(0);
  const [params, setParams] = useState<string[]>([]);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const chosen = to.open ? undefined : templates.data?.[pick];
  const holes = Math.max(0, ...[...(chosen?.body.matchAll(/\{\{(\d+)\}\}/g) ?? [])].map((m) => +m[1]));
  const values = Array.from({ length: holes }, (_, i) => params[i] ?? (i ? "" : to.name));
  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("text") ?? "");
    setState({ busy: true });
    try {
      await api(`${pathOf(doc)}/send`, "POST", chosen ? { template: { ...chosen, params: values } } : { text });
      mutate((k) => typeof k === "string" && (k.startsWith("quotes") || k.startsWith("customers")));
      toast(t("Sent to {name}", { name: to.name }));
      onSent();
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={send} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-label bg-cloth p-3"><p><strong className="block font-semibold">{t(names[doc.kind])} {doc.number}</strong><span className="text-ink-soft">{t("To {name}", { name: to.name })}</span></p><PdfLink href={pathOf(doc)} label="Check it first" /></div>
      {!to.reachable ? <p>{t("Add this customer's WhatsApp number first.")}</p>
        : to.open ? <Field label={t("Message (optional)")}><textarea name="text" rows={3} maxLength={1024} className={field} /></Field>
        : templates.error ? <Problem>{t(templates.error.message)}</Problem>
        : !templates.data ? <Loading />
        : !chosen ? <p>{t("This customer hasn't written in the last 24 hours, so WhatsApp needs an approved template with a document header. Create one in Meta's WhatsApp Manager, or download the PDF and send it yourself.")}</p>
        : <>
          <Field label={t("Template")}><select value={pick} onChange={(e) => { setPick(+e.target.value); setParams([]); }} className={field}>{templates.data.map((x, i) => <option key={x.name + x.language} value={i}>{x.name} ({x.language})</option>)}</select></Field>
          {values.map((v, i) => <Field key={i} label={t("Value for {n}", { n: `{{${i + 1}}}` })}><input required value={v} onChange={(e) => setParams(values.map((x, j) => (j === i ? e.target.value : x)))} className={field} /></Field>)}
          <p className="rounded-label bg-thread-tint p-4 whitespace-pre-wrap">{chosen.body.replace(/\{\{(\d+)\}\}/g, (hole, n) => values[n - 1] || hole)}</p>
        </>}
      <Problem>{state.error && t(state.error)}</Problem>
      {(to.open || chosen) && to.reachable && <button disabled={state.busy} className={`${primary} w-full`}><PaperPlaneTilt size={20} aria-hidden="true" />{t(state.busy ? "Sending" : "Send PDF")}</button>}
    </form>
  );
}
