/** The CRM API. One table of routes, dispatched by app/api/[...path]/route.ts. */
import { z } from "zod";
import { checkTaskLinks, forRole, only, seesCustomer, seesFile, seesTask, type User } from "./access.ts";
import { businessRoutes } from "./business.ts";
import { deliver, WINDOW_MS } from "./deliver.ts";
import { noticeRoutes } from "./notices.ts";
import { partOf } from "../lib/features.ts";
import { setupRoutes } from "./setup.ts";
import { accountRoutes, cookieToken, openRoutes } from "./accounts.ts";
import { handleOwner } from "./owner.ts";
import { activityRoutes, record, subjectName } from "./activity.ts";
import { activities } from "../lib/activity.ts";
import { attendanceRoutes } from "./attendance.ts";
import { reminderRoutes } from "./reminders.ts";
import { documentRoutes } from "./documents.ts";
import { creditRoutes } from "./credits.ts";
import { dispatchRoutes } from "./dispatch.ts";
import { floorRoutes, publicJob, publicStep } from "./floor.ts";
import { saleRoutes } from "./sales.ts";
import { todayRoutes } from "./today.ts";
import { chatRoutes, fillGroupAdmins, unreadChats } from "./chats.ts";
import { sql, tenantDb } from "./db.ts";
import { inquiryRoutes } from "./inquiry.ts";
import { assistRoutes } from "./assist.ts";
import { machineRoutes, publicMachine, requestService } from "./machines.ts";
import { orderRoutes, publicOrder } from "./orders.ts";
import { poRoutes } from "./po.ts";
import { stockRoutes } from "./stock.ts";
import { GSTIN, states } from "../lib/money.ts";
import { extraIn, type Handler, must, orConflict, read } from "./http.ts";
import { hashPassword, HttpError, seal, sha256 } from "./security.ts";
import { INLINE, load, readUpload, remove, save } from "./storage.ts";
import { account, digits, fetchMedia, graph, uploadMedia } from "./whatsapp.ts";

const name = z.string().trim().min(1).max(120);
const email = z.email().max(200).transform((v) => v.toLowerCase());
const password = z.string().min(10).max(200);
const text = z.string().trim().max(4096);
const metaId = z.string().trim().regex(/^\d{5,30}$/);
const role = z.enum(["admin", "sales", "service", "marketing", "accounts"]);
const taskStage = z.enum(["todo", "doing", "waiting", "done"]);
const customerStage = z.enum(["new", "qualified", "quoted", "follow_up", "won", "lost"]);

const customerIn = z.object({
  designation: z.string().trim().max(120), address: z.string().trim().max(2000), state_code: z.string().refine((v) => !v || v in states, "choose a state"),
  gstin: z.string().trim().toUpperCase().refine((v) => !v || GSTIN.test(v), "this isn't a valid GSTIN"),
  name, company: text, email: text, city: text, notes: text, stage: customerStage,
  phone: z.string().max(30).nullable().transform(digits), owner_id: z.uuid().nullable(), extra: extraIn,
}).partial();
const taskIn = z.object({
  title: z.string().trim().min(1).max(200), body: text, stage: taskStage, priority: z.enum(["low", "normal", "high"]),
  due_on: z.iso.date().nullable(), customer_id: z.uuid().nullable(), assignee_id: z.uuid().nullable(),
}).partial();

// ---------- signed-in routes. ":id" is always a UUID ----------

