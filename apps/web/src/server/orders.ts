/** An accepted quotation becomes an order. Moving it can tell the customer on WhatsApp, and starting production takes material out of stock. */
import { z } from "zod";
import { only, seesQuote, type User } from "./access.ts";
import type { Tx } from "./db.ts";
import { deliver, WINDOW_MS } from "./deliver.ts";
import { env } from "./env.ts";
import { type Ctx, type Handler, must, read } from "./http.ts";
import { remote } from "./templates.ts";
import { templateContent } from "./reminders.ts";
import { HttpError, throttle } from "./security.ts";
import { takeMaterials } from "./stock.ts";
import { orderStages, statusText, type OrderStage } from "../lib/orders.ts";
import type { Line } from "../lib/money.ts";
import { fill, langs, templateName, type Lang } from "../lib/reminders.ts";

type Moved = { stage: OrderStage; promised_on: string | null; transporter: string; lr_no: string; number: string; token: string; customer_id: string; name: string; seller: string; last_inbound_at: Date | null };
const trackLink = (token: string) => `${env.siteUrl}/track?t=${token}`;
const cols = (tx: Tx) => tx`o.id, o.quote_id, o.number, o.stage, o.promised_on::text, o.transporter, o.lr_no, o.stage_at, o.created_at, o.materials_used_at, c.id as customer_id, c.name as customer, c.company, c.city,
  (select jsonb_agg(jsonb_build_object('name', l->>'name', 'qty', l->'qty', 'unit', coalesce(l->>'unit', ''))) from jsonb_array_elements(q.lines) l) as items, q.channel,
  (select jsonb_build_object('cards', count(*), 'done', count(*) filter (where j.done_at is not null), 'stopped', count(*) filter (where j.problem <> '')) from jobs j where j.order_id = o.id and j.cancelled_at is null) as work`;
const from = (tx: Tx) => tx`orders o join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id`;

type Who = Pick<User, "id" | "tenant_id">;
/** Every way an order moves comes through here: by hand, by a job card, or by a load leaving. The row must be locked. */
export async function moveOrder(tx: Tx, user: Who, id: string, stage: OrderStage, note = "", sent: { transporter?: string; lr_no?: string } = {}) {
  const [o] = await tx`select o.number, o.stage, o.materials_used_at, o.quote_id, q.lines, q.terms from orders o join quotes q on q.id = o.quote_id where o.id = ${id}`;
  await tx`update orders set ${tx({ stage, stage_at: new Date(), ...sent })} where id = ${id}`;
  if (!o.materials_used_at && orderStages.indexOf(stage) >= orderStages.indexOf("making")) {
    // What comes from finished stock used its material when it was made.
    const ready = new Set((await tx`select id from products where track`).map((p) => p.id)), made = new Set((await tx`select line from jobs where order_id = ${id} and cancelled_at is null`).map((j) => j.line));
    await takeMaterials(tx, user, o.number, (o.lines as Line[]).filter((l, i) => !ready.has(l.product_id) || made.has(i)));
    await tx`update orders set materials_used_at = now() where id = ${id}`;
  }
  // The warranty and service dates start when the machine is put in place. A date someone typed stays.
  if (stage === "installed") await tx`update machines set installed_on = (now() at time zone 'Asia/Kolkata')::date, warranty_until = coalesce(warranty_until, ((now() at time zone 'Asia/Kolkata')::date + make_interval(months => ${o.terms.warranty_months ?? null}::int))::date),
    next_service_on = coalesce(next_service_on, ((now() at time zone 'Asia/Kolkata')::date + make_interval(months => service_months))::date) where quote_id = ${o.quote_id} and installed_on is null`;
  return (await tx`insert into order_events ${tx({ tenant_id: user.tenant_id, order_id: id, stage, note, by_user: user.id })} returning id`)[0].id as string;
}
/** Says where the order is now. A failure is an answer, not an error, because the order has already moved. */
export async function tellCustomer(c: Ctx, id: string, event: string, language: Lang): Promise<{ told: boolean; problem: string }> {
  const [order] = await c.db((tx) => tx<Moved[]>`select o.number, o.token, o.stage, o.promised_on::text, o.transporter, o.lr_no, c.id as customer_id, c.name, c.last_inbound_at, coalesce((select nullif(legal_name, '') from business), ${c.user.company}) as seller from ${from(tx)} where o.id = ${id}`);
  try {
    const facts = { name: order.name, seller: order.seller, number: order.number, amount: 0, date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), status: statusText(order, language) };
    const body = fill("order_update", language, facts);
    const to = { ...c, id: order.customer_id };
    // A free reply can carry the tracking link. Outside the 24 hours only the approved wording may go.
    if (+(order.last_inbound_at ?? 0) > Date.now() - WINDOW_MS + 60_000) { const text = `${body}\n${trackLink(order.token)}`; await deliver(to, "text", text, true, () => ({ type: "text", text: { body: text } })); }
    else {
      const { list } = await remote(c.db);
      if (!list.some((t) => t.name === templateName("order_update") && t.language === language && t.status === "APPROVED")) throw new HttpError(409, "Meta has not approved the order update template in this language yet.");
      await deliver(to, "template", body, false, () => templateContent("order_update", language, facts));
    }
    await c.db((tx) => tx`update order_events set told = true where id = ${event}`);
    return { told: true, problem: "" };
  } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    return { told: false, problem: e.message };
  }
}

