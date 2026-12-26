/** What the quotation and the purchase order share. On its own, so the two route files don't load each other. */
import { z } from "zod";
import type { Tx } from "./db.ts";
import type { Line } from "../lib/money.ts";
import { comparePo, type Po, type Terms } from "../lib/po.ts";

const included = z.enum(["included", "excluded"]).optional();
export const termsIn = z.object({ advance: z.number().min(0).max(100).optional(), delivery_days: z.number().int().min(0).max(2000).optional(), warranty_months: z.number().int().min(0).max(240).optional(), installation: included, freight: included });
export type QuoteForPo = { id: string; status: string; lines: Line[]; taxable: number; total: number; terms: Terms; customer_id: string };
export const storedPo = async (tx: Tx, id: string) => (await tx`select p.number, p.po_on::text, p.lines, p.total::float8, p.terms, p.accepted_at, u.name as by from purchase_orders p join users u on u.id = p.created_by where p.quote_id = ${id}`)[0];
/** Always worked out again from the two documents, so a changed quotation can't keep an old result. */
export async function poLevel(tx: Tx, q: QuoteForPo) {
  const po = await storedPo(tx, q.id);
  return po ? comparePo(q, po as unknown as Po) : null;
}
