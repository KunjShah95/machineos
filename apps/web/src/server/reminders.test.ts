/** Who gets reminded, about what, and when it must refuse. Needs `npm run db`. Meta is faked. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
const { reminderRoutes } = await import("./reminders.ts");
const { sql, tenantDb } = await import("./db.ts");
const { seal } = await import("./security.ts");
const { bodyProblem, creation, fill, langs, templates } = await import("../lib/reminders.ts");
type Ctx = import("./http.ts").Ctx; type User = import("./access.ts").User; type Kind = import("../lib/reminders.ts").Kind; type Lang = import("../lib/reminders.ts").Lang;

const run = randomUUID().slice(0, 8), realFetch = globalThis.fetch;
const day = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const sent: { customer: string; body: string; content: object }[] = [];
let boss: User, sales: User, accounts: User, mine = "", other = "", late = "", quote = "", hidden = "", existing: object[] = [];
const posts: { name: string; language: string }[] = [];
const routes = reminderRoutes(async (c, kind, body, _free, content) => {
  await new Promise((r) => setTimeout(r, 30));
  sent.push({ customer: c.id, body, content: await content({ phoneNumberId: "1", token: "t" }) });
  await c.db((tx) => tx`insert into messages ${tx({ tenant_id: c.user.tenant_id, customer_id: c.id, direction: "out", kind, body, status: "sent", sent_by: c.user.id })}`);
  return { id: "x" };
});
const call = (user: User, route: string, id = "", body?: object) => routes[route]({ user, id, query: new URLSearchParams(), db: (w) => tenantDb(user.tenant_id, w), request: new Request("http://x", { method: "POST", body: JSON.stringify(body ?? {}) }) } as Ctx) as Promise<never>;
const list = async (u: User) => (await call(u, "GET reminders") as { id: string; kind: Kind; amount: number }[]);
const refused = (status: number) => (e: unknown) => (e as { status: number }).status === status;

before(async () => {
  const id = (await sql`select create_workspace('Remind Co', 'Boss', ${`remind-${run}@x.test`}, 'unused.unused') as id`)[0].id;
  const t = randomUUID(); await sql`select session_start(${t}, ${id})`;
  boss = (await sql<User[]>`select * from session_lookup(${t})`)[0];
  const tenant_id = boss.tenant_id;
  globalThis.fetch = (async (_: string, init: RequestInit) => { if (init.method === "POST") posts.push(JSON.parse(String(init.body))); return posts.length === 1 && init.method === "POST" ? Response.json({ error: { message: "no" } }, { status: 400 }) : Response.json({ data: existing, id: "1" }); }) as typeof fetch;
  await tenantDb(tenant_id, async (tx) => {
    const hire = async (role: User["role"]) => ({ ...boss, role, id: (await tx`insert into users ${tx({ tenant_id, name: role, role, email: `${role}r-${run}@x.test`, password_hash: "unused.unused" })} returning id`)[0].id });
    sales = await hire("sales"); accounts = await hire("accounts");
    const person = async (name: string, owner_id: string) => (await tx`insert into customers ${tx({ tenant_id, name, owner_id, phone: String(Date.now()) + name.length })} returning id`)[0].id;
    mine = await person("Meera\nPatel", sales.id); other = await person("Someone", boss.id);
    const q = async (customer_id: string, number: string, status: string, valid: number) => (await tx`insert into quotes ${tx({ tenant_id, number, customer_id, created_by: boss.id, status, lines: tx.json([]), taxable: 100000, gst: 0, total: 100000, cost: 0, needs_approval: false, valid_until: day(valid), created_at: new Date(Date.now() - 5 * 864e5) })} returning id`)[0].id;
    quote = await q(mine, "QT/1", "sent", 10); hidden = await q(other, "QT/2", "sent", 2); await q(mine, "QT/3", "sent", -1); await q(mine, "QT/4", "draft", 9);
    const inv = async (n: string, d: number) => { const quote_id = await q(mine, `QX/${n}`, "accepted", 9); return [(await tx`insert into invoices ${tx({ tenant_id, number: `INV/${n}`, quote_id, customer_id: mine, mode: "intra", seller: tx.json({}), buyer: tx.json({}), lines: tx.json([]), taxable: 100000, gst: 0, total: 100000, issued_on: day(-30), due_on: day(d) })} returning id`)[0].id, quote_id]; };
    const [l, lq] = await inv("1", -4); late = l; await inv("2", 3); await inv("3", 9); const [, full] = await inv("4", -9);
    for (const [quote_id, amount] of [[lq, 40000], [full, 100000]]) await tx`insert into payments ${tx({ tenant_id, number: `RCT/${quote_id}`, quote_id, amount, paid_on: day(0), method: "UPI", created_by: boss.id })}`;
    await tx`insert into wa_accounts ${tx({ tenant_id, phone_number_id: String(Date.now()), waba_id: "12345", display_phone: "", verified_name: "", token_enc: seal("t") })}`;
  });
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

it("lists only what is due, by role, with the unpaid part", async () => {
  assert.deepEqual((await list(boss)).map((r) => r.kind).sort(), ["payment_due", "payment_late", "quote_expiring", "quote_followup"]);
  assert.equal((await list(boss)).find((r) => r.id === late)?.amount, 60000);
  assert.deepEqual((await list(sales)).map((r) => r.id), [quote]);
  assert.deepEqual((await list(accounts)).map((r) => r.kind), ["payment_late", "payment_due"]);
  await assert.rejects(async () => call({ ...boss, role: "service" }, "GET reminders"), refused(403));
});
it("sends once, with what the person read, and only where allowed", async () => {
  const pay = { language: "en", kind: "payment_late" };
  await assert.rejects(call(sales, "POST reminders/:id/send", late, pay), refused(404));
  await assert.rejects(call(sales, "POST reminders/:id/send", hidden, { language: "en", kind: "quote_expiring" }), refused(404));
  await assert.rejects(call(accounts, "POST reminders/:id/send", late, { language: "en", kind: "payment_due" }), refused(409));
  const twice = await Promise.allSettled([1, 2].map(() => call(accounts, "POST reminders/:id/send", late, pay)));
  assert.deepEqual(twice.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  await assert.rejects(call(boss, "POST reminders/:id/send", late, pay), refused(409));
  assert.equal(sent.length, 1);
  assert.match(sent[0].body, /^Hello Meera Patel, this is Remind Co\. For invoice INV\/1, ₹600 is still unpaid/);
});
it("respects a stop for quotations", async () => {
  await tenantDb(boss.tenant_id, (tx) => tx`insert into messages ${tx({ tenant_id: boss.tenant_id, customer_id: mine, direction: "in", kind: "button", body: "Stop reminders", status: "received" })}`);
  await assert.rejects(call(sales, "POST reminders/:id/send", quote, { language: "gu", kind: "quote_followup" }), refused(409));
});
it("asks Meta only for missing templates and carries on after a refusal", async () => {
  existing = [{ name: "machineos_payment_due_v1", language: "en", status: "APPROVED", category: "UTILITY" }];
  const r = await call(boss, "POST reminders/templates", "", { languages: ["en"] }) as { sent: number; problems: string[] };
  assert.deepEqual([r.sent, r.problems.length, posts.length], [2, 1, 3]);
  await assert.rejects(call(sales, "POST reminders/templates", "", { languages: ["en"] }), refused(403));
});
it("creates a new template, and stops mistakes before Meta sees them", async () => {
  const make = { name: "Diwali Offer 2027!", language: "en", category: "MARKETING", body: "Hello {{1}}, see our offer.", examples: ["Meera"] };
  const before = posts.length, go = (x = {}, who = boss) => call(who, "POST whatsapp/templates", "", { ...make, ...x });
  for (const x of [{ body: "{{1}} hello" }, { body: "Hello {{2}} there" }, { body: "Hello {{1} there" }, { examples: [] }, { name: "દિવાળી" }, { name: "machineos_x" }]) await assert.rejects(go(x), refused(422), JSON.stringify(x));
  await assert.rejects(go({}, sales), refused(403));
  assert.equal(posts.length, before);
  await go();
  assert.deepEqual(posts.at(-1), { name: "diwali_offer_2027", language: "en", category: "MARKETING", components: [{ type: "BODY", text: make.body, example: { body_text: [["Meera"]] } }, { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Stop offers" }] }] });
  existing = [{ name: "diwali_offer_2027", language: "en", status: "PENDING", components: [{ type: "BODY", text: make.body }] }];
  await assert.rejects(go(), refused(409));
  assert.equal((await call(boss, "GET whatsapp/templates/own") as { body: string }[])[0].body, make.body);
  assert.equal(bodyProblem("Plain text"), null);
});
it("has complete templates in every language", () => {
  for (const kind of Object.keys(templates) as Kind[]) for (const lang of Object.keys(langs) as Lang[]) {
    const body = templates[kind].body[lang];
    assert.deepEqual([...body.matchAll(/\{\{(\d)\}\}/g)].map((m) => m[1]).sort(), ["1", "2", "3", "4", "5"], `${kind} ${lang}`);
    assert.ok(!body.startsWith("{{") && !body.endsWith("}}") && body.length < 1024);
    assert.equal(creation(kind, lang).components.length, kind.startsWith("quote") ? 2 : 1);
    assert.ok(!fill(kind, lang, { name: "A", seller: "B", number: "C", amount: 1, date: "2027-01-25" }).includes("{{"));
  }
});
