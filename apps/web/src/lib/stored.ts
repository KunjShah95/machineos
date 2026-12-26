import { useSyncExternalStore } from "react";

/** Small per-device settings in localStorage, shared by every component that reads the same key. */
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => { listeners.delete(l); window.removeEventListener("storage", l); };
};
const parse = <V,>(raw: string | null, initial: V): V => { try { return raw ? JSON.parse(raw) : initial; } catch { return initial; } };

export const readStored = <V,>(key: string, initial: V) => parse(localStorage.getItem(key), initial);
export function writeStored(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  listeners.forEach((l) => l());
}
export function useStored<V>(key: string, initial: V) {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key), () => null);
  return [parse(raw, initial), (v: V) => writeStored(key, v)] as const;
}
