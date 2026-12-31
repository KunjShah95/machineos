/** Quote and invoice maths, shared by the server and the screens. All money is whole paise. */
export type Line = { product_id: string | null; name: string; hsn: string; qty: number; price: number; gst_pct: number; discount_pct: number; cost?: number; unit?: string; about?: string };
/** Freight, packing and the like. Taxed like a line, but never made, loaded or counted in the margin. */
export type Charge = { name: string; amount: number; gst_pct: number; hsn: string };
export type ShipTo = { name: string; address: string; city: string; state_code: string; gstin: string; phone: string };
export type Mode = "intra" | "inter" | "export";

export const lineTaxable = (l: Line) => Math.round((l.qty * l.price * (100 - l.discount_pct)) / 100);
/** Always even, so CGST and SGST are equal halves and the total is the same within a state or across states. */
export const lineGst = (l: Line, exporting: boolean) => (exporting ? 0 : 2 * Math.round((lineTaxable(l) * l.gst_pct) / 200));

/** Charges as lines, so tax, HSN totals and credit notes treat both the same way. */
export const withCharges = (d: { lines: Line[]; charges?: Charge[] }): Line[] => [...d.lines, ...(d.charges ?? []).map((c) => ({ product_id: null, name: c.name, hsn: c.hsn, qty: 1, price: c.amount, gst_pct: c.gst_pct, discount_pct: 0, unit: "" }))];
/** With `round`, the total goes to the nearest rupee and the difference is shown on the document. */
export function totals(lines: Line[], exporting: boolean, charges: Charge[] = [], round = false) {
  const all = withCharges({ lines, charges }), sum = (f: (l: Line) => number) => all.reduce((n, l) => n + f(l), 0);
  const taxable = sum(lineTaxable), gst = sum((l) => lineGst(l, exporting));
  const round_off = round ? Math.round((taxable + gst) / 100) * 100 - taxable - gst : 0;
  return { taxable, gst, round_off, total: taxable + gst + round_off, cost: Math.round(sum((l) => l.qty * (l.cost ?? 0))) };
}
/** Price of one before GST, when the price tag includes it. Kept finer than a paisa, so 500 pieces still add up to the price tag. */
export const beforeGst = (withGst: number, pct: number) => Math.round((withGst * 100 * 1e4) / (100 + pct)) / 1e4;
/**
 * The state that decides the type of GST. A registered buyer: their own state, even when goods go elsewhere on their word (IGST Act, section 10(1)(b)).
 * Anyone else: where the goods are delivered (section 10(1)(ca), CBIC circular 209/3/2024). With no address at all, the seller's state.
 */
export const placeOfSupply = (seller: { state_code: string }, buyer: { gstin: string; state_code: string }, ship: ShipTo | null) =>
  (buyer.gstin ? buyer.state_code : ship?.state_code || buyer.state_code) || seller.state_code;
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
/** Units on a document, with the code GST returns use for each. */
export const units: Record<string, string> = { Nos: "NOS", Pcs: "PCS", Set: "SET", Pair: "PRS", Kg: "KGS", Tonne: "TON", Metre: "MTR", "Sq ft": "SQF", "Sq metre": "SQM", Litre: "LTR", Box: "BOX", Bag: "BAG", Roll: "ROL", Packet: "PAC", Dozen: "DOZ", Hour: "OTH", Job: "OTH" };
export const chargeNames = ["Freight", "Packing", "Installation", "Insurance", "Loading"];
export const channels = ["Counter", "Phone", "WhatsApp", "Website", "Amazon", "Flipkart", "Meesho", "Exhibition", "Other"] as const;
export const payMethods = ["UPI", "Net banking", "NEFT", "RTGS", "IMPS", "Card", "Cheque", "Demand draft", "Cash"] as const;
export const sources = ["WhatsApp", "IndiaMART", "Website", "Exhibition", "Referral", "Other"];
