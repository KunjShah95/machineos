"use client";

import { useEffect, useSyncExternalStore } from "react";
import { X } from "@phosphor-icons/react";
import { useT } from "@/lib/i18n";

type Note = { text: string; action?: { label: string; run: () => void } } | null;
let note: Note = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function toast(text: string, action?: { label: string; run: () => void }) {
  note = { text, action };
  listeners.forEach((l) => l());
}
const clear = () => { note = null; listeners.forEach((l) => l()); };

export function Toaster() {
  const t = useT();
  const now = useSyncExternalStore(subscribe, () => note, () => null);
  useEffect(() => {
    if (!now) return;
    const id = setTimeout(clear, 8000);
    return () => clearTimeout(id);
  }, [now]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 lg:bottom-6">
      {now && (
        <div className="pointer-events-auto flex min-h-13 items-center gap-2 rounded-label bg-ink py-1 pr-1 pl-5 text-lg text-white shadow-xl">
          <span>{now.text}</span>
          {now.action && <button type="button" onClick={() => { now.action?.run(); clear(); }} className="min-h-11 px-3 font-bold underline underline-offset-4">{now.action.label}</button>}
          <button type="button" aria-label={t("Close")} onClick={clear} className="grid size-11 place-items-center"><X size={18} /></button>
        </div>
      )}
    </div>
  );
}
