/** Loading an order by scanning. A machine that belongs to another order, or isn't finished, is refused at the truck. */
import { z } from "zod";
import { only, seesQuote, type User } from "./access.ts";
import { company, logo, nextNumber, quantity, transportIn } from "./business.ts";
import { moveProducts } from "./credits.ts";
import type { Tx } from "./db.ts";
import { travel } from "./documents.ts";
import { type Handler, must, read } from "./http.ts";
import { moveOrder, tellCustomer } from "./orders.ts";
import { challanPdf, type Buyer, type Seller } from "./pdf.ts";
import { HttpError } from "./security.ts";
import { codeFrom } from "../lib/jobs.ts";
import { lineGst, lineTaxable, type Line } from "../lib/money.ts";
import type { OrderStage } from "../lib/orders.ts";
import { langs, type Lang } from "../lib/reminders.ts";

const crew = ["admin", "sales", "service", "accounts"] as const;
type Item = { id: number; line: number; qty: number; job_id: string | null; machine_id: string | null; serial: string; scanned: boolean };
type Left = { line: number; name: string; unit: string; ordered: number; gone: number; loaded: number; product_id: string | null };

async function open(tx: Tx, user: User, id: string, change = false) {
  // The order is locked first, so two phones can't load the last machine twice.
  if (change) await tx`select 1 from orders o where o.id = (select order_id from dispatches where id = ${id}) for update`;
  const [d] = await tx`select d.id, d.number, d.order_id, d.transporter, d.vehicle_no, d.lr_no, d.eway_no, d.driver_phone, d.sent_at, d.created_at, o.number as order_number, o.stage, o.quote_id, q.lines, q.export, q.ship_to, q.channel, q.customer_id, c.name as customer, c.company, c.city,
    (select i.number from invoices i where i.quote_id = q.id and i.cancelled_at is null) as invoice, (select i.issued_on::text from invoices i where i.quote_id = q.id and i.cancelled_at is null) as invoice_on
    from dispatches d join orders o on o.id = d.order_id join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id where d.id = ${id} and d.cancelled_at is null and ${seesQuote(tx, user)}`;
  must(d, "load");
  if (change && d.sent_at) throw new HttpError(409, "This load has already left.");
  const items = await tx<Item[]>`select id::float8, line, qty::float8, job_id, machine_id, serial, scanned from dispatch_items where dispatch_id = ${id} order by id`;
  const gone = await tx`select i.line, sum(i.qty)::float8 as qty from dispatch_items i join dispatches x on x.id = i.dispatch_id where x.order_id = ${d.order_id} and x.sent_at is not null and x.cancelled_at is null and x.id <> ${id} group by i.line`;
  const left: Left[] = (d.lines as Line[]).map((l, line) => ({ line, name: l.name, unit: l.unit ?? "", ordered: l.qty, product_id: l.product_id, gone: gone.find((g) => g.line === line)?.qty ?? 0, loaded: items.filter((i) => i.line === line).reduce((n, i) => n + i.qty, 0) }));
  return { d, items, left };
}
const room = (l: Left) => Math.round((l.ordered - l.gone - l.loaded) * 1000) / 1000;
const openJob = (tx: Tx, code: string) => tx`select j.id, j.number, j.name, j.qty::float8, j.order_id, j.line, j.product_id, j.serial, j.done_at, j.machine_id, o.number as order_number,
  (select count(*)::int from job_steps s where s.job_id = j.id and s.finished_at is null) as todo, (select coalesce(sum(s.bad), 0)::float8 from job_steps s where s.job_id = j.id) as bad
  from jobs j left join orders o on o.id = j.order_id where j.cancelled_at is null and (j.token = ${code} or lower(j.number) = lower(${code}) or (j.serial <> '' and lower(j.serial) = lower(${code})) or j.machine_id = (select id from machines where active and (token = ${code} or lower(serial) = lower(${code})) limit 1)) limit 1`;

