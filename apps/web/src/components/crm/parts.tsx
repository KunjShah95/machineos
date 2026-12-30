"use client";

import { useEffect, useLayoutEffect, useRef, useState, ViewTransition, type ReactNode } from "react";
import { FileText, MagnifyingGlass, Microphone, PaperPlaneRight, Stop, Trash, X } from "@phosphor-icons/react";
import { customerStages, useMe, type FileRef } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import type { SaveState } from "@/lib/keep";
import { menu } from "./menu";

export const field = "w-full rounded-label border border-[#aab3c2] bg-paper shadow-xs transition-[border-color,box-shadow] hover:border-ink-soft focus:ring-4 focus:ring-thread/10 min-h-[2.875rem] px-3 py-2.5 text-base focus:border-thread focus:outline-2 focus:outline-offset-0 focus:outline-thread";
export const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-label bg-thread px-4 text-base font-semibold text-white shadow-[0_1px_2px_rgb(18_22_31/0.2)] transition-[background-color,transform] duration-150 hover:bg-thread-deep active:scale-[0.98] disabled:opacity-55";
export const soft = "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-label bg-thread-tint px-4 text-base font-semibold text-thread-deep transition-[background-color,color,transform] duration-150 hover:bg-thread hover:text-white active:scale-[0.98] disabled:opacity-55";
export const quiet = "inline-flex min-h-11 items-center justify-center gap-2 rounded-label border border-line bg-paper px-4 text-base font-medium transition-[background-color,transform] duration-150 hover:bg-cloth active:scale-[0.98] disabled:opacity-55";

