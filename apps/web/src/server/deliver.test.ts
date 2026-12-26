/** After "stop", offers are refused and updates still go. Needs `npm run db`. Meta is faked. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
const { deliver } = await import("./deliver.ts");
const { sql, tenantDb } = await import("./db.ts");
const { seal } = await import("./security.ts");
type User = import("./access.ts").User;

const realFetch = globalThis.fetch;
let boss: User, customer = "", looked = 0, sent = 0;
const refused = (e: unknown) => (e as { status: number }).status === 409;
const send = (name: string) => deliver({ user: boss, id: customer, query: new URLSearchParams(), request: new Request("http://x"), db: (w) => tenantDb(boss.tenant_id, w) },
  "template", name, false, () => ({ type: "template", template: { name, language: { code: "en" } } }));
const says = (body: string) => tenantDb(boss.tenant_id, (tx) => tx`insert into messages ${tx({ tenant_id: boss.tenant_id, customer_id: customer, direction: "in", kind: "text", body, status: "received" })}`);
const saved = async () => (await tenantDb(boss.tenant_id, (tx) => tx`select 1 from messages where direction = 'out'`)).length;

before(async () => {
  const id = (await sql`select create_workspace('Deliver Co', 'Boss', ${`${randomUUID()}@x.test`}, 'unused.unused') as id`)[0].id, t = randomUUID();
  await sql`select session_start(${t}, ${id})`;
  boss = (await sql<User[]>`select * from session_lookup(${t})`)[0];
  const tenant_id = boss.tenant_id;
  await tenantDb(tenant_id, async (tx) => {
    customer = (await tx`insert into customers ${tx({ tenant_id, name: "Meera", owner_id: boss.id, phone: String(Date.now()) })} returning id`)[0].id;
    await tx`insert into wa_accounts ${tx({ tenant_id, phone_number_id: String(Date.now()), waba_id: "12345", display_phone: "", verified_name: "", token_enc: seal("t") })}`;
  });
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    if (init.method === "POST") { sent++; return Response.json({ messages: [{ id: `wamid.${randomUUID()}` }] }); }
    looked++;
    return Response.json({ data: [{ name: "offer", language: "en", category: "MARKETING" }, { name: "ready", language: "en", category: "UTILITY" }, { name: "ready", language: "hi", category: "MARKETING" }] });
  }) as typeof fetch;
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

it("sends offers until the customer asks to stop, then only updates", async () => {
  await says("Please don't stop the machine work");
  await send("offer");
  assert.deepEqual([sent, looked, await saved()], [1, 0, 1]);
  await says(" STOP reminders ");
  await assert.rejects(send("offer"), refused);
  await assert.rejects(send("unknown"), refused);
  assert.deepEqual([sent, await saved()], [1, 1]);
  await send("ready");
  assert.deepEqual([sent, await saved()], [2, 2]);
});
