/** PDFs, sending them on WhatsApp and report downloads. Needs `npm run db`. Set SAMPLES to a folder to keep the files. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, it } from "node:test";
import { strFromU8, unzipSync } from "fflate";

process.env.DATABASE_URL = "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos_test";
process.env.TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.STORAGE_DIR = path.relative(process.cwd(), mkdtempSync(path.join(tmpdir(), "docs-")));
const { handle } = await import("./routes.ts");
const { sql, tenantDb } = await import("./db.ts");
const { seal, sha256 } = await import("./security.ts");
const { inWords } = await import("../lib/money.ts");
const run = randomUUID().slice(0, 8), realFetch = globalThis.fetch;
const who: Record<string, string> = {}, posts: Record<string, never>[] = [];
let tenant = "", customer = "", quote = "", low = "", invoice = "", payment = "", bill = "";

async function call(method: string, url: string, role: string, body?: object) {
  const res = await handle(new Request(`http://x/api/${url}`, { method, headers: { cookie: who[role] }, body: body && JSON.stringify(body) }));
  const type = res.headers.get("content-type") ?? "", bytes = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type, bytes, name: res.headers.get("content-disposition") ?? "", data: type.includes("json") ? JSON.parse(bytes.toString()) : null };
}
const keep = (name: string, bytes: Buffer) => { if (process.env.SAMPLES) writeFileSync(path.join(process.env.SAMPLES, name), bytes); };
const heard = (at: Date | null) => tenantDb(tenant, (tx) => tx`update customers set last_inbound_at = ${at} where id = ${customer}`);

before(async () => {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (url.includes("message_templates")) return Response.json({ data: [
      { name: "invoice_ready", language: "en", components: [{ type: "HEADER", format: "DOCUMENT" }, { type: "BODY", text: "Hello {{1}}, your invoice is attached." }] },
      { name: "hello", language: "en", components: [{ type: "BODY", text: "Hello" }] }] });
    if (init.body instanceof FormData) return Response.json({ id: "media-1" });
    posts.push(JSON.parse(String(init.body)));
    return Response.json({ messages: [{ id: `wamid.${randomUUID()}` }] });
  }) as typeof fetch;
  const signIn = async (id: string) => { const token = randomUUID(); await sql`select session_start(${sha256(token)}, ${id})`; return `machineos_session=${token}`; };
  const [{ id: boss }] = await sql`select create_workspace('D', 'D', ${`d-${run}@x.test`}, 'x.x') as id`;
  who.admin = await signIn(boss);
  tenant = (await call("GET", "auth/me", "admin")).data.tenant_id;
  const ids: Record<string, string> = {};
  await tenantDb(tenant, async (tx) => {
    for (const role of ["sales", "service", "marketing", "accounts"]) ids[role] = (await tx`insert into users ${tx({ tenant_id: tenant, name: role, role, email: `${role}d-${run}@x.test`, password_hash: "x.x" })} returning id`)[0].id;
    customer = (await tx`insert into customers ${tx({ tenant_id: tenant, name: "હિતેશ શાહ", company: "श्री गणेश टेक्सटाइल्स & Sons", owner_id: ids.sales, phone: `91${Date.now()}`.slice(0, 12), address: "પ્લોટ 14, રીંગ રોડ\nSurat 395002", state_code: "24", gstin: "24ABCDE1234F1Z5" })} returning id`)[0].id;
    await tx`insert into wa_accounts ${tx({ tenant_id: tenant, phone_number_id: String(Date.now()), waba_id: "12345", display_phone: "", verified_name: "", token_enc: seal("t") })}`;
  });
  for (const role in ids) who[role] = await signIn(ids[role]);
  const ok = async (method: string, url: string, body: object, role = "admin") => { const r = await call(method, url, role, body); assert.equal(r.status, 200, `${url} ${r.bytes}`); return r.data; };
  await ok("PUT", "business", { legal_name: "Sahyog Stitching Machines", address: "GIDC Estate, Vatva\nAhmedabad 382445", gstin: "24AAACS1234K1Z9", state_code: "24", bank: "HDFC Bank\nA/c 5010 0000 1234\nIFSC HDFC0000123", terms: "Goods once sold will not be taken back.\nWarranty as per the maker.", upi: "sahyog@hdfcbank", min_margin: 10 });
  const line = (name: string, price: number, cost: number, gst_pct = 18, qty = 1) => ({ name, hsn: gst_pct === 18 ? "8452" : "8482", qty, price, gst_pct, discount_pct: 5 });
  await ok("POST", "products", [["Double needle machine DN-200 with servo motor and table", 5200000, 3000000], ["Bearing set", 125050, 50000]].map(([name, price, cost]) => ({ name, hsn: "8452", price, cost, gst_pct: 18, active: true })));
  const products = ((await call("GET", "products", "admin")).data as { id: string; name: string }[]).sort((a, b) => b.name.localeCompare(a.name)); // double needle first
  const make = (lines: object[], role = "admin") => ok("POST", "quotes", { customer_id: customer, export: false, notes: "Delivery in 7 days", valid_until: "2099-01-01", lines }, role);
  quote = (await make([{ ...line("Double needle machine DN-200 with servo motor and table", 5200000, 0), product_id: products[0].id }, { ...line("Bearing set", 125050, 0, 12, 3), product_id: products[1].id }])).id;
  low = (await make([{ ...line("Cheap", 100, 0), product_id: null }], "sales")).id;
});
after(async () => { globalThis.fetch = realFetch; await sql.end(); });

it("writes amounts in Indian words", () => {
  assert.equal(inWords(123450), "Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only");
  assert.equal(inWords(1_05_00_019_00), "Rupees One Crore Five Lakh Nineteen Only");
  assert.equal(inWords(0), "Rupees Zero Only");
});
it("sends a draft quotation as a PDF and marks it sent", async () => {
  await heard(new Date());
  assert.equal((await call("POST", `quotes/${low}/send`, "sales", {})).status, 409); // below the lowest margin
  assert.equal((await call("GET", `quotes/${low}/pdf`, "admin")).status, 409);
  assert.equal((await call("POST", `quotes/${quote}/send`, "service", {})).status, 403);
  const r = await call("POST", `quotes/${quote}/send`, "sales", { text: "Here is your quotation" });
  assert.equal(r.status, 200, r.bytes.toString());
  const sent = posts.at(-1) as unknown as { type: string; document: { filename: string; caption: string } };
  assert.equal(sent.type, "document");
  assert.match(sent.document.filename, /^QT-.*\.pdf$/);
  assert.equal(sent.document.caption, "Here is your quotation");
  assert.equal((await call("GET", `quotes/${quote}`, "sales")).data.status, "sent");
  const chat = (await call("GET", `customers/${customer}/messages`, "sales")).data.messages.at(-1);
  assert.equal(chat.files[0].mime, "application/pdf");
  assert.equal((await call("GET", `files/${chat.files[0].id}`, "sales")).bytes.subarray(0, 4).toString(), "%PDF");
});
it("makes every document as a PDF, for the right roles only", async () => {
  await call("POST", `quotes/${quote}/status`, "admin", { status: "accepted" });
  invoice = (await call("POST", `quotes/${quote}/invoice`, "accounts", { due_days: 15 })).data.id;
  assert.equal((await call("POST", `quotes/${quote}/payments`, "accounts", { amount: 2000000, paid_on: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), method: "UPI", note: "Ref 4471" })).status, 200);
  const paid = (await call("GET", `quotes/${quote}/payments`, "accounts")).data[0];
  payment = paid.id;
  assert.match(paid.number, /^RCT\/\d\d-\d\d\/0001$/);
  bill = (await call("POST", "bills", "accounts", { payee: "Print World", category: "Marketing", source: "Exhibition", amount: 1180000, gst: 180000, bill_no: "=PW-9", billed_on: "2026-12-01", due_on: null, paid_on: null })).data.id;
  const docs: [string, string[]][] = [[`quotes/${quote}`, ["admin", "sales", "accounts"]], [`invoices/${invoice}`, ["admin", "accounts"]], [`payments/${payment}`, ["admin", "accounts"]], [`bills/${bill}`, ["admin", "accounts"]]];
  for (const [url, allowed] of docs) for (const role of Object.keys(who)) {
    const r = await call("GET", `${url}/pdf`, role);
    assert.equal(r.status, allowed.includes(role) ? 200 : 403, `${role} ${url}`);
    if (r.status === 200) { assert.equal(r.bytes.subarray(0, 4).toString(), "%PDF"); keep(`${url.split("/")[0]}.pdf`, r.bytes); }
  }
  assert.equal((await call("POST", `bills/${bill}/send`, "admin", {})).status, 404); // our own expense, never for a customer
});
it("lets accounts send an invoice without opening the chat, and needs a template after 24 hours", async () => {
  assert.equal((await call("POST", `invoices/${invoice}/send`, "accounts", {})).status, 200);
  assert.equal((await call("GET", `customers/${customer}/messages`, "accounts")).status, 404);
  assert.equal((await call("POST", `invoices/${invoice}/send`, "sales", {})).status, 403);
  await heard(new Date(Date.now() - 2 * 864e5));
  assert.equal((await call("GET", `customers/${customer}/documents`, "accounts")).data.open, false);
  assert.equal((await call("POST", `invoices/${invoice}/send`, "accounts", {})).status, 409);
  const [template, ...more] = (await call("GET", "whatsapp/templates?document=1", "accounts")).data;
  assert.deepEqual([template.name, more.length], ["invoice_ready", 0]);
  assert.equal((await call("POST", `invoices/${invoice}/send`, "accounts", { template: { ...template, params: ["Hitesh"] } })).status, 200);
  const { components } = (posts.at(-1) as unknown as { template: { components: { type: string; parameters: { document?: { id: string } }[] }[] } }).template;
  assert.deepEqual([components[0].type, components[0].parameters[0].document?.id, components[1].type], ["header", "media-1", "body"]);
});
it("lists what each role can send", async () => {
  const kinds = async (role: string) => { const r = await call("GET", `customers/${customer}/documents`, role); return r.data.documents?.map((d: { kind: string }) => d.kind) ?? r.status; };
  assert.deepEqual(await kinds("accounts"), ["invoices", "payments", "quotes"]);
  assert.deepEqual(await kinds("sales"), ["quotes"]);
  assert.equal(await kinds("marketing"), 403);
});
it("downloads both reports as Excel, PDF and CSV", async () => {
  for (const [report, allowed] of [["accounts", "accounts"], ["marketing", "marketing"]]) {
    const month = report === "accounts" ? "?month=2026-12" : "";
    for (const format of ["xlsx", "pdf", "csv"]) {
      assert.equal((await call("GET", `${report}/${format}${month}`, "sales")).status, 403);
      const r = await call("GET", `${report}/${format}${month}`, allowed);
      assert.equal(r.status, 200, r.bytes.toString().slice(0, 200));
      keep(`${report}.${format}`, r.bytes);
      if (format !== "xlsx") continue;
      const files = unzipSync(new Uint8Array(r.bytes)), sheets = Object.keys(files).filter((f) => f.includes("worksheets/"));
      assert.equal(sheets.length, report === "accounts" ? 5 : 6);
      const all = sheets.map((f) => strFromU8(files[f])).join("");
      if (report === "accounts") assert.ok(all.includes("=PW-9") && !all.includes("<f>"));
      else assert.ok(all.includes("&amp; Sons"));
    }
  }
});
