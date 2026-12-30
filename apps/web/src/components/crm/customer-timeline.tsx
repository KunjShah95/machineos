"use client";

import Link from "next/link";
import { useState } from "react";
import { dayOf, useApi, type Message } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { Loading, Problem } from "./parts";

type Event = { id: string; kind: string; label: string; at: string; amount: number | null };
const routes: Record<string, string> = { Task: "/tasks?t=", Machine: "/machines?m=", Quotation: "/quotes?q=" };

export function CustomerTimeline({ id, messages }: { id: string; messages: Message[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const { data, error } = useApi<Event[]>(open ? `customers/${id}/timeline` : null, 30000);
  const entries = [...(data ?? []), ...messages.map((m) => ({
    id: m.id, kind: "Messages", at: m.at, amount: null,
    label: (m.direction === "in" ? "↙ " : "↗ ") + (m.body || m.kind),
  }))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const shown = entries.filter((e) => !filter || filter === e.kind);

  return <details className="mb-5 rounded-xl border border-line bg-paper" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer px-3 py-3 font-semibold">{t("Customer timeline")}</summary>
    {open && <div className="px-3 pb-3">
      <Problem>{error && t(error.message)}</Problem>
      {!data && !error && <Loading />}
      <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t("Filter")} className="mb-3 min-h-10 w-full rounded-lg bg-cloth px-2">
        <option value="">{t("All")}</option>
        {[...new Set(entries.map((e) => e.kind))].map((kind) => <option key={kind} value={kind}>{t(kind)}</option>)}
      </select>
      <ol className="max-h-80 overflow-y-auto overscroll-contain pl-2">
        {shown.map((e) => <li key={e.kind + e.id} className="relative border-l border-line pb-4 pl-4">
          <span className="absolute top-1.5 -left-1 size-2 rounded-full bg-thread" />
          <div className="flex flex-wrap justify-between gap-1 text-sm text-ink-soft"><span>{t(e.kind)}</span><time dateTime={e.at}>{dayOf(e.at)}</time></div>
          {routes[e.kind] ? <Link className="font-medium wrap-anywhere text-thread-deep hover:underline" href={routes[e.kind] + e.id}>{e.label}</Link> : <p className="line-clamp-3 wrap-anywhere">{e.label}</p>}
          {e.amount !== null && <p className="type-data font-semibold">{rupees(e.amount)}</p>}
        </li>)}
      </ol>
      {data && !shown.length && <p>{t("Nothing here.")}</p>}
    </div>}
  </details>;
}
