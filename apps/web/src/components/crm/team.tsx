"use client";

import Link from "next/link";
import { useState } from "react";
import { api, roles, useApi, useMe, type Member, type Role } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Invites } from "./invites";
import { Avatar, field, Loading, PageHead, Problem, quiet } from "./parts";
import { ask } from "./confirm";

const about: [Role, string][] = [
  ["admin", "Everything in the company, the team and the WhatsApp connection."],
  ["sales", "Their own customers, unassigned customers, and their own tasks."],
  ["service", "Their own jobs, and only the customers on those jobs."],
  ["marketing", "The marketing report, where customers came from, and their own tasks. No customer chats."],
  ["accounts", "Accepted orders, invoices, payments, bills and GST, and their own tasks. No customer chats."],
];

export function Team() {
  const t = useT();
  const me = useMe();
  const { data, error, mutate } = useApi<Member[]>("team");
  const [problem, setProblem] = useState("");
  if (!me || !data) return error ? <div className="p-8"><Problem>{t(error.message)}</Problem></div> : <Loading />;
  if (me.role !== "admin") return <p className="p-8 text-lg">{t("Only an admin can do this.")}</p>;
  const change = async (m: Member, to: { role?: Role; active?: boolean; two_step?: false }) => {
    const warning = to.two_step === false ? "Turn off two-step login for {name}? Do this only if they lost their phone and asked you themselves." : to.active === false ? "Deactivate {name}? They are signed out now, and their customers become unassigned."
      : to.role && !["admin", "sales"].includes(to.role) && ["admin", "sales"].includes(m.role) ? "Change the role of {name}? Their customers become unassigned." : "";
    if (warning && !(await ask(t(warning, { name: m.name }), t("Continue")))) return;
    setProblem("");
    try { await api(`team/${m.id}`, "PATCH", to); } catch (e) { setProblem((e as Error).message); }
    mutate();
  };
  return (
    <>
      <PageHead title={t("Team")}><Link href="/activity" className={quiet}>{t("Activity log")}</Link></PageHead>
      <div className="grid max-w-6xl items-start gap-5 p-4 lg:p-6 xl:grid-cols-[1.6fr_1fr]">
        <section className="rounded-2xl border border-line bg-paper p-5 sm:p-6">
          <Problem>{problem && t(problem)}</Problem>
          <ul className="divide-y divide-line">
            {data.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
                <span className={`flex min-w-0 flex-1 basis-52 items-center gap-3 ${m.active ? "" : "opacity-60"}`}><Avatar name={m.name} /><span className="min-w-0"><strong className="block truncate text-lg font-semibold">{m.name}{m.id === me.id && ` (${t("You")})`}</strong><span className="block truncate text-ink-soft">{m.active ? m.email : t("Deactivated")}</span></span></span>
                {m.active && <select aria-label={`${t("Role")}: ${m.name}`} value={m.role} onChange={(e) => change(m, { role: e.target.value as Role })} className={`${field} w-auto!`}>{Object.entries(roles).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>}
                {m.id !== me.id && m.two_step && <button type="button" onClick={() => change(m, { two_step: false })} className={quiet}>{t("Turn off two-step login")}</button>}
                {m.id !== me.id && <button type="button" onClick={() => change(m, { active: !m.active })} className={quiet}>{t(m.active ? "Deactivate" : "Activate again")}</button>}
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-paper p-5 sm:p-6">
            <Invites />
          </section>
          <section className="rounded-2xl border border-line bg-paper p-5 sm:p-6">
            <h2 className="text-xl font-semibold">{t("What each role sees")}</h2>
            <dl className="mt-3 space-y-3">{about.map(([r, text]) => <div key={r}><dt className="font-semibold">{t(roles[r])}</dt><dd className="text-ink-soft">{t(text)}</dd></div>)}</dl>
          </section>
        </div>
      </div>
    </>
  );
}
