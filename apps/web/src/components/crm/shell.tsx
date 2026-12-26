"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { AddressBook, BellRinging, CalendarCheck, ChatsCircle, CurrencyInr, Factory, FileText, GearSix, House, Kanban, Megaphone, Package, Plus, QrCode, SidebarSimple, Storefront, UserPlus, UsersThree, Wrench } from "@phosphor-icons/react";
import { useHas, useMe, viewable, api, roles, useApi, useOverview, useView, type Me, type Role } from "@/lib/crm";
import type { Part } from "@/lib/features";
import { useLang, useT } from "@/lib/i18n";
import { drafts, useKeptScroll } from "@/lib/keep";
import { useStored } from "@/lib/stored";
import { FindDialog } from "../business/factory";
import { Dialog, field, primary, Problem } from "./parts";
import { LanguagePicker } from "./language";
import { NoticePopups } from "./notices";
import { SupportBar } from "./help";
import { Profile, SearchButton, Shortcuts, TrackVisits, WhatsAppLine } from "./side";
import { Toaster } from "./toast";

/** Menu in order. The server enforces roles; this only keeps the menu to what works for each one. */
const everyone: Role[] = ["admin", "sales", "service", "marketing", "accounts"];
const admins: Role[] = ["admin"];
const menu = [
  ["/dashboard", "Today", House, everyone], ["/inbox", "Chats", ChatsCircle, everyone], ["/tasks", "Tasks", Kanban, everyone],
  ["/customers", "Customers", AddressBook, ["admin", "sales", "service"] as Role[]],
  ["/money", "Money", CurrencyInr, ["admin", "accounts"] as Role[]], ["/quotes", "Quotations", FileText, ["admin", "sales", "accounts"] as Role[]], ["/sales", "Direct sales", Storefront, ["admin", "sales", "accounts"] as Role[]], ["/reminders", "Reminders", BellRinging, ["admin", "sales", "accounts"] as Role[]],
  ["/orders", "Orders", Factory, ["admin", "sales", "service", "accounts"] as Role[]], ["/factory", "Factory", QrCode, ["admin", "sales", "service", "accounts"] as Role[]], ["/stock", "Stock", Package, ["admin", "accounts"] as Role[]], ["/machines", "Machines", Wrench, ["admin", "sales", "service"] as Role[]],
  ["/attendance", "Attendance", CalendarCheck, ["admin", "accounts"] as Role[]],
  ["/marketing", "Marketing", Megaphone, ["admin", "marketing"] as Role[]],
  ["/team", "Team", UsersThree, admins], ["/settings", "Settings", GearSix, everyone],
] as const;
/** Menu entries that belong to a part a company can switch off. */
const partFor: Record<string, Part> = { "/money": "money", "/quotes": "quotes", "/reminders": "reminders", "/attendance": "attendance", "/marketing": "marketing", "/orders": "orders", "/factory": "orders", "/sales": "money", "/stock": "stock", "/machines": "service" };

export async function signOut() {
  await api("auth/logout", "POST").catch(() => {});
  drafts.clear();
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load also clears cached customer data
  window.location.assign("/login");
}

