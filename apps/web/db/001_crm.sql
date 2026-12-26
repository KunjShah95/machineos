create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create table users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  email text not null unique check (email = lower(email)),
  name text not null,
  password_hash text not null,
  role text not null check (role in ('admin','sales','service')),
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create table sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create table wa_accounts (
  tenant_id uuid primary key references tenants,
  phone_number_id text not null unique,
  waba_id text not null,
  display_phone text not null,
  verified_name text not null,
  token_enc text not null,
  updated_at timestamptz not null default now()
);
create table customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  name text not null,
  company text not null default '',
  phone text,            -- digits only, country code first
  wa_user_id text,       -- Meta's business-scoped user ID; phone can be absent
  email text not null default '',
  city text not null default '',
  notes text not null default '',
  stage text not null default 'new' check (stage in ('new','qualified','quoted','follow_up','won','lost')),
  owner_id uuid,
  unread int not null default 0,
  last_inbound_at timestamptz,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, phone),
  unique (tenant_id, wa_user_id),
  foreign key (tenant_id, owner_id) references users (tenant_id, id)
);
create index on customers (tenant_id, last_message_at desc nulls last);
create table messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  customer_id uuid not null,
  wamid text,
  direction text not null check (direction in ('in','out')),
  kind text not null,
  body text not null default '',
  status text not null check (status in ('received','queued','sent','delivered','read','failed')),
  error text,
  sent_by uuid,
  at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, wamid),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id) on delete cascade,
  foreign key (tenant_id, sent_by) references users (tenant_id, id)
);
create index on messages (tenant_id, customer_id, at desc);
create table tasks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  title text not null,
  body text not null default '',
  stage text not null default 'todo' check (stage in ('todo','doing','waiting','done')),
  position double precision not null default 0,
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  due_on date,
  customer_id uuid,
  assignee_id uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id),
  foreign key (tenant_id, assignee_id) references users (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);
create index on tasks (tenant_id, stage, position);
create table files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  task_id uuid,
  message_id uuid,
  name text not null,
  mime text not null,
  size bigint not null default 0,
  storage_key text,      -- null until the file is copied from Meta
  wa_media_id text,
  created_at timestamptz not null default now(),
  check (num_nonnulls(task_id, message_id) = 1),
  foreign key (tenant_id, task_id) references tasks (tenant_id, id) on delete cascade,
  foreign key (tenant_id, message_id) references messages (tenant_id, id) on delete cascade
);
create index on files (tenant_id, task_id);
create index on files (tenant_id, message_id);

-- The few lookups that must happen before a tenant is known. Nothing else crosses tenants.
create function create_workspace(company text, uname text, mail text, pw text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid; u uuid;
begin
  insert into tenants (name) values (company) returning id into t;
  insert into users (tenant_id, email, name, password_hash, role)
    values (t, lower(mail), uname, pw, 'admin') returning id into u;
  return u;
end $$;
create function login_lookup(mail text) returns table (id uuid, password_hash text)
language sql security definer set search_path = public, pg_temp as
$$ select u.id, u.password_hash from users u where u.email = lower(mail) $$;
create function session_start(h text, u uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from sessions where expires_at < now();
  insert into sessions values (h, u, now() + interval '14 days') $$;
create function session_lookup(h text) returns table (id uuid, tenant_id uuid, name text, role text, company text)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.tenant_id, u.name, u.role, t.name from sessions s
  join users u on u.id = s.user_id join tenants t on t.id = u.tenant_id
  where s.token_hash = h and s.expires_at > now() $$;
create function session_end(h text) returns void
language sql security definer set search_path = public, pg_temp as
$$ delete from sessions where token_hash = h $$;
create function wa_tenant(pnid text) returns uuid
language sql security definer set search_path = public, pg_temp as
$$ select tenant_id from wa_accounts where phone_number_id = pnid $$;

-- Row-level security: the app role only ever sees the workspace in app.tenant_id.
alter table users enable row level security;
create policy tenant on users using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
alter table wa_accounts enable row level security;
create policy tenant on wa_accounts using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
alter table customers enable row level security;
create policy tenant on customers using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
alter table messages enable row level security;
create policy tenant on messages using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
alter table tasks enable row level security;
create policy tenant on tasks using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
alter table files enable row level security;
create policy tenant on files using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert, update, delete on users, wa_accounts, customers, messages, tasks, files to machineos_app;
revoke execute on all functions in schema public from public;
grant execute on function create_workspace(text,text,text,text), login_lookup(text), session_start(text,uuid),
  session_lookup(text), session_end(text), wa_tenant(text) to machineos_app;
