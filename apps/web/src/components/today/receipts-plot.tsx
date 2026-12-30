"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { about, type MoneyNow } from "./data";

const date = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Money received each day, for the dark card on Today. */
export function ReceiptsPlot({ days }: { days: MoneyNow["days"] }) {
  const t = useT();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={days} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
        <defs><linearGradient id="receipts" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#568cff" stopOpacity=".6" /><stop offset="1" stopColor="#3968ff" stopOpacity=".01" /></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="#ffffff20" strokeDasharray="4 5" />
        <XAxis dataKey="day" tickFormatter={date} tickLine={false} axisLine={false} stroke="#b5c2dc" minTickGap={15} tickMargin={10} />
        <YAxis tickFormatter={about} width={50} tickLine={false} axisLine={false} stroke="#b5c2dc" tickCount={4} />
        <Tooltip labelFormatter={(v) => date(String(v))} formatter={(v) => [rupees(Number(v)), t("Money received")]} contentStyle={{ background: "#10182a", border: "1px solid #374667", borderRadius: 12 }} itemStyle={{ color: "white" }} />
        <Area type="monotone" dataKey="amount" stroke="#80adff" strokeWidth={3} fill="url(#receipts)" isAnimationActive={false} activeDot={{ r: 5 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
