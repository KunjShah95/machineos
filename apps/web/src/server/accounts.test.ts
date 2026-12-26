/** Invites, email confirmation, password reset, two-step login and the activity log. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, it } from "node:test";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
process.env.EMAIL_DIR = await mkdtemp(path.join(tmpdir(), "mail-"));
process.env.RESEND_API_KEY = "";
process.env.ANSWER_AFTER_MS = "400";
const { handle, routeNames } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { codeAt, matchingStep } = await import("./totp.ts");
const { activities, unlogged } = await import("../lib/activity.ts");
const run = randomUUID().slice(0, 8), mail = (n: string) => `${n}-${run}@x.test`, pass = "long-enough-1";

async function call(method: string, route: string, cookie = "", body?: object) {
  const res = await handle(new Request(`http://x/api/${route}`, { method, headers: { cookie, ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body) }));
  return { status: res.status, data: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const login = (email: string, password = pass) => call("POST", "auth/login", "", { email, password });
async function lastEmail(to: string) {
  const dir = process.env.EMAIL_DIR!;
  const all = await Promise.all((await readdir(dir)).sort().map((f) => readFile(path.join(dir, f), "utf8")));
  return all.filter((m) => m.startsWith(`To: ${to}\n`)).at(-1) ?? "";
}
const tokenIn = (text: string) => /token=([\w-]+)/.exec(text)?.[1] ?? "";
let boss = "", other = "";
before(async () => {
  boss = (await call("POST", "auth/signup", "", { company: "Acc", name: "Boss", email: mail("boss"), password: pass })).cookie;
  other = (await call("POST", "auth/signup", "", { company: "Other", name: "Other", email: mail("other"), password: pass })).cookie;
});
after(async () => { await sql.end(); await rm(process.env.EMAIL_DIR!, { recursive: true, force: true }); });

it("makes the codes authenticator apps expect", () => {
  const secret = Buffer.from("12345678901234567890"); // RFC 6238 test values
  for (const [time, code] of [[59, "287082"], [1111111109, "081804"], [20000000000, "353130"]] as const) assert.equal(codeAt(secret, Math.floor(time / 30)), code);
  assert.equal(matchingStep(secret, "287082", 0, 59_000), 1);
  assert.equal(matchingStep(secret, "287082", 1, 59_000), 0);
  assert.equal(matchingStep(secret, "287082", 0, 159_000), 0);
});
it("logs every change or leaves it out on purpose", () => {
  assert.deepEqual(routeNames.filter((r) => !r.startsWith("GET ") && !(r in activities) && !unlogged.includes(r)), []);
});
it("invites a teammate with a link that works once", async () => {
  const to = { name: "Ina", email: mail("ina"), role: "sales" };
  const made = await call("POST", "team/invites", boss, to);
  assert.deepEqual([made.status, made.data.emailed], [200, true]);
  assert.equal((await call("POST", "team/invites", boss, to)).status, 409);
  assert.equal((await call("POST", "team/invites", boss, { ...to, email: mail("other") })).status, 409);
  assert.equal((await call("GET", "team/invites", other)).data.length, 0);
  assert.equal((await call("DELETE", `team/invites/${made.data.id}`, other)).status, 404);
  const first = tokenIn(await lastEmail(mail("ina")));
  assert.equal(tokenIn(made.data.url), first);
  const again = tokenIn((await call("POST", `team/invites/${made.data.id}`, boss)).data.url);
  assert.equal((await call("POST", "auth/invite/look", "", { token: first })).status, 400);
  assert.deepEqual((await call("POST", "auth/invite/look", "", { token: again })).data, { company: "Acc", email: mail("ina"), name: "Ina", role: "Sales" });
  const tries = await Promise.all([1, 2].map(() => call("POST", "auth/invite/accept", "", { token: again, name: "Ina K", password: pass, role: "admin" })));
  assert.deepEqual(tries.map((t) => t.status).sort(), [200, 400]);
  const me = await call("GET", "auth/me", tries.find((t) => t.status === 200)!.cookie);
  assert.deepEqual([me.data.name, me.data.role, me.data.company], ["Ina K", "sales", "Acc"]);
  assert.equal((await call("POST", "team/invites", tries.find((t) => t.status === 200)!.cookie, { ...to, email: mail("x") })).status, 403);
});
it("resets a password once, signs out everywhere, and doesn't reveal who has an account", async () => {
  const time = async (email: string) => { const t = performance.now(); const r = await call("POST", "auth/forgot-password", "", { email }); return { r, ms: performance.now() - t }; };
  const [known, unknown] = [await time(mail("ina")), await time(mail("nobody"))];
  assert.deepEqual([known.r.status, known.r.data], [unknown.r.status, unknown.r.data]);
  assert.ok(known.ms >= 390 && unknown.ms >= 390);
  assert.equal(await lastEmail(mail("nobody")), "");
  const token = tokenIn(await lastEmail(mail("ina"))), session = (await login(mail("ina"))).cookie;
  assert.equal((await call("POST", "auth/reset-password", "", { token, password: "short" })).status, 422);
  assert.equal((await call("POST", "auth/reset-password", "", { token, password: "brand-new-pass" })).status, 200);
  assert.equal((await call("POST", "auth/reset-password", "", { token, password: "brand-new-pass" })).status, 400);
  assert.equal((await call("GET", "auth/me", session)).status, 401);
  assert.equal((await login(mail("ina"))).status, 401);
  assert.equal((await login(mail("ina"), "brand-new-pass")).status, 200);
});
it("confirms an email with the latest code only", async () => {
  await call("POST", "auth/confirm", boss);
  const old = /(\d{6}) is your/.exec(await lastEmail(mail("boss")))![1];
  assert.equal((await call("POST", "auth/verify", other, { code: old })).status, 400);
  assert.equal((await call("GET", "auth/security", boss)).data.confirmed, false);
  assert.equal((await call("POST", "auth/verify", boss, { code: old })).status, 200);
  assert.equal((await call("GET", "auth/security", boss)).data.confirmed, true);
});
it("asks for a second step, never takes a code twice, and accepts a backup code once", async () => {
  assert.equal((await call("POST", "auth/two-step/start", boss, { password: "wrong" })).status, 422);
  const { key } = (await call("POST", "auth/two-step/start", boss, { password: pass })).data as { key: string };
  const bits = [...key].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))), step = Math.floor(Date.now() / 30_000);
  assert.equal((await call("POST", "auth/two-step/on", boss, { code: "000000" })).status, 422);
  const second = (await login(mail("boss"))).cookie;
  const on = await call("POST", "auth/two-step/on", boss, { code: codeAt(secret, step) });
  assert.equal(on.data.codes.length, 8);
  boss = on.cookie;
  assert.equal((await call("GET", "auth/me", second)).status, 401);
  const half = await login(mail("boss"));
  assert.deepEqual([half.status, half.cookie, typeof half.data.ticket], [200, "", "string"]);
  const enter = (code: string, ticket = half.data.ticket) => call("POST", "auth/login/code", "", { ticket, code });
  assert.equal((await enter(codeAt(secret, step))).status, 401);
  const next = await enter(codeAt(secret, step + 1));
  assert.equal((await call("GET", "auth/me", next.cookie)).status, 200);
  assert.equal((await enter(codeAt(secret, step + 1))).status, 400);
  const ticket = async () => (await login(mail("boss"))).data.ticket;
  assert.equal((await enter(on.data.codes[0].toUpperCase(), await ticket())).status, 200);
  assert.equal((await enter(on.data.codes[0], await ticket())).status, 401);
  const [stored] = await tenantDb((await call("GET", "auth/me", boss)).data.tenant_id, (tx) => tx`select totp, backup_codes from users where email = ${mail("boss")}`);
  assert.ok(!stored.totp.includes(secret.toString("base64")) && !stored.backup_codes.includes(on.data.codes[1]));
});
it("lets an admin switch off a teammate's second step, but not their own without the password", async () => {
  const team = (await call("GET", "team", boss)).data as { id: string; name: string; two_step: boolean }[];
  const me = team.find((m) => m.name === "Boss")!, ina = team.find((m) => m.name === "Ina K")!;
  assert.equal(me.two_step, true);
  assert.equal((await call("PATCH", `team/${me.id}`, boss, { two_step: false })).status, 409);
  assert.equal((await call("PATCH", `team/${ina.id}`, boss, { two_step: false })).status, 200);
  assert.equal((await call("PATCH", `team/${ina.id}`, boss, { two_step: true })).status, 422);
  assert.equal((await call("POST", "auth/two-step/off", boss, { password: pass })).status, 200);
  assert.ok((await login(mail("boss"))).cookie);
});
it("records who changed what, without passwords, and only for that company's admin", async () => {
  const { id } = (await call("POST", "customers", boss, { name: "Meera" })).data;
  await call("PATCH", `customers/${id}`, boss, { notes: "private words" });
  await call("PATCH", `customers/${id}`, boss, { notes: "private words, more" });
  await call("PATCH", `customers/${id}`, boss, { stage: "won" });
  await call("PATCH", `customers/${id}`, boss, { stage: "lost" });
  assert.equal((await call("PATCH", `customers/${id}`, boss, { stage: "nonsense" })).status, 422);
  const task = (await call("POST", "tasks", boss, { title: "Call Meera" })).data.id;
  await call("DELETE", `tasks/${task}`, boss);
  type Row = { id: number; who: string; action: string; subject: string; details: { fields?: string[]; values?: object } };
  const log = (await call("GET", "activity", boss)).data as Row[];
  assert.deepEqual(log.slice(0, 6).map((a) => [a.action, a.subject, a.details]), [
    ["DELETE tasks/:id", "Call Meera", {}], ["POST tasks", "Call Meera", {}],
    ["PATCH customers/:id", "Meera", { fields: ["stage"], values: { stage: "lost" } }], ["PATCH customers/:id", "Meera", { fields: ["stage"], values: { stage: "won" } }],
    ["PATCH customers/:id", "Meera", { fields: ["notes"] }], ["POST customers", "Meera", {}],
  ]);
  const text = JSON.stringify(log);
  for (const secret of [pass, "brand-new-pass", "private words"]) assert.ok(!text.includes(secret));
  for (const action of ["POST auth/invite/accept", "POST auth/reset-password", "POST auth/two-step/on", "POST team/invites"]) assert.ok(log.some((a) => a.action === action), action);
  assert.deepEqual((await call("GET", `activity?before=${log[0].id}`, boss)).data[0].id, log[1].id);
  assert.equal((await call("GET", "activity", other)).data.length, 0);
  assert.equal((await call("GET", "activity", (await login(mail("ina"), "brand-new-pass")).cookie)).status, 403);
  const tenant = (await call("GET", "auth/me", boss)).data.tenant_id;
  await assert.rejects(tenantDb(tenant, (tx) => tx`delete from activity`), /permission denied/);
  await assert.rejects(tenantDb(tenant, (tx) => tx`update activity set subject = 'x'`), /permission denied/);
});
