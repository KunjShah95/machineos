/** Price list, quotations, invoices, payments, bills, GST month and lead sources. */
import { z } from "zod";
import { only, seesCustomer, seesQuote, type User } from "./access.ts";
import type { Tx } from "./db.ts";
import { extraIn, type Handler, must, orConflict, read } from "./http.ts";
import { canPrint } from "./pdf.ts";
import { readUpload } from "./storage.ts";
import { series as seriesNames, type Series } from "../lib/features.ts";
import { csv } from "./report.ts";
import { HttpError } from "./security.ts";
import { poLevel, termsIn } from "./terms.ts";
import type { Terms } from "../lib/po.ts";
import { belowMargin, financialYear, GSTIN, lineGst, lineTaxable, payMethods, placeOfSupply, sources, states, totals, units, withCharges, type Charge, type Line, type Mode, type ShipTo } from "../lib/money.ts";

const text = z.string().trim().max(2000);
const name = z.string().trim().min(1).max(200);
const paise = z.number().int().min(0).max(1e13);
const pct = z.number().min(0).max(100);
const gstin = z.string().trim().toUpperCase().refine((v) => !v || GSTIN.test(v), "this isn't a valid GSTIN");
const state = z.string().refine((v) => !v || v in states, "choose a state");
/** Weights and lengths need parts of a unit; machines don't. */
export const quantity = z.number().positive().max(1e6).refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-3, "use up to 3 decimal places");
const unit = z.string().refine((v) => v in units, "choose a unit");
const productIn = z.object({ price_from: z.iso.date().optional(), category: z.string().trim().max(120).optional(), name, code: z.string().trim().max(40).optional(), unit: unit.optional(), about: text.optional(), track: z.boolean().optional(), hsn: z.string().trim().max(8), price: paise, cost: paise, gst_pct: z.number().min(0).max(40), active: z.boolean(), extra: extraIn.optional() });
const lineIn = z.object({
  product_id: z.uuid().nullable(), name, hsn: z.string().trim().max(8), qty: quantity, unit: unit.default("Nos"), about: text.default(""),
  price: paise, gst_pct: z.number().min(0).max(40), discount_pct: pct,
});
export const chargesIn = z.array(z.object({ name: z.string().trim().min(1).max(80), amount: paise.min(1), gst_pct: z.number().min(0).max(40), hsn: z.string().trim().max(8).default("") })).max(10).default([]);
export const shipIn = z.object({ name, address: text.min(1), city: z.string().trim().max(120).default(""), state_code: state, gstin, phone: z.string().trim().max(30).default("") }).nullable().default(null);
const quoteIn = z.object({ charges: chargesIn, ship_to: shipIn, round: z.boolean().default(false), terms: termsIn.default({}), customer_id: z.uuid(), export: z.boolean(), lines: z.array(lineIn).min(1).max(50), notes: text, valid_until: z.iso.date() });
const paymentIn = z.object({ amount: paise.min(1), paid_on: z.iso.date(), method: z.enum([...payMethods, "Bank"]), note: text });
const billIn = z.object({
  payee: name, category: name, source: z.enum(["", ...sources]), amount: paise.min(1), gst: paise,
  bill_no: z.string().trim().max(60), billed_on: z.iso.date(), due_on: z.iso.date().nullable(), paid_on: z.iso.date().nullable(), paid_by: z.enum(["", ...payMethods]).default(""),
});

const word = (max: number) => z.string().trim().max(max).default("");
export const transportIn = z.object({ transporter: word(120), vehicle_no: word(20).transform((v) => v.toUpperCase()), lr_no: word(60), eway_no: word(20).refine((v) => !v || /^\d{12}$/.test(v), "an e-way bill number has 12 digits") });
const kinds = Object.keys(seriesNames) as [Series, ...Series[]];
const without = <T extends object, K extends keyof T>(o: T, ...keys: K[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k as K))) as Omit<T, K>;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

export type Company = { lut_no: string; legal_name: string; address: string; gstin: string; state_code: string; bank: string; terms: string; upi: string; min_margin: number; closed_through: string | null };
export async function company(tx: Tx) {
  const [b] = await tx`select legal_name, address, gstin, state_code, bank, terms, upi, lut_no, min_margin, closed_through::text from business`;
  return b ?? { lut_no: "", legal_name: "", address: "", gstin: "", state_code: "", bank: "", terms: "", upi: "", min_margin: 0, closed_through: null };
}
export const logo = async (tx: Tx): Promise<Buffer | null> => (await tx`select logo from business`)[0]?.logo ?? null;
/** The shared lock makes "close month" wait for entries in progress, so none slips in behind it. */
export async function openDay(tx: Tx, ...days: (string | null)[]) {
  const [b] = await tx`select closed_through::text as d from business for share`;
  const now = today();
  for (const day of days) {
    if (!day) continue;
    if (b?.d && day <= b.d) throw new HttpError(409, "That month is closed, so it can't be changed.");
    if (day > now) throw new HttpError(422, "The date can't be in the future.");
  }
}
/** The counter row stays locked until commit, so numbers have no gaps or repeats. */
export async function nextNumber(tx: Tx, user: User, kind: Series | "PUR") {
  const [b] = await tx`select series->>${kind} as prefix from business`;
  const prefix = b?.prefix || kind;
  const series = `${prefix}/${financialYear(today())}`;
  const [c] = await tx`insert into counters (tenant_id, series, n) values (${user.tenant_id}, ${series}, 1)
    on conflict (tenant_id, series) do update set n = counters.n + 1 returning n`;
  return `${series}/${String(c.n).padStart(4, "0")}`;
}

