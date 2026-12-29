"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { GearSix, Printer, QrCode, Truck, UserPlus } from "@phosphor-icons/react";
import { api, dayOf, dueDay, isLate, useApi, useMe, when } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import type { Step } from "@/lib/jobs";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, soft, Tabs } from "../crm/parts";
import { toast } from "../crm/toast";
import { act, card, Empty, Pill, Ready, today, type Product } from "./bits";
import { ChartCard, Columns } from "./charts";
import { LoadPage, type LoadRow } from "./load";
import { Scanner } from "./scan";
import { Steps, type Doing } from "./steps";
import { ask } from "../crm/confirm";

type Job = { id: string; number: string; order_id: string | null; name: string; about: string; qty: number; unit: string; serial: string; due_on: string | null; problem: string; done_at: string | null; created_at: string; machine_id: string | null; order_number: string | null; customer: string | null; steps: Step[] };
type Full = Job & { log: { position: number; started_at: string | null; finished_at: string | null; note: string; by: string }[] };
const nowAt = (j: Job) => j.steps.find((s) => !s.finished)?.name ?? "";
const number = (v: string) => Number(v.replaceAll(",", "") || 0);

export function Factory() {
  const params = useSearchParams();
  const load = params.get("d");
  return load ? <LoadPage key={load} id={load} /> : <Floor />;
}

