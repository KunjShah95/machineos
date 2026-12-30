"use client";

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { tones, type Datum } from "./charts";

const tick = { fill: "var(--color-ink-soft)", fontSize: 12 };
type Plot = { data: Datum[]; format: (v: number) => string };

type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }>; format: (v: number) => string };
function Tip({ active, payload, format }: TipProps) {
  const d = payload?.[0]?.payload as Datum | undefined;
  if (!active || !d || typeof d.value !== "number") return null;
  return (
    <div className="rounded-label bg-ink px-3 py-2 text-sm text-white shadow-lg">
      <span className="block text-white/80">{d.label}</span>
      <strong className="type-data block text-base font-semibold">{format(d.value)}</strong>
      {d.note && <span className="block text-white/80">{d.note}</span>}
    </div>
  );
}
const tip = (format: (v: number) => string) => {
  function ChartTip(p: { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> }) {
    return <Tip active={p.active} payload={p.payload} format={format} />;
  }
  return ChartTip;
};

export function ColumnsPlot({ data, format }: Plot) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--color-line)" }} tick={tick} interval={0} />
        <YAxis hide domain={[0, "auto"]} />
        <Tooltip cursor={{ fill: "var(--color-cloth)", opacity: 0.7 }} content={tip(format) as never} isAnimationActive={false} />
        <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false}>
          {data.map((d) => <Cell key={d.label} fill={tones[d.tone ?? "thread"]} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RowsPlot({ data, format, labelWidth }: Plot & { labelWidth: number }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barCategoryGap={9}>
        <CartesianGrid horizontal={false} stroke="var(--color-line)" strokeDasharray="3 3" />
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="label" width={labelWidth} tickLine={false} axisLine={false} tick={tick} />
        <Tooltip cursor={{ fill: "var(--color-cloth)", opacity: 0.7 }} content={tip(format) as never} isAnimationActive={false} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
          {data.map((d) => <Cell key={d.label} fill={tones[d.tone ?? "thread"]} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RingPlot({ data, format, colors }: Plot & { colors: string[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="label" innerRadius="64%" outerRadius="94%" paddingAngle={2} strokeWidth={0} startAngle={90} endAngle={-270} isAnimationActive={false}>
          {data.map((d, i) => <Cell key={d.label} fill={colors[i]} />)}
        </Pie>
        <Tooltip content={tip(format) as never} isAnimationActive={false} />
      </PieChart>
    </ResponsiveContainer>
  );
}
