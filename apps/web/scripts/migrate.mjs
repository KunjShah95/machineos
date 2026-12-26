import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { connection } from "../src/server/connect.ts";

/** Applies the files in db/ that this database doesn't have yet, each one fully or not at all. */
export async function migrate(url) {
  const sql = postgres(url, { ...connection(url), max: 1, onnotice: () => {} });
  try {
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
  } finally { await sql.end(); }
}
