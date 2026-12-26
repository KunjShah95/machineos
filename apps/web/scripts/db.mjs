/**
 * Local database in .data/pg on port 5544, separate from any PostgreSQL you already run.
 *   npm run db          create, start and migrate
 *   npm run db:stop     stop it
 * With MIGRATION_URL set (production), it only runs the migrations.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

const PORT = 5544;
const data = path.resolve(".data/pg");
const bin = (name) => path.join(process.env.PGBIN ?? (process.platform === "win32" ? "C:/Program Files/PostgreSQL/18/bin" : ""), name);
const running = () => { try { execFileSync(bin("pg_ctl"), ["-D", data, "status"], { stdio: "ignore" }); return true; } catch { return false; } };

async function migrate(url) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`create table if not exists migrations (name text primary key, at timestamptz default now())`;
  for (const name of readdirSync("db").filter((f) => f.endsWith(".sql")).sort()) {
    const [done] = await sql`select 1 from migrations where name = ${name}`;
    if (done) continue;
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(path.join("db", name), "utf8"));
      await tx`insert into migrations (name) values (${name})`;
    });
    console.log(`Applied ${name} to ${new URL(url).pathname.slice(1)}`);
  }
  await sql.end();
}

if (process.argv[2] === "stop") {
  if (running()) execFileSync(bin("pg_ctl"), ["-D", data, "-m", "fast", "stop"], { stdio: "inherit" });
} else if (process.env.MIGRATION_URL) {
  await migrate(process.env.MIGRATION_URL);
} else {
  if (!existsSync(path.join(data, "PG_VERSION"))) {
    mkdirSync(data, { recursive: true });
    execFileSync(bin("initdb"), ["-D", data, "-U", "owner", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
  }
  if (!running()) {
    spawn(bin("pg_ctl"), ["-D", data, "-l", path.resolve(".data/pg.log"), "-o", `-p ${PORT} -c listen_addresses=127.0.0.1`, "start"], { stdio: "ignore", detached: true }).unref();
  }
  const url = (db) => `postgres://owner@127.0.0.1:${PORT}/${db}`;
  let admin;
  for (let i = 0; ; i++) {
    try { admin = postgres(url("postgres"), { max: 1, onnotice: () => {} }); await admin`select 1`; break; }
    catch (e) { await admin?.end(); if (i > 40) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }
  if (!(await admin`select 1 from pg_roles where rolname = 'machineos_app'`).length) {
    await admin.unsafe("create role machineos_app login password 'dev-only' nosuperuser nobypassrls");
  }
  for (const db of ["machineos", "machineos_test"]) {
    if (!(await admin`select 1 from pg_database where datname = ${db}`).length) await admin.unsafe(`create database ${db}`);
    await migrate(url(db));
  }
  await admin.end();
  const envText = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
  const wanted = { TOKEN_KEY: randomBytes(32).toString("base64"), META_VERIFY_TOKEN: randomBytes(18).toString("base64url"), META_APP_SECRET: "" };
  const missing = Object.entries(wanted).filter(([k]) => !new RegExp(`^${k}=`, "m").test(envText));
  if (missing.length) {
    writeFileSync(".env.local", `${envText}${envText && !envText.endsWith("\n") ? "\n" : ""}${missing.map(([k, v]) => `${k}=${v}`).join("\n")}\n`);
    console.log(`Added ${missing.map(([k]) => k).join(", ")} to .env.local`);
  }
  console.log(`Database ready on port ${PORT}`);
}
