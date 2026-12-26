/** Who changed what. Written after a change succeeds; a failed log entry never undoes the change. */
import { only } from "./access.ts";
import { tenantDb, type Tx } from "./db.ts";
import type { Handler } from "./http.ts";
import { activities, keptValues, type Subject } from "../lib/activity.ts";

const names: Record<Subject, string> = { customers: "name", tasks: "title", quotes: "number", invoices: "number", payments: "number", bills: "number", products: "name", users: "name", workers: "name", chats: "name", invites: "email", orders: "number", machines: "serial", materials: "name", supplier_orders: "number", jobs: "number", dispatches: "number", credit_notes: "number" };
export const subjectName = async (tx: Tx, route: string, id: string): Promise<string> => {
  const table = activities[route]?.[1];
  return table && id ? (await tx`select ${tx(names[table])} as name from ${tx(table)} where id = ${id}`)[0]?.name ?? "" : "";
};
export async function record(who: { id: string; tenant_id: string }, action: string, about: { id?: string; subject?: string; body?: unknown } = {}) {
  if (!Object.hasOwn(activities, action)) return;
  try {
    const body = about.body && typeof about.body === "object" && !Array.isArray(about.body) && !action.includes(" auth/") ? about.body as Record<string, unknown> : {};
    const values = Object.fromEntries(Object.entries(body).filter(([k, v]) => keptValues.includes(k) && (v === null || ["number", "boolean"].includes(typeof v) || (typeof v === "string" && v.length <= 40)))) as Record<string, string>;
    const fields = /^(PATCH|PUT) /.test(action) ? Object.keys(body).slice(0, 40) : [];
    const id = activities[action][1] && about.id ? about.id : null;
    await tenantDb(who.tenant_id, async (tx) => {
      const subject = about.subject || await subjectName(tx, action, id ?? "");
      // Autosave sends one request per pause in typing, so the same edit is logged once in 10 minutes.
      if (!Object.keys(values).length && (await tx`select 1 from activity where user_id = ${who.id} and action = ${action} and subject_id is not distinct from ${id}
        and at > now() - interval '10 minutes' and ${action} ~ '^(PATCH|PUT) |attendance' and coalesce(details->'fields', '[]') @> ${tx.json(fields)} and not details ? 'values' limit 1`).length) return;
      await tx`insert into activity ${tx({ tenant_id: who.tenant_id, user_id: who.id, action, subject_id: id, subject: subject.slice(0, 200), details: tx.json({ ...(fields.length && { fields }), ...(Object.keys(values).length && { values }) }) })}`;
    });
  } catch (e) { console.error("Activity not logged:", action, e); }
}
export const activityRoutes: Record<string, Handler> = {
  "GET activity": ({ user, query, db }) => {
    only(user, "admin");
    const before = Number(query.get("before")) || Number.MAX_SAFE_INTEGER, person = query.get("person") ?? "";
    return db((tx) => tx`select a.id::float8, a.at, u.name as who, a.action, a.subject, a.details from activity a join users u on u.id = a.user_id
      where a.id < ${Math.trunc(before)} and (${person} = '' or a.user_id::text = ${person}) order by a.id desc limit 50`);
  },
};
