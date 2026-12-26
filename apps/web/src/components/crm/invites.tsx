"use client";

import { useState } from "react";
import { api, roles, useApi, type Role } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Field, field, Problem, quiet, Saver, soft } from "./parts";
import { toast } from "./toast";

type Invite = { id: string; name: string; email: string; role: Role; expired: boolean };
type Sent = { url: string; emailed: boolean };

export function Invites() {
  const t = useT();
  const list = useApi<Invite[]>("team/invites");
  const [sent, setSent] = useState<Sent & { name: string }>();
  const [error, setError] = useState("");
  const run = async (work: () => Promise<unknown>) => { setError(""); try { await work(); } catch (e) { setError((e as Error).message); } list.mutate(); };
  const again = (i: Invite) => run(async () => setSent({ ...await api<Sent>(`team/invites/${i.id}`, "POST"), name: i.name }));
  return <>
    <h2 className="text-xl font-semibold">{t("Invite a teammate")}</h2>
    <p className="mt-2 text-ink-soft">{t("They get a link by email and choose their own password. The link works for 7 days.")}</p>
    <Saver submit={t("Send invite")} save={async (v) => setSent({ ...await api<Sent>("team/invites", "POST", v), name: v.name })} after={() => list.mutate()}>
      <Field label={t("Name")}><input name="name" required maxLength={120} className={field} /></Field>
      <Field label={t("Email")}><input name="email" type="email" required className={field} /></Field>
      <Field label={t("Role")}><select name="role" defaultValue="sales" className={field}>{Object.entries(roles).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></Field>
    </Saver>
    {sent && <div role="status" className="mt-4 rounded-label bg-thread-tint p-4">
      <p>{t(sent.emailed ? "Invite sent to {name}. You can also share the link yourself." : "The email couldn't be sent. Share this link with {name} yourself.", { name: sent.name })}</p>
      <button type="button" className={`${quiet} mt-3`} onClick={() => navigator.clipboard.writeText(sent.url).then(() => toast(t("Copied")))}>{t("Copy link")}</button></div>}
    <Problem>{(error || list.error) && t(error || list.error!.message)}</Problem>
    {!!list.data?.length && <><h3 className="mt-6 font-semibold">{t("Waiting to join")}</h3>
      <ul className="divide-y divide-line">{list.data.map((i) => <li key={i.id} className="py-3"><strong className="block font-semibold">{i.name}, {t(roles[i.role])}</strong><span className="block break-words text-ink-soft">{i.email}{i.expired && `, ${t("link expired")}`}</span>
        <span className="mt-2 flex flex-wrap gap-2"><button type="button" className={soft} onClick={() => again(i)}>{t("New link")}</button><button type="button" className={quiet} onClick={() => run(() => api(`team/invites/${i.id}`, "DELETE"))}>{t("Cancel invite")}</button></span></li>)}</ul></>}
  </>;
}
