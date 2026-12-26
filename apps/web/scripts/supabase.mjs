/**
 * Moves everything to Supabase: tables, the app's own login, a private place for files, then your data and files.
 *   npm run supabase                 move what is in the local database
 *   npm run supabase -- --empty      set up only, start without any data
 *   npm run supabase -- --with-demo  move demo companies too (their password is public)
 *   npm run supabase -- --new-password  give the app's login a new password
 * Needs MIGRATION_URL, SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local. Nothing local is changed or deleted.
 * Safe to run again: it never writes over data that is already there.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { bucket } from "../src/server/bucket.ts";
import { connection } from "../src/server/connect.ts";
import { env } from "../src/server/env.ts";
import { migrate } from "./migrate.mjs";

const has = (flag) => process.argv.includes(`--${flag}`);
const stop = (why) => { throw new Error(why); };
const open = (url, more) => postgres(url, { ...connection(url), max: 1, onnotice: () => {}, connection: { TimeZone: "UTC" }, ...more });
const SKIP = ["migrations", "sessions", "owner_sessions"]; // people sign in again
const APP = "machineos_app";

/** Everything the public web API could still reach. Must be nothing. */
const reachable = (sql) => sql`
  with r as (select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role'))
  select r.rolname || ' can reach ' || c.relname as what from r, pg_class c where c.relnamespace = 'public'::regnamespace
    and case when c.relkind = 'S' then has_sequence_privilege(r.rolname, c.oid, 'usage, select, update') when c.relkind in ('r', 'p', 'v', 'm') then has_table_privilege(r.rolname, c.oid, 'select, insert, update, delete, truncate') else false end
  union all select r.rolname || ' can run ' || p.proname from r, pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege(r.rolname, p.oid, 'execute')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all select c.relname || ' has no row security' from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity`;

const tablesOf = async (sql) => (await sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`).map((r) => r.relname).filter((t) => !SKIP.includes(t));
const sums = async (sql, tables) => {
  const out = {};
  for (const t of tables) out[t] = (await sql`select count(*) || ':' || coalesce(sum(('x' || left(md5(t::text), 15))::bit(60)::bigint), 0) as s from ${sql(t)} t`)[0].s;
  return out;
};
const rows = (s) => Number(s.split(":")[0]);

async function copy(from, to, tables) {
  // One moment in time on this side, all or nothing on the other.
  await from.begin("isolation level repeatable read read only", (src) => to.begin(async (dst) => {
    const links = await dst`select conrelid::regclass::text as t, conname from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and not condeferrable`;
    for (const l of links) await dst.unsafe(`alter table ${l.t} alter constraint "${l.conname}" deferrable initially deferred`);
    for (const t of tables) {
      await dst`alter table ${dst(t)} disable trigger user`; // the results of triggers are copied, so they must not run twice
      const cols = (await dst`select attname from pg_attribute where attrelid = ${t}::regclass and attnum > 0 and not attisdropped and attgenerated = '' order by attnum`).map((c) => c.attname);
      for await (const part of src`select row_to_json(t)::text as j from ${src(t)} t`.cursor(500)) {
        await dst`insert into ${dst(t)} (${dst(cols)}) overriding system value select ${dst(cols)} from json_populate_recordset(null::${dst(t)}, ${`[${part.map((p) => p.j).join(",")}]`}::text::json)`;
      }
    }
    await dst`set constraints all immediate`;
    for (const t of tables) await dst`alter table ${dst(t)} enable trigger user`;
    for (const l of links) await dst.unsafe(`alter table ${l.t} alter constraint "${l.conname}" not deferrable`);
    for (const s of await dst`select a.attrelid::regclass::text as t, a.attname as c from pg_attribute a join pg_class k on k.oid = a.attrelid where k.relnamespace = 'public'::regnamespace and a.attidentity <> ''`) {
      await dst.unsafe(`select setval(pg_get_serial_sequence('${s.t}', '${s.c}'), greatest((select max("${s.c}") from ${s.t}), 1), (select count(*) > 0 from ${s.t}))`);
    }
    const [before, after] = [await sums(src, tables), await sums(dst, tables)];
    const wrong = tables.filter((t) => before[t] !== after[t]);
    if (wrong.length) stop(`These tables didn't arrive the same, so nothing was saved: ${wrong.join(", ")}`);
    console.log(`Moved ${Object.values(after).reduce((n, s) => n + rows(s), 0)} records in ${tables.filter((t) => rows(after[t])).length} tables. Every record was compared and matches.`);
  }));
}

