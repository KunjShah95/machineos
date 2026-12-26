/**
 * Who can see and change what. Every route asks here, so a rule lives in one place.
 *   admin    everything in the workspace, except team chats they aren't in
 *   sales    customers they own or nobody owns; tasks assigned to them or made by them
 *   service  customers on tasks assigned to them; tasks assigned to them or made by them
 *   marketing  the marketing report and where customers came from; tasks assigned to them or made by them; no customer chats
 *   accounts   accepted orders, invoices, payments and bills; tasks assigned to them or made by them; no customer chats
 * The conditions expect these table aliases: customers c, tasks t, files f, quotes q.
 */
import type { Tx } from "./db.ts";
import type { Settings } from "../lib/features.ts";
import { HttpError } from "./security.ts";

export type User = { id: string; tenant_id: string; name: string; role: "admin" | "sales" | "service" | "marketing" | "accounts"; company: string; kind: string; parts: string[]; settings: Settings; support: string | null; /** The daily run, not a person: its messages carry nobody's name. */ auto?: boolean };

export const seesCustomer = (tx: Tx, user: User) =>
  user.role === "admin" ? tx`true`
  : user.role === "sales" ? tx`(c.owner_id = ${user.id} or c.owner_id is null)`
  : user.role === "service" ? tx`exists (select 1 from tasks mine where mine.customer_id = c.id and mine.assignee_id = ${user.id})`
  : tx`false`;

/** Accounts gets an order once the customer has accepted it. Everyone else follows the customer. */
export const seesQuote = (tx: Tx, user: User) => (user.role === "accounts" ? tx`q.status = 'accepted'` : seesCustomer(tx, user));

export const seesTask = (tx: Tx, user: User) =>
  user.role === "admin" ? tx`true` : tx`(t.assignee_id = ${user.id} or t.created_by = ${user.id})`;

/** A file is as private as the task, customer chat or team chat it belongs to. */
export const seesFile = (tx: Tx, user: User) => tx`(
  exists (select 1 from tasks t where t.id = f.task_id and ${seesTask(tx, user)})
  or exists (select 1 from messages m join customers c on c.id = m.customer_id where m.id = f.message_id and ${seesCustomer(tx, user)})
  or exists (select 1 from quotes q join customers c on c.id = q.customer_id where q.id = f.quote_id and ${seesQuote(tx, user)})
  or exists (select 1 from chat_messages m join chat_members me on me.chat_id = m.chat_id and me.user_id = ${user.id} and m.seq > me.since where m.id = f.chat_message_id))`;

export function only(user: User, ...roles: User["role"][]) {
  if (!roles.includes(user.role)) throw new HttpError(403, roles.length === 1 ? "Only an admin can do this." : "Your role can't do this.");
}

/** Linking a task to a customer shows that customer to whoever gets the task, so you can only link customers you see. */
export async function checkTaskLinks(tx: Tx, user: User, task: { customer_id?: string | null; assignee_id?: string | null }) {
  if (task.customer_id && !(await tx`select 1 from customers c where c.id = ${task.customer_id} and ${seesCustomer(tx, user)}`).length
    || task.assignee_id && !(await tx`select 1 from users where id = ${task.assignee_id} and active`).length) {
    throw new HttpError(409, "That customer or teammate no longer exists.");
  }
}

/** Service staff don't see where a sale stands, or billing details. They keep the address, for visits. */
export function forRole<T extends { stage?: string }>(user: User, customer: T): T {
  return user.role === "service" ? { ...customer, stage: null, gstin: "", source: "" } : customer;
}
