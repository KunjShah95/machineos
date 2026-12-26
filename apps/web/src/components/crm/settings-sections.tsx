"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Lifebuoy, Buildings, CaretLeft, CaretRight, ChatText, ClockCounterClockwise, Flask, Hash, type Icon, ShieldCheck, SignOut, SquaresFour, UserCircle, UsersThree, WhatsappLogo } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { api, roles, useApi, useOverview, type Me } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { CompanyDetails } from "../business/money";
import { LogoCard, NamesCard, SampleCard, SeriesCard } from "./own";
import { Field, field, Loading, PageHead, Problem, Saver } from "./parts";
import { MessageTemplates } from "./reminders";
import { SecurityCard } from "./security";
import { HelpCards } from "./help";
import { PartsCard } from "./setup";
import { LanguagePicker } from "./language";
import { signOut, ViewSwitcher } from "./shell";
import { toast } from "./toast";

type Section = { key: string; label: string; about: string; icon: Icon; show: (p: { me: Me; saved: () => void }) => ReactNode };
const card = "rounded-2xl border border-line bg-paper p-5 sm:p-6";
const Card = ({ children }: { children: ReactNode }) => <section className={card}>{children}</section>;

const yours: Section[] = [
  { key: "profile", label: "Profile and language", about: "Your name and the language you read", icon: UserCircle, show: (p) => <Profile {...p} /> },
  { key: "security", label: "Password and sign-in", about: "Password, email and two-step login", icon: ShieldCheck, show: () => <><Password /><Card><SecurityCard /></Card></> },
  { key: "help", label: "Help and buying", about: "Call us, buy, or let our support look", icon: Lifebuoy, show: () => <HelpCards /> },
];
const company: Section[] = [
  { key: "company", label: "Company details", about: "Address, GSTIN, bank details and logo", icon: Buildings, show: () => <><CompanyDetails /><Card><LogoCard /></Card></> },
  { key: "parts", label: "Business type and parts", about: "What you do, and which parts you use", icon: SquaresFour, show: () => <Card><PartsCard /></Card> },
  { key: "names", label: "Numbers and names", about: "Document numbers, sales stages and extra fields", icon: Hash, show: () => <><Card><SeriesCard /></Card><Card><NamesCard /></Card></> },
  { key: "sample", label: "Sample data", about: "Examples to practise with", icon: Flask, show: () => <Card><SampleCard /></Card> },
];
const messages: Section[] = [
  { key: "whatsapp", label: "WhatsApp number", about: "Connect your business number", icon: WhatsappLogo, show: () => <WhatsApp /> },
  { key: "templates", label: "Message templates", about: "Messages Meta approves before you send them", icon: ChatText, show: () => <Card><MessageTemplates /></Card> },
];
const row = "flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-cloth lg:min-h-11 lg:rounded-label lg:px-3 lg:hover:bg-cloth-deep";

/** The page scrolls inside <main>, so the browser doesn't return to the top by itself. */
const toTop = () => document.querySelector("main")?.scrollTo(0, 0);

