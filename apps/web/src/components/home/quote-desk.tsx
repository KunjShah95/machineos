"use client";

import { useState } from "react";
import { calculateQuote, formatINR } from "@/lib/quote";
import { Status } from "../ui";

const sample = { unitPrice: 18400000, unitCost: 13800000, installPrice: 650000, installCost: 400000, gstPct: 18, minMarginPct: 18 };

export function QuoteDesk() {
  const [qty, setQty] = useState(5);
  const [discountPct, setDiscount] = useState(4);
  const [destination, setDestination] = useState<"domestic" | "export">("domestic");
  const [installation, setInstallation] = useState(true);
  const q = calculateQuote({ ...sample, qty, discountPct, destination, installation });
  const blocked = q.status === "blocked";

  const lines: [string, string][] = [
    [`${qty} machines at ${formatINR(sample.unitPrice)}`, formatINR(q.goods)],
    [`Discount ${discountPct}%`, `-${formatINR(q.discount)}`],
    ["Installation and training", installation ? formatINR(q.installation) : "Not included"],
    [destination === "export" ? "GST, zero-rated export" : "GST at 18%", formatINR(q.gst)],
  ];

  return (
    <section className="bg-cloth-deep">
      <div className="shell py-24 lg:py-32">
        <h2 className="type-line lg:whitespace-nowrap">Your price book sets every number, and too much discount stops the quote.</h2>

        <div className="mt-12 grid items-start gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
          <div className="space-y-8">
            <label className="block">
              <span className="flex justify-between font-semibold">Machines <output className="type-data text-xl">{qty}</output></span>
              <input type="range" min={1} max={20} value={qty} onChange={(e) => setQty(+e.target.value)} className="mt-2 h-8 w-full" />
            </label>
            <label className="block">
              <span className="flex justify-between font-semibold">Discount <output className="type-data text-xl">{discountPct}%</output></span>
              <input type="range" min={0} max={20} value={discountPct} onChange={(e) => setDiscount(+e.target.value)} className="mt-2 h-8 w-full" />
            </label>
            <fieldset>
              <legend className="font-semibold">Customer is in</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(["domestic", "export"] as const).map((d) => (
                  <label key={d} className="flex min-h-12 cursor-pointer items-center justify-center rounded-label border border-line bg-paper font-medium has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-thread">
                    <input type="radio" name="destination" className="sr-only" checked={destination === d} onChange={() => setDestination(d)} />
                    {d === "domestic" ? "India" : "Overseas"}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
              <input type="checkbox" checked={installation} onChange={(e) => setInstallation(e.target.checked)} className="size-5 accent-thread" />
              Include installation and training
            </label>
          </div>

          <div className="label-shadow relative rounded-label bg-paper p-6 sm:p-10">
            <dl className="space-y-3">
              {lines.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-6">
                  <dt className="text-ink-soft">{k}</dt>
                  <dd className="type-data text-xl font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t-2 border-ink pt-5">
              <span className="type-sub">Total</span>
              <span className={`type-data text-[clamp(2.4rem,5vw,4rem)] leading-none font-semibold transition-colors ${blocked ? "text-ink-soft line-through decoration-block decoration-4" : ""}`}>{formatINR(q.total)}</span>
            </div>
            <div aria-live="polite" className="mt-6 min-h-24 sm:min-h-18">
              <Status kind={blocked ? "block" : "ok"}>{blocked ? "Blocked" : "Ready for approval"}</Status>
              <p className="mt-2">
                {blocked
                  ? `Margin is ${q.marginPct.toFixed(1)}%, below the ${sample.minMarginPct}% floor. Add back ${formatINR(q.shortfall)}, or ask the owner to override with a reason.`
                  : `Margin is ${q.marginPct.toFixed(1)}%. The floor for this machine is ${sample.minMarginPct}%.`}
              </p>
            </div>
            <p className="mt-4 text-base text-ink-soft">Sample prices. Yours load from your own price book.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
