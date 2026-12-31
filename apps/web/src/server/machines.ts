/** Machines at customers: the register, the code on each machine, requests that come through it, and service dates. */
import QRCode from "qrcode";
import { z } from "zod";
import { only, seesCustomer, type User } from "./access.ts";
import { sql, tenantDb, type Tx } from "./db.ts";
import { env } from "./env.ts";
import { type Handler, must, orConflict, read } from "./http.ts";
import { HttpError, throttle } from "./security.ts";
import { fullPhone } from "./setup.ts";
import { readUpload, save, type Upload } from "./storage.ts";

const day = z.iso.date().nullable();
const one = z.object({
  serial: z.string().trim().min(1).max(80), model: z.string().trim().min(1).max(200), customer_id: z.uuid().nullable(), quote_id: z.uuid().nullable(),
  installed_on: day, warranty_until: day, service_months: z.number().int().min(1).max(60).nullable(), next_service_on: day, active: z.boolean(),
}).partial();
const phone = z.string().max(30).default("").transform((v) => fullPhone(v));
const row = z.object({ serial: z.string().trim().min(1).max(80), model: z.string().trim().min(1).max(200), phone, installed_on: day.default(null), warranty_until: day.default(null), service_months: z.number().int().min(1).max(60).nullable().default(null) });
const roles = ["admin", "sales", "service"] as const;
/** A machine without a customer yet is the office's to sort out. */
const sees = (tx: Tx, user: User) => (user.role === "admin" ? tx`true` : user.role === "sales" ? tx`(m.customer_id is null or ${seesCustomer(tx, user)})` : tx`(${seesCustomer(tx, user)} or exists (select 1 from tasks k where k.machine_id = m.id and k.assignee_id = ${user.id}))`);
const cols = (tx: Tx) => tx`m.id, m.serial, m.model, m.customer_id, m.quote_id, m.installed_on::text, m.warranty_until::text, m.service_months, m.next_service_on::text, m.active, c.name as customer, c.company, c.city, (select o.number from orders o where o.quote_id = m.quote_id) as batch,
  (select count(*)::int from tasks k where k.machine_id = m.id and k.stage <> 'done') as open`;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const pageLink = (token: string) => `${env.siteUrl}/m?t=${token}`;
async function checkLinks(tx: Tx, user: User, b: { customer_id?: string | null; quote_id?: string | null }) {
  if (b.customer_id) must((await tx`select 1 from customers c where c.id = ${b.customer_id} and ${seesCustomer(tx, user)}`)[0], "customer");
  if (b.quote_id) must((await tx`select 1 from quotes q join customers c on c.id = q.customer_id where q.id = ${b.quote_id} and ${seesCustomer(tx, user)}`)[0], "quotation");
}
/** With one service person, new work goes straight to them. With more, an admin decides. */
const soleEngineer = async (tx: Tx) => { const all = await tx`select id from users where role = 'service' and active limit 2`; return all.length === 1 ? all[0].id as string : null; };
const lastPlace = async (tx: Tx) => (await tx`select coalesce(max(position), 0) + 1 as next from tasks`)[0].next as number;

/** A week before each service date, once. */
export async function makeServiceTasks(tx: Tx, user: User) {
  const due = await tx`select m.id, m.serial, m.model, m.customer_id, m.next_service_on::text as on from machines m where m.active and m.next_service_on <= ${today()}::date + 7 and m.service_asked_on is distinct from m.next_service_on order by m.next_service_on limit 200 for update`;
  const assignee_id = due.length ? await soleEngineer(tx) : null;
  for (const m of due) {
    await tx`insert into tasks ${tx({ tenant_id: user.tenant_id, title: `Service due: ${m.model}, ${m.serial}`.slice(0, 200), due_on: m.on, customer_id: m.customer_id, machine_id: m.id, assignee_id, created_by: user.id, position: await lastPlace(tx) })}`;
    await tx`update machines set service_asked_on = next_service_on where id = ${m.id}`;
  }
  return due.length;
}

