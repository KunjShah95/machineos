import { env } from "@/server/env";
import { tick } from "@/server/jobs";
import { same } from "@/server/security";

/** Vercel has no server that stays on, so it calls this once an hour through the Indian working day (vercel.json).
 *  Eleven daily jobs, because the free plan only allows jobs that run once a day. */
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!env.cronSecret || !same(request.headers.get("authorization") ?? "", `Bearer ${env.cronSecret}`)) return new Response("Not allowed.", { status: 401 });
  // No new company is started near the time limit. The next hour picks up the rest.
  await tick(new Date(), undefined, Date.now() + 200_000);
  return Response.json({ ok: true });
}
