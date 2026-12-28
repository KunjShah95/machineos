/** What the app does by itself. src/instrumentation.ts starts it with the server, or Vercel calls /api/cron; the database makes sure each company runs once a day. */
import type { User } from "./access.ts";
import { sql, tenantDb } from "./db.ts";
import { deliver } from "./deliver.ts";
import type { Ctx } from "./http.ts";
import { makeServiceTasks } from "./machines.ts";
import { sendDue, type Automation } from "./reminders.ts";
import { HttpError } from "./security.ts";

async function runFor(user: User, send: Parameters<typeof sendDue>[0]) {
  const db: Ctx["db"] = (work) => tenantDb(user.tenant_id, work);
  const [a] = await db((tx) => tx<Automation[]>`select kinds, lang, hour, gap_days, max_times, service_tasks from automations`);
  let result = { sent: 0, failed: 0, problem: "" };
  try {
    if (a.service_tasks && user.parts.includes("service")) await db((tx) => makeServiceTasks(tx, user));
    result = await sendDue(send, { ...user, auto: true }, db, a);
  } catch (e) {
    result.problem = e instanceof HttpError ? e.message : "Something went wrong on our side. It runs again tomorrow.";
    if (!(e instanceof HttpError)) { console.error("Daily run failed:", e); await sql`select error_add('daily run', ${user.tenant_id}, ${String(e).split("\n")[0]})`.catch(() => {}); }
  }
  await db((tx) => tx`update automations set last_at = now(), last_sent = ${result.sent}, last_failed = ${result.failed}, last_problem = ${result.problem}`);
}
/** Runs every company that is due. A crash halfway leaves the rest of that company for the next day, never a second message. */
export async function tick(at = new Date(), send: Parameters<typeof sendDue>[0] = deliver, until = Infinity) {
  while (Date.now() < until) {
    const [user] = await sql<User[]>`select * from automation_claim(${at})`;
    if (!user) return;
    await runFor(user, send).catch((e) => console.error("Daily run not saved:", e));
  }
}
const store = globalThis as unknown as { machineosJobs?: NodeJS.Timeout };
export function start() {
  let busy = false;
  clearInterval(store.machineosJobs); // a reload in development would otherwise leave the old timer running
  store.machineosJobs = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await tick(); } catch (e) { console.error("Daily runs could not start:", e); } finally { busy = false; }
  }, 5 * 60_000);
  store.machineosJobs.unref();
}
