"use client";

import { useState } from "react";
import { CheckCircle, FileMagnifyingGlass, Plus, Trash, WarningCircle, XCircle } from "@phosphor-icons/react";
import { api, dueDay, upload, useApi, useHas, useMe, type FileRef } from "@/lib/crm";
import { useT, type T } from "@/lib/i18n";
import { rupees, toPaise } from "@/lib/money";
import { fit } from "@/lib/photo";
import { termKeys, termNames, type Level, type PoLine, type Row, type TermKey, type Terms } from "@/lib/po";
import { Attachment, Dialog, Field, field, primary, Problem, quiet, soft } from "../crm/parts";
import { toast } from "../crm/toast";
import { Pill, Ready, type Quotation } from "./bits";

type Saved = { number: string; po_on: string | null; lines: PoLine[]; total: number | null; terms: Terms; accepted_at: string | null; by: string };
type Check = { po: Saved | null; files: FileRef[]; rows: Row[]; level: Level | null };
type ReadPo = Omit<Saved, "lines" | "accepted_at" | "by"> & { lines: { at: number | null; name: string; qty: number | null; price: number | null }[] };

const looks = { ok: [CheckCircle, "text-ok"], review: [WarningCircle, "text-review"], block: [XCircle, "text-block"] } as const;
const result = { ok: ["ok", "Matches"], review: ["wait", "Terms changed"], block: ["bad", "Doesn't match"] } as const;

export const termText = (key: TermKey, v: string | number | null, t: T) => v === null || v === undefined ? t("Not written") : key === "advance" ? `${v}%` : key === "delivery_days" ? t("{n} days", { n: v }) : key === "warranty_months" ? t("{n} months", { n: v }) : t(v === "included" ? "Included" : "Not included");

/** The five terms a purchase order most often changes. Empty means nothing was agreed. */
export function TermFields({ terms, onChange }: { terms: Terms; onChange: (t: Terms) => void }) {
  const t = useT();
  const labels: Record<TermKey, string> = { advance: "Advance (%)", delivery_days: "Delivery (days)", warranty_months: "Warranty (months)", installation: "Installation", freight: "Freight" };
  return <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">{termKeys.map((k) => (
    <Field key={k} label={t(labels[k])}>{k === "installation" || k === "freight"
      ? <select value={terms[k] ?? ""} onChange={(e) => onChange({ ...terms, [k]: e.target.value || undefined })} className={field}><option value="">{t("Not written")}</option><option value="included">{t("Included")}</option><option value="excluded">{t("Not included")}</option></select>
      : <input inputMode="numeric" pattern="[0-9]+" value={terms[k] ?? ""} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); onChange({ ...terms, [k]: v === "" ? undefined : Number(v) }); }} className={field} />}</Field>))}</div>;
}

export function PoDialog({ q, onClose }: { q: Quotation; onClose: () => void }) {
  const t = useT();
  const check = useApi<Check>(`quotes/${q.id}/po`);
  const [editing, setEditing] = useState(false);
  return (
    <Dialog title={t("Purchase order")} onClose={onClose}>
      <Ready from={check}>{(c) => c.po && !editing ? <Result q={q} c={c} po={c.po} onEdit={() => setEditing(true)} onAccepted={onClose} refresh={() => check.mutate()} />
        : <Form q={q} po={c.po} after={() => { setEditing(false); check.mutate(); }} />}</Ready>
    </Dialog>
  );
}

