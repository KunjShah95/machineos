-- People can be switched off without losing what they wrote.
alter table users add column active boolean not null default true;

create or replace function login_lookup(mail text) returns table (id uuid, password_hash text)
language sql security definer set search_path = public, pg_temp as
$$ select u.id, u.password_hash from users u where u.email = lower(mail) and u.active $$;
create or replace function session_lookup(h text) returns table (id uuid, tenant_id uuid, name text, role text, company text)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.tenant_id, u.name, u.role, t.name from sessions s
  join users u on u.id = s.user_id join tenants t on t.id = u.tenant_id
  where s.token_hash = h and s.expires_at > now() and u.active $$;
-- Signs a person out everywhere. Only reaches people in the current workspace.
create function sessions_end(person uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from sessions s using users u where u.id = s.user_id and u.id = person
    and u.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid $$;

-- Chats between teammates. Customer chats stay in customers and messages.
create table chats (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  kind text not null check (kind in ('direct','group')),
  name text not null default '',
  pair text,             -- both user IDs, sorted, so two people share one direct chat
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check ((kind = 'direct') = (pair is not null)),
  unique (tenant_id, id),
  unique (tenant_id, pair),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);
create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  tenant_id uuid not null references tenants,
  chat_id uuid not null,
  sender_id uuid not null,
  kind text not null,    -- 'event' is a note such as "Asha added Ravi"
  body text not null default '',
  about text not null default '',
  mentions uuid[] not null default '{}',
  reply_to uuid,
  at timestamptz not null default clock_timestamp(),
  unique (tenant_id, id),
  unique (chat_id, id),
  unique (chat_id, seq),
  foreign key (tenant_id, chat_id) references chats (tenant_id, id) on delete cascade,
  foreign key (tenant_id, sender_id) references users (tenant_id, id),
  foreign key (chat_id, reply_to) references chat_messages (chat_id, id)
);
create table chat_members (
  tenant_id uuid not null references tenants,
  chat_id uuid not null,
  user_id uuid not null,
  admin boolean not null default false,
  joined_at timestamptz not null default clock_timestamp(),
  since bigint not null default 0,     -- messages up to here were sent before this person joined
  read_seq bigint not null default 0,
  primary key (chat_id, user_id),
  foreign key (tenant_id, chat_id) references chats (tenant_id, id) on delete cascade,
  foreign key (tenant_id, user_id) references users (tenant_id, id)
);
create index on chat_members (tenant_id, user_id);

alter table files add column chat_message_id uuid;
alter table files drop constraint files_check;
alter table files add constraint files_one_parent check (num_nonnulls(task_id, message_id, chat_message_id) = 1);
alter table files add foreign key (tenant_id, chat_message_id) references chat_messages (tenant_id, id) on delete cascade;
create index on files (tenant_id, chat_message_id);
create index on tasks (tenant_id, assignee_id);
create index on tasks (tenant_id, customer_id);

alter table chats enable row level security;
create policy tenant on chats using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
alter table chat_messages enable row level security;
create policy tenant on chat_messages using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
alter table chat_members enable row level security;
create policy tenant on chat_members using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert, update, delete on chats, chat_messages, chat_members to machineos_app;
revoke execute on function sessions_end(uuid) from public;
grant execute on function sessions_end(uuid) to machineos_app;
