/** Job cards: one sheet with a QR code for each machine or batch. Workers scan it to start and finish steps. */
import { randomInt } from "node:crypto";
import { z } from "zod";
import { only, seesQuote, type User } from "./access.ts";
import { company, nextNumber, quantity } from "./business.ts";
import { moveProducts } from "./credits.ts";
import { sql, tenantDb, type Tx } from "./db.ts";
import { env } from "./env.ts";
import { type Handler, must, orConflict, read } from "./http.ts";
import { moveOrder } from "./orders.ts";
import { cardsPdf, type Card } from "./pdf.ts";
import { HttpError, throttle } from "./security.ts";
import { takeMaterials } from "./stock.ts";
import { mayFinish, mayStart, ownSteps, serials, type Step } from "../lib/jobs.ts";
import type { Line } from "../lib/money.ts";
import { orderStages } from "../lib/orders.ts";

const desk = ["admin", "sales"] as const, floor = ["admin", "sales", "service", "accounts"] as const;
const stepsIn = z.array(z.string().trim().min(1).max(60)).min(1).max(20);
const word = (max: number) => z.string().trim().max(max).default("");
const pageLink = (token: string) => `${env.siteUrl}/job?t=${token}`;
/** Cards for stock belong to everyone on the floor; cards for an order follow the order. */
const sees = (tx: Tx, user: User) => tx`(j.order_id is null or ${seesQuote(tx, user)})`;
const from = (tx: Tx) => tx`jobs j left join orders o on o.id = j.order_id left join quotes q on q.id = o.quote_id left join customers c on c.id = q.customer_id`;
const cols = (tx: Tx) => tx`j.id, j.number, j.order_id, j.name, j.about, j.qty::float8, j.unit, j.serial, coalesce(j.due_on, o.promised_on)::text as due_on, j.problem, j.problem_at, j.done_at, j.created_at, j.machine_id, o.number as order_number, c.name as customer,
  (select jsonb_agg(jsonb_build_object('position', s.position, 'name', s.name, 'started', s.started_at is not null, 'finished', s.finished_at is not null, 'bad', s.bad) order by s.position) from job_steps s where s.job_id = j.id) as steps`;
const companySteps = async (tx: Tx) => { const [b] = await tx`select job_steps from business`; return (b?.job_steps.length ? b.job_steps : ownSteps) as string[]; };
const bad = (tx: Tx) => tx`(select coalesce(sum(s.bad), 0) from job_steps s where s.job_id = j.id)`;

type NewCards = { order_id: string | null; line: number | null; product_id: string | null; name: string; about: string; unit: string; qty: number; each: boolean; serial_from: string; due_on: string | null };
async function makeCards(tx: Tx, user: User, n: NewCards) {
  if (n.each && !Number.isInteger(n.qty)) throw new HttpError(422, "One card for each piece needs a whole number.");
  if (n.each && n.qty > 200) throw new HttpError(422, "Make up to 200 cards at a time, or one card for the whole batch.");
  const [p] = n.product_id ? await tx`select job_steps from products where id = ${n.product_id}` : [];
  const steps = (p?.job_steps as string[] | null)?.length ? p.job_steps as string[] : await companySteps(tx);
  const count = n.each ? n.qty : 1, names = n.serial_from ? serials(n.serial_from, count) : [];
  if (names.length && (await tx`select 1 from machines where serial = any(${names}::text[])`).length) throw new HttpError(409, "One of these serial numbers is already used.");
  // An order is one batch, and it can hold many kinds of machine. Its cards count on through the whole order: 0036/001, 0036/002. A cancelled number is never used again.
  // The order's row is locked by now, so two people can't get the same number.
  const [batch] = n.order_id ? await tx`select o.number, (select count(*)::int from jobs j where j.order_id = o.id) as cards from orders o where o.id = ${n.order_id}` : [];
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const number = batch ? `${batch.number}/${String(batch.cards + i + 1).padStart(3, "0")}` : await nextNumber(tx, user, "JC");
    const [j] = await tx`insert into jobs ${tx({ tenant_id: user.tenant_id, number, order_id: n.order_id, line: n.line, product_id: n.product_id, name: n.name, about: n.about, unit: n.unit || "Nos", qty: n.each ? 1 : n.qty, serial: names[i] ?? "", due_on: n.due_on, created_by: user.id })} returning id`;
    await tx`insert into job_steps ${tx(steps.map((name, position) => ({ tenant_id: user.tenant_id, job_id: j.id, position, name })))}`;
    ids.push(j.id);
  }
  return ids;
}

