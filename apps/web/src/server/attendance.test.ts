/** Who may mark attendance, and what a mark may overwrite. Needs `npm run db`. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
const { attendanceRoutes } = await import("./attendance.ts");
const { sql, tenantDb } = await import("./db.ts");
type User = import("./access.ts").User;
type Row = { id: string; name: string; login: boolean; mark: string | null; overtime: number; present: number; half: number; absent: number };

const day = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const call = (user: User, route: string, body?: object, query = "", id = "") => attendanceRoutes[route]({ user, id, query: new URLSearchParams(query), db: (w) => tenantDb(user.tenant_id, w), request: new Request("http://x", { method: "POST", body: JSON.stringify(body ?? {}) }) });
const sheet = async (u: User, d = day(0)) => await call(u, "GET attendance", undefined, `day=${d}`) as Row[];
const refused = (status: number) => (e: unknown) => (e as { status: number }).status === status;
let boss: User, rival: User, ravi = "";
async function workspace(name: string) {
  const id = (await sql`select create_workspace(${name}, 'Boss', ${`${randomUUID()}@x.test`}, 'unused.unused') as id`)[0].id, t = randomUUID();
  await sql`select session_start(${t}, ${id})`;
  return (await sql<User[]>`select * from session_lookup(${t})`)[0];
}
before(async () => {
  boss = await workspace("Attend Co"); rival = await workspace("Rival Co");
  ravi = (await call(boss, "POST attendance/workers", { name: "Ravi", work: "Fitter" }) as Row).id;
});
after(() => sql.end());
const mark = (u: User, m: string | null, overtime = 0, d = day(0)) => call(u, "POST attendance", { worker_id: ravi, day: d, mark: m, overtime });

it("lists logins and workers once, however often it is opened", async () => {
  await Promise.all([sheet(boss), sheet(boss)]);
  assert.deepEqual((await sheet(boss)).map((r) => [r.name, r.login, r.mark]), [["Boss", true, null], ["Ravi", false, null]]);
});
it("changes and clears a mark, and marks only the rest", async () => {
  await mark(boss, "half", 2.5);
  assert.equal((await sheet(boss)).find((r) => r.id === ravi)!.overtime, 2.5);
  await mark(boss, "absent", 2.5);
  assert.deepEqual(await call(boss, "POST attendance/rest", { day: day(0) }), { marked: 1 });
  const [b, r] = await sheet(boss);
  assert.deepEqual([b.mark, r.mark, r.overtime], ["present", "absent", 0]);
  await mark(boss, null);
  assert.deepEqual(await call(boss, "POST attendance/rest", { day: day(0) }), { marked: 1 });
  const month = await call(boss, "GET attendance/month", undefined, `month=${day(0).slice(0, 7)}`) as Row[];
  assert.deepEqual(month.map((m) => [m.name, m.present, m.half, m.absent]), [["Boss", 1, 0, 0], ["Ravi", 1, 0, 0]]);
});
it("refuses other roles, other companies, future days and bad months", async () => {
  for (const role of ["sales", "service", "marketing"] as const) for (const route of Object.keys(attendanceRoutes)) await assert.rejects(call({ ...boss, role }, route), refused(403), `${role} ${route}`);
  const accounts: User = { ...boss, role: "accounts" };
  for (const route of Object.keys(attendanceRoutes).filter((r) => r !== "GET attendance/month")) await assert.rejects(call(accounts, route), refused(403), route);
  assert.equal((await call(accounts, "GET attendance/month", undefined, `month=${day(0).slice(0, 7)}`) as Row[]).length, 2);
  await assert.rejects(mark(rival, "present"), refused(404));
  assert.equal((await sheet(rival)).length, 1);
  await assert.rejects(mark(boss, "present", 0, day(1)), refused(422));
  await assert.rejects(call(boss, "POST attendance/rest", { day: day(1) }), refused(422));
  await assert.rejects(call(boss, "GET attendance/month", undefined, "month=2026-13"), refused(422));
});
it("keeps old marks after a worker leaves", async () => {
  await call(boss, "PATCH attendance/workers/:id", { name: "Ravi", work: "Fitter", active: false }, "", ravi);
  assert.equal((await sheet(boss)).length, 2);
  assert.equal((await sheet(boss, day(-40))).length, 1);
});