const routes: Record<string, Handler> = {
  ...chatRoutes,
  ...businessRoutes,
  ...documentRoutes,
  ...noticeRoutes,
  ...reminderRoutes(deliver),
  ...attendanceRoutes,
  ...setupRoutes,
  ...accountRoutes,
  ...activityRoutes,
  ...inquiryRoutes,
  ...assistRoutes,
  ...poRoutes,
  ...orderRoutes,
  ...machineRoutes,
  ...stockRoutes,
  ...creditRoutes,
  ...floorRoutes,
  ...dispatchRoutes,
  ...saleRoutes,
  ...todayRoutes,
  "GET team": ({ user, db }) => db((tx) => user.role === "admin"
    ? tx`select id, name, email, role, active, two_step from users order by active desc, created_at`
    : tx`select id, name, role, active from users where active order by created_at`),
  "POST team": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ name, email, password, role }));
    const password_hash = await hashPassword(b.password);
    return db((tx) => tx`insert into users ${tx({ tenant_id: user.tenant_id, name: b.name, email: b.email, role: b.role, password_hash })} returning id`)
      .catch(orConflict("An account with this email already exists."));
  },
  "PATCH team/:id": async ({ request, id, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ role, active: z.boolean(), two_step: z.literal(false) }).partial());
    if (!Object.keys(b).length) return { ok: true };
    if (b.two_step === false && id === user.id) throw new HttpError(409, "Turn off your own two-step login in Settings.");
    await db(async (tx) => {
      // Locks the admins, so two of them can't switch each other off at the same moment.
      const admins = await tx`select id from users where role = 'admin' and active order by id for update`;
      const [now] = await tx`update users set ${tx({ ...b, ...(b.two_step === false && { totp: null, backup_codes: [] }) })} where id = ${id} returning role, active`;
      must(now, "teammate");
      const stillAdmin = now.role === "admin" && now.active;
      if (!stillAdmin && !admins.some((a) => a.id !== id)) throw new HttpError(409, "A workspace needs at least one active admin.");
      // Nobody else in sales could see these customers, so they go back to unassigned.
      if (!now.active || !["admin", "sales"].includes(now.role)) await tx`update customers set owner_id = null where owner_id = ${id}`;
      if (!now.active) {
        await tx`select sessions_end(${id})`;
        await fillGroupAdmins(tx);
      }
    });
    return { ok: true };
  },

  "GET overview": ({ user, db, query }) => db(async (tx) => {
    // An admin can open the service screen. It then covers the jobs of the whole service team.
    const allJobs = user.role === "admin" && query.get("view") === "service";
    const jobOwner = allJobs ? tx`in (select id from users where role = 'service')` : tx`= ${user.id}`;
    const customers = allJobs ? tx`exists (select 1 from tasks j where j.customer_id = c.id and j.assignee_id ${jobOwner})` : seesCustomer(tx, user);
    const isAdmin = user.role === "admin";
    const jobsOnly = allJobs || !["admin", "sales"].includes(user.role);
    // Due dates are Indian calendar days, whatever timezone the server runs in.
    const [counts] = await tx`select (now() at time zone 'Asia/Kolkata')::date::text as today,
      (select count(*)::int from users where active) as members, (select count(*)::int from customers c where ${customers}) as customers,
      exists (select 1 from wa_accounts) as connected, exists (select 1 from business where legal_name <> '') as company_ready`;
    const last = (kind: string) => tx`select c.id, c.name, c.company, c.owner_id, m.at, m.body, m.kind, m.error from customers c
      join lateral (select * from messages where customer_id = c.id order by at desc limit 1) m on
        ${kind === "failed" ? tx`m.status = 'failed'` : tx`m.direction = 'in'`}
      where ${customers} order by m.at limit 20`;
    const waiting = await last("in");
    const failed = await last("failed");
    const tasks = await tx`select t.id, t.title, t.stage, t.due_on::text, c.name as customer from tasks t left join customers c on c.id = t.customer_id
      where t.stage <> 'done' and t.due_on is not null and ${seesTask(tx, user)} order by t.due_on, t.position limit 30`;
    const due = tasks.filter((t) => t.due_on <= counts.today);
    const common = { ...counts, waiting, failed, due, later: tasks.slice(due.length, due.length + 5), team_unread: await unreadChats(tx, user) };
    if (jobsOnly) {
      const jobs = await tx`select t.id, t.title, t.body, t.stage, t.priority, t.due_on::text, t.customer_id, t.machine_id, c.name as customer, c.company, c.phone, c.city, u.name as assignee
        from tasks t left join customers c on c.id = t.customer_id join users u on u.id = t.assignee_id where t.stage <> 'done' and t.assignee_id ${jobOwner}
        order by t.due_on nulls last, t.priority = 'high' desc, t.position limit 100`;
      return { ...common, jobs, workload: [] };
    }
    const workload = isAdmin ? await tx`select u.id, u.name, u.role,
        (select count(*)::int from customers c join lateral (select direction from messages where customer_id = c.id order by at desc limit 1) m on m.direction = 'in' where c.owner_id = u.id) as replies,
        (select count(*)::int from tasks t where t.assignee_id = u.id and t.stage <> 'done') as open,
        (select count(*)::int from tasks t where t.assignee_id = u.id and t.stage <> 'done' and t.due_on < ${counts.today}::date) as late
      from users u where u.active order by late desc, replies desc, open desc, u.name` : [];
    return { ...common, jobs: [], workload };
  }),

  "GET customers": ({ db, user, query }) => db(async (tx) => {
    const q = (query.get("q") ?? "").trim();
    const rows = await tx`select c.*, u.name as owner, m.body as last_body, m.kind as last_kind, m.direction as last_direction
      from customers c left join users u on u.id = c.owner_id
      left join lateral (select body, kind, direction from messages where customer_id = c.id order by at desc limit 1) m on true
      where position(lower(${q}) in lower(concat_ws(' ', c.name, c.company, c.phone, c.city, c.email))) > 0 and ${seesCustomer(tx, user)}
      order by c.last_message_at desc nulls last, c.created_at desc limit 500`;
    return rows.map((c) => forRole(user, c));
  }),
  "POST customers": async ({ request, user, db }) => {
    only(user, "admin", "sales");
    const b = await read(request, customerIn.extend({ name }));
    if (b.gstin) b.state_code = b.gstin.slice(0, 2);
    if (user.role === "sales") b.owner_id = user.id; // the person who adds a customer looks after them
    const [row] = await db((tx) => tx`insert into customers ${tx({ ...b, ...(b.extra && { extra: tx.json(b.extra) }), tenant_id: user.tenant_id })} returning id`)
      .catch(orConflict("Another customer already has this phone number."));
    return row;
  },
  "PATCH customers/:id": async ({ request, id, user, db }) => {
    only(user, "admin", "sales");
    const { extra, ...b } = await read(request, customerIn);
    if (b.gstin) b.state_code = b.gstin.slice(0, 2);
    if (b.owner_id !== undefined) only(user, "admin");
    if (extra || Object.keys(b).length) {
      await db(async (tx) => {
        if (Object.keys(b).length) must((await tx`update customers c set ${tx(b)} where c.id = ${id} and ${seesCustomer(tx, user)} returning c.id`)[0], "customer");
        if (extra) must((await tx`update customers c set extra = c.extra || ${tx.json(extra)} where c.id = ${id} and ${seesCustomer(tx, user)} returning c.id`)[0], "customer");
      })
        .catch(orConflict("Another customer already has this phone number."));
    }
    return { ok: true };
  },
  /** Only an unassigned customer can be taken, so two people can't both get the same one. */
  "POST customers/:id/claim": async ({ id, user, db }) => {
    only(user, "admin", "sales");
    const [row] = await db((tx) => tx`update customers set owner_id = ${user.id} where id = ${id} and owner_id is null returning id`);
    if (!row) throw new HttpError(409, "Someone else already looks after this customer.");
    return { ok: true };
  },
  "GET customers/:id/timeline": ({ id, user, db }) => db(async (tx) => {
    must((await tx`select c.id from customers c where c.id = ${id} and ${seesCustomer(tx, user)}`)[0], "customer");
    const sales = user.parts.includes("quotes") && (user.role === "admin" || user.role === "sales");
    const books = user.parts.includes("money") && user.role === "admin";
    return tx`select * from (
      select 'Task' as kind, t.id, t.title as label, t.created_at as at, null::float8 as amount
        from tasks t where t.customer_id = ${id} and ${seesTask(tx, user)}
      union all select 'Quotation', q.id, q.number, q.created_at, q.total::float8
        from quotes q where ${sales} and q.customer_id = ${id} and q.channel = ''
      union all select 'Machine', m.id, concat_ws(' / ', m.serial, m.model), m.created_at, null
        from machines m where ${user.parts.includes("service")} and m.customer_id = ${id} and m.active
      union all select 'Invoice', i.id, i.number, i.issued_on::timestamptz, i.total::float8
        from invoices i where ${books} and i.customer_id = ${id} and i.cancelled_at is null
      union all select 'Payment received', p.id, p.number, p.paid_on::timestamptz, p.amount::float8
        from payments p join quotes q on q.id = p.quote_id where ${books} and q.customer_id = ${id} and p.voided_at is null
    ) activity order by at desc, id limit 200`;
  }),
  "GET customers/:id/messages": ({ id, user, db }) => db(async (tx) => {
    const customer = must((await tx`select c.*, u.name as owner from customers c left join users u on u.id = c.owner_id where c.id = ${id} and ${seesCustomer(tx, user)}`)[0], "customer");
    const messages = await tx`select * from (select m.*, u.name as sender,
        coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size)) from files f where f.message_id = m.id), '[]') as files
      from messages m left join users u on u.id = m.sent_by where customer_id = ${id} order by at desc limit 200) x order by at`;
    const closes = customer.last_inbound_at ? +customer.last_inbound_at + WINDOW_MS : 0;
    return { customer: forRole(user, customer), messages, window_closes_at: closes > Date.now() ? new Date(closes) : null };
  }),
  "POST customers/:id/seen": async ({ id, user, db }) => {
    await db((tx) => tx`update customers c set unread = 0 where c.id = ${id} and ${seesCustomer(tx, user)}`);
    return { ok: true };
  },
  "POST customers/:id/messages": async (c) => {
    const b = await read(c.request, z.object({ text: text.min(1) }));
    return deliver(c, "text", b.text, true, () => ({ type: "text", text: { body: b.text, preview_url: true } }));
  },
  "POST customers/:id/template": async (c) => {
    const b = await read(c.request, z.object({
      name: z.string().regex(/^[a-z0-9_]{1,512}$/), language: z.string().max(15), body: text,
      params: z.array(z.string().trim().min(1).max(1024)).max(20),
    }));
    const preview = b.body.replace(/\{\{(\d+)\}\}/g, (hole, n) => b.params[n - 1] ?? hole);
    const components = b.params.length ? [{ type: "body", parameters: b.params.map((p) => ({ type: "text", text: p })) }] : [];
    return deliver(c, "template", preview || b.name, false, () => ({ type: "template", template: { name: b.name, language: { code: b.language }, components } }));
  },
  "POST customers/:id/files": async (c) => {
    const file = await readUpload(c.request);
    if (file.mime === "audio/webm") throw new HttpError(415, "WhatsApp doesn't accept this recording format. Attach an MP3, M4A or OGG file.");
    const group = file.mime.split("/")[0];
    const kind = ["audio", "video"].includes(group) || ["image/jpeg", "image/png"].includes(file.mime) ? group : "document";
    return deliver(c, kind, "", true, async (wa) => ({
      type: kind, [kind]: { id: await uploadMedia(wa.phoneNumberId, wa.token, file), ...(kind === "document" && { filename: file.name }) },
    }), file);
  },

  "GET tasks": ({ user, db }) => db((tx) => tx`select t.*, t.due_on::text, c.name as customer, u.name as assignee,
      coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size) order by f.created_at) from files f where f.task_id = t.id), '[]') as files
    from tasks t left join customers c on c.id = t.customer_id left join users u on u.id = t.assignee_id
    where ${seesTask(tx, user)} order by t.position, t.created_at`),
  "POST tasks": async ({ request, user, db }) => {
    const b = await read(request, taskIn.required({ title: true }));
    if (user.role !== "admin" && b.assignee_id === undefined) b.assignee_id = user.id;
    const [row] = await db(async (tx) => {
      await checkTaskLinks(tx, user, b);
      const [{ next }] = await tx`select coalesce(max(position), 0) + 1 as next from tasks`;
      return tx`insert into tasks ${tx({ ...b, tenant_id: user.tenant_id, created_by: user.id, position: next })} returning id`;
    }).catch(orConflict("That customer or teammate no longer exists."));
    return row;
  },
  "PATCH tasks/:id": async ({ request, id, user, db }) => {
    const b = await read(request, taskIn);
    if (Object.keys(b).length) {
      await db(async (tx) => {
        await checkTaskLinks(tx, user, b);
        must((await tx`update tasks t set ${tx(b)} where t.id = ${id} and ${seesTask(tx, user)} returning t.id`)[0], "task");
      })
        .catch(orConflict("That customer or teammate no longer exists."));
    }
    return { ok: true };
  },
  "POST tasks/:id/move": async ({ request, id, user, db }) => {
    const b = await read(request, z.object({ stage: taskStage, index: z.int().min(0) }));
    await db(async (tx) => {
      must((await tx`select t.id from tasks t where t.id = ${id} and ${seesTask(tx, user)} for update`)[0], "task");
      const column = await tx`select t.id, ${seesTask(tx, user)} as seen from tasks t where t.stage = ${b.stage} and t.id <> ${id} order by t.position, t.created_at`;
      const ids = column.map((r) => r.id as string);
      // The index counts only the cards this person sees, so find that spot in the full column.
      const seen = column.filter((r) => r.seen).map((r) => r.id as string);
      const at = b.index < seen.length ? ids.indexOf(seen[b.index]) : seen.length ? ids.indexOf(seen[seen.length - 1]) + 1 : ids.length;
      ids.splice(at, 0, id);
      await tx`update tasks set stage = ${b.stage} where id = ${id}`;
      await tx`update tasks t set position = o.n from unnest(${ids}::uuid[]) with ordinality o(id, n) where t.id = o.id`;
    });
    return { ok: true };
  },
  "DELETE tasks/:id": async ({ id, user, db }) => {
    const files = await db(async (tx) => {
      must((await tx`select t.id from tasks t where t.id = ${id} and ${seesTask(tx, user)}`)[0], "task");
      const found = await tx`select storage_key from files where task_id = ${id}`;
      await tx`delete from tasks where id = ${id}`;
      return found;
    });
    await Promise.all(files.map((f) => remove(f.storage_key)));
    return { ok: true };
  },
  "POST tasks/:id/files": async ({ request, id, user, db }) => {
    const file = await readUpload(request);
    return db(async (tx) => {
      must((await tx`select t.id from tasks t where t.id = ${id} and ${seesTask(tx, user)}`)[0], "task");
      const [row] = await tx`insert into files ${tx({ tenant_id: user.tenant_id, task_id: id, name: file.name, mime: file.mime, size: file.data.length, storage_key: await save(user.tenant_id, file.data) })} returning id`;
      return row;
    });
  },
  "DELETE files/:id": async ({ id, user, db }) => {
    const [row] = await db((tx) => tx`delete from files f where f.id = ${id} and f.task_id is not null and ${seesFile(tx, user)} returning f.storage_key`);
    await remove(must(row, "file").storage_key);
    return { ok: true };
  },
  "GET files/:id": async ({ id, user, db }) => {
    const find = () => db(async (tx) => must((await tx`select f.* from files f where f.id = ${id} and ${seesFile(tx, user)}`)[0], "file"));
    let row = await find();
    if (!row.storage_key) {
      await fetchMedia(user.tenant_id, id);
      row = await find();
    }
    const inline = INLINE.has(row.mime);
    return new Response(new Uint8Array(await load(row.storage_key)), {
      headers: {
        "Content-Type": inline ? row.mime : "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  },

  "GET whatsapp": async ({ user, db }) => {
    only(user, "admin");
    return db(async (tx) => (await tx`select phone_number_id, waba_id, display_phone, verified_name from wa_accounts`)[0] ?? null);
  },
  "PUT whatsapp": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ phone_number_id: metaId, waba_id: metaId, token: z.string().trim().min(20).max(1000) }));
    const token_enc = seal(b.token);
    const info = await graph("GET", `${b.phone_number_id}?fields=display_phone_number,verified_name`, b.token);
    const owned = await graph("GET", `${b.waba_id}/phone_numbers?limit=100`, b.token);
    if (!owned.data?.some((n: { id: string }) => n.id === b.phone_number_id)) {
      throw new HttpError(422, "That phone number ID isn't part of this WhatsApp Business Account.");
    }
    await graph("POST", `${b.waba_id}/subscribed_apps`, b.token); // asks Meta to send this account's events to our app
    const row = { phone_number_id: b.phone_number_id, waba_id: b.waba_id, token_enc, display_phone: info.display_phone_number ?? "", verified_name: info.verified_name ?? "" };
    await db((tx) => tx`insert into wa_accounts ${tx({ ...row, tenant_id: user.tenant_id })} on conflict (tenant_id) do update set ${tx(row)}`)
      .catch(orConflict("This number is already connected to another workspace."));
    return { ok: true };
  },
  "GET whatsapp/templates": async ({ db, query }) => {
    const forDocument = query.has("document"); // templates that carry a PDF
    const wa = await db(account);
    const found = await graph("GET", `${wa.wabaId}/message_templates?status=APPROVED&fields=name,language,components&limit=100`, wa.token);
    type Component = { type: string; format?: string; text?: string };
    return (found.data ?? []).flatMap((t: { name: string; language: string; components?: Component[] }) => {
      const part = (type: string) => t.components?.find((c) => c.type === type);
      const header = part("HEADER");
      const body = part("BODY")?.text ?? "";
      // Other media headers and named variables need inputs this screen doesn't offer yet.
      if ((forDocument ? header?.format !== "DOCUMENT" : header && (header.format !== "TEXT" || header.text?.includes("{{"))) || /\{\{\D/.test(body)) return [];
      return [{ name: t.name, language: t.language, body }];
    });
  },
};

/** Pages opened from a link or a code, without signing in. The long random token is the key. */
const publicRoutes: Record<string, (r: Request, query: URLSearchParams) => Promise<unknown>> = {
  "GET public/track": (_, query) => publicOrder(query, sql),
  "GET public/job": (_, query) => publicJob(query),
  "POST public/job": (r) => publicStep(r),
  "GET public/machine": (_, query) => publicMachine(query),
  "POST public/machine": (r) => requestService(r),
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** For a test that every change is either logged or left out on purpose. */
export const routeNames = Object.keys(routes);
const madeId = (made: unknown) => { const row = Array.isArray(made) ? made[0] : made; return row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string" ? (row as { id: string }).id : undefined; };

export async function handle(request: Request): Promise<Response> {
  let route = "", tenant: string | null = null;
  try {
    const url = new URL(request.url);
    let id = "";
    const path = url.pathname.replace(/^\/api\//, "").split("/").map((s) => (UUID.test(s) ? ((id = s), ":id") : s)).join("/");
    route = `${request.method} ${path}`;
    if (path.startsWith("owner/")) return await handleOwner(request, route, id);
    if (Object.hasOwn(openRoutes, route)) return await openRoutes[route](request);
    if (Object.hasOwn(publicRoutes, route)) return Response.json(await publicRoutes[route](request, url.searchParams), { headers: { "Cache-Control": "no-store" } });
    if (!Object.hasOwn(routes, route)) throw new HttpError(404, "Not found.");
    const token = cookieToken(request);
    const [user] = token ? await sql<User[]>`select * from session_lookup(${sha256(token)})` : [];
    if (!user) throw new HttpError(401, "Sign in to continue.");
    tenant = user.tenant_id;
    if (user.support && request.method !== "GET") throw new HttpError(403, "Support can look, but not change anything.");
    const part = partOf(path);
    if (part && !user.parts.includes(part)) throw new HttpError(403, "This part is switched off. An admin can switch it on in Settings.");
    const logged = Object.hasOwn(activities, route);
    const copy = logged && request.headers.get("content-type")?.includes("json") !== false && !request.headers.get("content-type")?.includes("form") ? request.clone() : null;
    const before = logged && request.method === "DELETE" ? await tenantDb(user.tenant_id, (tx) => subjectName(tx, route, id)) : "";
    const result = await routes[route]({ request, id, user, query: url.searchParams, db: (work) => tenantDb(user.tenant_id, work) });
    if (logged) await record(user, route, { id: id || madeId(result), subject: before, body: await copy?.json().catch(() => null) });
    return result instanceof Response ? result : Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ message: e.message }, { status: e.status });
    console.error(e);
    // The first line only: later ones can carry a company's data.
    await sql`select error_add(${route}, ${tenant}, ${String(e).split("\n")[0]})`.catch(() => {});
    return Response.json({ message: "Something went wrong on our side. Try again." }, { status: 500 });
  }
}
