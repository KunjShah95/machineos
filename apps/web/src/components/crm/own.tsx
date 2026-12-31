"use client";

import { useState } from "react";
import { Plus, Trash } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { api, customerStages, useApi, useMe } from "@/lib/crm";
import { series, stageKeys, type Extra, type Series } from "@/lib/features";
import { useT } from "@/lib/i18n";
import { Field, field, Loading, Problem, quiet, Saver, soft } from "./parts";
import { toast } from "./toast";
import { ask } from "./confirm";

const title = "text-xl font-semibold";

/** Any picture becomes a small JPEG on white, which every PDF reader can show. */
async function shrink(file: File) {
  const picture = await createImageBitmap(file);
  const wide = picture.width / picture.height >= 4 ? 1600 : 640; // a full letterhead has small print
  const scale = Math.min(1, wide / picture.width, 320 / picture.height);
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)) });
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  return new File([blob!], "logo.jpg", { type: "image/jpeg" });
}

export function LogoCard() {
  const t = useT();
  const info = useApi<{ has_logo: boolean }>("business");
  const [state, setState] = useState<{ busy?: boolean; error?: string; at?: number }>({});
  const run = async (work: () => Promise<unknown>) => {
    setState({ busy: true });
    try { await work(); await info.mutate(); setState({ at: Date.now() }); toast(t("Saved")); } catch (e) { setState({ error: (e as Error).message }); }
  };
  const send = (file: File) => run(async () => {
    const small = await shrink(file).catch(() => { throw new Error("This picture can't be used as a logo. Try another one."); });
    const form = new FormData();
    form.set("file", small);
    await api("business/logo", "POST", form);
  });
  return <>
    <h2 className={title}>{t("Logo")}</h2>
    <p className="mt-2 text-ink-soft">{t("It prints at the top of every quotation, invoice and receipt.")} {t("A full letterhead works too. Make it at least 1000 pixels wide, and it fills the top of your quotations.")}</p>
    {/* eslint-disable-next-line @next/next/no-img-element -- private picture behind the sign-in */}
    {info.data?.has_logo && <img src={`/api/business/logo?${state.at ?? ""}`} alt={t("Your logo")} className="mt-4 max-h-20 max-w-60 rounded-label border border-line bg-white p-2" />}
    <Problem>{state.error && t(state.error)}</Problem>
    <div className="mt-4 flex flex-wrap gap-3">
      <label className={`${soft} cursor-pointer focus-within:outline-2 focus-within:outline-thread`}><input type="file" accept="image/*" disabled={state.busy} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) send(f); }} />{t("Choose a picture")}</label>
      {info.data?.has_logo && <button type="button" disabled={state.busy} className={quiet} onClick={() => run(() => api("business/logo", "DELETE"))}>{t("Remove logo")}</button>}
    </div>
  </>;
}

type Row = { kind: Series; prefix: string; year: string; next: number };
export function SeriesCard() {
  const t = useT();
  const list = useApi<Row[]>("business/series");
  if (!list.data) return list.error ? <Problem>{t(list.error.message)}</Problem> : <Loading />;
  const rows = list.data;
  return <>
    <h2 className={title}>{t("Document numbers")}</h2>
    <p className="mt-2 text-ink-soft">{t("Moving from other software? Set the next number to carry on from your last one.")}</p>
    <Saver key={JSON.stringify(rows)} submit={t("Save")} save={(v) => api("business/series", "PUT", rows.map((r) => ({ kind: r.kind, prefix: v[`p_${r.kind}`], next: Number(v[`n_${r.kind}`]) })))} after={() => { list.mutate(); toast(t("Saved")); }}>
      {rows.map((r) => <fieldset key={r.kind}><legend className="font-semibold">{t(series[r.kind])}</legend>
        <p className="type-data text-ink-soft">{t("Next: {number}", { number: `${r.prefix}/${r.year}/${String(r.next).padStart(4, "0")}` })}</p>
        <div className="mt-2 grid grid-cols-2 gap-4">
          <Field label={t("Prefix")}><input name={`p_${r.kind}`} required maxLength={5} pattern="[A-Za-z0-9]{1,5}" defaultValue={r.prefix} className={`${field} uppercase`} /></Field>
          <Field label={t("Next number")}><input name={`n_${r.kind}`} required inputMode="numeric" pattern="[0-9]{1,4}" defaultValue={r.next} className={field} /></Field>
        </div></fieldset>)}
    </Saver>
  </>;
}

