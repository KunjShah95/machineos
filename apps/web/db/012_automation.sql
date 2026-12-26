-- Messages and tasks the app sends by itself once an admin turns them on, and a record of every AI request.
create table automations (
  tenant_id uuid primary key references tenants, by_user uuid not null,
  kinds text[] not null default '{}' check (kinds <@ '{payment_due,payment_late,quote_followup,quote_expiring}'),
  lang text not null default 'en' check (lang in ('en', 'hi', 'gu')),
  hour int not null default 10 check (hour between 8 and 18),        -- Indian time
  gap_days int not null default 3 check (gap_days between 1 and 30),
  max_times int not null default 3 check (max_times between 1 and 10), -- per invoice or quotation, counting ones sent by hand
  service_tasks boolean not null default false,
  last_day date, last_at timestamptz, last_sent int not null default 0, last_failed int not null default 0, last_problem text not null default '',
  foreign key (tenant_id, by_user) references users (tenant_id, id)
);
-- Customers who should only ever hear from a person.
alter table customers add column auto_off boolean not null default false;
create table ai_runs (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants, user_id uuid not null,
  at timestamptz not null default now(), task text not null, model text not null, tokens_in int, tokens_out int, ms int, ok boolean,
  foreign key (tenant_id, user_id) references users (tenant_id, id)
);
create index on ai_runs (tenant_id, at);
do $$ declare t text; begin
  foreach t in array array['automations','ai_runs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
    execute format('grant select, insert, update on %I to machineos_app', t);
  end loop;
end $$;
-- Hands out one company whose daily run is due, and marks it done for the day in the same step.
-- So a restart or a second server can never message the same customers twice in a day.
create function automation_claim(at timestamptz default now()) returns table (id uuid, tenant_id uuid, name text, role text, company text, kind text, parts text[], settings jsonb, support text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare here timestamp := at at time zone 'Asia/Kolkata'; t uuid;
begin
  select a.tenant_id into t from automations a
    where coalesce(a.last_day, '-infinity') < here::date and extract(hour from here) >= a.hour and extract(hour from here) < 20
      and (a.kinds <> '{}' or a.service_tasks) and exists (select 1 from users u where u.tenant_id = a.tenant_id and u.active and u.role = 'admin')
    limit 1 for update of a skip locked;
  if t is null then return; end if;
  update automations a set last_day = here::date where a.tenant_id = t;
  return query select u.id, u.tenant_id, u.name, u.role, c.name, c.kind, c.parts, c.settings, null::text
    from users u join tenants c on c.id = u.tenant_id join automations a on a.tenant_id = u.tenant_id
    where u.tenant_id = t and u.active and u.role = 'admin' order by u.id = a.by_user desc, u.created_at limit 1;
end $$;
revoke execute on function automation_claim(timestamptz) from public;
grant execute on function automation_claim(timestamptz) to machineos_app;
