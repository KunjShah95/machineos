"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle, Microphone, Paperclip, Sparkle, Stop } from "@phosphor-icons/react";
import { useSWRConfig } from "swr";
import { billTypes, findOne, MOST, pieces, type Entry, type EntryKind, type Item } from "@/lib/assist";
import { api, useApi, useHas, useMe, type Customer } from "@/lib/crm";
import { useLang, useT } from "@/lib/i18n";
import { channels, payMethods, rupees, toPaise, units } from "@/lib/money";
import { inDays, today, type Invoice, type Product } from "../business/bits";
import { Dialog, Field, field, primary, Problem, quiet, soft } from "./parts";

type Stuff = { id: string; name: string; unit: string; supplier: string; supplier_phone: string | null };
/** A direct sale is priced as the customer pays it, with GST. */
const withGst = (p: Product) => Math.round((p.price * (100 + p.gst_pct)) / 100);
/** Tax goes on a bill that can't be edited, so a missing rate is asked for and never guessed. */
const rate = (x: Item) => { const n = Number(x.gst); if (!x.gst?.trim() || !(n >= 0 && n <= 40)) throw new Error("Fill in the GST % of each item. Write 0 if there is none."); return n; };
const names: Record<EntryKind, string> = { customer: "Customer", quote: "Quotation", sale: "Direct sale", supply: "Supplier order", payment: "Payment received", bill: "Bill or expense", stock: "Stock change", material: "Material", product: "Price list", task: "Task" };
type Card = Entry & { key: number; use: boolean; link: string; invoice: boolean; state?: "saving" | "saved"; error?: string; href?: string };
type Hear = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: (e: { error: string }) => void };
const hearing = () => { const w = window as unknown as Record<string, (new () => Hear) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };

/** The browser's own speech service writes the words. They land in the box first, so a person can mend them. */
function Speak({ onWords, onState }: { onWords: (said: string) => void; onState: (on: boolean) => void }) {
  const t = useT(), app = useLang();
  const [lang, setLang] = useState<string>(app);
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState("");
  const live = useRef<Hear>(null);
  useEffect(() => () => live.current?.abort(), []);
  const turn = (v: boolean) => { setOn(v); onState(v); };
  const start = () => {
    const Hearing = hearing();
    if (!Hearing) return setProblem("This browser can't listen. Tap the microphone on your phone's keyboard instead, or use Chrome.");
    const h = new Hearing();
    Object.assign(h, { lang: `${lang}-IN`, continuous: true, interimResults: true });
    h.onresult = (e) => onWords(Array.from(e.results, (r) => r[0].transcript.trim()).join(" "));
    h.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") setProblem(e.error === "not-allowed" ? "Allow microphone access in your browser to record." : "Listening stopped. Try again, or type it."); };
    h.onend = () => { if (live.current === h) turn(false); };
    live.current = h; setProblem(""); turn(true); h.start();
  };
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2.5">
      <button type="button" aria-pressed={on} onClick={() => (on ? live.current?.stop() : start())} className={`${on ? `${primary} bg-block!` : primary} flex-auto`}>{on ? <><Stop size={20} weight="fill" aria-hidden="true" />{t("Stop")}</> : <><Microphone size={20} weight="fill" aria-hidden="true" />{t("Speak")}</>}</button>
      <select aria-label={t("Language you speak")} disabled={on} value={lang} onChange={(e) => setLang(e.target.value)} className={`${field} w-auto! flex-auto`}><option value="en">English</option><option value="hi">हिन्दी</option><option value="gu">ગુજરાતી</option></select>
    </div>
    {on && <p role="status" className="flex items-center gap-2 text-ink-soft"><span aria-hidden="true" className="size-2.5 animate-pulse rounded-full bg-block" />{t("Listening. Press Stop when you are done.")}</p>}
    <Problem>{problem && t(problem)}</Problem>
  </div>;
}

