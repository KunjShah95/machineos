/** Direct selling: over the counter, by phone, on a website or a marketplace. One form makes the sale, its invoice, the payment and, if it has to be delivered, the order. */
import { z } from "zod";
import { only, seesCustomer, seesQuote, type User } from "./access.ts";
import { addPayment, company, findQuote, makeInvoice, nextNumber, quantity, shipIn, withCosts } from "./business.ts";
import { moveProducts } from "./credits.ts";
import type { Tx } from "./db.ts";
import { type Handler, must, orConflict, read } from "./http.ts";
import { HttpError } from "./security.ts";
import { fullPhone } from "./setup.ts";
import { beforeGst, belowMargin, channels, GSTIN, payMethods, sources, states, totals, units, type Charge, type Line, type ShipTo } from "../lib/money.ts";

const word = (max: number) => z.string().trim().max(max).default("");
const paise = z.number().int().min(0).max(1e13), pct = z.number().min(0).max(40);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const state = word(2).refine((v) => !v || v in states, "choose a state");
const buyerIn = z.object({ name: word(200), phone: word(30).transform(fullPhone), address: word(1000), city: word(120), state_code: state, gstin: word(15).transform((v) => v.toUpperCase()).refine((v) => !v || GSTIN.test(v), "this isn't a valid GSTIN") });
/** Prices here are what the customer pays, with GST in them. */
const saleIn = z.object({
  customer_id: z.uuid().nullable().default(null), buyer: buyerIn.nullable().default(null), channel: z.enum(channels), ref: word(80),
  lines: z.array(z.object({ product_id: z.uuid().nullable(), name: z.string().trim().min(1).max(200), about: word(2000), hsn: word(8), unit: z.string().refine((v) => v in units, "choose a unit").default("Nos"), qty: quantity, price: paise.min(1), gst_pct: pct, discount_pct: z.number().min(0).max(100).default(0) })).min(1).max(50),
  charges: z.array(z.object({ name: z.string().trim().min(1).max(80), amount: paise.min(1), gst_pct: pct })).max(10).default([]),
  deliver: z.boolean(), ship_to: shipIn, promised_on: z.iso.date().nullable().default(null), invoice: z.boolean(), due_days: z.number().int().min(0).max(365).default(0),
  paid: z.object({ amount: paise.min(1), method: z.enum(payMethods), note: word(200) }).nullable().default(null), notes: word(2000),
});
type Sale = z.infer<typeof saleIn>;
const WALK_IN = "Walk-in customer";

async function whoBuys(tx: Tx, user: User, s: Sale): Promise<string> {
  if (s.customer_id) return must((await tx`select c.id from customers c where c.id = ${s.customer_id} and ${seesCustomer(tx, user.role === "accounts" ? { ...user, role: "admin" } : user)}`)[0], "customer").id;
  const b = s.buyer ?? buyerIn.parse({}), name = b.name || (b.phone ? `+${b.phone}` : WALK_IN);
  const fill = { ...(b.address && { address: b.address }), ...(b.city && { city: b.city }), ...(b.gstin && { gstin: b.gstin }), ...((b.gstin || b.state_code) && { state_code: b.gstin ? b.gstin.slice(0, 2) : b.state_code }) };
  if (b.phone || !b.name) {
    // The same phone is the same person. Everyone who gives nothing shares one entry.
    const [old] = await tx`select c.id, ${user.role === "sales" ? tx`(c.owner_id = ${user.id} or c.owner_id is null)` : tx`true`} as mine from customers c where ${b.phone ? tx`c.phone = ${b.phone}` : tx`c.phone is null and c.name = ${WALK_IN}`} limit 1 for update`;
    if (old && !old.mine) throw new HttpError(409, "This phone number belongs to another salesperson's customer. Ask an admin.");
    if (old) { if (b.phone) await tx`update customers set ${tx({ ...fill, stage: "won" })} where id = ${old.id}`; return old.id; }
  }
  const source = (sources as readonly string[]).includes(s.channel) ? s.channel : "Other";
  return (await tx`insert into customers ${tx({ ...fill, name, phone: b.phone || null, source, stage: "won", tenant_id: user.tenant_id, owner_id: user.role === "sales" ? user.id : null })} returning id`)[0].id;
}