function Floor() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const me = useMe();
  const jobs = useApi<Job[]>("jobs", 10000);
  const loads = useApi<LoadRow[]>("dispatches", 20000);
  const [tab, setTab] = useState("open");
  const [step, setStep] = useState("");
  const [open, setOpen] = useState<"" | "scan" | "make" | "setup">("");
  const makes = me?.role === "admin" || me?.role === "sales";
  const id = params.get("j");
  return (
    <>
      <PageHead title={t("Factory")}><div className="flex flex-wrap gap-2">
        {me?.role === "admin" && <button type="button" className={quiet} onClick={() => setOpen("setup")}><GearSix size={20} aria-hidden="true" />{t("Steps and PINs")}</button>}
        {makes && <button type="button" className={quiet} onClick={() => setOpen("make")}>{t("Make for stock")}</button>}
        <button type="button" className={primary} onClick={() => setOpen("scan")}><QrCode size={20} weight="bold" aria-hidden="true" />{t("Scan")}</button>
      </div></PageHead>
      <Ready from={jobs}>{(all) => {
        const groups: Record<string, Job[]> = { open: all.filter((j) => !j.done_at), problem: all.filter((j) => j.problem), done: all.filter((j) => j.done_at) };
        const at = Map.groupBy(groups.open, nowAt), names = [...new Set(groups.open.flatMap((j) => j.steps.map((s) => s.name)))].filter((n) => at.has(n));
        const picked = tab === "open" && at.has(step) ? step : "", rows = (groups[tab] ?? []).filter((j) => !picked || nowAt(j) === picked);
        const now = today();
        const finishedByDay = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(now) - (6 - i) * 864e5).toISOString().slice(0, 10)).map((d) => ({ label: dueDay(d), value: all.filter((j) => j.done_at && new Date(j.done_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === d).length }));
        return <div className="max-w-5xl space-y-4 p-4 lg:p-6">
          <div className="overflow-x-auto"><Tabs value={tab} onChange={setTab} options={[["open", t("On the floor"), groups.open.length], ["problem", t("Problems"), groups.problem.length], ["done", t("Finished"), groups.done.length], ["loads", t("Loading and sent"), loads.data?.filter((l) => !l.sent_at).length ?? 0]]} /></div>
          {tab !== "loads" && finishedByDay.some((d) => d.value > 0) && <ChartCard title={t("Finished, last 7 days")} note={t("Job cards finished each day.")}><Columns data={finishedByDay} format={String} height={170} /></ChartCard>}
          {tab === "loads" ? <Ready from={loads}>{(list) => <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-line">{list.map((l) => (
            <li key={l.id}><Link href={`/factory?d=${l.id}`} transitionTypes={["nav-forward"]} className="flex min-h-18 items-center gap-4 px-4 py-3 hover:bg-cloth sm:px-5"><Truck size={26} className="shrink-0 text-thread" aria-hidden="true" />
              <span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{l.customer}</strong><span className="block truncate text-ink-soft">{[l.number, l.order_number, l.city, l.vehicle_no].filter(Boolean).join(", ")}</span></span>
              <span className="flex flex-col items-end gap-1"><span className="type-data">{t("{n} loaded", { n: l.pieces })}</span>{l.sent_at ? <Pill tone="ok">{t("Sent {day}", { day: dayOf(l.sent_at) })}</Pill> : <Pill tone="wait">{t("Loading")}</Pill>}</span></Link></li>))}</ul> : <Empty>{t("Open an order and choose Load by scanning.")}</Empty>}</div>}</Ready>
          : <>
            {tab === "open" && names.length > 0 && <ul aria-label={t("Where work stands")} className="no-bar flex gap-3 overflow-x-auto pb-1">{names.map((n) => (
              <li key={n}><button type="button" aria-pressed={n === picked} onClick={() => setStep(n === picked ? "" : n)} className={`${card} min-w-32 px-4 py-3 text-left hover:border-thread aria-pressed:border-thread aria-pressed:bg-thread-tint`}><span className="type-data block text-2xl font-semibold">{at.get(n)!.length}</span><span className="block whitespace-nowrap text-ink-soft">{t(n)}</span></button></li>))}</ul>}
            <div className={`${card} overflow-hidden`}>{rows.length ? <ul className="divide-y divide-line">{rows.map((j) => (
              <li key={j.id}><Link href={`/factory?j=${j.id}`} scroll={false} className="block px-4 py-3.5 hover:bg-cloth sm:px-5">
                <span className="flex items-start gap-4"><span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{j.name}{j.serial && `, ${j.serial}`}</strong><span className="block truncate text-ink-soft">{[j.number, j.qty !== 1 && `${j.qty} ${j.unit}`, j.customer ?? t("For stock")].filter(Boolean).join(", ")}</span></span>
                  <span className="flex flex-col items-end gap-1">{j.done_at ? <Pill tone="ok">{t("Finished")}</Pill> : j.problem ? <Pill tone="bad">{t("Problem")}</Pill> : <Pill tone={j.steps[0].started ? "blue" : "plain"}>{t(nowAt(j))}</Pill>}{j.due_on && !j.done_at && <span className={`type-data ${isLate(j.due_on) ? "font-semibold text-block" : "text-ink-soft"}`}>{t(isLate(j.due_on) ? "Late, {day}" : "Due {day}", { day: dueDay(j.due_on) })}</span>}</span></span>
                <Track steps={j.steps} />
                {j.problem && <span className="mt-2 block text-block">{j.problem}</span>}
              </Link></li>))}</ul> : <Empty>{t(tab === "open" && !picked ? "Open an order and choose Make job cards. Print them, and workers scan the code to start and finish each step." : "Nothing here.")}</Empty>}</div></>}
        </div>;
      }}</Ready>
      {id && <JobDialog key={id} id={id} changed={() => jobs.mutate()} onClose={() => router.replace("/factory", { scroll: false })} />}
      {open === "scan" && <FindDialog onClose={() => setOpen("")} />}
      {open === "make" && <Dialog title={t("Make for stock")} onClose={() => setOpen("")}><ForStock onDone={(made) => { setOpen(""); jobs.mutate(); router.push(`/factory?j=${made}`, { scroll: false }); }} /></Dialog>}
      {open === "setup" && <Dialog title={t("Steps and PINs")} onClose={() => setOpen("")}><Setup /></Dialog>}
    </>
  );
}
/** One block for each step: done, being worked on, or still to come. */
export function Track({ steps }: { steps: Step[] }) {
  const t = useT();
  const done = steps.filter((s) => s.finished).length;
  return <span role="img" aria-label={t("{done} of {all} steps finished", { done, all: steps.length })} className="mt-2.5 flex gap-1">{steps.map((s) => <span key={s.position} title={s.name} className={`h-2 flex-1 rounded-full ${s.finished ? "bg-ok" : s.started ? "bg-thread" : "bg-cloth-deep"}`} />)}</span>;
}

/** Opens whatever was scanned. */
export function FindDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const find = async (code: string) => {
    setState({ busy: true });
    try {
      const r = await api<{ kind: "job" | "machine"; id: string }>(`scan?code=${encodeURIComponent(code)}`);
      onClose();
      router.push(r.kind === "job" ? `/factory?j=${r.id}` : `/machines?m=${r.id}`);
    } catch (e) { setState({ error: (e as Error).message }); }
  };
  return <Dialog title={t("Scan")} onClose={onClose}><p className="mb-4 text-ink-soft">{t("Scan the code on a job card or a machine to open it.")}</p><Scanner onCode={find} busy={state.busy} /><div className="mt-3"><Problem>{state.error && t(state.error)}</Problem></div></Dialog>;
}

