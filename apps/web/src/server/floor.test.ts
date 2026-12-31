/** Job cards, workers with a PIN, and loading by scanning. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { company, day } from "./testing.ts";
const { sql } = await import("./db.ts"), { mayFinish, mayStart, serials } = await import("../lib/jobs.ts");
let c: Awaited<ReturnType<typeof company>>, customer = "", product = "", steel = "", pin = "";
type Row = Record<string, never>;
const ok = async (who: string, method: string, path: string, body?: object) => { const r = await c.call(who, method, path, body); assert.equal(r.status, 200, `${method} ${path}: ${JSON.stringify(r.data)}`); return r.data; };
const fails = async (status: number, who: string, method: string, path: string, body?: object, says?: RegExp) => { const r = await c.call(who, method, path, body); assert.equal(r.status, status, `${method} ${path}: ${JSON.stringify(r.data)}`); if (says) assert.match(r.data.message, says); };
async function order(qty = 2, terms = {}) {
  const q = (await ok("sales", "POST", "quotes", { customer_id: customer, export: false, notes: "", valid_until: day(10), terms, lines: [{ product_id: product, name: "ST 100", hsn: "8452", qty, price: 100000, gst_pct: 18, discount_pct: 0 }] })).id;
  for (const status of ["sent", "accepted"]) await ok("sales", "POST", `quotes/${q}/status`, { status });
  return { q, id: (await ok("sales", "GET", "orders")).find((o: Row) => o.quote_id === q).id as string };
}
const token = async (id: string) => (await c.db((tx) => tx`select token from jobs where id = ${id}`))[0].token as string;
const cards = async (id: string) => (await ok("sales", "GET", `orders/${id}`)).jobs as { id: string; serial: string; done_at: string | null }[];
const finish = async (job: string, who = "admin") => { const n = (await ok(who, "GET", `jobs/${job}`)).steps.length; for (let step = 0; step < n; step++) for (const action of ["start", "finish"]) await ok(who, "POST", `jobs/${job}/step`, { action, step }); };
const have = async (id: string) => (await ok("admin", "GET", "stock/products")).find((p: Row) => p.id === id).have;
before(async () => {
  c = await company("sales", "sales2", "service", "marketing");
  customer = (await ok("sales", "POST", "customers", { name: "Meera", phone: `9197${String(Date.now()).slice(-8)}` })).id;
  await ok("admin", "POST", "products", [{ name: "ST 100", hsn: "8452", price: 100000, cost: 50000, gst_pct: 18, unit: "Nos" }]);
  product = (await ok("admin", "GET", "products"))[0].id;
  await ok("admin", "POST", "stock/materials", [{ name: "Steel", unit: "kg", min_level: 0, supplier: "", supplier_phone: "", have: 1000 }]);
  steel = (await ok("admin", "GET", "stock"))[0].id;
  await ok("admin", "PUT", `stock/recipes/${product}`, [{ material_id: steel, qty: 10 }]);
  await ok("admin", "PUT", "jobs/steps", ["Cutting", "Assembly", "Testing"]);
  pin = (await ok("admin", "POST", "jobs/workers", { name: "Ramesh", work: "Fitter" })).pin;
});
after(() => sql.end());

it("knows which step may be done now, and counts serial numbers up", () => {
  const s = (started: boolean, finished: boolean) => ({ position: 0, name: "", started, finished, bad: 0 });
  assert.ok(mayStart([s(false, false)], 0) && !mayStart([s(false, false), s(false, false)], 1) && mayStart([s(true, false), s(false, false)], 1));
  assert.ok(!mayFinish([s(true, false), s(true, false)], 1) && mayFinish([s(true, true), s(true, false)], 1));
  assert.deepEqual(serials("SS-0998", 3), ["SS-0998", "SS-0999", "SS-1000"]);
  assert.deepEqual([serials("AB", 2), serials("AB", 1)], [["AB-1", "AB-2"], ["AB"]]);
});
it("runs an order from cards to the truck", async () => {
  const o = await order(2, { warranty_months: 12 });
  await fails(422, "sales", "POST", `orders/${o.id}/jobs`, { line: 0, qty: 3, each: true, serial_from: "" });
  await fails(404, "sales2", "POST", `orders/${o.id}/jobs`, { line: 0, qty: 1, each: true, serial_from: "" });
  assert.equal((await ok("sales", "POST", `orders/${o.id}/jobs`, { line: 0, qty: 2, each: true, serial_from: "SS-101" })).made, 2);
  await fails(422, "sales", "POST", `orders/${o.id}/jobs`, { line: 0, qty: 1, each: true, serial_from: "" }); // every piece has a card
  await fails(409, "sales", "POST", `quotes/${o.q}/status`, { status: "sent" }, /job cards/);
  const [one, two] = await cards(o.id), t = await token(one.id);
  const step = (x: object) => c.call("nobody", "POST", "public/job", { t, pin, ...x });
  const seen = await ok("nobody", "GET", `public/job?t=${t}`);
  assert.deepEqual([seen.serial, seen.steps.length, "customer" in seen, JSON.stringify(seen).includes("Meera")], ["SS-101", 3, false, false]);
  assert.equal((await step({ action: "start", step: 0, pin: pin === "1111" ? "2222" : "1111" })).status, 403);
  assert.equal((await step({ action: "undo", step: 0 })).status, 422);
  assert.equal((await step({ action: "start", step: 2 })).status, 409);
  const first = await step({ action: "start", step: 0 });
  assert.deepEqual([first.status, first.data.worker, first.data.job.steps[0].started], [200, "Ramesh", true]);
  const now = await ok("sales", "GET", `orders/${o.id}`);
  assert.deepEqual([now.stage, now.events[0].note.startsWith("Job card QT/")], ["making", true]);
  assert.equal((await ok("admin", "GET", "stock"))[0].have, 980); // both machines' steel, once
  assert.equal((await step({ action: "problem", note: "Motor is missing" })).status, 200);
  assert.ok((await ok("admin", "GET", "notices")).items.some((n: Row) => n.kind === "job_problem" && n.id === one.id));

  const load = (await ok("admin", "POST", `orders/${o.id}/dispatches`)).id;
  assert.equal((await ok("admin", "POST", `orders/${o.id}/dispatches`)).id, load); // joins the same load
  await fails(409, "admin", "POST", `dispatches/${load}/scan`, { code: `https://x.test/job?t=${t}` }, /Not finished/);
  await ok("admin", "POST", `jobs/${one.id}/step`, { action: "finish", step: 0 });
  for (const [action, n] of [["start", 1], ["finish", 1], ["start", 2]] as const) await ok("admin", "POST", `jobs/${one.id}/step`, { action, step: n });
  assert.equal((await step({ action: "finish", step: 2 })).status, 200);
  assert.equal((await ok("sales", "GET", `orders/${o.id}`)).stage, "making"); // the second is not done
  await finish(two.id);
  assert.equal((await ok("sales", "GET", `orders/${o.id}`)).stage, "ready");
  await fails(409, "admin", "POST", `jobs/${two.id}/step`, { action: "undo", step: 2 });

  // The machine's own code works as well as the card's.
  const machine = (await ok("admin", "GET", "machines?q=SS-101"))[0], code = (await ok("admin", "GET", `machines/${machine.id}`)).link;
  assert.equal(machine.customer_id, customer);
  const other = await order(1), wrong = (await ok("admin", "POST", `orders/${other.id}/dispatches`)).id;
  await fails(409, "admin", "POST", `dispatches/${wrong}/scan`, { code }, /Wrong order/);
  await fails(409, "admin", "POST", `dispatches/${wrong}/out`, {}, /Nothing is loaded/);
  assert.deepEqual(await ok("admin", "POST", `dispatches/${load}/scan`, { code }), { name: "ST 100", serial: "SS-101", left: 1 });
  await fails(409, "admin", "POST", `dispatches/${load}/scan`, { code: t }, /already loaded/);
  await fails(422, "admin", "POST", `dispatches/${load}/out`, { eway_no: "12" });
  const part = await ok("admin", "POST", `dispatches/${load}/out`, { vehicle_no: "gj01ab1234", transporter: "VRL" });
  assert.deepEqual([part.all, (await ok("sales", "GET", `orders/${o.id}`)).stage], [false, "ready"]);
  await fails(409, "admin", "POST", `dispatches/${load}/scan`, { code: "SS-102" }, /already left/);
  const rest = (await ok("admin", "POST", `orders/${o.id}/dispatches`)).id;
  const twice = await Promise.all([1, 2].map(() => c.call("admin", "POST", `dispatches/${rest}/scan`, { code: "ss-102" })));
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await ok("admin", "POST", `dispatches/${rest}/out`, { transporter: "VRL", lr_no: "LR9" })).all, true);
  const done = await ok("sales", "GET", `orders/${o.id}`);
  assert.deepEqual([done.stage, done.transporter, done.lr_no, done.loads.length], ["dispatched", "VRL", "LR9", 2]);
  const pdf = await c.call("admin", "GET", `dispatches/${rest}/pdf`);
  assert.equal(Buffer.from(pdf.data).subarray(0, 4).toString(), "%PDF");
  await ok("sales", "POST", `orders/${o.id}/stage`, { stage: "installed", was: "dispatched", tell: false });
  const put = await ok("admin", "GET", `machines/${machine.id}`);
  assert.equal(put.installed_on, day(0));
  assert.ok(put.warranty_until > day(360) && put.warranty_until < day(370));
});
it("treats an order as one batch, with one run of card numbers for all its machines", async () => {
  const line = (name: string, qty: number) => ({ product_id: null, name, hsn: "8452", qty, price: 100000, gst_pct: 18, discount_pct: 0 });
  const q = await ok("sales", "POST", "quotes", { customer_id: customer, export: false, notes: "", valid_until: day(10), lines: [line("ST 502 HD", 2), line("ST 602 HR", 1)] });
  for (const status of ["sent", "accepted"]) await ok("sales", "POST", `quotes/${q.id}/status`, { status });
  const o = (await ok("sales", "GET", "orders")).find((x: Row) => x.quote_id === q.id), add = (n: number, qty: number, serial_from: string) => ok("sales", "POST", `orders/${o.id}/jobs`, { line: n, qty, each: true, serial_from });
  await add(0, 2, "BT-01"); await add(1, 1, "BT-09");
  const cards = async () => (await ok("sales", "GET", `orders/${o.id}`)).jobs as { id: string; number: string; line: number }[];
  assert.deepEqual((await cards()).map((j) => [j.number, j.line]), [[`${o.number}/001`, 0], [`${o.number}/002`, 0], [`${o.number}/003`, 1]]);
  await ok("admin", "POST", `jobs/${(await cards())[2].id}/cancel`);
  await add(1, 1, "BT-10");
  assert.deepEqual((await cards()).map((j) => j.number.slice(-3)), ["001", "002", "004"]);
  const m = await ok("admin", "POST", "machines", { serial: "BT-77", model: "ST 602 HR", customer_id: customer, quote_id: q.id });
  assert.deepEqual((await ok("admin", "GET", `machines?q=${o.number}`)).map((x: Row) => [x.id, x.batch]), [[m.id, o.number]]);
});
it("makes goods for stock, and sends them from stock", async () => {
  const job = (await ok("sales", "POST", "jobs", { product_id: product, qty: 10, each: false, serial_from: "" })).id;
  const steel0 = (await ok("admin", "GET", "stock"))[0];
  await ok("admin", "POST", `jobs/${job}/step`, { action: "start", step: 0 });
  const steel1 = (await ok("admin", "GET", "stock"))[0];
  assert.deepEqual([steel0.have - steel1.have, steel0.need - steel1.need], [100, 100]); // planned, then used
  await ok("admin", "POST", `jobs/${job}/step`, { action: "undo", step: 0 });
  await ok("admin", "POST", `jobs/${job}/step`, { action: "start", step: 0 });
  assert.equal((await ok("admin", "GET", "stock"))[0].have, steel1.have); // not twice
  await fails(422, "admin", "POST", `jobs/${job}/step`, { action: "finish", step: 0, bad: 11 });
  await ok("admin", "POST", `jobs/${job}/step`, { action: "finish", step: 0, bad: 2, note: "Cracked" });
  for (const [action, n] of [["start", 1], ["finish", 1], ["start", 2], ["finish", 2]] as const) await ok("admin", "POST", `jobs/${job}/step`, { action, step: n });
  assert.equal(await have(product), 8);
  const o = await order(3), load = (await ok("admin", "POST", `orders/${o.id}/dispatches`)).id;
  await fails(409, "admin", "POST", `dispatches/${load}/items`, { line: 0, qty: 4 });
  await ok("admin", "POST", `dispatches/${load}/items`, { line: 0, qty: 3 });
  const before = (await ok("admin", "GET", "stock"))[0].have;
  await ok("admin", "POST", `dispatches/${load}/out`, {});
  assert.deepEqual([await have(product), (await ok("admin", "GET", "stock"))[0].have], [5, before]); // finished goods leave, steel doesn't leave again
  const big = await order(9), more = (await ok("admin", "POST", `orders/${big.id}/dispatches`)).id;
  await ok("admin", "POST", `dispatches/${more}/items`, { line: 0, qty: 9 });
  await fails(409, "admin", "POST", `dispatches/${more}/out`, {}, /Only 5/);
});
it("keeps cards private to the company, and PINs to the admin", async () => {
  const other = await company();
  const job = (await ok("sales", "POST", "jobs", { product_id: product, qty: 1, each: true, serial_from: "" })).id;
  assert.equal((await other.call("admin", "GET", `jobs/${job}`)).status, 404);
  assert.equal((await other.call("admin", "GET", `scan?code=${await token(job)}`)).status, 404);
  assert.deepEqual(await ok("service", "GET", `scan?code=${encodeURIComponent(`http://x/job?t=${await token(job)}`)}`), { kind: "job", id: job });
  for (const who of ["sales", "service"]) await fails(403, who, "GET", "jobs/workers");
  await fails(403, "marketing", "GET", "jobs");
  await fails(403, "service", "POST", "jobs", { product_id: product, qty: 1, each: true });
  const worker = (await ok("admin", "GET", "jobs/workers")).find((w: Row) => w.name === "Ramesh");
  const fresh = (await ok("admin", "POST", `jobs/workers/${worker.id}/pin`)).pin;
  assert.equal((await c.call("nobody", "POST", "public/job", { t: await token(job), pin, action: "start", step: 0 })).status, 403); // the old PIN stopped
  assert.equal((await c.call("nobody", "POST", "public/job", { t: await token(job), pin: fresh, action: "start", step: 0 })).status, 200);
  await fails(403, "sales", "POST", `jobs/${job}/cancel`); // work has started
  await ok("admin", "POST", `jobs/${job}/cancel`);
  assert.equal((await c.call("nobody", "GET", `public/job?t=${await token(job)}`)).status, 404);
  const sheet = await c.call("admin", "GET", `jobs/${job}/pdf`);
  assert.equal(sheet.status, 404);
});
