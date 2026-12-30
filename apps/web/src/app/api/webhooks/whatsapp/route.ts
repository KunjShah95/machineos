import { after } from "next/server";
import { releaseWhenIdle } from "@/server/release";
import { env } from "@/server/env";
import { same, signatureOk } from "@/server/security";
import { fetchMedia, handleWebhook } from "@/server/whatsapp";

/** Meta calls this once, when you save the webhook in the app dashboard. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.get("hub.mode") === "subscribe" && env.metaVerifyToken && same(q.get("hub.verify_token") ?? "", env.metaVerifyToken)) {
    return new Response(q.get("hub.challenge") ?? "");
  }
  return new Response("Verify token doesn't match.", { status: 403 });
}

export async function POST(request: Request) {
  releaseWhenIdle();
  const body = Buffer.from(await request.arrayBuffer());
  if (!signatureOk(body, request.headers.get("x-hub-signature-256"))) return new Response("Bad signature.", { status: 401 });
  // If this throws, Meta gets a 500 and retries for up to 7 days. Storing twice is harmless.
  const downloads = await handleWebhook(JSON.parse(body.toString("utf8")));
  after(async () => {
    for (const d of downloads) {
      await fetchMedia(d.tenant, d.file).catch((e) => console.warn("Media not copied yet:", e.message));
    }
  });
  return new Response("ok");
}
