"use client";

import Link from "next/link";
import { useState } from "react";
import { api, useApi, useMe } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees, sources } from "@/lib/money";
import { Avatar, field, PageHead } from "../crm/parts";
import { act, card, Empty, Ready } from "./bits";
import { Downloads } from "./documents";

type Person = { id: string; name: string; company: string };
type Report = { sources: { source: string; people: number | null; won: number | null; orders: number; spent: number }[]; groups: Record<string, Person[]>; lost: { reason: string; n: number }[] };
const groups = [["quoted", "Quoted, never ordered"], ["quiet", "No message in 60 days"], ["buyers", "Bought before"], ["unknown", "Source missing"]] as const;

export function Marketing() {
  const t = useT();
  const chats = useMe()?.role === "admin"; // marketing has no customer chats
  const report = useApi<Report>("marketing");
  const [group, setGroup] = useState<string>("quoted");
  return (
    <>
      <PageHead title={t("Marketing")}><Downloads report="marketing" /></PageHead>
      <Ready from={report}>{(r) => {
        const most = Math.max(1, ...r.sources.map((s) => s.orders));
        return <div className="mx-auto max-w-5xl space-y-6 p-4 lg:p-6">
          <section className={card}><h2 className="px-4 pt-4 text-lg font-semibold sm:px-5">{t("Where your orders come from")}</h2>
            {r.sources.length ? <div className="overflow-x-auto p-4 sm:p-5"><table className="w-full min-w-150 text-left"><thead className="text-ink-soft"><tr>{["Source", "Accepted orders", "Customers", "Won", "Spent"].map((h, i) => <th key={h} scope="col" className={`pb-2 font-medium ${i > 1 ? "text-right" : ""}`}>{t(h)}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{r.sources.map((s) => <tr key={s.source}><th scope="row" className="py-3 pr-4 font-semibold">{t(s.source || "Not recorded")}</th><td className="w-1/2 py-3"><span className="flex items-center gap-3"><span aria-hidden="true" className="h-4 rounded-r-[4px] bg-thread" style={{ width: `${(s.orders / most) * 60}%` }} /><span className="type-data">{rupees(s.orders)}</span></span></td><td className="type-data py-3 text-right">{s.people ?? 0}</td><td className="type-data py-3 text-right">{s.won ?? 0}</td><td className="type-data py-3 text-right">{rupees(s.spent)}</td></tr>)}</tbody></table></div> : <Empty>{t("Add a customer to start.")}</Empty>}
            <p className="px-4 pb-4 text-ink-soft sm:px-5">{t("Spent comes from marketing bills in Money.")}</p></section>
          <section className={card}><div className="flex gap-2 overflow-x-auto p-4 sm:p-5">{groups.map(([k, l]) => <button key={k} type="button" aria-pressed={k === group} onClick={() => setGroup(k)} className="min-h-11 shrink-0 rounded-full border border-line px-4 font-medium aria-pressed:border-thread aria-pressed:bg-thread-tint aria-pressed:text-thread-deep">{t(l)} <span className="type-data">{r.groups[k].length}</span></button>)}</div>
            {r.groups[group].length ? <ul className="divide-y divide-line border-t border-line">{r.groups[group].map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"><Avatar name={p.name} />{chats ? <Link href={`/inbox?c=${p.id}`} transitionTypes={["nav-forward"]} className="min-w-0 flex-1 hover:underline"><strong className="block truncate font-semibold">{p.name}</strong><span className="block truncate text-ink-soft">{p.company}</span></Link> : <span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{p.name}</strong><span className="block truncate text-ink-soft">{p.company}</span></span>}
              {group === "unknown" && <select aria-label={`${t("Source")}: ${p.name}`} value="" onChange={(e) => act(() => api(`customers/${p.id}/billing`, "PATCH", { source: e.target.value }).then(() => report.mutate()), "Source saved", t)} className={`${field} w-auto!`}><option value="">{t("Choose a source")}</option>{sources.map((s) => <option key={s} value={s}>{t(s)}</option>)}</select>}</li>)}</ul> : <Empty>{t("No one in this group.")}</Empty>}</section>
          {r.lost.length > 0 && <section className={`${card} p-4 sm:p-5`}><h2 className="text-lg font-semibold">{t("Why orders were lost")}</h2><ul className="mt-2 divide-y divide-line">{r.lost.map((l) => <li key={l.reason} className="flex justify-between gap-4 py-2"><span>{l.reason}</span><span className="type-data font-semibold">{l.n}</span></li>)}</ul></section>}
        </div>;
      }}</Ready>
    </>
  );
}
