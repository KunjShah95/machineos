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
import { Avatar, Dialog, field, Loading, PageHead, primary, Problem, quiet, SearchField, StagePill, useStageName } from "./parts";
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
  return (
    <>
      <PageHead title={t("Customers")}>{sells && <div className="flex gap-2"><button type="button" onClick={() => setImporting(true)} className={`${quiet} max-sm:hidden`}><MicrosoftExcelLogo size={20} aria-hidden="true" />{t("Import from Excel")}</button><Link href="/customers?add=1" className={primary}><Plus size={20} aria-hidden="true" />{t("Add customer")}</Link></div>}</PageHead>
      <div className="flex flex-wrap gap-3 px-4 pt-4 lg:px-6 lg:pt-6">
        <SearchField value={q} onChange={setQ} label={t("Search customers")} className="min-w-0 max-w-md flex-1" />
        {sells && <select aria-label={t("Stage")} value={stage} onChange={(e) => setStage(e.target.value)} className={`${field} min-h-11! w-auto! py-2!`}><option value="">{t("All stages")}</option>{Object.keys(customerStages).map((k) => <option key={k} value={k}>{stageName(k)}</option>)}</select>}
      </div>
      <div className="px-4 lg:hidden"><Shortcuts /></div>
      {error && <div className="p-5 lg:px-8"><Problem>{t(error.message)}</Problem></div>}
      {!rows ? !error && <Loading /> : (
        <ul className="m-4 overflow-hidden rounded-2xl border border-line bg-paper shadow-[0_1px_2px_rgb(18_22_31/0.04)] lg:mx-6">
          {rows.map((c) => (
            <li key={c.id} className="border-t border-line first:border-t-0">
              <Link href={`/inbox?c=${c.id}`} transitionTypes={["nav-back"]} className="grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-6 px-4 py-3 hover:bg-cloth lg:grid-cols-[2fr_1.2fr_1fr_1fr_1fr]">
                <span className="flex min-w-0 items-center gap-3"><Avatar name={c.name} /><span className="min-w-0"><strong className="block truncate text-lg font-semibold">{c.name}</strong><span className="block truncate text-ink-soft">{c.company}</span></span></span>
                <span className="text-right lg:order-last"><StagePill stage={c.stage} /><span className="type-data mt-1 block text-ink-soft">{c.last_message_at && when(c.last_message_at)}</span></span>
                <span className="type-data hidden lg:block">{c.phone ? `+${c.phone}` : t(c.wa_user_id ? "Username only" : "Not added")}</span>
                <span className="hidden lg:block">{c.city}</span><span className="hidden lg:block">{c.owner}</span>
              </Link>
            </li>
          ))}
          {!rows.length && <li><Empty>{t(q || (sells && stage) ? "No customer matches this search." : !sells ? "Customers from your tasks will appear here." : "No customers yet. Anyone who messages your WhatsApp number is added here.")}</Empty></li>}
        </ul>
      )}
      {importing && <Dialog title={t("Import from Excel")} onClose={() => setImporting(false)}><ImportCustomers onDone={() => setImporting(false)} /></Dialog>}
      {adding && sells && <Dialog title={t("Add customer")} onClose={() => router.replace("/customers")}><NewCustomer onSaved={(id) => router.replace(`/inbox?c=${id}`)} /></Dialog>}
    </>
  );
}
