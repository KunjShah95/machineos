import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "./crm";

/** State that survives moving between pages, until the tab reloads or the user signs out. */
const kept = new Map<string, unknown>();
export const setKept = (key: string, value: unknown) => { kept.set(key, value); };
export function useKept<V>(key: string, initial: V) {
  const [value, set] = useState<V>(() => (kept.has(key) ? (kept.get(key) as V) : initial));
  return [value, (v: V) => { kept.set(key, v); set(v); }] as const;
}

/** Puts a scroll area back where it was whenever `key` or `ready` changes. */
export function useKeptScroll<E extends HTMLElement>(key: string, ready: unknown) {
  const ref = useRef<E>(null);
  useLayoutEffect(() => { if (ref.current) ref.current.scrollTop = (kept.get(`scroll:${key}`) as number) ?? 0; }, [key, ready]);
  const onScroll = (e: React.UIEvent<E>) => { if (e.currentTarget.offsetParent) kept.set(`scroll:${key}`, e.currentTarget.scrollTop); };
  return [ref, onScroll] as const;
}

/** Unsent text, kept on this device until it is sent. Cleared on sign out. */
export const drafts = {
  get: (id: string) => (typeof window === "undefined" ? "" : localStorage.getItem(`draft:${id}`)) ?? "",
  set: (id: string, text: string) => (text ? localStorage.setItem(`draft:${id}`, text) : localStorage.removeItem(`draft:${id}`)),
  clear: () => Object.keys(localStorage).filter((k) => k.startsWith("draft:")).forEach((k) => localStorage.removeItem(k)),
};

export type SaveState = "idle" | "saving" | "saved" | { error: string };

/** Collects field changes and PATCHes them after a short pause, one request at a time. Unsaved changes survive an error. */
export function useAutosave(path: string, onSaved: () => void) {
  const [state, setState] = useState<SaveState>("idle");
  const box = useRef<{ pending: Record<string, unknown>; timer?: ReturnType<typeof setTimeout>; running?: Promise<boolean> }>({ pending: {} });
  const done = useRef(onSaved);
  useEffect(() => { done.current = onSaved; });

  const flush = useCallback(async (): Promise<boolean> => {
    const b = box.current;
    clearTimeout(b.timer);
    if (b.running) await b.running;
    if (!Object.keys(b.pending).length) return true;
    const sending = b.pending;
    b.pending = {};
    setState("saving");
    b.running = api(path, "PATCH", sending).then(
      () => { setState("saved"); done.current(); return true; },
      (e: Error) => { b.pending = { ...sending, ...b.pending }; setState({ error: e.message }); return false; },
    );
    const ok = await b.running;
    b.running = undefined;
    return ok;
  }, [path]);

  const queue = (changes: Record<string, unknown>) => {
    const b = box.current;
    Object.assign(b.pending, changes);
    clearTimeout(b.timer);
    b.timer = setTimeout(flush, 600);
  };
  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, [flush]);
  return { state, queue, flush };
}