type By = { user_id?: string; worker_id?: string };
const stepIn = z.object({ action: z.enum(["start", "finish", "undo", "problem", "fixed"]), step: z.number().int().min(0).max(30).default(0), bad: z.number().min(0).max(1e6).default(0), note: word(300) });
/** Everything that can happen to a card. The order and the stores follow by themselves. */
async function doStep(tx: Tx, tenant_id: string, id: string, b: z.infer<typeof stepIn>, by: By) {
  const [j] = await tx`select id, number, order_id, line, product_id, name, qty::float8, serial, done_at, cancelled_at, created_by from jobs where id = ${id} for update`;
  if (!j || j.cancelled_at) throw new HttpError(404, "This job card was cancelled.");
  const who = { id: by.user_id ?? j.created_by as string, tenant_id }; // a worker has no login, so the books name whoever made the card
  if (b.action === "problem") { if (b.note.length < 3) throw new HttpError(422, "Write what is wrong."); await tx`update jobs set problem = ${b.note}, problem_at = now() where id = ${id}`; return; }
  if (b.action === "fixed") { await tx`update jobs set problem = '', problem_at = null where id = ${id}`; return; }
  const steps = await tx<Step[]>`select position, name, started_at is not null as started, finished_at is not null as finished, bad::float8 from job_steps where job_id = ${id} order by position`;
  const set = (v: object) => tx`update job_steps set ${tx({ ...v, worker_id: by.worker_id ?? null, user_id: by.user_id ?? null })} where job_id = ${id} and position = ${b.step}`;
  if (b.action === "start") {
    if (!mayStart(steps, b.step)) throw new HttpError(409, steps[b.step]?.started ? "This step has already started." : "The step before this one hasn't started yet.");
    await set({ started_at: new Date() });
    if (b.step === 0) {
      if (!j.order_id && (await tx`select 1 from stock_moves where about = ${j.number} and why = 'order' limit 1`).length) return; // started, undone, and started again
      if (!j.order_id) return void await takeMaterials(tx, who, j.number, [{ product_id: j.product_id, qty: j.qty }]);
      const [o] = await tx`select stage from orders where id = ${j.order_id} for update`;
      if (orderStages.indexOf(o.stage) < orderStages.indexOf("making")) await moveOrder(tx, who, j.order_id, "making", `Job card ${j.number} started`);
    }
    return;
  }
  if (b.action === "undo") {
    // Only the latest thing can be taken back, or the steps after it would make no sense.
    if (j.done_at) throw new HttpError(409, "This card is finished. It can't be opened again.");
    const s = steps[b.step];
    if (!s?.started || (s.finished ? steps[b.step + 1]?.finished : steps[b.step + 1]?.started)) throw new HttpError(409, "Undo the later step first.");
    await set(s.finished ? { finished_at: null, bad: 0, note: "" } : { started_at: null });
    return;
  }
  if (!mayFinish(steps, b.step)) throw new HttpError(409, steps[b.step]?.finished ? "This step is already finished." : steps[b.step]?.started ? "Finish the step before this one first." : "Start this step first.");
  if (steps.reduce((n, s) => n + s.bad, 0) + b.bad > j.qty) throw new HttpError(422, "That is more than the card has.");
  await set({ finished_at: new Date(), bad: b.bad, note: b.note });
  if (b.step < steps.length - 1) return;
  // The last step: the piece is ready.
  const good = j.qty - steps.reduce((n, s) => n + s.bad, 0) - b.bad;
  await tx`update jobs set done_at = now(), problem = '', problem_at = null where id = ${id}`;
  const [o] = j.order_id ? await tx`select o.id, o.stage, o.quote_id, q.customer_id, q.lines from orders o join quotes q on q.id = o.quote_id where o.id = ${j.order_id} for update of o` : [];
  if (j.serial && good > 0) {
    const [m] = await tx`insert into machines ${tx({ tenant_id, serial: j.serial, model: j.name, customer_id: o?.customer_id ?? null, quote_id: o?.quote_id ?? null, created_by: who.id })} on conflict (tenant_id, serial) do nothing returning id`;
    if (m) await tx`update jobs set machine_id = ${m.id} where id = ${id}`;
  }
  if (!o) {
    if (j.product_id) await tx`update products set track = true where id = ${j.product_id}`;
    if (good > 0) await moveProducts(tx, who, "made", j.number, [{ product_id: j.product_id, qty: good }]);
    return;
  }
  const made = await tx`select j.line, sum(j.qty - ${bad(tx)})::float8 as qty from jobs j where j.order_id = ${o.id} and j.done_at is not null and j.cancelled_at is null group by j.line`;
  const all = (o.lines as Line[]).every((l, i) => (made.find((m) => m.line === i)?.qty ?? 0) >= l.qty - 1e-6);
  if (all && orderStages.indexOf(o.stage) < orderStages.indexOf("ready")) await moveOrder(tx, who, o.id, "ready", "All job cards are finished");
}

