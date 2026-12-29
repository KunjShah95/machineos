import { AddressBook, BellRinging, CalendarCheck, ChatsCircle, CurrencyInr, Factory, FileText, GearSix, House, Kanban, Megaphone, Package, QrCode, Storefront, UserPlus, UsersThree, Wrench, type Icon } from "@phosphor-icons/react";
import type { Role } from "@/lib/crm";
import type { Part } from "@/lib/features";

/** Every page: who sees it, and what it is for in words anyone in the company would use. The server enforces roles. */
export type Page = { href: string; label: string; about: string; icon: Icon; roles: readonly Role[]; group: string; part?: Part; words: string };
const everyone: Role[] = ["admin", "sales", "service", "marketing", "accounts"], admins: Role[] = ["admin"];
export const menu: readonly Page[] = [
  { href: "/dashboard", label: "Today", about: "What needs you now, and how the business is doing.", icon: House, roles: everyone, group: "", words: "home dashboard aaj" },
  { href: "/inbox", label: "Chats", about: "WhatsApp messages from customers, and your team's chats.", icon: ChatsCircle, roles: everyone, group: "", words: "whatsapp message reply inbox sandesh" },
  { href: "/tasks", label: "Tasks", about: "Work to be done, and who is doing it.", icon: Kanban, roles: everyone, group: "", words: "work kaam todo job" },
  { href: "/customers", label: "Customers", about: "Everyone you sell to, with their phone and history.", icon: AddressBook, roles: ["admin", "sales", "service"], group: "Sales", words: "grahak party phone contact client" },
  { href: "/quotes", label: "Quotations", about: "Prices you have given, and what the customer said.", icon: FileText, roles: ["admin", "sales", "accounts"], group: "Sales", part: "quotes", words: "price rate bhav estimate quote invoice" },
  { href: "/sales", label: "Direct sales", about: "Things sold on the spot, without a quotation.", icon: Storefront, roles: ["admin", "sales", "accounts"], group: "Sales", part: "money", words: "counter shop sold bechna spare parts" },
  { href: "/reminders", label: "Reminders", about: "Messages that go out by themselves.", icon: BellRinging, roles: ["admin", "sales", "accounts"], group: "Sales", part: "reminders", words: "follow up automatic yaad" },
  { href: "/orders", label: "Orders", about: "What customers have ordered, and how far it has reached.", icon: Factory, roles: ["admin", "sales", "service", "accounts"], group: "Operations", part: "orders", words: "delivery status dispatch maal late" },
  { href: "/factory", label: "Factory", about: "What is being made now, step by step.", icon: QrCode, roles: ["admin", "sales", "service", "accounts"], group: "Operations", part: "orders", words: "job card scan qr making worker karkhana truck load" },
  { href: "/stock", label: "Stock", about: "Materials in the store, and what to buy.", icon: Package, roles: ["admin", "accounts"], group: "Operations", part: "stock", words: "material buy supplier saman godown store" },
  { href: "/machines", label: "Machines", about: "Machines you have sold, their warranty and service.", icon: Wrench, roles: ["admin", "sales", "service"], group: "Operations", part: "service", words: "service warranty repair serial complaint" },
  { href: "/money", label: "Money", about: "Who has paid, who still owes you, and what you must pay.", icon: CurrencyInr, roles: ["admin", "accounts"], group: "Business", part: "money", words: "payment paisa bill invoice gst udhaar baki collect" },
  { href: "/attendance", label: "Attendance", about: "Who came to work, and their hours.", icon: CalendarCheck, roles: ["admin", "accounts"], group: "Business", part: "attendance", words: "hajri salary present absent leave" },
  { href: "/marketing", label: "Marketing", about: "Where customers come from, and whom to contact.", icon: Megaphone, roles: ["admin", "marketing"], group: "Business", part: "marketing", words: "advertise lead source prachar" },
  { href: "/team", label: "Team", about: "People who use this app, and what each one can see.", icon: UsersThree, roles: admins, group: "Business", words: "staff employee user password add person" },
  { href: "/settings", label: "Settings", about: "Company details, WhatsApp and your language.", icon: GearSix, roles: everyone, group: "Business", words: "language bhasha logo whatsapp company password" },
];
export const pagesFor = (view: Role, has: (p: Part) => boolean) => menu.filter((p) => p.roles.includes(view) && (!p.part || has(p.part)));

/** Things people come to do, named by the doing. `words` are what they might type, in English and everyday Hindi or Gujarati. */
export type Action = { key: string; label: string; icon: Icon; href: string; part?: Part; roles: readonly Role[]; words: string };
export const actions: readonly Action[] = [
  { key: "quote", label: "Make a quotation", icon: FileText, href: "/quotes?q=new", part: "quotes", roles: ["admin", "sales"], words: "price rate bhav estimate quote give send bill new" },
  { key: "sale", label: "Write a direct sale", icon: Storefront, href: "/sales?s=new", part: "money", roles: ["admin", "sales", "accounts"], words: "counter sell sold bill bechna new" },
  { key: "money", label: "Note a payment", icon: CurrencyInr, href: "/money", part: "money", roles: ["admin", "accounts"], words: "paisa received paid collect money jama cash upi" },
  { key: "customer", label: "Add a customer", icon: UserPlus, href: "/customers?add=1", roles: ["admin", "sales"], words: "new grahak party contact phone" },
  { key: "scan", label: "Scan a code", icon: QrCode, href: "", part: "orders", roles: ["admin", "sales", "service", "accounts"], words: "qr machine job card camera" },
  { key: "task", label: "Give someone a task", icon: Kanban, href: "/tasks?add=1", roles: everyone, words: "work kaam new assign tell" },
  { key: "chat", label: "Message your team", icon: UsersThree, href: "/inbox?new=1", roles: everyone, words: "group chat talk send" },
];
export const actionsFor = (view: Role, has: (p: Part) => boolean) => actions.filter((a) => a.roles.includes(view) && (!a.part || has(a.part)));

/** The search box and the scanner live once in the shell. Anything on the page can open them. */
export const openFinder = () => window.dispatchEvent(new Event("crm:find"));
export const openScanner = () => window.dispatchEvent(new Event("crm:scan"));
