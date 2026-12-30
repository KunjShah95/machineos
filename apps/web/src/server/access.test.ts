/** Every role against every route, plus team chat privacy. Needs `npm run db`. Meta is faked. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.STORAGE_DIR = ".data/test-files";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
const { handle } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { sha256, hashPassword, seal } = await import("./security.ts");

const run = randomUUID().slice(0, 8);
const realFetch = globalThis.fetch;
type Person = { id: string; cookie: string };
type Row = Record<string, never> & { id: string; name: string; title: string };
let tenant = "";
let boss: Person, asha: Person, ravi: Person, sunil: Person, meena: Person, stranger: Person;
const customers: Record<string, string> = {};
const tasks: Record<string, string> = {};

async function call(method: string, path: string, who?: Person, body?: object | FormData) {
  const res = await handle(new Request(`http://x/api/${path}`, {
    method, headers: { cookie: who?.cookie ?? "" }, body: body instanceof FormData ? body : body && JSON.stringify(body),
  }));
  const isJson = res.headers.get("content-type")?.includes("json");
  return { status: res.status, data: isJson ? await res.json() : await res.text(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
}
async function signIn(id: string): Promise<Person> {
  const token = randomUUID();
  await sql`select session_start(${sha256(token)}, ${id})`;
  return { id, cookie: `machineos_session=${token}` };
}
async function hire(name: string, role: string, password_hash = "unused.unused") {
  const [u] = await tenantDb(tenant, (tx) => tx`insert into users ${tx({ tenant_id: tenant, name, role, email: `${name}-${run}@x.test`.toLowerCase(), password_hash })} returning id`);
  return signIn(u.id);
}
const workspace = async (name: string) => signIn((await sql`select create_workspace(${name}, ${name}, ${`${name}-${run}@x.test`}, 'unused.unused') as id`)[0].id);
const upload = (text = "hello") => { const f = new FormData(); f.set("file", new File([text], "note.txt", { type: "text/plain" })); return f; };
const names = (r: { data: Row[] }) => r.data.map((x) => x.name ?? x.title).sort();
const group = async (who: Person, name: string, ...members: Person[]) => (await call("POST", "chats", who, { name, members: members.map((m) => m.id) })).data.id as string;
const thread = (who: Person, id: string) => call("GET", `chats/${id}/messages`, who);
const listed = async (who: Person, id: string) => (await call("GET", "chats", who)).data.find((c: Row) => c.id === id);

before(async () => {
  globalThis.fetch = (async (url: string) => Response.json(String(url).endsWith("/messages") ? { messages: [{ id: randomUUID() }] } : { id: "media", data: [] })) as typeof fetch;
  boss = await workspace("Boss");
  stranger = await workspace("Stranger");
  tenant = (await call("GET", "auth/me", boss)).data.tenant_id;
  [asha, ravi, sunil, meena] = [await hire("Asha", "sales"), await hire("Ravi", "sales"), await hire("Sunil", "service"), await hire("Meena", "service")];
  await tenantDb(tenant, async (tx) => {
    await tx`insert into wa_accounts ${tx({ tenant_id: tenant, phone_number_id: run, waba_id: "1", display_phone: "1", verified_name: "x", token_enc: seal("token") })}`;
    for (const [name, owner] of [["Hers", asha.id], ["His", ravi.id], ["Free", null]] as const) {
      const [c] = await tx`insert into customers ${tx({ tenant_id: tenant, name, owner_id: owner, phone: `9${Math.random().toString().slice(2, 12)}`, last_inbound_at: new Date(), last_message_at: new Date() })} returning id`;
      customers[name] = c.id;
      const [m] = await tx`insert into messages ${tx({ tenant_id: tenant, customer_id: c.id, direction: "in", kind: "text", body: "hi", status: "received" })} returning id`;
      const [f] = await tx`insert into files ${tx({ tenant_id: tenant, message_id: m.id, name: "a.txt", mime: "text/plain", storage_key: "none" })} returning id`;
      customers[`${name} file`] = f.id;
    }
  });
  for (const [title, customer, person] of [["Fix hers", "Hers", sunil], ["Call his", "His", ravi], ["Office", "", boss]] as const) {
    tasks[title] = (await call("POST", "tasks", boss, { title, customer_id: customers[customer] ?? null, assignee_id: person.id, due_on: "2020-01-01" })).data.id;
  }
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

describe("customers by role", () => {
  it("lists only what each role may see", async () => {
    assert.deepEqual(names(await call("GET", "customers", boss)), ["Free", "Hers", "His"]);
    assert.deepEqual(names(await call("GET", "customers", asha)), ["Free", "Hers"]);
    assert.deepEqual(names(await call("GET", "customers", ravi)), ["Free", "His"]);
    assert.deepEqual(names(await call("GET", "customers", sunil)), ["Hers"]);
    assert.deepEqual(names(await call("GET", "customers", meena)), []);
    assert.deepEqual(names(await call("GET", "customers?q=his", asha)), []);
  });
  it("refuses every customer route for a customer you can't see", async () => {
    const his = customers.His;
    for (const who of [asha, sunil, meena, stranger]) {
      assert.equal((await call("GET", `customers/${his}/timeline`, who)).status, 404);
      assert.equal((await call("GET", `customers/${his}/messages`, who)).status, 404);
      assert.equal((await call("POST", `customers/${his}/messages`, who, { text: "hi" })).status, 404);
      assert.equal((await call("POST", `customers/${his}/template`, who, { name: "a", language: "en", body: "", params: [] })).status, 404);
      assert.equal((await call("POST", `customers/${his}/files`, who, upload())).status, 404);
      assert.equal((await call("GET", `files/${customers["His file"]}`, who)).status, 404);
      assert.ok([403, 404].includes((await call("PATCH", `customers/${his}`, who, { name: "x" })).status));
    }
    await tenantDb(tenant, (tx) => tx`update customers set unread = 3 where id = ${his}`);
    await call("POST", `customers/${his}/seen`, asha);
    assert.equal((await call("GET", `customers/${his}/timeline`, ravi)).status, 200);
    assert.equal((await call("GET", `customers/${his}/messages`, ravi)).data.customer.unread, 3);
  });
  it("lets service read and reply on their jobs, without the sales stage or edits", async () => {
    const { data } = await call("GET", `customers/${customers.Hers}/messages`, sunil);
    assert.equal(data.customer.stage, null);
    assert.equal((await call("GET", "customers", sunil)).data[0].stage, null);
    assert.equal((await call("POST", `customers/${customers.Hers}/messages`, sunil, { text: "On my way" })).status, 200);
    assert.equal((await call("PATCH", `customers/${customers.Hers}`, sunil, { stage: "won" })).status, 403);
    assert.equal((await call("POST", "customers", sunil, { name: "x" })).status, 403);
    assert.equal((await call("POST", `customers/${customers.Free}/claim`, sunil)).status, 403);
  });
  it("lets one salesperson take an unassigned customer, and only admins reassign", async () => {
    assert.equal((await call("PATCH", `customers/${customers.Hers}`, asha, { owner_id: ravi.id })).status, 403);
    const tries = await Promise.all([asha, ravi].map((p) => call("POST", `customers/${customers.Free}/claim`, p)));
    assert.deepEqual(tries.map((t) => t.status).sort(), [200, 409]);
    assert.equal((await call("POST", `customers/${customers.His}/claim`, asha)).status, 409);
    assert.equal((await call("PATCH", `customers/${customers.Free}`, boss, { owner_id: null })).status, 200);
    const mine = (await call("POST", "customers", asha, { name: "New one", owner_id: ravi.id })).data.id;
    assert.equal((await call("GET", `customers/${mine}/messages`, asha)).data.customer.owner_id, asha.id);
  });
});

describe("tasks by role", () => {
  it("shows people their own tasks and refuses the rest", async () => {
    assert.deepEqual(names(await call("GET", "tasks", boss)), ["Call his", "Fix hers", "Office"]);
    assert.deepEqual(names(await call("GET", "tasks", sunil)), ["Fix hers"]);
    assert.deepEqual(names(await call("GET", "tasks", asha)), []);
    const id = tasks.Office;
    const file = (await call("POST", `tasks/${id}/files`, boss, upload())).data.id;
    for (const who of [asha, sunil]) {
      assert.equal((await call("PATCH", `tasks/${id}`, who, { title: "x" })).status, 404);
      assert.equal((await call("POST", `tasks/${id}/move`, who, { stage: "done", index: 0 })).status, 404);
      assert.equal((await call("POST", `tasks/${id}/files`, who, upload())).status, 404);
      assert.equal((await call("DELETE", `tasks/${id}`, who)).status, 404);
      assert.equal((await call("GET", `files/${file}`, who)).status, 404);
      assert.equal((await call("DELETE", `files/${file}`, who)).status, 404);
    }
  });
  it("doesn't let a task open up a customer you can't see", async () => {
    assert.equal((await call("POST", "tasks", meena, { title: "peek", customer_id: customers.His })).status, 409);
    const own = (await call("POST", "tasks", meena, { title: "peek" })).data.id;
    assert.equal((await call("PATCH", `tasks/${own}`, meena, { customer_id: customers.His })).status, 409);
    assert.deepEqual(names(await call("GET", "customers", meena)), []);
    assert.equal((await call("GET", "tasks", meena)).data[0].assignee_id, meena.id);
  });
  it("moves a card among the cards you see without disturbing the others", async () => {
    const add = async (who: Person, title: string) => (await call("POST", "tasks", who, { title, stage: "waiting" })).data.id;
    await add(boss, "b1"); const a1 = await add(asha, "a1"); await add(boss, "b2"); const a2 = await add(asha, "a2"); await add(boss, "b3");
    await call("POST", `tasks/${a2}/move`, asha, { stage: "waiting", index: 0 });
    const order = async (who: Person) => (await call("GET", "tasks", who)).data.filter((t: Row & { stage: string }) => t.stage === "waiting").map((t: Row) => t.title);
    assert.deepEqual(await order(asha), ["a2", "a1"]);
    assert.deepEqual((await order(boss)).filter((t: string) => t[0] === "b"), ["b1", "b2", "b3"]);
    await call("POST", `tasks/${a2}/move`, asha, { stage: "waiting", index: 1 });
    assert.deepEqual(await order(asha), ["a1", "a2"]);
    assert.ok(a1);
  });
});

describe("Today by role", () => {
  it("counts only what the person can open", async () => {
    const of = async (p: Person) => (await call("GET", "overview", p)).data;
    const [b, a, s] = [await of(boss), await of(asha), await of(sunil)];
    assert.equal(b.workload.length, 5);
    assert.equal(b.workload.find((w: Row) => w.name === "Ravi").late, 1);
    assert.deepEqual([a.workload, s.workload], [[], []]);
    assert.ok(!JSON.stringify(a).includes(customers.His) && !JSON.stringify(s).includes(customers.His));
    assert.deepEqual(s.jobs.map((j: Row) => j.title), ["Fix hers"]);
    assert.deepEqual(a.due, []);
  });
});

describe("team and settings", () => {
  it("keeps admin routes for admins", async () => {
    for (const who of [asha, sunil]) {
      assert.equal((await call("GET", "whatsapp", who)).status, 403);
      assert.equal((await call("PUT", "whatsapp", who, {})).status, 403);
      assert.equal((await call("POST", "team", who, {})).status, 403);
      assert.equal((await call("PATCH", `team/${who.id}`, who, { role: "admin" })).status, 403);
      assert.ok((await call("GET", "team", who)).data.every((m: object) => !("email" in m)));
    }
    assert.equal((await call("PATCH", `team/${asha.id}`, stranger, { active: false })).status, 404);
  });
  it("never loses the last admin", async () => {
    assert.equal((await call("PATCH", `team/${boss.id}`, boss, { role: "sales" })).status, 409);
    assert.equal((await call("PATCH", `team/${boss.id}`, boss, { active: false })).status, 409);
    const second = await hire("Second", "admin");
    const both = await Promise.all([call("PATCH", `team/${boss.id}`, second, { role: "sales" }), call("PATCH", `team/${second.id}`, boss, { role: "sales" })]);
    // The slower one is refused: as the last admin, or because they already stopped being one.
    assert.equal(both.filter((r) => r.status === 200).length, 1);
    assert.ok(both.some((r) => [403, 409].includes(r.status)));
    await tenantDb(tenant, async (tx) => {
      await tx`update users set role = 'admin' where id = ${boss.id}`;
      await tx`update users set role = 'sales', active = false where id = ${second.id}`;
    });
  });
  it("signs a deactivated person out and frees their customers", async () => {
    const gone = await hire("Gone", "sales");
    const c = (await call("POST", "customers", gone, { name: "Left behind" })).data.id;
    assert.equal((await call("PATCH", `team/${gone.id}`, boss, { active: false })).status, 200);
    assert.equal((await call("GET", "auth/me", gone)).status, 401);
    assert.equal((await call("GET", `customers/${c}/messages`, asha)).data.customer.owner_id, null);
    await call("PATCH", `team/${gone.id}`, boss, { active: true });
    assert.equal((await call("GET", "auth/me", gone)).status, 401);
    await call("PATCH", `team/${gone.id}`, boss, { active: false });
  });
  it("changes your own name and password, and signs out other devices", async () => {
    const p = await hire("Pass", "sales", await hashPassword("old-password-1"));
    const other = await signIn(p.id);
    assert.equal((await call("PATCH", "auth/me", p, { name: "Passed", role: "admin" })).status, 200);
    assert.deepEqual([(await call("GET", "auth/me", p)).data.name, (await call("GET", "auth/me", p)).data.role], ["Passed", "sales"]);
    assert.equal((await call("POST", "auth/password", p, { current: "wrong", password: "new-password-1" })).status, 422);
    const done = await call("POST", "auth/password", p, { current: "old-password-1", password: "new-password-1" });
    assert.equal(done.status, 200);
    assert.equal((await call("GET", "auth/me", other)).status, 401);
    assert.equal((await call("GET", "auth/me", { id: p.id, cookie: done.cookie! })).status, 200);
    await call("PATCH", `team/${p.id}`, boss, { active: false });
    assert.equal((await call("POST", "auth/login", undefined, { email: `pass-${run}@x.test`, password: "new-password-1" })).status, 401);
  });
});

describe("team chat", () => {
  it("shares one direct chat between two people", async () => {
    const [x, y] = await Promise.all([call("POST", "chats", asha, { user_id: sunil.id }), call("POST", "chats", sunil, { user_id: asha.id })]);
    assert.equal(x.data.id, y.data.id);
    assert.equal((await call("POST", "chats", asha, { user_id: asha.id })).status, 422);
    assert.equal((await call("POST", "chats", asha, { user_id: stranger.id })).status, 409);
    await call("POST", `chats/${x.data.id}/messages`, asha, { text: "Machine ready?" });
    const row = await listed(sunil, x.data.id);
    assert.deepEqual([row.name, row.unread, row.last_body], ["Asha", 1, "Machine ready?"]);
    const [m] = (await thread(sunil, x.data.id)).data.messages;
    await call("POST", `chats/${x.data.id}/seen`, sunil, { seq: 9_000_000_000 });
    assert.equal((await thread(asha, x.data.id)).data.members.find((p: Row) => p.id === sunil.id).read_seq, m.seq);
    assert.equal((await listed(sunil, x.data.id)).unread, 0);
    await call("POST", `chats/${x.data.id}/messages`, asha, { text: "Hello?" });
    assert.equal((await listed(sunil, x.data.id)).unread, 1);
    assert.equal((await call("POST", `chats/${x.data.id}/leave`, asha)).status, 409);
  });
  it("hides a group from everyone outside it, the workspace admin included", async () => {
    const id = await group(asha, "Private", sunil);
    await call("POST", `chats/${id}/messages`, asha, { text: "secret" });
    await call("POST", `chats/${id}/files`, asha, upload("secret file"));
    const file = (await call("GET", `chats/${id}/files`, sunil)).data[0].id;
    assert.equal((await call("GET", `files/${file}`, sunil)).data, "secret file");
    for (const who of [boss, meena, stranger]) {
      assert.equal(await listed(who, id), undefined);
      for (const [method, path, body] of [["GET", "messages"], ["GET", "files"], ["POST", "messages", { text: "x" }], ["POST", "seen", { seq: 1 }], ["POST", "leave"], ["POST", "members", { members: [who.id] }], ["POST", "remove", { user_id: asha.id }]] as const) {
        assert.equal((await call(method, `chats/${id}/${path}`, who, body)).status, 404, `${method} ${path}`);
      }
      assert.equal((await call("POST", `chats/${id}/files`, who, upload())).status, 404);
      assert.equal((await call("PATCH", `chats/${id}`, who, { name: "x" })).status, 404);
      assert.equal((await call("GET", `files/${file}`, who)).status, 404);
      assert.equal((await call("DELETE", `files/${file}`, who)).status, 404);
    }
  });
  it("lets only the group admin manage people, and starts new members from now", async () => {
    const id = await group(asha, "Dispatch", sunil);
    await call("POST", `chats/${id}/messages`, asha, { text: "before" });
    assert.equal((await call("POST", `chats/${id}/members`, sunil, { members: [ravi.id] })).status, 403);
    assert.equal((await call("PATCH", `chats/${id}`, sunil, { name: "x" })).status, 403);
    assert.equal((await call("POST", `chats/${id}/remove`, sunil, { user_id: asha.id })).status, 403);
    assert.equal((await call("POST", `chats/${id}/members`, asha, { members: [stranger.id] })).status, 409);
    assert.equal((await call("POST", `chats/${id}/members`, asha, { members: [ravi.id] })).status, 200);
    await call("POST", `chats/${id}/messages`, asha, { text: "after @Ravi" });
    const seen = (await thread(ravi, id)).data.messages;
    assert.deepEqual(seen.map((m: { body: string }) => m.body), ["{who} added {name}", "after @Ravi"]);
    assert.equal((await listed(ravi, id)).mentioned, true);
    assert.equal((await listed(sunil, id)).mentioned, false);
    await call("POST", `chats/${id}/remove`, asha, { user_id: ravi.id });
    assert.equal((await thread(ravi, id)).status, 404);
  });
  it("quotes only messages from the same chat", async () => {
    const [one, two] = [await group(asha, "One", sunil), await group(asha, "Two", sunil)];
    const m = (await call("POST", `chats/${one}/messages`, sunil, { text: "original" })).data.id;
    assert.equal((await call("POST", `chats/${two}/messages`, asha, { text: "x", reply_to: m })).status, 404);
    assert.equal((await call("POST", `chats/${one}/messages`, asha, { text: "yes", reply_to: m })).status, 200);
    const last = (await thread(sunil, one)).data.messages.at(-1);
    assert.deepEqual([last.quote.body, last.quote.sender], ["original", "Sunil"]);
  });
  it("passes the group on when its admin leaves or is deactivated", async () => {
    const id = await group(asha, "Handover", sunil);
    await call("POST", `chats/${id}/members`, asha, { members: [meena.id] });
    await call("POST", `chats/${id}/leave`, asha);
    assert.equal((await thread(asha, id)).status, 404);
    assert.equal((await thread(sunil, id)).data.chat.admin, true);
    await call("PATCH", `team/${sunil.id}`, boss, { active: false });
    assert.equal((await thread(meena, id)).data.chat.admin, true);
  });
});

it("asks for a session on every route", async () => {
  for (const path of ["overview", "team", "customers", "tasks", "chats", "whatsapp"]) assert.equal((await call("GET", path)).status, 401);
});
