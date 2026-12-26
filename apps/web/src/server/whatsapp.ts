/** Meta WhatsApp Cloud API: inbound events, sending and media. */
import { sql, tenantDb, type Tx } from "./db.ts";
import { env } from "./env.ts";
import { HttpError, unseal } from "./security.ts";
import { save, type Upload } from "./storage.ts";

/* Webhook payloads are external JSON, so every field is optional. */
type Inbound = { id: string; timestamp: string; type?: string; from?: string; from_user_id?: string; [part: string]: unknown };
type Contact = { wa_id?: string; user_id?: string; profile?: { name?: string; username?: string } };
type StatusEvent = {
  id?: string; status?: string; biz_opaque_callback_data?: string;
  errors?: { title?: string; message?: string; error_data?: { details?: string } }[];
};
export type WebhookPayload = {
  entry?: { changes?: { field?: string; value?: { metadata?: { phone_number_id?: string }; messages?: Inbound[]; contacts?: Contact[]; statuses?: StatusEvent[] } }[] }[];
};
type Part = Record<string, string & Record<string, string>>;

const MEDIA = ["image", "audio", "video", "document", "sticker"];
const RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3 };
export const digits = (phone?: string | null) => phone?.replace(/\D/g, "") || null;

/** Calls Graph and turns Meta's errors into something a salesperson can act on. */
export async function graph(method: string, path: string, token: string, body?: object | FormData) {
  let res: Response;
  try {
    res = await fetch(`https://graph.facebook.com/${env.graphVersion}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body && !(body instanceof FormData) && { "Content-Type": "application/json" }) },
      body: body instanceof FormData ? body : body && JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new HttpError(502, "WhatsApp could not be reached. Try again in a moment.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  console.warn(`Graph ${path} failed: ${res.status} code=${data.error?.code}`);
  if (data.error?.code === 190) throw new HttpError(502, "WhatsApp rejected the access token. An admin needs to reconnect it in Settings.");
  throw new HttpError(502, `WhatsApp said: ${data.error?.message ?? "the request failed"}`);
}

export async function account(tx: Tx) {
  const [row] = await tx`select * from wa_accounts`;
  if (!row) throw new HttpError(409, "Connect a WhatsApp number in Settings first.");
  return { phoneNumberId: row.phone_number_id as string, wabaId: row.waba_id as string, token: unseal(row.token_enc) };
}

/** Matches on Meta's user ID first, then phone, and fills in whichever was missing. */
async function findCustomer(tx: Tx, tenant: string, phone: string | null, userId: string | null, name: string): Promise<string> {
  // One lock per workspace, so two first messages at once can't create the customer twice.
  await tx`select pg_advisory_xact_lock(hashtextextended(${tenant}, 0))`;
  const [row] = await tx`select id, phone, wa_user_id from customers where wa_user_id = ${userId} or phone = ${phone}
    order by (wa_user_id = ${userId}) desc nulls last limit 1`;
  if (!row) {
    const [created] = await tx`insert into customers ${tx({ tenant_id: tenant, name, phone, wa_user_id: userId })} returning id`;
    return created.id;
  }
  if (userId && !row.wa_user_id) await tx`update customers set wa_user_id = ${userId} where id = ${row.id}`;
  if (phone && !row.phone) {
    await tx`update customers set phone = ${phone} where id = ${row.id} and not exists (select 1 from customers where phone = ${phone})`;
  }
  return row.id;
}

function describe(m: Inbound): string {
  const kind = m.type ?? "unknown";
  const p = (m[kind] ?? {}) as Part;
  if (kind === "text") return p.body ?? "";
  if (kind === "button") return p.text ?? "";
  if (kind === "interactive") return (p.button_reply ?? p.list_reply)?.title ?? "";
  if (kind === "reaction") return `Reacted ${p.emoji ?? ""}`.trim();
  if (kind === "location") return `Location: ${p.latitude}, ${p.longitude} ${p.name ?? ""}`.trim();
  if (MEDIA.includes(kind)) return p.caption ?? "";
  return "This message type can't be shown here. Open WhatsApp to see it.";
}

async function storeInbound(tx: Tx, tenant: string, m: Inbound, contacts: Contact[]): Promise<string | null> {
  const phone = digits(m.from);
  const userId = m.from_user_id ?? null; // `from` is missing when the sender uses a username
  if (!phone && !userId) return null;
  const who = contacts.find((c) => (userId && c.user_id === userId) || (phone && digits(c.wa_id) === phone))?.profile;
  const customer = await findCustomer(tx, tenant, phone, userId, who?.name || who?.username || (phone ? `+${phone}` : "WhatsApp user"));
  const at = new Date(Number(m.timestamp) * 1000);
  const kind = m.type ?? "unknown";
  const [row] = await tx`
    insert into messages ${tx({ tenant_id: tenant, customer_id: customer, wamid: m.id, direction: "in", kind, body: describe(m), status: "received", at })}
    on conflict (tenant_id, wamid) do nothing returning id`;
  if (!row) return null; // Meta delivered it twice
  await tx`update customers set unread = unread + 1, last_inbound_at = greatest(last_inbound_at, ${at}),
    last_message_at = greatest(last_message_at, ${at}) where id = ${customer}`;
  const part = m[kind] as Part | undefined;
  if (!MEDIA.includes(kind) || !part?.id) return null;
  const [file] = await tx`insert into files ${tx({
    tenant_id: tenant, message_id: row.id, name: String(part.filename ?? kind),
    mime: String(part.mime_type ?? "application/octet-stream").split(";")[0].trim(), wa_media_id: String(part.id),
  })} returning id`;
  return file.id;
}

/** Statuses can arrive out of order, so they only move forward. */
async function storeStatus(tx: Tx, s: StatusEvent) {
  const [row] = await tx`select id, status from messages where direction = 'out'
    and (wamid = ${s.id ?? null} or id::text = ${s.biz_opaque_callback_data ?? null}) for update`;
  if (!row || row.status === "failed" || !s.status) return;
  if (s.status === "failed") {
    const e = s.errors?.[0];
    await tx`update messages set status = 'failed', error = ${e?.error_data?.details ?? e?.message ?? e?.title ?? "Not delivered"} where id = ${row.id}`;
  } else if ((RANK[s.status] ?? -1) > RANK[row.status]) {
    await tx`update messages set status = ${s.status}, wamid = coalesce(wamid, ${s.id ?? null}) where id = ${row.id}`;
  }
}

/** Stores one webhook delivery. Safe to repeat. Returns files still to be copied from Meta. */
export async function handleWebhook(payload: WebhookPayload) {
  const downloads: { tenant: string; file: string }[] = [];
  for (const change of (payload.entry ?? []).flatMap((e) => e.changes ?? [])) {
    const value = change.value;
    const number = value?.metadata?.phone_number_id;
    if (change.field !== "messages" || !value || !number) continue;
    const [{ tenant }] = await sql`select wa_tenant(${number}) as tenant`;
    if (!tenant) {
      console.warn("WhatsApp event for a number no workspace has connected");
      continue;
    }
    await tenantDb(tenant, async (tx) => {
      for (const m of value.messages ?? []) {
        const file = await storeInbound(tx, tenant, m, value.contacts ?? []);
        if (file) downloads.push({ tenant, file });
      }
      for (const s of value.statuses ?? []) await storeStatus(tx, s);
    });
  }
  return downloads;
}

/** Copies a file from Meta, which deletes it after a while. Runs again on view if it fails here. */
export async function fetchMedia(tenant: string, file: string) {
  const job = await tenantDb(tenant, async (tx) => {
    const [row] = await tx`select wa_media_id, storage_key from files where id = ${file}`;
    return row?.wa_media_id && !row.storage_key ? { id: row.wa_media_id as string, token: (await account(tx)).token } : null;
  });
  if (!job) return;
  const { url } = await graph("GET", job.id, job.token);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${job.token}` }, signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!res?.ok) throw new HttpError(502, "WhatsApp didn't return this file. Try again later.");
  const data = Buffer.from(await res.arrayBuffer());
  const key = await save(tenant, data);
  await tenantDb(tenant, (tx) => tx`update files set storage_key = ${key}, size = ${data.length} where id = ${file}`);
}

export async function uploadMedia(phoneNumberId: string, token: string, file: Upload): Promise<string> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", file.mime);
  form.set("file", new Blob([new Uint8Array(file.data)], { type: file.mime }), file.name);
  return (await graph("POST", `${phoneNumberId}/media`, token, form)).id;
}
