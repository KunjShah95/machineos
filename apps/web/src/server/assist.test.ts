/** What someone says becomes entries to check, never saved records. The AI service is faked. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { strToU8, zipSync } from "fflate";
process.env.AI_KEY = "k"; delete process.env.AI_MODEL; delete process.env.AI_URL; process.env.AI_DAILY_LIMIT = "50";
import { company } from "./testing.ts";
import { findOne, pieces } from "../lib/assist.ts";
import { readSheet } from "../lib/sheet.ts";
const { sql } = await import("./db.ts");
const realFetch = globalThis.fetch, asked: string[] = [];
let c: Awaited<ReturnType<typeof company>>, entries: object[] = [];
const blank = { said: "", who: "", who_latin: "", company: "", phone: "", city: "", items: [], amount: "", gst: "", on: "", due: "", method: "", ref: "", category: "", move: "", channel: "", note: "" };
before(async () => {
  c = await company("sales", "accounts", "service");
  globalThis.fetch = (async (_: string, init: RequestInit) => { asked.push(String(init.body)); return Response.json({ choices: [{ message: { content: JSON.stringify({ entries }) } }] }); }) as typeof fetch;
  await c.call("admin", "PUT", "setup", { kind: "manufacturer", parts: ["quotes", "money", "stock"] });
  await c.call("admin", "POST", "products", [{ name: "ST 100", hsn: "", price: 7654300, cost: 50000, gst_pct: 18 }]);
  await c.call("sales", "POST", "customers", { name: "Secret Buyer" });
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

it("is off until an admin switches it on", async () => {
  assert.equal((await c.call("sales", "POST", "assist/read", { text: "hello there" })).status, 403);
  assert.equal(asked.length, 0);
  assert.equal((await c.call("admin", "PUT", "setup", { kind: "manufacturer", parts: ["quotes", "money", "stock", "ai"] })).status, 200);
});
it("gives each role only what it may enter, marks worked-out numbers, and saves nothing", async () => {
  entries = [{ ...blank, kind: "payment", said: "Arun se 50 hazaar mile", who: "Arun", amount: "50000", on: "2026-02-31" }, { ...blank, kind: "bill", said: "never said this", who: "Transport", amount: "1200" },
    { ...blank, kind: "quote", who: "Meera", items: [{ name: "stitcher", code: "P1", qty: "5", unit: "", price: "" }, { name: "x", code: "P9", qty: "-2", unit: "", price: "abc" }] }];
  const text = "Arun se 50 hazaar mile. Transport 1,200. Meera ko 5 ST 100";
  const { data } = await c.call("admin", "POST", "assist/read", { text });
  const [pay, bill, quote] = data.entries;
  assert.deepEqual([pay.amount, pay.on, pay.check], ["50000", "", ["amount"]]);
  assert.deepEqual([bill.said, bill.check], ["", []]);
  assert.deepEqual(quote.items.map((i: { name: string; id: string; qty: string; price: string }) => [i.name, !!i.id, i.qty, i.price]), [["ST 100", true, "5", ""], ["x", false, "", ""]]);
  const kinds = async (who: string) => (await c.call(who, "POST", "assist/read", { text })).data.entries.map((e: { kind: string }) => e.kind);
  assert.deepEqual([await kinds("sales"), await kinds("accounts"), await kinds("service")], [["quote"], ["payment", "bill"], []]);
  assert.ok(asked[0].includes("P1: ST 100") && !asked[0].includes("76543") && !asked[0].includes("Secret Buyer")); // no prices or customers go out
  assert.equal((await c.call("admin", "GET", "bills")).data.length, 0);
  assert.equal((await c.call("admin", "GET", "quotes")).data.length, 0);
});
it("reads a sale and a supplier order from the company's own lists", async () => {
  await c.call("admin", "POST", "stock/materials", [{ name: "Steel sheet", unit: "kg", min_level: 0, supplier: "Quiet Metals", supplier_phone: "", have: 5 }]);
  entries = [{ ...blank, kind: "sale", who: "", channel: "Phone", method: "Cash", items: [{ name: "st", code: "P1", qty: "2", unit: "", price: "" }] }, { ...blank, kind: "supply", items: [{ name: "steel", code: "M1", qty: "40", unit: "", price: "" }, { name: "steel", code: "P1", qty: "1", unit: "", price: "" }] }];
  const { data } = await c.call("admin", "POST", "assist/read", { text: "sold 2 ST by phone, cash. order 40 kg steel and 1 more" });
  assert.deepEqual([data.entries[0].items[0].name, data.entries[0].channel], ["ST 100", "Phone"]);
  assert.deepEqual(data.entries[1].items.map((i: { name: string; id: string; unit: string }) => [i.name, !!i.id, i.unit]), [["Steel sheet", true, "kg"], ["steel", false, ""]]);
  assert.ok(!asked.at(-1)!.includes("Quiet Metals")); // suppliers stay here too
  assert.deepEqual((await c.call("accounts", "POST", "assist/read", { text: "same words" })).data.entries.map((e: { kind: string }) => e.kind), ["supply"]);
  assert.equal((await c.call("admin", "GET", "stock/orders")).data.length, 0);
});
it("keeps a product code, prints it once, and takes a hand-typed item with its own GST", async () => {
  const mk = (name: string, code: string) => c.call("admin", "POST", "products", [{ name, code, hsn: "8452", price: 10000, cost: 0, gst_pct: 12 }]);
  assert.equal((await mk("Bobbin", "BB-7")).status, 200);
  assert.equal((await mk("Other bobbin", "bb-7")).status, 409);
  const p = (await c.call("admin", "GET", "products")).data.find((x: { name: string }) => x.name === "Bobbin");
  assert.equal((await c.call("admin", "PATCH", `products/${p.id}`, { code: "BB-8" })).status, 200);
  const line = { hsn: "", unit: "Nos", qty: 1, price: 10500 };
  const sale = await c.call("admin", "POST", "sales", { customer_id: null, buyer: null, channel: "Counter", ref: "", lines: [{ ...line, product_id: p.id, name: "Bobbin", gst_pct: 12 }, { ...line, product_id: null, name: "Oil", about: "Code: OIL", gst_pct: 5 }], deliver: false, ship_to: null, invoice: false, notes: "" });
  assert.equal(sale.status, 200);
  const q = (await c.call("admin", "GET", `quotes/${sale.data.id}`)).data;
  assert.deepEqual(q.lines.map((l: { about: string; gst_pct: number }) => [l.about, l.gst_pct]), [["Code: BB-8", 12], ["Code: OIL", 5]]);
  assert.equal(q.total, 21000);
});
it("finds one clear match or none", () => {
  const of = (p: { n: string }) => [p.n], list = [{ n: "Arun Nair" }, { n: "Meera Patel" }, { n: "Meera Shah" }, { n: "હિતેશ શાહ" }];
  assert.equal(findOne(list, ["Arun ji"], of)?.n, "Arun Nair");
  assert.equal(findOne(list, ["meera"], of), undefined);
  assert.equal(findOne(list, ["હિતેશ", "Hitesh"], of)?.n, "હિતેશ શાહ");
  assert.equal(findOne(list, ["ji", ""], of), undefined);
});
it("splits a long list without losing a row", () => {
  const rows = Array.from({ length: 40 }, (_, i) => `Item ${i}\t${i}`), made = pieces(["Name\tQty", ...rows].join("\n"));
  assert.equal(made.length, 3);
  assert.ok(made.every((p) => p.startsWith("Name\tQty")));
  assert.deepEqual(made.flatMap((p) => p.split("\n").slice(1)), rows);
  assert.equal(pieces("one\ntwo").length, 1);
});
it("reads an Excel file, with dates and gaps", () => {
  const file = zipSync(Object.fromEntries(Object.entries({
    "xl/sharedStrings.xml": "<sst><si><t>Name</t></si><si><r><t>A &amp; </t></r><r><t xml:space=\"preserve\">B</t></r></si></sst>",
    "xl/styles.xml": '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
    "xl/worksheets/sheet1.xml": '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Date</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="0"/><c r="C2" s="1"><v>46022</v></c></row></sheetData>',
  }).map(([k, v]) => [k, strToU8(v)])));
  assert.equal(readSheet(file), "Name\t\tDate\nA & B\t\t2025-12-31");
});
