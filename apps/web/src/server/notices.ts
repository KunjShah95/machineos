/** What each person should know about, worked out live from their own work. Nothing here goes past their role. */
import { z } from "zod";
import { seesCustomer, type User } from "./access.ts";
import type { Tx } from "./db.ts";
import { type Handler, read } from "./http.ts";
import { levels } from "./stock.ts";
import { noticeKinds, type Notice, type NoticeKind } from "../lib/notices.ts";

const kindsFor = (user: User) => (Object.keys(noticeKinds) as NoticeKind[]).filter((k) => {
  const kind: { roles: readonly string[]; part?: string } = noticeKinds[k];
  return kind.roles.includes(user.role) && (!kind.part || user.parts.includes(kind.part));
});

/** Each query returns: id (of the record to open), who, about, amount, at. */
const find: Record<NoticeKind, (tx: Tx, user: User) => Promise<unknown>> = {
  reply: (tx, u) => tx`select c.id, c.name as who, m.body as about, null::float8 as amount, m.at from customers c
    join lateral (select direction, body, at from messages where customer_id = c.id order by at desc limit 1) m on m.direction = 'in' where ${seesCustomer(tx, u)} order by m.at desc limit 20`,
  failed: (tx, u) => tx`select c.id, c.name as who, coalesce(m.error, '') as about, null::float8 as amount, m.at from messages m join customers c on c.id = m.customer_id
    where m.status = 'failed' and m.sent_by = ${u.id} and m.at > now() - interval '3 days' order by m.at desc limit 20`,
  team: (tx, u) => tx`select * from (select distinct on (m.chat_id) m.chat_id as id, s.name as who, ch.name as about, null::float8 as amount, m.at
      from chat_members me join chats ch on ch.id = me.chat_id join chat_messages m on m.chat_id = me.chat_id join users s on s.id = m.sender_id
      where me.user_id = ${u.id} and m.seq > me.read_seq and m.seq > me.since and m.sender_id <> ${u.id} and m.kind <> 'event' order by m.chat_id, m.seq desc) x order by at desc limit 20`,
  task: (tx, u) => tx`select t.id, b.name as who, t.title as about, null::float8 as amount, t.assigned_at as at from tasks t join users b on b.id = t.created_by
    where t.assignee_id = ${u.id} and t.created_by <> ${u.id} and t.stage <> 'done' order by at desc limit 20`,
  task_late: (tx, u) => tx`select t.id, '' as who, t.title as about, null::float8 as amount, (t.due_on + 1)::timestamp at time zone 'Asia/Kolkata' as at from tasks t
    where t.assignee_id = ${u.id} and t.stage <> 'done' and t.due_on < (now() at time zone 'Asia/Kolkata')::date order by at desc limit 20`,
  approval: (tx) => tx`select q.id, a.name as who, q.number as about, q.total::float8 as amount, q.asked_at as at from quotes q join users a on a.id = q.created_by
    where q.needs_approval and q.approved_by is null and q.status = 'draft' order by at desc limit 20`,
  approved: (tx, u) => tx`select q.id, a.name as who, q.number as about, q.total::float8 as amount, q.approved_at as at from quotes q join users a on a.id = q.approved_by join customers c on c.id = q.customer_id
    where q.created_by = ${u.id} and q.approved_by <> ${u.id} and q.status = 'draft' and q.approved_at is not null and ${seesCustomer(tx, u)} order by at desc limit 20`,
  order: (tx) => tx`select q.id, c.name as who, q.number as about, q.total::float8 as amount, q.accepted_at as at from quotes q join customers c on c.id = q.customer_id
    where q.status = 'accepted' and q.channel = '' and q.accepted_at is not null and not exists (select 1 from invoices i where i.quote_id = q.id and i.cancelled_at is null) order by at desc limit 20`,
  payment: (tx, u) => tx`select q.id, c.name as who, p.method as about, p.amount::float8, p.created_at as at from payments p join quotes q on q.id = p.quote_id join customers c on c.id = q.customer_id
    where p.voided_at is null and p.created_by <> ${u.id} and p.created_at > now() - interval '14 days' and ${u.role === "accounts" ? tx`true` : seesCustomer(tx, u)} order by at desc limit 20`,
  invoice_late: (tx) => tx`select * from (select i.quote_id as id, c.name as who, i.number as about, (i.due_on + 1)::timestamp at time zone 'Asia/Kolkata' as at,
      invoice_left(i)::float8 as amount
    from invoices i join customers c on c.id = i.customer_id where i.cancelled_at is null and i.due_on < (now() at time zone 'Asia/Kolkata')::date) x where amount > 0 order by at desc limit 20`,
  bill_due: (tx) => tx`select id, payee as who, bill_no as about, amount::float8, (due_on - 2)::timestamp at time zone 'Asia/Kolkata' as at from bills
    where paid_on is null and due_on <= (now() at time zone 'Asia/Kolkata')::date + 2 order by at desc limit 20`,
  po: (tx) => tx`select q.id, c.name as who, q.number as about, q.total::float8 as amount, p.created_at as at from purchase_orders p join quotes q on q.id = p.quote_id join customers c on c.id = q.customer_id
    where q.status = 'sent' and p.level <> 'ok' order by at desc limit 20`,
  order_late: (tx, u) => tx`select o.id, c.name as who, o.number as about, null::float8 as amount, (o.promised_on + 1)::timestamp at time zone 'Asia/Kolkata' as at from orders o join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id
    where o.stage not in ('dispatched', 'installed') and o.promised_on < (now() at time zone 'Asia/Kolkata')::date and ${seesCustomer(tx, u)} order by at desc limit 20`,
  job_problem: (tx, u) => tx`select j.id, j.name as who, j.problem as about, null::float8 as amount, j.problem_at as at from jobs j left join orders o on o.id = j.order_id left join quotes q on q.id = o.quote_id left join customers c on c.id = q.customer_id
    where j.problem <> '' and j.cancelled_at is null and j.done_at is null and (j.order_id is null or ${seesCustomer(tx, u)}) order by at desc limit 20`,
  request: (tx) => tx`select t.id, coalesce(c.name, m.serial) as who, t.title as about, null::float8 as amount, t.created_at as at from tasks t join machines m on m.id = t.machine_id left join customers c on c.id = t.customer_id
    where t.from_qr and t.assignee_id is null and t.stage <> 'done' order by at desc limit 20`,
  // Since the last change to that material, because a level has no time of its own.
  stock: (tx) => tx`select x.id, x.name as who, x.supplier as about, null::float8 as amount, coalesce((select max(v.at) from stock_moves v where v.material_id = x.id), now() - interval '1 day') as at from (${levels(tx)}) x
    where x.have + x.coming - x.need < x.min_level order by at desc limit 20`,
  lead: (tx) => tx`select c.id, c.name as who, c.company as about, null::float8 as amount, c.created_at as at from customers c
    where c.source = '' and c.created_at > now() - interval '30 days' order by at desc limit 20`,
};

