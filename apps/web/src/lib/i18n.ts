import { useSyncExternalStore } from "react";

const KEY = "language";
const listeners = new Set<() => void>();

export const languages = { en: "English", hi: "हिन्दी", gu: "ગુજરાતી" } as const;
export type Lang = keyof typeof languages;
export type T = (text: string, values?: Record<string, string | number>) => string;

let books: typeof import("./i18n-book.ts").books | undefined;
let loading: Promise<void> | undefined;
/** Fetches the translations once. Until they arrive, text shows in English. A failed fetch is tried again next time. */
export const loadBooks = () =>
  (loading ??= import("./i18n-book.ts").then((m) => { books = m.books; listeners.forEach((l) => l()); }, () => { loading = undefined; }));

export const translate = (lang: Lang, text: string, values: Record<string, string | number> = {}) =>
  ((lang !== "en" && books?.[lang].get(text)) || text).replace(/\{(\w+)\}/g, (hole, k) => String(values[k] ?? hole));

export function currentLang(): Lang {
  if (typeof window === "undefined") return "en";
  const lang = savedLang();
  return lang === "en" || books ? lang : "en";
}
function savedLang(): Lang {
  const saved = localStorage.getItem(KEY);
  return saved === "hi" || saved === "gu" ? saved : "en";
}
if (typeof window !== "undefined" && savedLang() !== "en") void loadBooks();
export function setLang(lang: Lang) {
  localStorage.setItem(KEY, lang);
  if (lang !== "en" && !books) void loadBooks();
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const useLang = () => useSyncExternalStore(subscribe, currentLang, () => "en" as Lang);
/** Text is looked up by its English wording. Anything untranslated shows in English. */
export function useT(): T {
  const lang = useLang();
  return (text, values) => translate(lang, text, values);
}
