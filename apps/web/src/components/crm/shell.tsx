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
import { Dialog, Problem } from "./parts";
import { Confirmer } from "./confirm";
import { LanguagePicker } from "./language";
import { NoticePopups } from "./notices";
import { SupportBar } from "./help";
import { Profile, SearchButton, Shortcuts, TrackVisits } from "./side";
import { Toaster } from "./toast";

/** Menu grouped by daily workflow. The server enforces roles; this only keeps the menu to what works for each one. */
const everyone: Role[] = ["admin", "sales", "service", "marketing", "accounts"];
const admins: Role[] = ["admin"];
type NavItem = readonly [href: string, label: string, icon: typeof House, roles: readonly Role[], group: string];
const menu: readonly NavItem[] = [
  ["/dashboard", "Today", House, everyone, ""],
  ["/inbox", "Chats", ChatsCircle, everyone, ""],
  ["/tasks", "Tasks", Kanban, everyone, ""],
  ["/customers", "Customers", AddressBook, ["admin", "sales", "service"], "Sales"],
  ["/quotes", "Quotations", FileText, ["admin", "sales", "accounts"], "Sales"],
  ["/sales", "Direct sales", Storefront, ["admin", "sales", "accounts"], "Sales"],
  ["/reminders", "Reminders", BellRinging, ["admin", "sales", "accounts"], "Sales"],
  ["/orders", "Orders", Factory, ["admin", "sales", "service", "accounts"], "Operations"],
  ["/factory", "Factory", QrCode, ["admin", "sales", "service", "accounts"], "Operations"],
  ["/stock", "Stock", Package, ["admin", "accounts"], "Operations"],
  ["/machines", "Machines", Wrench, ["admin", "sales", "service"], "Operations"],
  ["/money", "Money", CurrencyInr, ["admin", "accounts"], "Business"],
  ["/attendance", "Attendance", CalendarCheck, ["admin", "accounts"], "Business"],
  ["/marketing", "Marketing", Megaphone, ["admin", "marketing"], "Business"],
  ["/team", "Team", UsersThree, admins, "Business"],
  ["/settings", "Settings", GearSix, everyone, "Business"],
];
const groupOrder = ["", "Sales", "Operations", "Business"] as const;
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
    <label className="block">
      <span className="sr-only">{t("Show screens for")}</span>
      <select
        value={view}
        aria-label={t("Show screens for")}
        onChange={(e) => { setView(e.target.value as Role); router.push("/dashboard"); }}
        className="h-8 w-full rounded-lg border border-line bg-paper px-2.5 text-xs font-medium text-ink-soft transition-colors hover:text-ink focus:border-thread focus:outline-2 focus:outline-offset-0 focus:outline-thread"
      >
        {me && viewable(me).map((k) => <option key={k} value={k}>{t("View")}: {t(roles[k])}</option>)}
      </select>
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

  const tab = ([href, label, Icon]: NavItem, i: number, style: string, size: number, bare = false) => (
    <Link key={href} href={href} transitionTypes={[i < at ? "nav-back" : "nav-forward"]} aria-current={i === at ? "page" : undefined} aria-label={bare ? t(label) : undefined} title={bare ? t(label) : undefined} className={style}>
      <span className="relative shrink-0">
        <Icon size={size} weight={i === at ? "fill" : "regular"} className={i === at ? "text-thread" : "text-ink-soft/85"} aria-hidden="true" />
        {(size > 20 || bare) && badges[href] > 0 && <span className="type-data absolute -top-1.5 -right-2 min-w-4 rounded-full bg-thread px-1 text-center text-[10px] leading-4 font-semibold text-white">{badges[href]}</span>}
      </span>
      {!bare && <span className="truncate">{t(label)}</span>}
      {size <= 20 && !bare && badges[href] > 0 && <span className="type-data ml-auto min-w-5 rounded-full bg-thread-tint px-1.5 text-center text-xs leading-5 font-semibold text-thread-deep">{badges[href]}</span>}
    </Link>
  );
  const side = "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[0.875rem] font-medium text-ink-soft transition-[background-color,color,box-shadow] duration-150 hover:bg-cloth-deep/70 hover:text-ink aria-[current=page]:bg-paper aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:shadow-[0_1px_2px_rgb(18_22_31/0.06),0_0_0_1px_var(--color-line)]";
  const foot = "type-data flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center text-base font-medium text-ink-soft aria-[current=page]:text-ink";
  const choice = "flex min-h-16 items-center gap-4 rounded-label border border-line bg-white px-5 text-xl font-semibold hover:bg-cloth";
  const groups = groupOrder.map((g) => ({ name: g, items: links.filter((l) => l[4] === g) })).filter((g) => g.items.length > 0);

  return (
    <div className="crm group/shell flex h-dvh flex-col bg-cloth text-base lg:flex-row">
      <a href="#main" className="sr-only z-50 rounded-label bg-ink text-white focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:px-4! focus:py-3!">{t("Skip to content")}</a>
      <Suspense fallback={null}><TrackVisits /></Suspense>
      <aside style={{ viewTransitionName: "app-side" }} className={`hidden shrink-0 flex-col p-2.5 lg:flex ${slim ? "w-16" : "w-[232px]"}`}>
        <div className={`flex items-center gap-2 ${slim ? "flex-col" : "pl-1"}`}>
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-thread text-sm font-bold text-white">{[...(me?.company ?? "M")][0]}</span>
          {!slim && <p className="min-w-0 flex-1 truncate text-[0.9rem] font-semibold tracking-tight text-ink">{me?.company ?? "MachineOS"}</p>}
          <button type="button" aria-expanded={!slim} aria-label={t(slim ? "Open sidebar" : "Close sidebar")} title={t(slim ? "Open sidebar" : "Close sidebar")} onClick={() => setSlim(!slim)} className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-cloth-deep hover:text-ink"><SidebarSimple size={18} /></button>
        </div>
        <div className={`mt-2.5 flex gap-1.5 ${slim ? "flex-col" : ""}`}>
          <button type="button" aria-label={t("New")} title={slim ? t("New") : undefined} onClick={() => setAdding(true)} className={`inline-flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-thread text-[0.875rem] font-semibold text-white shadow-[0_1px_2px_rgb(18_22_31/0.16)] transition-[background-color,transform] duration-150 hover:bg-thread-deep active:scale-[0.98] ${slim ? "w-full px-0" : "px-3"}`}><Plus size={15} weight="bold" aria-hidden="true" />{!slim && t("New")}</button>
          <SearchButton slim={slim} />
        </div>
        {!slim && canSwitch && <div className="mt-2"><ViewSwitcher /></div>}
        <nav aria-label="Main" className="-mx-1 mt-2.5 min-h-0 flex-1 space-y-2.5 overflow-y-auto px-1 pb-2">
          {groups.map((g, gi) => (
            <div key={g.name || "core"} className={gi > 0 && slim ? "border-t border-line/80 pt-2" : ""}>
              {g.name && !slim && <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-[0.06em] text-ink-soft/75 uppercase">{t(g.name)}</p>}
              <div className="space-y-0.5">{g.items.map((l) => tab(l, links.indexOf(l), `${side} ${slim ? "justify-center px-0" : ""}`, 18, slim))}</div>
            </div>
          ))}
          <Shortcuts slim={slim} />
        </nav>
        {me && (
          <div className="mt-1 shrink-0 border-t border-line/80 pt-2">
            <Profile me={me} slim={slim} onWiden={() => setSlim(false)} language={<LanguagePicker />} onSignOut={signOut} />
          </div>
        )}
      </aside>
      <main id="main" tabIndex={-1} ref={scrollRef} onScroll={onScroll} className="cloth-grid relative outline-none flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto lg:my-2 lg:mr-2 lg:rounded-2xl lg:shadow-[0_0_0_1px_var(--color-line),0_1px_3px_rgb(18_22_31/0.06)]">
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
      <Confirmer />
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
