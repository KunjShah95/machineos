/** Creates a demo workspace with made-up customers. Local databases only. `npm run seed` */
import { sql, tenantDb } from "../src/server/db.ts";
import { env } from "../src/server/env.ts";
import { hashPassword } from "../src/server/security.ts";

if (!["127.0.0.1", "localhost"].includes(new URL(env.databaseUrl).hostname)) throw new Error("The demo login is public knowledge, so it only goes into a local database.");
const email = "demo@machineos.test";
const password = "demo-machine-2026";
const [exists] = await sql`select 1 from login_lookup(${email})`;
if (!exists) {
  const [{ id: user }] = await sql`select create_workspace('Sahyog Stitching (demo)', 'Demo Admin', ${email}, ${await hashPassword(password)}) as id`;
  await sql`select session_start('seed', ${user})`;
  const [{ tenant_id }] = await sql`select tenant_id from session_lookup('seed')`;
  await sql`select session_end('seed')`;
  const ago = (hours) => new Date(Date.now() - hours * 3600_000);
  const day = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA");
  await tenantDb(tenant_id, async (tx) => {
    const people = [
      ["Meera Patel", "Narmada Packaging", "910000000001", "Surat", "qualified", 2, [["in", 3, "Namaste, FIBC bag ke liye 5 machine chahiye, double needle"], ["out", 2.6, "Namaste Meera ji. Chain stitch or lock stitch?"], ["in", 0.4, "Chain stitch. Rate bhejo, March end tak delivery chahiye"], ["in", 0.3, "Three-phase motor ke saath"]]],
      ["Joseph Mwangi", "Coastline Sacks", "254000000002", "Mombasa", "quoted", 0, [["in", 30, "Please quote CIF Mombasa for 2 overlock machines"], ["out", 28, "Quotation sent by email. It is valid for 15 days."]]],
      ["હિતેશ શાહ", "Shah Polyweave", "910000000003", "Rajkot", "new", 1, [["in", 1.5, "જમ્બો બેગ માટે ૩ સિલાઈ મશીન જોઈએ છે. ભાવ મોકલશો."]]],
      ["Farida Khan", "Khan Bags", "910000000004", "Indore", "won", 1, [["out", 50, "Your machine was dispatched today."], ["in", 5, "Machine received. Lower thread is breaking, please help"]]],
      ["Arun Nair", "Malabar Bulk Bags", "910000000005", "Kochi", "follow_up", 0, [["out", 96, "Did you get a chance to look at the revised quote?"]]],
    ];
    const ids = [];
    for (const [name, company, phone, city, stage, unread, chat] of people) {
      const inbound = chat.filter((m) => m[0] === "in").map((m) => m[1]);
      const [c] = await tx`insert into customers ${tx({ tenant_id, name, company, phone, city, stage, unread, owner_id: user, last_inbound_at: inbound.length ? ago(Math.min(...inbound)) : null, last_message_at: ago(chat.at(-1)[1]) })} returning id`;
      ids.push(c.id);
      for (const [direction, h, body] of chat) await tx`insert into messages ${tx({ tenant_id, customer_id: c.id, direction, kind: "text", body, status: direction === "in" ? "received" : "read", sent_by: direction === "in" ? null : user, at: ago(h) })}`;
    }
    const tasks = [["Send double-needle quote", "todo", "high", day(0), 0], ["Ask Shah Polyweave: single or double needle?", "todo", "normal", day(1), 2], ["Prepare proforma invoice for Mombasa", "doing", "normal", day(3), 1], ["Service visit for thread breaking", "doing", "high", day(-1), 3], ["Waiting for LC draft", "waiting", "normal", null, 1], ["Dispatch photos sent", "done", "low", null, 3]];
    for (const [i, [title, stage, priority, due_on, c]] of tasks.entries()) await tx`insert into tasks ${tx({ tenant_id, title, stage, priority, due_on, customer_id: ids[c], assignee_id: user, created_by: user, position: i + 1 })}`;
  });
}
// One sign-in per role, plus a group, so every screen can be tried. Added to older demo workspaces too.
const team = [["Asha Desai", "sales", "sales@machineos.test"], ["Sunil Parmar", "service", "service@machineos.test"]];
const [{ id: boss }] = await sql`select id from login_lookup(${email})`;
if (!(await sql`select 1 from login_lookup(${team[0][2]})`).length) {
  await sql`select session_start('seed', ${boss})`;
  const [{ tenant_id }] = await sql`select tenant_id from session_lookup('seed')`;
  await sql`select session_end('seed')`;
  const password_hash = await hashPassword(password);
  await tenantDb(tenant_id, async (tx) => {
    const ids = [];
    for (const [name, role, mail] of team) ids.push((await tx`insert into users ${tx({ tenant_id, name, role, email: mail, password_hash })} returning id`)[0].id);
    const [asha, sunil] = ids;
    await tx`update customers set owner_id = ${asha} where name in ('Meera Patel', 'Arun Nair')`;
    await tx`update customers set owner_id = null where name = 'હિતેશ શાહ'`;
    await tx`update tasks set assignee_id = ${asha} where title = 'Send double-needle quote'`;
    await tx`update tasks set assignee_id = ${sunil} where title = 'Service visit for thread breaking'`;
    const [chat] = await tx`insert into chats ${tx({ tenant_id, kind: "group", name: "Dispatch and service", created_by: boss })} returning id`;
    for (const user_id of [boss, asha, sunil]) await tx`insert into chat_members ${tx({ tenant_id, chat_id: chat.id, user_id, admin: user_id === boss })}`;
    const say = (sender_id, body) => tx`insert into chat_messages ${tx({ tenant_id, chat_id: chat.id, sender_id, kind: "text", body })}`;
    await say(boss, "Farida ji's machine reached Indore. @Sunil Parmar can you visit this week?");
    await say(sunil, "Yes, Thursday morning. I will carry a spare looper.");
    await say(asha, "Please share a photo after the repair, I will send it to the customer.");
  });
}
const office = [["Nisha Rao", "marketing", "marketing@machineos.test"], ["Kiran Joshi", "accounts", "accounts@machineos.test"]];
if (!(await sql`select 1 from login_lookup(${office[0][2]})`).length) {
  await sql`select session_start('seed', ${boss})`;
  const [{ tenant_id }] = await sql`select tenant_id from session_lookup('seed')`;
  await sql`select session_end('seed')`;
  const password_hash = await hashPassword(password);
  await tenantDb(tenant_id, async (tx) => { for (const [name, role, mail] of office) await tx`insert into users ${tx({ tenant_id, name, role, email: mail, password_hash })}`; });
}
// Price list, orders, machines and stock, so the factory screens have something to show.
await sql`select session_start('seed', ${boss})`;
const [{ tenant_id: works }] = await sql`select tenant_id from session_lookup('seed')`;
await sql`select session_end('seed')`;
await tenantDb(works, async (tx) => {
  if ((await tx`select 1 from products limit 1`).length) return;
  const day = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA"), tenant_id = works, created_by = boss;
  await tx`select workspace_setup('manufacturer', ${["quotes", "money", "reminders", "marketing", "attendance", "orders", "service", "stock", "ai"]})`;
  const products = await tx`insert into products ${tx([["ST 100 double needle", 18500000], ["OL 40 overlock", 9200000]].map(([name, price]) => ({ tenant_id, name, hsn: "8452", price, cost: Math.round(price * 0.7), gst_pct: 18 })))} returning id, name, price::float8`;
  const materials = await tx`insert into materials ${tx([["Steel frame", "piece", 4, "Rajkot Castings"], ["Servo motor 550 W", "piece", 5, "Ahmedabad Motors"], ["Mild steel sheet", "kg", 200, "Rajkot Castings"]].map(([name, unit, min_level, supplier]) => ({ tenant_id, name, unit, min_level, supplier, supplier_phone: "910000000009" })))} returning id`;
  await tx`insert into stock_moves ${tx([12, 6, 340].map((qty, i) => ({ tenant_id, material_id: materials[i].id, qty, why: "count", about: "", by_user: boss })))}`;
  await tx`insert into recipes ${tx([[0, 0, 1], [0, 1, 1], [0, 2, 38.5], [1, 1, 1], [1, 2, 22]].map(([p, m, qty]) => ({ tenant_id, product_id: products[p].id, material_id: materials[m].id, qty })))}`;
  const quote = async (n, name, p, qty, status, terms) => {
    const [{ id: customer_id }] = await tx`select id from customers where name = ${name}`, x = products[p], taxable = x.price * qty, gst = Math.round(taxable * 0.18);
    const line = { product_id: x.id, name: x.name, hsn: "8452", qty, price: x.price, gst_pct: 18, discount_pct: 0, cost: Math.round(x.price * 0.7) };
    const [q] = await tx`insert into quotes ${tx({ tenant_id, number: `QT/DEMO/${n}`, customer_id, created_by, lines: tx.json([line]), taxable, gst, total: taxable + gst, cost: Math.round(taxable * 0.7), needs_approval: false, valid_until: day(15), status, terms: tx.json(terms), accepted_at: status === "accepted" ? new Date() : null })} returning id`;
    return { id: q.id, number: `QT/DEMO/${n}`, customer_id };
  };
  await quote("0001", "Meera Patel", 0, 5, "sent", { advance: 40, delivery_days: 45, warranty_months: 12, installation: "included", freight: "excluded" });
  for (const [n, name, p, qty, stage, due] of [["0002", "Joseph Mwangi", 1, 2, "testing", 6], ["0003", "Arun Nair", 0, 4, "confirmed", 20], ["0004", "Farida Khan", 0, 1, "making", -2]]) {
    const q = await quote(n, name, p, qty, "accepted", { delivery_days: 30 });
    const [o] = await tx`insert into orders ${tx({ tenant_id, quote_id: q.id, number: q.number, stage, promised_on: day(due), materials_used_at: stage === "confirmed" ? null : new Date() })} returning id`;
    await tx`insert into order_events ${tx({ tenant_id, order_id: o.id, stage, by_user: boss })}`;
  }
  const [farida] = await tx`select id from customers where name = 'Farida Khan'`;
  await tx`insert into machines ${tx([["SS-2291", "ST 100 double needle", farida.id, -30, 335, 5], ["SS-1874", "OL 40 overlock", farida.id, -400, -35, -3]].map(([serial, model, customer_id, on, until, next]) => ({ tenant_id, serial, model, customer_id, installed_on: day(on), warranty_until: day(until), service_months: 6, next_service_on: day(next), created_by })))}`;
});
// The factory floor, loading, direct sales and money, made through the app's own routes so every rule has been followed.
if (!(await tenantDb(works, (tx) => tx`select 1 from jobs limit 1`)).length) {
  const { handle } = await import("../src/server/routes.ts"), { sha256 } = await import("../src/server/security.ts");
  const token = crypto.randomUUID();
  await sql`select session_start(${sha256(token)}, ${boss})`;
  const go = async (method, path, body) => {
    const data = body && Buffer.from(JSON.stringify(body)), headers = { cookie: `machineos_session=${token}`, ...(data && { "content-type": "application/json", "content-length": String(data.length) }) };
    const res = await handle(new Request(`http://seed/api/${path}`, { method, headers, body: data })), out = await res.json();
    if (!res.ok) throw new Error(`${method} ${path}: ${out.message}`);
    return out;
  };
  const day = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const address = "Plot 14, GIDC Estate, Phase 2, Ahmedabad 382445";
  await go("PUT", "business", { legal_name: "Sahyog Stitching Machines (demo)", address, gstin: "24ABCDE1234F1Z5", state_code: "24", bank: "Demo Bank, A/c 0000 1111 2222, IFSC DEMO0000001", terms: "Goods once sold are not taken back.", upi: "sahyog@demobank", min_margin: 15 });
  await go("POST", "products", [["Looper set", 185000, 90000, "Set"], ["Needle pack of 10", 45000, 22000, "Packet"]].map(([name, price, cost, unit]) => ({ name, hsn: "8452", price, cost, gst_pct: 18, unit })));
  const products = Object.fromEntries((await go("GET", "products")).map((p) => [p.name, p]));
  for (const [name, qty] of [["ST 100 double needle", 0], ["OL 40 overlock", 3], ["Looper set", 40], ["Needle pack of 10", 120]]) await go("POST", `stock/products/${products[name].id}/count`, { qty });
  for (const [name, work] of [["Ramesh Solanki", "Fitter"], ["Bhavna Chauhan", "Wiring"], ["Imtiyaz Shaikh", "Testing"]]) await go("POST", "jobs/workers", { name, work });
  const orders = Object.fromEntries((await go("GET", "orders")).map((o) => [o.customer, o]));
  await tenantDb(works, async (tx) => { for (const [name, address, state_code] of [["Arun Nair", "SIDCO Industrial Area, Kochi 682024", "32"], ["Farida Khan", "7 Sanwer Road, Indore 452015", "23"], ["Meera Patel", "Udhna Road, Surat 394210", "24"], ["Joseph Mwangi", "Shimanzi Road, Mombasa", ""]]) await tx`update customers set ${tx({ address, state_code })} where name = ${name}`; });
  const cards = async (who, qty, serial_from) => { await go("POST", `orders/${orders[who].id}/jobs`, { line: 0, qty, each: true, serial_from, due_on: null }); return (await go("GET", `orders/${orders[who].id}`)).jobs; };
  const work = async (job, upto) => { const n = (await go("GET", `jobs/${job.id}`)).steps.length; for (let step = 0; step < Math.min(n, upto); step++) for (const action of step + 1 === upto && upto < n ? ["start"] : ["start", "finish"]) await go("POST", `jobs/${job.id}/step`, { action, step }); };
  const mombasa = await cards("Joseph Mwangi", 2, "OL-3101"), kochi = await cards("Arun Nair", 4, "SS-2301"), indore = await cards("Farida Khan", 1, "SS-2297");
  for (const j of mombasa) await work(j, 99);
  await work(kochi[0], 3); await work(kochi[1], 1); await work(indore[0], 4);
  await go("POST", `jobs/${indore[0].id}/step`, { action: "problem", note: "Servo motor makes a noise" });
  const load = await go("POST", `orders/${orders["Joseph Mwangi"].id}/dispatches`);
  await go("POST", `dispatches/${load.id}/scan`, { code: mombasa[0].serial });
  await go("POST", "jobs", { product_id: products["OL 40 overlock"].id, qty: 2, each: true, serial_from: "OL-3201", due_on: day(9) });
  const sale = (buyer, channel, name, qty, paid, more = {}) => go("POST", "sales", { buyer, channel, lines: [{ product_id: products[name].id, name, hsn: "8452", unit: products[name].unit, qty, price: Math.round(products[name].price * 1.18), gst_pct: 18 }], deliver: false, ship_to: null, invoice: true, paid: paid && { amount: Math.round(products[name].price * 1.18) * qty, method: paid }, ...more });
  await sale({}, "Counter", "Needle pack of 10", 6, "Cash");
  await sale({ name: "Vikram Tailors", phone: "910000000011", city: "Vadodara", state_code: "24" }, "Counter", "Looper set", 2, "UPI");
  await sale({ name: "Lakshmi Garments", phone: "910000000012", city: "Coimbatore", state_code: "33", address: "12 Mill Road" }, "Website", "Looper set", 4, "UPI", { ref: "WEB-1042", deliver: true });
  const bill = async (who, paid) => { const q = orders[who].quote_id; await go("POST", `quotes/${q}/invoice`, { due_days: 0 }); for (const [n, amount, method] of paid) await go("POST", `quotes/${q}/payments`, { amount, paid_on: day(n), method, note: "" }); };
  await bill("Arun Nair", [[-12, 9000000, "NEFT"], [-6, 14500000, "NEFT"], [-1, 6200000, "UPI"]]);
  await bill("Farida Khan", [[-9, 5000000, "UPI"], [-4, 8800000, "NEFT"], [-3, 2300000, "UPI"]]);
  // The app itself can never change an invoice's dates, so the owner of this local database makes one of them old.
  const { default: postgres } = await import("postgres"), url = new URL(env.databaseUrl);
  url.username = "owner"; url.password = "";
  const owner = postgres(url.href, { max: 1 });
  await owner`update invoices set due_on = ${day(-5)}, issued_on = ${day(-20)} where quote_id = ${orders["Farida Khan"].quote_id}`;
  await owner.end();
  await go("POST", "bills", { payee: "Rajkot Castings", category: "Material", source: "", amount: 4720000, gst: 720000, bill_no: "RC-881", billed_on: day(-20), due_on: day(1), paid_on: null });
  await sql`select session_end(${sha256(token)})`;
}
console.log(`${exists ? "Already there" : "Created"}: ${[email, ...[...team, ...office].map((m) => m[2])].join(", ")} / ${password}`);
await sql.end();