export const orderRoutes: Record<string, Handler> = {
  "GET orders": ({ user, db }) => {
    only(user, "admin", "sales", "service", "accounts");
    return db((tx) => tx`select ${cols(tx)} from ${from(tx)} where ${seesQuote(tx, user)} order by o.stage in ('dispatched', 'installed'), o.promised_on nulls last, o.created_at desc limit 500`);
  },
  "GET orders/:id": ({ id, user, db }) => {
    only(user, "admin", "sales", "service", "accounts");
    return db(async (tx) => {
      const [o] = await tx`select ${cols(tx)}, o.token from ${from(tx)} where o.id = ${id} and ${seesQuote(tx, user)}`;
      const { token, ...order } = must(o, "order");
      const jobs = await tx`select j.id, j.number, j.line, j.qty::float8, j.serial, j.done_at, j.problem, (select count(*)::int from job_steps s where s.job_id = j.id) as steps, (select count(*)::int from job_steps s where s.job_id = j.id and s.finished_at is not null) as finished,
        (select coalesce(sum(s.bad), 0)::float8 from job_steps s where s.job_id = j.id) as bad from jobs j where j.order_id = ${id} and j.cancelled_at is null order by j.number`;
      const loads = await tx`select d.id, d.number, d.sent_at, d.transporter, d.vehicle_no, (select coalesce(sum(i.qty), 0)::float8 from dispatch_items i where i.dispatch_id = d.id) as pieces from dispatches d where d.order_id = ${id} and d.cancelled_at is null order by d.number`;
      const gone = await tx`select i.line, sum(i.qty)::float8 as qty from dispatch_items i join dispatches d on d.id = i.dispatch_id where d.order_id = ${id} and d.sent_at is not null and d.cancelled_at is null group by i.line`;
      return { ...order, jobs, loads, gone, link: trackLink(token), events: await tx`select e.id::float8, e.stage, e.note, e.told, e.at, u.name as by from order_events e join users u on u.id = e.by_user where e.order_id = ${id} order by e.id desc` };
    });
  },
  "PATCH orders/:id": async ({ request, id, user, db }) => {
    only(user, "admin", "sales");
    const { promised_on } = await read(request, z.object({ promised_on: z.iso.date().nullable() }));
    await db(async (tx) => { must((await tx`select 1 from ${from(tx)} where o.id = ${id} and ${seesQuote(tx, user)}`)[0], "order"); await tx`update orders set promised_on = ${promised_on} where id = ${id}`; });
    return { ok: true };
  },
  /** The move is saved first. If the message then fails, the answer says so and the order has still moved. */
  "POST orders/:id/stage": async (c) => {
    only(c.user, "admin", "sales");
    const b = await read(c.request, z.object({
      stage: z.enum(orderStages), was: z.enum(orderStages), note: z.string().trim().max(500).default(""), transporter: z.string().trim().max(120).optional(), lr_no: z.string().trim().max(60).optional(),
      tell: z.boolean(), language: z.enum(Object.keys(langs) as [Lang, ...Lang[]]).default("en"),
    }));
    const event = await c.db(async (tx) => {
      const order = must((await tx`select o.stage from ${from(tx)} where o.id = ${c.id} and ${seesQuote(tx, c.user)} for update of o`)[0], "order");
      if (order.stage !== b.was || b.stage === b.was) throw new HttpError(409, "This order has already moved. Refresh to see it.");
      return moveOrder(tx, c.user, c.id, b.stage, b.note, { ...(b.transporter !== undefined && { transporter: b.transporter }), ...(b.lr_no !== undefined && { lr_no: b.lr_no }) });
    });
    return b.tell ? tellCustomer(c, c.id, event, b.language) : { told: false, problem: "" };
  },
};
/** Anyone with the link. It shows where the order is, and nothing about prices or people. */
export const publicOrder = async (query: URLSearchParams, sql: typeof import("./db.ts").sql) => {
  const token = query.get("t") ?? "";
  if (!/^[0-9a-f]{64}$/.test(token)) throw new HttpError(404, "This link isn't right. Ask the company for a new one.");
  throttle(`track:${token}`, 60);
  const [{ found }] = await sql`select order_public(${token}) as found`;
  if (!found) throw new HttpError(404, "This link isn't right. Ask the company for a new one.");
  return found;
};
