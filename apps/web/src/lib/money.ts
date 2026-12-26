/** Quote and invoice maths, shared by the server and the screens. All money is whole paise. */
export type Line = { product_id: string | null; name: string; hsn: string; qty: number; price: number; gst_pct: number; discount_pct: number; cost?: number };
export type Mode = "intra" | "inter" | "export";

export const lineTaxable = (l: Line) => Math.round((l.qty * l.price * (100 - l.discount_pct)) / 100);
/** Always even, so CGST and SGST are equal halves and the total is the same within a state or across states. */
export const lineGst = (l: Line, exporting: boolean) => (exporting ? 0 : 2 * Math.round((lineTaxable(l) * l.gst_pct) / 200));

export function totals(lines: Line[], exporting: boolean) {
  const sum = (f: (l: Line) => number) => lines.reduce((n, l) => n + f(l), 0);
  const taxable = sum(lineTaxable);
  const gst = sum((l) => lineGst(l, exporting));
  return { taxable, gst, total: taxable + gst, cost: sum((l) => l.qty * (l.cost ?? 0)) };
}
/** With a lowest margin set, a line without a known cost can't be shown to meet it. */
export const belowMargin = (lines: Line[], min: number) => {
  if (!min) return false;
  const { taxable, cost } = totals(lines, true);
  return lines.some((l) => !l.cost) || (taxable - cost) * 100 < taxable * min;
};
export const financialYear = (day: string) => {
  const y = Number(day.slice(2, 4)) - (Number(day.slice(5, 7)) < 4 ? 1 : 0);
  return `${y}-${y + 1}`;
};

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const rupees = (paise: number) => inr.format(paise / 100);
const ones = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(" ");
const tens = "- - Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");
const words = (n: number): string => {
  if (n < 20) return ones[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ` ${ones[n % 10]}` : "");
  const [size, name] = ([[1e7, "Crore"], [1e5, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const).find(([s]) => n >= s)!;
  return `${words(Math.floor(n / size))} ${name}${n % size ? ` ${words(n % size)}` : ""}`;
};
/** 123450 paise is "Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only". */
export const inWords = (paise: number) => `Rupees ${words(Math.floor(paise / 100))}${paise % 100 ? ` and ${words(paise % 100)} Paise` : ""} Only`;
export const toPaise = (text: string) => Math.round(Number(text.replace(/[₹,\s]/g, "")) * 100);

export const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;
export const states: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};
export const payMethods = ["UPI", "Net banking", "NEFT", "RTGS", "IMPS", "Card", "Cheque", "Demand draft", "Cash"] as const;
export const sources = ["WhatsApp", "IndiaMART", "Website", "Exhibition", "Referral", "Other"];