function Result({ q, c, po, onEdit, onAccepted, refresh }: { q: Quotation; c: Check; po: Saved; onEdit: () => void; onAccepted: () => void; refresh: () => void }) {
  const t = useT();
  const admin = useMe()?.role === "admin", sells = useMe()?.role === "sales" || admin;
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const level = c.level!;
  const value = (r: Row, v: Row["quote"]) => r.field === "Price" || r.field === "Total" ? rupees(Number(v)) : r.field === "Item" ? v ?? t("Not in it") : r.field === "Quantity" ? v : termText(r.field, v, t);
  const run = async (work: () => Promise<unknown>, done: string, then: () => void) => { setState({ busy: true }); try { await work(); toast(t(done)); setState({}); then(); } catch (e) { setState({ error: (e as Error).message }); } };
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3"><p><strong className="text-lg font-semibold">{po.number}</strong><span className="block text-ink-soft">{[po.po_on && dueDay(po.po_on), po.by].filter(Boolean).join(", ")}</span></p><Pill tone={result[level][0]}>{t(result[level][1])}</Pill></div>
      <table className="w-full text-left"><thead className="text-sm text-ink-soft"><tr><th className="py-2 font-medium">{t("Checked")}</th><th className="py-2 font-medium">{t("Quoted")}</th><th className="py-2 font-medium">{t("Purchase order")}</th></tr></thead>
        <tbody className="divide-y divide-line border-y border-line">{c.rows.map((r, i) => { const [Icon, color] = looks[r.level]; return (
          <tr key={i} className="align-top"><td className="py-2.5 pr-3"><span className="flex gap-2"><Icon size={20} weight="fill" aria-label={t(result[r.level][1])} role="img" className={`mt-0.5 shrink-0 ${color}`} /><span>{t(r.field in termNames ? termNames[r.field as TermKey] : r.field)}{r.about && <span className="block text-sm text-ink-soft">{r.about}</span>}</span></span></td>
            <td className="type-data py-2.5 pr-3">{value(r, r.quote)}</td><td className={`type-data py-2.5 ${r.level === "ok" ? "" : `font-semibold ${color}`}`}>{value(r, r.po)}</td></tr>); })}</tbody></table>
      {c.files.length > 0 && <ul className="space-y-2">{c.files.map((f) => <li key={f.id}><Attachment file={f} /></li>)}</ul>}
      {po.accepted_at || q.status !== "sent" ? po.accepted_at && <p className="text-ok">{t("Accepted")}</p> : <>
        <p className="text-ink-soft">{t(level === "ok" ? "Everything matches what you quoted." : level === "review" ? "Read the marked rows. An admin decides if you accept the changed terms." : "The items or quantities differ. Change the quotation, or ask the customer for a corrected purchase order.")}</p>
        <Problem>{state.error && t(state.error)}</Problem>
        {sells && <div className="flex flex-wrap gap-2">
          {(level === "ok" || (level === "review" && admin)) && <button type="button" disabled={state.busy} className={primary} onClick={() => run(() => api(`quotes/${q.id}/po/accept`, "POST"), "Order won", onAccepted)}>{t(level === "ok" ? "Accept order" : "Accept these changes")}</button>}
          <button type="button" className={quiet} onClick={onEdit}>{t("Correct the details")}</button>
          <button type="button" disabled={state.busy} className={quiet} onClick={() => run(() => api(`quotes/${q.id}/po`, "DELETE"), "Removed", refresh)}>{t("Remove")}</button>
        </div>}</>}
    </div>
  );
}

type Draft = { at: string; name: string; qty: string; price: string };
const money = (v: number | null) => (v === null ? "" : String(v / 100));

