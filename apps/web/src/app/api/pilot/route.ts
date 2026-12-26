import { email, phone } from "@/lib/validate";

const fields = ["name", "company", "phone", "email", "machines", "quotes"] as const;

/** Forwards pilot requests to PILOT_WEBHOOK_URL. Never claims success without a delivery. */
export async function POST(request: Request) {
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") {
    return Response.json({ message: "The form data was unreadable." }, { status: 400 });
  }
  if (input.website) return Response.json({ ok: true }); // honeypot: bots fill this, people can't see it

  const lead = Object.fromEntries(fields.map((f) => [f, String(input[f] ?? "").trim().slice(0, 1000)]));
  if (!lead.name || !lead.company || email(lead.email, lead) || phone(lead.phone, lead)) {
    return Response.json({ message: "Check your name, company, phone and email, then send again." }, { status: 422 });
  }

  const target = process.env.PILOT_WEBHOOK_URL;
  if (!target) {
    console.warn("Pilot request rejected: PILOT_WEBHOOK_URL is not set.");
    return Response.json({ message: "This form isn't connected to an inbox yet, so your request was not sent." }, { status: 503 });
  }
  try {
    const res = await fetch(target, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Webhook answered ${res.status}`);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Pilot request delivery failed:", error);
    return Response.json({ message: "Your request didn't go through. Try again in a few minutes." }, { status: 502 });
  }
}