/** The kinds one role can act on, most of all in this order. `find` keeps each within what the person may see. */
export async function openNotices(tx: Tx, user: User, view: User["role"], wanted: NoticeKind[]) {
  const items: Notice[] = [], mine = kindsFor({ ...user, role: view });
  for (const kind of wanted) if (mine.includes(kind)) for (const row of await find[kind](tx, user) as Omit<Notice, "kind">[]) items.push({ ...row, kind });
  return items;
}

export const noticeRoutes: Record<string, Handler> = {
  "GET notices": ({ user, db }) => db(async (tx) => {
    const [me] = await tx`select notices_seen_at as seen, notices_off as off, now() from users where id = ${user.id}`;
    const items: Notice[] = [];
    for (const kind of kindsFor(user)) if (!me.off.includes(kind)) for (const row of await find[kind](tx, user) as Omit<Notice, "kind">[]) items.push({ ...row, kind });
    items.sort((a, b) => +new Date(b.at) - +new Date(a.at));
    return { items: items.slice(0, 60), seen: me.seen, now: me.now, off: me.off, kinds: kindsFor(user) };
  }),
  /** `at` is when the list was read, so something that arrived since stays new. */
  "POST notices/seen": async ({ request, user, db }) => {
    const { at } = await read(request, z.object({ at: z.iso.datetime() }));
    await db((tx) => tx`update users set notices_seen_at = greatest(notices_seen_at, least(now(), ${at}::timestamptz)) where id = ${user.id}`);
    return { ok: true };
  },
  "PUT notices/off": async ({ request, user, db }) => {
    const { off } = await read(request, z.object({ off: z.array(z.enum(Object.keys(noticeKinds) as [NoticeKind, ...NoticeKind[]])).max(40) }));
    await db((tx) => tx`update users set notices_off = ${off} where id = ${user.id}`);
    return { ok: true };
  },
};
