"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n";
import { primary, quiet } from "./parts";

type Question = { text: string; yes: string; safe?: boolean; answer: (ok: boolean) => void };
let open: Question | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const show = (q: Question | null) => { open = q; listeners.forEach((l) => l()); };

/** Asks before something that is hard to take back. `yes` names the action. `safe` is for steps that remove nothing. */
export function ask(text: string, yes: string, safe?: boolean) {
  open?.answer(false);
  return new Promise<boolean>((answer) => show({ text, yes, safe, answer }));
}

/** Sits in the shell once. The browser's own box can't speak Hindi or Gujarati, and says OK instead of what will happen. */
export function Confirmer() {
  const q = useSyncExternalStore(subscribe, () => open, () => null);
  return q && <Box key={q.text} q={q} />;
}

function Box({ q }: { q: Question }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    return () => { dialog?.close(); before?.focus?.(); };
  }, []);
  const done = (ok: boolean) => { show(null); q.answer(ok); };
  return (
    <dialog ref={ref} role="alertdialog" aria-labelledby="confirm-text" onCancel={(e) => { e.preventDefault(); done(false); }} className="m-auto w-[min(27rem,92vw)] overscroll-contain rounded-2xl bg-paper p-6 text-ink shadow-2xl backdrop:bg-ink/35">
      <p id="confirm-text" className="text-lg font-medium text-pretty break-words">{q.text}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus onClick={() => done(false)} className={quiet}>{t("Go back")}</button>
        <button type="button" onClick={() => done(true)} className={`${primary} ${q.safe ? "" : "bg-block! hover:bg-[#871812]!"}`}>{q.yes}</button>
      </div>
    </dialog>
  );
}
