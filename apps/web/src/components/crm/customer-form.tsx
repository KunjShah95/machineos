"use client";

import { useState } from "react";
import { api, customerStages, useApi, useMe, type Customer, type Member } from "@/lib/crm";
import { useT } from "@/lib/i18n";
import { useAutosave } from "@/lib/keep";
import { states } from "@/lib/money";
import { Field, field, primary, Problem, SaveNote, useStageName } from "./parts";

function Fields({ customer }: { customer?: Customer }) {
  const t = useT();
  const stageName = useStageName();
  const { data: team } = useApi<Member[]>("team");
  const me = useMe();
  const input = (name: "name" | "company" | "phone" | "email" | "city" | "designation" | "gstin", label: string, extra = {}) => (
    <Field label={t(label)}><input name={name} defaultValue={customer?.[name] ?? ""} className={field} {...extra} /></Field>
  );
  return (
    <>
      {input("name", "Name", { required: true, maxLength: 120 })}
      {input("designation", "Designation", { maxLength: 120 })}
      {input("phone", "WhatsApp number", { type: "tel", placeholder: "91 98250 12345" })}
      {input("company", "Company")}
      <Field label={t("Address")}><textarea name="address" rows={3} maxLength={2000} defaultValue={customer?.address ?? ""} className={field} /></Field>
      {input("city", "City")}
      <Field label={t("State")}><select name="state_code" defaultValue={customer?.state_code ?? ""} className={field}><option value="">{t("Choose a state")}</option>{Object.entries(states).map(([k, s]) => <option key={k} value={k}>{s}</option>)}</select></Field>
      {input("gstin", "GSTIN", { maxLength: 15, pattern: "[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][A-Za-z0-9][Zz][A-Za-z0-9]", className: `${field} uppercase` })}
      {input("email", "Email", { type: "email" })}
      <Field label={t("Stage")}><select name="stage" defaultValue={customer?.stage ?? "new"} className={field}>{Object.keys(customerStages).map((k) => <option key={k} value={k}>{stageName(k)}</option>)}</select></Field>
      {me?.role === "admin" && <Field label={t("Owner")}><select key={team?.length} name="owner_id" defaultValue={customer?.owner_id ?? ""} className={field}><option value="">{t("Nobody yet")}</option>{team?.filter((m) => m.active && ["admin", "sales"].includes(m.role)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>}
      {me?.role === "sales" && customer && <p><span className="block font-medium text-ink-soft">{t("Owner")}</span>{customer.owner ?? t("Nobody yet")}</p>}
      {me?.settings.fields?.customer?.map((f) => <Field key={f.key} label={f.label}><input name={`x_${f.key}`} maxLength={500} defaultValue={customer?.extra[f.key] ?? ""} className={field} /></Field>)}
      <Field label={t("Notes")}><textarea name="notes" rows={3} defaultValue={customer?.notes ?? ""} className={field} /></Field>
    </>
  );
}
/** Extra fields are saved together, so two quick changes can't lose one. */
const extras = (form: HTMLFormElement) => Object.fromEntries([...new FormData(form)].filter(([k]) => k.startsWith("x_")).map(([k, v]) => [k.slice(2), String(v)]));
const orNull = (name: string, value: string) => (["phone", "owner_id"].includes(name) ? value || null : value);

/** Existing customer: every change saves by itself. */
export function EditCustomer({ customer, onSaved }: { customer: Customer; onSaved: () => void }) {
  const save = useAutosave(`customers/${customer.id}`, onSaved);
  type Input = HTMLInputElement;
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); save.flush(); }}
      // A half-typed phone number must not be saved, because incoming messages are matched on it.
      onChange={(e) => { const i = e.target as unknown as Input; if (i.name.startsWith("x_")) return save.queue({ extra: extras(e.currentTarget) }); if (i.name !== "phone" && i.checkValidity()) save.queue({ [i.name]: orNull(i.name, i.value) }); }}
      onBlur={(e) => { const i = e.target as unknown as Input; if (i.name === "phone" && i.value !== (customer.phone ?? "")) save.queue({ phone: i.value || null }); }}
      className="space-y-4"
    >
      <SaveNote save={save} />
      <Fields customer={customer} />
    </form>
  );
}

/** What service staff see: who the customer is, nothing to change. */
export function CustomerFacts({ customer: c }: { customer: Customer }) {
  const t = useT();
  const own = useMe()?.settings.fields?.customer ?? [];
  const facts = [["Name", c.name], ["Designation", c.designation], ["WhatsApp number", c.phone && `+${c.phone}`], ["Company", c.company], ["Address", c.address], ["City", c.city], ["Email", c.email], ["Notes", c.notes], ...own.map((f) => [f.label, c.extra[f.key]])].filter((f) => f[1]);
  return <dl className="space-y-4">{facts.map(([k, v]) => <div key={k}><dt className="font-medium text-ink-soft">{t(k!)}</dt><dd className="text-lg break-words whitespace-pre-wrap">{k === "WhatsApp number" ? <a href={`tel:${v}`} className="text-thread-deep underline">{v}</a> : v}</dd></div>)}</dl>;
}

export function NewCustomer({ onSaved }: { onSaved: (id: string) => void }) {
  const t = useT();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = [...new FormData(e.currentTarget)].filter(([k]) => !k.startsWith("x_")).map(([k, v]) => [k, orNull(k, String(v))]);
    const extra = extras(e.currentTarget);
    setState({ busy: true });
    try { onSaved((await api<{ id: string }>("customers", "POST", { ...Object.fromEntries(values), extra })).id); } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <form onSubmit={add} className="space-y-4">
      <Fields />
      <Problem>{state.error && t(state.error)}</Problem>
      <button disabled={state.busy} className={`${primary} w-full`}>{t(state.busy ? "Saving" : "Add customer")}</button>
    </form>
  );
}
