/** Example customers, chats, tasks and items for a new company. They have no phone number, so nothing can reach a real person. */
import { only } from "./access.ts";
import type { Handler } from "./http.ts";
import { remove } from "./storage.ts";

const people = [
  { name: "Ravi Shah (sample)", company: "Shah Industries", city: "Ahmedabad", stage: "new", chat: [["in", 2, "Hello, please send the price for 2 machines."]] },
  { name: "Meena Patel (sample)", company: "Patel Works", city: "Surat", stage: "quoted", chat: [["out", 28, "We have sent the quotation. It is valid for 15 days."], ["in", 26, "Thank you, I will check and reply."], ["out", 25, "Sure, call us with any question."]] },
  { name: "Imran Khan (sample)", company: "Khan Traders", city: "Indore", stage: "won", chat: [["out", 50, "Your order was dispatched today."]] },
] as const;
const items = [{ name: "Machine (sample)", hsn: "8452", price: 12500000, cost: 9500000, gst_pct: 18 }, { name: "Spare part (sample)", hsn: "8452", price: 45000, cost: 28000, gst_pct: 18 }];

export const sampleRoutes: Record<string, Handler> = {
  "GET setup/sample": ({ user, db }) => { only(user, "admin"); return db(async (tx) => (await tx`select exists (select 1 from customers where sample) or exists (select 1 from products where sample) as on`)[0]); },
  "POST setup/sample": async ({ user, db }) => {
    only(user, "admin");
    const tenant_id = user.tenant_id, ago = (h: number) => new Date(Date.now() - h * 36e5), day = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    await db(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${`sample:${tenant_id}`}))`; // a double click adds them once
      if ((await tx`select 1 from customers where sample limit 1`).length) return;
      const ids: string[] = [];
      for (const { chat, ...p } of people) {
        const last = chat.at(-1)!, inbound = chat.filter((m) => m[0] === "in").at(-1);
        const [c] = await tx`insert into customers ${tx({ ...p, tenant_id, owner_id: user.id, sample: true, unread: last[0] === "in" ? 1 : 0, last_inbound_at: inbound ? ago(inbound[1]) : null, last_message_at: ago(last[1]) })} returning id`;
        ids.push(c.id);
        for (const [direction, h, body] of chat) await tx`insert into messages ${tx({ tenant_id, customer_id: c.id, direction, kind: "text", body, status: direction === "in" ? "received" : "read", sent_by: direction === "in" ? null : user.id, at: ago(h) })}`;
      }
      const tasks = [["Send price for 2 machines (sample)", 0, 0], ["Call about the quotation (sample)", 1, 1], ["Visit for installation (sample)", 3, 2]] as const;
      for (const [title, due, who] of tasks) await tx`insert into tasks ${tx({ tenant_id, title, due_on: day(due), customer_id: ids[who], assignee_id: user.id, created_by: user.id, sample: true })}`;
      for (const p of items) await tx`insert into products ${tx({ ...p, tenant_id, sample: true })} on conflict (tenant_id, name) do nothing`;
    });
    return { ok: true };
  },
  /** A sample customer with a quotation stays as an ordinary customer, so no document number goes missing. */
  "DELETE setup/sample": async ({ user, db }) => {
    only(user, "admin");
    const { kept, files } = await db(async (tx) => {
      const kept = (await tx`update customers c set sample = false where sample and exists (select 1 from quotes q where q.customer_id = c.id) returning id`).length;
      const gone = tx`select id from customers where sample`;
      const files = await tx`select f.storage_key from files f left join tasks t on t.id = f.task_id left join messages m on m.id = f.message_id where t.sample or t.customer_id in (${gone}) or m.customer_id in (${gone})`;
      await tx`delete from tasks where sample or customer_id in (${gone})`;
      await tx`update machines set customer_id = null where customer_id in (${gone})`;
      await tx`delete from customers where sample`;
      // One that was made or counted stays, so its job cards and stock keep their name.
      await tx`update products p set sample = false where sample and (exists (select 1 from jobs j where j.product_id = p.id) or exists (select 1 from product_moves v where v.product_id = p.id))`;
      await tx`delete from products where sample`;
      return { kept, files };
    });
    await Promise.all(files.map((f) => remove(f.storage_key)));
    return { kept };
  },
};
