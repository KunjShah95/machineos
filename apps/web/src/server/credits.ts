/** Credit notes: goods that came back, or a price lowered after the invoice. The invoice itself stays as it was. */
import { z } from "zod";
import { only, type User } from "./access.ts";
import { creditCols, findQuote, nextNumber, openDay, quantity } from "./business.ts";
import type { Tx } from "./db.ts";
import { type Handler, must, read } from "./http.ts";
import { HttpError } from "./security.ts";
import { lineGst, lineTaxable, payMethods, withCharges, type Charge, type Line } from "../lib/money.ts";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const item = z.object({ at: z.number().int().min(0).max(80), qty: quantity.optional(), amount: z.number().int().min(1).max(1e13).optional() }).refine((v) => (v.qty === undefined) !== (v.amount === undefined), "give a quantity or an amount");
const creditIn = z.object({ reason: z.string().trim().min(1).max(300), restock: z.boolean().default(false), items: z.array(item).min(1).max(60).refine((v) => new Set(v.map((x) => x.at)).size === v.length, "each item can be listed once") });
type Credited = Line & { at: number; back?: boolean };

/** Finished goods we count. Anything else is left alone. */
export async function moveProducts(tx: Tx, user: Pick<User, "id" | "tenant_id">, why: "made" | "sold" | "sent" | "returned" | "cancelled", about: string, lines: { product_id: string | null; qty: number }[], check = false) {
  const ids = [...new Set(lines.flatMap((l) => l.product_id ?? []))].sort();
  if (!ids.length) return;
  const tracked = await tx`select id, name from products where id = any(${ids}::uuid[]) and track order by id for update`; // locked, so the last piece can't be sold twice
  for (const p of tracked) {
    const qty = lines.filter((l) => l.product_id === p.id).reduce((n, l) => n + l.qty, 0);
    if (check && qty < 0) {
      const [{ have }] = await tx`select coalesce(sum(qty), 0)::float8 as have from product_moves where product_id = ${p.id}`;
      if (have + qty < -1e-6) throw new HttpError(409, `Only ${have} of ${p.name} in stock.`);
    }
    await tx`insert into product_moves ${tx({ tenant_id: user.tenant_id, product_id: p.id, qty, why, about, by_user: user.id })}`;
  }
}

export const creditRoutes: Record<string, Handler> = {
  "GET invoices/:id/credits": ({ id, user, db }) => {
    only(user, "admin", "accounts");
    return db((tx) => tx`select ${creditCols(tx)} from credit_notes n join invoices i on i.id = n.invoice_id join customers c on c.id = i.customer_id where n.invoice_id = ${id} order by n.number`);
  },
  "POST invoices/:id/credits": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, creditIn);
    return db(async (tx) => {
      const [found] = await tx`select quote_id from invoices where id = ${id}`;
      await findQuote(tx, user, must(found, "invoice").quote_id, true); // the same lock payments take
      const [i] = await tx`select number, mode, lines, charges, total::float8, round_off::float8, cancelled_at, invoice_credited(id)::float8 as credited from invoices where id = ${id}`;
      if (i.cancelled_at) throw new HttpError(409, "This invoice was cancelled.");
      await openDay(tx, today());
      const sold = withCharges(i as unknown as { lines: Line[]; charges: Charge[] });
      const earlier = await tx`select lines, total::float8 from credit_notes where invoice_id = ${id} and cancelled_at is null`;
      const before = earlier.flatMap((n) => n.lines as Credited[]), done = (at: number) => before.filter((l) => l.at === at);
      const lines: Credited[] = b.items.map(({ at, qty, amount }) => {
        const l = sold[at];
        if (!l) throw new HttpError(422, "This item isn't on the invoice.");
        if (qty !== undefined && done(at).filter((x) => x.back).reduce((n, x) => n + x.qty, 0) + qty > l.qty + 1e-6) throw new HttpError(422, `More of ${l.name} than was sold.`);
        const line: Credited = qty !== undefined ? { ...l, at, qty, back: true } : { ...l, at, qty: 1, unit: "", about: "", price: amount!, discount_pct: 0, name: `Price reduction: ${l.name}` };
        // Splitting a quantity can round each part up by a paisa.
        if (done(at).reduce((n, x) => n + lineTaxable(x), 0) + lineTaxable(line) > lineTaxable(l) + done(at).length + 1) throw new HttpError(422, `More than ${l.name} was sold for.`);
        return line;
      });
      const taxable = lines.reduce((n, l) => n + lineTaxable(l), 0), gst = lines.reduce((n, l) => n + lineGst(l, i.mode === "export"), 0);
      if (!taxable) throw new HttpError(422, "This comes to nothing.");
      const left = i.total - earlier.reduce((n, x) => n + x.total, 0), all = sold.every((l, at) => [...before, ...lines].filter((x) => x.at === at).reduce((n, x) => n + lineTaxable(x), 0) >= lineTaxable(l) - before.length - 1);
      const total = all ? left : Math.min(left, i.round_off ? Math.round((taxable + gst) / 100) * 100 : taxable + gst);
      if (total <= 0) throw new HttpError(422, "This comes to nothing.");
      const [n] = await tx`insert into credit_notes ${tx({ tenant_id: user.tenant_id, invoice_id: id, number: await nextNumber(tx, user, "CN"), reason: b.reason, lines: tx.json(lines), taxable, gst, round_off: total - taxable - gst, total, restocked: b.restock, issued_on: today(), created_by: user.id })} returning id, number`;
      if (b.restock) await moveProducts(tx, user, "returned", n.number, lines.filter((l) => l.back));
      return n;
    });
  },
  /** Only money the customer really paid can go back. */
  "POST credits/:id/refund": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, z.object({ amount: z.number().int().min(1).max(1e13), on: z.iso.date(), method: z.enum(payMethods) }));
    await db(async (tx) => {
      const [f] = await tx`select i.quote_id from credit_notes n join invoices i on i.id = n.invoice_id where n.id = ${id} and n.cancelled_at is null`;
      const q = await findQuote(tx, user, must(f, "credit note").quote_id, true);
      const [n] = await tx`select total::float8, refunded::float8 from credit_notes where id = ${id}`;
      await openDay(tx, b.on);
      const owed = q.paid + q.credited - q.total;
      if (b.amount > owed || b.amount > n.total - n.refunded) throw new HttpError(422, "This is more than you owe the customer.");
      await tx`update credit_notes set refunded = refunded + ${b.amount}, refunded_on = ${b.on}, refund_method = ${b.method} where id = ${id}`;
    });
    return { ok: true };
  },
  "POST credits/:id/cancel": async ({ id, user, db }) => {
    only(user, "admin", "accounts");
    await db(async (tx) => {
      const [f] = await tx`select i.quote_id from credit_notes n join invoices i on i.id = n.invoice_id where n.id = ${id}`;
      const q = await findQuote(tx, user, must(f, "credit note").quote_id, true);
      const [n] = await tx`select number, issued_on::text, refunded::float8, restocked, lines, cancelled_at from credit_notes where id = ${id}`;
      if (n.cancelled_at) throw new HttpError(409, "This credit note is already cancelled.");
      if (n.refunded) throw new HttpError(409, "Money was already paid back on this credit note.");
      await openDay(tx, n.issued_on);
      await tx`update credit_notes set cancelled_at = now() where id = ${id}`;
      if (n.restocked) await moveProducts(tx, user, "cancelled", n.number, (n.lines as Credited[]).filter((l) => l.back).map((l) => ({ ...l, qty: -l.qty })));
      return q;
    });
    return { ok: true };
  },
};
