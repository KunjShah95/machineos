/** Business type, parts of the app, and bringing in customers from Excel. */
import { z } from "zod";
import { only } from "./access.ts";
import { type Handler, read } from "./http.ts";
import { sampleRoutes } from "./sample.ts";
import { HttpError } from "./security.ts";
import { digits } from "./whatsapp.ts";
import { kinds, partKeys, parts, stageKeys, type Kind, type Part } from "../lib/features.ts";

const short = z.string().trim().max(200).default("");
/** A 10-digit Indian mobile number needs its country code for WhatsApp. */
export const fullPhone = (v: string) => { const d = digits(v)?.replace(/^0+/, "") || null; return d && /^[6-9]\d{9}$/.test(d) ? `91${d}` : d; };
const row = z.object({
  name: z.string().trim().min(1).max(120), phone: z.string().max(30).default("").transform(fullPhone).refine((v) => !v || (v.length >= 8 && v.length <= 15), "this isn't a phone number"),
  company: short, city: short, email: short,
});

export const setupRoutes: Record<string, Handler> = {
  ...sampleRoutes,
  "PUT setup": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ kind: z.enum(Object.keys(kinds) as [Kind, ...Kind[]]), parts: z.array(z.enum(partKeys as [Part, ...Part[]])) }));
    const on = partKeys.filter((k) => b.parts.includes(k));
    const broken = on.find((k) => parts[k].needs && !on.includes(parts[k].needs));
    if (broken) throw new HttpError(422, `${parts[broken].label} needs ${parts[parts[broken].needs!].label}.`);
    await db((tx) => tx`select workspace_setup(${b.kind}, ${on})`);
    return { ok: true };
  },
  /** The company's own stage names and extra fields. An answer stays stored when its field is removed. */
  "PUT setup/names": async ({ request, user, db }) => {
    only(user, "admin");
    const label = z.string().trim().min(1).max(40), fields = z.array(z.object({ key: z.string().regex(/^[a-z0-9]{1,12}$/), label })).max(8).refine((v) => new Set(v.map((f) => f.key)).size === v.length, "each field must be different");
    const b = await read(request, z.object({ stages: z.partialRecord(z.enum(stageKeys), label), fields: z.object({ customer: fields, product: fields }) }));
    await db((tx) => tx`select workspace_settings(${tx.json(b)})`);
    return { ok: true };
  },
  /** Rows with a phone number we already have are left alone, so the same list can be brought in twice. */
  "POST customers/import": async ({ request, user, db }) => {
    only(user, "admin", "sales");
    const rows = await read(request, z.array(row).min(1).max(1000));
    const added = await db((tx) => tx`insert into customers ${tx(rows.map((r) => ({ ...r, tenant_id: user.tenant_id, owner_id: user.role === "sales" ? user.id : null })))} on conflict do nothing returning id`);
    return { added: added.length, skipped: rows.length - added.length };
  },
};
