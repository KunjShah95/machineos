"use client";

import { Fragment, useDeferredValue, useState } from "react";
import { Plus, Trash, WhatsappLogo } from "@phosphor-icons/react";
import { api, dayOf, useApi, when } from "@/lib/crm";
import { useT, type T } from "@/lib/i18n";
import { Dialog, Field, field, PageHead, primary, Problem, quiet, Saver, SearchField, soft, Tabs } from "../crm/parts";
import { act, card, Empty, Figures, Pill, Ready } from "./bits";
import { ChartCard, Rows, shorten } from "./charts";
import { ask } from "../crm/confirm";
import { materialStages, stageKeys, type MaterialStage } from "@/lib/materials";

type Material = { id: string; code: string; stage: MaterialStage; name: string; unit: string; min_level: number; supplier: string; supplier_phone: string | null; have: number; need: number; coming: number };
type Recipe = { id: string; name: string; parts: { material_id: string; qty: number }[] };
type Goods = { id: string; name: string; unit: string; track: boolean; have: number; making: number };
type Line = { material_id: string; name: string; unit: string; qty: number };
type SupplierOrder = { id: string; number: string; supplier: string; phone: string | null; lines: Line[]; status: "ordered" | "received" | "cancelled"; created_at: string; closed_at: string | null; by: string };
const n = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });
/** What to buy so that open orders are covered and the shelf ends at its lowest level. */
const short = (m: Material) => Math.max(0, Math.round((m.min_level + m.need - m.have - m.coming) * 1000) / 1000);
const number = (v: string) => Number(v.replaceAll(",", "") || 0);
const decimal = { inputMode: "decimal", pattern: "[0-9,]+(\\.[0-9]{1,3})?" } as const;