async function main() {
  const url = process.env.MIGRATION_URL;
  if (!url || !env.supabaseUrl || !env.supabaseKey) stop("Add MIGRATION_URL, SUPABASE_URL and SUPABASE_SECRET_KEY to .env.local first. README.md says where to find each one.");
  const files = bucket();
  const db = open(url);
  let source;
  try {
    const [{ foreign: other }] = await db`select to_regclass('public.migrations') is null and exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') as foreign`;
    if (other) stop("This Supabase project already has other tables in it. Use a new, empty project.");

    // The source is checked before anything is made on the other side.
    if (!has("empty")) {
      source = open(process.env.SOURCE_URL || "postgres://owner@127.0.0.1:5544/machineos", { connect_timeout: 5 });
      await source`select 1`.catch(() => stop('The local database isn\'t running. Start it with "npm run db", or use "npm run supabase -- --empty" to begin without data.'));
      const [{ demo }] = await source`select exists (select 1 from users where email like '%@machineos.test') as demo`;
      if (demo && !has("with-demo")) stop('The local database holds the demo company, and its password is public. Use "-- --empty" to begin clean, or "-- --with-demo" to move it anyway.');
    }

    // The app's own login: it can't skip row security, unlike the admin login used here.
    const [role] = await db`select rolsuper or rolbypassrls as strong from pg_roles where rolname = ${APP}`;
    if (role?.strong) stop(`The login ${APP} can skip row security, so companies could see each other's data. Remove that right first.`);
    const target = new URL(url), known = env.databaseUrl && new URL(env.databaseUrl);
    let appUrl = role && known.hostname === target.hostname && known.username.split(".")[0] === APP && !has("new-password") ? env.databaseUrl : "";
    if (role && !appUrl && !has("new-password")) stop(`The login ${APP} exists, but its address isn't in .env.local. Put it in DATABASE_URL, or use "-- --new-password" (servers that use the old one stop working).`);
    if (!appUrl) {
      const password = randomBytes(24).toString("hex");
      await db.unsafe(`${role ? "alter" : "create"} role ${APP} ${role ? "" : "login "}password '${password}'`);
      target.username = [APP, ...target.username.split(".").slice(1)].join("."); target.password = password;
      appUrl = target.href;
      const old = readFileSync(".env.local", "utf8");
      writeFileSync(".env.local", `${old.replace(/^DATABASE_URL=.*\n?/gm, "").replace(/\n*$/, "\n")}DATABASE_URL=${appUrl}\n`, { mode: 0o600 });
      console.log("Made the app's own login. Its address is in .env.local as DATABASE_URL.");
    }

    await migrate(url);
    const left = await reachable(db);
    if (left.length) stop(`Stopped before moving any data. The public web API could reach this:\n  ${left.slice(0, 10).map((l) => l.what).join("\n  ")}`);
    console.log("Checked: Supabase's public web API can't reach any table or function.");
    console.log(await files.prepare(env.maxUploadMb * 1024 * 1024) ? `Made the private bucket "${env.bucket}".` : `The bucket "${env.bucket}" is there and private.`);

    if (source) {
      const names = async (sql) => (await sql`select name from migrations order by 1`).map((m) => m.name).join();
      if (await names(source) !== await names(db)) stop('The local database is older than the code. Run "npm run db" first.');
      const tables = await tablesOf(source);
      if (Object.values(await sums(db, tables)).some(rows)) console.log("Supabase already holds data, so no records were moved or changed.");
      else await copy(source, db, tables);

      let sent = 0; const lost = [];
      for (const { storage_key: key } of await db`select storage_key from files where storage_key is not null`) {
        const at = path.resolve(env.storageDir, key);
        if (existsSync(at)) { await files.save(key, readFileSync(at), true); sent++; }
        else if (!await files.load(key).then(() => true, (e) => { if ([400, 404].includes(e.status)) return false; throw e; })) lost.push(key);
      }
      console.log(`Moved ${sent} files.${lost.length ? ` ${lost.length} files are in the records but not on this computer:\n  ${lost.slice(0, 10).join("\n  ")}` : ""}`);
    }

    // Last: come in the way the app does. A new login can take a few seconds to reach the pooler.
    for (let i = 0; ; i++) {
      const app = open(appUrl);
      try {
        const [me] = await app`select current_user as name, (select rolsuper or rolbypassrls from pg_roles where rolname = current_user) as strong, (select count(*)::int from customers) as seen`;
        if (me.name !== APP || me.strong || me.seen) stop("The app's login can see data without a company. Don't use this database until that is fixed.");
        break;
      } catch (e) { if (i > 8 || !e.code) throw e; await new Promise((r) => setTimeout(r, 2000)); } finally { await app.end(); }
    }
    console.log(`
Done. The app on this computer now uses Supabase: restart it.
On your server, set the same DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY and TOKEN_KEY.
TOKEN_KEY must be the same as before, or WhatsApp and phone codes stop working.
Don't put MIGRATION_URL on the server. It can change everything.`);
  } finally { await Promise.all([db.end(), source?.end()]); }
}
main().catch((e) => { console.error(`\n${e.message}`); process.exitCode = 1; });
