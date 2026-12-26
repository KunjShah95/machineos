/** Runs against the machineos_test database. Start it with `npm run db`. Meta is faked at the fetch boundary. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.STORAGE_DIR = ".data/test-files";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
const { handle } = await import("./routes.ts");
const { sql } = await import("./db.ts");
const { handleWebhook } = await import("./whatsapp.ts");
const { signatureOk } = await import("./security.ts");
const { createHmac } = await import("node:crypto");

const run = randomUUID().slice(0, 8);
const number = String(Date.now());
const phone = `91${number.slice(-10)}`;
const sent: { url: string; body: Record<string, unknown> }[] = [];
let graphFails = false;
const realFetch = globalThis.fetch;

async function call(method: string, path: string, session = "", body?: object | FormData) {
  const res = await handle(new Request(`http://x/api/${path}`, {
    method, headers: { cookie: session }, body: body instanceof FormData ? body : body && JSON.stringify(body),
  }));
  const isJson = res.headers.get("content-type")?.includes("json");
  return { status: res.status, data: isJson ? await res.json() : await res.text(), res };
}
async function signup(who: string) {
  const { res } = await call("POST", "auth/signup", "", { company: who, name: who, email: `${who}-${run}@x.test`, password: "long-enough-1" });
  return res.headers.get("set-cookie")!.split(";")[0];
}
const event = (value: object) => ({ entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: number }, ...value } }] }] });
const inbound = (id: string, extra: object, at = Date.now()) =>
  event({ contacts: [{ wa_id: phone, user_id: `IN.${run}`, profile: { name: "Meera" } }], messages: [{ id: `${run}.${id}`, timestamp: String(Math.floor(at / 1000)), type: "text", text: { body: "5 machine chahiye" }, ...extra }] });

let a = "", b = "";
before(async () => {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (graphFails) return Response.json({ error: { code: 131047, message: "Re-engagement message" } }, { status: 400 });
    if (String(url).includes("phone_numbers")) return Response.json({ data: [{ id: number }] });
    if (String(url).endsWith("/messages")) {
      sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return Response.json({ messages: [{ id: `out.${run}.${sent.length}` }] });
    }
    return Response.json({ id: "media", display_phone_number: "+91 1", verified_name: "A" });
  }) as typeof fetch;
  [a, b] = [await signup("a"), await signup("b")];
  assert.equal((await call("PUT", "whatsapp", a, { phone_number_id: number, waba_id: "123456", token: "x".repeat(30) })).status, 200);
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

describe("accounts", () => {
  it("rejects wrong passwords, duplicates and missing sessions", async () => {
    assert.equal((await call("POST", "auth/login", "", { email: `a-${run}@x.test`, password: "nope" })).status, 401);
    assert.equal((await call("POST", "auth/login", "", { email: `ghost-${run}@x.test`, password: "nope" })).status, 401);
    assert.equal((await call("POST", "auth/login", "", { email: `A-${run}@x.test`, password: "long-enough-1" })).status, 200);
    assert.equal((await call("POST", "auth/signup", "", { company: "a", name: "a", email: `a-${run}@x.test`, password: "long-enough-1" })).status, 409);
    assert.equal((await call("GET", "customers")).status, 401);
  });
  it("ends a session on sign out", async () => {
    const s = await signup("c");
    await call("POST", "auth/logout", s);
    assert.equal((await call("GET", "auth/me", s)).status, 401);
  });
});

describe("whatsapp", () => {
  it("checks Meta's signature", () => {
    const body = Buffer.from("{}");
    const good = `sha256=${createHmac("sha256", "s").update(body).digest("hex")}`;
    assert.ok(signatureOk(body, good, "s"));
    assert.ok(!signatureOk(body, good, "other"));
    assert.ok(!signatureOk(body, good, ""));
    assert.ok(!signatureOk(body, null, "s"));
  });
  it("stores a message once, and matches the same person without a phone number", async () => {
    await handleWebhook(inbound("1", { from: phone, from_user_id: `IN.${run}` }));
    await handleWebhook(inbound("1", { from: phone, from_user_id: `IN.${run}` }));
    await handleWebhook(inbound("2", { from_user_id: `IN.${run}` }));
    const { data } = await call("GET", "customers", a);
    assert.equal(data.length, 1);
    assert.equal(data[0].unread, 2);
    assert.equal(data[0].phone, phone);
  });
  it("replies inside 24 hours, and statuses only move forward", async () => {
    const id = (await call("GET", "customers", a)).data[0].id;
    assert.equal((await call("POST", `customers/${id}/messages`, a, { text: "Rate sent" })).status, 200);
    assert.equal(sent.at(-1)!.body.to, phone);
    const wamid = `out.${run}.${sent.length}`;
    await handleWebhook(event({ statuses: [{ id: wamid, status: "read" }, { id: wamid, status: "delivered" }] }));
    assert.equal((await call("GET", `customers/${id}/messages`, a)).data.messages.at(-1).status, "read");
  });
  it("refuses free text after 24 hours but allows a template", async () => {
    const { data } = await call("POST", "customers", a, { name: "Quiet", phone: "+91 90000 11111" });
    assert.equal((await call("POST", `customers/${data.id}/messages`, a, { text: "hi" })).status, 409);
    assert.equal((await call("POST", `customers/${data.id}/template`, a, { name: "follow_up", language: "en", body: "Hi {{1}}", params: ["Ravi"] })).status, 200);
    assert.equal((await call("GET", `customers/${data.id}/messages`, a)).data.messages[0].body, "Hi Ravi");
  });
  it("keeps a failed message with the reason", async () => {
    const id = (await call("GET", "customers?q=meera", a)).data[0].id;
    graphFails = true;
    assert.equal((await call("POST", `customers/${id}/messages`, a, { text: "x" })).status, 502);
    graphFails = false;
    const last = (await call("GET", `customers/${id}/messages`, a)).data.messages.at(-1);
    assert.equal(last.status, "failed");
    assert.match(last.error, /Re-engagement/);
  });
});

describe("tasks", () => {
  it("orders cards when they move, and stores attachments", async () => {
    const ids: string[] = [];
    for (const title of ["one", "two", "three"]) ids.push((await call("POST", "tasks", a, { title })).data.id);
    await call("POST", `tasks/${ids[2]}/move`, a, { stage: "todo", index: 0 });
    await call("POST", `tasks/${ids[0]}/move`, a, { stage: "doing", index: 0 });
    const list = (await call("GET", "tasks", a)).data;
    assert.deepEqual(list.filter((t: { stage: string }) => t.stage === "todo").map((t: { title: string }) => t.title), ["three", "two"]);

    const form = (type: string, name: string, data: string) => { const f = new FormData(); f.set("file", new File([data], name, { type })); return f; };
    const up = await call("POST", `tasks/${ids[0]}/files`, a, form("audio/webm;codecs=opus", "note.webm", "voice"));
    assert.equal((await call("GET", `files/${up.data.id}`, a)).data, "voice");
    assert.equal((await call("GET", `files/${up.data.id}`, b)).status, 404);
    assert.equal((await call("POST", `tasks/${ids[0]}/files`, a, form("text/html", "x.html", "<script>"))).status, 415);
    assert.equal((await call("POST", `tasks/${ids[0]}/files`, a, form("image/png", "x.png", "not a png"))).status, 415);
    assert.equal((await call("DELETE", `tasks/${ids[0]}`, a)).status, 200);
  });
});

describe("workspace isolation", () => {
  it("hides everything from another workspace, even in raw SQL", async () => {
    const customer = (await call("GET", "customers", a)).data[0].id;
    const task = (await call("GET", "tasks", a)).data[0].id;
    assert.deepEqual((await call("GET", "customers", b)).data, []);
    assert.equal((await call("GET", `customers/${customer}/messages`, b)).status, 404);
    assert.equal((await call("PATCH", `customers/${customer}`, b, { name: "stolen" })).status, 404);
    assert.equal((await call("POST", `tasks/${task}/move`, b, { stage: "done", index: 0 })).status, 404);
    assert.equal((await call("POST", "tasks", b, { title: "x", customer_id: customer })).status, 409);
    for (const t of ["users", "wa_accounts", "customers", "messages", "tasks", "files"]) assert.equal((await sql`select 1 from ${sql(t)}`).length, 0);
    await assert.rejects(sql`select * from sessions`);
  });
});
