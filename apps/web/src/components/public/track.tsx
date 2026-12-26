"use client";

import { useSearchParams } from "next/navigation";
import { Check } from "@phosphor-icons/react";
import { dueDay, when } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { isOpen, orderStages, stageNames, type OrderStage } from "@/lib/orders";
import { card } from "../business/bits";
import { Loading, Problem } from "../crm/parts";
import { LanguagePicker } from "../crm/language";
import { usePublic } from "./use-public";

type Tracked = { company: string; number: string; stage: OrderStage; stage_at: string; promised_on: string | null; transporter: string; lr_no: string; items: { name: string; qty: number }[] };

export function Track() {
  const t = useT();
  const lang = useLang();
  const { data: o, error } = usePublic<Tracked>(`track?t=${encodeURIComponent(useSearchParams().get("t") ?? "")}`);
  if (error) return <Problem>{t(error)}</Problem>;
  if (!o) return <Loading />;
  const at = orderStages.indexOf(o.stage);
  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-4"><div><p className="text-ink-soft">{o.company}</p><h1 className="text-2xl font-semibold tracking-tight">{t("Order")} {o.number}</h1></div><div className="w-32 shrink-0"><LanguagePicker /></div></header>
      <section className={`${card} p-5`}>
        <p className="text-xl font-semibold">{stageNames[o.stage][lang]}</p>
        <p className="mt-1 text-ink-soft">{t("Updated {time}", { time: when(o.stage_at) })}{o.promised_on && isOpen(o.stage) && `. ${t("Expected by {day}", { day: dueDay(o.promised_on) })}`}</p>
        {o.stage === "dispatched" && (o.transporter || o.lr_no) && <p className="mt-2">{[o.transporter, o.lr_no && `LR ${o.lr_no}`].filter(Boolean).join(", ")}</p>}
        <ol className="mt-5 space-y-3">{orderStages.map((s, i) => (
          <li key={s} aria-current={i === at ? "step" : undefined} className={`flex items-center gap-3 ${i > at ? "text-ink-soft" : "font-medium"}`}>
            <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full ${i < at ? "bg-ok text-white" : i === at ? "bg-thread text-white" : "border border-line bg-white"}`}>{i < at ? <Check size={16} weight="bold" /> : i === at ? <span className="size-2.5 rounded-full bg-white" /> : null}</span>{stageNames[s][lang]}
          </li>))}</ol>
      </section>
      <section className={`${card} p-5`}><h2 className="font-semibold">{t("What you ordered")}</h2><ul className="mt-2 space-y-1">{o.items.map((l, i) => <li key={i} className="flex justify-between gap-4"><span>{l.name}</span><span className="type-data">{l.qty}</span></li>)}</ul></section>
    </div>
  );
}
