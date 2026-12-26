"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell as BellIcon } from "@phosphor-icons/react";
import { api, isToday, clock, dayOf, useApi, useMe } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { rupees } from "@/lib/money";
import { noticeKinds, type Notice, type NoticeKind } from "@/lib/notices";
import { useStored } from "@/lib/stored";
import { Dialog, Loading, Problem } from "./parts";
import { toast } from "./toast";

type Notices = { items: Notice[]; seen: string; now: string; off: NoticeKind[]; kinds: NoticeKind[] };
const useNotices = () => useApi<Notices>("notices", 20000);
const usePopups = () => useStored(`notice-popups:${useMe()?.id ?? ""}`, false);
const isNew = (n: Notice, seen: string) => Date.parse(n.at) > Date.parse(seen);
const detail = (n: Notice) => [n.about, n.amount !== null && rupees(n.amount)].filter(Boolean).join(", ");

export function Bell() {
  const t = useT();
  const { data } = useNotices();
  const [open, setOpen] = useState(false);
  const fresh = data?.items.filter((n) => isNew(n, data.seen)).length ?? 0;
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={fresh ? t("Notifications, {n} new", { n: fresh }) : t("Notifications")} className="relative grid size-11 shrink-0 place-items-center rounded-label hover:bg-cloth">
      <BellIcon size={26} weight={fresh ? "fill" : "regular"} className={fresh ? "text-thread" : ""} aria-hidden="true" />
      {fresh > 0 && <span aria-hidden="true" className="type-data absolute top-0.5 right-0 min-w-5 rounded-full bg-block px-1 text-center text-sm font-semibold text-white">{fresh > 99 ? "99+" : fresh}</span>}
    </button>
    {open && <List onClose={() => setOpen(false)} />}
  </>;
}

function List({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { data, error, mutate } = useNotices();
  const [seen] = useState(data?.seen); // what was new when this opened stays marked while it is open
  const [popups, setPopups] = usePopups();
  const read = data?.now;
  useEffect(() => { if (read) api("notices/seen", "POST", { at: new Date(read).toISOString() }).then(() => mutate(), () => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on opening
  const toggle = async (kind: NoticeKind, on: boolean) => {
    if (!data) return;
    try { await api("notices/off", "PUT", { off: on ? data.off.filter((k) => k !== kind) : [...data.off, kind] }); } catch (e) { toast(t((e as Error).message)); }
    mutate();
  };
  const allow = async (on: boolean) => {
    if (on && (!("Notification" in window) || (await Notification.requestPermission()) !== "granted")) return toast(t("Your browser is blocking pop-ups. Allow notifications for this site in its settings."));
    setPopups(on);
  };
  const row = "flex min-h-11 items-center gap-3";
  return (
    <Dialog title={t("Notifications")} onClose={onClose}>
      {error && !data ? <Problem>{t(error.message)}</Problem> : !data ? <Loading /> : <>
        {data.items.length ? <ul className="divide-y divide-line">{data.items.map((n) => {
          const kind = noticeKinds[n.kind], unread = isNew(n, seen ?? data.seen);
          return <li key={n.kind + n.id + n.at}><Link href={kind.href(n.id)} onClick={onClose} transitionTypes={["nav-forward"]} className="flex items-start gap-3 rounded-label px-2 py-3 hover:bg-cloth">
            <span className={`mt-2 size-2.5 shrink-0 rounded-full ${unread ? "bg-thread" : "bg-transparent"}`} aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className={`block ${unread ? "font-semibold" : "font-medium"}`}>{t(kind.text, { who: n.who })}{unread && <span className="sr-only"> ({t("New")})</span>}</span>{detail(n) && <span className="block truncate text-ink-soft">{detail(n)}</span>}</span>
            <time dateTime={n.at} className="type-data shrink-0 text-ink-soft">{isToday(n.at) ? clock(n.at) : dayOf(n.at)}</time>
          </Link></li>;
        })}</ul> : <p className="py-8 text-center text-ink-soft">{t("You're up to date.")}</p>}
        <details className="mt-4 border-t border-line pt-2"><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Choose notifications")}</summary>
          <label className={row}><input type="checkbox" checked={popups} onChange={(e) => allow(e.target.checked)} className="size-5 accent-thread" />{t("Show pop-ups on this device while MachineOS is open")}</label>
          <fieldset className="mt-2 border-t border-line pt-2"><legend className="sr-only">{t("Choose notifications")}</legend>{data.kinds.map((k) => <label key={k} className={row}><input type="checkbox" checked={!data.off.includes(k)} onChange={(e) => toggle(k, e.target.checked)} className="size-5 accent-thread" />{t(noticeKinds[k].label)}</label>)}</fieldset>
        </details>
      </>}
    </Dialog>
  );
}

/** Shows a system pop-up for anything that arrives while the person is in another window or tab. */
export function NoticePopups() {
  const t = useT();
  const { data } = useNotices();
  const [popups] = usePopups();
  const last = useRef<string>(undefined);
  useEffect(() => {
    if (!data) return;
    const since = last.current;
    last.current = data.now;
    if (!since || !popups || !document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
    for (const n of data.items.filter((x) => isNew(x, since)).slice(0, 3)) {
      try {
        const shown = new Notification(t(noticeKinds[n.kind].text, { who: n.who }), { body: detail(n), tag: n.kind + n.id });
        shown.onclick = () => { window.focus(); window.location.assign(noticeKinds[n.kind].href(n.id)); };
      } catch { return; } // Android Chrome only allows these from a service worker
    }
  }, [data, popups, t]);
  return null;
}
