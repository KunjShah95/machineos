"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useApi } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { Field, field, Loading, Problem, quiet, Saver, soft } from "./parts";
import { toast } from "./toast";

type Info = { email: string; confirmed: boolean; two_step: boolean; backup_left: number };

export function SecurityCard() {
  const t = useT();
  const router = useRouter();
  const info = useApi<Info>("auth/security");
  const [setup, setSetup] = useState<{ key: string; qr: string }>();
  const [codes, setCodes] = useState<string[]>();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  if (!info.data) return info.error ? <Problem>{t(info.error.message)}</Problem> : <Loading />;
  const me = info.data;
  const run = async (work: () => Promise<unknown>) => { setState({ busy: true }); try { await work(); setState({}); } catch (e) { setState({ error: (e as Error).message }); } };
  const passwordField = <Field label={t("Current password")}><input name="password" type="password" required autoComplete="current-password" className={field} /></Field>;
  return <div className="space-y-6">
    <div><h2 className="text-xl font-semibold">{t("Sign-in safety")}</h2>
      <p className="mt-2 break-words">{me.email}: <span className={me.confirmed ? "text-ok" : "text-review"}>{t(me.confirmed ? "Confirmed" : "Not confirmed")}</span></p>
      {!me.confirmed && <button type="button" disabled={state.busy} className={`${soft} mt-3`} onClick={() => run(async () => { await api("auth/confirm", "POST"); router.push("/verify"); })}>{t("Email me a code")}</button>}
      <Problem>{state.error && t(state.error)}</Problem></div>
    <div><h3 className="text-lg font-semibold">{t("Two-step login")}</h3>
      <p className="mt-1 text-ink-soft">{t("After your password, you also enter a code from an app on your phone, such as Google Authenticator.")}</p>
      {codes ? <div className="mt-4 rounded-label bg-review-tint p-4"><p className="font-semibold">{t("Save these backup codes now. They are shown only once.")}</p><p>{t("Each one signs you in once if you lose your phone.")}</p>
        <ul className="type-data mt-3 grid grid-cols-2 gap-1 text-lg">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div className="mt-4 flex gap-3"><button type="button" className={soft} onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => toast(t("Copied")))}>{t("Copy")}</button><button type="button" className={quiet} onClick={() => setCodes(undefined)}>{t("I saved them")}</button></div></div>
      : me.two_step ? <><p className="mt-3 font-semibold text-ok">{t("On")}</p><p className="text-ink-soft">{t("{n} backup codes left", { n: me.backup_left })}</p>
        {asking ? <Saver submit={t("Turn off two-step login")} save={(v) => api("auth/two-step/off", "POST", v)} after={() => { setAsking(false); info.mutate(); }}>{passwordField}</Saver> : <button type="button" className={`${quiet} mt-3`} onClick={() => setAsking(true)}>{t("Turn off")}</button>}</>
      : setup ? <><p className="mt-4">{t("Scan this with the app, then type the 6-digit code it shows.")}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- made on the spot, never a file */}
        <img src={setup.qr} alt={t("QR code for the authenticator app")} width={220} height={220} className="mt-3 rounded-label border border-line" />
        <p className="mt-3 text-ink-soft">{t("Can't scan? Type this key in the app:")} <span className="type-data break-all text-ink">{setup.key}</span></p>
        <Saver submit={t("Turn on two-step login")} save={async (v) => setCodes((await api<{ codes: string[] }>("auth/two-step/on", "POST", v)).codes)} after={() => { setSetup(undefined); info.mutate(); }}>
          <Field label={t("6-digit code")}><input name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" className={field} /></Field></Saver></>
      : asking ? <Saver submit={t("Continue")} save={async (v) => setSetup(await api<{ key: string; qr: string }>("auth/two-step/start", "POST", v))} after={() => setAsking(false)}>{passwordField}</Saver>
      : <button type="button" className={`${soft} mt-3`} onClick={() => setAsking(true)}>{t("Set up two-step login")}</button>}</div>
    <div><h3 className="text-lg font-semibold">{t("Other devices")}</h3>
      <button type="button" disabled={state.busy} className={`${quiet} mt-3`} onClick={() => run(async () => { await api("auth/logout-others", "POST"); toast(t("Other devices are signed out")); })}>{t("Sign out other devices")}</button></div>
  </div>;
}
