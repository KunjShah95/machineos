"use client";

import { useState } from "react";
import { CaretLeft, CaretRight, Checks, PencilSimple, Plus } from "@phosphor-icons/react";
import { act, card, Empty, Figures, Ready, today } from "@/components/business/bits";
import { api, dueDay, useApi, useMe, weekday } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Avatar, Dialog, Field, field, Loading, PageHead, quiet, round, Saver, soft } from "./parts";
import { toast } from "./toast";

type Mark = "present" | "half" | "leave" | "absent";
type Row = { id: string; name: string; work: string; login: boolean; mark: Mark | null; overtime: number };
type Total = { id: string; name: string; work: string; overtime: number } & Record<Mark, number>;
const marks: [Mark, string, string][] = [
  ["present", "Present", "border-ok bg-ok-tint text-ok"], ["half", "Half day", "border-review bg-review-tint text-review"],
  ["leave", "Leave", "border-thread bg-thread-tint text-thread-deep"], ["absent", "Absent", "border-block bg-block-tint text-block"],
];
const move = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

export function Attendance() {
  const t = useT();
  const [tab, setTab] = useState<"day" | "month">("day");
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [day, setDay] = useState(today);
  const me = useMe();
  const boss = me?.role === "admin"; // accounts sees the month totals only
  const sheet = useApi<Row[]>(boss ? `attendance?day=${day}` : null);
  const live = !!me; // the page is prebuilt, so "today" may only be shown once it runs in the browser
  return (
    <>
      <PageHead title={t("Attendance")}>{boss && <button type="button" className={soft} onClick={() => setEditing("new")}><Plus size={18} weight="bold" aria-hidden="true" />{t("Add worker")}</button>}</PageHead>
      <div className="mx-auto max-w-5xl space-y-5 p-4 lg:p-6">
        {boss && <div className="flex gap-2">{([["day", "Mark a day"], ["month", "Month total"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`${quiet} aria-pressed:border-thread aria-pressed:bg-thread-tint aria-pressed:text-thread-deep`}>{t(l)}</button>)}</div>}
        {!live ? <Loading /> : boss && tab === "day" ? <Day day={day} setDay={setDay} sheet={sheet} edit={setEditing} /> : <Month />}
      </div>
      {editing && <Dialog title={t(editing === "new" ? "Add worker" : "Change details")} onClose={() => setEditing(null)}><Person row={editing === "new" ? null : editing} done={() => { setEditing(null); sheet.mutate(); }} /></Dialog>}
    </>
  );
}

function Day({ day, setDay, sheet, edit }: { day: string; setDay: (d: string) => void; sheet: ReturnType<typeof useApi<Row[]>>; edit: (r: Row) => void }) {
  const t = useT();
  const last = day >= today();
  /** Shows the mark at once, and puts the old one back if saving fails. */
  const save = (row: Row, next: Partial<Row>) => {
    const now = { ...row, ...next };
    if (now.mark !== "present" && now.mark !== "half") now.overtime = 0;
    return sheet.mutate(async (rows) => {
      await api("attendance", "POST", { worker_id: row.id, day, mark: now.mark, overtime: now.overtime });
      return rows?.map((r) => (r.id === row.id ? now : r));
    }, { optimisticData: (rows) => (rows ?? []).map((r) => (r.id === row.id ? now : r)), rollbackOnError: true }).catch((e: Error) => toast(t(e.message)));
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label={t("Day before")} className={`${round} hover:bg-cloth-deep`} onClick={() => setDay(move(day, -1))}><CaretLeft size={20} aria-hidden="true" /></button>
        <input type="date" aria-label={t("Date")} value={day} max={today()} onChange={(e) => e.target.value && e.target.value <= today() && setDay(e.target.value)} className={`${field} w-44!`} />
        <button type="button" aria-label={t("Day after")} disabled={last} className={`${round} hover:bg-cloth-deep`} onClick={() => setDay(move(day, 1))}><CaretRight size={20} aria-hidden="true" /></button>
        <span className="font-medium text-ink-soft">{weekday(day)}, {dueDay(day)}</span>
      </div>
      <Ready from={sheet}>{(rows) => {
        const left = rows.filter((r) => !r.mark).length;
        return <>
          <Figures items={marks.map(([k, l]) => [t(l), String(rows.filter((r) => r.mark === k).length)])} />
          {left > 0 && <button type="button" className={`${soft} w-full sm:w-auto`} onClick={() => act(async () => { await api("attendance/rest", "POST", { day }); await sheet.mutate(); }, "Saved", t)}><Checks size={20} aria-hidden="true" />{t("Mark the other {n} present", { n: left })}</button>}
          <ul className={`${card} divide-y divide-line`}>{rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 p-4">
              <Avatar name={r.name} small />
              <div className="min-w-0 flex-1 basis-32"><p className="truncate font-semibold">{r.name}</p>{r.work && <p className="truncate text-ink-soft">{r.work}</p>}</div>
              <button type="button" aria-label={t("Change details for {name}", { name: r.name })} className={`${round} text-ink-soft hover:bg-cloth-deep lg:order-last`} onClick={() => edit(r)}><PencilSimple size={18} aria-hidden="true" /></button>
              <div role="group" aria-label={r.name} className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4 lg:w-auto">{marks.map(([k, l, on]) => <button key={k} type="button" aria-pressed={r.mark === k} onClick={() => save(r, { mark: r.mark === k ? null : k })} className={`min-h-11 rounded-label border px-3 font-medium ${r.mark === k ? on : "border-line text-ink-soft hover:bg-cloth"}`}>{t(l)}</button>)}</div>
              {(r.mark === "present" || r.mark === "half") && <label className="flex w-full items-center gap-2 text-ink-soft lg:w-auto">{t("Extra hours")}<select value={r.overtime} onChange={(e) => save(r, { overtime: +e.target.value })} className={`${field} w-20!`}>{Array.from({ length: 33 }, (_, i) => <option key={i} value={i / 2}>{i / 2}</option>)}</select></label>}
            </li>))}</ul>
          <p className="text-ink-soft">{t("Tap the same mark again to clear it.")}</p>
        </>;
      }}</Ready>
    </>
  );
}

