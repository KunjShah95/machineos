"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useState } from "react";
import { CaretDown, Kanban, MagnifyingGlass, PushPin, SignOut } from "@phosphor-icons/react";
import { useApi, type Customer, type Me, type Task } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { readStored, useStored, writeStored } from "@/lib/stored";
import { Avatar, Dialog, field, Problem } from "./parts";
import { toast } from "./toast";

const forward = ["nav-forward"];
const MAX_PINS = 5;
const item = "flex min-h-11 items-center gap-3 rounded-label px-2 text-ink-soft hover:bg-cloth-deep hover:text-ink";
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
  const { data: tasks } = useApi<Task[]>("tasks", 15000);
  const [pins] = useStored<string[]>(pinsKey(me), []);
  const [visits] = useStored<Visit[]>(visitsKey(me), []);
  const people = new Map(customers?.map((c) => [c.id, c]));
  const work = new Map(tasks?.map((x) => [x.id, x]));
  const pinned = pins.flatMap((id) => people.get(id) ?? []);
  const recent = visits.filter((v) => !pins.includes(v.id) && (v.kind === "c" ? people : work).has(v.id)).slice(0, 3);
  const heading = "px-2 pb-1 text-sm font-medium text-ink-soft";

  if (slim) return pinned.length ? <ul className="mt-4 space-y-2 border-t border-line pt-4">{pinned.map((c) => <li key={c.id} className="flex justify-center"><Link href={`/inbox?c=${c.id}`} title={c.name} aria-label={c.name} transitionTypes={forward} className="rounded-full"><Avatar name={c.name} /></Link></li>)}</ul> : null;
  return (
    <>
      {pinned.length > 0 && (
        <section className="mt-5"><h2 className={heading}>{t("Pinned")}</h2>
          <ul>{pinned.map((c) => <li key={c.id}><Link href={`/inbox?c=${c.id}`} transitionTypes={forward} className={item}><Avatar name={c.name} small /><span className="truncate">{c.name}</span>{c.unread > 0 && <span aria-label={`${c.unread} unread`} className="type-data ml-auto min-w-6 rounded-full bg-thread px-1.5 text-center font-semibold text-white">{c.unread}</span>}</Link></li>)}</ul>
        </section>
      )}
      {recent.length > 0 && (
        <section className="mt-5"><h2 className={heading}>{t("Recent")}</h2>
          <ul>{recent.map((v) => {
            const name = v.kind === "c" ? people.get(v.id)!.name : work.get(v.id)!.title;
            return <li key={v.id}><Link href={hrefOf(v)} transitionTypes={forward} className={item}>{v.kind === "c" ? <Avatar name={name} small /> : <span className="grid size-8 shrink-0 place-items-center rounded-full bg-cloth-deep"><Kanban size={17} aria-hidden="true" /></span>}<span className="truncate">{name}</span></Link></li>;
          })}</ul>
        </section>
      )}
    </>
  );
}

export function SearchButton({ slim }: { slim?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) { e.preventDefault(); setOpen(true); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <button type="button" aria-label={t("Search")} title={slim ? t("Search") : undefined} onClick={() => setOpen(true)} className={`flex min-h-11 items-center rounded-label border border-line bg-paper text-ink-soft hover:text-ink ${slim ? "justify-center" : "gap-2.5 px-3"}`}>
        <MagnifyingGlass size={20} aria-hidden="true" />{!slim && <><span>{t("Search")}</span><kbd className="ml-auto font-sans text-sm">Ctrl K</kbd></>}
      </button>
      {open && <Dialog title={t("Search")} onClose={() => setOpen(false)}><Finder onDone={() => setOpen(false)} /></Dialog>}
    </>
  );
}

