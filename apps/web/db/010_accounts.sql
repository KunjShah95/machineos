-- Invites, email confirmation, password reset, two-step login and the activity log.
alter table users add column email_ok_at timestamptz,
  add column totp text,                       -- sealed secret; only counts when two_step is true
  add column two_step boolean not null default false,
  add column totp_step bigint not null default 0, -- the last code used, so nobody can use it again
  add column backup_codes text[] not null default '{}';
create table invites (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants,
  email text not null check (email = lower(email)), name text not null,
  role text not null check (role in ('admin', 'sales', 'service', 'marketing', 'accounts')),
  token_hash text not null unique, created_by uuid not null, created_at timestamptz not null default now(), expires_at timestamptz not null,
  unique (tenant_id, email), foreign key (tenant_id, created_by) references users (tenant_id, id)
);
alter table invites enable row level security;
create policy tenant on invites using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert, update, delete on invites to machineos_app;
-- The app can add to the log and read it, but not change or delete it.
create table activity (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants, user_id uuid not null, at timestamptz not null default now(),
  action text not null, subject_id uuid, subject text not null default '', details jsonb not null default '{}',
  foreign key (tenant_id, user_id) references users (tenant_id, id)
);
create index on activity (tenant_id, id desc);
alter table activity enable row level security;
create policy tenant on activity using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert on activity to machineos_app;
-- One-time links and codes. Only the functions below can reach them.
create table tokens (hash text primary key, user_id uuid not null references users on delete cascade, kind text not null check (kind in ('reset', 'confirm', 'login')), expires_at timestamptz not null);
create index on tokens (user_id);

create function token_add(h text, u uuid, k text, minutes int) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from tokens where expires_at < now() or (user_id = u and kind = k);
  insert into tokens values (h, u, k, now() + make_interval(mins => minutes)) $$;
create function token_find(h text, k text) returns table (user_id uuid, tenant_id uuid)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.tenant_id from tokens t join users u on u.id = t.user_id where t.hash = h and t.kind = k and t.expires_at > now() and u.active $$;
-- True only for the one caller that used it up.
create function token_end(h text) returns boolean
language sql security definer set search_path = public, pg_temp as $$
  with gone as (delete from tokens where hash = h and expires_at > now() returning 1) select exists (select 1 from gone) $$;
create function password_reset(h text, pw text) returns table (user_id uuid, tenant_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare who uuid;
begin
  delete from tokens t where t.hash = h and t.kind = 'reset' and t.expires_at > now() returning t.user_id into who;
  if who is null then return; end if;
  delete from sessions s where s.user_id = who;
  delete from tokens t where t.user_id = who;
  return query update users u set password_hash = pw, email_ok_at = coalesce(u.email_ok_at, now()) where u.id = who and u.active returning u.id, u.tenant_id;
end $$;
create function invite_find(h text) returns table (company text, email text, name text, role text)
language sql security definer set search_path = public, pg_temp as $$
  select t.name, i.email, i.name, i.role from invites i join tenants t on t.id = i.tenant_id where i.token_hash = h and i.expires_at > now() $$;
create function invite_accept(h text, uname text, pw text) returns table (user_id uuid, tenant_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare i invites;
begin
  delete from invites v where v.token_hash = h and v.expires_at > now() returning * into i;
  if i.id is null then return; end if;
  return query insert into users as u (tenant_id, email, name, password_hash, role) values (i.tenant_id, i.email, uname, pw, i.role) returning u.id, u.tenant_id;
end $$;
drop function login_lookup(text);
create function login_lookup(mail text) returns table (id uuid, password_hash text, tenant_id uuid, two_step boolean)
language sql security definer set search_path = public, pg_temp as
$$ select u.id, u.password_hash, u.tenant_id, u.two_step from users u where u.email = lower(mail) and u.active $$;
-- Signing a person out everywhere also cancels their open links and codes.
create or replace function sessions_end(person uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from sessions s using users u where u.id = s.user_id and u.id = person and u.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid;
  delete from tokens s using users u where u.id = s.user_id and u.id = person and u.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid $$;
revoke execute on function token_add(text, uuid, text, int), token_find(text, text), token_end(text), password_reset(text, text), invite_find(text), invite_accept(text, text, text), login_lookup(text) from public;
grant execute on function token_add(text, uuid, text, int), token_find(text, text), token_end(text), password_reset(text, text), invite_find(text), invite_accept(text, text, text), login_lookup(text) to machineos_app;
