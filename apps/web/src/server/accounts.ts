/** Signing up, signing in, invites, email confirmation, password reset and two-step login. */
import { randomInt } from "node:crypto";
import QRCode from "qrcode";
import { z } from "zod";
import { only, type User } from "./access.ts";
import { record } from "./activity.ts";
import { sql, tenantDb, type Tx } from "./db.ts";
import { emailReady, sendEmail } from "./email.ts";
import { env } from "./env.ts";
import { type Handler, must, orConflict, read } from "./http.ts";
import { hashPassword, HttpError, newToken, passwordOk, seal, sha256, throttle, unseal } from "./security.ts";
import { base32, matchingStep, newBackupCodes, newSecret } from "./totp.ts";

const COOKIE = "machineos_session";
const DAY = 86_400;
const name = z.string().trim().min(1).max(120);
const email = z.email().max(200).transform((v) => v.toLowerCase());
const password = z.string().min(10).max(200);
const given = z.string().max(200);
const token = z.string().min(20).max(100);
const role = z.enum(["admin", "sales", "service", "marketing", "accounts"]);
const roleNames = { admin: "Admin", sales: "Sales", service: "After-sales service", marketing: "Marketing", accounts: "Accounts" };
const taken = "An account with this email already exists.";

export const cookieToken = (r: Request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(r.headers.get("cookie") ?? "")?.[1];
const cookie = (value: string, age: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
async function startSession(userId: string, body: object = {}) {
  const t = newToken();
  await sql`select session_start(${sha256(t)}, ${userId})`;
  return Response.json({ ok: true, ...body }, { headers: { "Set-Cookie": cookie(t, 14 * DAY), "Cache-Control": "no-store" } });
}
/** Our support looking into a company, view only. The database ends it after an hour at most. */
export const supportSession = (t: string) => Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(t, 3600) } });
const link = (page: string, t: string) => `${env.siteUrl}/${page}?token=${t}`;

/** Accepts the app's current code or an unused backup code, and uses it up. */
async function codeOk(tx: Tx, userId: string, code: string) {
  const [u] = await tx`select totp, totp_step::float8 as step, backup_codes from users where id = ${userId} for update`;
  if (!u?.totp) return false;
  const clean = code.toLowerCase().replace(/[^a-z0-9]/g, "");
  const step = matchingStep(Buffer.from(unseal(u.totp), "base64"), clean, u.step);
  if (step) { await tx`update users set totp_step = ${step} where id = ${userId}`; return true; }
  const hash = sha256(clean);
  if (!u.backup_codes.includes(hash)) return false;
  await tx`update users set backup_codes = array_remove(backup_codes, ${hash}) where id = ${userId}`;
  return true;
}
async function checkPassword(user: User, value: string) {
  throttle(`password:${user.id}`);
  const [row] = await tenantDb(user.tenant_id, (tx) => tx`select password_hash from users where id = ${user.id}`);
  if (!(await passwordOk(row?.password_hash, value))) throw new HttpError(422, "Your current password isn't right.");
}