const tints = ["bg-[#e4e9fd] text-[#24389c]", "bg-[#ddf0e8] text-[#17553c]", "bg-[#fbe9d3] text-[#7a4508]", "bg-[#f7e0e6] text-[#86203f]", "bg-[#dcedf5] text-[#17506b]", "bg-[#ebe6f5] text-[#4f3a86]"];
/** Two initials for Latin names; one for Gujarati and Hindi, where a letter with its vowel sign is already wide. */
export function Avatar({ name, small }: { name: string; small?: boolean }) {
  const parts = new Intl.Segmenter();
  const letters = name.trim().split(/\s+/).slice(0, /^[\u0000-\u024f]*$/.test(name) ? 2 : 1).map((w) => [...parts.segment(w)][0]?.segment ?? "").join("").toUpperCase();
  const tint = tints[[...name].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % tints.length];
  return <span aria-hidden="true" title={small ? name : undefined} className={`grid shrink-0 place-items-center rounded-full font-semibold ${tint} ${small ? "size-8 text-xs ring-2 ring-paper" : "size-10 text-[0.9375rem]"}`}>{letters}</span>;
}
const stageTints: Record<string, string> = {
  new: "bg-thread-tint text-thread-deep", qualified: "bg-[#dcedf5] text-[#17506b]", quoted: "bg-review-tint text-review",
  follow_up: "bg-[#ebe6f5] text-[#4f3a86]", won: "bg-ok-tint text-ok", lost: "bg-cloth-deep text-ink-soft",
};
/** A sales stage under the company's own name, or ours. */
export function useStageName() {
  const t = useT();
  const own = useMe()?.settings.stages;
  return (stage: string) => own?.[stage] || t(customerStages[stage]);
}
export function StagePill({ stage }: { stage: string | null }) {
  const name = useStageName();
  if (!stage) return null;
  return <span className={`inline-block rounded-full px-2.5 py-0.5 font-medium whitespace-nowrap ${stageTints[stage]}`}>{name(stage)}</span>;
}
export function Tabs({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [key: string, label: string, count?: number][] }) {
  return (
    <div className="no-bar inline-flex max-w-full overflow-x-auto max-sm:flex max-sm:flex-wrap max-sm:gap-1 rounded-label border border-line/70 bg-cloth p-1 align-top">
      {options.map(([key, label, count]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)} className="group/tab max-sm:flex-auto max-sm:whitespace-normal max-sm:px-2 max-sm:text-sm min-h-11 shrink-0 rounded-lg px-3.5 focus-visible:-outline-offset-2 text-[0.95rem] font-medium whitespace-nowrap text-ink-soft transition-[background-color,color,box-shadow] duration-150 hover:text-ink aria-pressed:bg-paper aria-pressed:text-thread-deep aria-pressed:shadow-[0_1px_2px_rgb(18_22_31/0.08)]">
          {label}{count !== undefined && <span className="type-data ml-2 inline-block min-w-5 rounded-md bg-cloth-deep px-1.5 text-xs leading-5 text-ink-soft group-aria-pressed/tab:bg-thread-tint group-aria-pressed/tab:text-thread-deep">{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, label, placeholder = label, className = "sm:w-64" }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; className?: string }) {
  const t = useT();
  return (
    <div className={`relative w-full ${className}`}>
      <MagnifyingGlass size={18} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-soft" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder={placeholder} className={`${field} min-h-11! py-2! pr-10! pl-10! [&::-webkit-search-cancel-button]:hidden`} />
      {value && <button type="button" aria-label={t("Clear search")} onClick={() => onChange("")} className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-[7px] text-ink-soft hover:bg-cloth hover:text-ink"><X size={16} aria-hidden="true" /></button>}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-base"><span className="mb-1 block font-medium text-ink-soft">{label}</span>{children}</label>;
}
export function Problem({ children }: { children?: ReactNode }) {
  return <div aria-live="polite">{children && <p className="rounded-label bg-block-tint px-4 py-2.5 text-base font-medium text-block">{children}</p>}</div>;
}
export function SaveNote({ save }: { save: { state: SaveState; flush: () => void } }) {
  const t = useT();
  if (typeof save.state === "object") return <div className="flex flex-wrap items-center gap-3"><Problem>{t(save.state.error)}</Problem><button type="button" onClick={save.flush} className={quiet}>{t("Try again")}</button></div>;
  return <p role="status" className="text-ink-soft">{t(save.state === "saving" ? "Saving" : save.state === "saved" ? "Saved" : "Changes save by themselves")}</p>;
}
/** A main page also says what it is for, so nobody has to remember. */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  const t = useT();
  const page = menu.find((p) => t(p.label) === title);
  const Icon = page?.icon;
  return (
    <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur-md lg:px-6 lg:py-4">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && <span className="hidden size-11 shrink-0 place-items-center rounded-xl bg-thread-tint text-thread sm:grid"><Icon size={24} weight="duotone" aria-hidden="true" /></span>}
        <div>
          <h1 className="text-2xl leading-tight font-semibold tracking-[-.035em] text-ink sm:text-[1.7rem]">{title}</h1>
          {page && <p className="mt-0.5 hidden max-w-[60ch] text-sm leading-snug text-ink-soft md:block">{t(page.about)}</p>}
        </div>
      </div>
      {children}
    </header>
  );
}
export function Loading() {
  const bone = "animate-pulse rounded-label bg-cloth-deep";
  return <div role="status" aria-label="Loading" className="divide-y divide-line p-4 lg:p-6">{[46, 34, 52, 40].map((w) => <div key={w} className="flex items-center justify-between gap-6 py-4"><div className="min-w-0 flex-1 space-y-2"><div className={`${bone} h-5`} style={{ width: `${w}%` }} /><div className={`${bone} h-4`} style={{ width: `${w * 0.6}%` }} /></div><div className={`${bone} h-6 w-20`} /></div>)}</div>;
}

/** With `morph`, the dialog grows out of the element that shares that transition name. */
export function Dialog({ title, onClose, morph, children, layout }: { layout?: "drawer" | "create"; title: string; onClose: () => void; morph?: string; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  // Layout effect, so the open dialog is part of the page transition's "after" picture.
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    // Next keeps the page you left, hidden. A dialog left open there would block every click on the new page.
    return () => { dialog?.close(); before?.focus?.(); };
  }, []);
  const panel = <div className={layout ? "flex max-h-[inherit] flex-col overflow-hidden [&_label]:min-w-0 [&_label>span]:text-current" : "bg-paper p-6 sm:p-8"}>
      <div className={layout ? "flex items-center justify-between gap-4 px-5 py-2 sm:px-7" : "mb-5 flex items-center justify-between gap-4"}>
        <h2 className={layout === "drawer" ? "text-sm font-semibold uppercase tracking-wide text-ink-soft" : "text-2xl font-semibold tracking-tight"}>{title}</h2>
        <button type="button" aria-label={t("Close")} onClick={onClose} className="grid size-11 place-items-center rounded-label hover:bg-cloth"><X size={22} /></button>
      </div>
      {children}
    </div>;
  return (
    <dialog ref={ref} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); onClose(); }} aria-label={title} className={layout === "drawer" ? "m-0 ml-auto h-dvh max-h-dvh w-[min(28rem,100vw)] max-w-full overflow-hidden bg-paper text-ink shadow-2xl backdrop:bg-ink/35 [&>div]:h-full" : layout === "create" ? "m-auto max-h-[94dvh] w-[min(36rem,96vw)] overflow-hidden rounded-xl bg-[#f4faf8] text-[#073d41] shadow-2xl backdrop:bg-ink/35" : "m-auto max-h-[92dvh] w-[min(40rem,94vw)] overflow-y-auto overscroll-contain rounded-2xl bg-paper text-ink shadow-2xl backdrop:bg-ink/35"}>
      {morph ? <ViewTransition name={morph} share="morph" default="none">{panel}</ViewTransition> : panel}
    </dialog>
  );
}

