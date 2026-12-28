import { after } from "next/server";
import { env } from "./env.ts";

/** Vercel freezes a server the moment it has answered, and a frozen one never gives its database connections back.
 *  So it stays awake just long enough to close them. */
export function letGo() {
  if (env.vercel) after(() => new Promise((done) => setTimeout(done, (env.idleSeconds + 1) * 1000)));
}
