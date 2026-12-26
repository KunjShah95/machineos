"use client";

import { languages, setLang, useLang, useT, type Lang } from "@/lib/i18n";
import { field } from "./parts";

export function LanguagePicker() {
  const t = useT();
  return (
    <select aria-label={t("Language")} value={useLang()} onChange={(e) => setLang(e.target.value as Lang)} className={field}>
      {Object.entries(languages).map(([k, l]) => <option key={k} value={k} lang={k}>{l}</option>)}
    </select>
  );
}
