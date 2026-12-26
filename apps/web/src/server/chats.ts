/** Direct messages and groups between teammates. Someone who isn't in a chat gets "not found", admins included. */
import { z } from "zod";
import type { User } from "./access.ts";
import type { Tx } from "./db.ts";
import { type Ctx, type Handler, must, orConflict, read } from "./http.ts";
import { HttpError } from "./security.ts";
import { readUpload, save, type Upload } from "./storage.ts";

const groupName = z.string().trim().min(1).max(80);
const people = z.array(z.uuid()).min(1).max(200);

async function mine(tx: Tx, user: User, id: string) {
  const [row] = await tx`select c.id, c.kind, c.name, me.admin, me.since, me.read_seq from chats c
    join chat_members me on me.chat_id = c.id and me.user_id = ${user.id} where c.id = ${id}`;
  return must(row, "chat");
}
async function myGroup(tx: Tx, user: User, id: string) {
  const chat = await mine(tx, user, id);
  if (chat.kind !== "group") throw new HttpError(409, "This only works in a group.");
  if (!chat.admin) throw new HttpError(403, "Only the group admin can do this.");
  return chat;
}
async function names(tx: Tx, ids: string[]) {
  const found = await tx`select id, name from users where id = any(${ids}::uuid[]) and active order by name`;
  if (found.length !== new Set(ids).size) throw new HttpError(409, "One of these teammates is no longer active.");
  return found.map((u) => u.name as string).join(", ");
}
const note = (tx: Tx, user: User, chat: string, body: string, about = "") =>
  tx`insert into chat_messages ${tx({ tenant_id: user.tenant_id, chat_id: chat, sender_id: user.id, kind: "event", body, about })}`;

/** New members start at the latest message. They can't read what was said before they came. */
const join = (tx: Tx, user: User, chat: string, ids: string[]) => tx`
  insert into chat_members (tenant_id, chat_id, user_id, since, read_seq)
  select ${user.tenant_id}, ${chat}, u.id, x.last, x.last from users u,
    (select coalesce(max(seq), 0) as last from chat_messages where chat_id = ${chat}) x
  where u.id = any(${ids}::uuid[]) on conflict do nothing returning user_id`;

/** Gives every group without an active admin to its longest-standing active member. */
export const fillGroupAdmins = (tx: Tx) => tx`
  update chat_members set admin = true where (chat_id, user_id) in (
    select distinct on (m.chat_id) m.chat_id, m.user_id from chat_members m
    join chats c on c.id = m.chat_id and c.kind = 'group' join users u on u.id = m.user_id and u.active
    where not exists (select 1 from chat_members a join users x on x.id = a.user_id and x.active where a.chat_id = m.chat_id and a.admin)
    order by m.chat_id, m.joined_at, m.user_id)`;

/** Chats with something new, for the menu badge. */
export async function unreadChats(tx: Tx, user: User): Promise<number> {
  const [row] = await tx`select count(*)::int as n from chat_members me where me.user_id = ${user.id} and exists (
    select 1 from chat_messages m where m.chat_id = me.chat_id and m.seq > me.read_seq and m.sender_id <> ${user.id} and m.kind <> 'event')`;
  return row.n;
}

async function post({ user, id, db }: Ctx, kind: string, body: string, replyTo: string | null, file?: Upload) {
  return db(async (tx) => {
    const chat = await mine(tx, user, id);
    const others = await tx`select u.id, u.name, u.active from chat_members m join users u on u.id = m.user_id where m.chat_id = ${id} and u.id <> ${user.id}`;
    if (chat.kind === "direct" && !others.some((o) => o.active)) throw new HttpError(409, "This teammate is no longer active.");
    if (replyTo && !(await tx`select 1 from chat_messages where id = ${replyTo} and chat_id = ${id} and seq > ${chat.since} and kind <> 'event'`).length) {
      throw new HttpError(404, "The message you are replying to doesn't exist any more.");
    }
    const mentions = others.filter((o) => body.includes(`@${o.name}`)).map((o) => o.id as string);
    const [row] = await tx`insert into chat_messages ${tx({ tenant_id: user.tenant_id, chat_id: id, sender_id: user.id, kind, body, mentions, reply_to: replyTo })} returning id, seq`;
    if (file) {
      await tx`insert into files ${tx({ tenant_id: user.tenant_id, chat_message_id: row.id, name: file.name, mime: file.mime, size: file.data.length, storage_key: await save(user.tenant_id, file.data) })}`;
    }
    await tx`update chat_members set read_seq = greatest(read_seq, ${row.seq}) where chat_id = ${id} and user_id = ${user.id}`;
    return { id: row.id };
  });
}