export const openRoutes: Record<string, (r: Request) => Promise<Response>> = {
  "POST auth/signup": async (r) => {
    const b = await read(r, z.object({ company: name, name, email, password }));
    throttle("signup", 30);
    const [row] = await sql`select create_workspace(${b.company}, ${b.name}, ${b.email}, ${await hashPassword(b.password)}) as id`.catch(orConflict(taken));
    return startSession(row.id);
  },
  "POST auth/login": async (r) => {
    const b = await read(r, z.object({ email, password: given }));
    throttle(`login:${b.email}`);
    const [row] = await sql`select * from login_lookup(${b.email})`;
    if (!(await passwordOk(row?.password_hash, b.password))) throw new HttpError(401, "That email and password don't match.");
    if (row.two_step) {
      const ticket = newToken();
      await sql`select token_add(${sha256(ticket)}, ${row.id}, 'login', 5)`;
      return Response.json({ ok: true, ticket }, { headers: { "Cache-Control": "no-store" } });
    }
    await record(row as unknown as User, "POST auth/login");
    return startSession(row.id);
  },
  "POST auth/login/code": async (r) => {
    const b = await read(r, z.object({ ticket: token, code: z.string().max(20) }));
    const hash = sha256(b.ticket);
    const [who] = await sql`select * from token_find(${hash}, 'login')`;
    if (!who) throw new HttpError(400, "That took too long. Sign in again.");
    throttle(`code:${who.user_id}`, 5);
    if (!(await tenantDb(who.tenant_id, (tx) => codeOk(tx, who.user_id, b.code)))) throw new HttpError(401, "That code isn't right. Wait for a new one and try again.");
    if (!(await sql`select token_end(${hash}) as ok`)[0].ok) throw new HttpError(400, "That took too long. Sign in again.");
    await record({ id: who.user_id, tenant_id: who.tenant_id }, "POST auth/login");
    return startSession(who.user_id);
  },
  "POST auth/logout": async (r) => {
    const t = cookieToken(r);
    if (t) await sql`select session_end(${sha256(t)})`;
    return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie("", 0) } });
  },
  /** Always the same answer after the same time, so it doesn't reveal who has an account. */
  "POST auth/forgot-password": async (r) => {
    const b = await read(r, z.object({ email }));
    emailReady();
    throttle("forgot", 60);
    throttle(`forgot:${b.email}`, 3);
    const work = async () => {
      const [row] = await sql`select id from login_lookup(${b.email})`;
      if (!row) return;
      const t = newToken();
      await sql`select token_add(${sha256(t)}, ${row.id}, 'reset', 60)`;
      await sendEmail({ to: b.email, subject: "Reset your MachineOS password", text: "Someone asked to reset the password for this email. If it was you, use the link below within 1 hour.\n\nIf it wasn't you, ignore this email. Your password stays the same.", link: { label: "Choose a new password", url: link("reset-password", t) } });
    };
    void work().catch((e) => console.error("Reset email failed:", e));
    await new Promise((done) => setTimeout(done, env.answerAfterMs));
    return Response.json({ ok: true });
  },
  "POST auth/reset-password": async (r) => {
    const b = await read(r, z.object({ token, password }));
    throttle("reset", 60);
    const hash = sha256(b.token);
    if (!(await sql`select 1 from token_find(${hash}, 'reset')`).length) throw new HttpError(400, "This link has expired.");
    const [who] = await sql`select * from password_reset(${hash}, ${await hashPassword(b.password)})`;
    if (!who) throw new HttpError(400, "This link has expired.");
    await record({ id: who.user_id, tenant_id: who.tenant_id }, "POST auth/reset-password");
    return Response.json({ ok: true });
  },
  "POST auth/invite/look": async (r) => {
    const b = await read(r, z.object({ token }));
    const [found] = await sql`select * from invite_find(${sha256(b.token)})`;
    if (!found) throw new HttpError(400, "This invite has expired or was already used. Ask your admin for a new one.");
    return Response.json({ ...found, role: roleNames[found.role as keyof typeof roleNames] }, { headers: { "Cache-Control": "no-store" } });
  },
  "POST auth/invite/accept": async (r) => {
    const b = await read(r, z.object({ token, name, password }));
    throttle("invite", 60);
    const hash = sha256(b.token);
    const old = () => new HttpError(400, "This invite has expired or was already used. Ask your admin for a new one.");
    if (!(await sql`select 1 from invite_find(${hash})`).length) throw old();
    const [who] = await sql`select * from invite_accept(${hash}, ${b.name}, ${await hashPassword(b.password)})`.catch(orConflict(taken));
    if (!who) throw old();
    await record({ id: who.user_id, tenant_id: who.tenant_id }, "POST auth/invite/accept");
    return startSession(who.user_id);
  },
};
async function sendInvite(user: User, to: { email: string; name: string; role: keyof typeof roleNames }, t: string) {
  const url = link("invite", t);
  // The admin can always copy the link, so a failed email doesn't lose the invite.
  const emailed = await sendEmail({ to: to.email, subject: `${user.name} invited you to ${user.company} on MachineOS`, text: `Hello ${to.name},\n\n${user.name} has added you to ${user.company} as ${roleNames[to.role]}. Choose a password to start. The link works for 7 days.`, link: { label: "Join the team", url } }).then(() => true, () => false);
  return { url, emailed };
}

