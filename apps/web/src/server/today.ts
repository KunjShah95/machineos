/** The first screen: what to do next, where orders stand, and money in. One request, so it opens at once. */
import { seesQuote, seesTask, type User } from "./access.ts";
import type { Tx } from "./db.ts";
import type { Handler } from "./http.ts";
import { openNotices } from "./notices.ts";
import type { NoticeKind } from "../lib/notices.ts";
import type { Part } from "../lib/features.ts";

/** Things a person can act on. News, such as a payment that came in, stays under the bell. */
const doable: NoticeKind[] = ["job_problem", "order_late", "request", "approval", "po", "invoice_late", "order", "bill_due", "stock", "lead"];
const local = (tx: Tx, column: string) => tx`(${tx(column)} at time zone 'Asia/Kolkata')::date`;

async function orders(tx: Tx, user: User) {
  const from = tx`orders o join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id`;
  const stages = await tx`select o.stage, count(*)::int as n, count(*) filter (where o.promised_on < (now() at time zone 'Asia/Kolkata')::date and o.stage not in ('dispatched', 'installed'))::int as late
    from ${from} where (o.stage not in ('dispatched', 'installed') or (o.stage = 'dispatched' and o.stage_at > now() - interval '7 days')) and ${seesQuote(tx, user)} group by o.stage`;
  const next = await tx`select o.id, o.number, o.stage, o.promised_on::text, c.name as customer, c.city, (select count(*)::int from jobs j where j.order_id = o.id and j.cancelled_at is null) as cards,
      (select count(*)::int from jobs j where j.order_id = o.id and j.cancelled_at is null and j.done_at is not null) as done
    from ${from} where o.stage not in ('dispatched', 'installed') and ${seesQuote(tx, user)} order by o.promised_on nulls last, o.created_at limit 5`;
  const steps = await tx`select x.name, count(*)::int as n from jobs j left join orders o on o.id = j.order_id left join quotes q on q.id = o.quote_id left join customers c on c.id = q.customer_id
      join lateral (select s.name, s.position from job_steps s where s.job_id = j.id and s.finished_at is null order by s.position limit 1) x on true
    where j.done_at is null and j.cancelled_at is null and (j.order_id is null or ${seesQuote(tx, user)}) group by x.name order by min(x.position), x.name`;
  const [floor] = await tx`select (select count(*)::int from jobs where ${local(tx, "done_at")} = (now() at time zone 'Asia/Kolkata')::date and cancelled_at is null) as finished,
    (select count(*)::int from dispatches d join orders o on o.id = d.order_id join quotes q on q.id = o.quote_id join customers c on c.id = q.customer_id where d.sent_at is null and d.cancelled_at is null and ${seesQuote(tx, user)}) as loading`;
  return { stages, next, steps, ...floor };
}
async function money(tx: Tx) {
  const days = await tx`select d::date::text as day, coalesce((select sum(p.amount) from payments p where p.voided_at is null and p.paid_on = d::date), 0)::float8 as amount
    from generate_series((now() at time zone 'Asia/Kolkata')::date - 13, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d order by d`;
  const [owed] = await tx`select coalesce(sum(owe) filter (where late), 0)::float8 as late, coalesce(sum(owe) filter (where not late), 0)::float8 as later, count(*) filter (where late)::int as late_n, count(*)::int as n
    from (select invoice_left(i) as owe, i.due_on < (now() at time zone 'Asia/Kolkata')::date as late from invoices i where i.cancelled_at is null) x where owe > 0`;
  const [bills] = await tx`select coalesce(sum(amount), 0)::float8 as due, count(*)::int as n from bills where paid_on is null`;
  return { days, owed, bills };
}
/** Orders won and direct sales, this month against the same days of last month. */
async function sales(tx: Tx, user: User) {
  const [won] = await tx`with t as (select (now() at time zone 'Asia/Kolkata')::date as day), x as (select q.total, (q.accepted_at at time zone 'Asia/Kolkata')::date as day from quotes q join customers c on c.id = q.customer_id where q.status = 'accepted' and q.accepted_at > now() - interval '70 days' and ${seesQuote(tx, user)})
    select coalesce(sum(x.total) filter (where x.day >= date_trunc('month', t.day)), 0)::float8 as month, count(*) filter (where x.day >= date_trunc('month', t.day))::int as n,
      coalesce(sum(x.total) filter (where x.day >= date_trunc('month', t.day) - interval '1 month' and x.day <= t.day - interval '1 month'), 0)::float8 as before from t left join x on true`;
  const [open] = await tx`select count(*)::int as n, coalesce(sum(q.total), 0)::float8 as total, count(*) filter (where q.valid_until <= (now() at time zone 'Asia/Kolkata')::date + 3)::int as ending from quotes q join customers c on c.id = q.customer_id where q.status = 'sent' and ${seesQuote(tx, user)}`;
  const waiting = await tx`select q.id, q.number, q.total::float8, q.valid_until::text, c.name as customer from quotes q join customers c on c.id = q.customer_id where q.status = 'sent' and ${seesQuote(tx, user)} order by q.valid_until limit 4`;
  return { ...won, open: { ...open, waiting } };
}

export const todayRoutes: Record<string, Handler> = {
  "GET today": ({ user, db, query }) => db(async (tx) => {
    // An admin can look at another role's screen. What is on it follows that role, what it covers follows the admin.
    const asked = query.get("view") as User["role"] | null, view = user.role === "admin" && asked ? asked : user.role;
    const has = (part: Part, ...roles: User["role"][]) => user.parts.includes(part) && roles.includes(view);
    const [{ done }] = await tx`select count(*)::int as done from tasks t where ${local(tx, "t.done_at")} = (now() at time zone 'Asia/Kolkata')::date and ${view === "admin" ? tx`true` : view === user.role ? seesTask(tx, user) : tx`t.assignee_id in (select id from users where role = ${view})`}`;
    return {
      done, todo: await openNotices(tx, user, view, doable),
      orders: has("orders", "admin", "sales", "accounts") ? await orders(tx, user) : null,
      money: has("money", "admin", "accounts") ? await money(tx) : null,
      sales: has("quotes", "admin", "sales") ? await sales(tx, user) : null,
      machines: has("service", "admin", "service") ? await tx`select m.id, m.serial, m.model, m.next_service_on::text as due, c.name as customer, c.city from machines m left join customers c on c.id = m.customer_id
        where m.active and m.next_service_on <= (now() at time zone 'Asia/Kolkata')::date + 14 order by m.next_service_on limit 5` : null,
    };
  }),
};