export function Attachment({ file }: { file: FileRef }) {
  const src = `/api/files/${file.id}`;
  if (file.mime.startsWith("image/")) {
    // eslint-disable-next-line @next/next/no-img-element -- private file behind the session cookie
    return <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={file.name} loading="lazy" className="max-h-56 rounded-label object-cover" /></a>;
  }
  if (file.mime.startsWith("audio/")) return <audio controls preload="none" src={src} aria-label={file.name} className="h-11 w-full min-w-56" />;
  if (file.mime.startsWith("video/")) return <video controls preload="none" src={src} aria-label={file.name} className="max-h-64 rounded-label" />;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-label border border-line bg-white px-3 text-base font-medium hover:border-thread">
      <FileText size={22} className="shrink-0 text-thread" aria-hidden="true" /><span className="truncate">{file.name}</span>
    </a>
  );
}

/** A small form that saves on submit and shows what went wrong. */
export function Saver({ submit, save, after, children }: { submit: string; save: (v: Record<string, string>) => Promise<unknown>; after: () => void; children: ReactNode }) {
  const t = useT();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  return (
    <form className="mt-6 space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      setState({ busy: true });
      try { await save(Object.fromEntries(new FormData(form)) as Record<string, string>); form.reset(); setState({}); after(); } catch (err) { setState({ error: (err as Error).message }); }
    }}>
      {children}
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={state.busy} className={primary}>{state.busy ? t("Saving") : submit}</button>
    </form>
  );
}

export const round = "grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,transform] duration-150 active:scale-95 disabled:opacity-55";

/**
 * Records from the microphone. `types` is in order of preference; if none is supported it shows `fallback`.
 * With `bar` it is the round button of a message bar, where a recording can be thrown away or sent.
 */
export function Recorder({ types, onDone, disabled, bar, fallback = null }: { types: string[]; onDone: (file: File) => void; disabled?: boolean; bar?: boolean; fallback?: ReactNode }) {
  const t = useT();
  const [type, setType] = useState<string>();
  const [seconds, setSeconds] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const live = useRef<{ rec: MediaRecorder; keep: boolean }>(null);
  const wanted = types.join();

  useEffect(() => {
    const id = setTimeout(() => setType(typeof MediaRecorder === "undefined" ? undefined : wanted.split(",").find((t) => MediaRecorder.isTypeSupported(t))));
    return () => clearTimeout(id);
  }, [wanted]);
  const active = seconds !== null;
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setSeconds((s) => (s ?? 0) + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
  useEffect(() => () => { if (live.current?.rec.state === "recording") { live.current.keep = false; live.current.rec.stop(); } }, []);

  if (!type) return fallback;
  const start = async () => {
    setProblem("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream, { mimeType: type });
      const chunks: Blob[] = [];
      live.current = { rec, keep: true };
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setSeconds(null);
        const mime = type.split(";")[0];
        if (live.current?.keep) onDone(new File(chunks, `Voice note.${mime.split("/")[1]}`, { type: mime }));
      };
      rec.start();
      setSeconds(0);
    } catch {
      setProblem("Allow microphone access in your browser to record.");
    }
  };
  const time = `${Math.floor((seconds ?? 0) / 60)}:${String((seconds ?? 0) % 60).padStart(2, "0")}`;
  const stop = (keep: boolean) => { if (live.current?.rec.state === "recording") { live.current.keep = keep; live.current.rec.stop(); } };
  if (bar) {
    return active ? (
      <span data-recording className="flex flex-1 items-center gap-2">
        <button type="button" aria-label={t("Delete recording")} onClick={() => stop(false)} className={`${round} text-ink-soft hover:text-block`}><Trash size={22} /></button>
        <span className="type-data flex flex-1 items-center gap-2 text-lg"><span aria-hidden="true" className="size-2.5 animate-pulse rounded-full bg-block" />{time}</span>
        <button type="button" aria-label={t("Send")} onClick={() => stop(true)} className={`${round} bg-thread text-white hover:bg-thread-deep`}><PaperPlaneRight size={22} weight="fill" /></button>
      </span>
    ) : (
      <>
        {problem && <span role="alert" className="max-w-40 text-sm text-block">{t(problem)}</span>}
        <button type="button" disabled={disabled} aria-label={t("Record voice")} title={t("Record voice")} onClick={start} className={`${round} bg-thread text-white hover:bg-thread-deep`}><Microphone size={22} weight="fill" /></button>
      </>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={disabled} onClick={active ? () => live.current?.rec.stop() : start} className={active ? `${primary} bg-block! type-data` : quiet}>
        {active ? <><Stop size={20} weight="fill" aria-hidden="true" />{t("Stop")} {time}</> : <><Microphone size={20} aria-hidden="true" />{t("Record voice")}</>}
      </button>
      {problem && <span role="alert" className="text-base text-block">{t(problem)}</span>}
    </span>
  );
}