async function print(tx: Tx, user: User, rows: Record<string, unknown>[]) {
  if (!rows.length) throw new HttpError(404, "There are no job cards to print.");
  const name = (await company(tx)).legal_name || user.company;
  const cards = rows.map((j) => ({ ...j, order: j.order_number, steps: (j.steps as Step[]).map((s) => s.name), link: pageLink(j.token as string) })) as unknown as Card[];
  return () => cardsPdf(name, cards);
}
const pdf = async (make: () => Promise<Buffer>) => new Response(new Uint8Array(await make()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="job-cards.pdf"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
/** Tries free numbers until one fits, so no two workers share a PIN. */
async function newPin(tx: Tx, id: string) {
  const used = new Set((await tx`select pin from workers where pin is not null`).map((w) => w.pin));
  for (let i = 0; i < 200; i++) {
    const pin = String(randomInt(1000, 10000));
    if (!used.has(pin)) { must((await tx`update workers set pin = ${pin} where id = ${id} and active returning id`)[0], "worker"); return { pin }; }
  }
  throw new HttpError(409, "No free PIN was found. Try again.");
}

export const floorRoutes: Record<string, Handler> = {
  /** Open cards, and what was finished in the last week. */
  "GET jobs": ({ user, db }) => {
    only(user, ...floor);
    return db((tx) => tx`select ${cols(tx)} from ${from(tx)} where j.cancelled_at is null and (j.done_at is null or j.done_at > now() - interval '7 days') and ${sees(tx, user)} order by j.done_at is not null, j.problem = '', coalesce(j.due_on, o.promised_on) nulls last, j.number limit 500`);
  },
  "GET jobs/:id": ({ id, user, db }) => {
    only(user, ...floor);
    return db(async (tx) => {
      const job = must((await tx`select ${cols(tx)} from ${from(tx)} where j.id = ${id} and j.cancelled_at is null and ${sees(tx, user)}`)[0], "job card");
      return { ...job, log: await tx`select s.position, s.started_at, s.finished_at, s.note, coalesce(w.name, u.name, '') as by from job_steps s left join workers w on w.id = s.worker_id left join users u on u.id = s.user_id where s.job_id = ${id} order by s.position` };
    });
  },
  "GET jobs/:id/pdf": async ({ id, user, db }) => { only(user, ...floor); return pdf(await db(async (tx) => print(tx, user, await tx`select ${cols(tx)}, j.token from ${from(tx)} where j.id = ${id} and j.cancelled_at is null and ${sees(tx, user)}`))); },
  "GET orders/:id/jobs/pdf": async ({ id, user, db }) => { only(user, ...floor); return pdf(await db(async (tx) => print(tx, user, await tx`select ${cols(tx)}, j.token from ${from(tx)} where j.order_id = ${id} and j.cancelled_at is null and j.done_at is null and ${sees(tx, user)} order by j.number limit 200`))); },
  /** Cards for one line of an order, never for more than is still needed. */
  "POST orders/:id/jobs": async ({ request, id, user, db }) => {
    only(user, ...desk);
    const b = await read(request, z.object({ line: z.number().int().min(0).max(49), qty: quantity, each: z.boolean(), serial_from: word(60), due_on: z.iso.date().nullable().default(null) }));
    return db(async (tx) => {
      const [o] = await tx`select o.id, o.stage, q.lines from orders o join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id where o.id = ${id} and ${seesQuote(tx, user)} for update of o`;
      const l = (must(o, "order").lines as Line[])[b.line];
      if (!l) throw new HttpError(422, "This item isn't in the order.");
      if (["dispatched", "installed"].includes(o.stage)) throw new HttpError(409, "This order has already gone out.");
      const [{ made }] = await tx`select coalesce(sum(j.qty - ${bad(tx)}), 0)::float8 as made from jobs j where j.order_id = ${id} and j.line = ${b.line} and j.cancelled_at is null`;
      if (made + b.qty > l.qty + 1e-6) throw new HttpError(422, "That is more than the order still needs.");
      const ids = await makeCards(tx, user, { ...b, order_id: id, product_id: l.product_id, name: l.name, about: l.about ?? "", unit: l.unit ?? "Nos" });
      return { id: ids[0], made: ids.length };
    }).catch(orConflict("One of these serial numbers is already used."));
  },
  "POST jobs": async ({ request, user, db }) => {
    only(user, ...desk);
    const b = await read(request, z.object({ product_id: z.uuid(), qty: quantity, each: z.boolean(), serial_from: word(60), due_on: z.iso.date().nullable().default(null) }));
    return db(async (tx) => {
      const p = must((await tx`select name, about, unit from products where id = ${b.product_id} and active`)[0], "product");
      const ids = await makeCards(tx, user, { ...b, name: p.name, about: p.about, unit: p.unit, order_id: null, line: null });
      return { id: ids[0], made: ids.length };
    }).catch(orConflict("One of these serial numbers is already used."));
  },
  "POST jobs/:id/step": async ({ request, id, user, db }) => {
    only(user, ...floor);
    const b = await read(request, stepIn);
    await db(async (tx) => { must((await tx`select 1 from ${from(tx)} where j.id = ${id} and ${sees(tx, user)}`)[0], "job card"); await doStep(tx, user.tenant_id, id, b, { user_id: user.id }); });
    return { ok: true };
  },
  "POST jobs/:id/cancel": async ({ id, user, db }) => {
    only(user, ...desk);
    await db(async (tx) => {
      const [j] = await tx`select j.done_at, exists (select 1 from job_steps s where s.job_id = j.id and s.started_at is not null) as begun from ${from(tx)} where j.id = ${id} and j.cancelled_at is null and ${sees(tx, user)} for update of j`;
      if (must(j, "job card").begun && user.role !== "admin") throw new HttpError(403, "Work has started. Only an admin can cancel this card.");
      if (j.done_at) throw new HttpError(409, "This card is finished. It can't be cancelled.");
      await tx`update jobs set cancelled_at = now() where id = ${id}`;
    });
    return { ok: true };
  },
  "GET jobs/steps": ({ user, db }) => { only(user, ...desk); return db(async (tx) => ({ steps: await companySteps(tx), products: await tx`select id, name, job_steps as steps from products where active order by name` })); },
  "PUT jobs/steps": async ({ request, user, db }) => {
    only(user, "admin");
    const steps = await read(request, stepsIn);
    await db((tx) => tx`insert into business ${tx({ job_steps: tx.json(steps), tenant_id: user.tenant_id })} on conflict (tenant_id) do update set job_steps = excluded.job_steps`);
    return { ok: true };
  },
  /** Null goes back to the company's own steps. `id` is the product. */
  "PUT jobs/steps/:id": async ({ request, id, user, db }) => {
    only(user, "admin");
    const { steps } = await read(request, z.object({ steps: stepsIn.nullable() }));
    await db(async (tx) => must((await tx`update products set job_steps = ${steps && tx.json(steps)} where id = ${id} returning id`)[0], "product"));
    return { ok: true };
  },
  "GET jobs/workers": ({ user, db }) => { only(user, "admin"); return db((tx) => tx`select w.id, coalesce(u.name, w.name) as name, w.work, w.pin from workers w left join users u on u.id = w.user_id where w.active and coalesce(u.active, true) order by w.pin is null, lower(coalesce(u.name, w.name))`); },
  "POST jobs/workers": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ name: z.string().trim().min(1).max(120), work: word(80) }));
    return db(async (tx) => { const [w] = await tx`insert into workers ${tx({ ...b, tenant_id: user.tenant_id })} returning id`; return { id: w.id, ...await newPin(tx, w.id) }; });
  },
  /** A new PIN stops the old one at once. */
  "POST jobs/workers/:id/pin": ({ id, user, db }) => { only(user, "admin"); return db((tx) => newPin(tx, id)); },
};

