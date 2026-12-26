"use client";

import { useState } from "react";
import useSWR from "swr";
import { when } from "@/lib/crm";
import { kinds, type Kind } from "@/lib/features";
import { rupees, toPaise } from "@/lib/money";
import { Field, field, Loading, primary, Problem, quiet, soft } from "../crm/parts";

type Company = { id: string; name: string; kind: Kind | ""; created_at: string; people: number; customers: number; messages: number; invoices: number; bytes: number; last_used: string | null; paid_until: string | null; help_until: string | null; admins: { name: string; email: string }[] };
type Detail = { sales: { id: string; at: string; amount: number; paid_until: string; note: string; owner: string; voided: boolean }[]; log: { id: number; at: string; owner: string; action: string }[] };
type Fault = { route: string; message: string; times: number; companies: number; last_at: string };
class Failed extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

/** Not the app's api(): that one sends people to the company sign-in page. */
async function call<T>(path: string, method = "GET", body?: object): Promise<T> {
  const res = await fetch(`/api/owner/${path}`, { method, headers: body && { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).catch(() => { throw new Failed(0, "We couldn't reach the server."); });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Failed(res.status, data?.message ?? "Something went wrong.");
  return data;
}
const use = <T,>(path: string | null) => useSWR<T, Failed>(path && `owner/${path}`, () => call<T>(path!));
const date = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const card = "rounded-2xl border border-line bg-paper p-5 sm:p-6";

export function Owner() {
  const me = use<{ name: string }>("me");
  if (me.data) return <Desk name={me.data.name} leave={() => call("logout", "POST").finally(() => window.location.reload())} />;
  if (me.error?.status === 401) return <SignIn done={() => me.mutate()} />;
  return me.error ? <div className="p-8"><Problem>{me.error.message}</Problem></div> : <Loading />;
}

function Entry({ submit, save, children }: { submit: string; save: (v: Record<string, string>) => Promise<unknown>; children: React.ReactNode }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  return <form className="mt-4 space-y-4" onSubmit={async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setState({ busy: true });
    try { await save(Object.fromEntries(new FormData(form)) as Record<string, string>); form.reset(); setState({}); } catch (x) { setState({ error: (x as Error).message }); }
  }}>{children}<Problem>{state.error}</Problem><button disabled={state.busy} className={primary}>{submit}</button></form>;
}

function SignIn({ done }: { done: () => void }) {
  return <div className="mx-auto max-w-md px-5 py-20"><h1 className="text-3xl font-semibold tracking-tight">MachineOS owner</h1><p className="mt-2 text-ink-soft">Only for us. Companies sign in on the normal page.</p>
    <Entry submit="Sign in" save={async (v) => { await call("login", "POST", v); done(); }}>
      <Field label="Email"><input name="email" type="email" required autoComplete="username" className={field} /></Field>
      <Field label="Password"><input name="password" type="password" required autoComplete="current-password" className={field} /></Field>
      <Field label="6-digit code from your phone"><input name="code" required inputMode="numeric" pattern="[0-9 ]{6,7}" autoComplete="one-time-code" className={field} /></Field>
    </Entry></div>;
}

const paid = (c: Company) => !c.paid_until ? "Not bought" : c.paid_until < today() ? `Ended ${date(c.paid_until)}` : `Paid until ${date(c.paid_until)}`;

function Desk({ name, leave }: { name: string; leave: () => void }) {
  const list = use<Company[]>("companies");
  const faults = use<Fault[]>("errors");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const rows = list.data?.filter((c) => `${c.name} ${c.admins.map((a) => `${a.name} ${a.email}`).join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  const all = list.data ?? [];
  const week = new Date(new Date().getTime() - 7 * 864e5).toISOString();
  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-semibold tracking-tight">Companies</h1><p className="text-ink-soft">Signed in as {name}</p></div><button type="button" onClick={leave} className={quiet}>Sign out</button></header>
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Companies", all.length], ["Used this week", all.filter((c) => c.last_used && c.last_used > week).length], ["Paid now", all.filter((c) => c.paid_until && c.paid_until >= today()).length], ["Errors in 7 days", (faults.data ?? []).reduce((n, f) => n + f.times, 0)]].map(([k, v]) => <div key={k} className={`${card} flex flex-col-reverse`}><dt className="text-ink-soft">{k}</dt><dd className="type-data text-3xl font-semibold">{v}</dd></div>)}</dl>
    <section className={card}>
      <input type="search" aria-label="Search companies" placeholder="Search company, name or email" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} max-w-md`} />
      <Problem>{list.error?.message}</Problem>
      {!rows ? !list.error && <Loading /> : rows.length ? <ul className="mt-3 divide-y divide-line">{rows.map((c) => <li key={c.id} className="py-3">
        <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? "" : c.id)} className="flex w-full flex-wrap items-baseline justify-between gap-x-4 rounded-label text-left hover:underline"><span><strong className="text-lg font-semibold">{c.name}</strong> <span className="text-ink-soft">{c.kind ? kinds[c.kind].label : "Type not chosen"}</span></span><span className={c.paid_until && c.paid_until >= today() ? "text-ok" : "text-ink-soft"}>{paid(c)}</span></button>
        <p className="text-ink-soft">{c.people} people, {c.customers} customers, {c.messages} messages in 30 days, {c.invoices} invoices, {(c.bytes / 1048576).toFixed(1)} MB. {c.last_used ? `Last used ${when(c.last_used)}` : "Not used yet"}</p>
        {open === c.id && <CompanyDetail c={c} refresh={() => list.mutate()} />}
      </li>)}</ul> : <p className="mt-4 text-ink-soft">No company found.</p>}
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Errors in the last 7 days</h2><Problem>{faults.error?.message}</Problem>
      {faults.data?.length ? <ul className="mt-2 divide-y divide-line">{faults.data.map((f) => <li key={f.route + f.message} className="py-3"><strong className="font-semibold">{f.route}</strong><span className="block break-words">{f.message}</span><span className="text-ink-soft">{f.times} times, {f.companies} companies, last {when(f.last_at)}</span></li>)}</ul> : faults.data && <p className="mt-2 text-ink-soft">None.</p>}</section>
  </div>;
}