/** A list of sections beside the open one. On a phone, the list comes first and a section opens over it. */
export function SettingsSections() {
  const t = useT();
  const asked = useSearchParams().get("s");
  const { data: me, error, mutate } = useApi<Me>("auth/me");
  const { data: now } = useOverview();
  if (!me) return error ? <div className="p-8"><Problem>{t(error.message)}</Problem></div> : <Loading />;
  const boss = me.role === "admin";
  const groups: [string, Section[]][] = [["You", yours], ...(boss ? [["Company", company], ["WhatsApp", messages]] as [string, Section[]][] : [])];
  const all = groups.flatMap((g) => g[1]);
  const picked = all.find((s) => s.key === asked);
  const open = picked ?? all[0];
  const links = [["/team", "Team", UsersThree], ["/activity", "Activity", ClockCounterClockwise]] as const;
  return (
    <>
      <PageHead title={t("Settings")} />
      <div className="mx-auto grid max-w-6xl items-start gap-8 p-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:p-6">
        <nav aria-label={t("Settings")} className={`space-y-5 lg:sticky lg:top-6 ${picked ? "max-lg:hidden" : ""}`}>
          {boss && <div className="lg:hidden"><ViewSwitcher /></div>}
          {groups.map(([title, sections], i) => <div key={title}>
            <h2 className="mb-1.5 px-3 font-medium text-ink-soft">{t(title)}</h2>
            <ul className="max-lg:divide-y max-lg:divide-line max-lg:overflow-hidden max-lg:rounded-2xl max-lg:border max-lg:border-line max-lg:bg-paper lg:space-y-1">
              {sections.map((s) => <li key={s.key}><Link href={`/settings?s=${s.key}`} scroll={false} onClick={toTop} aria-current={s === open ? "page" : undefined} className={`${row} lg:aria-[current=page]:bg-thread-tint lg:aria-[current=page]:text-thread-deep`}>
                <s.icon size={22} weight={s === open ? "fill" : "regular"} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="block font-medium">{t(s.label)}</span><span className="block text-ink-soft lg:hidden">{t(s.about)}</span></span>
                {s.key === "whatsapp" && now && !now.connected && <span className="shrink-0 rounded-full bg-review-tint px-2 py-0.5 text-sm font-medium text-review">{t("Not connected")}</span>}
                <CaretRight size={18} className="shrink-0 text-ink-soft lg:hidden" aria-hidden="true" />
              </Link></li>)}
              {boss && i === 1 && links.map(([href, label, Glyph]) => <li key={href}><Link href={href} transitionTypes={["nav-forward"]} className={row}><Glyph size={22} className="shrink-0" aria-hidden="true" /><span className="flex-1 font-medium">{t(label)}</span><CaretRight size={18} className="shrink-0 text-ink-soft" aria-hidden="true" /></Link></li>)}
            </ul>
          </div>)}
          <button type="button" onClick={signOut} className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-paper px-4 font-medium lg:hidden"><SignOut size={22} aria-hidden="true" />{t("Sign out")}</button>
        </nav>
        <div className={`max-w-2xl min-w-0 space-y-5 ${picked ? "" : "max-lg:hidden"}`}>
          <header>
            <Link href="/settings" scroll={false} onClick={toTop} className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-1.5 font-medium text-thread lg:hidden"><CaretLeft size={18} weight="bold" aria-hidden="true" />{t("All settings")}</Link>
            <h2 className="text-2xl font-semibold tracking-tight">{t(open.label)}</h2><p className="mt-1 text-lg text-ink-soft">{t(open.about)}</p>
          </header>
          <div key={open.key} className="space-y-5">{open.show({ me, saved: () => { mutate(); toast(t("Saved")); } })}</div>
        </div>
      </div>
    </>
  );
}

function Profile({ me, saved }: { me: Me; saved: () => void }) {
  const t = useT();
  return (
    <>
      <Card>
        <p className="text-ink-soft">{t(roles[me.role])}, {me.company}</p>
        <Saver submit={t("Save name")} save={(v) => api("auth/me", "PATCH", v)} after={saved}>
          <Field label={t("Name")}><input name="name" required maxLength={120} autoComplete="name" defaultValue={me.name} className={field} /></Field>
        </Saver>
      </Card>
      <Card><Field label={t("Language")}><LanguagePicker /></Field><p className="mt-2 text-ink-soft">{t("Only you see this change, on this device.")}</p></Card>
    </>
  );
}

function Password() {
  const t = useT();
  return (
    <Card>
      <h3 className="text-xl font-semibold">{t("Password")}</h3>
      <p className="mt-2 text-ink-soft">{t("Changing it signs you out on your other devices.")}</p>
      <Saver submit={t("Change password")} save={(v) => api("auth/password", "POST", v)} after={() => toast(t("Password changed"))}>
        <Field label={t("Current password")}><input name="current" type="password" required autoComplete="current-password" className={field} /></Field>
        <Field label={t("New password, at least 10 characters")}><input name="password" type="password" required minLength={10} autoComplete="new-password" className={field} /></Field>
      </Saver>
    </Card>
  );
}

function WhatsApp() {
  const t = useT();
  const wa = useApi<{ display_phone: string; verified_name: string; phone_number_id: string; waba_id: string } | null>("whatsapp");
  if (wa.data === undefined) return wa.error ? <Problem>{t(wa.error.message)}</Problem> : <Loading />;
  return (
    <Card>
      <p className="text-lg">{wa.data ? t("Connected: {name}", { name: `${wa.data.verified_name}, ${wa.data.display_phone}` }) : t("Not connected. These three values come from your Meta app's WhatsApp page.")}</p>
      <Saver submit={t(wa.data ? "Update connection" : "Connect WhatsApp")} save={(v) => api("whatsapp", "PUT", v)} after={() => wa.mutate()}>
        <Field label="Phone number ID"><input name="phone_number_id" required inputMode="numeric" pattern="\d{5,30}" defaultValue={wa.data?.phone_number_id} className={field} /></Field>
        <Field label="WhatsApp Business Account ID"><input name="waba_id" required inputMode="numeric" pattern="\d{5,30}" defaultValue={wa.data?.waba_id} className={field} /></Field>
        <Field label="Permanent access token"><input name="token" type="password" required minLength={20} autoComplete="off" className={field} /></Field>
        <p className="text-ink-soft">{t("We check the number with Meta before saving. The token is stored encrypted and is never shown again.")}</p>
      </Saver>
    </Card>
  );
}
