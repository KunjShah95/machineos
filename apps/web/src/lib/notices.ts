/** Kinds of notification, who gets each, and how it reads. Shared by the server and the screens. */
import type { Part } from "./features.ts";

export type Notice = { id: string; kind: NoticeKind; who: string; about: string; amount: number | null; at: string };
type Kind = { roles: readonly string[]; label: string; text: string; href: (id: string) => string; part?: Part };
const chat = (id: string) => `/inbox?c=${id}`, quote = (id: string) => `/quotes?q=${id}`, task = (id: string) => `/tasks?t=${id}`;
const all = ["admin", "sales", "service", "marketing", "accounts"], books = ["admin", "accounts"];

export const noticeKinds = {
  reply: { roles: ["admin", "sales", "service"], label: "Customer messages", text: "{who} is waiting for a reply", href: chat },
  failed: { roles: all.slice(0, 3), label: "Messages not delivered", text: "Your message to {who} was not delivered", href: chat },
  team: { roles: all, label: "Team messages", text: "New team message from {who}", href: (id: string) => `/inbox?g=${id}` },
  task: { roles: all, label: "Tasks given to you", text: "{who} gave you a task", href: task },
  task_late: { roles: all, label: "Late tasks", text: "This task is late", href: task },
  approval: { part: "quotes", roles: ["admin"], label: "Prices to approve", text: "{who} needs your approval for a price", href: quote },
  approved: { part: "quotes", roles: ["sales"], label: "Approved prices", text: "{who} approved your price", href: quote },
  order: { part: "money", roles: books, label: "Orders without an invoice", text: "Make an invoice for {who}", href: quote },
  payment: { part: "money", roles: ["admin", "sales", "accounts"], label: "Payments received", text: "{who} paid", href: quote },
  invoice_late: { part: "money", roles: books, label: "Late invoices", text: "Payment from {who} is late", href: quote },
  bill_due: { part: "money", roles: books, label: "Bills to pay", text: "Pay {who} soon", href: () => "/money" },
  po: { part: "orders", roles: ["admin"], label: "Purchase orders to check", text: "The purchase order from {who} changed something", href: quote },
  order_late: { part: "orders", roles: ["admin", "sales"], label: "Late orders", text: "The order for {who} is past its date", href: (id: string) => `/orders?o=${id}` },
  job_problem: { part: "orders", roles: ["admin", "sales"], label: "Problems on the factory floor", text: "Work stopped on {who}", href: (id: string) => `/factory?j=${id}` },
  request: { part: "service", roles: ["admin"], label: "Service requests", text: "New service request from {who}", href: task },
  stock: { part: "stock", roles: books, label: "Low material", text: "{who} is running low", href: () => "/stock" },
  lead: { part: "marketing", roles: ["marketing"], label: "New customers without a source", text: "Where did {who} come from?", href: () => "/marketing" },
} as const satisfies Record<string, Kind>;
export type NoticeKind = keyof typeof noticeKinds;