function Form({ q, po, after }: { q: Quotation; po: Saved | null; after: () => void }) {
  const t = useT();
  const reads = useHas()("ai");
  const [head, setHead] = useState({ number: po?.number ?? "", po_on: po?.po_on ?? "", total: money(po?.total ?? null) });
  const [terms, setTerms] = useState<Terms>(po?.terms ?? {});
  // Their quantity and price start empty. Filled in from our quotation, they would always match.
  const [lines, setLines] = useState<Draft[]>(po ? po.lines.map((l) => ({ at: l.at === null ? "" : String(l.at), name: l.name, qty: String(l.qty), price: money(l.price) })) : q.lines.map((l, i) => ({ at: String(i), name: l.name, qty: "", price: "" })));
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [filled, setFilled] = useState(false);
  const [state, setState] = useState<{ busy?: string; error?: string }>({});
  const change = (i: number, c: Partial<Draft>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...c } : l)));

  const readIt = async () => {
    setState({ busy: "read" });
    const form = new FormData();
    try {
      if (file) form.set("file", await fit(file));
      const r = await api<ReadPo>(`quotes/${q.id}/po/read`, "POST", file ? form : { text });
      setHead({ number: r.number, po_on: r.po_on ?? "", total: money(r.total) }); setTerms(r.terms);
      if (r.lines.length) setLines(r.lines.map((l) => ({ at: l.at === null ? "" : String(l.at), name: l.name, qty: l.qty ? String(l.qty) : "", price: money(l.price) })));
      setFilled(true); setState({});
    } catch (e) { setState({ error: (e as Error).message }); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ busy: "save" });
    try {
      await api(`quotes/${q.id}/po`, "PUT", { number: head.number, po_on: head.po_on || null, total: head.total ? toPaise(head.total) : null, terms, lines: lines.map((l) => ({ at: l.at === "" ? null : Number(l.at), name: l.name, qty: Number(l.qty), price: toPaise(l.price) })) });
      if (file) await upload(`quotes/${q.id}/po/file`, file).catch((err: Error) => toast(t(err.message)));
      after();
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={save} className="space-y-5">
      <div className="space-y-3 rounded-2xl bg-cloth p-4">
        <Field label={t("Purchase order file (PDF or photo)")}><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-base file:mr-3 file:min-h-11 file:rounded-label file:border-0 file:bg-thread-tint file:px-4 file:font-semibold file:text-thread-deep" /></Field>
        {reads && <>{!file && <Field label={t("Or paste the text")}><textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} className={field} /></Field>}
          <button type="button" disabled={!!state.busy || (!file && text.trim().length < 10)} onClick={readIt} className={soft}><FileMagnifyingGlass size={20} aria-hidden="true" />{t(state.busy === "read" ? "Reading" : "Read it for me")}</button></>}
      </div>
      {filled && <p role="status" className="rounded-label bg-review-tint px-3 py-2 text-review">{t("Filled in by AI. Compare every number with the purchase order before you check it.")}</p>}
      <p className="text-ink-soft">{t("Type what the purchase order says, not what you quoted.")}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("Purchase order number")}><input required maxLength={60} value={head.number} onChange={(e) => setHead({ ...head, number: e.target.value })} className={field} /></Field>
        <Field label={t("Date")}><input type="date" value={head.po_on} onChange={(e) => setHead({ ...head, po_on: e.target.value })} className={field} /></Field>
        <Field label={t("Total (₹)")}><input inputMode="decimal" pattern="[0-9,]+(\.[0-9]{1,2})?" value={head.total} onChange={(e) => setHead({ ...head, total: e.target.value })} className={field} /></Field>
      </div>
      <ul className="space-y-3">{lines.map((l, i) => (
        <li key={i} className="grid grid-cols-2 gap-3 rounded-label border border-line p-3">
          <div className="col-span-2 flex items-end gap-2"><div className="min-w-0 flex-1"><Field label={t("Item in your quotation")}><select value={l.at} onChange={(e) => change(i, { at: e.target.value })} className={field}>{q.lines.map((x, n) => <option key={n} value={n}>{x.name}</option>)}<option value="">{t("Not in the quotation")}</option></select></Field></div>
            {lines.length > 1 && <button type="button" aria-label={`${t("Remove")} ${l.name}`} onClick={() => setLines(lines.filter((_, n) => n !== i))} className="grid size-11 shrink-0 place-items-center rounded-label hover:bg-cloth"><Trash size={20} /></button>}</div>
          <div className="col-span-2"><Field label={t("Name in the purchase order")}><input required maxLength={200} value={l.name} onChange={(e) => change(i, { name: e.target.value })} className={field} /></Field></div>
          <Field label={t("Quantity")}><input required inputMode="numeric" pattern="[1-9][0-9]*" value={l.qty} onChange={(e) => change(i, { qty: e.target.value })} className={field} /></Field>
          <Field label={t("Price each before GST (₹)")}><input required inputMode="decimal" pattern="[0-9,]+(\.[0-9]{1,2})?" value={l.price} onChange={(e) => change(i, { price: e.target.value })} className={field} /></Field>
        </li>))}</ul>
      <button type="button" className={quiet} onClick={() => setLines([...lines, { at: "", name: "", qty: "", price: "" }])}><Plus size={18} weight="bold" aria-hidden="true" />{t("Add another item")}</button>
      <TermFields terms={terms} onChange={setTerms} />
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={!!state.busy} className={`${primary} w-full`}>{t(state.busy === "save" ? "Saving" : "Check against the quotation")}</button>
    </form>
  );
}
