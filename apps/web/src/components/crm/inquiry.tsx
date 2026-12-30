"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, useApi } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { setKept } from "@/lib/keep";
import type { Product } from "../business/bits";
import { Dialog, field, Loading, primary, Problem, quiet } from "./parts";

type Inquiry = { items: { said: string; name: string; qty: number | null; product_id: string | null; product: string | null }[]; facts: { label: string; value: string; said: string }[]; ask: string };

/** Shows what the AI read next to the customer's own words. A person picks the items and prices in the quotation form. */
export function InquiryDialog({ id, onAsk, onClose }: { id: string; onAsk?: (text: string) => void; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const { data: products } = useApi<Product[]>("products");
  const [read, setRead] = useState<Inquiry>();
  const [error, setError] = useState("");
  const [ask, setAsk] = useState("");
  const [quantities, setQuantities] = useState<string[]>([]);
  const [use, setUse] = useState<boolean[]>([]);
  const asked = useRef(false); // each reading costs money, so it runs once per opening
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    api<Inquiry>(`customers/${id}/inquiry`, "POST").then((r) => { setRead(r); setQuantities(r.items.map((x) => x.qty ? String(x.qty) : "")); setAsk(r.ask); setUse(r.items.map(() => true)); }, (e) => setError(e.message));
  }, [id]);
  const quote = () => {
    if (!read) return;
    const lines = read.items.map((x, i) => ({ ...x, quantity: quantities[i] })).filter((_, i) => use[i]).map((x) => { const p = products?.find((y) => y.id === x.product_id); return { product_id: p?.id ?? null, name: p?.name ?? x.name, hsn: p?.hsn ?? "", qty: x.quantity, unit: p?.unit, about: p?.about, price: p ? String(p.price / 100) : "", gst: String(p?.gst_pct ?? 18), discount: "0" }; });
    setKept(`quote:${id}`, { lines, notes: read.facts.map((f) => `${t(f.label)}: ${f.value}`).join("\n") });
    onClose();
    router.push(`/quotes?q=new&c=${id}`, { transitionTypes: ["nav-forward"] });
  };
  return (
    <Dialog title={t("Read inquiry")} onClose={onClose}>
      {error ? <Problem>{t(error)}</Problem> : !read ? <><p role="status" className="text-ink-soft">{t("Reading the customer's messages")}</p><Loading /></> : <div className="space-y-6">
        <p className="rounded-label bg-review-tint px-3 py-2 text-review">{t("Read by AI. Check it against the customer's words before you use it.")}</p>
        <section><h3 className="font-semibold">{t("Items")}</h3>{read.items.length ? <ul className="mt-2 divide-y divide-line">{read.items.map((x, i) => { const product = products?.find((p) => p.id === x.product_id); return (
          <li key={i}><label className="flex cursor-pointer gap-3 py-3"><input type="checkbox" checked={use[i]} onChange={(e) => setUse(use.map((u, k) => (k === i ? e.target.checked : u)))} className="mt-1 size-5 shrink-0 accent-thread" />
            <span className="min-w-0 flex-1"><strong className="block font-semibold">{x.product ?? x.name}</strong><span className={x.product ? "text-ink-soft" : "text-review"}>{t(x.product ? "In your price list" : "Not in your price list")}, {x.qty ? `${t("Quantity")} ${x.qty}` : t("quantity not given")}</span>{x.said && <q className="mt-1 block text-ink-soft">{x.said}</q>}</span></label>
            {use[i] && <div className="mb-3 ml-8 flex flex-wrap items-center gap-3">
              <label className="text-sm">{t("Quantity")}<input type="number" min="0.001" step="0.001" value={quantities[i]} onChange={(e) => setQuantities(quantities.map((q, k) => k === i ? e.target.value : q))} className={`${field} ml-2 w-28!`} /></label>
              {product && <span className="type-data text-sm">{rupees(product.price)} / {product.unit || "Nos"} &middot; GST {product.gst_pct}%</span>}
            </div>}
          </li>); })}</ul> : <p className="mt-2 text-ink-soft">{t("No items found in the messages.")}</p>}</section>
        {read.facts.length > 0 && <dl className="space-y-2">{read.facts.map((f, i) => <div key={i}><dt className="text-sm text-ink-soft">{t(f.label)}</dt><dd className="font-medium">{f.value}</dd><dd><q className="text-ink-soft">{f.said}</q></dd></div>)}</dl>}
        <button type="button" disabled={!use.some(Boolean) || !products || quantities.some((q, i) => use[i] && !!q && Number(q) <= 0)} onClick={quote} className={`${primary} w-full`}>{t("Start a quotation with these")}</button>
        {ask && onAsk && <section className="border-t border-line pt-5"><h3 className="font-semibold">{t("Still missing")}</h3><textarea aria-label={t("Question for the customer")} rows={3} value={ask} onChange={(e) => setAsk(e.target.value)} className={`${field} mt-2`} /><button type="button" onClick={() => onAsk(ask)} className={`${quiet} mt-2`}>{t("Put it in the message box")}</button></section>}
      </div>}
    </Dialog>
  );
}
