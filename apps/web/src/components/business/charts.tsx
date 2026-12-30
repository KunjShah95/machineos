"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { useT } from "@/lib/i18n";
import { card } from "./bits";

/** Chart colours follow the CRM palette, so a graph reads as part of the same page. */
export const tones = {
  thread: "var(--color-thread)",
  ok: "var(--color-ok)",
  review: "var(--color-review)",
  block: "var(--color-block)",
  quiet: "#c3cad5",
} as const;
export type Tone = keyof typeof tones;

export type Datum = { label: string; value: number; tone?: Tone; note?: string };

// The chart library is big, so it loads after the page. Each plot sits in a box of fixed height, so nothing moves when it arrives.
const ColumnsPlot = dynamic(() => import("./charts-plot").then((m) => m.ColumnsPlot), { ssr: false });
const RowsPlot = dynamic(() => import("./charts-plot").then((m) => m.RowsPlot), { ssr: false });
const RingPlot = dynamic(() => import("./charts-plot").then((m) => m.RingPlot), { ssr: false });

/** The chart follows the card's width. A hidden list gives the same values to screen readers. */
export function ChartCard({ title, note, children, className = "" }: { title: string; note?: string; children: ReactNode; className?: string }) {
  const t = useT();
  return (
    <section className={`${card} min-w-0 p-4 sm:p-5 ${className}`}>
      <h2 className="text-lg font-semibold tracking-tight">{t(title)}</h2>
      {note && <p className="mt-0.5 text-[0.95rem] text-ink-soft">{t(note)}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** A list for screen readers, since the chart itself is hidden from them. */
function Values({ data, format }: { data: Datum[]; format: (v: number) => string }) {
  return <ul className="sr-only">{data.map((d) => <li key={d.label}>{d.label}: {format(d.value)}{d.note ? `, ${d.note}` : ""}</li>)}</ul>;
}

/** Shortens a long label so it fits beside a bar. */
export const shorten = (text: string, max = 18) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Vertical bars: one value for each label, in the order you pass them. */
export function Columns({ data, format = String, height = 200 }: { data: Datum[]; format?: (v: number) => string; height?: number }) {
  if (!data.length) return null;
  return (
    <>
      <div aria-hidden="true" style={{ height }}>
        <ColumnsPlot data={data} format={format} />
      </div>
      <Values data={data} format={format} />
    </>
  );
}

/** Horizontal bars: good for names and long labels, which read left to right. */
export function Rows({ data, format = String, labelWidth = 132 }: { data: Datum[]; format?: (v: number) => string; labelWidth?: number }) {
  if (!data.length) return null;
  const height = Math.max(88, data.length * 38 + 8);
  return (
    <>
      <div aria-hidden="true" style={{ height }}>
        <RowsPlot data={data} format={format} labelWidth={labelWidth} />
      </div>
      <Values data={data} format={format} />
    </>
  );
}

/** A ring with the parts and their share below it. Zero parts stay out of the ring. */
export function Donut({ data, format = String, center }: { data: Datum[]; format?: (v: number) => string; center?: string }) {
  const t = useT();
  const shown = data.filter((d) => d.value > 0);
  const total = shown.reduce((n, d) => n + d.value, 0);
  if (!shown.length) return null;
  // Parts without a set tone take turns through the thread blues and greys.
  const shades = [tones.thread, "#7e97ea", tones.quiet, "var(--color-thread-deep)", "#5b7be0", "#9aa5b8"];
  const fill = new Map(shown.map((d, i) => [d, d.tone ? tones[d.tone] : shades[i % shades.length]]));
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-7">
      <div aria-hidden="true" className="relative mx-auto h-40 w-40 shrink-0">
        <RingPlot data={shown} format={format} colors={shown.map((d) => fill.get(d)!)} />
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <span><strong className="type-data block text-2xl font-semibold">{format(total)}</strong><span className="block text-xs text-ink-soft">{center ? t(center) : t("Total")}</span></span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2">
        {data.map((d) => (
          <li key={d.label} className="flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: fill.get(d) ?? "var(--color-cloth-deep)" }} /><span className="min-w-0 truncate">{d.label}</span></span>
            <span className="type-data shrink-0 text-right font-semibold">{format(d.value)}{d.value > 0 && <span className="ml-1.5 text-sm font-normal text-ink-soft">{Math.round((d.value / total) * 100)}%</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
