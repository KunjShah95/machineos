"use client";

import { useState } from "react";
import { Check, Checks, Clock, FilePdf, HandGrabbing, IdentificationCard, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { api, clock, dayOf, isToday, upload, useApi, useMe, type Customer, type Message, type Thread } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import type { Media } from "@/lib/template-library";
import { SendDocument } from "../business/documents";
import { ChatBar } from "./chat-bar";
import { ChatHead, useChat } from "./chat-frame";
import { Messages } from "./chat-messages";
import { CustomerFacts, EditCustomer } from "./customer-form";
import { MediaInput } from "./new-template";
import { drafts } from "@/lib/keep";
import { CustomerTimeline } from "./customer-timeline";
import { InquiryDialog } from "./inquiry";
import { PinButton } from "./side";
import { Dialog, Field, field, Loading, primary, Problem, quiet, soft, StagePill } from "./parts";
import { ask } from "./confirm";

function Ticks({ m }: { m: Message }) {
  const Icon = m.status === "failed" ? WarningCircle : m.status === "queued" ? Clock : m.status === "sent" ? Check : Checks;
  return <Icon size={17} weight="bold" role="img" aria-label={m.status} className={m.status === "failed" ? "text-block" : m.status === "read" ? "text-thread" : "text-ink-soft"} />;
}

export function CustomerChat({ id, known }: { id: string; known?: Customer }) {
  const t = useT();
  const me = useMe();
  const { mutate: refresh } = useSWRConfig();
  const { data, error, mutate } = useApi<Thread>(`customers/${id}/messages`, 4000);
  const chat = useChat(mutate, data?.customer.unread ? data.customer.unread : 0, () => api(`customers/${id}/seen`, "POST"));
  const [panel, setPanel] = useState<"details" | "template" | "document" | "inquiry" | null>(null);
  const [typed, setTyped] = useState(0); // a new key makes the message box read its draft again

  const c = data?.customer ?? known;
  if (error && !data) return <div data-open-chat className="flex-1 p-6"><Problem>{t(error.message)}</Problem></div>;
  if (!c || !me) return <div data-open-chat className="flex-1"><Loading /></div>;
  const closes = data?.window_closes_at;
  const file = async (f: File) => { if (await ask(t("Send {name} to {who}?", { name: f.name, who: c.name }), t("Send"), true)) chat.act(() => upload(`customers/${id}/files`, f)); };
  const relist = () => { mutate(); refresh((k) => typeof k === "string" && (k.startsWith("customers?") || k.startsWith("overview"))); };
  const editor = me.role === "service" ? <CustomerFacts customer={c} /> : <EditCustomer key={c.owner_id} customer={c} onSaved={relist} />;

  const details = <><CustomerTimeline key={id} id={id} messages={data?.messages ?? []} />{editor}</>;
  return (
    <>
      <section data-open-chat aria-label={`Chat with ${c.name}`} className="flex min-w-0 flex-1 flex-col">
        <ChatHead id={id} name={c.name} kind="customer" about={[c.company, c.phone && `+${c.phone}`].filter(Boolean).join(", ")}>
          <span className="hidden sm:block"><StagePill stage={c.stage} /></span>
          <PinButton id={id} />
          {me.role !== "service" && me.parts.includes("ai") && <button type="button" aria-label={t("Read inquiry")} title={t("Read inquiry")} onClick={() => setPanel("inquiry")} className={quiet}><MagnifyingGlass size={20} aria-hidden="true" /></button>}
          {me.role !== "service" && me.parts.includes("quotes") && <button type="button" aria-label={t("Send document")} title={t("Send document")} onClick={() => setPanel("document")} className={quiet}><FilePdf size={20} aria-hidden="true" /></button>}
          <button type="button" aria-label={t("Details")} onClick={() => setPanel("details")} className={`${quiet} xl:hidden`}><IdentificationCard size={20} aria-hidden="true" /><span className="hidden sm:inline">{t("Details")}</span></button>
        </ChatHead>
        {!c.owner_id && me.role !== "service" && (
          <div className="flex items-center justify-between gap-3 border-b border-line bg-review-tint px-4 py-2"><p className="font-medium text-review">{t("Nobody looks after this customer yet.")}</p><button type="button" disabled={chat.busy} onClick={() => chat.act(async () => { await api(`customers/${id}/claim`, "POST"); relist(); })} className={soft}><HandGrabbing size={20} aria-hidden="true" />{t("Take this chat")}</button></div>
        )}
        {!data ? <div className="flex-1 bg-cloth"><Loading /></div> : (
          <Messages key={String(chat.fresh)} unread={chat.unread} busy={chat.busy} onTask={(l) => chat.makeTask(l, id)} lines={data.messages.map((m) => ({
            id: m.id, at: m.at, mine: m.direction === "out", from: m.direction === "out" ? (m.sender ?? "out") : "in", who: m.sender ?? (m.direction === "out" ? t("Automatic") : null), kind: m.kind, body: m.body, files: m.files, error: m.error,
            ticks: m.direction === "out" && <Ticks m={m} />,
          }))} />
        )}
        {data && <footer className="space-y-2 bg-cloth px-2 pb-2 lg:px-6 lg:pb-4">
          <Problem>{chat.problem && t(chat.problem)}</Problem>
          {closes ? (
            <>
              <p className="px-3 text-sm text-ink-soft">{t("Free replies until {time}", { time: isToday(closes) ? clock(closes) : `${dayOf(closes)}, ${clock(closes)}` })}</p>
              <ChatBar key={typed} id={id} busy={chat.busy} voice={["audio/ogg;codecs=opus", "audio/mp4;codecs=mp4a.40.2"]} placeholder={t("WhatsApp message to {name}", { name: c.name })} onSend={(text) => chat.act(() => api(`customers/${id}/messages`, "POST", { text }))} onFile={file} onVoice={file} />
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper p-4"><p className="max-w-[52ch]">{t("WhatsApp allows free replies for 24 hours after a customer writes. Send an approved template to restart this chat.")}</p><button type="button" onClick={() => setPanel("template")} className={primary}>{t("Choose template")}</button></div>
          )}
        </footer>}
        {panel === "details" && <Dialog title={t("Customer details")} onClose={() => setPanel(null)}>{details}</Dialog>}
        {panel === "inquiry" && <InquiryDialog id={id} onClose={() => setPanel(null)} onAsk={closes ? (text) => { drafts.set(id, [drafts.get(id), text].filter(Boolean).join("\n")); setTyped(typed + 1); setPanel(null); } : undefined} />}
        {panel === "document" && <SendDocument customer={id} onClose={() => setPanel(null)} onSent={mutate} />}
        {panel === "template" && <Dialog title={t("Send a template")} onClose={() => setPanel(null)}><Templates id={id} onSent={() => { setPanel(null); mutate(); }} /></Dialog>}
      </section>
      <aside aria-label={t("Customer details")} className="hidden w-80 shrink-0 overflow-y-auto border-l border-line bg-paper p-5 xl:block"><h2 className="mb-3 text-lg font-semibold">{t("Customer details")}</h2>{details}</aside>
    </>
  );
}

function Templates({ id, onSent }: { id: string; onSent: () => void }) {
  const t = useT();
  const { data, error } = useApi<{ name: string; language: string; body: string; media: Media | null }[]>("whatsapp/templates/ready");
  const [pick, setPick] = useState(0);
  const [params, setParams] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  if (error) return <Problem>{t(error.message)}</Problem>;
  if (!data) return <Loading />;
  if (!data.length) return <p>{t("No approved templates yet. An admin can make one in Settings.")}</p>;
  const chosen = data[pick];
  const holes = Math.max(0, ...[...chosen.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => +m[1]));
  const values = Array.from({ length: holes }, (_, i) => params[i] ?? "");
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    const body = { ...chosen, params: values };
    const form = new FormData();
    if (file) { form.set("file", file); form.set("data", JSON.stringify(body)); }
    try { await (chosen.media ? api(`customers/${id}/template-file`, "POST", form) : api(`customers/${id}/template`, "POST", body)); onSent(); } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={send} className="space-y-4">
      <Field label={t("Template")}><select value={pick} onChange={(e) => { setPick(+e.target.value); setParams([]); setFile(null); }} className={field}>{data.map((x, i) => <option key={x.name + x.language} value={i}>{x.name} ({x.language})</option>)}</select></Field>
      {chosen.media && <MediaInput key={pick} media={chosen.media} onPick={setFile} />}
      {values.map((v, i) => <Field key={i} label={t("Value for {n}", { n: `{{${i + 1}}}` })}><input required value={v} onChange={(e) => setParams(values.map((x, j) => (j === i ? e.target.value : x)))} className={field} /></Field>)}
      <p className="rounded-label bg-thread-tint p-4 text-lg whitespace-pre-wrap">{chosen.body.replace(/\{\{(\d+)\}\}/g, (hole, n) => values[n - 1] || hole)}</p>
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={state.busy} className={`${primary} w-full`}>{t(state.busy ? "Sending" : "Send template")}</button>
    </form>
  );
}