function FieldList({ label, list, set }: { label: string; list: Extra[]; set: (l: Extra[]) => void }) {
  const t = useT();
  return <fieldset><legend className="font-semibold">{label}</legend>
    <ul className="mt-2 space-y-2">{list.map((f) => <li key={f.key} className="flex gap-2">
      <input aria-label={t("Field name")} placeholder={t("Field name")} required maxLength={40} value={f.label} onChange={(e) => set(list.map((x) => x.key === f.key ? { ...x, label: e.target.value } : x))} className={field} />
      <button type="button" aria-label={`${t("Remove field")} ${f.label}`} onClick={() => set(list.filter((x) => x.key !== f.key))} className="grid size-11 shrink-0 place-items-center rounded-label hover:bg-cloth"><Trash size={20} aria-hidden="true" /></button>
    </li>)}</ul>
    {list.length < 8 && <button type="button" className={`${soft} mt-2`} onClick={() => set([...list, { key: `f${Date.now().toString(36)}`, label: "" }])}><Plus size={18} aria-hidden="true" />{t("Add a field")}</button>}
  </fieldset>;
}

export function NamesCard() {
  const me = useMe();
  return me ? <Names key={JSON.stringify(me.settings)} /> : <Loading />;
}
function Names() {
  const t = useT();
  const now = useMe()!.settings;
  const { mutate } = useSWRConfig();
  const [customer, setCustomer] = useState(now.fields?.customer ?? []);
  const [product, setProduct] = useState(now.fields?.product ?? []);
  return <>
    <h2 className={title}>{t("Your own words")}</h2>
    <p className="mt-2 text-ink-soft">{t("Rename the sales stages and add up to 8 fields of your own. Leave a stage empty to keep our name.")}</p>
    <Saver submit={t("Save")} save={(v) => api("setup/names", "PUT", { stages: Object.fromEntries(stageKeys.filter((k) => v[k]?.trim()).map((k) => [k, v[k]])), fields: { customer, product } })} after={() => { mutate("auth/me"); toast(t("Saved")); }}>
      <fieldset><legend className="font-semibold">{t("Sales stages")}</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">{stageKeys.map((k) => <Field key={k} label={t(customerStages[k])}><input name={k} maxLength={40} defaultValue={now.stages?.[k] ?? ""} className={field} /></Field>)}</div></fieldset>
      <FieldList label={t("Extra fields for customers")} list={customer} set={setCustomer} />
      <FieldList label={t("Extra fields for the price list")} list={product} set={setProduct} />
    </Saver>
  </>;
}

export function SampleCard() {
  const t = useT();
  const { mutate } = useSWRConfig();
  const sample = useApi<{ on: boolean }>("setup/sample");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const on = sample.data?.on;
  const go = async () => {
    if (on && !(await ask(t("Remove the sample customers, their chats, all their tasks and the sample items?"), t("Remove")))) return;
    setState({ busy: true });
    try {
      const { kept } = await api<{ kept?: number }>("setup/sample", on ? "DELETE" : "POST");
      await mutate(() => true);
      setState({});
      toast(on ? kept ? t("Sample data removed. {n} customers with a quotation were kept.", { n: kept }) : t("Sample data removed") : t("Sample data added"));
    } catch (e) { setState({ error: (e as Error).message }); }
  };
  return <>
    <h2 className={title}>{t("Sample data")}</h2>
    <p className="mt-2 mb-4 text-ink-soft">{t("Three made-up customers with chats, tasks and items, so you can try the app. They have no phone number, so no message can go out.")}</p>
    <Problem>{state.error && t(state.error)}</Problem>
    <button type="button" disabled={state.busy || !sample.data} onClick={go} className={on ? quiet : soft}>{t(on ? "Remove sample data" : "Add sample data")}</button>
  </>;
}