function CompanyDetail({ c, refresh }: { c: Company; refresh: () => void }) {
  const more = use<Detail>(`companies/${c.id}`);
  const [error, setError] = useState("");
  const again = () => { more.mutate(); refresh(); };
  const enter = async () => {
    await call(`companies/${c.id}/open`, "POST");
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load also clears cached company data
    window.location.assign("/dashboard");
  };
  const run = async (work: () => Promise<unknown>) => { setError(""); try { await work(); } catch (e) { setError((e as Error).message); } };
  return <div className="mt-4 grid gap-6 rounded-label bg-cloth p-4 lg:grid-cols-2">
    <div><h3 className="font-semibold">Admins</h3><ul>{c.admins.map((a) => <li key={a.email} className="break-words">{a.name}, <a href={`mailto:${a.email}`} className="underline">{a.email}</a></li>)}</ul><p className="mt-1 text-ink-soft">Joined {date(c.created_at)}</p>
      <h3 className="mt-5 font-semibold">Look inside</h3><p className="text-ink-soft">{c.help_until ? `Allowed until ${when(c.help_until)}. You can look, not change.` : "Not allowed. Their admin can allow it in Settings, Help and buying."}</p>
      {c.help_until && <button type="button" className={`${soft} mt-2`} onClick={() => run(enter)}>Open, view only</button>}
      <h3 className="mt-5 font-semibold">What we did</h3><ul className="text-ink-soft">{more.data?.log.map((l) => <li key={l.id}>{when(l.at)}: {l.owner}, {l.action}</li>)}{more.data && !more.data.log.length && <li>Nothing yet.</li>}</ul></div>
    <div><h3 className="font-semibold">Payments to us</h3><Problem>{error || more.error?.message}</Problem>
      <ul className="divide-y divide-line">{more.data?.sales.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className={s.voided ? "line-through opacity-60" : ""}><strong className="font-semibold">{rupees(s.amount)}</strong> until {date(s.paid_until)}<span className="block text-ink-soft">{date(s.at)}, {s.owner}{s.note && `, ${s.note}`}</span></span>{!s.voided && <button type="button" className={quiet} onClick={() => { if (window.confirm(`Cancel this ${rupees(s.amount)} payment?`)) run(async () => { await call(`sales/${s.id}/void`, "POST"); again(); }); }}>Cancel</button>}</li>)}</ul>
      <Entry submit="Record payment" save={async (v) => { await call(`companies/${c.id}/sales`, "POST", { amount: toPaise(v.amount), paid_until: v.paid_until, note: v.note }); again(); }}>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Agreed sales price (₹)"><input name="amount" required inputMode="decimal" className={field} /></Field><Field label="Paid until"><input name="paid_until" type="date" required className={field} /></Field></div>
        <Field label="Note, such as payment reference"><input name="note" maxLength={300} className={field} /></Field></Entry></div>
  </div>;
}
