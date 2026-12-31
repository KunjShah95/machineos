/** Raw material: what is in the store, what open orders will use, and what to order from suppliers. */
import { z } from "zod";
import { only, type User } from "./access.ts";
import { nextNumber } from "./business.ts";
import type { Tx } from "./db.ts";
import { type Handler, must, orConflict, read } from "./http.ts";
import { HttpError } from "./security.ts";
import { fullPhone } from "./setup.ts";
import type { Line } from "../lib/money.ts";
import { materialStages, stageKeys } from "../lib/materials.ts";

const amount = z.number().min(0).max(1e9).refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-3, "use up to 3 decimal places");
const materialIn = z.object({ code: z.string().trim().max(40).optional(), stage: z.enum(stageKeys).optional(), name: z.string().trim().min(1).max(200), unit: z.string().trim().min(1).max(20), min_level: amount, supplier: z.string().trim().max(200), supplier_phone: z.string().max(30).transform(fullPhone), active: z.boolean() });
const orderLines = z.array(z.object({ material_id: z.uuid(), qty: amount.refine((v) => v > 0, "enter how much to order") })).min(1).max(100);

/** The next free ID of a stage, such as RM-0001. Someone may have typed one of these by hand, so it looks first. */
async function nextCode(tx: Tx, user: User, stage: keyof typeof materialStages) {
  const series = materialStages[stage].prefix;
  for (;;) {
    const [{ n }] = await tx`insert into counters (tenant_id, series, n) values (${user.tenant_id}, ${series}, 1) on conflict (tenant_id, series) do update set n = counters.n + 1 returning n`;
    const code = `${series}-${String(n).padStart(4, "0")}`;
    if (!(await tx`select 1 from materials where lower(code) = lower(${code})`).length) return code;
  }
}
const SAME = "Another material already has this name or ID.";

/** An order needs material until production starts, because that is when it leaves the store. */
export const levels = (tx: Tx) => tx`select m.id, m.code, m.stage, m.name, m.unit, m.min_level::float8, m.supplier, m.supplier_phone, s.have::float8, (n.need + k.need)::float8 as need, w.coming::float8 from materials m
  left join lateral (select coalesce(sum(qty), 0) as have from stock_moves where material_id = m.id) s on true
  left join lateral (select coalesce(sum(r.qty * (l->>'qty')::numeric), 0) as need from orders o join quotes q on q.id = o.quote_id cross join lateral jsonb_array_elements(q.lines) l
    join recipes r on r.product_id::text = l->>'product_id' and r.material_id = m.id where o.stage in ('confirmed', 'material') and o.materials_used_at is null and not exists (select 1 from products p where p.id = r.product_id and p.track and not exists (select 1 from jobs j where j.order_id = o.id and j.product_id = p.id and j.cancelled_at is null))) n on true
  left join lateral (select coalesce(sum(r.qty * j.qty), 0) as need from jobs j join recipes r on r.product_id = j.product_id and r.material_id = m.id
    where j.order_id is null and j.cancelled_at is null and j.done_at is null and not exists (select 1 from job_steps s where s.job_id = j.id and s.started_at is not null)) k on true
  left join lateral (select coalesce(sum((l->>'qty')::numeric), 0) as coming from supplier_orders p cross join lateral jsonb_array_elements(p.lines) l where p.status = 'ordered' and l->>'material_id' = m.id::text) w on true
  where m.active`;

/** Called once per order, when production starts. The store can go below zero: that means the count was wrong, and it shows. */
export async function takeMaterials(tx: Tx, user: Pick<User, "id" | "tenant_id">, about: string, lines: Pick<Line, "product_id" | "qty">[]) {
  const made = lines.filter((l) => l.product_id).map((l) => ({ id: l.product_id, qty: l.qty }));
  if (!made.length) return;
  await tx`insert into stock_moves (tenant_id, material_id, qty, why, about, by_user)
    select ${user.tenant_id}::uuid, r.material_id, -sum(r.qty * x.qty), 'order', ${about}, ${user.id}::uuid from jsonb_to_recordset(${tx.json(made)}) as x(id uuid, qty numeric) join recipes r on r.product_id = x.id group by r.material_id`;
}