export function Stock() {
  const t = useT();
  const stock = useApi<Material[]>("stock", 30000);
  const recipes = useApi<Recipe[]>("stock/recipes");
  const orders = useApi<SupplierOrder[]>("stock/orders");
  const goods = useApi<Goods[]>("stock/products");
  const [counting, setCounting] = useState<Goods>();
  const [tab, setTab] = useState("stock");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState<MaterialStage | "">("");
  const q = useDeferredValue(search.trim().toLowerCase());
  const [open, setOpen] = useState<Material | null>(null);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [dialog, setDialog] = useState<"add" | "order" | null>(null);
  const refresh = () => { stock.mutate(); orders.mutate(); };
  return (
    <>
      <PageHead title={t("Stock")}>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={search} onChange={setSearch} label={t("Search stock")} placeholder={t("Material or supplier")} />
          <button type="button" className={quiet} onClick={() => setDialog("add")}><Plus size={20} weight="bold" aria-hidden="true" />{t("Add material")}</button>
          <button type="button" disabled={!stock.data?.length} className={primary} onClick={() => setDialog("order")}>{t("Order from supplier")}</button>
        </div>
      </PageHead>
      <Ready from={stock}>{(all) => {
        const toBuy = all.filter((m) => short(m) > 0).length;
        const incoming = all.filter((m) => m.coming > 0).length;
        const openOrders = orders.data?.filter((o) => o.status === "ordered").length ?? 0;
        const materials = all.filter((m) => (!stage || m.stage === stage) && (!q || `${m.code} ${m.name} ${m.supplier}`.toLowerCase().includes(q))).sort((a, b) => stageKeys.indexOf(a.stage) - stageKeys.indexOf(b.stage));
        const buyList = all.filter((m) => short(m) > 0).sort((a, b) => short(b) - short(a)).slice(0, 8).map((m) => ({ label: shorten(m.name, 16), value: short(m), note: `${n(m.have)} ${m.unit} ${t("in store")}` }));
        return <div className="max-w-[88rem] space-y-5 p-4 lg:p-6">
          <Figures items={[
            [t("Materials"), String(all.length)],
            [t("To buy"), String(toBuy), toBuy > 0],
            [t("On the way"), String(incoming)],
            [t("Supplier orders"), String(openOrders)],
          ]} />
          <div className="overflow-x-auto"><Tabs value={tab} onChange={setTab} options={[["stock", t("Material"), all.length], ["recipes", t("What each product uses"), recipes.data?.length ?? 0], ["goods", t("Finished goods"), goods.data?.filter((p) => p.track).length ?? 0], ["orders", t("Supplier orders"), openOrders]]} /></div>
          {tab === "stock" && <>{buyList.length > 0 && <ChartCard title={t("What to buy")} note={t("Shortages against the lowest level, largest first.")}><Rows data={buyList} format={n} labelWidth={140} /></ChartCard>}
            <div className="overflow-x-auto"><Tabs value={stage || "all"} onChange={(v) => setStage(v === "all" ? "" : v as MaterialStage)} options={[["all", t("All"), all.length], ...stageKeys.map((k) => [k, t(materialStages[k].label), all.filter((m) => m.stage === k).length] as [string, string, number])]} /></div>
            <div className={`${card} overflow-x-auto`}>{materials.length ? <table className="w-full text-left"><thead className="bg-cloth/45 text-sm text-ink-soft"><tr>{["Material", "In store", "Open orders need", "Coming", "To buy"].map((h, i) => <th key={h} className={`px-4 py-3 font-medium ${i === 2 || i === 3 ? "hidden text-right sm:table-cell" : i ? "text-right" : "sm:pl-5"}`}>{t(h)}</th>)}</tr></thead>
            <tbody className="divide-y divide-line border-t border-line">{materials.map((m, i) => <Fragment key={m.id}>{m.stage !== materials[i - 1]?.stage && <tr className="bg-cloth/45"><th colSpan={5} scope="colgroup" className="px-4 py-2 text-left font-semibold sm:pl-5">{t(materialStages[m.stage].label)}</th></tr>}<tr className="transition-colors duration-150 hover:bg-cloth/70">
              <td className="px-4 py-2.5 sm:pl-5"><button type="button" onClick={() => setOpen(m)} className="min-h-11 text-left"><strong className="block font-semibold text-ink underline-offset-4 hover:underline">{m.name}</strong><span className="text-[0.9375rem] text-ink-soft">{[m.code, m.supplier].filter(Boolean).join(", ")}</span></button></td>
              <td className={`type-data px-4 text-right font-semibold ${m.have < 0 ? "text-block" : ""}`}>{n(m.have)} {m.unit}</td><td className="type-data hidden px-4 text-right sm:table-cell">{n(m.need)}</td><td className="type-data hidden px-4 text-right sm:table-cell">{n(m.coming)}</td>
              <td className="px-4 text-right">{short(m) ? <Pill tone="bad">{n(short(m))} {m.unit}</Pill> : <span className="font-medium text-ok">{t("Enough")}</span>}</td></tr></Fragment>)}</tbody></table> : <Empty>{q || stage ? <span className="space-y-2"><span className="block">{t("No materials match that search.")}</span><button type="button" onClick={() => { setSearch(""); setStage(""); }} className="font-semibold text-thread hover:underline">{t("Clear search")}</button></span> : t("Add your raw material first. Then set what each product uses, and the app shows what to buy.")}</Empty>}</div></>}
          {tab === "recipes" && <Ready from={recipes}>{(list) => <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-line">{list.map((r) => <li key={r.id} className="flex items-center gap-4 px-4 py-3 sm:px-5"><span className="min-w-0 flex-1"><strong className="block font-semibold">{r.name}</strong>{r.parts.length ? stageKeys.map((k) => { const used = r.parts.flatMap((p) => { const m = all.find((x) => x.id === p.material_id); return m?.stage === k ? [`${n(p.qty)} ${m.unit} ${m.name}`] : []; }); return used.length > 0 && <span key={k} className="block text-ink-soft"><span className="font-medium">{t(materialStages[k].label)}:</span> {used.join(", ")}</span>; }) : <span className="block text-ink-soft">{t("Not set. Its orders don't count as needed.")}</span>}</span><button type="button" disabled={!all.length} className={quiet} onClick={() => setRecipe(r)}>{t("Edit")}</button></li>)}</ul> : <Empty>{t("No machines or parts yet.")}</Empty>}</div>}</Ready>}
          {tab === "goods" && <Ready from={goods}>{(list) => <div className="space-y-3"><p className="text-ink-soft">{t("Count the products you keep ready to sell. A direct sale or a load takes them out, and a finished job card for stock puts them in.")}</p><div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-line">{list.map((p) => <li key={p.id} className="flex items-center gap-4 px-4 py-3 sm:px-5"><span className="min-w-0 flex-1"><strong className="block font-semibold">{p.name}</strong><span className="text-ink-soft">{p.making ? t("{n} being made", { n: n(p.making) }) : !p.track && t("Not counted")}</span></span>{p.track && <span className={`type-data text-lg font-semibold ${p.have < 0 ? "text-block" : ""}`}>{n(p.have)} {t(p.unit)}</span>}<button type="button" className={p.track ? quiet : soft} onClick={() => setCounting(p)}>{t(p.track ? "Count" : "Start counting")}</button></li>)}</ul> : <Empty>{t("No machines or parts yet.")}</Empty>}</div></div>}</Ready>}
          {tab === "orders" && <Ready from={orders}>{(list) => <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-line">{list.map((o) => <SupplierRow key={o.id} o={o} refresh={refresh} />)}</ul> : <Empty>{t("No orders to suppliers yet.")}</Empty>}</div>}</Ready>}
        </div>;
      }}</Ready>
      {counting && <Dialog title={counting.name} onClose={() => setCounting(undefined)}><Saver submit={t("Save")} after={() => { setCounting(undefined); goods.mutate(); }} save={(v) => api(`stock/products/${counting.id}/count`, "POST", { qty: number(v.qty), about: v.about })}><Field label={`${t("Ready to sell now")} (${t(counting.unit)})`}><input name="qty" required autoFocus {...decimal} defaultValue={Math.max(0, counting.have)} className={field} /></Field><Field label={t("Note")}><input name="about" maxLength={200} className={field} /></Field></Saver>
        {counting.track && <button type="button" className={`${quiet} mt-4`} onClick={() => act(() => api(`stock/products/${counting.id}/count`, "POST", { qty: null }).then(() => { setCounting(undefined); goods.mutate(); }), "Saved", t)}>{t("Stop counting this product")}</button>}</Dialog>}
      {dialog === "add" && <Dialog title={t("Add material")} onClose={() => setDialog(null)}><AddMaterial onDone={() => { setDialog(null); refresh(); }} /></Dialog>}
      {dialog === "order" && stock.data && <OrderDialog all={stock.data} onClose={() => setDialog(null)} onDone={() => { setDialog(null); refresh(); setTab("orders"); }} />}
      {open && <MaterialDialog m={stock.data?.find((x) => x.id === open.id) ?? open} refresh={refresh} onClose={() => setOpen(null)} />}
      {recipe && stock.data && <RecipeDialog r={recipe} all={stock.data} onClose={() => setRecipe(null)} onDone={() => { setRecipe(null); recipes.mutate(); stock.mutate(); }} />}
    </>
  );
}

function MaterialFields({ m }: { m?: Material }) {
  const t = useT();
  return <>
    <Field label={t("Name")}><input name="name" required maxLength={200} defaultValue={m?.name} className={field} /></Field>
    <div className="grid grid-cols-2 gap-4"><Field label={t("Stage")}><select name="stage" defaultValue={m?.stage ?? "raw"} className={field}>{stageKeys.map((k) => <option key={k} value={k}>{t(materialStages[k].label)}</option>)}</select></Field><Field label={t("Material ID (empty makes one)")}><input name="code" maxLength={40} required={!!m?.code} defaultValue={m?.code} className={field} /></Field>
      <Field label={t("Unit (kg, piece, metre)")}><input name="unit" required maxLength={20} defaultValue={m?.unit} className={field} /></Field><Field label={t("Lowest level")}><input name="min" {...decimal} defaultValue={m?.min_level ?? ""} className={field} /></Field>
      <Field label={t("Supplier")}><input name="supplier" maxLength={200} defaultValue={m?.supplier} className={field} /></Field><Field label={t("Supplier's phone")}><input name="phone" type="tel" maxLength={20} defaultValue={m?.supplier_phone ?? ""} className={field} /></Field></div>
  </>;
}
const toMaterial = (v: Record<string, string>) => ({ code: v.code, stage: v.stage, name: v.name, unit: v.unit, min_level: number(v.min), supplier: v.supplier, supplier_phone: v.phone });

function AddMaterial({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const rows = text.split(/\r?\n/).filter((r) => r.trim()).map((r) => r.split("\t").map((c) => c.trim())).filter((c, i) => i || !/^(material )?name$/i.test(c[0]))
    .map(([name = "", unit = "", have = "", min = "", supplier = "", supplier_phone = "", stage = "", code = ""]) => ({ name, unit, have: number(have), min_level: number(min), supplier, supplier_phone, code, ...(stage && { stage: stageKeys.find((k) => [k, materialStages[k].label, t(materialStages[k].label)].some((w) => w.toLowerCase() === stage.toLowerCase())) ?? null }) }));
  const bad = rows.find((r) => r.stage === null || !r.name || !r.unit || !(r.have >= 0) || !(r.min_level >= 0));
  return <>
    <Saver submit={t("Save")} after={onDone} save={(v) => api("stock/materials", "POST", [{ ...toMaterial(v), have: number(v.have) }])}><MaterialFields /><Field label={t("In store now")}><input name="have" required {...decimal} className={field} /></Field></Saver>
    <details className="mt-6"><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Paste a list from Excel")}</summary>
      <Field label={t("Columns in this order: name, unit, in store now, lowest level, supplier, supplier's phone, stage, material ID")}><textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} className={field} /></Field>
      <Problem>{bad && `${t("Check this row:")} ${[bad.name, bad.unit].filter(Boolean).join(", ")}`}</Problem>
      <button type="button" disabled={!rows.length || !!bad} className={`${soft} mt-3`} onClick={() => act(() => api("stock/materials", "POST", rows).then(onDone), "Saved", t)}>{t("Save {n} rows", { n: rows.length })}</button></details>
  </>;
}

const reasons = { count: "Counted", in: "Added", out: "Taken out", order: "Used for an order", supplier: "Came from supplier" } as const;
function MaterialDialog({ m, refresh, onClose }: { m: Material; refresh: () => void; onClose: () => void }) {
  const t = useT();
  const moves = useApi<{ id: number; qty: number; why: keyof typeof reasons; about: string; at: string; by: string }[]>(`stock/materials/${m.id}`);
  const [why, setWhy] = useState("in");
  return (
    <Dialog title={m.name} onClose={onClose}>
      <p className="type-data text-2xl font-semibold">{n(m.have)} {m.unit}</p>
      <p className="text-ink-soft">{t("Open orders need")} {n(m.need)}. {t("Coming")} {n(m.coming)}.</p>
      <Saver key={m.have} submit={t("Save")} after={() => { moves.mutate(); refresh(); }} save={(v) => api(`stock/materials/${m.id}/move`, "POST", { why, qty: number(v.qty), about: v.about })}>
        <div className="grid grid-cols-2 gap-4"><Field label={t("What happened?")}><select value={why} onChange={(e) => setWhy(e.target.value)} className={field}><option value="in">{t("Material came in")}</option><option value="out">{t("Material went out")}</option><option value="count">{t("I counted it")}</option></select></Field>
          <Field label={`${t(why === "count" ? "In store now" : "Quantity")} (${m.unit})`}><input name="qty" required {...decimal} className={field} /></Field></div>
        <Field label={t("Note")}><input name="about" maxLength={200} className={field} /></Field>
      </Saver>
      <details className="mt-6 border-t border-line pt-3"><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("Edit this material")}</summary>
        <Saver submit={t("Save")} after={() => { refresh(); onClose(); }} save={(v) => api(`stock/materials/${m.id}`, "PATCH", toMaterial(v))}><MaterialFields m={m} /></Saver>
        <button type="button" className={`${quiet} mt-3 text-block`} onClick={async () => { if (await ask(t("Remove {name} from stock?", { name: m.name }), t("Remove"))) act(() => api(`stock/materials/${m.id}`, "PATCH", { active: false }).then(() => { refresh(); onClose(); }), "Removed", t); }}>{t("Remove")}</button></details>
      <h3 className="mt-6 font-semibold">{t("What happened")}</h3>
      <Ready from={moves}>{(list) => <ul className="mt-2 divide-y divide-line">{list.map((x) => <li key={x.id} className="flex justify-between gap-3 py-2"><span><span className="font-medium">{t(reasons[x.why])}</span><span className="block text-ink-soft">{[x.about, x.by, when(x.at)].filter(Boolean).join(", ")}</span></span><span className={`type-data font-semibold ${x.qty < 0 ? "text-block" : "text-ok"}`}>{x.qty > 0 && "+"}{n(x.qty)}</span></li>)}</ul>}</Ready>
    </Dialog>
  );
}

type Pick = { material_id: string; qty: string };
function Lines({ all, lines, onChange }: { all: Material[]; lines: Pick[]; onChange: (l: Pick[]) => void }) {
  const t = useT();
  const free = all.filter((m) => !lines.some((l) => l.material_id === m.id));
  const change = (i: number, c: Partial<Pick>) => onChange(lines.map((l, x) => (x === i ? { ...l, ...c } : l)));
  return <>
    <ul className="space-y-2">{lines.map((l, i) => { const m = all.find((x) => x.id === l.material_id); return (
      <li key={l.material_id} className="flex items-end gap-2"><div className="min-w-0 flex-1"><Field label={t("Material")}><select value={l.material_id} onChange={(e) => change(i, { material_id: e.target.value })} className={field}>{m && <option value={m.id}>{m.name}</option>}{free.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></div>
        <div className="w-32"><Field label={`${t("Quantity")} (${m?.unit ?? ""})`}><input required {...decimal} value={l.qty} onChange={(e) => change(i, { qty: e.target.value })} className={field} /></Field></div>
        <button type="button" aria-label={`${t("Remove")} ${m?.name}`} onClick={() => onChange(lines.filter((_, x) => x !== i))} className="grid size-11 shrink-0 place-items-center rounded-label hover:bg-cloth"><Trash size={20} /></button></li>); })}</ul>
    {free.length > 0 && <button type="button" className={quiet} onClick={() => onChange([...lines, { material_id: free[0].id, qty: "" }])}><Plus size={18} weight="bold" aria-hidden="true" />{t("Add material")}</button>}
  </>;
}
const toLines = (l: Pick[]) => l.map((x) => ({ material_id: x.material_id, qty: number(x.qty) }));

function RecipeDialog({ r, all, onClose, onDone }: { r: Recipe; all: Material[]; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [lines, setLines] = useState<Pick[]>(r.parts.filter((p) => all.some((m) => m.id === p.material_id)).map((p) => ({ material_id: p.material_id, qty: String(p.qty) })));
  return <Dialog title={r.name} onClose={onClose}><Saver submit={t("Save")} after={onDone} save={() => api(`stock/recipes/${r.id}`, "PUT", toLines(lines))}><p>{t("Material used to make one.")}</p><Lines all={all} lines={lines} onChange={setLines} /></Saver></Dialog>;
}

function OrderDialog({ all, onClose, onDone }: { all: Material[]; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const suppliers = [...new Set(all.map((m) => m.supplier).filter(Boolean))];
  const start = (s: string): Pick[] => all.filter((m) => m.supplier === s && short(m)).map((m) => ({ material_id: m.id, qty: String(short(m)) }));
  const first = all.find((m) => short(m) && m.supplier)?.supplier ?? suppliers[0] ?? "";
  const phoneOf = (s: string) => all.find((m) => m.supplier === s && m.supplier_phone)?.supplier_phone ?? "";
  const [who, setWho] = useState({ supplier: first, phone: phoneOf(first) });
  const [lines, setLines] = useState(start(first));
  const pick = (supplier: string) => { if (suppliers.includes(supplier)) { setWho({ supplier, phone: phoneOf(supplier) }); setLines(start(supplier)); } else setWho({ ...who, supplier }); };
  return (
    <Dialog title={t("Order from supplier")} onClose={onClose}>
      <Saver submit={t("Save order")} after={onDone} save={() => { if (!lines.length) throw new Error("Add at least one material."); return api("stock/orders", "POST", { ...who, lines: toLines(lines) }); }}>
        <p className="text-ink-soft">{t("Filled in with what is short. Check it, then save. Nothing is sent until you send it.")}</p>
        <datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
        <div className="grid grid-cols-2 gap-4"><Field label={t("Supplier")}><input required list="suppliers" maxLength={200} value={who.supplier} onChange={(e) => pick(e.target.value)} className={field} /></Field><Field label={t("Phone number")}><input type="tel" maxLength={20} value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} className={field} /></Field></div>
        <Lines all={all} lines={lines} onChange={setLines} />
      </Saver>
    </Dialog>
  );
}

const states = { ordered: ["wait", "Ordered"], received: ["ok", "Received"], cancelled: ["plain", "Cancelled"] } as const;
const letter = (o: SupplierOrder, t: T) => [`${t("Order")} ${o.number}`, ...o.lines.map((l) => `${l.name}: ${n(l.qty)} ${l.unit}`), t("Please confirm the price and delivery date.")].join("\n");
function SupplierRow({ o, refresh }: { o: SupplierOrder; refresh: () => void }) {
  const t = useT();
  const close = (status: string, done: string) => act(() => api(`stock/orders/${o.id}/close`, "POST", { status }).then(refresh), done, t);
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-3"><span><strong className="block font-semibold">{o.supplier}</strong><span className="text-ink-soft">{o.number}, {dayOf(o.created_at)}, {o.by}</span></span><Pill tone={states[o.status][0]}>{t(states[o.status][1])}</Pill></div>
      <p className="mt-2">{o.lines.map((l) => `${l.name}: ${n(l.qty)} ${l.unit}`).join(", ")}</p>
      {o.status === "ordered" && <div className="mt-3 flex flex-wrap gap-2">
        {o.phone && <a href={`https://wa.me/${o.phone}?text=${encodeURIComponent(letter(o, t))}`} target="_blank" rel="noreferrer" className={soft}><WhatsappLogo size={20} aria-hidden="true" />{t("Open in WhatsApp")}</a>}
        <button type="button" className={quiet} onClick={async () => { if (await ask(t("Did everything in this order arrive? It is added to stock."), t("Material arrived"), true)) close("received", "Added to stock"); }}>{t("Material arrived")}</button>
        <button type="button" className={quiet} onClick={async () => { if (await ask(t("Cancel this order?"), t("Cancel order"))) close("cancelled", "Order cancelled"); }}>{t("Cancel order")}</button></div>}
    </li>
  );
}
