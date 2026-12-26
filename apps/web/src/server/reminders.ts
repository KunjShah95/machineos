/** Payment reminders and quotation follow-ups. A person sends each one, or an admin lets the app send them once a day. */
import { z } from "zod";
import { only, seesCustomer, type User } from "./access.ts";
import type { Tx } from "./db.ts";
import { type Ctx, type Handler, must, read } from "./http.ts";
import { HttpError } from "./security.ts";
import { remote, templateRoutes, type Remote } from "./templates.ts";
import { graph } from "./whatsapp.ts";
import { autoKinds, creation, fill, langs, stopWords, templateName, templates, values, type Facts, type Kind, type Lang } from "../lib/reminders.ts";

type Deliver = Parameters<typeof templateRoutes>[0];
type Due = Facts & { id: string; kind: Kind; customer_id: string; company: string; phone: boolean; stopped: boolean; auto_off: boolean; wrote: boolean; times: number; last_at: string | null; today: boolean };

const day = z.enum(Object.keys(langs) as [Lang, ...Lang[]]);
const mayPay = (u: User) => u.parts.includes("money") && (u.role === "admin" || u.role === "accounts");
const mayQuote = (u: User) => u.role === "admin" || u.role === "sales";

/** Every reminder names its document, so the chat itself is the record of what was sent and when. */
const lastSent = (tx: Tx, column: "i" | "q") => tx`left join lateral (select max(m.at) as at, count(*)::int as times from messages m where m.customer_id = c.id and m.direction = 'out'
  and m.kind = 'template' and m.status <> 'failed' and position(${column === "i" ? tx`i.number` : tx`q.number`} in m.body) > 0) sent on true`;
const common = (tx: Tx, user: User) => tx`c.id as customer_id, c.name, c.company, (c.phone is not null or c.wa_user_id is not null) as phone, sent.at as last_at, sent.times, c.auto_off, c.last_inbound_at is not null as wrote,
  coalesce(sent.at > now() - interval '20 hours', false) as today, coalesce((select nullif(legal_name, '') from business), ${user.company}) as seller`;

async function due(tx: Tx, user: User, only?: string): Promise<Due[]> {
  const now = tx`(now() at time zone 'Asia/Kolkata')::date`;
  const invoices = mayPay(user) ? await tx`select * from (
    select i.id, i.number, i.due_on::text as date, case when i.due_on < ${now} then 'payment_late' else 'payment_due' end as kind, false as stopped,
      (i.total - (select coalesce(sum(p.amount), 0) from payments p where p.quote_id = i.quote_id and p.voided_at is null))::float8 as amount, ${common(tx, user)}
    from invoices i join customers c on c.id = i.customer_id ${lastSent(tx, "i")}
    where i.cancelled_at is null and i.due_on <= ${now} + 3 ${only ? tx`and i.id = ${only}` : tx``}) x where amount > 0 order by date limit 200` : [];
  const quotes = mayQuote(user) ? await tx`
    select q.id, q.number, q.valid_until::text as date, case when q.valid_until <= ${now} + 3 then 'quote_expiring' else 'quote_followup' end as kind, q.total::float8 as amount,
      exists (select 1 from messages m where m.customer_id = c.id and m.direction = 'in' and lower(trim(m.body)) = any(${stopWords})) as stopped, ${common(tx, user)}
    from quotes q join customers c on c.id = q.customer_id ${lastSent(tx, "q")}
    where q.status = 'sent' and q.valid_until >= ${now} and (q.created_at < now() - interval '2 days' or q.valid_until <= ${now} + 3)
      and ${seesCustomer(tx, user)} ${only ? tx`and q.id = ${only}` : tx``} order by q.valid_until limit 200` : [];
  return [...invoices, ...quotes] as unknown as Due[];
}

const wanted = (Object.keys(templates) as Kind[]).flatMap((kind) => (Object.keys(langs) as Lang[]).map((lang) => ({ kind, lang })));
const match = (list: Remote[], kind: Kind, lang: Lang) => list.find((r) => r.name === templateName(kind) && r.language === lang);

const sending = new Set<string>(); // stops a double click from messaging the customer twice

export const templateContent = (kind: Kind, language: Lang, facts: Facts) =>
  ({ type: "template", template: { name: templateName(kind), language: { code: language }, components: [{ type: "body", parameters: values(facts, language).map((text) => ({ type: "text", text })) }] } });
/** due() has checked this person may send this one. Accounts can't open customer chats, so the chat rule can't be the check here. */
const sendOne = (deliver: Deliver, c: Pick<Ctx, "user" | "db">, r: Due, language: Lang) =>
  deliver({ ...c, id: r.customer_id, user: { ...c.user, role: "admin" } } as Ctx, "template", fill(r.kind, language, r), false, () => templateContent(r.kind, language, r));

