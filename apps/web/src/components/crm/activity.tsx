"use client";

import { useState } from "react";
import { activities, fieldNames, type Activity } from "@/lib/activity";
import { api, customerStages, roles, useApi, useMe, when, type Member } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { card, Empty } from "../business/bits";
import { field, Loading, PageHead, Problem, quiet } from "./parts";

export function ActivityLog() {
  const t = useT();
  const me = useMe();
  const admin = me?.role === "admin";
  const { data: team } = useApi<Member[]>(admin ? "team" : null);
  const [person, setPerson] = useState("");
  const first = useApi<Activity[]>(admin ? `activity?person=${person}` : null);
  const [more, setMore] = useState<{ rows: Activity[]; end?: boolean; error?: string }>({ rows: [] });
  if (!me) return <Loading />;
  if (!admin) return <p className="p-8 text-lg">{t("Only an admin can do this.")}</p>;
  const rows = [...(first.data ?? []), ...more.rows.filter((r) => !first.data?.some((f) => f.id === r.id))];
  const older = async () => {
    try { const next = await api<Activity[]>(`activity?person=${person}&before=${rows.at(-1)!.id}`); setMore({ rows: [...more.rows, ...next], end: next.length < 50 }); } catch (e) { setMore({ ...more, error: (e as Error).message }); }
  };
  const show = (key: string, v: string | number | boolean | null) => ["amount", "price"].includes(key) && typeof v === "number" ? rupees(v)
    : typeof v === "boolean" ? t(v ? "Yes" : "No") : v === null ? "-" : key === "role" ? t(roles[v as keyof typeof roles] ?? String(v)) : key === "stage" && String(v) in customerStages ? t(customerStages[v]) : String(v).replaceAll("_", " ");
  const detail = ({ details: d }: Activity) => {
    const values = d.values ?? {}, names = new Set([...Object.keys(values), ...(d.fields ?? [])]);
    return [...names].filter((k) => k in fieldNames).map((k) => k in values ? `${t(fieldNames[k])}: ${show(k, values[k])}` : t(fieldNames[k])).join(", ");
  };
  return <>
    <PageHead title={t("Activity log")} />
    <div className="max-w-4xl space-y-4 p-4 lg:p-6">
      <p className="text-ink-soft">{t("Who changed what. Nobody can edit or delete this list.")}</p>
      <select aria-label={t("Person")} value={person} onChange={(e) => { setPerson(e.target.value); setMore({ rows: [] }); }} className={`${field} max-w-xs`}><option value="">{t("Everyone")}</option>{team?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
      <Problem>{(first.error || more.error) && t(first.error?.message ?? more.error ?? "")}</Problem>
      {!first.data ? !first.error && <Loading /> : rows.length ? <ul className={`${card} divide-y divide-line px-4 sm:px-5`}>{rows.map((a) => (
        <li key={a.id} className="flex flex-wrap justify-between gap-x-4 py-3">
          <span className="min-w-0"><strong className="font-semibold">{a.action === "support/open" ? a.subject : a.who}</strong> {t(activities[a.action]?.[0] ?? a.action)}{a.subject && a.action !== "support/open" && <>: <span className="font-medium">{a.subject}</span></>}<span className="block break-words text-ink-soft">{detail(a)}</span></span>
          <time dateTime={a.at} className="type-data text-ink-soft">{when(a.at)}</time>
        </li>))}</ul> : <div className={card}><Empty>{t("Nothing here yet.")}</Empty></div>}
      {rows.length >= 50 && !more.end && <button type="button" onClick={older} className={quiet}>{t("Show older")}</button>}
    </div>
  </>;
}
