import { useSyncExternalStore } from "react";
import { factoryRows } from "./i18n-factory.ts";
import { floorRows } from "./i18n-floor.ts";
import { templateRows } from "./i18n-templates.ts";
import { rows as general } from "./i18n-text.ts";

export const rows = [...general, ...templateRows, ...factoryRows, ...floorRows];

export const languages = { en: "English", hi: "हिन्दी", gu: "ગુજરાતી" } as const;
export type Lang = keyof typeof languages;
export type T = (text: string, values?: Record<string, string | number>) => string;

const books = { hi: new Map(rows.map((r) => [r[0], r[1]])), gu: new Map(rows.map((r) => [r[0], r[2]])) };

export const translate = (lang: Lang, text: string, values: Record<string, string | number> = {}) =>
  ((lang !== "en" && books[lang].get(text)) || text).replace(/\{(\w+)\}/g, (hole, k) => String(values[k] ?? hole));

const KEY = "language";
const listeners = new Set<() => void>();
export function currentLang(): Lang {
  if (typeof window === "undefined") return "en";
  const saved = localStorage.getItem(KEY);
  return saved === "hi" || saved === "gu" ? saved : "en";
}
export function setLang(lang: Lang) {
  localStorage.setItem(KEY, lang);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const useLang = () => useSyncExternalStore(subscribe, currentLang, () => "en" as Lang);
/** Text is looked up by its English wording. Anything untranslated shows in English. */
export function useT(): T {
  const lang = useLang();
  return (text, values) => translate(lang, text, values);
}
