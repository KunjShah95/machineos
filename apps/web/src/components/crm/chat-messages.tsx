"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, ViewTransition, type ReactNode } from "react";
import { ArrowBendUpLeft, ArrowDown, CaretDown, Kanban, UsersThree, WhatsappLogo } from "@phosphor-icons/react";
import { clock, dayOf, isToday, snippet, type FileRef, type Quote } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Attachment, Avatar, quiet } from "./parts";

/** The name in the list grows into the chat heading. Only one of the two may exist at a time. */
export const Name = ({ id, children }: { id: string; children: ReactNode }) => <ViewTransition name={`chat-${id}`} share="morph" default="none"><span className="inline-block max-w-full truncate">{children}</span></ViewTransition>;

/** Customers carry a WhatsApp mark, so an internal note doesn't go to one by mistake. */
export function ChatAvatar({ name, kind }: { name: string; kind: "customer" | "direct" | "group" }) {
  if (kind === "group") return <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-thread text-white"><UsersThree size={22} weight="fill" /></span>;
  return (
    <span className="relative shrink-0">
      <Avatar name={name} />
      {kind === "customer" && <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-ok text-white ring-2 ring-paper"><WhatsappLogo size={13} weight="fill" role="img" aria-label="WhatsApp" /></span>}
    </span>
  );
}

/** One message, whichever kind of chat it came from. `note` replaces the bubble with a line in the middle. */
export type Line = {
  id: string; at: string; mine: boolean; from: string; who?: string | null; kind: string; body: string; files: FileRef[];
  quote?: Quote | null; error?: string | null; ticks?: ReactNode; note?: string;
};

const nameTones = ["text-[#24389c]", "text-[#17553c]", "text-[#7a4508]", "text-[#86203f]", "text-[#17506b]", "text-[#4f3a86]"];
const tone = (name: string) => nameTones[[...name].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % nameTones.length];

function Body({ text, people }: { text: string; people: string[] }) {
  if (!people.length || !text.includes("@")) return text;
  const names = [...people].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text.split(new RegExp(`(@(?:${names.join("|")}))`)).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-thread-deep">{part}</strong> : part));
}

export function Messages({ lines, unread, people = [], showNames, busy, onReply, onTask }: {
  lines: Line[]; unread: number; people?: string[]; showNames?: boolean; busy: boolean; onReply?: (l: Line) => void; onTask: (l: Line) => void;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const divider = useRef<HTMLParagraphElement>(null);
  const stick = useRef(true); // follow new messages only while the reader is at the end
  const [away, setAway] = useState(false);
  const [open, setOpen] = useState("");
  // Fixed when the chat opens. Messages that arrive while reading don't move it.
  const [firstNew] = useState(() => (unread ? lines.filter((l) => !l.mine && !l.note).at(-unread)?.id : undefined));

  const toEnd = (smooth = false) => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: smooth ? "smooth" : "instant" });
  const look = () => {
    const b = box.current;
    if (!b) return;
    stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80;
    setAway(!stick.current);
  };
  useLayoutEffect(() => {
    const b = box.current!;
    b.scrollTop = divider.current ? divider.current.offsetTop - b.clientHeight / 4 : b.scrollHeight;
    stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80;
    // Runs for new messages, and for photos that load late.
    const watch = new ResizeObserver(() => { if (stick.current) b.scrollTop = b.scrollHeight; else setAway(true); });
    watch.observe(list.current!);
    watch.observe(b);
    return () => watch.disconnect();
  }, []);
  const last = lines.at(-1);
  const sent = last?.mine ? last.id : "";
  const before = useRef(sent);
  useEffect(() => {
    if (sent && sent !== before.current) { stick.current = true; toEnd(); }
    before.current = sent;
  }, [sent]);

  return (
    <div className="relative min-h-0 flex-1 bg-cloth">
      <div ref={box} onScroll={look} className="relative h-full overflow-y-auto px-3 py-4 lg:px-8">
        <ol ref={list}>
          {lines.map((m, i) => {
            const prev = lines[i - 1];
            const newDay = !prev || dayOf(prev.at) !== dayOf(m.at);
            const starts = newDay || !!prev.note || prev.from !== m.from || m.id === firstNew;
            return (
              <Fragment key={m.id}>
                {newDay && <li className="flex justify-center py-3"><span className="rounded-full bg-paper px-3 py-0.5 text-sm font-medium text-ink-soft shadow-[0_1px_2px_rgb(18_22_31/0.08)]">{isToday(m.at) ? t("Today") : dayOf(m.at)}</span></li>}
                {m.id === firstNew && <li><p ref={divider} className="my-3 flex items-center gap-3 text-sm font-semibold text-thread-deep before:h-px before:flex-1 before:bg-thread/30 after:h-px after:flex-1 after:bg-thread/30">{t("New messages")}</p></li>}
                {m.note ? <li className="flex justify-center py-1.5"><span className="max-w-[85%] rounded-label bg-cloth-deep px-3 py-1 text-center text-sm text-ink-soft">{m.note}</span></li> : (
                  <li className={`group flex flex-col ${starts ? "mt-2.5" : "mt-0.5"} ${m.mine ? "items-end" : "items-start"}`}>
                    <div className={`flex w-full items-center gap-1 ${m.mine ? "flex-row-reverse" : ""}`}>
                      <div className={`relative flow-root max-w-[min(36rem,84%)] min-w-24 space-y-1.5 rounded-xl px-3 py-1.5 shadow-[0_1px_1.5px_rgb(18_22_31/0.12)] ${m.mine ? "bg-[#dbe4ff]" : "bg-paper"} ${!starts ? "" : m.mine ? "rounded-tr-none before:absolute before:top-0 before:-right-2 before:h-3 before:w-2 before:bg-[#dbe4ff] before:[clip-path:polygon(0_0,100%_0,0_100%)]" : "rounded-tl-none before:absolute before:top-0 before:-left-2 before:h-3 before:w-2 before:bg-paper before:[clip-path:polygon(0_0,100%_0,100%_100%)]"}`}>
                        {starts && showNames && !m.mine && m.who && <p className={`font-semibold ${tone(m.who)}`}>{m.who}</p>}
                        {m.quote && <p className="rounded-md border-l-4 border-thread bg-ink/5 px-2.5 py-1.5"><strong className="block text-sm font-semibold text-thread-deep">{m.quote.sender}</strong><span className="line-clamp-2 text-ink-soft">{t(snippet(m.quote.kind, m.quote.body))}</span></p>}
                        {m.files.map((f) => <Attachment key={f.id} file={f} />)}
                        <div className="text-lg leading-snug break-words whitespace-pre-wrap">
                          <Body text={m.body} people={people} />
                          <span className="type-data float-right mt-1.5 ml-3 flex items-center gap-1 text-sm leading-none whitespace-nowrap text-ink-soft">{m.mine && m.who && `${m.who}, `}{clock(m.at)}{m.ticks}</span>
                        </div>
                        {m.error && <p className="clear-both font-medium text-block">{m.error}</p>}
                      </div>
                      <button type="button" aria-expanded={open === m.id} aria-label={t("Message options")} onClick={() => setOpen(open === m.id ? "" : m.id)} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-cloth-deep hover:text-ink focus-visible:opacity-100 aria-expanded:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"><CaretDown size={18} weight="bold" /></button>
                    </div>
                    {open === m.id && (
                      <div className="flex flex-wrap gap-2 py-2">
                        {onReply && <button type="button" onClick={() => { setOpen(""); onReply(m); }} className={quiet}><ArrowBendUpLeft size={20} aria-hidden="true" />{t("Reply")}</button>}
                        <button type="button" disabled={busy} onClick={() => { setOpen(""); onTask(m); }} className={quiet}><Kanban size={20} aria-hidden="true" />{t("Make a task")}</button>
                      </div>
                    )}
                  </li>
                )}
              </Fragment>
            );
          })}
          {!lines.length && <li className="py-10 text-center text-lg text-ink-soft">{t("No messages yet")}</li>}
        </ol>
      </div>
      {away && <button type="button" aria-label={t("Go to the latest message")} onClick={() => toEnd(true)} className="absolute right-4 bottom-4 grid size-11 place-items-center rounded-full bg-paper text-ink-soft shadow-[0_2px_10px_rgb(18_22_31/0.2)] hover:text-ink"><ArrowDown size={22} weight="bold" /></button>}
    </div>
  );
}
