"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, Check, CheckCircle, GearSix, Kanban, MagnifyingGlass, WarningCircle } from "@phosphor-icons/react";
import { api, customerStages, dueDay, longDay, roles, snippet, useMe, useOverview, useView, weekday, when, type Overview } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { setKept } from "@/lib/keep";
import { Bell } from "./notices";
import { Avatar, field, Loading, primary, Problem, soft, Tabs, useStageName } from "./parts";
import { OfficeToday } from "./today-office";
import { ServiceToday } from "./today-service";
import { toast } from "./toast";

const HIDE = "setup-hidden";
const card = "rounded-2xl border border-line bg-paper";
const forward = ["nav-forward"];

/** Admin sees the whole company, sales their own desk, service their jobs, marketing and accounts their figures. */
export function Today() {
  const { view } = useView();
  if (!view) return <Loading />;
  if (view === "marketing" || view === "accounts") return <OfficeToday key={view} view={view} />;
  return view === "service" ? <ServiceToday /> : <Desk key={view} admin={view === "admin"} />;
}

function Desk({ admin }: { admin: boolean }) {
  const t = useT();
  const router = useRouter();
  const me = useMe();
  const { data, error, mutate } = useOverview();
  const [hidden, setHidden] = useState(() => typeof window !== "undefined" && localStorage.getItem(HIDE) === "1");
  const [show, setShow] = useState("all");
  if (!data) return error ? <div className="p-8"><Problem>{t(error.message)}</Problem></div> : <Loading />;

  const finish = async (task: Overview["due"][number]) => {
    try {
      await api(`tasks/${task.id}`, "PATCH", { stage: "done" });
      toast(t("Moved to {stage}", { stage: t("Done") }), { label: t("Undo"), run: () => api(`tasks/${task.id}`, "PATCH", { stage: task.stage }).then(() => mutate(), (e) => toast(t(e.message))) });
    } catch (e) { toast(t((e as Error).message)); }
    mutate();
  };
  const steps = [
    { done: !!me?.kind, title: "Choose your business type", text: "It decides which parts of the app you see.", href: "/setup" },
    { done: data.company_ready, title: "Add company details", text: "They print on your quotations and invoices.", href: "/settings?s=company" },
    { done: data.connected, title: "Connect WhatsApp", text: "Customer messages will arrive here.", href: "/settings?s=whatsapp" },
    { done: data.members > 1, title: "Add a teammate", text: "They get a link and choose their own password.", href: "/team" },
    { done: data.customers > 0, title: "Add a customer", text: "Start with someone you are quoting now.", href: "/customers?add=1" },
  ];
  const next = steps.findIndex((s) => !s.done);
  const chats = data.waiting.length + data.failed.length;
  const n = Object.fromEntries(data.stages.map((s) => [s.stage, s.n]));
  const total = chats + data.due.length;
  const figures: { label: string; n: number; href: string; stage?: string }[] = [
    { label: "Waiting for reply", n: data.waiting.length, href: "/inbox" },
    { label: "Tasks due", n: data.due.length, href: "/tasks" },
    ...(admin ? [] : [{ label: "Customers to follow up", n: n.follow_up ?? 0, href: "/customers", stage: "follow_up" }]),
    { label: "Customers quoted", n: n.quoted ?? 0, href: "/customers", stage: "quoted" },
    ...(admin ? [{ label: "Customers won", n: n.won ?? 0, href: "/customers", stage: "won" }] : []),
  ];
  const find = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setKept("customers:q", String(new FormData(e.currentTarget).get("q")));
    setKept("customers:stage", "");
    router.push("/customers", { transitionTypes: forward });
  };
  const row = "flex flex-wrap items-center gap-x-3.5 gap-y-3 px-4 py-3.5 sm:flex-nowrap sm:px-5";
  const words = "min-w-0 flex-1 basis-48";

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pt-6 pb-10 sm:px-6 lg:px-8 lg:pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div><p className="text-ink-soft">{longDay()}</p><h1 className="text-[2rem] leading-tight font-semibold tracking-tight">{total ? t(total === 1 ? "1 thing needs you" : "{n} things need you", { n: total }) : t("Nothing needs you right now")}</h1></div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <form role="search" onSubmit={find} className="relative flex-1 sm:w-72"><MagnifyingGlass size={20} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-soft" /><input name="q" type="search" aria-label={t("Search customers")} placeholder={t("Search customers")} className={`${field} rounded-full! pl-10.5!`} /></form>
          <Bell /><Link href="/settings" aria-label={t("Settings")} transitionTypes={forward} className="grid size-11 shrink-0 place-items-center lg:hidden"><GearSix size={26} /></Link>
        </div>
      </header>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {figures.map((f, i) => (
          <li key={f.label}>
            <Link href={f.href} onClick={() => f.stage && setKept("customers:stage", f.stage)} transitionTypes={forward} className={`group flex h-full min-h-32 flex-col justify-between rounded-2xl p-4 transition-[box-shadow,transform] duration-150 active:scale-[0.99] sm:p-5 ${i ? "border border-line bg-paper hover:shadow-[0_6px_18px_rgb(18_22_31/0.07)]" : "figure-lead text-white"}`}>
              <span className="flex items-start justify-between gap-2"><span className={`font-medium ${i ? "text-ink-soft" : ""}`}>{t(f.label)}</span><span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${i ? "border border-line" : "bg-white text-thread"}`}><ArrowUpRight size={16} weight="bold" /></span></span>
              <span className="type-data text-[2.75rem] leading-none font-semibold">{f.n}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid items-start gap-5 lg:grid-cols-[1.75fr_1fr]">
        <section className={`${card} overflow-hidden`}>
          <div className="border-b border-line p-3 sm:px-4">
            <Tabs value={show} onChange={setShow} options={[["all", t("All"), total], ["chats", t("Chats"), chats], ["tasks", t("Tasks"), data.due.length]]} />
          </div>
          <ul className="divide-y divide-line">
            {show !== "tasks" && data.failed.map((m) => (
              <li key={`f${m.id}`} className={row}>
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-block-tint text-block"><WarningCircle size={22} aria-hidden="true" /></span>
                <p className={words}><strong className="text-lg font-semibold">{m.name}</strong><span className="block truncate text-block">{t("Not delivered: {text}", { text: t(snippet(m.kind, m.body)) })}</span></p>
                <Link href={`/inbox?c=${m.id}`} transitionTypes={forward} className={soft}>{t("Check")}</Link>
              </li>
            ))}
            {show !== "tasks" && data.waiting.map((w) => (
              <li key={w.id} className={row}>
                <Avatar name={w.name} />
                <p className={words}><strong className="text-lg font-semibold">{w.name}</strong> <span className="text-ink-soft">{w.company}</span>{!w.owner_id && <span className="ml-2 inline-block rounded-full bg-review-tint px-2 text-sm font-medium text-review">{t("Unassigned")}</span>}<span className="block truncate text-ink-soft">{t(snippet(w.kind, w.body))}</span></p>
                <span className="type-data shrink-0 text-ink-soft">{when(w.at)}</span>
                <Link href={`/inbox?c=${w.id}`} transitionTypes={forward} className={soft}>{t("Reply")}</Link>
              </li>
            ))}
            {show !== "chats" && data.due.map((d) => (
              <li key={d.id} className={row}>
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-cloth text-ink-soft"><Kanban size={21} aria-hidden="true" /></span>
                <Link href={`/tasks?t=${d.id}`} transitionTypes={forward} className={`${words} hover:underline`}><strong className="text-lg font-semibold">{d.title}</strong><span className="block text-ink-soft">{d.customer}</span></Link>
                <span className={`type-data shrink-0 rounded-full px-2.5 py-0.5 font-medium ${d.due_on < data.today ? "bg-block-tint text-block" : "bg-review-tint text-review"}`}>{d.due_on < data.today ? t("Late, {day}", { day: dueDay(d.due_on) }) : t("Today")}</span>
                <button type="button" onClick={() => finish(d)} className={soft}><Check size={18} weight="bold" aria-hidden="true" />{t("Done")}</button>
              </li>
            ))}
            {!(show === "chats" ? chats : show === "tasks" ? data.due.length : total) && <li className="px-5 py-10 text-center text-lg text-ink-soft">{t("Every customer has an answer and no task is due.")}</li>}
          </ul>
        </section>

        <div className="space-y-5">
      {admin && next >= 0 && !hidden && (
        <section className={`${card} p-5`}>
          <div className="flex items-center justify-between gap-4"><h2 className="text-lg font-semibold">{t("Get ready in {n} steps", { n: steps.length })}</h2><button type="button" onClick={() => { localStorage.setItem(HIDE, "1"); setHidden(true); }} className="min-h-11 px-2 text-ink-soft hover:text-ink">{t("Hide this")}</button></div>
          <ol className="mt-2 grid gap-4">
            {steps.map((s, i) => (
              <li key={s.title} className="flex flex-col items-start">
                <span aria-hidden="true" className={`mb-3 h-1.5 w-full rounded-full ${s.done ? "bg-ok" : i === next ? "bg-thread" : "bg-cloth-deep"}`} />
                <strong className="flex items-center gap-1.5 text-lg font-semibold">{t(s.title)}{s.done && <CheckCircle size={20} weight="fill" className="text-ok" role="img" aria-label={t("Done")} />}</strong>
                <span className="text-ink-soft">{t(s.text)}</span>
                {i === next && <Link href={s.href} transitionTypes={forward} className={`${primary} mt-3`}>{t(s.title)}</Link>}
              </li>
            ))}
          </ol>
          {!data.customers && <Link href="/settings?s=sample" transitionTypes={forward} className="mt-4 flex min-h-11 items-center text-thread-deep underline">{t("Try it with sample data first")}</Link>}
        </section>
      )}
          <Week days={data.week} />
          {data.later.length > 0 && (
            <section className={`${card} p-5`}>
              <h2 className="text-lg font-semibold">{t("Coming up")}</h2>
              <ul className="mt-2 -mb-2 divide-y divide-line">
                {data.later.map((d) => <li key={d.id}><Link href={`/tasks?t=${d.id}`} transitionTypes={forward} className="flex min-h-12 items-center justify-between gap-4 py-2 hover:underline"><span>{d.title}</span><span className="type-data shrink-0 text-ink-soft">{dueDay(d.due_on)}</span></Link></li>)}
              </ul>
            </section>
          )}
        </div>
      </div>

      {admin && data.workload.length > 1 && <Workload people={data.workload} />}
      {data.customers > 0 && <Seam stages={data.stages} />}
    </div>
  );
}

/** Who is carrying what. Late work first. */
function Workload({ people }: { people: Overview["workload"] }) {
  const t = useT();
  const cell = "type-data px-3 py-3 text-right text-lg";
  return (
    <section className={`${card} overflow-x-auto p-5`}>
      <h2 className="text-lg font-semibold">{t("Team workload")}</h2>
      <table className="mt-2 w-full">
        <thead><tr className="text-ink-soft"><th scope="col" className="py-2 text-left font-medium">{t("Name")}</th>{["Replies waiting", "Open tasks", "Late tasks"].map((h) => <th key={h} scope="col" className="px-3 py-2 text-right font-medium">{t(h)}</th>)}</tr></thead>
        <tbody className="divide-y divide-line border-t border-line">
          {people.map((p) => (
            <tr key={p.id}>
              <th scope="row" className="py-3 text-left font-normal"><span className="flex items-center gap-3"><Avatar name={p.name} small /><span><strong className="block font-semibold">{p.name}</strong><span className="text-sm text-ink-soft">{t(roles[p.role])}</span></span></span></th>
              <td className={cell}>{p.replies}</td><td className={cell}>{p.open}</td><td className={`${cell} ${p.late ? "font-semibold text-block" : ""}`}>{p.late}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Messages received per day. Labels only the busiest day and today; the rest show on hover or focus. */
function Week({ days }: { days: Overview["week"] }) {
  const t = useT();
  const most = Math.max(...days.map((d) => d.n));
  const top = days.findIndex((d) => d.n === most);
  return (
    <section className={`${card} p-5`}>
      <h2 className="text-lg font-semibold">{t("Messages received")}</h2>
      <p className="text-ink-soft">{t("Last 7 days: {n}", { n: days.reduce((sum, d) => sum + d.n, 0) })}</p>
      <ol className="mt-4 flex">
        {days.map((d, i) => (
          <li key={d.day} tabIndex={0} aria-label={`${dueDay(d.day)}: ${d.n}`} className="group flex-1 text-center">
            <div className="flex h-36 flex-col items-center">
              <span className={`type-data mb-1 font-semibold ${i === top || i === 6 ? "" : "opacity-0 group-hover:opacity-100 group-focus:opacity-100"}`}>{d.n}</span>
              <span className="bar-track flex w-7 flex-1 items-end overflow-hidden rounded-lg">{d.n > 0 && <span className="w-full rounded-t-[4px] bg-thread group-hover:bg-thread-deep" style={{ height: `${(d.n / most) * 100}%` }} />}</span>
            </div>
            <span className={`mt-1.5 block text-sm ${i === 6 ? "font-semibold" : "text-ink-soft"}`}>{weekday(d.day)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The sale as one line of stitching, New to Won. Lost customers sit off the thread. */
function Seam({ stages }: { stages: Overview["stages"] }) {
  const t = useT();
  const stageName = useStageName();
  const found = new Map(stages.map((s) => [s.stage, s]));
  return (
    <section className={`${card} p-5`}>
      <h2 className="text-lg font-semibold">{t("Customers by stage")}</h2>
      <ol className="mt-4 sm:grid sm:grid-cols-6">
        {Object.keys(customerStages).map((key) => {
          const s = found.get(key);
          return (
            <li key={key} className="relative">
              {!["won", "lost"].includes(key) && <span aria-hidden="true" className="seam absolute top-8 bottom-[-0.75rem] left-[0.6875rem] sm:top-2.5 sm:right-0 sm:bottom-auto sm:left-6" />}
              <Link href="/customers" onClick={() => setKept("customers:stage", key)} transitionTypes={forward} className="group flex min-h-14 items-start gap-4 pb-3 sm:block sm:pr-3 sm:pb-0">
                <span aria-hidden="true" className={`relative mt-1 block size-[1.375rem] shrink-0 rounded-full border-2 sm:mt-0 ${s ? "border-thread bg-thread shadow-[inset_0_0_0_4px_white]" : "border-line bg-paper"} ${key === "lost" && s ? "border-ink-soft! bg-ink-soft!" : ""}`} />
                <span className="flex flex-1 flex-wrap items-baseline gap-x-2 sm:mt-3 sm:block">
                  <span className="type-data text-2xl font-semibold sm:block">{s?.n ?? 0}</span>
                  <span className="text-ink-soft group-hover:text-ink group-hover:underline">{stageName(key)}</span>
                </span>
                <span className="flex -space-x-2 sm:mt-3 sm:h-8">{s?.people.map((p, i) => <Avatar key={i} name={p} small />)}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