function JobDialog({ id, changed, onClose }: { id: string; changed: () => void; onClose: () => void }) {
  const t = useT();
  const me = useMe();
  const job = useApi<Full>(`jobs/${id}`);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const makes = me?.role === "admin" || me?.role === "sales";
  const run = async (body: object) => {
    setState({ busy: true });
    try { await api(`jobs/${id}/step`, "POST", body); setState({}); } catch (e) { setState({ error: (e as Error).message }); }
    job.mutate(); changed();
  };
  return (
    <Dialog title={job.data?.number ?? t("Job card")} onClose={onClose}>
      <Ready from={job}>{(j) => <div className="space-y-5">
        <div><p className="text-xl font-semibold">{j.name}</p><p className="text-ink-soft">{[`${j.qty} ${j.unit}`, j.serial, j.customer ?? t("For stock"), j.due_on && t("Due {day}", { day: dueDay(j.due_on) })].filter(Boolean).join(", ")}</p>{j.about && <p className="mt-1 whitespace-pre-line">{j.about}</p>}</div>
        {j.problem && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-block-tint p-4 text-block"><p><strong>{t("Problem")}:</strong> {j.problem}</p><button type="button" disabled={state.busy} className={quiet} onClick={() => run({ action: "fixed" })}>{t("Problem solved")}</button></div>}
        <Steps steps={j.steps} qty={j.qty} unit={j.unit} busy={state.busy} undo={!j.done_at} onDo={(d: Doing) => run(d)} />
        <Problem>{state.error && t(state.error)}</Problem>
        <div className="flex flex-wrap gap-2">
          {!j.done_at && <a href={`/api/jobs/${id}/pdf`} target="_blank" rel="noopener" className={quiet}><Printer size={20} aria-hidden="true" />{t("Print card")}</a>}
          {j.order_id && <Link href={`/orders?o=${j.order_id}`} className={quiet}>{t("Order")} {j.order_number}</Link>}
          {j.machine_id && me?.role !== "accounts" && <Link href={`/machines?m=${j.machine_id}`} className={quiet}>{t("Machine")}</Link>}
          {makes && !j.done_at && <button type="button" className={`${quiet} text-block`} onClick={async () => { if (await ask(t("Cancel this job card? Its code stops working."), t("Cancel card"))) api(`jobs/${id}/cancel`, "POST").then(() => { changed(); onClose(); }, (e) => setState({ error: e.message })); }}>{t("Cancel card")}</button>}
        </div>
        {!j.done_at && !j.problem && <details><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Report a problem")}</summary><Saver submit={t("Save")} after={() => {}} save={(v) => run({ action: "problem", note: v.note })}><Field label={t("What is wrong?")}><input name="note" required minLength={3} maxLength={300} className={field} /></Field></Saver></details>}
        {j.log.some((l) => l.started_at) && <section><h3 className="font-semibold">{t("What happened")}</h3><ul className="mt-2 divide-y divide-line">{j.log.filter((l) => l.started_at).map((l) => <li key={l.position} className="flex justify-between gap-3 py-2"><span><span className="font-medium">{t(j.steps[l.position]?.name ?? "")}</span><span className="block text-ink-soft">{[l.by, l.note].filter(Boolean).join(", ")}</span></span><span className="type-data shrink-0 text-right text-ink-soft">{when(l.started_at!)}{l.finished_at && ` - ${when(l.finished_at)}`}</span></li>)}</ul></section>}
      </div>}</Ready>
    </Dialog>
  );
}

/** Quantity, one card each or one for all, serial numbers and a date. The same for an order and for stock. */
export function CardFields({ left }: { left?: number }) {
  const t = useT();
  const [each, setEach] = useState(true);
  return <>
    <div className="grid grid-cols-2 gap-4"><Field label={t("How many")}><input name="qty" required inputMode="decimal" pattern="[0-9,]+(\.[0-9]{1,3})?" defaultValue={left} className={field} /></Field><Field label={t("Finish by")}><input name="due_on" type="date" className={field} /></Field></div>
    <Field label={t("Cards")}><select name="each" value={each ? "1" : ""} onChange={(e) => setEach(!!e.target.value)} className={field}><option value="1">{t("One card for each piece")}</option><option value="">{t("One card for the whole batch")}</option></select></Field>
    {each && <Field label={t("First serial number (optional)")}><input name="serial_from" maxLength={60} placeholder="SS-1001" className={field} /><span className="mt-1 block text-ink-soft">{t("The next cards count up from it. A finished piece with a serial number is added to Machines.")}</span></Field>}
  </>;
}
export const cardsFrom = (v: Record<string, string>) => ({ qty: number(v.qty), each: !!v.each, serial_from: v.serial_from ?? "", due_on: v.due_on || null });
function ForStock({ onDone }: { onDone: (id: string) => void }) {
  const t = useT();
  const { data: products } = useApi<Product[]>("products");
  return <Saver submit={t("Make job cards")} after={() => {}} save={async (v) => { const r = await api<{ id: string; made: number }>("jobs", "POST", { product_id: v.product_id, ...cardsFrom(v) }); toast(t("{n} job cards made", { n: r.made })); onDone(r.id); }}>
    <p className="text-ink-soft">{t("Finished pieces go into your finished goods stock.")}</p>
    <Field label={t("Product")}><select name="product_id" required className={field}><option value="">{t("Choose a product")}</option>{products?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
    <CardFields />
  </Saver>;
}

type Worker = { id: string; name: string; work: string; pin: string | null };
function Setup() {
  const t = useT();
  const workers = useApi<Worker[]>("jobs/workers");
  const steps = useApi<{ steps: string[]; products: { id: string; name: string; steps: string[] | null }[] }>("jobs/steps");
  const [product, setProduct] = useState("");
  const pin = (w: Worker) => act(() => api(`jobs/workers/${w.id}/pin`, "POST").then(() => workers.mutate()), "PIN changed", t);
  return <div className="space-y-8">
    <section><h3 className="text-xl font-semibold">{t("Worker PINs")}</h3><p className="mt-1 text-ink-soft">{t("A worker needs only this number and a phone. It shows who did each step.")}</p>
      <Ready from={workers}>{(list) => <ul className="mt-3 divide-y divide-line">{list.map((w) => <li key={w.id} className="flex min-h-14 items-center gap-3 py-1.5"><span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{w.name}</strong><span className="text-ink-soft">{w.work}</span></span>{w.pin && <span className="type-data text-2xl font-semibold tracking-[0.2em]">{w.pin}</span>}<button type="button" className={w.pin ? quiet : soft} onClick={async () => { if (!w.pin || await ask(t("Give {name} a new PIN? The old one stops working.", { name: w.name }), t("New PIN"), true)) pin(w); }}>{t(w.pin ? "New PIN" : "Give a PIN")}</button></li>)}</ul>}</Ready>
      <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center gap-2 py-2 font-medium"><UserPlus size={20} aria-hidden="true" />{t("Add a worker")}</summary><Saver submit={t("Add and give a PIN")} after={() => workers.mutate()} save={(v) => api("jobs/workers", "POST", v)}><div className="grid grid-cols-2 gap-4"><Field label={t("Name")}><input name="name" required maxLength={120} className={field} /></Field><Field label={t("Work")}><input name="work" maxLength={80} placeholder={t("Fitter, welder")} className={field} /></Field></div></Saver></details></section>
    <section><h3 className="text-xl font-semibold">{t("Steps on a job card")}</h3>
      <Ready from={steps}>{(s) => { const p = s.products.find((x) => x.id === product), list = p ? p.steps ?? s.steps : s.steps; return <>
        <Saver key={product + list.join()} submit={t("Save steps")} after={() => { steps.mutate(); }} save={async (v) => { const lines = v.steps.split("\n").map((x) => x.trim()).filter(Boolean); await (p ? api(`jobs/steps/${p.id}`, "PUT", { steps: lines }) : api("jobs/steps", "PUT", lines)); }}>
          <Field label={t("For")}><select value={product} onChange={(e) => setProduct(e.target.value)} className={field}><option value="">{t("Everything you make")}</option>{s.products.map((x) => <option key={x.id} value={x.id}>{x.name}{x.steps ? " *" : ""}</option>)}</select></Field>
          <Field label={t("One step on each line, in order")}><textarea name="steps" required rows={7} defaultValue={list.join("\n")} className={field} /></Field>
        </Saver>
        {p?.steps && <button type="button" className={`${quiet} mt-3`} onClick={() => act(() => api(`jobs/steps/${p.id}`, "PUT", { steps: null }).then(() => steps.mutate()), "Saved", t)}>{t("Use the usual steps")}</button>}
        <p className="mt-3 text-ink-soft">{t("Cards already printed keep their old steps.")}</p></>; }}</Ready></section>
  </div>;
}
