/** The first screen shows each person only what their role may see and do. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { company, day } from "./testing.ts";
const { sql } = await import("./db.ts");
let c: Awaited<ReturnType<typeof company>>, order = "", job = "";
const ok = async (who: string, method: string, path: string, body?: object) => { const r = await c.call(who, method, path, body); assert.equal(r.status, 200, `${method} ${path}: ${JSON.stringify(r.data)}`); return r.data; };
const kinds = (r: { todo: { kind: string }[] }) => r.todo.map((n) => n.kind);
before(async () => {
  c = await company("sales", "sales2", "service", "marketing", "accounts");
  const customer = (await ok("sales", "POST", "customers", { name: "Meera", phone: `9196${String(Date.now()).slice(-8)}` })).id;
  await ok("admin", "PATCH", `customers/${customer}/billing`, { address: "Surat", state_code: "24" });
  await ok("admin", "PUT", "business", { legal_name: "Works", address: "Ahmedabad", gstin: "24ABCDE1234F1Z5", state_code: "24", bank: "", terms: "", min_margin: 0 });
  const quote = (await ok("sales", "POST", "quotes", { customer_id: customer, export: false, notes: "", valid_until: day(10), terms: {}, lines: [{ product_id: null, name: "ST 100", hsn: "8452", qty: 2, price: 100000, gst_pct: 18, discount_pct: 0 }] })).id;
  assert.deepEqual((await ok("sales", "GET", "today")).sales.open.n, 0); // still a draft
  await ok("sales", "POST", `quotes/${quote}/status`, { status: "sent" });
  assert.deepEqual((await ok("sales", "GET", "today")).sales.open, { n: 1, total: 236000, ending: 0, waiting: [{ id: quote, number: "QT/" + (await ok("sales", "GET", "quotes"))[0].number.slice(3), total: 236000, valid_until: day(10), customer: "Meera" }] });
  await ok("sales", "POST", `quotes/${quote}/status`, { status: "accepted" });
  order = (await ok("sales", "GET", "orders"))[0].id;
  await ok("sales", "PATCH", `orders/${order}`, { promised_on: day(-1) });
  await ok("sales", "POST", `orders/${order}/jobs`, { line: 0, qty: 2, each: true, serial_from: "" });
  job = (await ok("sales", "GET", `orders/${order}`)).jobs[0].id;
  await ok("admin", "POST", `quotes/${quote}/invoice`, { due_days: 5 });
  await ok("admin", "POST", `quotes/${quote}/payments`, { amount: 36000, paid_on: day(0), method: "UPI", note: "" });
  await ok("admin", "POST", `quotes/${quote}/payments`, { amount: 50000, paid_on: day(-7), method: "Cash", note: "" });
});
after(() => sql.end());

it("adds up orders, money and sales for the admin", async () => {
  await ok("admin", "POST", `jobs/${job}/step`, { action: "problem", note: "No motor" });
  const r = await ok("admin", "GET", "today");
  assert.deepEqual([r.orders.stages, r.orders.next.map((o: { id: string; cards: number; done: number }) => [o.id, o.cards, o.done]), r.orders.steps], [[{ stage: "confirmed", n: 1, late: 1 }], [[order, 2, 0]], [{ name: "Cutting", n: 2 }]]);
  assert.deepEqual([r.money.days.length, r.money.days[13], r.money.days[6].amount, r.money.owed], [14, { day: day(0), amount: 36000 }, 50000, { late: 0, later: 150000, late_n: 0, n: 1 }]);
  assert.deepEqual([r.sales.month, r.sales.n, r.sales.before], [236000, 1, 0]);
  assert.deepEqual(kinds(r), ["job_problem", "order_late"]); // the most urgent first, and no news such as a payment
});
it("keeps each role to its own part", async () => {
  const [mine, other, service, marketing, accounts] = await Promise.all(["sales", "sales2", "service", "marketing", "accounts"].map((w) => ok(w, "GET", "today")));
  assert.deepEqual([mine.money, mine.orders.stages.length, kinds(mine)], [null, 1, ["job_problem", "order_late"]]);
  assert.deepEqual([other.orders.stages, other.orders.steps, other.sales.month, other.todo], [[], [], 0, []]);
  assert.deepEqual([service.orders, service.money, service.sales, service.machines], [null, null, null, []]);
  assert.deepEqual([marketing.orders, marketing.money, marketing.sales, marketing.machines], [null, null, null, null]);
  assert.deepEqual([accounts.sales, accounts.money.owed.later, accounts.orders.stages.length], [null, 150000, 1]);
  assert.equal((await c.call("nobody", "GET", "today")).status, 401);
});
it("lets only an admin look at another role's screen, and counts work finished today", async () => {
  assert.equal((await ok("sales", "GET", "today?view=admin")).money, null);
  assert.equal((await ok("admin", "GET", "today?view=sales")).money, null);
  const task = (await ok("service", "POST", "tasks", { title: "Visit" })).id;
  await ok("service", "PATCH", `tasks/${task}`, { stage: "done" });
  assert.deepEqual([(await ok("service", "GET", "today")).done, (await ok("admin", "GET", "today?view=service")).done, (await ok("sales", "GET", "today")).done], [1, 1, 0]);
});