function Month() {
  const t = useT();
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const totals = useApi<Total[]>(`attendance/month?month=${month}`);
  return (
    <>
      <div className="max-w-52"><Field label={t("Month")}><input type="month" value={month} max={today().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className={field} /></Field></div>
      <Ready from={totals}>{(rows) => rows.length ? (
        <ul className={`${card} divide-y divide-line`}>{rows.map((r) => (
          <li key={r.id} className="p-4 sm:flex sm:items-center sm:gap-4">
            <div className="min-w-0 flex-1"><p className="truncate font-semibold">{r.name}</p>{r.work && <p className="truncate text-ink-soft">{r.work}</p>}</div>
            <dl className="mt-2 grid grid-cols-3 gap-3 sm:mt-0 sm:grid-cols-5">{[...marks.map(([k, l]) => [l, r[k]] as const), ["Extra hours", r.overtime] as const].map(([l, v]) => <div key={l}><dt className="text-ink-soft">{t(l)}</dt><dd className="type-data text-lg font-semibold tabular-nums">{v}</dd></div>)}</dl>
          </li>))}</ul>
      ) : <Empty>{t("Nothing here.")}</Empty>}</Ready>
    </>
  );
}

function Person({ row, done }: { row: Row | null; done: () => void }) {
  const t = useT();
  const send = (v: Record<string, string>, active = true) => {
    const body = { name: v.name ?? row!.name, work: v.work ?? "" };
    return row ? api(`attendance/workers/${row.id}`, "PATCH", { ...body, active }) : api("attendance/workers", "POST", body);
  };
  return (
    <>
      <Saver submit={t("Save")} save={(v) => send(v)} after={() => { toast(t("Saved")); done(); }}>
        {row?.login ? <p className="text-ink-soft">{t("{name} has a login. Change the name in Team.", { name: row.name })}</p> : <Field label={t("Name")}><input name="name" required maxLength={120} defaultValue={row?.name} className={field} /></Field>}
        <Field label={t("Work, for example fitter or helper")}><input name="work" maxLength={80} defaultValue={row?.work} className={field} /></Field>
      </Saver>
      {row && !row.login && <button type="button" className={`${quiet} mt-4 w-full`} onClick={() => act(async () => { await send({ name: row.name, work: row.work }, false); done(); }, "Worker removed. Old attendance is kept.", t)}>{t("Remove from the list")}</button>}
    </>
  );
}