export const stockRoutes: Record<string, Handler> = {
  "GET stock": ({ user, db }) => { only(user, "admin", "accounts"); return db((tx) => tx`${levels(tx)} order by m.name limit 2000`); },
  /** Adds or updates by name, like the price list. An opening count can come along. */
  "POST stock/materials": async ({ request, user, db }) => {
    only(user, "admin", "accounts");
    const rows = await read(request, z.array(materialIn.omit({ active: true }).extend({ have: amount.optional() })).min(1).max(1000));
    await db(async (tx) => {
      for (const { have, code, ...rest } of rows) {
        const [old] = await tx`select code from materials where name = ${rest.name}`;
        const m = { ...rest, code: code || old?.code || await nextCode(tx, user, rest.stage ?? "raw") };
        const [{ id }] = await tx`insert into materials ${tx({ ...m, tenant_id: user.tenant_id })} on conflict (tenant_id, name) do update set ${tx({ ...m, active: true })} returning id`;
        if (have !== undefined) await count(tx, user, id, have, "");
      }
    }).catch(orConflict(SAME));
    return { saved: rows.length };
  },
  "PATCH stock/materials/:id": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, materialIn.partial().refine((v) => Object.keys(v).length > 0, "nothing to change"));
    await db(async (tx) => must((await tx`update materials set ${tx(b)} where id = ${id} returning id`)[0], "material")).catch(orConflict(SAME));
    return { ok: true };
  },
  "GET stock/materials/:id": ({ id, user, db }) => { only(user, "admin", "accounts"); return db((tx) => tx`select v.id::float8, v.qty::float8, v.why, v.about, v.at, u.name as by from stock_moves v join users u on u.id = v.by_user where v.material_id = ${id} order by v.id desc limit 100`); },
  "POST stock/materials/:id/move": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, z.object({ why: z.enum(["count", "in", "out"]), qty: amount, about: z.string().trim().max(200).default("") }));
    if (b.why !== "count" && !b.qty) throw new HttpError(422, "Enter how much.");
    await db(async (tx) => {
      if (b.why === "count") return count(tx, user, id, b.qty, b.about);
      must((await tx`select id from materials where id = ${id} for update`)[0], "material");
      await tx`insert into stock_moves ${tx({ tenant_id: user.tenant_id, material_id: id, qty: b.why === "in" ? b.qty : -b.qty, why: b.why, about: b.about, by_user: user.id })}`;
    });
    return { ok: true };
  },
  /** Finished goods. Only products someone chose to count. */
  "GET stock/products": ({ user, db }) => {
    only(user, "admin", "sales", "accounts");
    return db((tx) => tx`select p.id, p.name, p.unit, p.track, p.price::float8, coalesce((select sum(v.qty) from product_moves v where v.product_id = p.id), 0)::float8 as have,
      (select coalesce(sum(j.qty), 0)::float8 from jobs j where j.product_id = p.id and j.order_id is null and j.done_at is null and j.cancelled_at is null) as making from products p where p.active order by p.track desc, p.name`);
  },
  "POST stock/products/:id/count": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const { qty, about } = await read(request, z.object({ qty: amount.nullable(), about: z.string().trim().max(200).default("") }));
    await db(async (tx) => {
      must((await tx`update products set track = ${qty !== null} where id = ${id} returning id`)[0], "product"); // also locks it
      if (qty !== null) await tx`insert into product_moves (tenant_id, product_id, qty, why, about, by_user) select ${user.tenant_id}::uuid, ${id}::uuid, d, 'count', ${about}, ${user.id}::uuid
        from (select ${qty}::numeric - coalesce(sum(qty), 0) as d from product_moves where product_id = ${id}) x where d <> 0`;
    });
    return { ok: true };
  },
  "GET stock/recipes": ({ user, db }) => {
    only(user, "admin", "accounts");
    return db((tx) => tx`select p.id, p.name, coalesce((select jsonb_agg(jsonb_build_object('material_id', r.material_id, 'qty', r.qty) order by m.name) from recipes r join materials m on m.id = r.material_id where r.product_id = p.id), '[]') as parts from products p where p.active order by p.name`);
  },
  /** What one finished product uses. `id` is the product. */
  "PUT stock/recipes/:id": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const parts = await read(request, z.array(z.object({ material_id: z.uuid(), qty: amount.refine((v) => v > 0, "enter how much it uses") })).max(200).refine((v) => new Set(v.map((x) => x.material_id)).size === v.length, "each material can be listed once"));
    await db(async (tx) => {
      must((await tx`select 1 from products where id = ${id}`)[0], "product");
      await tx`delete from recipes where product_id = ${id}`;
      if (parts.length) await tx`insert into recipes ${tx(parts.map((p) => ({ ...p, product_id: id, tenant_id: user.tenant_id })))}`;
    }).catch(orConflict("One of these materials doesn't exist any more."));
    return { ok: true };
  },
  "GET stock/orders": ({ user, db }) => { only(user, "admin", "accounts"); return db((tx) => tx`select p.id, p.number, p.supplier, p.phone, p.lines, p.status, p.created_at, p.closed_at, u.name as by from supplier_orders p join users u on u.id = p.created_by order by p.status <> 'ordered', p.created_at desc limit 200`); },
  /** Records the order. The person sends it to the supplier themselves. */
  "POST stock/orders": async ({ request, user, db }) => {
    only(user, "admin", "accounts");
    const b = await read(request, z.object({ supplier: z.string().trim().min(1).max(200), phone: z.string().max(30).default("").transform(fullPhone), lines: orderLines }));
    return db(async (tx) => {
      const names = new Map((await tx`select id, name, unit from materials where id = any(${b.lines.map((l) => l.material_id)}::uuid[])`).map((m) => [m.id as string, m]));
      const lines = b.lines.map((l) => { const m = must(names.get(l.material_id), "material"); return { ...l, name: m.name, unit: m.unit }; });
      return (await tx`insert into supplier_orders ${tx({ supplier: b.supplier, phone: b.phone, lines: tx.json(lines), number: await nextNumber(tx, user, "PUR"), tenant_id: user.tenant_id, created_by: user.id })} returning id, number`)[0];
    });
  },
  "POST stock/orders/:id/close": async ({ request, id, user, db }) => {
    only(user, "admin", "accounts");
    const { status } = await read(request, z.object({ status: z.enum(["received", "cancelled"]) }));
    await db(async (tx) => {
      const [o] = await tx`update supplier_orders set status = ${status}, closed_at = now() where id = ${id} and status = 'ordered' returning number, lines`;
      if (!o) throw new HttpError(409, "This order is already closed.");
      if (status === "received") for (const l of o.lines) await tx`insert into stock_moves ${tx({ tenant_id: user.tenant_id, material_id: l.material_id, qty: l.qty, why: "supplier", about: o.number, by_user: user.id })}`;
    });
    return { ok: true };
  },
};
/** Someone counted the shelf. The difference becomes a line, so the history still adds up. */
async function count(tx: Tx, user: User, id: string, real: number, about: string) {
  must((await tx`select id from materials where id = ${id} for update`)[0], "material");
  await tx`insert into stock_moves (tenant_id, material_id, qty, why, about, by_user) select ${user.tenant_id}::uuid, ${id}::uuid, d, 'count', ${about}, ${user.id}::uuid
    from (select ${real}::numeric - coalesce(sum(qty), 0) as d from stock_moves where material_id = ${id}) x where d <> 0`;
}
