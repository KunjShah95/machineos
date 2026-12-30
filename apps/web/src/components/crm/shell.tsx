"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { FileText, Kanban, Microphone, Plus, QrCode, SidebarSimple, SquaresFour, Storefront, UserPlus, UsersThree } from "@phosphor-icons/react";
import { useHas, useMe, viewable, api, roles, useApi, useOverview, useView, type Me, type Role } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { drafts, useKeptScroll } from "@/lib/keep";
import { useStored } from "@/lib/stored";
import { FindDialog } from "../business/factory";
import { Dialog, Problem } from "./parts";
import { pagesFor, type Page } from "./menu";
import { Confirmer } from "./confirm";
import { LanguagePicker } from "./language";
import { NoticePopups } from "./notices";
import { SupportBar } from "./help";
import { FinderHost, Profile, SearchButton, Shortcuts, TrackVisits } from "./side";
import { Toaster } from "./toast";

const AssistDialog = dynamic(() => import("./assist").then((m) => m.AssistDialog), { ssr: false });
const groupOrder = ["", "Sales", "Operations", "Business"] as const;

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
        className="h-11 w-full rounded-xl border border-line bg-paper px-2.5 text-[0.95rem] font-medium text-ink-soft transition-colors hover:text-ink focus:border-thread focus:outline-2 focus:outline-offset-0 focus:outline-thread"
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
  const [listing, setListing] = useState(false);
  const [telling, setTelling] = useState(false);
  useEffect(() => { const scan = () => setScanning(true); window.addEventListener("crm:scan", scan); return () => window.removeEventListener("crm:scan", scan); }, []);
  const router = useRouter();
  const { view, canSwitch, setView } = useView();
  const sells = view === "admin" || view === "sales";
  const { data: me, error } = useApi<Me>("auth/me");
  const has = useHas();
  const links = pagesFor(view ?? "service", has);
  const at = links.findIndex((l) => l.href === path);
  const { data: now } = useOverview();
  const badges: Record<string, number> = { "/inbox": (view === "marketing" || view === "accounts" ? 0 : (now?.waiting.length ?? 0) + (now?.failed.length ?? 0)) + (now?.team_unread ?? 0), "/tasks": now?.due.length ?? 0 };
  const [scrollRef, onScroll] = useKeptScroll<HTMLElement>(path, null);
  useEffect(() => { document.documentElement.lang = lang === "en" ? "en-IN" : lang; }, [lang]);

  const tab = ({ href, label, icon: Icon }: Page, i: number, style: string, size: number, bare = false) => (
    <Link key={href} href={href} transitionTypes={[i < at ? "nav-back" : "nav-forward"]} aria-current={i === at ? "page" : undefined} aria-label={bare ? t(label) : undefined} title={bare ? t(label) : undefined} className={style}>
      <span className="relative shrink-0">
        <Icon size={size} weight={i === at ? "fill" : "regular"} className={i === at ? "text-thread" : "text-ink-soft"} aria-hidden="true" />
        {(size > 22 || bare) && badges[href] > 0 && <span className="type-data absolute -top-1.5 -right-2 min-w-4 rounded-full bg-thread px-1 text-center text-xs leading-4 font-semibold text-white">{badges[href]}</span>}
      </span>
      {!bare && <span className="truncate">{t(label)}</span>}
      {size <= 22 && !bare && badges[href] > 0 && <span className="type-data ml-auto min-w-5 rounded-full bg-thread-tint px-1.5 text-center text-sm leading-6 font-semibold text-thread-deep">{badges[href]}</span>}
    </Link>
  );
  const side = "flex h-10 items-center gap-3 rounded-xl px-3 font-medium text-ink-soft transition-[background-color,color,box-shadow] duration-150 hover:bg-cloth-deep/70 hover:text-ink aria-[current=page]:bg-paper aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:shadow-[0_1px_2px_rgb(18_22_31/0.06),0_0_0_1px_var(--color-line)]";
  const foot = "type-data flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center text-base font-medium text-ink-soft aria-[current=page]:text-ink";
  const choice = "flex min-h-16 items-center gap-4 rounded-label border border-line bg-white px-5 text-xl font-semibold hover:bg-cloth";
  const groups = groupOrder.map((g) => ({ name: g, items: links.filter((l) => l.group === g) })).filter((g) => g.items.length > 0);

  return (
    <div className="crm group/shell flex h-dvh flex-col bg-cloth text-base lg:flex-row">
      <a href="#main" className="sr-only z-50 rounded-label bg-ink text-white focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:px-4! focus:py-3!">{t("Skip to content")}</a>
      <Suspense fallback={null}><TrackVisits /></Suspense>
      <aside style={{ viewTransitionName: "app-side" }} className={`hidden shrink-0 flex-col p-2.5 lg:flex ${slim ? "w-18" : "w-64"}`}>
        <div className={`flex items-center gap-2 ${slim ? "flex-col" : "pl-1"}`}>
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#101a3d] text-base font-bold text-white">{[...(me?.company ?? "M")][0]}</span>
          {!slim && <p className="min-w-0 flex-1 truncate text-lg leading-tight font-semibold tracking-tight text-ink">{me?.company ?? "MachineOS"}</p>}
          <button type="button" aria-expanded={!slim} aria-label={t(slim ? "Open sidebar" : "Close sidebar")} title={t(slim ? "Open sidebar" : "Close sidebar")} onClick={() => setSlim(!slim)} className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-soft transition-colors hover:bg-cloth-deep hover:text-ink"><SidebarSimple size={21} /></button>
        </div>
        <div className={`mt-2.5 flex gap-1.5 ${slim ? "flex-col" : ""}`}>
          <button type="button" aria-label={t("New")} title={slim ? t("New") : undefined} onClick={() => setAdding(true)} className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-thread font-semibold text-white shadow-[0_1px_2px_rgb(18_22_31/0.16)] transition-[background-color,transform] duration-150 hover:bg-thread-deep active:scale-[0.98] ${slim ? "w-full px-0" : "px-4"}`}><Plus size={17} weight="bold" aria-hidden="true" />{!slim && t("New")}</button>
          <SearchButton slim={slim} />
        </div>
        {has("ai") && <button type="button" aria-label={slim ? t("Tell the app") : undefined} title={slim ? t("Tell the app") : undefined} onClick={() => setTelling(true)} className="mt-1.5 inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-thread-tint font-semibold text-thread-deep transition-[background-color,color,transform] duration-150 hover:bg-thread hover:text-white active:scale-[0.98]"><Microphone size={19} weight="fill" aria-hidden="true" />{!slim && t("Tell the app")}</button>}
        {!slim && canSwitch && <div className="mt-2"><ViewSwitcher /></div>}
        <nav aria-label="Main" className="-mx-1 mt-2.5 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-2">
          {groups.map((g, gi) => (
            <div key={g.name || "core"} className={gi > 0 && slim ? "border-t border-line/80 pt-2" : ""}>
              {g.name && !slim && <p className="mb-1 px-3 text-sm font-medium text-ink-soft">{t(g.name)}</p>}
              <div className="space-y-0.5">{g.items.map((l) => tab(l, links.indexOf(l), `${side} ${slim ? "justify-center px-0" : ""}`, 21, slim))}</div>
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
        {links.slice(2, 3).map((l, i) => tab(l, i + 2, foot, 24))}
        <button type="button" aria-expanded={listing} onClick={() => setListing(true)} className={foot}><SquaresFour size={24} aria-hidden="true" />{t("All pages")}</button>
      </nav>
      <FinderHost />
      {listing && <Dialog title={t("All pages")} onClose={() => setListing(false)}>{groups.map((g) => <section key={g.name || "core"} className="mb-4">{g.name && <h3 className="px-2 text-ink-soft">{t(g.name)}</h3>}{g.items.map(({ href, label, about, icon: Icon }) => <Link key={href} href={href} onClick={() => setListing(false)} transitionTypes={["nav-forward"]} aria-current={href === path ? "page" : undefined} className="flex min-h-16 items-center gap-4 rounded-2xl px-2 py-2 hover:bg-cloth aria-[current=page]:bg-thread-tint"><Icon size={26} className="shrink-0 text-thread" aria-hidden="true" /><span><strong className="block text-lg leading-tight font-semibold">{t(label)}</strong><span className="block leading-snug text-ink-soft">{t(about)}</span></span></Link>)}</section>)}</Dialog>}
      <Toaster />
      <Confirmer />
      <NoticePopups />
      {scanning && <FindDialog onClose={() => setScanning(false)} />}
      {telling && <AssistDialog onClose={() => setTelling(false)} />}
      {adding && (
        <Dialog title={t("Add new")} onClose={() => setAdding(false)}>
          <div className="grid gap-3">
            {has("ai") ? <button type="button" onClick={() => { setAdding(false); setTelling(true); }} className="flex min-h-20 items-center gap-4 rounded-label bg-thread px-5 py-3 text-left text-white transition-colors hover:bg-thread-deep"><Microphone size={28} weight="fill" className="shrink-0" aria-hidden="true" /><span><strong className="block text-xl font-semibold">{t("Tell the app")}</strong><span className="block text-base leading-snug">{t("Speak, paste or take a photo. The forms fill themselves.")}</span></span></button>
              : me?.role === "admin" && <Link href="/settings" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className="rounded-label bg-thread-tint px-5 py-3 text-base font-medium text-thread-deep hover:underline">{t("Tired of typing? Switch on AI reading in Settings, then speak or take a photo.")}</Link>}
            <Link href="/tasks?add=1" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><Kanban size={28} className="text-thread" aria-hidden="true" />{t("Task")}</Link>
            <Link href="/inbox?new=1" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><UsersThree size={28} className="text-thread" aria-hidden="true" />{t("Team chat or group")}</Link>
            {sells && <Link href="/customers?add=1" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><UserPlus size={28} className="text-thread" aria-hidden="true" />{t("Customer")}</Link>}
            {sells && has("quotes") && <Link href="/quotes?q=new" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><FileText size={28} className="text-thread" aria-hidden="true" />{t("Quotation")}</Link>}
            {(sells || view === "accounts") && has("money") && <Link href="/sales?s=new" onClick={() => setAdding(false)} transitionTypes={["nav-forward"]} className={choice}><Storefront size={28} className="text-thread" aria-hidden="true" />{t("Direct sale")}</Link>}
            {has("orders") && view !== "marketing" && <button type="button" onClick={() => { setAdding(false); setScanning(true); }} className={choice}><QrCode size={28} className="text-thread" aria-hidden="true" />{t("Scan a code")}</button>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
