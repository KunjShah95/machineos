/** Parts of the app a company can switch on or off. Customers, chats, tasks, team and settings are always there. */
export type Part = "quotes" | "money" | "reminders" | "marketing" | "attendance" | "orders" | "service" | "stock" | "ai";
export const parts: Record<Part, { label: string; about: string; needs?: Part }> = {
  quotes: { label: "Quotations", about: "Price list, quotations and price approval" },
  money: { label: "Money", about: "Invoices, credit notes, direct sales, payments, bills and GST reports", needs: "quotes" },
  reminders: { label: "Reminders", about: "Payment reminders and quotation follow-ups on WhatsApp", needs: "quotes" },
  marketing: { label: "Marketing", about: "Where orders come from, and lists of customers to contact" },
  attendance: { label: "Attendance", about: "Who came to work, leave and overtime" },
  orders: { label: "Orders", about: "Purchase order check, job cards with QR codes, loading by scanning and order updates for customers", needs: "quotes" },
  service: { label: "Machines", about: "Machines at customers, QR service requests and service dates" },
  stock: { label: "Stock", about: "Raw material and finished goods, what open orders need, and orders to suppliers", needs: "quotes" },
  ai: { label: "AI reading", about: "Makes entries from what you say, type or photograph, and reads customer messages and purchase orders. What it reads is sent to an outside AI service", needs: "quotes" },
};
export const partKeys = Object.keys(parts) as Part[];

export type Kind = "manufacturer" | "dealer" | "trader" | "service" | "other";
export const kinds: Record<Kind, { label: string; about: string; parts: Part[] }> = {
  manufacturer: { label: "Manufacturer", about: "You make machines, parts or other goods", parts: ["quotes", "money", "reminders", "marketing", "attendance", "orders", "service", "stock"] },
  dealer: { label: "Machine dealer", about: "You sell machines made by others", parts: ["quotes", "money", "reminders", "marketing", "orders", "service"] },
  trader: { label: "Trader or distributor", about: "You buy and sell goods", parts: ["quotes", "money", "reminders", "orders", "stock"] },
  service: { label: "Service company", about: "You repair, install or maintain", parts: ["quotes", "money", "reminders", "attendance", "service"] },
  other: { label: "Other business", about: "Start small and add more later", parts: ["quotes", "money"] },
};

/** Switching a part on brings what it needs; switching one off takes along what depends on it. */
export function toggle(on: Part[], part: Part, want: boolean): Part[] {
  const need = parts[part].needs;
  return partKeys.filter((k) => want ? on.includes(k) || k === part || k === need : on.includes(k) && k !== part && parts[k].needs !== part);
}

/** Which part an API path belongs to. No answer means it is always available. */
export function partOf(path: string): Part | undefined {
  if (/^customers\/:id\/inquiry$|^quotes\/:id\/po\/read$|^assist\//.test(path)) return "ai";
  if (/^quotes\/:id\/po(\/|$)/.test(path)) return "orders";
  if (/^machines(\/|$)/.test(path)) return "service";
  if (/^(jobs|dispatches|scan)(\/|$)/.test(path)) return "orders";
  if (/^(invoices|payments|bills|accounts|credits|sales)(\/|$)|^quotes\/:id\/(invoice|payments)$/.test(path)) return "money";
  if (/^(quotes|products)(\/|$)|^customers\/:id\/documents$/.test(path)) return "quotes";
  return partKeys.find((k) => path === k || path.startsWith(`${k}/`));
}

/** Names a company chose for itself. Empty means our own wording. */
export type Extra = { key: string; label: string };
export type Settings = { stages?: Record<string, string>; fields?: { customer?: Extra[]; product?: Extra[] } };
export const stageKeys = ["new", "qualified", "quoted", "follow_up", "won", "lost"] as const;
/** GST allows 16 characters in an invoice number: prefix, year such as 26-27, and 4 digits. */
export const series = { QT: "Quotation", INV: "Invoice", RCT: "Payment receipt", PV: "Expense voucher", CN: "Credit note", SO: "Direct sale", DC: "Delivery challan", JC: "Job card" } as const;
export type Series = keyof typeof series;
