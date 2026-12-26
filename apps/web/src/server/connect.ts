import { readFileSync } from "node:fs";
import type postgres from "postgres";

/** How to connect. Supabase is always encrypted; with its certificate the server is checked too. Also used by scripts. */
export function connection(url: string, ca = process.env.DATABASE_CA_FILE): postgres.Options<Record<string, never>> {
  const { hostname, port } = new URL(url);
  if (!/(^|\.)supabase\.(com|co)$/.test(hostname)) return {};
  // That pooler hands each reply to the next customer in line, which mixes up the queries this app sends together.
  if (port === "6543") throw new Error("Use the Supabase address with port 5432 (Session pooler), not 6543.");
  return { ssl: ca ? { ca: readFileSync(ca, "utf8"), rejectUnauthorized: true } : "require" };
}