async function sell(tx: Tx, user: User, s: Sale, imported = false) {
  const customer_id = await whoBuys(tx, user, s);
  const lines: Line[] = (await withCosts(tx, s.lines)).map((l) => ({ ...l, price: beforeGst(l.price, l.gst_pct) }));
  const charges: Charge[] = s.charges.map((c) => ({ name: c.name, amount: Math.round(beforeGst(c.amount, c.gst_pct)), gst_pct: c.gst_pct, hsn: "" }));
  if (user.role !== "admin" && belowMargin(lines, (await company(tx)).min_margin)) throw new HttpError(403, "This price is below the lowest margin. An admin has to make this sale.");
  // The customer pays the price on the tag to the paisa. Working back from it can leave a paisa or two, shown as round off.
  const tag = s.lines.reduce((n, l) => n + Math.round((l.qty * l.price * (100 - l.discount_pct)) / 100), 0) + s.charges.reduce((n, c) => n + c.amount, 0);
  const { taxable, gst, cost } = totals(lines, false, charges);
  if (!taxable) throw new HttpError(422, "This sale comes to nothing.");
  const number = await nextNumber(tx, user, "SO");
  const [q] = await tx`insert into quotes ${tx({ tenant_id: user.tenant_id, number, customer_id, created_by: user.id, status: "accepted", accepted_at: new Date(), channel: s.channel, channel_ref: s.ref, export: false, lines: tx.json(lines), charges: tx.json(charges), ship_to: s.ship_to && tx.json(s.ship_to as ShipTo), taxable, gst, round_off: tag - taxable - gst, total: tag, cost, needs_approval: false, notes: s.notes, valid_until: today() })} returning id`;
  await moveProducts(tx, user, "sold", number, lines.map((l) => ({ product_id: l.product_id, qty: -l.qty })), !imported); // a marketplace has already sold it, so the count may go below zero and show that
  if (s.deliver) {
    const counted = new Set((await tx`select id from products where track`).map((p) => p.id)), stage = lines.every((l) => counted.has(l.product_id)) ? "ready" : "confirmed";
    const [o] = await tx`insert into orders ${tx({ tenant_id: user.tenant_id, quote_id: q.id, number, stage, promised_on: s.promised_on, materials_used_at: stage === "ready" ? new Date() : null })} returning id`;
    await tx`insert into order_events ${tx({ tenant_id: user.tenant_id, order_id: o.id, stage, note: s.ref ? `${s.channel} ${s.ref}` : s.channel, by_user: user.id })}`;
  }
  const sold = () => findQuote(tx, user.role === "accounts" ? user : { ...user, role: "admin" }, q.id, true) as never;
  const invoice = s.invoice ? await makeInvoice(tx, user, await sold(), s.due_days) : null;
  if (s.paid) await addPayment(tx, user, await sold(), { ...s.paid, paid_on: today() });
  return { id: q.id as string, number, invoice: invoice?.number ?? null };
}
const twice = orConflict("This order number is already in Direct sales.");
const row = z.object({ ref: z.string().trim().min(1).max(80), name: word(200), phone: word(30), address: word(1000), city: word(120), state: word(60), product: z.string().trim().min(1).max(200), qty: quantity, price: paise.min(1), paid: z.boolean() });
const stateCode = new Map(Object.entries(states).map(([k, v]) => [v.toLowerCase(), k]));

