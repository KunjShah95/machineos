"use client";

import { useState } from "react";
import { Phone, WhatsappLogo } from "@phosphor-icons/react";
import { contact } from "@/lib/contact";
import { api, useApi, useMe, when } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { primary, Problem, quiet, soft } from "./parts";

const card = "rounded-2xl border border-line bg-paper p-5 sm:p-6";

export function HelpCards() {
  const t = useT();
  const me = useMe();
  return <>
    <section className={card}>
      <h2 className="text-xl font-semibold">{t("Talk to us")}</h2>
      <p className="mt-2 text-ink-soft">{t("Call or WhatsApp us for more details, or to buy at our sales price.")}</p>
      <p className="type-data mt-3 text-2xl font-semibold">{contact.shown}</p>
      <div className="mt-4 flex flex-wrap gap-3"><a href={contact.call} className={primary}><Phone size={20} aria-hidden="true" />{t("Call us")}</a><a href={contact.whatsapp} target="_blank" rel="noreferrer" className={quiet}><WhatsappLogo size={20} aria-hidden="true" />{t("WhatsApp us")}</a></div>
    </section>
    {me?.role === "admin" && !me.support && <Support />}
  </>;
}

function Support() {
  const t = useT();
  const now = useApi<{ until: string | null }>("support");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const until = now.data?.until;
  const change = async () => { setState({ busy: true }); try { await api("support", until ? "DELETE" : "POST"); await now.mutate(); setState({}); } catch (e) { setState({ error: (e as Error).message }); } };
  return <section className={card}>
    <h2 className="text-xl font-semibold">{t("Let our support look")}</h2>
    <p className="mt-2 text-ink-soft">{t("For 24 hours, our support can see what you see, including customer chats and money. They can't change or send anything. Each visit is in your activity log.")}</p>
    {until && <p className="mt-3 font-semibold text-review">{t("Allowed until {time}", { time: when(until) })}</p>}
    <Problem>{(state.error || now.error) && t(state.error ?? now.error!.message)}</Problem>
    <button type="button" disabled={state.busy || !now.data} onClick={change} className={`${until ? quiet : soft} mt-4`}>{t(until ? "Stop now" : "Allow for 24 hours")}</button>
  </section>;
}

/** Shown across the top while our support is looking. */
export function SupportBar() {
  const me = useMe();
  if (!me?.support) return null;
  const leave = async () => {
    await api("auth/logout", "POST").catch(() => {});
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load also clears cached company data
    window.location.assign("/owner");
  };
  return <div role="status" className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 bg-review-tint px-5 py-2 font-medium text-review"><span>Support view of {me.company}. You can look, but not change anything.</span><button type="button" onClick={leave} className={quiet}>Leave</button></div>;
}
