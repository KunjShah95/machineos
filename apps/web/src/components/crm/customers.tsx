"use client";

import Link from "next/link";
import { useState, useDeferredValue } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MicrosoftExcelLogo, Plus } from "@phosphor-icons/react";
import { customerStages, useApi, useMe, when, type Customer } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { useKept } from "@/lib/keep";
import { Empty } from "../business/bits";
import { NewCustomer } from "./customer-form";
import { Avatar, Dialog, Loading, PageHead, primary, Problem, quiet, SearchField, StagePill, useStageName } from "./parts";
import { ImportCustomers } from "./setup";
import { Shortcuts } from "./side";

export function Customers() {
  const t = useT();
  const stageName = useStageName();
  const router = useRouter();
  const adding = useSearchParams().has("add");
  const [q, setQ] = useKept("customers:q", "");
  const [stage, setStage] = useKept("customers:stage", "");
  const { data, error } = useApi<Customer[]>(`customers?q=${encodeURIComponent(useDeferredValue(q))}`, 15000);
  const me = useMe();
  const [importing, setImporting] = useState(false);
  const sells = !!me && ["admin", "sales"].includes(me.role); // service staff see who their customers are, not the sale
  const rows = data?.filter((c) => !sells || !stage || c.stage === stage);
  const counts = new Map<string, number>();
  if (sells) for (const customer of data ?? []) {
    if (customer.stage) counts.set(customer.stage, (counts.get(customer.stage) ?? 0) + 1);
  }
  return (
    <>
      <PageHead title={t("Customers")}>{sells && <div className="flex gap-2"><button type="button" onClick={() => setImporting(true)} className={`${quiet} max-sm:hidden`}><MicrosoftExcelLogo size={20} aria-hidden="true" />{t("Import from Excel")}</button><Link href="/customers?add=1" className={primary}><Plus size={20} aria-hidden="true" />{t("Add customer")}</Link></div>}</PageHead>
      <div className="mx-4 mt-4 space-y-4 lg:mx-6 lg:mt-6">
        <div className="flex items-center gap-3">
          <SearchField value={q} onChange={setQ} label={t("Search customers")} className="min-w-0 max-w-md flex-1" />
        </div>
        {sells && <div role="group" aria-label={t("Stage")} className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          {["", ...Object.keys(customerStages)].map((key) => {
            const count = key ? counts.get(key) ?? 0 : data?.length ?? 0;
            return (
              <button key={key} type="button" aria-pressed={stage === key} onClick={() => setStage(key && stage === key ? "" : key)}
                className="group flex min-w-0 flex-col justify-between rounded-xl border border-line bg-paper p-3 text-left shadow-xs transition-colors hover:border-thread/50 aria-pressed:border-thread aria-pressed:bg-thread aria-pressed:text-white max-sm:first:col-span-3 max-sm:first:flex-row max-sm:first:items-center">
                <span className="w-full truncate text-sm font-medium text-ink-soft group-aria-pressed:text-white">{key ? stageName(key) : t("All stages")}</span>
                <span className="type-data text-xl font-semibold tracking-tight">{data ? count : "?"}</span>
                <span aria-hidden="true" className="mt-2 h-1 w-full overflow-hidden rounded-full bg-cloth-deep group-aria-pressed:bg-white/25 max-sm:hidden">
                  <span className="block h-full rounded-full bg-thread group-aria-pressed:bg-white" style={{ width: (100 * count / (data?.length || 1)) + "%" }} />
                </span>
              </button>
            );
          })}
        </div>}
      </div>
      <div className="px-4 lg:hidden"><Shortcuts /></div>
      {error && <div className="p-5 lg:px-8"><Problem>{t(error.message)}</Problem></div>}
      {!rows ? !error && <Loading /> : (
        <div className="m-4 overflow-hidden rounded-2xl border border-line bg-paper shadow-[0_1px_2px_rgb(18_22_31/0.04)] lg:mx-6">
          <div aria-hidden="true" className="hidden grid-cols-[2fr_1.2fr_1fr_1fr_1fr] gap-x-6 border-b border-line bg-cloth/60 px-4 py-3 text-sm font-medium text-ink-soft lg:grid">
            {["Customer", "Phone", "City", "Owner"].map(label => <span key={label}>{t(label)}</span>)}
            <span className="text-right">{t(sells ? "Stage" : "Last message")}</span>
          </div>
          <ul>
          {rows.map((c) => (
            <li key={c.id} className="border-t border-line first:border-t-0">
              <Link href={`/inbox?c=${c.id}`} transitionTypes={["nav-back"]} className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 lg:gap-x-6 px-4 py-3 transition-colors hover:bg-thread-tint/40 focus-visible:-outline-offset-2 lg:grid-cols-[2fr_1.2fr_1fr_1fr_1fr]">
                <span className="flex min-w-0 items-center gap-3"><Avatar name={c.name} /><span className="min-w-0"><strong className="block truncate text-base font-semibold">{c.name}</strong><span className="block truncate text-ink-soft">{c.company}</span></span></span>
                <span className="max-w-[36vw] truncate text-right lg:order-last"><StagePill stage={c.stage} /><span className="type-data mt-1 block text-sm text-ink-soft">{c.last_message_at && when(c.last_message_at)}</span></span>
                <span className="type-data hidden truncate lg:block">{c.phone ? `+${c.phone}` : t(c.wa_user_id ? "Username only" : "Not added")}</span>
                <span className="hidden truncate lg:block">{c.city}</span><span className="hidden truncate lg:block">{c.owner}</span>
              </Link>
            </li>
          ))}
          {!rows.length && <li><Empty>{t(q || (sells && stage) ? "No customer matches this search." : !sells ? "Customers from your tasks will appear here." : "No customers yet. Anyone who messages your WhatsApp number is added here.")}</Empty></li>}
          </ul>
        </div>
      )}
      {importing && <Dialog title={t("Import from Excel")} onClose={() => setImporting(false)}><ImportCustomers onDone={() => setImporting(false)} /></Dialog>}
      {adding && sells && <Dialog title={t("Add customer")} onClose={() => router.replace("/customers")}><NewCustomer onSaved={(id) => router.replace(`/inbox?c=${id}`)} /></Dialog>}
    </>
  );
}
