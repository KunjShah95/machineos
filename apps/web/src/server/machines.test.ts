/** The machine register, the public page behind the code, and service dates. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { company, day } from "./testing.ts";
const { sql } = await import("./db.ts"), { tick } = await import("./jobs.ts");
let c: Awaited<ReturnType<typeof company>>, customer = "", machine = "", token = "";
const phone = `9197${String(Date.now()).slice(-8)}`;
const ask = (x = {}) => ({ t: token, name: "Farida", phone: "98250 12345", problem: "Lower thread keeps breaking", ...x });
before(async () => {
  c = await company("sales", "service");
  customer = (await c.call("admin", "POST", "customers", { name: "Khan Bags Private", phone })).data.id;
});
after(() => sql.end());

it("registers machines and imports old ones without doubling", async () => {
  machine = (await c.call("admin", "POST", "machines", { serial: "GE-1", model: "ST 100", customer_id: customer, installed_on: day(-100), warranty_until: day(265), service_months: 3, next_service_on: day(5) })).data.id;
  assert.equal((await c.call("admin", "POST", "machines", { serial: "GE-1", model: "X" })).status, 409);
  const rows = [{ serial: "GE-1", model: "ST 100", phone: "" }, { serial: "GE-2", model: "ST 200", phone }, { serial: "GE-3", model: "ST 200", phone: "9000000000" }];
  assert.deepEqual((await c.call("admin", "POST", "machines/import", rows)).data, { added: 2, skipped: 1, unmatched: 1 });
  token = new URL((await c.call("admin", "GET", `machines/${machine}`)).data.link).searchParams.get("t")!;
  assert.equal((await c.call("service", "GET", `machines/${machine}`)).status, 404); // no job there yet
  assert.equal(Buffer.from((await c.call("admin", "GET", `machines/${machine}/qr`)).data).subarray(1, 4).toString(), "PNG");
});
it("shows the public page without the customer's name", async () => {
  const { data } = await c.call("nobody", "GET", `public/machine?t=${token}`);
  assert.deepEqual([data.model, data.serial, data.warranty_until, data.serviced], ["ST 100", "GE-1", day(265), []]);
  assert.ok(!/Khan|created|customer/.test(JSON.stringify(data)));
});
it("turns a scan into a job for the only service person, and limits it", async () => {
  assert.equal((await c.call("nobody", "POST", "public/machine", ask({ phone: "12" }))).status, 422);
  assert.equal((await c.call("nobody", "POST", "public/machine", ask({ t: "0".repeat(64) }))).status, 404);
  assert.equal((await c.call("nobody", "POST", "public/machine", ask({ website: "spam" }))).status, 200);
  assert.equal((await c.call("admin", "GET", "tasks")).data.length, 0);
  const form = new FormData();
  form.set("data", JSON.stringify(ask()));
  form.set("file", new File([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(50)])], "a.jpg", { type: "image/jpeg" }));
  assert.equal((await c.call("nobody", "POST", "public/machine", form)).status, 200);
  const [job] = (await c.call("service", "GET", "tasks")).data;
  assert.deepEqual([job.title, job.priority, job.customer, job.files.length], ["Service request: ST 100, GE-1", "high", "Khan Bags Private", 1]);
  assert.match(job.body, /Farida, \+919825012345/);
  assert.equal((await c.call("service", "GET", `machines/${machine}`)).data.history.length, 1);
  const bad = new FormData();
  bad.set("data", JSON.stringify(ask())); bad.set("file", new File(["%PDF-1"], "a.pdf", { type: "application/pdf" }));
  assert.equal((await c.call("nobody", "POST", "public/machine", bad)).status, 415);
  const { handle } = await import("./routes.ts");
  for (const headers of [{}, { "content-length": "99999999" }] as Record<string, string>[]) assert.equal((await handle(new Request("http://x/api/public/machine", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(ask()) }))).status, 413);
  const rest = await Promise.all(Array.from({ length: 7 }, () => c.call("nobody", "POST", "public/machine", ask())));
  assert.equal(rest.filter((r) => r.status === 200).length, 4); // 5 a day, one already used
});
it("makes one task before a service date, and sets the next date when done", async () => {
  await c.call("admin", "PUT", "automation", { kinds: [], lang: "en", hour: 8, gap_days: 3, max_times: 3, service_tasks: true });
  const due = async () => (await c.call("admin", "GET", "tasks")).data.filter((t: { title: string }) => t.title.startsWith("Service due"));
  for (const n of [0, 1]) await tick(new Date(`${day(n)}T11:00:00+05:30`), async () => ({ id: "x" }));
  assert.deepEqual((await due()).map((t: { due_on: string }) => t.due_on), [day(5)]);
  const next = (await c.call("service", "POST", `machines/${machine}/serviced`)).data.next_service_on;
  assert.ok(next > day(80) && next < day(95));
  assert.equal((await due())[0].stage, "done");
  assert.deepEqual((await c.call("nobody", "GET", `public/machine?t=${token}`)).data.serviced, [day(0)]);
});
it("lets sample customers go even when a machine was added for one", async () => {
  await c.call("admin", "POST", "setup/sample");
  const [{ id }] = await c.db((tx) => tx`select id from customers where sample limit 1`);
  const made = (await c.call("admin", "POST", "machines", { serial: "GE-S", model: "X", customer_id: id })).data.id;
  assert.equal((await c.call("admin", "DELETE", "setup/sample")).status, 200);
  assert.equal((await c.call("admin", "GET", `machines/${made}`)).data.customer, null);
});
it("keeps a sample product that already has a job card", async () => {
  await c.call("admin", "POST", "setup/sample");
  const names = async () => (await c.call("admin", "GET", "products")).data.map((p: { name: string }) => p.name).filter((n: string) => n.endsWith("(sample)"));
  const [{ id }] = await c.db((tx) => tx`select id from products where name = 'Machine (sample)'`);
  assert.equal((await c.call("admin", "POST", "jobs", { product_id: id, qty: 1, each: true, serial_from: "" })).status, 200);
  assert.equal((await c.call("admin", "DELETE", "setup/sample")).status, 200);
  assert.deepEqual(await names(), ["Machine (sample)"]);
});
it("closes the page when the machine or the part is switched off", async () => {
  await c.call("admin", "PATCH", `machines/${machine}`, { active: false });
  assert.equal((await c.call("nobody", "GET", `public/machine?t=${token}`)).status, 404);
  assert.equal((await c.call("nobody", "POST", "public/machine", ask())).status, 404);
});
