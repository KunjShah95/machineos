"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue } from "react";
import { NotePencil } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { snippet, useApi, useMe, useView, when, type ChatRow, type Customer } from "@/lib/crm";
import { useT, type T } from "@/lib/i18n";
import { useKept, useKeptScroll } from "@/lib/keep";
import { CustomerChat } from "./chat-customer";
import { NewChat } from "./chat-group";
import { ChatAvatar, Name } from "./chat-messages";
import { TeamChat } from "./chat-team";
import { field, Loading, Problem } from "./parts";

const filters = [["all", "All"], ["customers", "Customers"], ["team", "Team"], ["unread", "Unread"]] as const;
type Row = { id: string; href: string; kind: "customer" | "direct" | "group"; name: string; text: string; at: string | null; unread: number; mentioned: boolean };

function customerRow(c: Customer, t: T): Row {
  const text = t(snippet(c.last_kind, c.last_body));
  return { id: c.id, href: `/inbox?c=${c.id}`, kind: "customer", name: c.name, at: c.last_message_at, unread: c.unread, mentioned: false, text: text ? `${c.last_direction === "out" ? `${t("You")}: ` : ""}${text}` : c.company || t("No messages yet") };
}
function teamRow(c: ChatRow, me: string, t: T): Row {
  const who = c.last_sender_id === me ? t("You") : c.last_sender ?? "";
  const text = !c.last_kind ? t("No messages yet") : c.last_kind === "event" ? t(c.last_body!, { who, name: c.last_about ?? "" })
    : `${c.kind === "group" || c.last_sender_id === me ? `${who}: ` : ""}${t(snippet(c.last_kind, c.last_body))}`;
  return { id: c.id, href: `/inbox?g=${c.id}`, kind: c.kind, name: c.name, at: c.last_at, unread: c.unread, mentioned: c.mentioned, text };
}

/** Customer chats (?c=) and team chats (?g=) in one list. */
export function Inbox() {
  const params = useSearchParams();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const customer = params.get("c");
  const team = params.get("g");
  const selected = customer ?? team;
  const t = useT();
  const me = useMe();
  const { view } = useView();
  const office = !view || view === "marketing" || view === "accounts"; // team chats only
  const [q, setQ] = useKept("inbox:q", "");
  const [picked, setShow] = useKept<string>("inbox:show", "all");
  const show = office && picked !== "unread" ? "team" : picked;
  const customers = useApi<Customer[]>(`customers?q=${encodeURIComponent(useDeferredValue(q))}`, 5000);
  const chats = useApi<ChatRow[]>("chats", 5000);
  const ready = customers.data && chats.data && me;
  const [scrollRef, onScroll] = useKeptScroll<HTMLUListElement>("inbox", `${selected}${!ready}`);
  const find = q.trim().toLowerCase();
  const error = customers.error ?? chats.error;
  const rows = !ready ? [] : [
    // Customers who never wrote only show when you look for them.
    ...(office || show === "team" ? [] : customers.data!.filter((c) => c.last_message_at || find || show === "customers" || c.id === customer).map((c) => customerRow(c, t))),
    ...(show === "customers" ? [] : chats.data!.filter((c) => c.name.toLowerCase().includes(find)).map((c) => teamRow(c, me.id, t))),
  ].filter((r) => show !== "unread" || r.unread > 0 || r.id === selected).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));

  return (
    <div className="flex h-full">
      <section aria-label={t("Chats")} className={`${selected ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-paper md:w-80 2xl:w-96`}>
        <div className="space-y-3 p-4 pb-3">
          <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold tracking-tight">{t("Chats")}</h1><Link href="/inbox?new=1" aria-label={t("New chat")} title={t("New chat")} className="grid size-11 place-items-center rounded-full text-thread hover:bg-thread-tint"><NotePencil size={24} /></Link></div>
          <input type="search" aria-label={t("Search chats")} placeholder={t("Search chats")} value={q} onChange={(e) => setQ(e.target.value)} className={`${field} rounded-full! px-4!`} />
          <div className="no-bar flex gap-1.5 overflow-x-auto">{filters.filter(([k]) => !office || k === "team" || k === "unread").map(([k, label]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className="min-h-11 shrink-0 rounded-full bg-cloth px-3.5 font-medium text-ink-soft hover:text-ink aria-pressed:bg-thread-tint aria-pressed:text-thread-deep">{t(label)}</button>)}</div>
        </div>
        <Problem>{error && t(error.message)}</Problem>
        {!ready ? !error && <Loading /> : (
          <ul ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={r.href} transitionTypes={["nav-forward"]} aria-current={r.id === selected ? "true" : undefined} className="flex items-center gap-3.5 rounded-label px-2.5 py-2.5 hover:bg-cloth aria-[current=true]:bg-cloth-deep">
                  <ChatAvatar name={r.name} kind={r.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-3"><strong className="min-w-0 truncate text-lg font-semibold">{r.id === selected ? r.name : <Name id={r.id}>{r.name}</Name>}</strong><span className={`type-data shrink-0 text-sm ${r.unread ? "font-semibold text-thread" : "text-ink-soft"}`}>{r.at && when(r.at)}</span></span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`min-w-0 flex-1 truncate ${r.unread ? "font-medium" : "text-ink-soft"}`}>{r.text}</span>
                      {r.mentioned && <span role="img" aria-label={t("You were mentioned")} className="grid size-6 shrink-0 place-items-center rounded-full bg-thread-tint font-semibold text-thread-deep">@</span>}
                      {r.unread > 0 && <span aria-label={`${r.unread} unread`} className="type-data min-w-6 shrink-0 rounded-full bg-thread px-1.5 text-center font-semibold text-white">{r.unread}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
            {!rows.length && <li className="p-4 text-ink-soft">{t(find ? "No chat matches this search." : show === "unread" ? "You have read everything." : show === "team" ? "Message a teammate or start a group." : me!.role === "service" ? "Customers from your tasks will appear here." : "New WhatsApp messages will appear here.")}</li>}
          </ul>
        )}
      </section>
      {customer ? <CustomerChat key={customer} id={customer} known={customers.data?.find((c) => c.id === customer)} />
        : team ? <TeamChat key={team} id={team} />
        : <div className="hidden flex-1 place-items-center bg-cloth text-lg text-ink-soft md:grid">{t("Choose a chat to read it.")}</div>}
      {params.has("new") && <NewChat onClose={() => router.replace("/inbox")} onMade={(id) => { mutate("chats"); router.replace(`/inbox?g=${id}`); }} />}
    </div>
  );
}
