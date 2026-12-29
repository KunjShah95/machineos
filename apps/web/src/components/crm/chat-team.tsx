"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Checks, Info } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { api, roles, upload, useApi, useMe, type ChatMember, type Quote, type TeamThread } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { ChatBar } from "./chat-bar";
import { ChatHead, useChat } from "./chat-frame";
import { GroupInfo } from "./chat-group";
import { Messages } from "./chat-messages";
import { Loading, Problem, quiet } from "./parts";
import { ask } from "./confirm";

/** One tick: sent. Two: some have read it. Two in blue: everyone has. */
function Ticks({ seq, others }: { seq: number; others: ChatMember[] }) {
  const t = useT();
  const read = others.filter((m) => m.read_seq >= seq);
  const all = read.length > 0 && read.length === others.length;
  const label = all ? t("Read") : read.length ? t("Read by {names}", { names: read.map((m) => m.name).join(", ") }) : t("Sent");
  const Icon = read.length ? Checks : Check;
  return <span title={label}><Icon size={17} weight="bold" role="img" aria-label={label} className={all ? "text-thread" : "text-ink-soft"} /></span>;
}

export function TeamChat({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const me = useMe();
  const { mutate: refresh } = useSWRConfig();
  const { data, error, mutate } = useApi<TeamThread>(`chats/${id}/messages`, 4000);
  const newest = data?.messages.at(-1)?.seq ?? 0;
  const unread = data && me ? data.messages.filter((m) => m.seq > data.chat.read_seq && m.sender_id !== me.id && m.kind !== "event").length : 0;
  const chat = useChat(mutate, unread, () => api(`chats/${id}/seen`, "POST", { seq: newest }));
  const [quote, setQuote] = useState<Quote | null>(null);
  const [info, setInfo] = useState(false);

  if (error) return <div data-open-chat className="flex-1 p-6"><Problem>{t(error.message)}</Problem></div>;
  if (!data || !me) return <div data-open-chat className="flex-1"><Loading /></div>;
  const others = data.members.filter((m) => m.id !== me.id);
  const group = data.chat.kind === "group";
  const other = others[0];
  const relist = () => { mutate(); refresh("chats"); };
  const file = (f: File) => chat.act(() => upload(`chats/${id}/files`, f).then(() => refresh("chats")));
  const closed = !group && !other?.active;

  return (
    <section data-open-chat aria-label={`Chat with ${data.chat.name}`} className="flex min-w-0 flex-1 flex-col">
      <ChatHead id={id} name={data.chat.name} kind={data.chat.kind} about={group ? [t("You"), ...others.map((m) => m.name)].join(", ") : other ? t(roles[other.role]) : ""}>
        {group && <button type="button" aria-label={t("Group info")} onClick={() => setInfo(true)} className={quiet}><Info size={20} aria-hidden="true" /><span className="hidden sm:inline">{t("Group info")}</span></button>}
      </ChatHead>
      <Messages key={String(chat.fresh)} unread={chat.unread} busy={chat.busy} showNames={group} people={data.members.map((m) => m.name)}
        onReply={closed ? undefined : (l) => setQuote({ id: l.id, sender: l.mine ? t("You") : (l.who ?? ""), kind: l.kind, body: l.body })} onTask={(l) => chat.makeTask(l, null)}
        lines={data.messages.map((m) => {
          const mine = m.sender_id === me.id;
          return {
            id: m.id, at: m.at, mine, from: m.sender_id, who: mine ? null : m.sender, kind: m.kind, body: m.body, files: m.files, quote: m.quote,
            ticks: mine && <Ticks seq={m.seq} others={others} />,
            note: m.kind === "event" ? t(m.body, { who: m.sender, name: m.about }) : undefined,
          };
        })} />
      <footer className="space-y-2 bg-cloth px-2 pb-2 lg:px-6 lg:pb-4">
        <Problem>{chat.problem && t(chat.problem)}</Problem>
        {closed ? <p className="rounded-2xl border border-line bg-paper p-4">{t("This teammate is no longer active.")}</p> : (
          <ChatBar id={id} busy={chat.busy} voice={["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]} placeholder={t("Message the team")} people={group ? others.map((m) => m.name) : []}
            quote={quote} onQuoteDone={() => setQuote(null)}
            onSend={async (text) => {
              const ok = await chat.act(() => api(`chats/${id}/messages`, "POST", { text, reply_to: quote?.id ?? null }));
              if (ok) { setQuote(null); refresh("chats"); }
              return ok;
            }}
            onFile={async (f) => { if (await ask(t("Send {name} to {who}?", { name: f.name, who: data.chat.name }), t("Send"), true)) file(f); }} onVoice={file} />
        )}
      </footer>
      {info && <GroupInfo thread={data} me={me.id} onChange={relist} onClose={() => setInfo(false)} onLeft={() => { refresh("chats"); router.replace("/inbox"); }} />}
    </section>
  );
}
