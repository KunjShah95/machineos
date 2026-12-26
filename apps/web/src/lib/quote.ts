/**
 * Sample quotation maths for the marketing page. Same rules as the planned
 * `core/quotation.py`, which stays the source of truth for real quotations.
 * All money is integer paise.
 */
export type QuoteInput = {
  qty: number;
  unitPrice: number;
  unitCost: number;
  discountPct: number;
  destination: "domestic" | "export";
  installation: boolean;
  installPrice: number;
  installCost: number;
  gstPct: number;
  minMarginPct: number;
};

export type QuoteResult = {
  goods: number;
  discount: number;
  installation: number;
  taxable: number;
  gst: number;
  total: number;
  marginPct: number;
  status: "ok" | "blocked";
  /** Paise the taxable value must rise by to reach the minimum margin. */
  shortfall: number;
};

export function calculateQuote(q: QuoteInput): QuoteResult {
  const goods = q.qty * q.unitPrice;
  const discount = Math.round((goods * q.discountPct) / 100);
  const installation = q.installation ? q.qty * q.installPrice : 0;
  const taxable = goods - discount + installation;
  const cost = q.qty * (q.unitCost + (q.installation ? q.installCost : 0));
  const gst = q.destination === "export" ? 0 : Math.round((taxable * q.gstPct) / 100);
  const marginPct = taxable > 0 ? ((taxable - cost) / taxable) * 100 : 0;
  const floor = Math.ceil(cost / (1 - q.minMarginPct / 100));
  const shortfall = Math.max(0, floor - taxable);
  return {
    goods, discount, installation, taxable, gst,
    total: taxable + gst,
    marginPct,
    status: shortfall > 0 ? "blocked" : "ok",
    shortfall,
  };
}

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0,
});
export const formatINR = (paise: number) => rupees.format(paise / 100);