/** What a scanned code may add to this load, or why not. */
async function resolve(tx: Tx, code: string, d: { order_id: string; quote_id: string }, left: Left[]) {
  const [j] = await openJob(tx, code);
  if (j) {
    if (j.order_id && j.order_id !== d.order_id) throw new HttpError(409, `Wrong order. ${j.serial || j.number} is for ${j.order_number}.`);
    if (!j.done_at) throw new HttpError(409, `Not finished. ${j.serial || j.number} still has ${j.todo} steps to do.`);
    if ((await tx`select 1 from dispatch_items i join dispatches x on x.id = i.dispatch_id where i.job_id = ${j.id} and x.cancelled_at is null`).length) throw new HttpError(409, `${j.serial || j.number} is already loaded.`);
    const l = j.order_id ? left[j.line] : left.find((x) => x.product_id && x.product_id === j.product_id && room(x) > 0) ?? left.find((x) => x.product_id && x.product_id === j.product_id);
    if (!l) throw new HttpError(409, `This order has no ${j.name}.`);
    return { l, qty: j.qty - j.bad, job_id: j.id as string, machine_id: j.machine_id as string | null, serial: (j.serial || j.number) as string };
  }
  const [m] = await tx`select m.id, m.serial, m.model, m.quote_id, m.customer_id, q.number from machines m left join quotes q on q.id = m.quote_id where m.active and (m.token = ${code} or lower(m.serial) = lower(${code})) limit 1`;
  if (!m) throw new HttpError(404, "Nothing has this code or number.");
  if (m.quote_id && m.quote_id !== d.quote_id) throw new HttpError(409, `Wrong order. ${m.serial} is for ${m.number}.`);
  if (!m.quote_id && m.customer_id) throw new HttpError(409, `${m.serial} is already at a customer.`);
  if ((await tx`select 1 from dispatch_items i join dispatches x on x.id = i.dispatch_id where i.machine_id = ${m.id} and x.cancelled_at is null`).length) throw new HttpError(409, `${m.serial} is already loaded.`);
  const same = left.filter((x) => x.name.toLowerCase() === m.model.toLowerCase()), l = same.find((x) => room(x) > 0) ?? same[0] ?? (left.length === 1 ? left[0] : undefined);
  if (!l) throw new HttpError(409, `This order has no ${m.model}.`);
  return { l, qty: 1, job_id: null, machine_id: m.id as string, serial: m.serial as string };
}
const shown = ({ d, items, left }: Awaited<ReturnType<typeof open>>) => { const { lines, ship_to, export: _, ...rest } = d; void lines; void _; return { ...rest, ship_city: ship_to?.city ?? "", items, left }; };

