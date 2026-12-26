"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { api, useMe } from "@/lib/crm";
import { kinds, partKeys, parts, toggle, type Kind, type Part } from "@/lib/features";
import { useT } from "@/lib/i18n";
import { Field, field, Loading, PageHead, primary, Problem } from "./parts";
import { toast } from "./toast";

/** Shared by the first-time page and Settings. */
function SetupForm({ kind: first, on, submit, after }: { kind: Kind | ""; on: Part[]; submit: string; after: () => void }) {
  const t = useT();
  const { mutate } = useSWRConfig();
  const [kind, setKind] = useState(first);
  const [chosen, setChosen] = useState(on);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    try { await api("setup", "PUT", { kind, parts: chosen }); await mutate(() => true); setState({}); after(); } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={save} className="space-y-6">
      <fieldset><legend className="text-lg font-semibold">{t("What does your company do?")}</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">{(Object.keys(kinds) as Kind[]).map((k) => (
          <label key={k} className="flex cursor-pointer items-start gap-3 rounded-label border border-line bg-white p-4 has-checked:border-thread has-checked:bg-thread-tint">
            <input type="radio" name="kind" required checked={kind === k} onChange={() => { setKind(k); setChosen(kinds[k].parts); }} className="mt-1 size-5 shrink-0 accent-thread" />
            <span><strong className="block font-semibold">{t(kinds[k].label)}</strong><span className="text-ink-soft">{t(kinds[k].about)}</span></span>
          </label>
        ))}</div>
      </fieldset>
      {kind && <fieldset><legend className="text-lg font-semibold">{t("Parts you will use")}</legend>
        <p className="mt-1 text-ink-soft">{t("Customers, chats and tasks are always included. Switching a part off hides it and keeps its data.")}</p>
        <div className="mt-3 divide-y divide-line">{partKeys.map((k) => {
          const need = parts[k].needs;
          return <label key={k} className="flex min-h-14 cursor-pointer items-center gap-4 py-3">
            <span className="flex-1"><strong className="block font-semibold">{t(parts[k].label)}</strong><span className="text-ink-soft">{t(parts[k].about)}{need && ` (${t("needs {part}", { part: t(parts[need].label) })})`}</span></span>
            <input type="checkbox" checked={chosen.includes(k)} onChange={(e) => setChosen(toggle(chosen, k, e.target.checked))} className="size-6 shrink-0 accent-thread" />
          </label>;
        })}</div>
      </fieldset>}
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={state.busy || !kind} className={primary}>{t(submit)}</button>
    </form>
  );
}

export function Setup() {
  const t = useT();
  const me = useMe();
  const router = useRouter();
  if (!me) return <Loading />;
  if (me.role !== "admin") return <p className="p-8 text-lg">{t("Only an admin can do this.")}</p>;
  return <>
    <PageHead title={t("Set up your workspace")} />
    <div className="max-w-3xl p-4 pb-10 lg:p-6"><SetupForm kind={me.kind} on={me.parts} submit="Save and continue" after={() => router.push("/dashboard")} /></div>
  </>;
}

export function PartsCard() {
  const t = useT();
  const me = useMe();
  return me ? <SetupForm key={me.kind + me.parts.join()} kind={me.kind} on={me.parts} submit="Save" after={() => toast(t("Saved"))} /> : <Loading />;
}

/** Rows copied from Excel arrive separated by tabs. A first row of headings is skipped. */
const parse = (text: string) => text.split(/\r?\n/).filter((r) => r.trim()).map((r) => r.split("\t").map((c) => c.trim()))
  .filter((c, i) => i || !/^(customer )?name$/i.test(c[0])).map(([name = "", phone = "", company = "", city = "", email = ""]) => ({ name, phone, company, city, email }));

export function ImportCustomers({ onDone }: { onDone: () => void }) {
  const t = useT();
  const { mutate } = useSWRConfig();
  const [text, setText] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const rows = parse(text);
  const bad = rows.find((r) => !r.name || (r.phone && !/^[+\d\s()-]{8,20}$/.test(r.phone)));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      const { added, skipped } = await api<{ added: number; skipped: number }>("customers/import", "POST", rows);
      mutate((k) => typeof k === "string" && (k.startsWith("customers") || k.startsWith("overview")));
      toast(t("{added} added, {skipped} already there", { added, skipped }));
      onDone();
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <p>{t("Copy the rows in Excel and paste them here. Use this column order: name, WhatsApp number, company, city, email.")}</p>
      <Field label={t("Rows from Excel")}><textarea rows={8} required autoFocus value={text} onChange={(e) => setText(e.target.value)} className={field} /></Field>
      <Problem>{state.error ? t(state.error) : bad && `${t("Check this row:")} ${Object.values(bad).filter(Boolean).join(", ")}`}</Problem>
      {rows.length > 1000 && <Problem>{t("Bring in up to 1,000 rows at a time.")}</Problem>}
      <button disabled={state.busy || !rows.length || !!bad || rows.length > 1000} className={`${primary} w-full`}>{t("Add {n} customers", { n: rows.length })}</button>
    </form>
  );
}
