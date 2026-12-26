import { useApi, useView } from "@/lib/crm";
import type { Notice } from "@/lib/notices";
import type { OrderStage } from "@/lib/orders";

export type OrdersNow = {
  stages: { stage: OrderStage; n: number; late: number }[]; steps: { name: string; n: number }[]; finished: number; loading: number;
  next: { id: string; number: string; stage: OrderStage; promised_on: string | null; customer: string; city: string; cards: number; done: number }[];
};
export type MoneyNow = { days: { day: string; amount: number }[]; owed: { late: number; later: number; late_n: number; n: number }; bills: { due: number; n: number } };
export type SalesNow = { month: number; before: number; n: number; open: { n: number; total: number; ending: number; waiting: { id: string; number: string; total: number; valid_until: string; customer: string }[] } };
export type MachineDue = { id: string; serial: string; model: string; due: string; customer: string | null; city: string | null };
export type Now = { done: number; todo: Notice[]; orders: OrdersNow | null; money: MoneyNow | null; sales: SalesNow | null; machines: MachineDue[] | null };

export function useNow() {
  const { view, canSwitch } = useView();
  return useApi<Now>(view ? (canSwitch ? `today?view=${view}` : "today") : null, 20000);
}
const short = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
/** ₹4.2L and ₹1.5Cr, the way amounts are said aloud. */
export const about = (paise: number) => `₹${short.format(Math.round(paise / 100))}`;