export const saleRoutes: Record<string, Handler> = {
  "GET sales": ({ user, db }) => {
    only(user, "admin", "sales", "accounts");
    return db((tx) => tx`select q.id, q.number, q.channel, q.channel_ref, q.status, q.total::float8, q.created_at, c.name as customer, c.city, u.name as by, o.id as order_id, o.stage, i.id as invoice_id, i.number as invoice, coalesce(invoice_credited(i.id), 0)::float8 as credited,
      (select coalesce(sum(p.amount), 0)::float8 from payments p where p.quote_id = q.id and p.voided_at is null) as paid, (select jsonb_agg(jsonb_build_object('name', l->>'name', 'qty', l->'qty', 'unit', coalesce(l->>'unit', ''))) from jsonb_array_elements(q.lines) l) as items
      from quotes q join customers c on c.id = q.customer_id join users u on u.id = q.created_by left join orders o on o.quote_id = q.id left join invoices i on i.quote_id = q.id and i.cancelled_at is null
      where q.channel <> '' and ${seesQuote(tx, user)} order by q.created_at desc limit 500`);
  },
  "POST sales": async ({ request, user, db }) => {
    only(user, "admin", "sales", "accounts");
    const s = await read(request, saleIn);
    if (s.deliver && !user.parts.includes("orders")) throw new HttpError(422, "Switch on Orders in Settings to deliver a sale.");
    return db((tx) => sell(tx, user, s)).catch(twice);
  },
  /** Orders copied from a marketplace's report. Rows with the same order number are one sale. One we already have is skipped. */
  "POST sales/import": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ channel: z.enum(channels), invoice: z.boolean(), rows: z.array(row).min(1).max(500) }));
    const deliver = user.parts.includes("orders");
    return db(async (tx) => {
      const products = new Map((await tx`select id, name, hsn, unit, gst_pct::float8 from products where active`).map((p) => [p.name.toLowerCase() as string, p]));
      const missing = [...new Set(b.rows.filter((r) => !products.has(r.product.toLowerCase())).map((r) => r.product))];
      if (missing.length) throw new HttpError(422, `Not in your price list: ${missing.slice(0, 5).join(", ")}. Add them first, with the same name.`);
      const lost = b.rows.find((r) => r.state && !stateCode.has(r.state.toLowerCase()));
      if (lost) throw new HttpError(422, `Check the state in order ${lost.ref}: ${lost.state}.`);
      const have = new Set((await tx`select channel_ref from quotes where channel = ${b.channel} and status <> 'lost' and channel_ref = any(${b.rows.map((r) => r.ref)}::text[])`).map((q) => q.channel_ref));
      const orders = Map.groupBy(b.rows.filter((r) => !have.has(r.ref)), (r) => r.ref);
      for (const [ref, rows] of orders) {
        const r = rows[0], lines = rows.map((x) => { const p = products.get(x.product.toLowerCase())!; return { product_id: p.id, name: p.name, hsn: p.hsn, unit: p.unit, qty: x.qty, price: x.price, gst_pct: p.gst_pct }; });
        const total = lines.reduce((n, l) => n + Math.round(l.qty * l.price), 0);
        await sell(tx, user, saleIn.parse({ buyer: { name: r.name || `${b.channel} ${ref}`, phone: r.phone, address: r.address, city: r.city, state_code: stateCode.get(r.state.toLowerCase()) ?? "" }, channel: b.channel, ref, lines, deliver, invoice: b.invoice, paid: r.paid ? { amount: total, method: "Net banking", note: b.channel } : null }), true);
      }
      return { added: orders.size, skipped: new Set(b.rows.filter((r) => have.has(r.ref)).map((r) => r.ref)).size };
    }).catch(twice);
  },
  /** Before an invoice, a sale can simply be undone. After it, the law asks for a credit note. */
  "POST sales/:id/cancel": async ({ request, id, user, db }) => {
    only(user, "admin", "sales");
    const { reason } = await read(request, z.object({ reason: z.string().trim().min(1).max(300) }));
    await db(async (tx) => {
      const q = await findQuote(tx, user, id, true);
      if (!q.channel || q.status !== "accepted") throw new HttpError(409, "This sale is already cancelled.");
      if (q.invoice_id) throw new HttpError(409, "This sale has an invoice. Open it in Money and make a credit note, or cancel the invoice first.");
      if (q.paid) throw new HttpError(409, "Cross out its payments first.");
      const [o] = await tx`select id, stage, exists (select 1 from dispatches d where d.order_id = orders.id) or exists (select 1 from jobs j where j.order_id = orders.id) as busy from orders where quote_id = ${id} for update`;
      if (o && (o.busy || ["dispatched", "installed"].includes(o.stage))) throw new HttpError(409, "This order already has job cards or a load.");
      if (o) await tx`delete from orders where id = ${o.id}`;
      await tx`update quotes set status = 'lost', lost_reason = ${reason} where id = ${id}`;
      await moveProducts(tx, user, "cancelled", q.number, q.lines);
    });
    return { ok: true };
  },
};
