/** Sends a WhatsApp message to a customer and keeps a copy in their chat. */
import { randomUUID } from "node:crypto";
import { seesCustomer } from "./access.ts";
import { type Ctx, must } from "./http.ts";
import { HttpError } from "./security.ts";
import { save, type Upload } from "./storage.ts";
import { account, graph } from "./whatsapp.ts";
import { stopWords } from "../lib/reminders.ts";

/** WhatsApp allows free replies for this long after a customer writes. */
export const WINDOW_MS = 86_400_000;

/** After a customer asks to stop, only templates Meta files as something other than marketing may go to them. */
async function refuseOffer(wa: { wabaId: string; token: string }, content: object) {
  const { name, language } = (content as { template: { name: string; language: { code: string } } }).template;
  const found = await graph("GET", `${wa.wabaId}/message_templates?name=${encodeURIComponent(name)}&fields=name,language,category&limit=100`, wa.token);
  const template = (found.data ?? []).find((t: { name: string; language: string }) => t.name === name && t.language === language.code);
  if (!template || template.category === "MARKETING") {
    throw new HttpError(409, "This customer asked to stop offers. You can still send updates about their order, payment or service.");
  }
}

/** Saves first, then sends. A crash in between leaves a visible "queued" message, never a lost one. */
export async function deliver({ user, id, db }: Ctx, kind: string, body: string, freeForm: boolean,
  content: (a: { phoneNumberId: string; token: string }) => Promise<object> | object, file?: Upload, sees = seesCustomer) {
  const mid = randomUUID();
  if (kind === "template") {
    // Checked before anything is saved, so a refused offer leaves no failed message in the chat.
    const stopped = await db(async (tx) => (await tx`select 1 from customers c where c.id = ${id} and ${sees(tx, user)}
      and exists (select 1 from messages m where m.customer_id = c.id and m.direction = 'in' and lower(trim(m.body)) = any(${stopWords}))`).length > 0 && account(tx));
    if (stopped) {
      const ready = await content(stopped);
      await refuseOffer(stopped, ready);
      content = () => ready;
    }
  }
  const { wa, customer } = await db(async (tx) => {
    const [row] = await tx`select c.* from customers c where c.id = ${id} and ${sees(tx, user)}`;
    const customer = must(row, "customer");
    const wa = await account(tx);
    if (!customer.phone && !customer.wa_user_id) throw new HttpError(422, "Add this customer's WhatsApp number first.");
    if (freeForm && !(customer.last_inbound_at > Date.now() - WINDOW_MS)) {
      throw new HttpError(409, "It's been over 24 hours since this customer wrote. Send an approved template.");
    }
    await tx`insert into messages ${tx({ id: mid, tenant_id: user.tenant_id, customer_id: id, direction: "out", kind, body, status: "queued", sent_by: user.auto ? null : user.id })}`;
    await tx`update customers set last_message_at = now() where id = ${id}`;
    if (file) {
      await tx`insert into files ${tx({ tenant_id: user.tenant_id, message_id: mid, name: file.name, mime: file.mime, size: file.data.length, storage_key: await save(user.tenant_id, file.data) })}`;
    }
    return { wa, customer };
  });
  try {
    const sent = await graph("POST", `${wa.phoneNumberId}/messages`, wa.token, {
      messaging_product: "whatsapp", recipient_type: "individual",
      ...(customer.phone ? { to: customer.phone } : { recipient: customer.wa_user_id }),
      biz_opaque_callback_data: mid, ...(await content(wa)),
    });
    // A fast webhook may already have moved the status on.
    await db((tx) => tx`update messages set wamid = ${sent.messages[0].id}, status = case when status = 'queued' then 'sent' else status end where id = ${mid}`);
  } catch (e) {
    if (e instanceof HttpError) await db((tx) => tx`update messages set status = 'failed', error = ${e.message} where id = ${mid}`);
    throw e;
  }
  return { id: mid };
}
