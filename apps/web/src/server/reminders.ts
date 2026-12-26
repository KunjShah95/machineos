/** Payment reminders and quotation follow-ups. The app lists what is due; a person reads each message and sends it. */
import { z } from "zod";
import { only, seesCustomer, type User } from "./access.ts";
import type { Tx } from "./db.ts";
import { type Handler, must, read } from "./http.ts";
import { HttpError } from "./security.ts";
import { remote, templateRoutes, type Remote } from "./templates.ts";
import { graph } from "./whatsapp.ts";
import { creation, fill, langs, stopWords, templateName, templates, values, type Facts, type Kind, type Lang } from "../lib/reminders.ts";

type Deliver = Parameters<typeof templateRoutes>[0];
type Due = Facts & { id: string; kind: Kind; customer_id: string; company: string; phone: boolean; stopped: boolean; last_at: string | null; today: boolean };

const day = z.enum(Object.keys(langs) as [Lang, ...Lang[]]);
const mayPay = (u: User) => u.parts.includes("money") && (u.role === "admin" || u.role === "accounts");
const mayQuote = (u: User) => u.role === "admin" || u.role === "sales";

/** Every reminder names its document, so the chat itself is the record of what was sent and when. */
const lastSent = (tx: Tx, column: "i" | "q") => tx`left join lateral (select max(m.at) as at from messages m where m.customer_id = c.id and m.direction = 'out'
  and m.kind = 'template' and m.status <> 'failed' and position(${column === "i" ? tx`i.number` : tx`q.number`} in m.body) > 0) sent on true`;
const common = (tx: Tx, user: User) => tx`c.id as customer_id, c.name, c.company, (c.phone is not null or c.wa_user_id is not null) as phone, sent.at as last_at,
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
      const content = { type: "template", template: { name: templateName(r.kind), language: { code: language }, components: [{ type: "body", parameters: values(r, language).map((text) => ({ type: "text", text })) }] } };
      // due() has checked this person may send this one. Accounts can't open customer chats, so the chat rule can't be the check here.
      return await deliver({ ...c, id: r.customer_id, user: { ...c.user, role: "admin" } }, "template", fill(r.kind, language, r), false, () => content);
    } finally { sending.delete(c.id); }
  },
});
