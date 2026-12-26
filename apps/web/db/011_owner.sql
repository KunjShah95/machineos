-- Our own admin screen. Owners are us, never people from a company. Every function checks the owner's session itself.
create table owners (id uuid primary key default gen_random_uuid(), email text not null unique check (email = lower(email)), name text not null, password_hash text not null, totp text not null, totp_step bigint not null default 0, active boolean not null default true);
create table owner_sessions (hash text primary key, owner_id uuid not null references owners on delete cascade, expires_at timestamptz not null);
create table owner_log (id bigint generated always as identity primary key, at timestamptz not null default now(), owner text not null, tenant_id uuid references tenants, action text not null);
create table sales (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants, at timestamptz not null default now(), amount bigint not null check (amount > 0), paid_until date not null, note text not null default '', owner text not null, voided_at timestamptz);
create index on sales (tenant_id);
create table errors (id bigint generated always as identity primary key, at timestamptz not null default now(), tenant_id uuid, route text not null, message text not null);
-- Support can look only while an admin allows it. A support session belongs to that admin and can't change anything.
alter table tenants add column help_until timestamptz, add column help_by uuid;
alter table sessions add column support text;

drop function session_lookup(text);
create function session_lookup(h text) returns table (id uuid, tenant_id uuid, name text, role text, company text, kind text, parts text[], settings jsonb, support text)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.tenant_id, u.name, u.role, t.name, t.kind, t.parts, t.settings, s.support from sessions s
  join users u on u.id = s.user_id join tenants t on t.id = u.tenant_id
  where s.token_hash = h and s.expires_at > now() and u.active and (s.support is null or t.help_until > now()) $$;
create function help_get() returns timestamptz language sql security definer set search_path = public, pg_temp as $$
  select help_until from tenants where id = nullif(current_setting('app.tenant_id', true), '')::uuid and help_until > now() $$;
create function help_set(person uuid, hours int) returns void language sql security definer set search_path = public, pg_temp as $$
  delete from sessions s using users u where s.support is not null and u.id = s.user_id and u.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid;
  update tenants set help_by = person, help_until = case when hours > 0 then now() + make_interval(hours => least(hours, 24)) end where id = nullif(current_setting('app.tenant_id', true), '')::uuid $$;
create function error_add(r text, t uuid, m text) returns void language sql security definer set search_path = public, pg_temp as $$
  delete from errors where at < now() - interval '30 days';
  insert into errors (route, tenant_id, message) values (left(r, 200), t, left(m, 300)) $$;

create function owner_login(mail text) returns table (id uuid, name text, password_hash text, totp text, totp_step bigint) language sql security definer set search_path = public, pg_temp as $$
  select o.id, o.name, o.password_hash, o.totp, o.totp_step from owners o where o.email = lower(mail) and o.active $$;
-- False when this code was already used, even by a sign-in at the same moment.
create function owner_start(h text, o uuid, step bigint) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update owners set totp_step = step where id = o and active and totp_step < step;
  if not found then return false; end if;
  delete from owner_sessions where expires_at < now();
  insert into owner_sessions values (h, o, now() + interval '8 hours');
  return true;
end $$;
create function owner_find(h text) returns table (id uuid, name text) language sql security definer set search_path = public, pg_temp as $$
  select o.id, o.name from owner_sessions s join owners o on o.id = s.owner_id where s.hash = h and s.expires_at > now() and o.active $$;
create function owner_end(h text) returns void language sql security definer set search_path = public, pg_temp as $$ delete from owner_sessions where hash = h $$;
create function owner_must(h text) returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare n text; begin select name into n from owner_find(h); if n is null then raise exception 'owner session needed'; end if; return n; end $$;
create function owner_companies(h text) returns table (id uuid, name text, kind text, created_at timestamptz, people int, customers int, messages int, invoices int, bytes float8, last_used timestamptz, paid_until date, help_until timestamptz, admins jsonb)
language plpgsql security definer set search_path = public, pg_temp as $$
begin perform owner_must(h);
  return query select t.id, t.name, t.kind, t.created_at,
    (select count(*)::int from users u where u.tenant_id = t.id and u.active), (select count(*)::int from customers c where c.tenant_id = t.id and not c.sample),
    (select count(*)::int from messages m where m.tenant_id = t.id and m.at > now() - interval '30 days'), (select count(*)::int from invoices i where i.tenant_id = t.id),
    (select coalesce(sum(f.size), 0)::float8 from files f where f.tenant_id = t.id), (select max(a.at) from activity a where a.tenant_id = t.id),
    (select max(s.paid_until) from sales s where s.tenant_id = t.id and s.voided_at is null), case when t.help_until > now() then t.help_until end,
    (select coalesce(jsonb_agg(jsonb_build_object('name', u.name, 'email', u.email) order by u.created_at), '[]') from users u where u.tenant_id = t.id and u.active and u.role = 'admin')
  from tenants t order by t.created_at desc;
end $$;
create function owner_company(h text, t uuid) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin perform owner_must(h);
  return jsonb_build_object(
    'sales', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'at', s.at, 'amount', s.amount, 'paid_until', s.paid_until, 'note', s.note, 'owner', s.owner, 'voided', s.voided_at is not null) order by s.at desc), '[]') from sales s where s.tenant_id = t),
    'log', (select coalesce(jsonb_agg(x order by x.id desc), '[]') from (select l.id, l.at, l.owner, l.action from owner_log l where l.tenant_id = t order by l.id desc limit 30) x));
end $$;
create function owner_sale(h text, t uuid, paise bigint, until date, words text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := owner_must(h); begin
  insert into sales (tenant_id, amount, paid_until, note, owner) values (t, paise, until, words, n);
  insert into owner_log (owner, tenant_id, action) values (n, t, 'Recorded a payment'); end $$;
create function owner_sale_void(h text, sale uuid) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := owner_must(h); t uuid; begin
  update sales set voided_at = now() where id = sale and voided_at is null returning tenant_id into t;
  if t is null then return false; end if;
  insert into owner_log (owner, tenant_id, action) values (n, t, 'Cancelled a payment'); return true; end $$;
-- Null unless an admin of that company is allowing support right now.
create function owner_open(h text, new_hash text, t uuid) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := owner_must(h); person uuid; ends timestamptz; begin
  select u.id, c.help_until into person, ends from tenants c join users u on u.id = c.help_by and u.tenant_id = c.id where c.id = t and c.help_until > now() and u.active and u.role = 'admin';
  if person is null then return null; end if;
  insert into sessions (token_hash, user_id, expires_at, support) values (new_hash, person, least(ends, now() + interval '1 hour'), n);
  insert into owner_log (owner, tenant_id, action) values (n, t, 'Opened the company, view only'); return person; end $$;
create function owner_errors(h text) returns table (route text, message text, times int, companies int, last_at timestamptz) language plpgsql security definer set search_path = public, pg_temp as $$
begin perform owner_must(h); return query select e.route, e.message, count(*)::int, count(distinct e.tenant_id)::int, max(e.at) from errors e where e.at > now() - interval '7 days' group by 1, 2 order by 5 desc limit 100; end $$;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like 'owner\_%' or p.proname in ('session_lookup', 'help_get', 'help_set', 'error_add')) loop
    execute format('revoke execute on function %s from public', f);
    if f not like 'owner_must%' then execute format('grant execute on function %s to machineos_app', f); end if;
  end loop; end $$;
