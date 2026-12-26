/** What the AI may and may not put on screen. The AI service is faked. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
process.env.AI_KEY = "k"; delete process.env.AI_MODEL; delete process.env.AI_URL; process.env.AI_DAILY_LIMIT = "6";
import { company, day } from "./testing.ts";
const { sql } = await import("./db.ts");
let c: Awaited<ReturnType<typeof company>>, customer = "", answer: unknown, status = 200;
const realFetch = globalThis.fetch, asked: { model: string; provider: object; response_format: { json_schema: { schema: object; strict: boolean } }; messages: { content: unknown }[] }[] = [];
const on = ["quotes", "ai", "orders"];
before(async () => {
  c = await company("sales", "service");
  globalThis.fetch = (async (url: string, init: RequestInit) => { assert.equal(url, "https://openrouter.ai/api/v1/chat/completions"); asked.push(JSON.parse(String(init.body))); return Response.json({ choices: [{ message: { content: typeof answer === "string" ? answer : JSON.stringify(answer) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }, { status }); }) as typeof fetch;
  customer = (await c.call("sales", "POST", "customers", { name: "Hitesh", phone: `9196${String(Date.now()).slice(-8)}` })).data.id;
  await c.call("admin", "POST", "products", [{ name: "ST 100", hsn: "", price: 100000, cost: 50000, gst_pct: 18 }]);
  await c.db((tx) => tx`insert into messages ${tx({ tenant_id: c.tenant, customer_id: customer, direction: "in", kind: "text", body: "FIBC bag ke liye 5 ST-100 chahiye, delivery Surat", status: "received" })}`);
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

it("is off until an admin switches it on", async () => {
  assert.equal((await c.call("sales", "POST", `customers/${customer}/inquiry`)).status, 403);
  assert.equal(asked.length, 0);
  assert.equal((await c.call("admin", "PUT", "setup", { kind: "manufacturer", parts: on })).status, 200);
});
it("keeps only what the customer really wrote", async () => {
  answer = {
    items: [{ said: "5 ST-100", name: "Sewing machine", product: "P1", qty: 5 }, { said: "10 spare needles", name: "Needles", product: "P1", qty: 10 }, { said: "FIBC bag", name: "Bag", product: "P99", qty: -3 }],
    facts: [{ label: "Deliver to", value: "Surat", said: "delivery  surat" }, { label: "Payment", value: "LC", said: "payment by LC" }], ask: "Chain stitch or lock stitch?",
  };
  const { data } = await c.call("sales", "POST", `customers/${customer}/inquiry`);
  assert.deepEqual(data.items.map((i: { qty: number; product: string }) => [i.qty, i.product]), [[5, "ST 100"], [null, null], [null, null]]);
  assert.deepEqual(data.facts.map((f: { value: string }) => f.value), ["Surat"]);
  const sent = JSON.stringify(asked[0]);
  assert.ok(sent.includes("P1: ST 100") && !sent.includes("100000") && !sent.includes("Hitesh")); // no prices or names go out
  assert.equal(asked[0].response_format.json_schema.strict, true);
  assert.doesNotMatch(JSON.stringify(asked[0].response_format), /"(minimum|maximum)"/); // Claude refuses these in a schema
  assert.equal(asked[0].model, "anthropic/claude-haiku-5.5");
  assert.deepEqual(asked[0].provider, { require_parameters: true, data_collection: "deny" });
  assert.equal((await c.call("service", "POST", `customers/${customer}/inquiry`)).status, 403);
});
it("reads a purchase order without filling gaps", async () => {
  const q = (await c.call("sales", "POST", "quotes", { customer_id: customer, export: false, lines: [{ product_id: null, name: "ST 100", hsn: "", qty: 5, price: 100000, gst_pct: 18, discount_pct: 0 }], notes: "", valid_until: day(9), terms: {} })).data.id;
  await c.call("sales", "POST", `quotes/${q}/status`, { status: "sent" });
  answer = { number: "PO-9", date: "2027-02-31x", lines: [{ name: "ST100", quoted: "Q1", qty: 5, price: 990.5 }, { name: "Stand", quoted: "Q7", qty: 1.5, price: -4 }], total: null, advance: 130, delivery_days: 28, warranty_months: null, installation: null, freight: "included" };
  const { data } = await c.call("sales", "POST", `quotes/${q}/po/read`, { text: "PO-9 for five ST100 machines" });
  assert.deepEqual([data.po_on, data.total, data.terms], [null, null, { delivery_days: 28, freight: "included" }]);
  assert.deepEqual(data.lines, [{ at: 0, name: "ST100", qty: 5, price: 99050 }, { at: null, name: "Stand", qty: null, price: null }]);
  assert.equal((await c.call("sales", "GET", `quotes/${q}/po`)).data.po, null); // reading saves nothing
  const form = new FormData(); form.set("file", new File(["%PDF-1.4 x"], "po.pdf", { type: "application/pdf" }));
  assert.equal((await c.call("sales", "POST", `quotes/${q}/po/read`, form)).status, 200);
  const pdf = (asked.at(-1)!.messages[1].content as { type: string; file?: { filename: string; file_data: string } }[]).at(-1)!;
  assert.equal(pdf.type, "file");
  assert.equal(pdf.file!.filename, "document.pdf"); // the real name can hold a customer's name
  assert.match(pdf.file!.file_data, /^data:application\/pdf;base64,/);
});
it("says so when the AI fails, and stops at the daily limit", async () => {
  const go = () => c.call("sales", "POST", `customers/${customer}/inquiry`);
  answer = "not json"; assert.equal((await go()).status, 502);
  answer = { items: "wrong" }; assert.equal((await go()).status, 502);
  status = 429; assert.match((await go()).data.message, /busy/);
  const calls = asked.length;
  assert.equal((await go()).status, 429);
  assert.equal(asked.length, calls);
  assert.deepEqual((await c.db((tx) => tx`select ok from ai_runs order by id`)).map((r) => r.ok), [true, true, true, false, false, false]);
});