const wrong = () => new HttpError(404, "This job card isn't in use. Ask the office for a new one.");
const tokenIn = (t: string) => { if (!/^[0-9a-f]{64}$/.test(t)) throw wrong(); return t; };
export async function publicJob(query: URLSearchParams) {
  const t = tokenIn(query.get("t") ?? "");
  throttle(`job:${t}`, 60);
  const [{ found }] = await sql`select job_public(${t}) as found`;
  if (!found) throw wrong();
  return found;
}
/** The card says which job, the PIN says who. Guessing PINs is slowed down on each card. */
export async function publicStep(request: Request) {
  const b = await read(request, stepIn.extend({ t: z.string(), pin: z.string().regex(/^\d{4}$/, "enter your 4 digits"), action: z.enum(["start", "finish", "problem"]) }));
  throttle(`pin:${tokenIn(b.t)}`, 12);
  const [j] = await sql`select * from job_find(${b.t})`;
  if (!j) throw wrong();
  const worker = await tenantDb(j.tenant_id, async (tx) => {
    const [w] = await tx`select w.id, coalesce(u.name, w.name) as name from workers w left join users u on u.id = w.user_id where w.pin = ${b.pin} and w.active and coalesce(u.active, true)`;
    if (!w) throw new HttpError(403, "This PIN isn't right. Ask the office for yours.");
    await doStep(tx, j.tenant_id, j.id, b, { worker_id: w.id });
    return w.name as string;
  });
  return { worker, job: await publicJob(new URLSearchParams({ t: b.t })) };
}
