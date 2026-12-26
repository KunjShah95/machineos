/** Daily attendance. An admin marks it, for people with a login and for factory workers without one. Accounts sees only the month totals, for wages. */
import { z } from "zod";
import { only } from "./access.ts";
import { type Handler, must, read } from "./http.ts";
import { HttpError } from "./security.ts";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const date = z.iso.date();
const past = (day: string) => { if (day > today()) throw new HttpError(422, "You can't mark a day that hasn't come yet."); return day; };
const person = { name: z.string().trim().min(1).max(120), work: z.string().trim().max(80) };

export const attendanceRoutes: Record<string, Handler> = {
  "GET attendance": async ({ user, query, db }) => {
    only(user, "admin");
    const day = date.safeParse(query.get("day") ?? today());
    if (!day.success) throw new HttpError(422, "Choose a day.");
    return db(async (tx) => {
      await tx`insert into workers (tenant_id, name, user_id) select tenant_id, name, id from users where active on conflict (tenant_id, user_id) do nothing`;
      return tx`select w.id, coalesce(u.name, w.name) as name, w.work, w.user_id is not null as login, a.mark, coalesce(a.overtime, 0)::float8 as overtime
        from workers w left join users u on u.id = w.user_id left join attendance a on a.worker_id = w.id and a.day = ${day.data}
        where (w.active and coalesce(u.active, true)) or a.mark is not null order by lower(coalesce(u.name, w.name)), w.id`;
    });
  },
  "POST attendance": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ worker_id: z.uuid(), day: date, mark: z.enum(["present", "half", "leave", "absent"]).nullable(), overtime: z.number().min(0).max(16).multipleOf(0.5) }));
    past(b.day);
    const overtime = b.mark === "present" || b.mark === "half" ? b.overtime : 0;
    return db(async (tx) => {
      must((await tx`select id from workers where id = ${b.worker_id}`)[0], "person");
      await tx`insert into attendance ${tx({ tenant_id: user.tenant_id, worker_id: b.worker_id, day: b.day, mark: b.mark, overtime, marked_by: user.id })}
        on conflict (tenant_id, worker_id, day) do update set mark = excluded.mark, overtime = excluded.overtime, marked_by = excluded.marked_by, marked_at = now()`;
      return { ok: true };
    });
  },
  /** Marks everyone who has no mark yet, and never touches a mark somebody already made. */
  "POST attendance/rest": async ({ request, user, db }) => {
    only(user, "admin");
    const { day } = await read(request, z.object({ day: date }));
    past(day);
    const done = await db((tx) => tx`insert into attendance (tenant_id, worker_id, day, mark, marked_by)
      select w.tenant_id, w.id, ${day}, 'present', ${user.id} from workers w left join users u on u.id = w.user_id where w.active and coalesce(u.active, true)
      on conflict (tenant_id, worker_id, day) do update set mark = 'present', marked_by = excluded.marked_by, marked_at = now() where attendance.mark is null returning worker_id`);
    return { marked: done.length };
  },
  "GET attendance/month": async ({ user, query, db }) => {
    only(user, "admin", "accounts");
    const month = date.safeParse(`${query.get("month")}-01`);
    if (!month.success) throw new HttpError(422, "Choose a month.");
    const n = (tx: Parameters<Parameters<typeof db>[0]>[0], mark: string) => tx`(count(*) filter (where a.mark = ${mark}))::int`;
    return db((tx) => tx`select w.id, coalesce(u.name, w.name) as name, w.work, ${n(tx, "present")} as present, ${n(tx, "half")} as half, ${n(tx, "leave")} as leave, ${n(tx, "absent")} as absent,
        coalesce(sum(a.overtime), 0)::float8 as overtime
      from workers w left join users u on u.id = w.user_id
        left join attendance a on a.worker_id = w.id and a.day >= ${month.data}::date and a.day < ${month.data}::date + interval '1 month'
      group by w.id, u.name, u.active having (w.active and coalesce(u.active, true)) or count(a.mark) > 0 order by lower(coalesce(u.name, w.name)), w.id`);
  },
  "POST attendance/workers": async ({ request, user, db }) => {
    only(user, "admin");
    const b = await read(request, z.object(person));
    return (await db((tx) => tx`insert into workers ${tx({ ...b, tenant_id: user.tenant_id })} returning id`))[0];
  },
  /** People with a login are renamed and removed in Team, so only their work can change here. */
  "PATCH attendance/workers/:id": async ({ request, user, id, db }) => {
    only(user, "admin");
    const b = await read(request, z.object({ ...person, active: z.boolean() }));
    return must((await db((tx) => tx`update workers set work = ${b.work}, name = case when user_id is null then ${b.name} else name end,
      active = case when user_id is null then ${b.active} else active end where id = ${id} returning id`))[0], "person");
  },
};
