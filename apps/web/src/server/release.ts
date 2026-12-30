import { after } from "next/server";
import { IDLE_SECONDS } from "./db.ts";

/** Vercel freezes a server once it has answered, and a frozen server can't close its idle database connections. This keeps it awake just long enough to do so. */
export function releaseWhenIdle() {
  if (process.env.VERCEL) after(() => new Promise((done) => setTimeout(done, (IDLE_SECONDS + 1) * 1000)));
}
