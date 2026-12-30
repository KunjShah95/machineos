"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { api, snippet } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { ChatAvatar, Name, type Line } from "./chat-messages";
import { toast } from "./toast";

/** What customer and team chats share: loading fresh, marking read, one action at a time, and turning a message into a task. */
export function useChat(reload: () => Promise<unknown>, unread: number, markSeen: () => Promise<unknown>) {
  const t = useT();
  const router = useRouter();
  const { mutate: refresh } = useSWRConfig();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  // A chat opened before shows its saved copy first. The "New messages" line waits for the fresh one.
  const [fresh, setFresh] = useState(false);
  const seen = useRef(markSeen);
  const load = useRef(reload);
  useEffect(() => { seen.current = markSeen; load.current = reload; });
  useEffect(() => {
    let here = true;
    load.current().then(() => { if (here) setFresh(true); }, () => {});
    return () => { here = false; };
  }, []);
  useEffect(() => {
    if (!fresh || !unread) return;
    seen.current().then(() => { load.current(); refresh((k) => typeof k === "string" && (k === "chats" || k.startsWith("overview") || k.startsWith("customers?"))); }, () => {});
  }, [fresh, unread, refresh]);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    try { await work(); return true; } catch (e) { setProblem((e as Error).message); return false; } finally { setBusy(false); reload(); }
  };
  const makeTask = (l: Line, customer: string | null) => act(async () => {
    const made = await api<{ id: string }>("tasks", "POST", { title: t(snippet(l.kind, l.body)).slice(0, 200), customer_id: customer });
    toast(t("Task added"), { label: t("Open"), run: () => router.push(`/tasks?t=${made.id}`, { transitionTypes: ["nav-forward"] }) });
  });
  return { fresh, unread, problem, busy, act, makeTask };
}

export function ChatHead({ id, name, kind, about, children }: { id: string; name: string; kind: "customer" | "direct" | "group"; about: string; children?: ReactNode }) {
  const t = useT();
  return (
    <header className="@container flex flex-wrap items-center gap-2 border-b border-line bg-paper px-2 py-2.5 md:px-4">
      <Link href="/inbox" transitionTypes={["nav-back"]} aria-label={t("Back to chats")} className="grid size-11 shrink-0 place-items-center md:hidden"><ArrowLeft size={22} /></Link>
      <ChatAvatar name={name} kind={kind} />
      <div className="ml-1 min-w-0 flex-1"><h1 className="truncate text-lg leading-tight font-semibold"><Name id={id}>{name}</Name></h1><p className="truncate text-ink-soft">{about}</p></div>
      {kind === "customer" ? (
        <div className="flex w-full items-center justify-end gap-2 @min-[36rem]:w-auto @max-[36rem]:justify-between @max-[36rem]:border-t @max-[36rem]:border-line @max-[36rem]:pt-2">{children}</div>
      ) : children}
    </header>
  );
}
