"use client";

import { useRef, useState } from "react";
import { PaperPlaneRight, Paperclip, X } from "@phosphor-icons/react";
import { snippet, type Quote } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { drafts } from "@/lib/keep";
import { Avatar, Recorder, round } from "./parts";

/** The rounded message bar. The microphone turns into Send as soon as there is text. Drafts are kept on this device. */
export function ChatBar({ id, busy, voice, placeholder, people = [], quote, onQuoteDone, onSend, onFile, onVoice }: {
  id: string; busy: boolean; voice: string[]; placeholder: string; people?: string[]; quote?: Quote | null; onQuoteDone?: () => void;
  onSend: (text: string) => Promise<boolean>; onFile: (file: File) => void; onVoice: (file: File) => void;
}) {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => drafts.get(id));
  const [asking, setAsking] = useState<string | null>(null); // what follows the @ being typed
  const [pick, setPick] = useState(0);
  const write = (v: string) => { drafts.set(id, v); setText(v); };
  const found = asking === null ? [] : people.filter((p) => p.toLowerCase().startsWith(asking.toLowerCase())).slice(0, 5);
  const look = (el: HTMLTextAreaElement) => {
    setAsking(people.length ? (/(?:^|\s)@([^@\n]{0,30})$/.exec(el.value.slice(0, el.selectionStart))?.[1] ?? null) : null);
    setPick(0);
  };
  const mention = (name: string) => {
    const at = box.current!.selectionStart;
    const start = text.slice(0, at).lastIndexOf("@");
    write(`${text.slice(0, start)}@${name} ${text.slice(at)}`);
    setAsking(null);
    box.current!.focus();
  };
  const send = async () => {
    const words = text;
    if (!words.trim() || busy) return;
    write("");
    setAsking(null);
    if (await onSend(words)) return;
    // Not sent: give the words back, unless something new was typed meanwhile.
    if (!box.current) drafts.set(id, words);
    else if (!box.current.value) write(words);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (found.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setPick((pick + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); mention(found[pick]); return; }
      if (e.key === "Escape") { setAsking(null); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };
  const sendButton = <button type="button" aria-label={t("Send")} onClick={send} disabled={busy || !text.trim()} className={`${round} bg-thread text-white hover:bg-thread-deep`}><PaperPlaneRight size={22} weight="fill" /></button>;

  return (
    <div className="relative">
      {found.length > 0 && (
        <ul aria-label={t("Mention someone")} className="absolute bottom-full left-0 z-10 mb-2 w-72 max-w-full overflow-hidden rounded-xl border border-line bg-paper py-1 shadow-xl">
          {found.map((p, i) => <li key={p}><button type="button" aria-current={i === pick} onMouseDown={(e) => e.preventDefault()} onClick={() => mention(p)} className="flex min-h-11 w-full items-center gap-3 px-3 text-left font-medium hover:bg-cloth aria-[current=true]:bg-cloth"><Avatar name={p} small />{p}</button></li>)}
        </ul>
      )}
      <div className="group/bar rounded-[1.6rem] bg-paper p-1 shadow-[0_0_0_1px_#8b94a3] focus-within:shadow-[0_0_0_2px_var(--color-thread)]">
        {quote && (
          <div className="m-1 mb-0 flex items-start gap-2 rounded-t-2xl rounded-b-md border-l-4 border-thread bg-cloth py-1.5 pr-1 pl-3">
            <p className="min-w-0 flex-1"><strong className="block text-sm font-semibold text-thread-deep">{quote.sender}</strong><span className="block truncate text-ink-soft">{t(snippet(quote.kind, quote.body))}</span></p>
            <button type="button" aria-label={t("Cancel reply")} onClick={onQuoteDone} className="grid size-9 place-items-center"><X size={18} /></button>
          </div>
        )}
        <div className="flex items-end gap-1">
          <label title={t("Attach")} className={`${round} cursor-pointer text-ink-soft group-has-data-recording/bar:hidden hover:bg-cloth hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-thread`}><Paperclip size={22} aria-hidden="true" /><span className="sr-only">{t("Attach")}</span><input type="file" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} /></label>
          <textarea ref={box} aria-label={t("Message")} rows={1} value={text} maxLength={4096} placeholder={placeholder} onChange={(e) => { write(e.target.value); look(e.target); }} onBlur={() => setAsking(null)} onKeyDown={keys} className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-lg leading-snug outline-none group-has-data-recording/bar:hidden" />
          {text.trim() ? sendButton : <Recorder bar types={voice} disabled={busy} onDone={onVoice} fallback={sendButton} />}
        </div>
      </div>
    </div>
  );
}