export function AssistDialog({ onClose }: { onClose: () => void }) {
  const t = useT(), me = useMe(), has = useHas(), { mutate } = useSWRConfig();
  const role = me?.role ?? "", sells = role === "admin" || role === "sales", books = role === "admin" || role === "accounts";
  const customersNow = useApi<Customer[]>(sells ? "customers?q=" : null), customers = customersNow.data ?? [];
  const invoicesNow = useApi<Invoice[]>(books && has("money") ? "invoices" : null), invoices = (invoicesNow.data ?? []).filter((i) => !i.cancelled_at && i.total - i.credited - i.paid > 0);
  const materialsNow = useApi<Stuff[]>(books && has("stock") ? "stock" : null), materials = materialsNow.data ?? [];
  const productsNow = useApi<Product[]>(sells && has("quotes") ? "products" : null), products = productsNow.data ?? [];
  const teamNow = useApi<{ id: string; name: string; active: boolean }[]>("team"), team = teamNow.data?.filter((p) => p.active) ?? [];
  const waiting = [customersNow, invoicesNow, materialsNow, productsNow, teamNow].some((x) => x.isLoading); // names are matched against these
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const [listening, setListening] = useState(false);
  const [step, setStep] = useState<{ done: number; all: number }>();
  const [error, setError] = useState("");
  const [cards, setCards] = useState<Card[]>();
  const [saving, setSaving] = useState(false);
  const before = useRef("");
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);

  const attach = async (f?: File) => {
    if (!f) return;
    setError("");
    try {
      if (/\.xlsx$/i.test(f.name)) { const { readSheet } = await import("@/lib/sheet"); setText(readSheet(new Uint8Array(await f.arrayBuffer()))); setFile(undefined); }
      else if (/\.(csv|tsv|txt)$/i.test(f.name)) { setText(await f.text()); setFile(undefined); }
      else setFile(f);
    } catch { setError("This file can't be read. Copy the rows in Excel and paste them here."); }
  };
  const toCard = (e: Entry, key: number): Card => {
    const who = [e.who, e.who_latin, e.company], c = findOne(customers, who, (x) => [x.name, x.company]);
    const link = e.kind === "payment" ? findOne(invoices, who, (x) => [x.customer, x.company])?.quote_id : e.kind === "task" ? findOne(team, who, (x) => [x.name])?.id : e.kind === "stock" ? e.items[0]?.id : e.kind === "quote" || e.kind === "sale" || e.kind === "customer" ? c?.id : "";
    const items = e.items.map((x) => { const p = products.find((y) => y.id === x.id); return p && (e.kind === "quote" || e.kind === "sale") ? { ...x, unit: p.unit || "Nos", price: x.price || String((e.kind === "sale" ? withGst(p) : p.price) / 100), gst: String(p.gst_pct), hsn: p.hsn } : x; });
    const from = e.kind === "supply" ? findOne(materials.filter((m, i) => m.supplier && materials.findIndex((y) => y.supplier === m.supplier) === i), who, (m) => [m.supplier]) ?? (e.who ? undefined : materials.find((m) => m.id === items[0]?.id && m.supplier)) : undefined;
    const known = e.kind === "material" ? findOne(materials, [items[0]?.name ?? ""], (x) => [x.name]) : e.kind === "product" ? findOne(products, [items[0]?.name ?? ""], (x) => [x.name]) : e.kind === "customer" ? c : undefined;
    return { ...e, ...(from && { who: from.supplier, phone: e.phone || (from.supplier_phone ?? "") }), channel: e.channel || "Counter", invoice: true, items, key, link: link ?? "", on: e.on || (e.kind === "payment" || e.kind === "bill" ? today() : ""), category: e.category || "Other", method: e.method || (e.kind === "payment" ? "UPI" : ""), move: e.move || "in", use: !known, error: known ? "This looks like one you already have. Tick it to add it anyway." : undefined };
  };
  const readIt = async () => {
    setError("");
    const parts = file ? [file] : pieces(text);
    if (!file && text.split(/\r?\n/).filter((r) => r.trim()).length > MOST) return setError("Bring in up to 300 rows at a time.");
    setStep({ done: 0, all: parts.length });
    const found: Entry[][] = [];
    let next = 0, done = 0;
    // Three at a time: quick for a long list, and gentle on the AI service.
    const worker = async () => {
      while (next < parts.length && !gone.current) {
        const at = next++, part = parts[at], form = new FormData();
        if (part instanceof File) form.set("file", part);
        found[at] = (await api<{ entries: Entry[] }>("assist/read", "POST", part instanceof File ? form : { text: part })).entries;
        if (!gone.current) setStep({ done: ++done, all: parts.length });
      }
    };
    try { await Promise.all([worker(), worker(), worker()]); setCards(found.flat().map(toCard)); }
    catch (e) { next = parts.length; setError((e as Error).message); }
    setStep(undefined);
  };

  const change = (key: number, c: Partial<Card>) => setCards((all) => all?.map((x) => (x.key === key ? { ...x, error: undefined, ...c } : x)));
  const save = async (c: Card): Promise<Partial<Card>> => {
    const [item] = c.items, paise = (v: string) => { const n = toPaise(v || "0"); if (!Number.isFinite(n)) throw new Error("Check the numbers."); return n; };
    if (c.kind === "customer") return { link: (await api<{ id: string }>("customers", "POST", { name: c.who || c.company, company: c.company, phone: c.phone || null, city: c.city, notes: c.note })).id };
    if (c.kind === "quote") {
      if (!c.link) throw new Error("Choose a customer");
      if (!c.items.length || c.items.some((x) => !x.name || !Number(x.qty) || !toPaise(x.price))) throw new Error("Fill in the quantity and price of each item.");
      const lines = c.items.map((x) => { const p = products.find((y) => y.id === x.id); return { product_id: p?.id ?? null, name: x.name, about: p?.about || (!p && x.sku?.trim() ? `Code: ${x.sku.trim()}` : ""), unit: x.unit || "Nos", hsn: x.hsn?.trim() ?? "", qty: Number(x.qty), price: paise(x.price), gst_pct: rate(x), discount_pct: 0 }; });
      return { href: `/quotes?q=${(await api<{ id: string }>("quotes", "POST", { customer_id: c.link, export: false, lines, charges: [], ship_to: null, round: true, notes: c.note, terms: {}, valid_until: inDays(15) })).id}` };
    }
    if (c.kind === "sale") {
      const lines = c.items.map((x) => { const p = products.find((y) => y.id === x.id); if (!p && !x.name.trim()) throw new Error("Choose each item, or type its name."); if (!Number(x.qty) || !toPaise(x.price)) throw new Error("Fill in the quantity and price of each item."); return { product_id: p?.id ?? null, name: p?.name ?? x.name.trim(), about: !p && x.sku?.trim() ? `Code: ${x.sku.trim()}` : "", hsn: x.hsn?.trim() ?? "", unit: x.unit || "Nos", qty: Number(x.qty), price: paise(x.price), gst_pct: rate(x) }; });
      if (!lines.length) throw new Error("Choose each item, or type its name.");
      const total = lines.reduce((n, l) => n + Math.round(l.qty * l.price), 0);
      const made = await api<{ id: string }>("sales", "POST", { customer_id: c.link || null, buyer: c.link ? null : { name: c.who, phone: c.phone, address: "", city: c.city, state_code: "", gstin: "" }, channel: c.channel, ref: "", lines, deliver: false, ship_to: null, invoice: c.invoice, paid: c.method ? { amount: c.amount ? paise(c.amount) : total, method: c.method, note: c.ref } : null, notes: c.note });
      return { href: `/quotes?q=${made.id}` };
    }
    if (c.kind === "supply") {
      if (!c.items.length || c.items.some((x) => !x.id || !Number(x.qty))) throw new Error("Choose each material and fill in how much.");
      await api("stock/orders", "POST", { supplier: c.who, phone: c.phone, lines: c.items.map((x) => ({ material_id: x.id, qty: Number(x.qty) })) });
    }
    if (c.kind === "payment") { if (!c.link) throw new Error("Choose an invoice"); await api(`quotes/${c.link}/payments`, "POST", { amount: paise(c.amount), paid_on: c.on, method: c.method, note: c.ref || c.note }); }
    if (c.kind === "bill") await api("bills", "POST", { payee: c.who, category: c.category, source: "", amount: paise(c.amount), gst: paise(c.gst), bill_no: c.ref, billed_on: c.on, due_on: c.due || null, paid_on: c.method ? c.on : null, paid_by: c.method });
    if (c.kind === "stock") { if (!c.link) throw new Error("Choose a material"); await api(`stock/materials/${c.link}/move`, "POST", { why: c.move, qty: Number(item?.qty), about: c.note.slice(0, 200) }); }
    if (c.kind === "material") await api("stock/materials", "POST", [{ name: item?.name, unit: item?.unit, min_level: 0, supplier: c.who, supplier_phone: c.phone, have: Number(item?.qty || 0) }]);
    if (c.kind === "product") await api("products", "POST", [{ name: item?.name, code: item?.sku?.trim() ?? "", unit: item?.unit || "Nos", hsn: item?.hsn?.trim() ?? "", price: paise(item?.price ?? ""), cost: paise(c.amount), gst_pct: Number(c.gst || 18), extra: {} }]);
    if (c.kind === "task") await api("tasks", "POST", { title: c.note.slice(0, 200), body: c.note.length > 200 ? c.note : "", due_on: c.due || null, ...(c.link && { assignee_id: c.link }) });
    return {};
  };
  const saveAll = async () => {
    setSaving(true);
    // New customers and materials first, so the entries that need them can find them.
    const order: EntryKind[] = ["customer", "material", "product"], made: { names: string[]; id: string }[] = [];
    const todo = (cards ?? []).filter((c) => c.use && c.state !== "saved").sort((a, b) => Number(order.includes(b.kind)) - Number(order.includes(a.kind)));
    for (const card of todo) {
      const c = (card.kind === "quote" || card.kind === "sale") && !card.link ? { ...card, link: findOne(made, [card.who, card.who_latin, card.company], (m) => m.names)?.id ?? "" } : card;
      change(c.key, { state: "saving", link: c.link });
      try { const r = await save(c); if (c.kind === "customer") made.push({ names: [c.who, c.who_latin, c.company], id: r.link! }); change(c.key, { ...r, state: "saved" }); }
      catch (e) { change(c.key, { state: undefined, error: (e as Error).message }); }
    }
    mutate((k) => typeof k === "string" && !k.startsWith("auth/"));
    setSaving(false);
  };

  const left = cards?.filter((c) => c.use && c.state !== "saved").length ?? 0;
  if (cards) return <Dialog title={t("Check and save")} onClose={onClose}>
    {cards.length ? <><p className="rounded-label bg-review-tint px-3 py-2 text-review">{t("Read by AI. Check every entry. Nothing is saved until you press Save.")}</p>
      <ul className="mt-4 space-y-3">{cards.map((c) => <li key={c.key} className="rounded-2xl border border-line p-4">
        <div className="flex min-h-8 items-center gap-3">{c.state === "saved" ? <CheckCircle size={22} weight="fill" className="shrink-0 text-ok" aria-hidden="true" /> : <input type="checkbox" checked={c.use} disabled={saving} aria-label={`${t("Save")}: ${t(names[c.kind])} ${c.who || c.items[0]?.name || c.note}`} onChange={(e) => change(c.key, { use: e.target.checked })} className="size-5 shrink-0 accent-thread" />}<strong className="flex-1 font-semibold">{t(names[c.kind])}</strong>{c.state && <span role="status" className={c.state === "saved" ? "text-ok" : "text-ink-soft"}>{t(c.state === "saved" ? "Saved" : "Saving")}</span>}</div>
        {c.said && <q className="mt-1 block text-[0.95rem] wrap-anywhere text-ink-soft">{c.said}</q>}
        {c.state === "saved" ? c.href && <Link href={c.href} onClick={onClose} className={`${soft} mt-3`}>{t(c.kind === "sale" ? "Open sale" : "Open quotation")}</Link> : c.use && <fieldset disabled={saving} className="mt-3 min-w-0 space-y-3"><Fields c={c} set={(v) => change(c.key, v)} {...{ customers, invoices, materials, products, team }} /></fieldset>}
        <div className="mt-2"><Problem>{c.error && t(c.error)}</Problem></div>
      </li>)}</ul></> : <p>{t("Nothing to enter was found. Say or write it again with a name, an amount or a quantity.")}</p>}
    <div className="sticky bottom-0 -mx-6 mt-5 -mb-6 flex flex-wrap gap-2.5 border-t border-line bg-paper px-6 py-4 sm:-mx-8 sm:-mb-8 sm:px-8">{left > 0 && <button type="button" disabled={saving} onClick={saveAll} className={`${primary} flex-auto`}>{saving ? t("Saving") : t("Save {n} entries", { n: left })}</button>}<button type="button" disabled={saving} onClick={() => { const all = cards.some((c) => c.state === "saved"); setCards(undefined); if (all) { setText(""); setFile(undefined); } }} className={quiet}>{t(left ? "Back" : "Enter more")}</button></div>
  </Dialog>;

  return <Dialog title={t("Tell the app")} onClose={onClose}>
    <div className="space-y-4">
      <p className="text-ink-soft">{t("Say or write what happened. Paste rows, or add a photo, a PDF or an Excel file. The app fills in the forms, and you check them.")}</p>
      <Speak onWords={(w) => setText([before.current, w].filter(Boolean).join("\n"))} onState={(on) => { if (on) before.current = text; setListening(on); }} />
      <Field label={t("What happened?")}><textarea rows={6} value={text} readOnly={listening} disabled={!!file} onChange={(e) => setText(e.target.value)} placeholder={t("Received 50,000 from Arun by UPI. Tell Asha to call Meera tomorrow.")} className={field} /></Field>
      <div className="flex flex-wrap items-center gap-3"><label className={`${quiet} cursor-pointer focus-within:outline-2 focus-within:outline-thread`}><Paperclip size={20} aria-hidden="true" />{t("Photo, PDF or Excel")}<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf,.xlsx,.csv,.tsv,.txt" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ""; }} /></label>{file && <span className="flex min-w-0 items-center gap-2"><span className="truncate">{file.name}</span><button type="button" onClick={() => setFile(undefined)} className="min-h-11 font-medium text-thread hover:underline">{t("Remove")}</button></span>}</div>
      <Problem>{error && t(error)}</Problem>
      <button type="button" disabled={!!step || listening || waiting || (!file && text.trim().length < 3)} onClick={readIt} className={`${primary} w-full`}><Sparkle size={20} aria-hidden="true" />{step ? step.all > 1 ? t("Reading, {done} of {all}", step) : t("Reading") : t("Fill in the forms")}</button>
      <p className="text-sm text-ink-soft">{t("Your words go to an outside AI service. Speech is written down by your browser's own service.")}</p>
    </div>
  </Dialog>;
}

