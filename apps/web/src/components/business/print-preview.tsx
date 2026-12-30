"use client";

import feedback from "../feedback.module.css";

import { useEffect, useState } from "react";
import { CheckCircle, CircleNotch, DownloadSimple, FilePdf, Printer } from "@phosphor-icons/react";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { Dialog, primary, quiet } from "../crm/parts";
import styles from "./printer.module.css";

export type Summary = {
  kind: "Quotation" | "Invoice" | "Proforma invoice";
  customer: string;
  reference: string;
  total: number;
  taxable?: number;
  gst?: number;
  round_off?: number;
  cancelled?: boolean;
};

export function PrintPreview({ path, summary, close, converting }: { converting?: boolean; path: string; summary: Summary; close: () => void }) {
  const t = useT();
  const [attempt, retry] = useState(0);
  return <Dialog title={t(summary.kind)} onClose={close}>
    {converting && <div className={`${feedback.flip} mb-4 text-center text-thread-deep`}>
      <span aria-hidden="true">{t("Quotation")}</span><span>{t("Invoice")} &middot; {summary.reference}</span>
    </div>}
    <PrintJob key={path + attempt} path={path} summary={summary} retry={() => retry(attempt + 1)} />
  </Dialog>;
}

function PrintJob({ path, summary: s, retry }: { path: string; summary: Summary; retry: () => void }) {
  const t = useT();
  const [pdf, setPdf] = useState<{ url: string; name: string }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    async function generate() {
      const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) throw Error();
      const blob = await response.blob();
      if (await blob.slice(0, 5).text() !== "%PDF-") throw Error();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      const name = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] || "document.pdf";
      setPdf({ url, name });
    }
    generate().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [path]);

  const rows: [string, number | undefined][] = [["Taxable amount", s.taxable], ["GST", s.gst], ["Round off", s.round_off || undefined]];
  return <>
    <div className="mx-auto max-w-sm">
      <div className="relative rounded-2xl bg-gradient-to-b from-[#393734] to-[#242321] p-3 pb-2 text-white shadow-lg ring-1 ring-black/30">
        <div className="mb-2 flex items-center justify-between px-1 text-sm text-stone-300"><Printer size={20} />{t(s.kind)}</div>
        <div className="rounded-lg bg-[#191817] p-3 shadow-inner">
          <div className="flex flex-wrap justify-between gap-2"><strong className="min-w-0 wrap-anywhere">{s.customer}</strong><span className="type-data">{rupees(s.total)}</span></div>
          <div role="status" className="mt-3 flex items-center gap-2 text-sm text-stone-200">
            {failed ? t("Could not load PDF") : pdf ? <><CheckCircle weight="fill" className="text-emerald-400" size={18} />{t("PDF ready")}</> : <><CircleNotch className="motion-safe:animate-spin" size={18} />{t("Generating PDF")}</>}
          </div>
        </div>
        <div className="mx-1 mt-2 h-2 rounded-full bg-black shadow-[0_1px_0_#ffffff30]" />
      </div>
      <div className="relative mx-auto -mt-3 w-[86%] overflow-hidden px-2 pb-5">
        {pdf && <div className={styles.paper}>
          <p className="text-center font-bold uppercase tracking-wide">{t(s.kind)}</p>
          <p className="mt-1 text-center text-xs wrap-anywhere">{s.reference}</p>
          {s.cancelled && <p className="text-center font-bold text-red-700">{t("Cancelled")}</p>}
          <p className="my-4 border-y border-dashed border-stone-300 py-3 wrap-anywhere">{s.customer}</p>
          {rows.map(([label, value]) => value !== undefined && <div key={label} className="flex flex-wrap justify-between gap-1 py-1"><span>{t(label)}</span><span>{rupees(value)}</span></div>)}
          <div className="mt-2 flex flex-wrap justify-between gap-1 border-t border-dashed border-stone-400 pt-3 text-base font-bold"><span>{t("Total")}</span>{rupees(s.total)}</div>
        </div>}
      </div>
    </div>
    <div className="flex flex-wrap justify-center gap-2">
      {failed && <button type="button" className={primary} onClick={retry}>{t("Try again")}</button>}
      {(pdf || failed) && <a className={quiet} href={pdf?.url ?? path} target="_blank" rel="noopener"><FilePdf size={20} />{t("Open PDF")}</a>}
      {pdf && <a className={primary} href={pdf.url} download={pdf.name}><DownloadSimple size={20} />{t("Download PDF")}</a>}
    </div>
  </>;
}
