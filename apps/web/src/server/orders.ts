/** An accepted quotation becomes an order. Moving it can tell the customer on WhatsApp, and starting production takes material out of stock. */
import { z } from "zod";
import { only, seesQuote } from "./access.ts";
import type { Tx } from "./db.ts";
import { deliver, WINDOW_MS } from "./deliver.ts";
import { env } from "./env.ts";
import { type Handler, must, read } from "./http.ts";
import { remote } from "./templates.ts";
import { templateContent } from "./reminders.ts";
import { HttpError, throttle } from "./security.ts";
import { takeMaterials } from "./stock.ts";
import { orderStages, statusText, type OrderStage } from "../lib/orders.ts";
import { fill, langs, templateName, type Lang } from "../lib/reminders.ts";

type Moved = { stage: OrderStage; promised_on: string | null; transporter: string; lr_no: string; number: string; token: string; customer_id: string; name: string; seller: string; last_inbound_at: Date | null };
const trackLink = (token: string) => `${env.siteUrl}/track?t=${token}`;
const cols = (tx: Tx) => tx`o.id, o.quote_id, o.number, o.stage, o.promised_on::text, o.transporter, o.lr_no, o.stage_at, o.created_at, o.materials_used_at, c.id as customer_id, c.name as customer, c.company, c.city,
  (select jsonb_agg(jsonb_build_object('name', l->>'name', 'qty', l->'qty')) from jsonb_array_elements(q.lines) l) as items`;
const from = (tx: Tx) => tx`orders o join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id`;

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
      return { ...order, link: trackLink(token), events: await tx`select e.id::float8, e.stage, e.note, e.told, e.at, u.name as by from order_events e join users u on u.id = e.by_user where e.order_id = ${id} order by e.id desc` };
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
    const { order, event } = await c.db(async (tx) => {
      const [o] = await tx`select o.id, o.number, o.token, o.stage, o.materials_used_at, o.promised_on::text, o.transporter, o.lr_no, q.lines, c.id as customer_id, c.name, c.last_inbound_at, coalesce((select nullif(legal_name, '') from business), ${c.user.company}) as seller
        from ${from(tx)} where o.id = ${c.id} and ${seesQuote(tx, c.user)} for update of o`;
      const order = must(o, "order");
      if (order.stage !== b.was || b.stage === b.was) throw new HttpError(409, "This order has already moved. Refresh to see it.");
      const sent = { ...(b.transporter !== undefined && { transporter: b.transporter }), ...(b.lr_no !== undefined && { lr_no: b.lr_no }) };
      await tx`update orders set ${tx({ stage: b.stage, stage_at: new Date(), ...sent })} where id = ${c.id}`;
      if (!order.materials_used_at && orderStages.indexOf(b.stage) >= orderStages.indexOf("making")) {
        await takeMaterials(tx, c.user, order.number, order.lines);
        await tx`update orders set materials_used_at = now() where id = ${c.id}`;
      }
      const [event] = await tx`insert into order_events ${tx({ tenant_id: c.user.tenant_id, order_id: c.id, stage: b.stage, note: b.note, by_user: c.user.id })} returning id`;
      return { order: { ...order, ...sent, stage: b.stage } as Moved, event: event.id as string };
    });
    if (!b.tell) return { told: false, problem: "" };
    try {
      const facts = { name: order.name, seller: order.seller, number: order.number, amount: 0, date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), status: statusText(order, b.language) };
      const body = fill("order_update", b.language, facts);
      const to = { ...c, id: order.customer_id };
      // A free reply can carry the tracking link. Outside the 24 hours only the approved wording may go.
      if (+(order.last_inbound_at ?? 0) > Date.now() - WINDOW_MS + 60_000) { const text = `${body}\n${trackLink(order.token)}`; await deliver(to, "text", text, true, () => ({ type: "text", text: { body: text } })); }
      else {
        const { list } = await remote(c.db);
        if (!list.some((t) => t.name === templateName("order_update") && t.language === b.language && t.status === "APPROVED")) throw new HttpError(409, "Meta has not approved the order update template in this language yet.");
        await deliver(to, "template", body, false, () => templateContent("order_update", b.language, facts));
      }
      await c.db((tx) => tx`update order_events set told = true where id = ${event}`);
      return { told: true, problem: "" };
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      return { told: false, problem: e.message };
    }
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