export type Automation = { kinds: Kind[]; lang: Lang; hour: number; gap_days: number; max_times: number; service_tasks: boolean };
const DAILY_MOST = 50;
/** One daily run. Each customer gets at most one message, and never one that a person marked as "not automatic". */
export async function sendDue(deliver: Deliver, user: User, db: Ctx["db"], a: Automation) {
  const kinds = a.kinds.filter((k) => user.parts.includes("reminders") && (user.parts.includes("money") || k.startsWith("quote")));
  const result = { sent: 0, failed: 0, problem: "" };
  if (!kinds.length) return result;
  const { list } = await remote(db);
  const approved = kinds.filter((k) => match(list, k, a.lang)?.status === "APPROVED");
  if (approved.length < kinds.length) result.problem = "Meta has not approved every template you chose in this language yet.";
  const written = new Set<string>();
  for (const r of await db((tx) => due(tx, user))) {
    if (result.sent + result.failed >= DAILY_MOST) { result.problem = `Stopped after ${DAILY_MOST} messages. The rest go out tomorrow.`; break; }
    if (!approved.includes(r.kind) || !r.phone || r.stopped || r.auto_off || r.today || r.times >= a.max_times || written.has(r.customer_id)) continue;
    if (r.last_at && Date.now() - +new Date(r.last_at) < (a.gap_days - 0.5) * 864e5) continue;
    // WhatsApp wants people to have agreed to offers. Someone who never wrote to this number has not.
    if (templates[r.kind].category === "MARKETING" && !r.wrote) continue;
    written.add(r.customer_id);
    try { await sendOne(deliver, { user, db }, r, a.lang); result.sent++; }
    catch (e) { if (!(e instanceof HttpError)) throw e; result.failed++; result.problem = e.message; }
  }
  return result;
}

export const reminderRoutes = (deliver: Deliver): Record<string, Handler> => ({
  ...templateRoutes(deliver),
  "GET reminders": ({ user, db }) => { only(user, "admin", "sales", "accounts"); return db((tx) => due(tx, user)); },
  "GET reminders/templates": async ({ user, db }) => {
    only(user, "admin", "sales", "accounts");
    const { list } = await remote(db);
    return wanted.map(({ kind, lang }) => { const r = match(list, kind, lang); return { kind, lang, status: r?.status ?? "MISSING", category: r?.category ?? null, reason: r?.rejected_reason ?? null }; });
  },
  /** Asks Meta to approve the ones it doesn't have yet. One refusal doesn't stop the rest. */
  "POST reminders/templates": async ({ request, user, db }) => {
    only(user, "admin");
    const { languages } = await read(request, z.object({ languages: z.array(day).min(1) }));
    const { wa, list } = await remote(db);
    const problems: string[] = [];
    let sent = 0;
    for (const { kind, lang } of wanted) {
      if (!languages.includes(lang) || match(list, kind, lang)) continue;
      try { await graph("POST", `${wa.wabaId}/message_templates`, wa.token, creation(kind, lang)); sent++; }
      catch (e) { if (!(e instanceof HttpError)) throw e; problems.push(`${templates[kind].label} (${langs[lang]}): ${e.message}`); }
    }
    return { sent, problems };
  },
  "GET automation": ({ user, db }) => {
    only(user, "admin");
    return db(async (tx) => (await tx`select a.*, a.last_day::text, u.name as by from automations a join users u on u.id = a.by_user`)[0] ?? null);
  },
  "PUT automation": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ kinds: z.array(z.enum(autoKinds)).max(4).transform((v) => [...new Set(v)]), lang: day, hour: z.number().int().min(8).max(18), gap_days: z.number().int().min(1).max(30), max_times: z.number().int().min(1).max(10), service_tasks: z.boolean() }));
    await db((tx) => tx`insert into automations ${tx({ ...b, by_user: user.id, tenant_id: user.tenant_id })} on conflict (tenant_id) do update set ${tx({ ...b, by_user: user.id })}`);
    return { ok: true };
  },
  /** Keeps one customer out of the daily run. `id` is the customer. */
  "PUT reminders/:id/automatic": async ({ request, id, user, db }) => {
    only(user, "admin", "sales", "accounts");
    const { on } = await read(request, z.object({ on: z.boolean() }));
    await db(async (tx) => must((await tx`update customers c set auto_off = ${!on} where c.id = ${id} and ${user.role === "accounts" ? tx`exists (select 1 from invoices i where i.customer_id = c.id)` : seesCustomer(tx, user)} returning c.id`)[0], "customer"));
    return { ok: true };
  },
  "POST reminders/:id/send": async (c) => {
    only(c.user, "admin", "sales", "accounts");
    const { language, kind } = await read(c.request, z.object({ language: day, kind: z.string() }));
    if (sending.has(c.id)) throw new HttpError(409, "This reminder is already being sent.");
    sending.add(c.id);
    try {
      const r = must((await c.db((tx) => due(tx, c.user, c.id)))[0], "reminder");
      if (r.kind !== kind) throw new HttpError(409, "This has changed since you opened it. Refresh and read it again.");
      if (r.stopped) throw new HttpError(409, "This customer asked to stop these messages.");
      if (r.today) throw new HttpError(409, "A reminder for this already went out in the last day.");
      return await sendOne(deliver, c, r, language);
    } finally { sending.delete(c.id); }
  },
});
