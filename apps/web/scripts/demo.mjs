/** Runs the app on the local demo database, whatever .env.local says. Live data, email, WhatsApp and file storage are switched off. */
import { spawn, spawnSync } from "node:child_process";

const db = spawnSync(process.execPath, ["scripts/db.mjs"], { stdio: "inherit" });
if (db.status) process.exit(db.status);

const off = Object.fromEntries(["SUPABASE_URL", "SUPABASE_SECRET_KEY", "RESEND_API_KEY", "META_APP_SECRET", "DATABASE_CA_FILE", "PILOT_WEBHOOK_URL"].map((k) => [k, ""]));
const env = { ...process.env, ...off, DATABASE_URL: "postgres://machineos_app:dev-only@127.0.0.1:5544/machineos", NEXT_PUBLIC_SITE_URL: "http://localhost:3000" };
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3000"], { stdio: "inherit", env }).on("exit", (code) => process.exit(code ?? 0));