const quoteCols = (tx: Tx) => tx`q.id, q.number, q.customer_id, q.status, q.export, q.lines, q.charges, q.ship_to, q.revision, q.channel, q.channel_ref, q.taxable::float8, q.gst::float8, q.round_off::float8, q.total::float8, q.cost::float8,
  (q.needs_approval and q.approved_by is null) as blocked, (q.approved_by is not null) as approved, q.notes, q.terms, q.lost_reason, q.valid_until::text, q.created_at, c.name as customer, c.company, u.name as author,
  (select i.id from invoices i where i.quote_id = q.id and i.cancelled_at is null) as invoice_id,
  coalesce((select invoice_credited(i.id) from invoices i where i.quote_id = q.id and i.cancelled_at is null), 0)::float8 as credited,
  (select coalesce(sum(p.amount), 0)::float8 from payments p where p.quote_id = q.id and p.voided_at is null) as paid`;
/** Only an admin sees what things cost. */
function forUser(user: User, q: Record<string, unknown>) {
  if (user.role === "admin") return q;
  return { ...without(q, "cost"), lines: (q.lines as Line[]).map((l) => without(l, "cost")) };
}
export async function findQuote(tx: Tx, user: User, id: string, lock = false) {
  // Lock first, then read. One statement would keep the payments it saw before it waited for the lock.
  if (lock) await tx`select 1 from quotes where id = ${id} for update`;
  const [q] = await tx`select ${quoteCols(tx)} from quotes q join customers c on c.id = q.customer_id join users u on u.id = q.created_by
    where q.id = ${id} and ${seesQuote(tx, user)}`;
  return must(q, "quotation");
}
/** The code is kept with the product's extra details. Two products can't share one. */
async function codeFree(tx: Tx, code: string | undefined, but: { id?: string; name?: string }) {
  if (code && (await tx`select 1 from products where active and lower(extra->>'code') = lower(${code}) and id is distinct from ${but.id ?? null} and name <> ${but.name ?? ""}`).length) throw new HttpError(409, "Another product already has this code.");
}
export async function withCosts(tx: Tx, given: Omit<Line, "cost">[]): Promise<Line[]> {
  const costs = new Map((await tx`select id, cost::float8, coalesce(extra->>'code', '') as code from products where id = any(${given.flatMap((l) => l.product_id ?? [])}::uuid[])`).map((p) => [p.id as string, p as unknown as { cost: number; code: string }]));
  return given.map((l) => {
    const p = l.product_id ? costs.get(l.product_id) : undefined, code = p?.code ? `Code: ${p.code}` : "", about = l.about ?? "";
    // The code prints under the name. A line that is saved again already has it.
    return { ...l, ...(code && !about.split("\n").includes(code) && { about: [code, about].filter(Boolean).join("\n") }), cost: p?.cost ?? 0 };
  });
}
/** The price that applies today: the latest one that has started, or the product's own when it never had a dated price. */
const priceNow = (tx: Tx) => tx`coalesce((select r.price from product_prices r where r.product_id = p.id and r.from_on <= ${today()}::date order by r.from_on desc limit 1), p.price)`;
/** Keeps a price with the day it starts. A later day leaves today's price alone. */
async function setPrice(tx: Tx, user: User, id: string, price: number, given?: string) {
  const from = given ?? today();
  const [p] = await tx`select ${priceNow(tx)}::float8 as now, (select max(from_on)::text from product_prices where product_id = p.id and from_on <= ${today()}::date) as since from products p where p.id = ${id}`;
  if (from <= today()) {
    if (p.now === price && !given) return;
    if (p.since && p.since > from) throw new HttpError(422, "A newer price has already started. Choose a later date.");
    await tx`update products set price = ${price} where id = ${id}`;
  }
  await tx`insert into product_prices ${tx({ tenant_id: user.tenant_id, product_id: id, from_on: from, price, by_user: user.id })} on conflict (tenant_id, product_id, from_on) do update set price = excluded.price, by_user = excluded.by_user, at = now()`;
}
async function priced(tx: Tx, user: User, b: z.infer<typeof quoteIn>) {
  must((await tx`select 1 from customers c where c.id = ${b.customer_id} and ${seesCustomer(tx, user)}`)[0], "customer");
  const lines = await withCosts(tx, b.lines);
  const needs = belowMargin(lines, (await company(tx)).min_margin);
  return {
    customer_id: b.customer_id, export: b.export, lines: tx.json(lines), notes: b.notes, terms: tx.json(b.terms), valid_until: b.valid_until, charges: tx.json(b.charges), ship_to: b.ship_to && tx.json(b.ship_to), ...totals(lines, b.export, b.charges, b.round),
    needs_approval: needs, asked_at: needs ? new Date() : null, approved_at: null, approved_by: needs && user.role === "admin" ? user.id : null,
  };
}

