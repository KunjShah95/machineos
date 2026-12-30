"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useState } from "react";
import { CaretDown, FileText, Wrench, Kanban, MagnifyingGlass, PushPin, SignOut, type Icon } from "@phosphor-icons/react";
import { useApi, useHas, useView, type Customer, type Me, type Task } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { readStored, useStored, writeStored } from "@/lib/stored";
import { actionsFor, openFinder, openScanner, pagesFor } from "./menu";
import { Avatar, Dialog, field, Problem } from "./parts";
import { toast } from "./toast";

const forward = ["nav-forward"];
const MAX_PINS = 5;
const filler = new Set(["a", "an", "the", "to", "my", "i", "want", "how", "do"]);
const item = "flex h-10 items-center gap-2.5 rounded-xl px-2 text-ink-soft transition-colors hover:bg-cloth-deep/70 hover:text-ink";
type Visit = { kind: "c" | "t"; id: string };
const hrefOf = (v: Visit) => (v.kind === "c" ? `/inbox?c=${v.id}` : `/tasks?t=${v.id}`);
/** Only ids are stored. Names come from the server, so people see only customers they may still open. */
const pinsKey = (me?: Me) => `pins:${me?.id ?? ""}`;
const visitsKey = (me?: Me) => `recent:${me?.id ?? ""}`;

export function PinButton({ id }: { id: string }) {
  const t = useT();
  const { data: me } = useApi<Me>("auth/me");
  const [pins, setPins] = useStored<string[]>(pinsKey(me), []);
  const on = pins.includes(id);
  const flip = () => {
    if (on) return setPins(pins.filter((p) => p !== id));
    if (pins.length >= MAX_PINS) return toast(t("You can pin {n} customers. Unpin one first.", { n: MAX_PINS }));
    setPins([...pins, id]);
  };
  const label = t(on ? "Unpin customer" : "Pin customer");
  return <button type="button" disabled={!me} aria-pressed={on} aria-label={label} title={label} onClick={flip} className="grid size-11 shrink-0 place-items-center rounded-label text-ink-soft hover:bg-cloth aria-pressed:text-thread"><PushPin size={20} weight={on ? "fill" : "regular"} /></button>;
}

/** Remembers the last customers and tasks opened. */
export function TrackVisits() {
  const path = usePathname();
  const q = useSearchParams();
  const { data: me } = useApi<Me>("auth/me");
  const kind = path === "/inbox" ? "c" : path === "/tasks" ? "t" : null;
  const id = kind && q.get(kind);
  useEffect(() => {
    if (!me || !kind || !id) return;
    const old = readStored<Visit[]>(visitsKey(me), []);
    writeStored(visitsKey(me), [{ kind, id }, ...old.filter((v) => v.id !== id)].slice(0, 8));
  }, [me, kind, id]);
  return null;
}

export function Shortcuts({ slim }: { slim?: boolean }) {
  const t = useT();
  const { data: me } = useApi<Me>("auth/me");
  const { data: customers } = useApi<Customer[]>("customers?q=", 15000);
  const [pins] = useStored<string[]>(pinsKey(me), []);
  const people = new Map(customers?.map((c) => [c.id, c]));
  const pinned = pins.flatMap((id) => people.get(id) ?? []);
  const heading = "mb-1 px-3 text-sm font-medium text-ink-soft";

  if (!pinned.length) return null;
  if (slim) return <ul className="mt-3 space-y-1.5 border-t border-line/80 pt-3">{pinned.map((c) => <li key={c.id} className="flex justify-center"><Link href={`/inbox?c=${c.id}`} title={c.name} aria-label={c.name} transitionTypes={forward} className="rounded-full"><Avatar name={c.name} small /></Link></li>)}</ul>;
  return (
    <section className="mt-3"><h2 className={heading}>{t("Pinned")}</h2>
      <ul className="space-y-0.5">{pinned.map((c) => <li key={c.id}><Link href={`/inbox?c=${c.id}`} transitionTypes={forward} className={item}><Avatar name={c.name} small /><span className="truncate">{c.name}</span>{c.unread > 0 && <span aria-label={`${c.unread} unread`} className="type-data ml-auto min-w-5 rounded-full bg-thread px-1 text-center text-xs leading-5 font-semibold text-white">{c.unread}</span>}</Link></li>)}</ul>
    </section>
  );
}

