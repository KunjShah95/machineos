/** What keeps the app safe on Supabase: a closed web API, encryption, and private files. */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, it } from "node:test";
import postgres from "postgres";
import { bucket } from "./bucket.ts";
import { connection } from "./connect.ts";

const owner = postgres("postgres://owner@127.0.0.1:5544/machineos_test", { max: 1, onnotice: () => {} });
const files = new Map<string, Buffer>(), buckets = new Map<string, { public: boolean; file_size_limit?: number }>();
let server: Server, url = "";
before(async () => {
  server = createServer(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const p of req) parts.push(p as Buffer);
    const body = Buffer.concat(parts), path = req.url!.replace("/storage/v1/", ""), say = (status: number, data: object | Buffer) => { res.writeHead(status); res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
    // Supabase answers 400 and puts the real code inside. A new kind of key sent as a signed token is refused.
    const missing = () => say(400, { statusCode: "404", message: "not found" });
    if (req.headers.apikey !== "sb_secret_x" || req.headers.authorization) return say(401, { message: "Invalid API key" });
    if (path === "bucket") { const b = JSON.parse(body.toString()); buckets.set(b.id, b); return say(200, {}); }
    if (path.startsWith("bucket/")) { const b = buckets.get(path.slice(7)); return b ? say(200, b) : missing(); }
    if (req.method === "POST") { files.set(path, body); return say(200, {}); }
    if (req.method === "DELETE") { for (const p of JSON.parse(body.toString()).prefixes) files.delete(`${path}/${p}`); return say(200, []); }
    const file = files.get(path);
    return file ? say(200, file) : missing();
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => { server.close(); await owner.end(); });

it("shuts the public web API out of every table and function, old and new", async () => {
  // In a database of its own: this locks every table, which would block the other tests.
  const name = `machineos_lock_${randomUUID().slice(0, 8)}`, undo = new Error("undo");
  await owner.unsafe(`create database ${name}`);
  const own = postgres(`postgres://owner@127.0.0.1:5544/${name}`, { max: 1, onnotice: () => {} });
  try {
    await assert.rejects(own.begin(async (tx) => {
      // As on Supabase, where the web API gets rights on everything new.
      await tx.unsafe("create role anon; alter default privileges in schema public grant all on tables to anon; alter default privileges in schema public grant all on functions to anon");
      const open = async () => (await tx`select (select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and has_table_privilege('anon', oid, 'select, insert, update, delete, truncate'))
        + (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')) as n`)[0].n;
      for (const f of readdirSync("db").sort()) {
        if (f === "019_api_lock.sql") assert.ok(await open() > 50);
        await tx.unsafe(readFileSync(`db/${f}`, "utf8"));
      }
      await tx.unsafe("create table later (a int); create function later_f() returns int language sql as 'select 1'");
      assert.equal(await open(), 0);
      throw undo;
    }), undo);
  } finally { await own.end(); await owner.unsafe(`drop database ${name}`); }
});
it("has row security on every table", async () => {
  assert.deepEqual([...await owner`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`], []);
});
it("always encrypts a Supabase connection and refuses the port that mixes up answers", () => {
  assert.deepEqual(connection("postgres://a:b@aws-0-ap-south-1.pooler.supabase.com:5432/postgres", ""), { ssl: "require" });
  assert.deepEqual(connection("postgres://a:b@db.abc.supabase.co:5432/postgres", ""), { ssl: "require" });
  assert.deepEqual(connection("postgres://a:b@127.0.0.1:5544/machineos", ""), {});
  const pem = "-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----"; // how a host's settings page often saves it
  assert.deepEqual(connection("postgres://a:b@db.abc.supabase.co:5432/postgres", pem).ssl, { ca: pem.replaceAll("\\n", "\n"), rejectUnauthorized: true });
  assert.throws(() => connection("postgres://a:b@aws-0-ap-south-1.pooler.supabase.com:6543/postgres", ""), /5432/);
});
it("saves, opens and removes a file, and says when one is missing", async () => {
  const b = bucket(url, "sb_secret_x", "box")!, data = Buffer.from([0, 255, 10, 13, 7]);
  await b.save("t/1", data);
  assert.deepEqual(await b.load("t/1"), data);
  await b.remove("t/1");
  await assert.rejects(b.load("t/1"), { status: 404 });
});
it("makes a private bucket once, and refuses a public one", async () => {
  const b = bucket(url, "sb_secret_x", "new")!;
  assert.equal(await b.prepare(100), true);
  assert.deepEqual([buckets.get("new")!.public, buckets.get("new")!.file_size_limit], [false, 100]);
  assert.equal(await b.prepare(100), false);
  buckets.set("new", { public: true });
  await assert.rejects(b.prepare(100), /public/);
});
it("stops when only half is set up, or the public key is used", () => {
  assert.equal(bucket("", "", "x"), null);
  assert.throws(() => bucket(url, "", "x"), /both/);
  assert.throws(() => bucket(url, "sb_publishable_x", "x"), /secret key/);
});