/** Admins can open the screens of any role. Nobody else gets this. */
export function ViewSwitcher() {
  const t = useT();
  const router = useRouter();
  const me = useMe();
  const { view, canSwitch, setView } = useView();
  if (!canSwitch || !view) return null;
  return (
    <label className="block"><span className="mb-1 block text-sm font-medium text-ink-soft">{t("Show screens for")}</span>
      <select value={view} onChange={(e) => { setView(e.target.value as Role); router.push("/dashboard"); }} className={field}>{me && viewable(me).map((k) => <option key={k} value={k}>{t(roles[k])}</option>)}</select>
    </label>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const t = useT();
  const lang = useLang();
  const path = usePathname();
  const [slim, setSlim] = useStored("sidebar-slim", false);
  const [adding, setAdding] = useState(false);
  const [scanning, setScanning] = useState(false);
  const router = useRouter();
  const { view, canSwitch, setView } = useView();
  const sells = view === "admin" || view === "sales";
  const { data: me, error } = useApi<Me>("auth/me");
  const has = useHas();
  const links = menu.filter((l) => l[3].includes(view ?? "service") && (!(l[0] in partFor) || has(partFor[l[0]])));
  const at = links.findIndex(([href]) => href === path);
  const { data: now } = useOverview();
  const badges: Record<string, number> = { "/inbox": (view === "marketing" || view === "accounts" ? 0 : (now?.waiting.length ?? 0) + (now?.failed.length ?? 0)) + (now?.team_unread ?? 0), "/tasks": now?.due.length ?? 0 };
  const [scrollRef, onScroll] = useKeptScroll<HTMLElement>(path, null);
  useEffect(() => { document.documentElement.lang = lang === "en" ? "en-IN" : lang; }, [lang]);

  const tab = ([href, label, Icon]: (typeof menu)[number], i: number, style: string, size: number, bare = false) => (
    <Link key={href} href={href} transitionTypes={[i < at ? "nav-back" : "nav-forward"]} aria-current={i === at ? "page" : undefined} aria-label={bare ? t(label) : undefined} title={bare ? t(label) : undefined} className={style}>
      <span className="relative"><Icon size={size} weight={i === at ? "fill" : "regular"} className={i === at ? "text-thread" : ""} aria-hidden="true" />{(size > 22 || bare) && badges[href] > 0 && <span className="type-data absolute -top-1.5 -right-3 min-w-5 rounded-full bg-thread px-1 text-center text-xs leading-5 font-semibold text-white">{badges[href]}</span>}</span>{!bare && t(label)}
      {size <= 22 && !bare && badges[href] > 0 && <span className="type-data ml-auto min-w-6 rounded-full bg-cloth-deep px-1.5 text-center font-semibold text-ink-soft">{badges[href]}</span>}
    </Link>
  );
  const side = "flex min-h-11 items-center gap-3 rounded-label px-3 text-[1.0625rem] font-medium text-ink-soft transition-colors hover:text-ink aria-[current=page]:bg-paper aria-[current=page]:text-ink aria-[current=page]:shadow-[0_1px_2px_rgb(18_22_31/0.08),0_0_0_1px_var(--color-line)]";
  const foot = "type-data flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center text-base font-medium text-ink-soft aria-[current=page]:text-ink";
  const choice = "flex min-h-16 items-center gap-4 rounded-label border border-line bg-white px-5 text-xl font-semibold hover:bg-cloth";

  return (
    <div className="crm group/shell flex h-dvh flex-col bg-cloth text-base lg:flex-row">
      <Suspense fallback={null}><TrackVisits /></Suspense>
      <aside style={{ viewTransitionName: "app-side" }} className={`hidden shrink-0 flex-col p-3 lg:flex ${slim ? "w-19" : "w-64"}`}>
        <div className={`flex items-center gap-2.5 ${slim ? "flex-col" : "pl-1"}`}>
          <span aria-hidden="true" className="day-sheet grid size-10 shrink-0 place-items-center rounded-label text-lg font-bold text-white">{[...(me?.company ?? "M")][0]}</span>
          {!slim && <p className="min-w-0 flex-1 leading-tight"><strong className="block truncate font-semibold">{me?.company ?? "MachineOS"}</strong><span className="text-sm text-ink-soft">MachineOS</span></p>}
          <button type="button" aria-expanded={!slim} aria-label={t(slim ? "Open sidebar" : "Close sidebar")} title={t(slim ? "Open sidebar" : "Close sidebar")} onClick={() => setSlim(!slim)} className="grid size-11 shrink-0 place-items-center rounded-label text-ink-soft hover:bg-cloth-deep hover:text-ink"><SidebarSimple size={21} /></button>
        </div>
        {!slim && canSwitch && <div className="mt-3"><ViewSwitcher /></div>}
        <div className="mt-3 grid gap-2">
          <button type="button" aria-label={t("New")} title={slim ? t("New") : undefined} onClick={() => setAdding(true)} className={`${primary} ${slim ? "px-0!" : ""}`}><Plus size={20} weight="bold" aria-hidden="true" />{!slim && t("New")}</button>
          <SearchButton slim={slim} />
        </div>
        <div className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
          <nav aria-label="Main" className="space-y-1">{links.map((l, i) => tab(l, i, `${side} ${slim ? "justify-center" : ""}`, 22, slim))}</nav>
          <div className="mt-1 space-y-1">
            {now && me?.role === "admin" && <WhatsAppLine connected={now.connected} slim={slim} />}
            {me && <Profile me={me} slim={slim} onWiden={() => setSlim(false)} language={<LanguagePicker />} onSignOut={signOut} />}
          </div>
          <Shortcuts slim={slim} />
        </div>
      </aside>
      <main ref={scrollRef} onScroll={onScroll} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-[#fbfcfd] lg:my-2 lg:mr-2 lg:rounded-2xl lg:shadow-[0_0_0_1px_var(--color-line),0_1px_3px_rgb(18_22_31/0.06)]">
        <SupportBar />
        {canSwitch && view && view !== "admin" && <div className="flex flex-wrap items-center justify-between gap-x-4 bg-thread-tint px-4 py-1 text-thread-deep max-md:group-has-data-[open-chat]/shell:hidden"><span className="font-medium">{t("You are using the {role} screens as an admin.", { role: t(roles[view]) })}</span><button type="button" onClick={() => { setView("admin"); router.push("/dashboard"); }} className="min-h-9 font-semibold underline">{t("Back to admin")}</button></div>}
        {error && !me && <div className="p-5"><Problem>{t(error.message)}</Problem></div>}
        <div className="min-h-0 flex-1">{children}</div>
      </main>
      <nav aria-label="Main" style={{ viewTransitionName: "app-foot" }} className="flex shrink-0 items-center border-t border-line bg-paper max-md:group-has-data-[open-chat]/shell:hidden lg:hidden">
        {links.slice(0, 2).map((l, i) => tab(l, i, foot, 24))}
        <button type="button" aria-label={t("Add new")} onClick={() => setAdding(true)} className="mx-1 grid size-13 shrink-0 place-items-center rounded-full bg-thread text-white"><Plus size={26} weight="bold" /></button>
        {links.slice(2, 4).map((l, i) => tab(l, i + 2, foot, 24))}
      </nav>
      <Toaster />
      <NoticePopups />
      {scanning && <FindDialog onClose={() => setScanning(false)} />}
      {adding && (
        <Dialog title={t("Add new")} onClose={() => setAdding(false)}>
          <div className="grid gap-3">
            <Link href="/tasks?add=1" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><Kanban size={28} className="text-thread" aria-hidden="true" />{t("Task")}</Link>
            <Link href="/inbox?new=1" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><UsersThree size={28} className="text-thread" aria-hidden="true" />{t("Team chat or group")}</Link>
            {sells && <Link href="/customers?add=1" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><UserPlus size={28} className="text-thread" aria-hidden="true" />{t("Customer")}</Link>}
            {sells && has("quotes") && <Link href="/quotes?q=new" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><FileText size={28} className="text-thread" aria-hidden="true" />{t("Quotation")}</Link>}
            {(sells || view === "accounts") && has("money") && <Link href="/sales?s=new" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><Storefront size={28} className="text-thread" aria-hidden="true" />{t("Direct sale")}</Link>}
            {has("orders") && view !== "marketing" && <button type="button" onClick={() => { setAdding(false); setScanning(true); }} className={choice}><QrCode size={28} className="text-thread" aria-hidden="true" />{t("Scan a code")}</button>}
          </div>
          {links.length > 5 && <nav aria-label={t("More pages")} className="mt-6 grid grid-cols-2 gap-2 border-t border-line pt-4 lg:hidden">{links.slice(4).map(([href, label, Icon]) => <Link key={href} href={href} onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className="flex min-h-12 items-center gap-3 rounded-label px-2 font-medium hover:bg-cloth"><Icon size={22} className="text-ink-soft" aria-hidden="true" />{t(label)}</Link>)}</nav>}
        </Dialog>
      )}
    </div>
  );
}