export function SearchButton({ slim }: { slim?: boolean }) {
  const t = useT();
  return (
    <button type="button" aria-label={t("Search")} title={slim ? t("Search") : undefined} onClick={openFinder} className={`press flex h-11 items-center rounded-xl bg-paper text-ink-soft shadow-[0_0_0_1px_var(--color-line)] hover:text-ink ${slim ? "w-full justify-center" : "min-w-0 flex-1 gap-2 px-3"}`}>
      <MagnifyingGlass size={19} aria-hidden="true" />{!slim && <span className="truncate">{t("Search")}</span>}
    </button>
  );
}

/** Opens from any search box, or with Ctrl K. */
export function FinderHost() {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) { e.preventDefault(); show(); } };
    window.addEventListener("keydown", key); window.addEventListener("crm:find", show);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("crm:find", show); };
  }, []);
  return open && <Dialog title={t("What do you want to do?")} onClose={() => setOpen(false)}><Finder onDone={() => setOpen(false)} /></Dialog>;
}

type Hit = { key: string; href: string; name: string; note: string; icon?: Icon };
/** Things to do and pages first, then customers and tasks. Everyday words work, so nobody has to know what a page is called. */
function Finder({ onDone }: { onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const has = useHas();
  const { view } = useView();
  const [text, setText] = useState("");
  const [selected, setSelected] = useState("");
  const q = useDeferredValue(text.trim());
  const { data: customers, error } = useApi<Customer[]>(q ? `customers?q=${encodeURIComponent(q)}` : null);
  const { data: tasks } = useApi<Task[]>("tasks");
  const typed = q.toLowerCase().split(/\s+/).filter((w) => !filler.has(w)), every = (s: string) => !!typed.length && typed.every((w) => s.toLowerCase().includes(w)), some = (s: string) => typed.some((w) => w.length > 2 && s.toLowerCase().includes(w));
  const does = view ? actionsFor(view, has) : [], pages = view ? pagesFor(view, has) : [];
  const records = q.length >= 2;
  const { data: machines } = useApi<{ id: string; serial: string; model: string }[]>(records && pages.some((p) => p.href === "/machines") ? `machines?q=${encodeURIComponent(q)}` : null);
  const { data: quotes } = useApi<{ id: string; number: string; customer: string; company: string }[]>(records && pages.some((p) => p.href === "/quotes") ? "quotes" : null);
  const actionText = (a: (typeof does)[number]) => `${a.label} ${t(a.label)} ${a.words}`, pageText = (p: (typeof pages)[number]) => `${p.label} ${t(p.label)} ${p.words}`;
  /* "send a bill" matches no single line in full, so then any of the words will do. */
  const fits = does.some((a) => every(actionText(a))) || pages.some((p) => every(pageText(p))) ? every : some;
  const doing: Hit[] = does.filter((a) => !q || fits(actionText(a))).map((a) => ({ key: a.key, href: a.href, name: t(a.label), note: "", icon: a.icon }));
  const going: Hit[] = pages.filter((p) => q && fits(pageText(p))).map((p) => ({ key: p.href, href: p.href, name: t(p.label), note: t(p.about), icon: p.icon }));
  const people: Hit[] = !q ? [] : [
    ...(machines ?? []).slice(0, 4).map((m) => ({ key: m.id, href: `/machines?m=${m.id}`, name: m.serial, note: m.model, icon: Wrench })),
    ...(quotes ?? []).filter((x) => every([x.number, x.customer, x.company].join(" "))).slice(0, 4).map((x) => ({ key: x.id, href: `/quotes?q=${x.id}`, name: x.number, note: x.company || x.customer, icon: FileText })),
    ...(customers ?? []).slice(0, 6).map((c) => ({ key: c.id, href: hrefOf({ kind: "c", id: c.id }), name: c.name, note: c.company })),
    ...(tasks ?? []).filter((x) => `${x.title} ${x.customer ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6).map((x) => ({ key: x.id, href: hrefOf({ kind: "t", id: x.id }), name: x.title, note: x.customer ?? "", icon: Kanban })),
  ];
  const hits = [...doing, ...going, ...people];
  const active = Math.max(0, hits.findIndex((h) => h.key === selected));
  const pick = (h: Hit) => { onDone(); if (h.href) router.push(h.href, { transitionTypes: forward }); else openScanner(); };
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); if (hits[active] && q === text.trim()) pick(hits[active]); }}>
      <input autoFocus type="search" aria-describedby="finder-selection" value={text} onChange={(e) => { setText(e.target.value); setSelected(""); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || !hits.length || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          const next = (active + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
          setSelected(hits[next].key);
          document.getElementById(`finder-hit-${next}`)?.scrollIntoView({ block: "nearest" });
        }} aria-label={t("What do you want to do?")} placeholder={t("Type bill, payment, or a name")} className={`${field} text-lg!`} />
      <span id="finder-selection" className="sr-only" role="status">{hits[active]?.name} {hits[active]?.note}</span>
      <ul className="mt-3 max-h-[55dvh] overflow-y-auto">
        {hits.map((h, i) => { const I = h.icon; return <li key={h.key} id={`finder-hit-${i}`} className={active === i ? "rounded-label bg-thread-tint" : undefined}><button aria-current={active === i} type="button" onClick={() => pick(h)} className="flex min-h-14 w-full items-center gap-3.5 rounded-label px-2 py-1.5 text-left hover:bg-cloth focus-visible:bg-cloth">{I ? <span className="grid size-10 shrink-0 place-items-center rounded-full bg-thread-tint text-thread-deep"><I size={21} aria-hidden="true" /></span> : <Avatar name={h.name} />}<span className="min-w-0"><strong className="block truncate font-semibold">{h.name}</strong>{h.note && <span className="block truncate text-ink-soft">{h.note}</span>}</span></button></li>; })}
        {q && customers && !hits.length && <li className="p-3 text-ink-soft">{t("Nothing found. Try part of the name or the phone number.")}</li>}
      </ul>
      <Problem>{error && t(error.message)}</Problem>
    </form>
  );
}

export function WhatsAppLine({ connected, slim }: { connected: boolean; slim?: boolean }) {
  const t = useT();
  const text = t(connected ? "WhatsApp connected" : "WhatsApp not connected");
  return <Link href="/settings?s=whatsapp" title={slim ? text : undefined} aria-label={text} transitionTypes={forward} className={`flex h-8 items-center gap-2 rounded-lg px-2.5 text-[0.8125rem] text-ink-soft transition-colors hover:bg-cloth-deep/70 hover:text-ink ${slim ? "justify-center px-0" : ""}`}><span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${connected ? "bg-ok" : "border-2 border-review"}`} />{!slim && <span className="truncate">{text}</span>}</Link>;
}

/** Your account, opening in place inside the sidebar. When the sidebar is narrow, it widens first. */
export function Profile({ me, slim, onWiden, language, onSignOut }: { me: Me; slim?: boolean; onWiden: () => void; language: React.ReactNode; onSignOut: () => void }) {
  const t = useT();
  if (slim) return <button type="button" aria-label={me.name} title={me.name} onClick={onWiden} className="flex w-full justify-center rounded-lg p-1 hover:bg-cloth-deep"><Avatar name={me.name} small /></button>;
  return (
    <details onToggle={(e) => e.currentTarget.open && e.currentTarget.scrollIntoView({ block: "nearest" })} className="group/me rounded-lg open:bg-paper open:shadow-[0_0_0_1px_var(--color-line)]">
      <summary className="flex h-12 cursor-pointer list-none items-center gap-2.5 rounded-lg px-2 hover:bg-cloth-deep/70 [&::-webkit-details-marker]:hidden">
        <Avatar name={me.name} small /><span className="min-w-0 flex-1 leading-tight"><strong className="block truncate font-semibold">{me.name}</strong><span className="block truncate text-sm text-ink-soft">{t(me.role[0].toUpperCase() + me.role.slice(1))}</span></span>
        <CaretDown size={15} className="text-ink-soft transition-transform group-open/me:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="p-1.5 pt-1">
        {language}
        <button type="button" onClick={onSignOut} className="mt-1 flex h-11 w-full items-center gap-2 rounded-lg px-2 font-medium hover:bg-cloth"><SignOut size={16} aria-hidden="true" />{t("Sign out")}</button>
      </div>
    </details>
  );
}