export const machineRoutes: Record<string, Handler> = {
  "GET machines": ({ user, db, query }) => {
    only(user, ...roles);
    const q = (query.get("q") ?? "").trim();
    return db((tx) => tx`select ${cols(tx)} from machines m left join customers c on c.id = m.customer_id where m.active and ${sees(tx, user)} and position(lower(${q}) in lower(concat_ws(' ', m.serial, m.model, c.name, c.company, c.city, (select o.number from orders o where o.quote_id = m.quote_id)))) > 0
      order by m.next_service_on nulls last, m.created_at desc limit 500`);
  },
  "GET machines/:id": ({ id, user, db }) => {
    only(user, ...roles);
    return db(async (tx) => {
      const [m] = await tx`select ${cols(tx)}, m.token from machines m left join customers c on c.id = m.customer_id where m.id = ${id} and ${sees(tx, user)}`;
      const { token, ...machine } = must(m, "machine");
      return { ...machine, link: pageLink(token), history: await tx`select k.id, k.title, k.stage, k.created_at, k.done_at, k.from_qr, u.name as assignee from tasks k left join users u on u.id = k.assignee_id where k.machine_id = ${id} order by k.created_at desc limit 50` };
    });
  },
  "GET machines/:id/qr": async ({ id, user, db }) => {
    only(user, ...roles);
    const m = await db(async (tx) => must((await tx`select m.token from machines m left join customers c on c.id = m.customer_id where m.id = ${id} and ${sees(tx, user)}`)[0], "machine"));
    return new Response(new Uint8Array(await QRCode.toBuffer(pageLink(m.token), { width: 900, margin: 2, errorCorrectionLevel: "Q" })), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  },
  "POST machines": async ({ request, user, db }) => {
    only(user, ...roles);
    const b = await read(request, one.required({ serial: true, model: true }));
    return db(async (tx) => { await checkLinks(tx, user, b); return (await tx`insert into machines ${tx({ ...b, tenant_id: user.tenant_id, created_by: user.id })} returning id`)[0]; }).catch(orConflict("Another machine already has this serial number."));
  },
  "PATCH machines/:id": async ({ request, id, user, db }) => {
    only(user, ...roles);
    const b = await read(request, one.refine((v) => Object.keys(v).length > 0, "nothing to change"));
    await db(async (tx) => {
      must((await tx`select 1 from machines m left join customers c on c.id = m.customer_id where m.id = ${id} and ${sees(tx, user)}`)[0], "machine");
      await checkLinks(tx, user, b);
      await tx`update machines set ${tx(b)} where id = ${id}`;
    }).catch(orConflict("Another machine already has this serial number."));
    return { ok: true };
  },
  /** Old machines from Excel. A serial number we already have is left alone, and customers are found by phone. */
  "POST machines/import": async ({ request, user, db }) => {
    only(user, "admin");
    const rows = await read(request, z.array(row).min(1).max(1000));
    return db(async (tx) => {
      const known = new Map((await tx`select id, phone from customers where phone = any(${rows.flatMap((r) => r.phone ?? [])}::text[])`).map((c) => [c.phone as string, c.id as string]));
      const added = await tx`insert into machines ${tx(rows.map(({ phone, ...r }) => ({ ...r, customer_id: phone ? known.get(phone) ?? null : null, tenant_id: user.tenant_id, created_by: user.id })))} on conflict (tenant_id, serial) do nothing returning customer_id`;
      return { added: added.length, skipped: rows.length - added.length, unmatched: added.filter((m) => !m.customer_id).length };
    });
  },
  /** Closes the service work and works out the next date. */
  "POST machines/:id/serviced": async ({ id, user, db }) => {
    only(user, ...roles);
    return db(async (tx) => {
      const [m] = await tx`select m.id, m.model, m.serial, m.customer_id, m.service_months from machines m left join customers c on c.id = m.customer_id where m.id = ${id} and ${sees(tx, user)} for update of m`;
      must(m, "machine");
      const closed = await tx`update tasks set stage = 'done' where machine_id = ${id} and stage <> 'done' and not from_qr and due_on = (select service_asked_on from machines where id = ${id}) returning id`;
      if (!closed.length) await tx`insert into tasks ${tx({ tenant_id: user.tenant_id, title: `Service: ${m.model}, ${m.serial}`.slice(0, 200), stage: "done", customer_id: m.customer_id, machine_id: id, assignee_id: user.id, created_by: user.id, position: await lastPlace(tx) })}`;
      return (await tx`update machines set next_service_on = case when service_months is null then null else (${today()}::date + make_interval(months => service_months))::date end, service_asked_on = null where id = ${id} returning next_service_on::text`)[0];
    });
  },
};

const wrong = () => new HttpError(404, "This code isn't in use. Contact the company that made the machine.");
const tokenIn = (t: string) => { if (!/^[0-9a-f]{64}$/.test(t)) throw wrong(); throttle(`machine:${t}`, 40); return t; };
export async function publicMachine(query: URLSearchParams) {
  const [{ found }] = await sql`select machine_public(${tokenIn(query.get("t") ?? "")}) as found`;
  if (!found) throw wrong();
  return found;
}
const PER_DAY = 5, PHOTO_MAX = 10 * 1024 * 1024;
/** Open to anyone who can scan the code, so it is limited per machine and never says who the machine belongs to. */
export async function requestService(request: Request) {
  // Anyone can call this, so the size is checked before anything is read into memory.
  const size = Number(request.headers.get("content-length") ?? NaN);
  if (!(size <= PHOTO_MAX + 20_000)) throw new HttpError(413, "Attach a photo under 10 MB.");
  const form = request.headers.get("content-type")?.startsWith("multipart/form-data") ? request.clone() : null;
  const body = form ? new Request("http://form", { method: "POST", body: String((await request.formData().catch(() => null))?.get("data") ?? "") }) : request;
  const b = await read(body, z.object({ t: z.string(), name: z.string().trim().min(1).max(120), phone: phone.refine((v) => !!v && v.length >= 8 && v.length <= 15, "enter a phone number we can call"), problem: z.string().trim().min(3).max(2000), website: z.string().max(500).default("") }));
  tokenIn(b.t);
  if (b.website) return { ok: true }; // a hidden field people never see, so a program filled it in
  const [m] = await sql`select * from machine_find(${b.t})`;
  if (!m) throw wrong();
  const photo: Upload | null = form ? await readUpload(form) : null;
  if (photo && (!["image/jpeg", "image/png", "image/webp"].includes(photo.mime) || photo.data.length > PHOTO_MAX)) throw new HttpError(415, "Attach a photo under 10 MB.");
  await tenantDb(m.tenant_id, async (tx) => {
    const [machine] = await tx`select id, model, serial, customer_id, created_by from machines where id = ${m.id} for update`;
    const [{ n }] = await tx`select count(*)::int as n from tasks where machine_id = ${m.id} and from_qr and created_at > now() - interval '1 day'`;
    if (n >= PER_DAY) throw new HttpError(429, "We already have several requests for this machine today. Someone will call you.");
    const [task] = await tx`insert into tasks ${tx({
      tenant_id: m.tenant_id, title: `Service request: ${machine.model}, ${machine.serial}`.slice(0, 200), body: `${b.problem}\n\n${b.name}, +${b.phone}`, priority: "high", from_qr: true,
      machine_id: m.id, customer_id: machine.customer_id, created_by: machine.created_by, assignee_id: await soleEngineer(tx), position: await lastPlace(tx),
    })} returning id`;
    if (photo) await tx`insert into files ${tx({ tenant_id: m.tenant_id, task_id: task.id, name: photo.name, mime: photo.mime, size: photo.data.length, storage_key: await save(m.tenant_id, photo.data) })}`;
  });
  return { ok: true };
}
