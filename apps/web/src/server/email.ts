/** Account emails. Sent with Resend when RESEND_API_KEY is set; on a developer's computer they are saved as files instead. */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "./env.ts";
import { HttpError } from "./security.ts";

const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Call before looking anyone up, so the answer is the same for known and unknown addresses. */
export function emailReady() {
  if (!env.resendKey && process.env.NODE_ENV === "production") throw new HttpError(503, "Account emails aren't set up yet. Ask your admin for help.");
}
export async function sendEmail(m: { to: string; subject: string; text: string; link?: { label: string; url: string } }) {
  emailReady();
  const subject = m.subject.replace(/\s+/g, " ");
  const text = m.link ? `${m.text}\n\n${m.link.label}: ${m.link.url}` : m.text;
  if (!env.resendKey) {
    const dir = path.resolve(/* turbopackIgnore: true */ process.cwd(), env.emailDir);
    await mkdir(dir, { recursive: true });
    return writeFile(path.join(dir, `${Date.now()}-${randomUUID().slice(0, 8)}.txt`), `To: ${m.to}\nSubject: ${subject}\n\n${text}\n`);
  }
  const html = `<div style="font:16px/1.5 sans-serif;color:#12161f;max-width:32rem">${m.text.split("\n\n").map((p) => `<p>${safe(p)}</p>`).join("")}${m.link ? `<p><a href="${safe(m.link.url)}" style="display:inline-block;background:#1b3fd6;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${safe(m.link.label)}</a></p>` : ""}</div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${env.resendKey}`, "Content-Type": "application/json", "User-Agent": "MachineOS", "Idempotency-Key": randomUUID() },
    body: JSON.stringify({ from: env.emailFrom, to: [m.to], subject, text, html }),
  }).catch(() => null);
  if (!res?.ok) {
    console.error("Email not sent:", res?.status ?? "no answer", (await res?.text().catch(() => ""))?.slice(0, 300));
    throw new HttpError(502, "The email couldn't be sent. Try again in a few minutes.");
  }
}