function Fields({ c, set, customers, invoices, materials, products, team }: { c: Card; set: (v: Partial<Card>) => void; customers: Customer[]; invoices: Invoice[]; materials: Stuff[]; products: Product[]; team: { id: string; name: string }[] }) {
  const t = useT();
  const mark = (k: string) => (c.check.includes(k) ? "border-review! bg-review-tint!" : "");
  const text = (k: "who" | "company" | "phone" | "city" | "amount" | "gst" | "ref" | "note", label: string) => <Field label={t(label)}><input value={c[k]} inputMode={k === "amount" || k === "gst" ? "decimal" : k === "phone" ? "tel" : undefined} onChange={(e) => set({ [k]: e.target.value, check: c.check.filter((x) => x !== k) })} className={`${field} ${mark(k)}`} /></Field>;
  const day = (k: "on" | "due", label: string) => <Field label={t(label)}><input type="date" value={c[k]} max={k === "on" ? today() : undefined} onChange={(e) => set({ [k]: e.target.value })} className={field} /></Field>;
  const pick = (k: "link" | "method" | "category" | "move" | "channel", label: string, options: (readonly [string, string])[], none?: string) => <Field label={t(label)}><select value={c[k]} onChange={(e) => set({ [k]: e.target.value })} className={`${field} ${k === "link" && !c.link && none !== "Me" && c.kind !== "sale" ? "border-review!" : ""}`}>{none !== undefined && <option value="">{t(none)}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>;
  const item = (i: number, k: keyof Item, label: string) => <Field label={t(label)}><input value={c.items[i]?.[k] ?? ""} maxLength={k === "hsn" ? 8 : k === "sku" ? 40 : 200} inputMode={k === "qty" || k === "price" || k === "gst" ? "decimal" : undefined} onChange={(e) => set({ items: Array.from({ length: Math.max(c.items.length, i + 1) }, (_, n) => ({ ...(c.items[n] ?? { name: "", id: "", qty: "", unit: "Nos", price: "" }), ...(n === i && { [k]: e.target.value }) })), check: c.check.filter((x) => x !== k) })} className={`${field} ${mark(k)}`} /></Field>;
  /** One line, picked from what the company already has. */
  const unitOf = (i: number) => <Field label={t("Unit")}><select value={c.items[i].unit || "Nos"} onChange={(e) => set({ items: c.items.map((x, n) => (n === i ? { ...x, unit: e.target.value } : x)) })} className={field}>{Object.keys(units).map((u) => <option key={u} value={u}>{t(u)}</option>)}</select></Field>;
  const tax = (i: number) => <>{item(i, "gst", "GST %")}{item(i, "hsn", "HSN code")}</>;
  const more = <button type="button" className={`${quiet} justify-self-start`} onClick={() => set({ items: [...c.items, { name: "", id: "", qty: "1", unit: "Nos", price: "", gst: "", hsn: "" }] })}>{t("Add item")}</button>;
  const less = (i: number) => c.items.length > 1 && <button type="button" className={`${quiet} col-span-full justify-self-start`} onClick={() => set({ items: c.items.filter((_, n) => n !== i) })}>{t("Remove")}</button>;
  const row = (i: number, options: { id: string; name: string }[], label: string, from: (id: string) => Partial<Item>) => <Field label={t(label)}><select value={c.items[i].id} onChange={(e) => set({ items: c.items.map((x, n) => (n === i ? { ...x, id: e.target.value, ...from(e.target.value) } : x)) })} className={`${field} ${c.items[i].id ? "" : "border-review!"}`}><option value="">{c.items[i].name || t("Choose")}</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>;
  const total = c.items.reduce((n, x) => n + Math.round((Number(x.qty) || 0) * (toPaise(x.price) || 0)), 0);
  const methods = payMethods.map((m) => [m, t(m)] as const), two = "grid gap-3 sm:grid-cols-2";
  return <>
    {c.check.length > 0 && <p className="text-[0.95rem] text-review">{t("Look at the marked numbers. They are not written exactly like this in what you gave.")}</p>}
    {c.kind === "customer" && <div className={two}>{text("who", "Name")}{text("company", "Company")}{text("phone", "Phone number")}{text("city", "City")}</div>}
    {c.kind === "quote" && <>{pick("link", "Customer", customers.map((x) => [x.id, [x.name, x.company].filter(Boolean).join(", ")] as const), c.who || "Choose a customer")}{c.items.map((_, i) => <div key={i} className="grid grid-cols-2 gap-3 border-t border-line pt-3 sm:grid-cols-[1fr_5.5rem_8rem]"><div className="max-sm:col-span-2">{item(i, "name", "Machine or part")}</div>{item(i, "qty", "Quantity")}{item(i, "price", "Price each (₹)")}<div className="col-span-full grid grid-cols-3 gap-3">{tax(i)}{unitOf(i)}</div>{!c.items[i].id && <div className="col-span-full">{item(i, "sku", "Product code (optional)")}</div>}{less(i)}</div>)}{more}</>}
    {c.kind === "sale" && <>{pick("link", "Customer", customers.map((x) => [x.id, [x.name, x.company].filter(Boolean).join(", ")] as const), c.who || "Walk-in or new customer")}
      {c.items.map((_, i) => <div key={i} className="grid grid-cols-2 gap-3 border-t border-line pt-3"><div className="col-span-2">{row(i, products.map((p) => ({ id: p.id, name: p.extra.code ? `${p.extra.code}, ${p.name}` : p.name })), "Machine or part", (id) => { const p = products.find((x) => x.id === id); return p ? { price: String(withGst(p) / 100), unit: p.unit, gst: String(p.gst_pct), hsn: p.hsn } : { gst: "", hsn: "" }; })}</div>{!c.items[i].id && <><div className="col-span-2">{item(i, "name", "Not in the price list? Type its name")}</div><div className="col-span-2">{item(i, "sku", "Product code (optional)")}</div></>}{item(i, "qty", "Quantity")}{item(i, "price", "Price each with GST (₹)")}{tax(i)}{!c.items[i].id && unitOf(i)}{less(i)}</div>)}{more}
      <p className="flex justify-between gap-3 border-t border-line pt-3 font-semibold"><span>{t("To pay, with GST")}</span><span className="type-data">{rupees(total)}</span></p>
      <div className={two}>{pick("channel", "Where was it sold?", channels.map((x) => [x, t(x)] as const))}{pick("method", "Paid by", methods, "Not paid yet")}{c.method && c.amount && text("amount", "Amount received (₹)")}</div>
      <label className="flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" checked={c.invoice} onChange={(e) => set({ invoice: e.target.checked })} className="size-5 accent-thread" />{t("Make the GST invoice now")}</label></>}
    {c.kind === "supply" && <><div className={two}>{text("who", "Supplier")}{text("phone", "Supplier's phone")}</div>{c.items.map((x, i) => <div key={i} className="grid grid-cols-[1fr_7rem] items-end gap-3 border-t border-line pt-3">{row(i, materials, "Material", (id) => ({ unit: materials.find((m) => m.id === id)?.unit ?? "" }))}<Field label={`${t("Quantity")}${x.id ? ` (${x.unit})` : ""}`}><input value={x.qty} inputMode="decimal" onChange={(e) => set({ items: c.items.map((y, n) => (n === i ? { ...y, qty: e.target.value } : y)), check: c.check.filter((k) => k !== "qty") })} className={`${field} ${mark("qty")}`} /></Field></div>)}</>}
    {c.kind === "payment" && <>{pick("link", "Invoice", invoices.map((x) => [x.quote_id, `${x.customer}, ${x.number}, ${t("Still to pay")} ${rupees(x.total - x.credited - x.paid)}`] as const), "Choose an invoice")}<div className={two}>{text("amount", "Amount received (₹)")}{day("on", "Date received")}{pick("method", "How", methods)}{text("ref", "UTR, cheque number or note")}</div></>}
    {c.kind === "bill" && <div className={two}>{text("who", "Paid to")}{text("amount", "Total with GST (₹)")}{text("gst", "GST in it (₹)")}{pick("category", "Type", billTypes.map((b) => [b, t(b)] as const))}{day("on", "Bill date")}{day("due", "Pay by")}{pick("method", "Paid by", methods, "Not paid yet")}{text("ref", "Bill number")}</div>}
    {c.kind === "stock" && <div className={two}>{pick("link", "Material", materials.map((m) => [m.id, `${m.name} (${m.unit})`] as const), "Choose a material")}{pick("move", "What happened?", [["in", t("Material came in")], ["out", t("Material went out")], ["count", t("I counted it")]])}{item(0, "qty", "Quantity")}{text("note", "Note")}</div>}
    {c.kind === "material" && <div className={two}>{item(0, "name", "Name")}{item(0, "unit", "Unit (kg, piece, metre)")}{item(0, "qty", "In store now")}{text("who", "Supplier")}{text("phone", "Supplier's phone")}</div>}
    {c.kind === "product" && <div className={two}>{item(0, "name", "Machine or part")}<Field label={t("Unit")}><select value={c.items[0]?.unit || "Nos"} onChange={(e) => set({ items: c.items.map((x, n) => (n ? x : { ...x, unit: e.target.value })) })} className={field}>{Object.keys(units).map((u) => <option key={u} value={u}>{t(u)}</option>)}</select></Field>{item(0, "sku", "Product code (optional)")}{item(0, "hsn", "HSN code")}{item(0, "price", "Selling price (₹)")}{text("amount", "Your cost (₹)")}{text("gst", "GST %")}</div>}
    {c.kind === "task" && <>{text("note", "Task")}<div className={two}>{pick("link", "Person", team.map((p) => [p.id, p.name] as const), "Me")}{day("due", "Due date")}</div></>}
  </>;
}
