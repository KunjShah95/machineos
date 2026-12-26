"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowSquareOut, FilePdf, ImageSquare, PencilSimple, Phone, Plus } from "@phosphor-icons/react";
import { api, useApi, useMe } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { bodyProblem, holes, langs, stopOffers, type Lang } from "@/lib/reminders";
import { library, soundsLikeOffer, type Draft, type Media } from "@/lib/template-library";
import { Dialog, Field, field, primary, Problem, quiet, soft } from "./parts";
import { toast } from "./toast";

type Own = Draft & { id: string; name: string; language: string; status: string; reason: string | null };
type Start = Draft & { name: string; language: Lang; id?: string; reason?: string | null };
const blanks = ["Customer name", "Machine", "Date", "Amount"];
const samples: Record<string, string> = { "Customer name": "Meera Patel", Machine: "Double needle machine", Date: "25 Jan 2027", Amount: "₹1,00,000" };
const nothing: Draft = { category: "UTILITY", body: "", examples: [], footer: "", media: null, site: null, call: null };
const chip = "min-h-11 rounded-full border border-line px-4 font-medium hover:bg-cloth aria-pressed:border-thread aria-pressed:bg-thread-tint aria-pressed:text-thread-deep";

export function OwnTemplates({ statuses }: { statuses: Record<string, string> }) {
  const t = useT();
  const list = useApi<Own[]>("whatsapp/templates/own");
  const [open, setOpen] = useState<Start | "library" | null>(null);
  const lang = (l: string) => langs[l as Lang] ?? l;
  const mine = useLang() as Lang;
  return (
    <div className="mb-6">
      <button type="button" className={soft} onClick={() => setOpen({ ...nothing, name: "", language: mine })}><Plus size={18} weight="bold" aria-hidden="true" />{t("New template")}</button>
      {!!list.data?.length && <><h3 className="mt-5 font-semibold">{t("Your templates")}</h3>
        <ul className="divide-y divide-line">{list.data.map((x) => <li key={x.id} className="py-3">
          <p className="flex flex-wrap justify-between gap-2"><strong className="font-semibold">{x.name.replaceAll("_", " ")} ({lang(x.language)})</strong><span className={x.status === "APPROVED" ? "text-ok" : x.status === "REJECTED" ? "text-block" : "text-ink-soft"}>{t(statuses[x.status] ?? x.status)}</span></p>
          {x.status === "REJECTED" && x.reason && x.reason !== "NONE" && <p className="mt-1 text-block">{t("Meta's reason: {reason}", { reason: x.reason.replaceAll("_", " ").toLowerCase() })}</p>}
          <p className="mt-1 whitespace-pre-line">{x.body}</p>
          {(x.status === "REJECTED" || x.status === "PAUSED") && <button type="button" className={`${quiet} mt-3`} onClick={() => setOpen({ ...x, language: x.language as Lang })}><PencilSimple size={18} aria-hidden="true" />{t("Fix and send again")}</button>}
        </li>)}</ul></>}
      {open && <Dialog title={t(open === "library" ? "Start from an example" : open.id ? "Fix and send again" : "New template")} onClose={() => setOpen(null)}>
        {open === "library" ? <Library onPick={setOpen} /> : <Editor key={open.id ?? open.name} start={open} connected={!list.error} onBack={open.id ? undefined : () => setOpen("library")} onDone={() => { setOpen(null); list.mutate(); }} />}
      </Dialog>}
    </div>
  );
}

