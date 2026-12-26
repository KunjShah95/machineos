export type ApiResult = { ok: true; data?: Record<string, unknown> } | { ok: false; message: string };

/** The session comes back as an httpOnly cookie, so no token is readable from JavaScript. */
export async function postAuth(path: string, body: Record<string, string>, messages: Record<number, string> = {}): Promise<ApiResult> {
  try {
    const res = await fetch(`/api/auth/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    if (res.ok) return { ok: true, data: await res.json().catch(() => undefined) };
    const data = await res.json().catch(() => null);
    return { ok: false, message: messages[res.status] ?? data?.message ?? "The server couldn't complete that. Try again in a moment." };
  } catch {
    return { ok: false, message: "We couldn't reach the server. Check your connection and try again." };
  }
}
