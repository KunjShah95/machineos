/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL && process.env.NEXT_PHASE !== "phase-production-build") (await import("./server/jobs")).start();
}