export const dispatchRoutes: Record<string, Handler> = {
  "GET dispatches": ({ user, db }) => {
    only(user, ...crew);
    return db((tx) => tx`select d.id, d.number, d.order_id, d.sent_at, d.created_at, d.vehicle_no, d.transporter, o.number as order_number, c.name as customer, c.city, (select coalesce(sum(i.qty), 0)::float8 from dispatch_items i where i.dispatch_id = d.id) as pieces
      from dispatches d join orders o on o.id = d.order_id join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id where d.cancelled_at is null and ${seesQuote(tx, user)} order by d.sent_at is not null, coalesce(d.sent_at, d.created_at) desc limit 200`);
  },
  "GET dispatches/:id": ({ id, user, db }) => { only(user, ...crew); return db(async (tx) => shown(await open(tx, user, id))); },
  /** One load at a time for each order, so a second person joins the same one. */
  "POST orders/:id/dispatches": async ({ id, user, db }) => {
    only(user, ...crew);
    return db(async (tx) => {
      must((await tx`select 1 from orders o join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id where o.id = ${id} and ${seesQuote(tx, user)} for update of o`)[0], "order");
      const [now] = await tx`select id from dispatches where order_id = ${id} and sent_at is null and cancelled_at is null`;
      return now ?? (await tx`insert into dispatches ${tx({ tenant_id: user.tenant_id, order_id: id, number: await nextNumber(tx, user, "DC"), created_by: user.id })} returning id`)[0];
    });
  },
  "POST dispatches/:id/scan": async ({ request, id, user, db }) => {
    only(user, ...crew);
    const { code } = await read(request, z.object({ code: z.string().trim().min(1).max(500).transform(codeFrom) }));
    return db(async (tx) => {
      const { d, left } = await open(tx, user, id, true);
      const { l, ...item } = await resolve(tx, code, d as never, left);
      if (item.qty <= 0) throw new HttpError(409, "Every piece on this card was marked bad.");
      if (room(l) < item.qty) throw new HttpError(409, `The order needs only ${room(l)} more of ${l.name}.`);
      await tx`insert into dispatch_items ${tx({ ...item, line: l.line, scanned: true, tenant_id: user.tenant_id, dispatch_id: id, by_user: user.id })}`;
      return { name: l.name, serial: item.serial, left: left.reduce((n, x) => n + room(x), 0) - item.qty };
    });
  },
  /** For goods without a code, such as spare parts. */
  "POST dispatches/:id/items": async ({ request, id, user, db }) => {
    only(user, ...crew);
    const b = await read(request, z.object({ line: z.number().int().min(0).max(49), qty: quantity }));
    await db(async (tx) => {
      const { left } = await open(tx, user, id, true), l = must(left[b.line], "item");
      if (room(l) < b.qty) throw new HttpError(409, `The order needs only ${room(l)} more of ${l.name}.`);
      await tx`insert into dispatch_items ${tx({ ...b, tenant_id: user.tenant_id, dispatch_id: id, by_user: user.id })}`;
    });
    return { ok: true };
  },
  "POST dispatches/:id/remove": async ({ request, id, user, db }) => {
    only(user, ...crew);
    const { item } = await read(request, z.object({ item: z.number().int() }));
    await db(async (tx) => { await open(tx, user, id, true); must((await tx`delete from dispatch_items where id = ${item} and dispatch_id = ${id} returning id`)[0], "item"); });
    return { ok: true };
  },
  /** The truck leaves. The order counts as dispatched only when nothing is left to send. */
  "POST dispatches/:id/out": async (c) => {
    only(c.user, ...crew);
    const { tell, language, ...b } = await read(c.request, transportIn.extend({ driver_phone: z.string().trim().max(20).default(""), tell: z.boolean().default(false), language: z.enum(Object.keys(langs) as [Lang, ...Lang[]]).default("en") }));
    const { order, event, all } = await c.db(async (tx) => {
      const { d, items, left } = await open(tx, c.user, c.id, true);
      if (!items.length) throw new HttpError(409, "Nothing is loaded yet.");
      await tx`update dispatches set ${tx({ ...b, sent_at: new Date(), sent_by: c.user.id })} where id = ${c.id}`;
      for (const i of items) if (i.machine_id) await tx`update machines set customer_id = ${d.customer_id}, quote_id = ${d.quote_id} where id = ${i.machine_id}`;
      // A piece made for this order was never in finished stock, and a direct sale took its pieces out when it was sold.
      const own = new Set((await tx`select id from jobs where order_id = ${d.order_id}`).map((j) => j.id));
      if (!d.channel) await moveProducts(tx, c.user, "sent", d.number, items.filter((i) => !i.job_id || !own.has(i.job_id)).map((i) => ({ product_id: left[i.line].product_id, qty: -i.qty })), true);
      const all = left.every((l) => room(l) <= 0), pieces = items.reduce((n, i) => n + i.qty, 0);
      const note = `${d.number}: ${pieces} sent${b.vehicle_no ? `, ${b.vehicle_no}` : ""}`;
      const event = all && d.stage !== "dispatched" && d.stage !== "installed" ? await moveOrder(tx, c.user, d.order_id, "dispatched", note, { transporter: b.transporter, lr_no: b.lr_no })
        : (await tx`insert into order_events ${tx({ tenant_id: c.user.tenant_id, order_id: d.order_id, stage: d.stage as OrderStage, note: all ? note : `${note}. More to follow.`, by_user: c.user.id })} returning id`)[0].id as string;
      return { order: d.order_id as string, event, all };
    });
    return { all, ...(tell && all ? await tellCustomer(c, order, event, language) : { told: false, problem: "" }) };
  },
  /** The LR and e-way bill numbers often come after the truck has left. */
  "PATCH dispatches/:id": async ({ request, id, user, db }) => {
    only(user, ...crew);
    const b = await read(request, transportIn);
    await db(async (tx) => { const { d } = await open(tx, user, id); await tx`update dispatches set ${tx(b)} where id = ${id}`; if (d.sent_at) await tx`update orders set ${tx({ transporter: b.transporter, lr_no: b.lr_no })} where id = ${d.order_id}`; });
    return { ok: true };
  },
  "POST dispatches/:id/cancel": async ({ id, user, db }) => { only(user, ...crew); await db(async (tx) => { await open(tx, user, id, true); await tx`update dispatches set cancelled_at = now() where id = ${id}`; }); return { ok: true }; },
  "GET dispatches/:id/pdf": async ({ id, user, db }) => {
    only(user, ...crew);
    const file = await db(async (tx) => {
      const { d, items } = await open(tx, user, id);
      const seller = { ...await company(tx) as Seller, logo: await logo(tx) }, [buyer] = await tx<Buyer[]>`select name, company, address, city, phone, gstin, state_code from customers where id = ${d.customer_id}`;
      const lines = [...new Set(items.map((i) => i.line))].sort((a, b) => a - b).map((n) => {
        const l = (d.lines as Line[])[n], mine = items.filter((i) => i.line === n), qty = mine.reduce((s, i) => s + i.qty, 0), part = { ...l, qty };
        return { name: l.name, about: l.about ?? "", hsn: l.hsn, unit: l.unit ?? "", qty, serials: mine.map((i) => i.serial).filter(Boolean), value: lineTaxable(part), gst: lineGst(part, d.export) };
      });
      return { name: d.number as string, make: () => challanPdf({ number: d.number, date: d.sent_at ?? new Date(), seller, buyer, ship: d.ship_to, lines, draft: !d.sent_at, refs: [["Order", d.order_number], ["Invoice", d.invoice], ...travel(d)] }) };
    });
    return new Response(new Uint8Array(await file.make()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${file.name.replaceAll("/", "-")}.pdf"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  },
  /** The scanner in the menu: whatever is scanned opens. */
  "GET scan": ({ user, db, query }) => {
    only(user, ...crew);
    const code = codeFrom((query.get("code") ?? "").slice(0, 500));
    if (!code) throw new HttpError(422, "Scan or type a number.");
    return db(async (tx) => {
      const [j] = await tx`select j.id from jobs j left join orders o on o.id = j.order_id left join quotes q on q.id = o.quote_id left join customers c on c.id = q.customer_id where j.cancelled_at is null and (j.token = ${code} or lower(j.number) = lower(${code}) or (j.done_at is null and j.serial <> '' and lower(j.serial) = lower(${code}))) and (j.order_id is null or ${seesQuote(tx, user)}) limit 1`;
      if (j) return { kind: "job", id: j.id };
      const [m] = await tx`select id from machines where active and (token = ${code} or lower(serial) = lower(${code})) limit 1`;
      if (m && user.role !== "accounts" && user.parts.includes("service")) return { kind: "machine", id: m.id };
      throw new HttpError(404, "Nothing has this code or number.");
    });
  },
};