export const chatRoutes: Record<string, Handler> = {
  "GET chats": ({ user, db }) => db((tx) => tx`
    select c.id, c.kind, coalesce(other.name, c.name) as name, coalesce(m.at, c.created_at) as last_at,
      m.kind as last_kind, m.body as last_body, m.about as last_about, m.sender_id as last_sender_id, s.name as last_sender, new.n as unread, new.mentioned
    from chat_members me join chats c on c.id = me.chat_id
    left join lateral (select u.name from chat_members o join users u on u.id = o.user_id where c.kind = 'direct' and o.chat_id = c.id and o.user_id <> me.user_id) other on true
    left join lateral (select * from chat_messages where chat_id = c.id and seq > me.since order by seq desc limit 1) m on true
    left join users s on s.id = m.sender_id
    join lateral (select count(*)::int as n, coalesce(bool_or(me.user_id = any(x.mentions)), false) as mentioned from chat_messages x
      where x.chat_id = c.id and x.seq > me.read_seq and x.sender_id <> me.user_id and x.kind <> 'event') new on true
    where me.user_id = ${user.id} and (c.kind = 'group' or m.id is not null or c.created_by = ${user.id})
    order by last_at desc`),

  "POST chats": async ({ request, user, db }) => {
    const b = await read(request, z.union([z.object({ user_id: z.uuid() }), z.object({ name: groupName, members: people })]));
    return db(async (tx) => {
      if ("user_id" in b) {
        if (b.user_id === user.id) throw new HttpError(422, "Choose someone else to message.");
        const pair = [user.id, b.user_id].sort().join(":");
        const [old] = await tx`select id from chats where pair = ${pair}`;
        if (old) return { id: old.id };
        await names(tx, [b.user_id]);
        await tx`insert into chats ${tx({ tenant_id: user.tenant_id, kind: "direct", pair, created_by: user.id })} on conflict do nothing`;
        const [chat] = await tx`select id from chats where pair = ${pair}`;
        await join(tx, user, chat.id, [user.id, b.user_id]);
        return { id: chat.id };
      }
      const others = b.members.filter((m) => m !== user.id);
      if (!others.length) throw new HttpError(422, "Choose at least one teammate.");
      const added = await names(tx, others);
      const [chat] = await tx`insert into chats ${tx({ tenant_id: user.tenant_id, kind: "group", name: b.name, created_by: user.id })} returning id`;
      await join(tx, user, chat.id, [user.id, ...others]);
      await tx`update chat_members set admin = true where chat_id = ${chat.id} and user_id = ${user.id}`;
      await note(tx, user, chat.id, "{who} created this group with {name}", added);
      return { id: chat.id };
    });
  },

  "PATCH chats/:id": async ({ request, id, user, db }) => {
    const b = await read(request, z.object({ name: groupName }));
    await db(async (tx) => {
      const chat = await myGroup(tx, user, id);
      if (chat.name === b.name) return;
      await tx`update chats set name = ${b.name} where id = ${id}`;
      await note(tx, user, id, "{who} renamed this group to {name}", b.name);
    });
    return { ok: true };
  },
  "POST chats/:id/members": async ({ request, id, user, db }) => {
    const b = await read(request, z.object({ members: people }));
    await db(async (tx) => {
      await myGroup(tx, user, id);
      await names(tx, b.members);
      const added = await join(tx, user, id, b.members);
      if (added.length) await note(tx, user, id, "{who} added {name}", await names(tx, added.map((a) => a.user_id)));
    }).catch(orConflict("One of these teammates is no longer active."));
    return { ok: true };
  },
  "POST chats/:id/remove": async ({ request, id, user, db }) => {
    const b = await read(request, z.object({ user_id: z.uuid() }));
    if (b.user_id === user.id) throw new HttpError(422, "Use Leave group to leave.");
    await db(async (tx) => {
      await myGroup(tx, user, id);
      const [gone] = await tx`delete from chat_members m using users u where u.id = m.user_id and m.chat_id = ${id} and m.user_id = ${b.user_id} returning u.name`;
      if (gone) await note(tx, user, id, "{who} removed {name}", gone.name);
    });
    return { ok: true };
  },
  "POST chats/:id/leave": async ({ id, user, db }) => {
    await db(async (tx) => {
      const chat = await mine(tx, user, id);
      if (chat.kind !== "group") throw new HttpError(409, "This only works in a group.");
      await note(tx, user, id, "{who} left");
      await tx`delete from chat_members where chat_id = ${id} and user_id = ${user.id}`;
      await fillGroupAdmins(tx);
    });
    return { ok: true };
  },

  "GET chats/:id/messages": ({ id, user, db }) => db(async (tx) => {
    const chat = await mine(tx, user, id);
    const members = await tx`select u.id, u.name, u.role, u.active, m.admin, m.read_seq::float8 as read_seq from chat_members m
      join users u on u.id = m.user_id where m.chat_id = ${id} order by m.admin desc, u.name`;
    const messages = await tx`select * from (
      select m.id, m.seq::float8 as seq, m.kind, m.body, m.about, m.at, m.sender_id, u.name as sender,
        case when q.id is not null then jsonb_build_object('id', q.id, 'sender', qu.name, 'kind', q.kind, 'body', left(q.body, 200)) end as quote,
        coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size)) from files f where f.chat_message_id = m.id), '[]') as files
      from chat_messages m join users u on u.id = m.sender_id
      left join chat_messages q on q.id = m.reply_to left join users qu on qu.id = q.sender_id
      where m.chat_id = ${id} and m.seq > ${chat.since} order by m.seq desc limit 200) x order by seq`;
    const name = chat.kind === "group" ? chat.name : members.find((m) => m.id !== user.id)?.name;
    return { chat: { id, kind: chat.kind, name, admin: chat.admin, read_seq: Number(chat.read_seq) }, members, messages };
  }),
  "GET chats/:id/files": ({ id, user, db }) => db(async (tx) => {
    const chat = await mine(tx, user, id);
    return tx`select f.id, f.name, f.mime, f.size::float8 as size from files f join chat_messages m on m.id = f.chat_message_id
      where m.chat_id = ${id} and m.seq > ${chat.since} order by m.seq desc limit 60`;
  }),
  "POST chats/:id/messages": async (c) => {
    const b = await read(c.request, z.object({ text: z.string().trim().min(1).max(4096), reply_to: z.uuid().nullable().default(null) }));
    return post(c, "text", b.text, b.reply_to);
  },
  "POST chats/:id/files": async (c) => {
    await c.db((tx) => mine(tx, c.user, c.id)); // before reading a large upload
    const file = await readUpload(c.request);
    const group = file.mime.split("/")[0];
    return post(c, ["image", "audio", "video"].includes(group) ? group : "document", "", null, file);
  },
  "POST chats/:id/seen": async ({ request, id, user, db }) => {
    const b = await read(request, z.object({ seq: z.int().min(0) }));
    await db(async (tx) => {
      await mine(tx, user, id);
      // Never past the newest message, or later ones would arrive already read.
      await tx`update chat_members set read_seq = greatest(read_seq, least(${b.seq}, (select coalesce(max(seq), 0) from chat_messages where chat_id = ${id})))
        where chat_id = ${id} and user_id = ${user.id}`;
    });
    return { ok: true };
  },
};
