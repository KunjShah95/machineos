/** Templates with pictures, PDFs and buttons, and fixing a rejected one. Needs `npm run db`. Meta is faked. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, beforeEach, it } from "node:test";
process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY = randomBytes(32).toString("base64");
const { templateRoutes } = await import("./templates.ts");
const { sql, tenantDb } = await import("./db.ts");
const { seal } = await import("./security.ts");
const { bodyProblem, holes, langs, stopWords } = await import("../lib/reminders.ts");
const { compose, library, reopen, soundsLikeOffer } = await import("../lib/template-library.ts");
type User = import("./access.ts").User; type Lang = import("../lib/reminders.ts").Lang;

const png = new File([Buffer.from("\x89PNG and the rest", "latin1")], "stall.png", { type: "image/png" }), pdf = new File(["%PDF-1.7 rest"], "list.pdf", { type: "application/pdf" });
const realFetch = globalThis.fetch;
let boss: User, list: object[] = [], calls: { url: string; auth: string; body: unknown }[] = [], delivered: { content: object; file?: { name: string } }[] = [];
const routes = templateRoutes(async (_c, _k, _b, _f, content, file) => { delivered.push({ content: await content({ phoneNumberId: "77", token: "t" }), file }); return { id: "m" }; });
const call = (route: string, body: object = {}, file?: File, user = boss) => {
  const form = new FormData();
  if (file) { form.set("file", file); form.set("data", JSON.stringify(body)); }
  return routes[route]({ user, id: randomUUID(), query: new URLSearchParams(), db: (w) => tenantDb(user.tenant_id, w), request: new Request("http://x", { method: "POST", body: file ? form : JSON.stringify(body) }) });
};
const refused = (status: number) => (e: unknown) => (e as { status: number }).status === status;
const make = { name: "New machine", language: "en", category: "MARKETING", body: "Hello {{1}}, see this.", examples: ["Meera"] };

before(async () => {
  const id = (await sql`select create_workspace('Template Co', 'Boss', ${`${randomUUID()}@x.test`}, 'unused.unused') as id`)[0].id, t = randomUUID();
  await sql`select session_start(${t}, ${id})`;
  boss = (await sql<User[]>`select * from session_lookup(${t})`)[0];
  await tenantDb(boss.tenant_id, (tx) => tx`insert into wa_accounts ${tx({ tenant_id: boss.tenant_id, phone_number_id: String(Date.now()), waba_id: "12345", display_phone: "", verified_name: "", token_enc: seal("t") })}`);
  globalThis.fetch = (async (input: string, init: RequestInit) => {
    const url = input.replace(/^https:\/\/graph\.facebook\.com\/[^/]+\//, "");
    if (init.method === "POST") calls.push({ url, auth: (init.headers as Record<string, string>).Authorization, body: typeof init.body === "string" ? JSON.parse(init.body) : init.body });
    return Response.json(url.startsWith("app?") ? { id: "900" } : url.startsWith("900/uploads") ? { id: "upload:abc" } : url === "upload:abc" ? { h: "4::handle" } : url.endsWith("/media") ? { id: "media1" } : init.method === "GET" ? { data: list } : { success: true });
  }) as typeof fetch;
});
beforeEach(() => { calls = []; delivered = []; list = []; });
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

it("makes a template with a picture, footer and buttons, stop button last", async () => {
  await call("POST whatsapp/templates", { ...make, media: "IMAGE", footer: "Ahmedabad", site: { label: "See it", url: "https://example.com/m" }, call: { label: "Call", phone: "+91 98250 12345" } }, png);
  assert.deepEqual(calls.map((c) => c.url), [`900/uploads?file_name=stall.png&file_length=${png.size}&file_type=image%2Fpng`, "upload:abc", "12345/message_templates"]);
  assert.equal(calls[1].auth, "OAuth t");
  assert.deepEqual((calls[2].body as { components: object[] }).components, [
    { type: "HEADER", format: "IMAGE", example: { header_handle: ["4::handle"] } }, { type: "BODY", text: make.body, example: { body_text: [["Meera"]] } }, { type: "FOOTER", text: "Ahmedabad" },
    { type: "BUTTONS", buttons: [{ type: "URL", text: "See it", url: "https://example.com/m" }, { type: "PHONE_NUMBER", text: "Call", phone_number: "+919825012345" }, { type: "QUICK_REPLY", text: "Stop offers" }] }]);
});
it("refuses bad files, links, numbers and other roles before calling Meta", async () => {
  const route = "POST whatsapp/templates";
  await assert.rejects(call(route, { ...make, media: "IMAGE" }), refused(422));
  await assert.rejects(call(route, { ...make, media: "IMAGE" }, pdf), refused(415));
  await assert.rejects(call(route, { ...make, media: "DOCUMENT" }, png), refused(415));
  await assert.rejects(call(route, { ...make, media: "IMAGE" }, new File(["not a picture"], "a.png", { type: "image/png" })), refused(415));
  for (const x of [{ site: { label: "Go", url: "javascript:alert(1)" } }, { call: { label: "Call", phone: "98250 12345" } }, { footer: "Hi {{1}}" }]) await assert.rejects(call(route, { ...make, ...x }), refused(422), JSON.stringify(x));
  for (const role of ["sales", "service", "marketing", "accounts"] as const) for (const r of [route, "POST whatsapp/templates/fix", "GET whatsapp/templates/own"]) await assert.rejects(call(r, make, undefined, { ...boss, role }), refused(403));
  assert.equal(calls.length, 0);
});
it("fixes only a rejected or paused template of its own", async () => {
  const fix = { id: "55", category: "MARKETING", body: "Hello there", examples: [] };
  for (const [status, code] of [["APPROVED", 409], ["PENDING", 409]] as const) { list = [{ id: "55", name: "mine", language: "gu", status, category: "MARKETING" }]; await assert.rejects(call("POST whatsapp/templates/fix", fix), refused(code)); }
  list = [{ id: "55", name: "machineos_payment_due_v1", language: "en", status: "REJECTED", category: "UTILITY" }];
  await assert.rejects(call("POST whatsapp/templates/fix", fix), refused(404));
  list = [{ id: "55", name: "mine", language: "gu", status: "REJECTED", category: "MARKETING" }];
  await call("POST whatsapp/templates/fix", fix);
  assert.deepEqual(calls.map((c) => [c.url, c.body]), [["55", { components: [{ type: "BODY", text: "Hello there" }, { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "ઓફર બંધ કરો" }] }] }]]);
});
it("offers chats only what they can send, and sends the chosen file", async () => {
  const t = (name: string, header?: object, status = "APPROVED", body = "Hi {{1}}") => ({ id: name, name, language: "en", status, category: "UTILITY", components: [...(header ? [{ type: "HEADER", ...header }] : []), { type: "BODY", text: body }] });
  list = [t("plain"), t("pic", { format: "IMAGE" }), t("film", { format: "VIDEO" }), t("wait", undefined, "PENDING"), t("named", undefined, "APPROVED", "Hi {{name}}"), t("title", { format: "TEXT", text: "Hello" })];
  assert.deepEqual((await call("GET whatsapp/templates/ready") as { name: string; media: string | null }[]).map((r) => [r.name, r.media]), [["plain", null], ["pic", "IMAGE"], ["title", null]]);
  await call("POST customers/:id/template-file", { name: "pic", language: "en", body: "Hi {{1}}", media: "IMAGE", params: ["Meera"] }, png);
  assert.equal(delivered[0].file?.name, "stall.png");
  assert.deepEqual((delivered[0].content as { template: { components: object[] } }).template.components, [{ type: "header", parameters: [{ type: "image", image: { id: "media1" } }] }, { type: "body", parameters: [{ type: "text", text: "Meera" }] }]);
});
it("has a sound library in every language", () => {
  assert.equal(new Set(library.map((r) => r.name)).size, library.length);
  for (const r of library) for (const lang of Object.keys(langs) as Lang[]) {
    assert.equal(bodyProblem(r.body[lang]), null, `${r.name} ${lang}`);
    assert.equal(holes(r.body[lang]), r.examples.length, `${r.name} ${lang}`);
    if (r.category === "UTILITY") assert.ok(!soundsLikeOffer(r.body[lang]), `${r.name} ${lang}`);
  }
  assert.ok(soundsLikeOffer("10% off this week") && soundsLikeOffer("नया ऑफ़र") && stopWords.includes("stop offers"));
  const draft = { category: "MARKETING" as const, body: "Hi {{1}}", examples: ["A"], footer: "F", media: "IMAGE" as const, site: { label: "S", url: "https://a.in" }, call: { label: "C", phone: "+911234567890" } };
  assert.deepEqual(reopen("MARKETING", compose(draft, "Stop", "h")), draft);
});
