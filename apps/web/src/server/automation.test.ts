/** The daily run: who it messages, and above all who it must not. Meta is faked. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { company, day } from "./testing.ts";
const { sql } = await import("./db.ts"), { seal } = await import("./security.ts"), { tick } = await import("./jobs.ts"), { templateName } = await import("../lib/reminders.ts");
type Send = NonNullable<Parameters<typeof tick>[1]>;
let c: Awaited<ReturnType<typeof company>>;
const realFetch = globalThis.fetch, sent: { customer: string; body: string; by: unknown }[] = [];
let fail = "", approved = ["payment_due", "payment_late", "quote_followup", "quote_expiring"];
const send: Send = async (x, kind, body) => {
  sent.push({ customer: x.id, body, by: x.user.auto });
  if (x.id === fail) { const { HttpError } = await import("./security.ts"); throw new HttpError(502, "WhatsApp said: no"); }
  await x.db((tx) => tx`insert into messages ${tx({ tenant_id: x.user.tenant_id, customer_id: x.id, direction: "out", kind, body, status: "sent" })}`);
  return { id: "x" };
};
const at = (n: number, hour = 11) => new Date(`${day(n)}T${String(hour).padStart(2, "0")}:00:00+05:30`);
const setup = { kinds: ["payment_late", "quote_followup"], lang: "en", hour: 10, gap_days: 3, max_times: 2, service_tasks: false };
const who: Record<string, string> = {};
let n = 0;
/** Other test companies share this database, so only this company's messages count. */
const go = async (when: Date) => { sent.length = 0; await tick(when, send); return sent.map((s) => Object.keys(who).find((k) => who[k] === s.customer)!).filter(Boolean).sort(); };
const age = (days: number) => c.db((tx) => tx`update messages set at = at - make_interval(days => ${days}) where direction = 'out'`);

before(async () => {
  c = await company("sales");
  globalThis.fetch = (async () => Response.json({ data: approved.map((k) => ({ id: k, name: templateName(k as never), language: "en", status: "APPROVED", category: "UTILITY" })) })) as typeof fetch;
  await c.db(async (tx) => {
    const tenant_id = c.tenant, base = { tenant_id, created_by: c.ids.admin, lines: tx.json([]), taxable: 1000, gst: 0, total: 1000, cost: 0, needs_approval: false, valid_until: day(20) };
    const person = async (name: string, more = {}) => { who[name] = (await tx`insert into customers ${tx({ tenant_id, name, phone: `91${Date.now()}${n++}`, ...more })} returning id`)[0].id; };
    const quote = async (name: string, status: string) => (await tx`insert into quotes ${tx({ ...base, number: `QT/26-27/${1000 + n++}`, customer_id: who[name], status, created_at: new Date(Date.now() - 5 * 864e5) })} returning id`)[0].id;
    const late = async (name: string) => tx`insert into invoices ${tx({ tenant_id, number: `INV/26-27/${1000 + n++}`, quote_id: await quote(name, "accepted"), customer_id: who[name], mode: "intra", seller: tx.json({}), buyer: tx.json({}), lines: tx.json([]), taxable: 1000, gst: 0, total: 1000, issued_on: day(-40), due_on: day(-5) })}`;
    await person("late"); await late("late"); await late("late");       // two bills, still one message
    await person("private", { auto_off: true }); await late("private"); // only a person may write to them
    await person("nophone", { phone: null }); await late("nophone");
    await person("stranger"); await quote("stranger", "sent");          // never wrote to us, so no offers
    await person("asked", { last_inbound_at: new Date() }); await quote("asked", "sent");
    await person("stopped", { last_inbound_at: new Date() }); await quote("stopped", "sent");
    await tx`insert into messages ${tx({ tenant_id, customer_id: who.stopped, direction: "in", kind: "text", body: "STOP", status: "received" })}`;
    await tx`insert into wa_accounts ${tx({ tenant_id, phone_number_id: `7${Date.now()}`, waba_id: "12345", display_phone: "", verified_name: "", token_enc: seal("t") })}`;
  });
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

it("does nothing until an admin turns it on", async () => {
  assert.deepEqual(await go(at(0)), []);
  assert.equal((await c.call("sales", "PUT", "automation", setup)).status, 403);
  assert.equal((await c.call("admin", "PUT", "automation", { ...setup, kinds: ["order_update"] })).status, 422);
  assert.equal((await c.call("admin", "PUT", "automation", setup)).status, 200);
});
it("messages each right person once, after the chosen hour, once a day", async () => {
  assert.deepEqual(await go(at(0, 9)), []);
  assert.deepEqual(await go(at(0, 21)), []);
  const both = await Promise.all([tick(at(0), send), tick(at(0), send)]); // two servers at once
  assert.equal(both.length, 2);
  assert.deepEqual(sent.map((s) => Object.keys(who).find((k) => who[k] === s.customer)).filter(Boolean).sort(), ["asked", "late"]);
  assert.ok(sent.every((s) => s.by === true));
  assert.deepEqual(await go(at(0, 15)), []);
  const a = (await c.call("admin", "GET", "automation")).data;
  assert.deepEqual([a.last_sent, a.last_failed, a.last_problem], [2, 0, ""]);
});
it("waits between messages, then stops for good", async () => {
  await age(1); // yesterday's message
  // The second bill of the same customer is a different reminder, so it goes out. The first one waits.
  assert.deepEqual(await go(at(1)), ["late"]);
  await age(4);
  assert.deepEqual(await go(at(2)), ["asked", "late"]);
  await age(4);
  assert.deepEqual(await go(at(3)), ["late"]); // "asked" has had 2; the second bill has had 1
  await age(4);
  assert.deepEqual(await go(at(4)), []);
});
it("reports a failure and an unapproved template, and keeps going", async () => {
  await c.call("admin", "PUT", "automation", { ...setup, max_times: 9 });
  await age(4);
  fail = who.late; approved = ["payment_late"];
  assert.deepEqual(await go(at(5)), ["late"]);
  const a = (await c.call("admin", "GET", "automation")).data;
  assert.deepEqual([a.last_sent, a.last_failed, a.last_problem], [0, 1, "WhatsApp said: no"]);
});
it("lets a person keep one customer out", async () => {
  fail = ""; approved = ["payment_late"];
  assert.equal((await c.call("admin", "PUT", `reminders/${who.late}/automatic`, { on: false })).status, 200);
  assert.deepEqual(await go(at(6)), []);
  assert.equal((await c.call("admin", "PUT", "setup", { kind: "trader", parts: ["quotes", "money"] })).status, 200);
  await c.call("admin", "PUT", "setup", { kind: "trader", parts: ["quotes", "money", "reminders"] });
});
it("stops when the part is switched off", async () => {
  await c.call("admin", "PUT", "setup", { kind: "trader", parts: ["quotes", "money", "reminders"] });
  assert.equal((await c.call("admin", "PUT", `reminders/${who.late}/automatic`, { on: true })).status, 200);
  await c.call("admin", "PUT", "setup", { kind: "trader", parts: ["quotes", "money"] });
  assert.deepEqual(await go(at(7)), []);
});
it("starts no new company once its time is up, so the next hour can", async () => {
  await c.call("admin", "PUT", "automation", { kinds: ["payment_late"], lang: "en", hour: 8, gap_days: 1, max_times: 3, service_tasks: false });
  const last = async () => (await c.db((tx) => tx`select last_day::text from automations`))[0].last_day;
  const before = await last();
  await tick(new Date(`${day(40)}T11:00:00+05:30`), async () => ({ id: "x" }), Date.now() - 1);
  assert.equal(await last(), before);
});