function Library({ onPick }: { onPick: (s: Start) => void }) {
  const t = useT();
  const company = useMe()?.company;
  const [language, setLanguage] = useState<Lang>(useLang() as Lang);
  return (
    <div className="space-y-5">
      <Field label={t("Language")}><select value={language} onChange={(e) => setLanguage(e.target.value as Lang)} className={field}>{Object.entries(langs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <p className="text-ink-soft">{t("These are only examples. Change the words to suit your business before you send one to Meta.")}</p>
      <button type="button" className={quiet} onClick={() => onPick({ ...nothing, name: "", language })}><PencilSimple size={18} aria-hidden="true" />{t("Write my own")}</button>
      {([["UTILITY", "Updates about their order, payment or service"], ["MARKETING", "Offers, news and greetings"]] as const).map(([category, title]) => <section key={category}>
        <h3 className="mb-2 text-lg font-semibold">{t(title)}</h3>
        <ul className="divide-y divide-line rounded-2xl border border-line">{library.filter((r) => r.category === category).map((r) => <li key={r.name}>
          <button type="button" className="w-full px-4 py-3 text-left hover:bg-cloth" onClick={() => onPick({ ...nothing, category, media: r.media ?? null, name: r.name.replaceAll("_", " "), language, body: r.body[language], examples: r.examples.map((x, i) => (i === 1 && company) || x) })}>
            <span className="flex items-center gap-2 font-semibold">{t(r.label)}{r.media === "IMAGE" && <ImageSquare size={18} aria-label={t("Picture")} className="text-ink-soft" />}{r.media === "DOCUMENT" && <FilePdf size={18} aria-label="PDF" className="text-ink-soft" />}</span>
            <span lang={language} className="mt-0.5 line-clamp-2 text-ink-soft">{r.body[language].replace(/\{\{(\d+)\}\}/g, (_, n) => (n === "2" && company) || r.examples[n - 1])}</span>
          </button></li>)}</ul>
      </section>)}
    </div>
  );
}

/** A picked picture, shown before it is sent. */
function Picture({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => { const reader = new FileReader(); reader.onload = () => setSrc(String(reader.result)); reader.readAsDataURL(file); return () => reader.abort(); }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- a local file that was never uploaded
  return src ? <img src={src} alt="" className="mb-3 max-h-56 w-full rounded-label object-cover" /> : null;
}
export function MediaInput({ media, onPick }: { media: Media; onPick: (f: File | null) => void }) {
  const t = useT();
  return <Field label={t(media === "IMAGE" ? "Picture, JPG or PNG up to 5 MB" : "PDF file")}><input type="file" required accept={media === "IMAGE" ? "image/jpeg,image/png" : "application/pdf"} onChange={(e) => onPick(e.target.files?.[0] ?? null)} className={field} /></Field>;
}

function Editor({ start, connected, onBack, onDone }: { start: Start; connected: boolean; onBack?: () => void; onDone: () => void }) {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState(start.name);
  const [language, setLanguage] = useState<Lang>(start.language);
  const [d, setD] = useState<Draft>({ category: start.category, body: start.body, examples: start.examples, footer: start.footer, media: start.media, site: start.site, call: start.call });
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const set = (next: Partial<Draft>) => setD((old) => ({ ...old, ...next }));
  const count = holes(d.body);
  const examples = Array.from({ length: count }, (_, i) => d.examples[i] ?? "");
  const offer = d.category === "MARKETING";
  const insert = (label: string) => {
    const el = box.current!, mark = `{{${count + 1}}}`, at = el.selectionStart + mark.length;
    set({ body: d.body.slice(0, el.selectionStart) + mark + d.body.slice(el.selectionEnd), examples: [...examples, samples[label]] });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at, at); });
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const wrong = bodyProblem(d.body);
    if (wrong) return setState({ error: wrong });
    setState({ busy: true });
    const body = { ...d, examples, ...(start.id ? { id: start.id } : { name, language }) };
    const form = new FormData();
    if (d.media && file) { form.set("file", file); form.set("data", JSON.stringify(body)); }
    try {
      await api(start.id ? "whatsapp/templates/fix" : "whatsapp/templates", "POST", d.media ? form : body);
      toast(t("Sent to Meta for approval")); onDone();
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={send} className="space-y-5">
      {onBack && <button type="button" onClick={onBack} className={quiet}>{t("Start from an example")}</button>}
      {start.id ? <p className="text-lg"><strong className="font-semibold">{name.replaceAll("_", " ")}</strong> ({langs[language] ?? language})</p> : <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Name, in English letters")}><input required maxLength={60} pattern=".*[A-Za-z].*" value={name} onChange={(e) => setName(e.target.value)} className={field} /></Field>
        <Field label={t("Language")}><select value={language} onChange={(e) => { const next = e.target.value as Lang, ready = library.find((r) => r.body[language] === d.body); setLanguage(next); if (ready) set({ body: ready.body[next] }); }} className={field}>{Object.entries(langs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>}
      <fieldset className="space-y-1"><legend className="mb-1 font-medium text-ink-soft">{t("What is it for?")}</legend>
        {([["UTILITY", "An update about their order, payment or service"], ["MARKETING", "An offer, news or anything that promotes a sale"]] as const).map(([v, l]) => <label key={v} className="flex min-h-11 items-center gap-3"><input type="radio" name="kind" checked={d.category === v} onChange={() => set({ category: v })} className="size-5 accent-thread" />{t(l)}</label>)}
        {!offer && soundsLikeOffer(d.body) && <p className="rounded-label bg-review-tint px-3 py-2 text-review">{t("This reads like an offer. Meta may treat it as marketing, which can cost more.")}</p>}
      </fieldset>
      <fieldset><legend className="mb-1.5 font-medium text-ink-soft">{t("At the top")}</legend>
        <div className="flex flex-wrap gap-2">{([[null, "Nothing"], ["IMAGE", "Picture"], ["DOCUMENT", "PDF"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={d.media === v} onClick={() => { set({ media: v }); setFile(null); }} className={chip}>{t(l)}</button>)}</div>
        {d.media && <div className="mt-3"><MediaInput key={d.media} media={d.media} onPick={setFile} /><p className="mt-1.5 text-ink-soft">{t("Meta checks this one as an example. You choose the real file each time you send.")}</p></div>}
      </fieldset>
      <Field label={t("Message")}><textarea ref={box} required rows={5} maxLength={1024} lang={language} value={d.body} onChange={(e) => set({ body: e.target.value })} className={field} /></Field>
      <div><p className="mb-1.5 text-ink-soft">{t("Add a blank that you fill in each time:")}</p><div className="flex flex-wrap gap-2">{blanks.map((b) => <button key={b} type="button" onClick={() => insert(b)} className={chip}>{t(b)}</button>)}</div></div>
      {count > 0 && <div className="grid gap-3 sm:grid-cols-2">{examples.map((v, i) => <Field key={i} label={t("Example for {n}", { n: `{{${i + 1}}}` })}><input required maxLength={100} value={v} onChange={(e) => set({ examples: examples.map((x, n) => (n === i ? e.target.value : x)) })} className={field} /></Field>)}</div>}
      <Field label={t("Small line at the bottom, if you want one")}><input maxLength={60} value={d.footer} onChange={(e) => set({ footer: e.target.value })} className={field} /></Field>
      <fieldset className="space-y-3"><legend className="mb-1.5 font-medium text-ink-soft">{t("Buttons")}</legend>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={!!d.site} onClick={() => set({ site: d.site ? null : { label: t("Open website"), url: "https://" } })} className={chip}>{t("Website button")}</button>
          <button type="button" aria-pressed={!!d.call} onClick={() => set({ call: d.call ? null : { label: t("Call us"), phone: "+91 " } })} className={chip}>{t("Call button")}</button>
        </div>
        {d.site && <div className="grid gap-3 sm:grid-cols-2"><Field label={t("Words on the website button")}><input required maxLength={40} value={d.site.label} onChange={(e) => set({ site: { ...d.site!, label: e.target.value } })} className={field} /></Field><Field label={t("Website address")}><input type="url" required maxLength={2000} pattern="https?://.+\..+" value={d.site.url} onChange={(e) => set({ site: { ...d.site!, url: e.target.value } })} className={field} /></Field></div>}
        {d.call && <div className="grid gap-3 sm:grid-cols-2"><Field label={t("Words on the call button")}><input required maxLength={40} value={d.call.label} onChange={(e) => set({ call: { ...d.call!, label: e.target.value } })} className={field} /></Field><Field label={t("Phone number with country code")}><input type="tel" required value={d.call.phone} onChange={(e) => set({ call: { ...d.call!, phone: e.target.value } })} className={field} /></Field></div>}
      </fieldset>
      {d.body && <div><p className="mb-1 font-medium text-ink-soft">{t("How it will look")}</p><div lang={language} className="rounded-2xl bg-ok-tint p-4 text-lg">
        {file && d.media === "IMAGE" && <Picture file={file} />}
        {file && d.media === "DOCUMENT" && <p className="mb-3 flex items-center gap-2 font-medium break-all"><FilePdf size={24} className="shrink-0" aria-hidden="true" />{file.name}</p>}
        <p className="whitespace-pre-wrap">{d.body.replace(/\{\{(\d+)\}\}/g, (m, n) => examples[n - 1] || m)}</p>
        {d.footer && <p className="mt-2 text-base text-ink-soft">{d.footer}</p>}
        {d.site && <p className="mt-3 flex items-center justify-center gap-2 border-t border-line pt-2 font-medium text-thread"><ArrowSquareOut size={18} aria-hidden="true" />{d.site.label}</p>}
        {d.call && <p className="mt-3 flex items-center justify-center gap-2 border-t border-line pt-2 font-medium text-thread"><Phone size={18} aria-hidden="true" />{d.call.label}</p>}
        {offer && <p className="mt-3 border-t border-line pt-2 text-center font-medium text-thread">{stopOffers[language] ?? stopOffers.en}</p>}
      </div></div>}
      <Problem>{state.error && t(state.error)}</Problem>
      {!connected && <p className="rounded-label bg-review-tint px-3 py-2 text-review">{t("Connect your WhatsApp number first. Then you can send this to Meta.")}</p>}
      <button disabled={state.busy || !connected} className={`${primary} w-full`}>{t(state.busy ? "Sending" : "Send to Meta for approval")}</button>
    </form>
  );
}