export const accountRoutes: Record<string, Handler> = {
  "GET auth/me": async ({ user }) => user,
  "PATCH auth/me": async ({ request, user, db }) => {
    const b = await read(request, z.object({ name }));
    await db((tx) => tx`update users set name = ${b.name} where id = ${user.id}`);
    return { ok: true };
  },
  "POST auth/password": async ({ request, user, db }) => {
    const b = await read(request, z.object({ current: given, password }));
    await checkPassword(user, b.current);
    const password_hash = await hashPassword(b.password);
    await db(async (tx) => { await tx`update users set password_hash = ${password_hash} where id = ${user.id}`; await tx`select sessions_end(${user.id})`; });
    return startSession(user.id); // other devices are signed out, this one stays in
  },
  "POST auth/logout-others": async ({ user, db }) => { await db((tx) => tx`select sessions_end(${user.id})`); return startSession(user.id); },
  "GET auth/security": async ({ user, db }) => (await db((tx) => tx`select email, email_ok_at is not null as confirmed, two_step, cardinality(backup_codes) as backup_left from users where id = ${user.id}`))[0],

  "POST auth/confirm": async ({ user, db }) => {
    throttle(`confirm:${user.id}`, 3);
    const [me] = await db((tx) => tx`select email from users where id = ${user.id}`);
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    await sql`select token_add(${sha256(`${user.id}:${code}`)}, ${user.id}, 'confirm', 15)`;
    await sendEmail({ to: me.email, subject: `${code} is your MachineOS code`, text: `Your code is ${code}. It works for 15 minutes.\n\nIf you didn't ask for it, ignore this email.` });
    return { ok: true };
  },
  "POST auth/verify": async ({ request, user, db }) => {
    const b = await read(request, z.object({ code: z.string().regex(/^\d{6}$/) }));
    throttle(`verify:${user.id}`, 5);
    if (!(await sql`select token_end(${sha256(`${user.id}:${b.code}`)}) as ok`)[0].ok) throw new HttpError(400, "That code is wrong or has expired. Check the latest email.");
    await db((tx) => tx`update users set email_ok_at = now() where id = ${user.id}`);
    return { ok: true };
  },

  "POST auth/two-step/start": async ({ request, user, db }) => {
    const b = await read(request, z.object({ password: given }));
    await checkPassword(user, b.password);
    const secret = newSecret(), sealed = seal(secret.toString("base64"));
    const [me] = await db((tx) => tx`update users set totp = ${sealed}, totp_step = 0 where id = ${user.id} and not two_step returning email`);
    if (!me) throw new HttpError(409, "Two-step login is already on.");
    const key = base32(secret);
    return { key, qr: await QRCode.toDataURL(`otpauth://totp/${encodeURIComponent(`MachineOS:${me.email}`)}?secret=${key}&issuer=MachineOS`, { margin: 1, width: 220 }) };
  },
  "POST auth/two-step/on": async ({ request, user, db }) => {
    const b = await read(request, z.object({ code: z.string().max(20) }));
    throttle(`setup:${user.id}`, 5);
    const codes = newBackupCodes();
    await db(async (tx) => {
      if ((await tx`select two_step from users where id = ${user.id} for update`)[0].two_step) throw new HttpError(409, "Two-step login is already on.");
      if (!(await codeOk(tx, user.id, b.code))) throw new HttpError(422, "That code isn't right. Wait for a new one and try again.");
      await tx`update users set two_step = true, backup_codes = ${codes.map(sha256)} where id = ${user.id}`;
      await tx`select sessions_end(${user.id})`;
    });
    return startSession(user.id, { codes });
  },
  "POST auth/two-step/off": async ({ request, user, db }) => {
    const b = await read(request, z.object({ password: given }));
    await checkPassword(user, b.password);
    await db((tx) => tx`update users set two_step = false, totp = null, backup_codes = '{}' where id = ${user.id}`);
    return { ok: true };
  },

  "GET support": async ({ user, db }) => { only(user, "admin"); return (await db((tx) => tx`select help_get() as until`))[0]; },
  "POST support": async ({ user, db }) => { only(user, "admin"); await db((tx) => tx`select help_set(${user.id}, 24)`); return { ok: true }; },
  "DELETE support": async ({ user, db }) => { only(user, "admin"); await db((tx) => tx`select help_set(${user.id}, 0)`); return { ok: true }; },

  "GET team/invites": ({ user, db }) => { only(user, "admin"); return db((tx) => tx`select id, name, email, role, expires_at, expires_at < now() as expired from invites order by created_at desc`); },
  "POST team/invites": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ name, email, role }));
    throttle(`invites:${user.tenant_id}`, 20);
    if ((await sql`select 1 from login_lookup(${b.email})`).length) throw new HttpError(409, taken);
    const t = newToken();
    const [row] = await db(async (tx) => {
      if ((await tx`select count(*)::int as n from invites`)[0].n >= 100) throw new HttpError(409, "There are too many open invites. Cancel some first.");
      return tx`insert into invites ${tx({ ...b, tenant_id: user.tenant_id, token_hash: sha256(t), created_by: user.id, expires_at: new Date(Date.now() + 7 * DAY * 1000) })} returning id`;
    }).catch(orConflict("This person already has an invite."));
    return { id: row.id, ...await sendInvite(user, b, t) };
  },
  /** A new link. The old one stops working. */
  "POST team/invites/:id": async ({ id, user, db }) => {
    only(user, "admin");
    throttle(`invites:${user.tenant_id}`, 20);
    const t = newToken();
    const [row] = await db((tx) => tx`update invites set token_hash = ${sha256(t)}, expires_at = now() + interval '7 days' where id = ${id} returning name, email, role`);
    return sendInvite(user, must(row, "invite") as never, t);
  },
  "DELETE team/invites/:id": async ({ id, user, db }) => { only(user, "admin"); must((await db((tx) => tx`delete from invites where id = ${id} returning id`))[0], "invite"); return { ok: true }; },
};