export const invoiceCols = (tx: Tx) => tx`i.id, i.number, i.quote_id, i.customer_id, i.mode, i.seller, i.buyer, i.lines, i.charges, i.ship_to, i.place, i.details, i.transport, i.taxable::float8, i.gst::float8, i.round_off::float8, i.total::float8,
  invoice_credited(i.id)::float8 as credited, (select q.channel from quotes q where q.id = i.quote_id) as channel,
  i.issued_on::text, i.due_on::text, i.cancelled_at, i.cancel_reason, c.name as customer, c.company,
  (select coalesce(sum(p.amount), 0)::float8 from payments p where p.quote_id = i.quote_id and p.voided_at is null) as paid`;

export const creditCols = (tx: Tx) => tx`n.id, n.number, n.invoice_id, n.reason, n.lines, n.taxable::float8, n.gst::float8, n.round_off::float8, n.total::float8, n.restocked, n.issued_on::text, n.refunded::float8, n.refunded_on::text, n.refund_method, n.cancelled_at,
  i.number as invoice, i.issued_on::text as invoice_on, i.mode, i.place, i.seller, i.buyer, i.ship_to, i.customer_id, i.quote_id, c.name as customer, c.company`;

function monthOf(query: URLSearchParams) {
  const month = query.get("month") ?? today().slice(0, 7);
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(422, "Choose a month.");
  const [y, m] = month.split("-").map(Number);
  return { month, first: `${month}-01`, last: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}
export async function books(tx: Tx, query: URLSearchParams) {
  const { month, first, last } = monthOf(query);
  const invoices = await tx`select ${invoiceCols(tx)} from invoices i join customers c on c.id = i.customer_id where i.issued_on between ${first} and ${last} order by i.number`;
  const bills = await tx`select id, number, payee, category, bill_no, billed_on::text, amount::float8, gst::float8 from bills where billed_on between ${first} and ${last} order by billed_on`;
  const credits = await tx`select ${creditCols(tx)} from credit_notes n join invoices i on i.id = n.invoice_id join customers c on c.id = i.customer_id where n.issued_on between ${first} and ${last} order by n.number`;
  const live = invoices.filter((i) => !i.cancelled_at), back = credits.filter((n) => !n.cancelled_at);
  const tax = (mode: Mode) => live.filter((i) => i.mode === mode).reduce((n, i) => n + i.gst, 0) - back.filter((i) => i.mode === mode).reduce((n, i) => n + i.gst, 0);
  return {
    month, last, closed_through: (await company(tx)).closed_through as string | null, invoices, bills, credits,
    sales: live.reduce((n, i) => n + i.taxable, 0) - back.reduce((n, i) => n + i.taxable, 0), cgst: tax("intra") / 2, sgst: tax("intra") / 2, igst: tax("inter"),
    input: bills.reduce((n, b) => n + b.gst, 0),
    missing: live.filter((i) => i.mode !== "export" && !i.buyer.gstin && !i.channel).map((i) => ({ id: i.id, number: i.number, customer: i.customer })),
  };
}

export async function marketing(tx: Tx, limit: number) {
  return {
    sources: await tx`select source, s.people::int, s.won::int, coalesce(o.value, 0)::float8 as orders, coalesce(b.spent, 0)::float8 as spent
      from (select source, count(*) as people, count(*) filter (where stage = 'won') as won from customers group by source) s
      full join (select source, sum(amount) as spent from bills where category = 'Marketing' group by source) b using (source)
      left join (select c.source, sum(q.taxable) as value from quotes q join customers c on c.id = q.customer_id where q.status = 'accepted' group by c.source) o using (source)
      order by orders desc, people desc nulls last`,
    groups: {
      quoted: await tx`select c.id, c.name, c.company from customers c where exists (select 1 from quotes q where q.customer_id = c.id and q.status in ('sent','lost'))
        and not exists (select 1 from quotes q where q.customer_id = c.id and q.status = 'accepted') order by c.name limit ${limit}`,
      quiet: await tx`select c.id, c.name, c.company from customers c where coalesce(c.last_message_at, c.created_at) < now() - interval '60 days' order by c.name limit ${limit}`,
      buyers: await tx`select c.id, c.name, c.company from customers c where c.stage = 'won' order by c.name limit ${limit}`,
      unknown: await tx`select c.id, c.name, c.company from customers c where c.source = '' order by c.created_at desc limit ${limit}`,
    },
    lost: await tx`select lost_reason as reason, count(*)::int as n from quotes where status = 'lost' group by 1 order by 2 desc limit 5`,
  };
}
const quoted = (tx: Tx, customer: string) => tx`update customers set stage = 'quoted' where id = ${customer} and stage in ('new','qualified')`;
/** The order starts here, whether someone pressed "accepted" or accepted a purchase order. */
export async function acceptQuote(tx: Tx, user: User, q: { id: string; customer_id: string; terms: Terms }) {
  const [{ number }] = await tx`update quotes set status = 'accepted', accepted_at = now(), lost_reason = '' where id = ${q.id} returning number`;
  await tx`update customers set stage = 'won' where id = ${q.customer_id}`;
  const promised_on = q.terms.delivery_days ? addDays(today(), q.terms.delivery_days) : null;
  const [order] = await tx`insert into orders ${tx({ tenant_id: user.tenant_id, quote_id: q.id, number, promised_on })} returning id`;
  await tx`insert into order_events ${tx({ tenant_id: user.tenant_id, order_id: order.id, stage: "confirmed", by_user: user.id })}`;
}
/** A draft counts as sent once the customer has it. */
export async function markSent(tx: Tx, id: string) {
  const [q] = await tx`update quotes set status = 'sent' where id = ${id} and status = 'draft' returning customer_id`;
  if (q) await quoted(tx, q.customer_id);
}

type Sold = { id: string; status: string; customer_id: string; export: boolean; lines: Line[]; charges: Charge[]; ship_to: ShipTo | null; taxable: number; gst: number; round_off: number; total: number; paid: number; credited: number; channel: string };
/** An unregistered buyer's address must be on the invoice from this amount (CGST rule 46). */
const ADDRESS_FROM = 50_000_00;
export async function makeInvoice(tx: Tx, user: User, q: Sold, due_days: number) {
  if (q.status !== "accepted") throw new HttpError(409, "Mark the quotation as accepted first.");
  const seller = without(await company(tx) as Company, "min_margin", "closed_through");
  if (!seller.legal_name || !seller.address) throw new HttpError(422, "Fill in your company details first.");
  if (q.gst > 0 && !seller.gstin) throw new HttpError(422, "Add your GSTIN before charging GST.");
  const [buyer] = await tx`select name, company, address, city, phone, gstin, state_code from customers where id = ${q.customer_id}`;
  const small = q.channel && !buyer.gstin && q.taxable < ADDRESS_FROM;
  if (!buyer.address && !small) throw new HttpError(422, "Add the customer's billing address first.");
  if (!q.export && !buyer.state_code && !small) throw new HttpError(422, "Add the customer's state first. It decides the type of GST.");
  const issued_on = today(), place = q.export ? "" : placeOfSupply(seller, buyer as never, q.ship_to);
  await openDay(tx, issued_on);
  const [po] = await tx`select number, po_on::text from purchase_orders where quote_id = ${q.id}`;
  const [row] = await tx`insert into invoices ${tx({
    tenant_id: user.tenant_id, quote_id: q.id, customer_id: q.customer_id, number: await nextNumber(tx, user, "INV"),
    mode: q.export ? "export" : place === seller.state_code ? "intra" : "inter", place, details: tx.json(po ? { po_no: po.number, po_on: po.po_on } : {}),
    seller: tx.json(seller), buyer: tx.json(buyer as never), lines: tx.json(q.lines.map((l) => without(l, "cost"))), charges: tx.json(q.charges), ship_to: q.ship_to && tx.json(q.ship_to),
    taxable: q.taxable, gst: q.gst, round_off: q.round_off, total: q.total, issued_on, due_on: addDays(issued_on, due_days),
  })} returning id, number`;
  return row as unknown as { id: string; number: string };
}
export async function addPayment(tx: Tx, user: User, q: Sold, b: z.infer<typeof paymentIn>) {
  if (q.status !== "accepted") throw new HttpError(409, "Mark the quotation as accepted first.");
  await openDay(tx, b.paid_on);
  if (q.paid + b.amount > q.total - q.credited) throw new HttpError(422, "This is more than the customer owes.");
  await tx`insert into payments ${tx({ ...b, number: await nextNumber(tx, user, "RCT"), tenant_id: user.tenant_id, quote_id: q.id, created_by: user.id })}`;
}

export const businessRoutes: Record<string, Handler> = {
  "GET business": ({ user, db }) => { only(user, "admin"); return db(async (tx) => ({ ...await company(tx), has_logo: !!(await tx`select 1 from business where logo is not null`).length })); },
  "GET business/logo": async ({ user, db }) => {
    only(user, "admin");
    return new Response(new Uint8Array(must((await db(logo)) ?? undefined, "logo")), { headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  },
  /** The browser turns any picture into a small JPEG first. */
  "POST business/logo": async ({ request, user, db }) => {
    only(user, "admin");
    const { data, mime } = await readUpload(request);
    if (mime !== "image/jpeg" || data.length > 500_000 || !(await canPrint(data))) throw new HttpError(415, "This picture can't be used as a logo. Try another one.");
    await db((tx) => tx`insert into business ${tx({ logo: data, tenant_id: user.tenant_id })} on conflict (tenant_id) do update set logo = excluded.logo`);
    return { ok: true };
  },
  "DELETE business/logo": async ({ user, db }) => { only(user, "admin"); await db((tx) => tx`update business set logo = null`); return { ok: true }; },
  "GET business/series": ({ user, db }) => {
    only(user, "admin");
    return db(async (tx) => {
      const year = financialYear(today()), [b] = await tx`select series from business`;
      const used = new Map((await tx`select series, n from counters`).map((c) => [c.series, c.n as number]));
      return kinds.map((kind) => { const prefix = b?.series[kind] || kind; return { kind, prefix, year, next: (used.get(`${prefix}/${year}`) ?? 0) + 1 }; });
    });
  },
  /** Numbers can jump ahead, for a company moving from other software, but never go back over used ones. */
  "PUT business/series": async ({ request, user, db }) => {
    only(user, "admin");
    const rows = await read(request, z.array(z.object({ kind: z.enum(kinds), prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,5}$/, "use 1 to 5 letters or digits"), next: z.number().int().min(1).max(9999) })).length(kinds.length));
    if (new Set(rows.map((r) => r.kind)).size < kinds.length || new Set(rows.map((r) => r.prefix)).size < kinds.length) throw new HttpError(422, "Each document needs a different prefix.");
    const chosen = Object.fromEntries(rows.map((r) => [r.kind, r.prefix]));
    await db(async (tx) => {
      await tx`insert into business ${tx({ series: tx.json(chosen), tenant_id: user.tenant_id })} on conflict (tenant_id) do update set series = excluded.series`;
      for (const r of rows) {
        const name = `${r.prefix}/${financialYear(today())}`;
        await tx`insert into counters (tenant_id, series, n) values (${user.tenant_id}, ${name}, 0) on conflict (tenant_id, series) do nothing`;
        if (!(await tx`update counters set n = ${r.next - 1} where series = ${name} and n < ${r.next} returning n`).length) throw new HttpError(409, "That number is already used. Choose a higher one.");
      }
    });
    return { ok: true };
  },
  "PUT business": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ lut_no: z.string().trim().max(60).optional(), legal_name: name, address: text.min(1), gstin, state_code: state, bank: text, terms: text, upi: z.string().trim().max(100).refine((v) => !v || /^[\w.-]{2,}@[A-Za-z][\w.-]+$/.test(v), "this isn't a valid UPI ID").optional(), min_margin: z.number().int().min(0).max(90) }));
    if (b.gstin) b.state_code = b.gstin.slice(0, 2);
    await db((tx) => tx`insert into business ${tx({ ...b, tenant_id: user.tenant_id })} on conflict (tenant_id) do update set ${tx(b)}`);
    return { ok: true };
  },

  "GET products": ({ user, db }) => {
    only(user, "admin", "sales");
    return db((tx) => tx`select id, name, category, hsn, unit, about, track, ${priceNow(tx)}::float8 as price, gst_pct::float8, active, extra,
      (select max(from_on)::text from product_prices r where r.product_id = p.id and r.from_on <= ${today()}::date) as price_from,
      (select jsonb_build_object('price', r.price, 'from_on', r.from_on) from product_prices r where r.product_id = p.id and r.from_on > ${today()}::date order by r.from_on limit 1) as next_price
      ${user.role === "admin" ? tx`, cost::float8` : tx``} from products p where active order by category = '', category, name`);
  },
  /** Adds or updates by name, so the same Excel list can be pasted again after a price change. */
  "POST products": async ({ request, user, db }) => {
    only(user, "admin");
    const rows = await read(request, z.array(productIn.omit({ active: true })).min(1).max(1000));
    await db(async (tx) => {
      for (const { extra, code, price_from, price, ...rest } of rows) { await codeFree(tx, code, { name: rest.name }); const p = { ...rest, ...((extra || code !== undefined) && { extra: tx.json({ ...extra, ...(code !== undefined && { code }) }) }) }; const [{ id, fresh }] = await tx`insert into products ${tx({ ...p, price, tenant_id: user.tenant_id })} on conflict (tenant_id, name) do update set ${tx({ ...p, active: true, sample: false })} returning id, xmax = 0 as fresh`; await setPrice(tx, user, id, price, price_from ?? (fresh ? today() : undefined)); }
    });
    return { saved: rows.length };
  },
  "PATCH products/:id": async ({ request, id, user, db }) => {
    only(user, "admin");
    const { code, price, price_from, ...b } = await read(request, productIn.omit({ extra: true }).partial().refine((v) => Object.keys(v).length > 0, "nothing to change"));
    await db(async (tx) => { await codeFree(tx, code, { id }); must((await tx`select id from products where id = ${id} for update`)[0], "product"); if (price !== undefined) await setPrice(tx, user, id, price, price_from); if (code !== undefined || Object.keys(b).length) must((await tx`update products set ${tx({ ...b, ...(code !== undefined && { extra: tx`extra || ${tx.json({ code })}` as never }) })} where id = ${id} returning id`)[0], "product"); }).catch(orConflict("Another product already has this name."));
    return { ok: true };
  },

  "GET products/:id/prices": ({ id, user, db }) => { only(user, "admin"); return db((tx) => tx`select r.from_on::text, r.price::float8, u.name as by from product_prices r join users u on u.id = r.by_user where r.product_id = ${id} order by r.from_on desc limit 100`); },
  "GET quotes": ({ user, db }) => {
    only(user, "admin", "sales", "accounts");
    return db(async (tx) => (await tx`select ${quoteCols(tx)} from quotes q join customers c on c.id = q.customer_id join users u on u.id = q.created_by
      where q.channel = '' and ${seesQuote(tx, user)} order by q.created_at desc limit 500`).map((q) => forUser(user, q)));
  },
  "GET quotes/:id": ({ id, user, db }) => {
    only(user, "admin", "sales", "accounts");
    return db(async (tx) => {
      const quote = await findQuote(tx, user, id);
      const seller = without(await company(tx) as Company, "min_margin", "closed_through");
      const [buyer] = await tx`select name, company, address, city, phone, gstin, state_code from customers where id = ${quote.customer_id}`;
      return { ...forUser(user, quote), seller, buyer };
    });
  },
  "POST quotes": async ({ request, user, db }) => {
    only(user, "admin", "sales");
    const b = await read(request, quoteIn);
    return db(async (tx) => {
      const row = await priced(tx, user, b);
      const [q] = await tx`insert into quotes ${tx({ ...row, tenant_id: user.tenant_id, created_by: user.id, number: await nextNumber(tx, user, "QT") })} returning id, number`;
      return q;
    });
  },
  "PATCH quotes/:id": async ({ request, id, user, db }) => {
    only(user, "admin", "sales");
    const b = await read(request, quoteIn);
    await db(async (tx) => {
      const q = await findQuote(tx, user, id, true);
      if (q.status !== "draft") throw new HttpError(409, "Only a draft can be changed. Choose Make changes first.");
      await tx`update quotes set ${tx(await priced(tx, user, b))} where id = ${id}`;
      const po = await poLevel(tx, await findQuote(tx, user, id) as never);
      if (po) await tx`update purchase_orders set level = ${po.level} where quote_id = ${id}`;
    });
    return { ok: true };
  },
  "POST quotes/:id/approve": async ({ id, user, db }) => {
    only(user, "admin");
    await db(async (tx) => { await findQuote(tx, user, id, true); await tx`update quotes set approved_by = ${user.id}, approved_at = now() where id = ${id}`; });
    return { ok: true };
  },
  "POST quotes/:id/status": async ({ request, id, user, db }) => {
    only(user, "admin", "sales");
    const b = await read(request, z.object({ status: z.enum(["draft", "sent", "accepted", "lost"]), reason: text.default("") }));
    await db(async (tx) => {
      const q = await findQuote(tx, user, id, true);
      const next: Record<string, string[]> = { draft: ["sent"], sent: ["draft", "accepted", "lost"], accepted: ["sent"], lost: ["sent"] };
      if (!next[q.status].includes(b.status)) throw new HttpError(409, "This quotation has already moved on. Refresh to see it.");
      if (b.status === "sent" && q.blocked) throw new HttpError(409, "This price is below the lowest margin. An admin must approve it first.");
      if (b.status === "lost" && !b.reason) throw new HttpError(422, "Write why the order was lost.");
      if (q.status === "accepted" && (q.invoice_id || q.paid)) throw new HttpError(409, "This order already has a payment or an invoice.");
      if (b.status === "accepted") {
        const po = await poLevel(tx, q as never);
        if (po && po.level !== "ok") throw new HttpError(409, "The purchase order doesn't match this quotation. Accept it from the purchase order check.");
        return acceptQuote(tx, user, q as never);
      }
      if (q.channel) throw new HttpError(409, "This is a direct sale. Change it in Direct sales.");
      if (q.status === "accepted") {
        if ((await tx`select 1 from orders o where o.quote_id = ${id} and (exists (select 1 from jobs j where j.order_id = o.id) or exists (select 1 from dispatches d where d.order_id = o.id))`).length) throw new HttpError(409, "This order already has job cards or a load.");
        await tx`delete from orders where quote_id = ${id} and stage in ('confirmed', 'material') and materials_used_at is null`;
        if ((await tx`select 1 from orders where quote_id = ${id}`).length) throw new HttpError(409, "Production has already started on this order.");
        await tx`update purchase_orders set accepted_by = null, accepted_at = null where quote_id = ${id}`;
      }
      await tx`update quotes set status = ${b.status}, accepted_at = null, lost_reason = ${b.status === "lost" ? b.reason : ""}, revision = revision + ${q.status === "sent" && b.status === "draft" ? 1 : 0} where id = ${id}`;
      if (b.status === "sent") await quoted(tx, q.customer_id);
    });
    return { ok: true };
  },
  "PATCH customers/:id/billing": async ({ request, id, user, db }) => {
    only(user, "admin", "sales", "marketing", "accounts");
    const b = await read(request, z.object({ gstin, state_code: state, address: text, source: z.enum(["", ...sources]) }).partial().refine((v) => Object.keys(v).length > 0, "nothing to change"));
    if (b.gstin) b.state_code = b.gstin.slice(0, 2);
    // Marketing records where a customer came from. Accounts fills in what an invoice needs, for accepted orders.
    if (user.role === "marketing" && Object.keys(b).some((k) => k !== "source")) throw new HttpError(403, "Your role can't do this.");
    if (user.role === "accounts" && b.source !== undefined) throw new HttpError(403, "Your role can't do this.");
    await db(async (tx) => must((await tx`update customers c set ${tx(b)} where c.id = ${id} and ${
      user.role === "marketing" ? tx`true` : user.role === "accounts" ? tx`exists (select 1 from quotes q where q.customer_id = c.id and ${seesQuote(tx, user)})` : seesCustomer(tx, user)} returning c.id`)[0], "customer"));
    return { ok: true };
  },

  "POST quotes/:id/invoice": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const { due_days } = await read(request, z.object({ due_days: z.number().int().min(0).max(365) }));
    return db(async (tx) => makeInvoice(tx, user, await findQuote(tx, user, id, true) as never, due_days)).catch(orConflict("This order already has an invoice."));
  },
  "GET invoices": ({ user, db }) => { only(user, "admin", "accounts"); return db((tx) => tx`select ${invoiceCols(tx)} from invoices i join customers c on c.id = i.customer_id order by i.issued_on desc, i.number desc limit 500`); },
  "GET invoices/:id": ({ id, user, db }) => { only(user, "admin", "accounts"); return db(async (tx) => must((await tx`select ${invoiceCols(tx)} from invoices i join customers c on c.id = i.customer_id where i.id = ${id}`)[0], "invoice")); },
  /** The invoice itself never changes. How the goods travelled is known only later. */
  "PATCH invoices/:id/transport": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, transportIn);
    await db(async (tx) => must((await tx`update invoices set transport = ${tx.json(b)} where id = ${id} and cancelled_at is null returning id`)[0], "invoice"));
    return { ok: true };
  },
  "POST invoices/:id/cancel": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const { reason } = await read(request, z.object({ reason: name }));
    await db(async (tx) => {
      const [i] = await tx`select quote_id, issued_on::text from invoices where id = ${id} and cancelled_at is null`;
      const q = await findQuote(tx, user, must(i, "invoice").quote_id, true);
      await openDay(tx, i.issued_on);
      if (q.paid) throw new HttpError(409, "Remove its payments before cancelling this invoice.");
      if ((await tx`select 1 from credit_notes where invoice_id = ${id} and cancelled_at is null`).length) throw new HttpError(409, "Cancel its credit notes first.");
      await tx`update invoices set cancelled_at = now(), cancel_reason = ${reason} where id = ${id}`;
    });
    return { ok: true };
  },

  "GET quotes/:id/payments": ({ id, user, db }) => { only(user, "admin", "accounts"); return db((tx) => tx`select id, number, amount::float8, paid_on::text, method, note, voided_at from payments where quote_id = ${id} order by paid_on, id`); },
  "POST quotes/:id/payments": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, paymentIn);
    await db(async (tx) => {
      await addPayment(tx, user, await findQuote(tx, user, id, true) as never, b);
    });
    return { ok: true };
  },
  /** A wrong entry is crossed out, not erased. */
  "POST payments/:id/void": async ({ id, user, db }) => {
    only(user, "admin", "accounts");
    await db(async (tx) => {
      const [p] = await tx`select paid_on::text from payments where id = ${id} and voided_at is null for update`;
      await openDay(tx, must(p, "payment").paid_on);
      await tx`update payments set voided_at = now(), voided_by = ${user.id} where id = ${id}`;
    });
    return { ok: true };
  },

  "GET bills": ({ user, db }) => { only(user, "admin", "accounts"); return db((tx) => tx`select id, number, payee, category, source, amount::float8, gst::float8, bill_no, billed_on::text, due_on::text, paid_on::text, paid_by, paid_ref from bills order by paid_on is not null, coalesce(due_on, billed_on), id limit 500`); },
  "POST bills": async ({ request, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, billIn);
    if (b.gst > b.amount) throw new HttpError(422, "GST can't be more than the bill.");
    return db(async (tx) => { await openDay(tx, b.billed_on, b.paid_on); return (await tx`insert into bills ${tx({ ...b, number: await nextNumber(tx, user, "PV"), tenant_id: user.tenant_id, created_by: user.id })} returning id`)[0]; });
  },
  "POST bills/:id/paid": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const { paid_on, paid_by, paid_ref } = await read(request, z.object({ paid_on: z.iso.date().nullable(), paid_by: z.enum(["", ...payMethods]).default(""), paid_ref: z.string().trim().max(100).default("") }));
    await db(async (tx) => {
      const [old] = await tx`select paid_on::text from bills where id = ${id} for update`;
      await openDay(tx, must(old, "bill").paid_on, paid_on);
      await tx`update bills set paid_on = ${paid_on}, paid_by = ${paid_on ? paid_by : ""}, paid_ref = ${paid_on ? paid_ref : ""} where id = ${id}`;
    });
    return { ok: true };
  },

  "GET accounts": ({ user, db, query }) => { only(user, "admin", "accounts"); return db((tx) => books(tx, query)); },
  "GET accounts/csv": async ({ user, db, query }) => {
    only(user, "admin", "accounts");
    const b = await db((tx) => books(tx, query));
    const rows: unknown[][] = [["Type", "Number", "Date", "Party", "GSTIN", "State", "HSN", "Item", "Taxable", "GST %", "CGST", "SGST", "IGST", "Total", "Status"]];
    for (const i of b.invoices) for (const l of withCharges(i as never)) {
      const gst = lineGst(l, i.mode === "export") / 100, base = lineTaxable(l) / 100, half = i.mode === "intra" ? gst / 2 : 0;
      rows.push(["Sale", i.number, i.issued_on, i.buyer.company || i.buyer.name, i.buyer.gstin, states[i.place] ?? "", l.hsn, l.name, base, l.gst_pct, half, half, i.mode === "inter" ? gst : 0, base + gst, i.cancelled_at ? "Cancelled" : ""]);
    }
    for (const n of b.credits) for (const l of n.lines as Line[]) {
      const on = n.cancelled_at ? 0 : -1, gst = (lineGst(l, n.mode === "export") / 100) * on, base = (lineTaxable(l) / 100) * on, half = n.mode === "intra" ? gst / 2 : 0;
      rows.push(["Credit note", n.number, n.issued_on, n.buyer.company || n.buyer.name, n.buyer.gstin, states[n.place] ?? "", l.hsn, l.name, base, l.gst_pct, half, half, n.mode === "inter" ? gst : 0, base + gst, n.cancelled_at ? "Cancelled" : `For ${n.invoice}`]);
    }
    for (const x of b.bills) rows.push(["Bill", x.bill_no, x.billed_on, x.payee, "", "", "", x.category, (x.amount - x.gst) / 100, "", "", "", "", x.amount / 100, `GST on bill ${x.gst / 100}`]);
    return new Response(new Uint8Array(csv(rows)), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="accounts-${b.month}.csv"`, "Cache-Control": "private, no-store" } });
  },
  "POST accounts/close": async ({ request, user, db }) => {
    only(user, "admin", "accounts");
    const { month } = await read(request, z.object({ month: z.string() }));
    const { last } = monthOf(new URLSearchParams({ month }));
    if (last >= today()) throw new HttpError(422, "You can close a month only after it ends.");
    await db((tx) => tx`insert into business (tenant_id, closed_through) values (${user.tenant_id}, ${last})
      on conflict (tenant_id) do update set closed_through = greatest(business.closed_through, excluded.closed_through)`);
    return { ok: true };
  },

  "GET marketing": ({ user, db }) => {
    only(user, "admin", "marketing");
    return db((tx) => marketing(tx, 200));
  },
};