function Finder({ onDone }: { onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const [text, setText] = useState("");
  const q = useDeferredValue(text.trim());
  const { data: customers, error } = useApi<Customer[]>(q ? `customers?q=${encodeURIComponent(q)}` : null);
  const { data: tasks } = useApi<Task[]>("tasks");
  const hits = !q ? [] : [
    ...(customers ?? []).slice(0, 6).map((c) => ({ v: { kind: "c", id: c.id } as Visit, name: c.name, note: c.company })),
    ...(tasks ?? []).filter((x) => `${x.title} ${x.customer ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6).map((x) => ({ v: { kind: "t", id: x.id } as Visit, name: x.title, note: x.customer ?? "" })),
  ];
  const first = (e: React.FormEvent) => { e.preventDefault(); if (hits[0]) { router.push(hrefOf(hits[0].v), { transitionTypes: forward }); onDone(); } };
  return (
    <form role="search" onSubmit={first}>
      <input autoFocus type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label={t("Search")} placeholder={t("Name, company, phone or task")} className={`${field} text-lg!`} />
      <ul className="mt-3 min-h-40">
        {hits.map((h) => <li key={h.v.id}><Link href={hrefOf(h.v)} onClick={onDone} transitionTypes={forward} className="flex min-h-14 items-center gap-3 rounded-label px-2 hover:bg-cloth focus-visible:bg-cloth">{h.v.kind === "c" ? <Avatar name={h.name} /> : <span className="grid size-10 shrink-0 place-items-center rounded-full bg-cloth text-ink-soft"><Kanban size={21} aria-hidden="true" /></span>}<span className="min-w-0"><strong className="block truncate font-semibold">{h.name}</strong><span className="block truncate text-ink-soft">{h.note}</span></span></Link></li>)}
        {q && customers && !hits.length && <li className="p-3 text-ink-soft">{t("Nothing found. Try part of the name or the phone number.")}</li>}
      </ul>
      <Problem>{error && t(error.message)}</Problem>
    </form>
  );
}

export function WhatsAppLine({ connected, slim }: { connected: boolean; slim?: boolean }) {
  const t = useT();
  const text = t(connected ? "WhatsApp connected" : "WhatsApp not connected");
  return <Link href="/settings?s=whatsapp" title={slim ? text : undefined} aria-label={text} transitionTypes={forward} className={`flex min-h-11 items-center gap-2.5 rounded-label px-3 text-sm hover:bg-cloth-deep ${slim ? "justify-center" : ""}`}><span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${connected ? "bg-ok" : "border-2 border-review"}`} />{!slim && text}</Link>;
}

/** Your account, opening in place inside the sidebar. When the sidebar is narrow, it widens first. */
export function Profile({ me, slim, onWiden, language, onSignOut }: { me: Me; slim?: boolean; onWiden: () => void; language: React.ReactNode; onSignOut: () => void }) {
  const t = useT();
  if (slim) return <button type="button" aria-label={me.name} title={me.name} onClick={onWiden} className="flex w-full justify-center rounded-label p-1.5 hover:bg-cloth-deep"><Avatar name={me.name} small /></button>;
  return (
    <details onToggle={(e) => e.currentTarget.open && e.currentTarget.scrollIntoView({ block: "nearest" })} className="group/me rounded-label open:bg-paper open:shadow-[0_0_0_1px_var(--color-line)]">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-label px-2 py-1.5 hover:bg-cloth-deep [&::-webkit-details-marker]:hidden">
        <Avatar name={me.name} small /><span className="min-w-0 flex-1 leading-tight"><strong className="block truncate font-semibold">{me.name}</strong><span className="block truncate text-sm text-ink-soft">{t(me.role[0].toUpperCase() + me.role.slice(1))}</span></span>
        <CaretDown size={18} className="text-ink-soft transition-transform group-open/me:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="p-2 pt-1">
        {language}
        <button type="button" onClick={onSignOut} className="mt-1 flex min-h-11 w-full items-center gap-2.5 rounded-label px-2 font-medium hover:bg-cloth"><SignOut size={20} aria-hidden="true" />{t("Sign out")}</button>
      </div>
    </details>
  );
}
