-- Machines at customers. The code on each machine opens a page where anyone can ask for service.
create table machines (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants,
  serial text not null, model text not null, customer_id uuid, quote_id uuid,
  installed_on date, warranty_until date, service_months int check (service_months between 1 and 60), next_service_on date,
  service_asked_on date,  -- the service date a task was already made for
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  active boolean not null default true, created_by uuid not null, created_at timestamptz not null default now(),
  unique (tenant_id, id), unique (tenant_id, serial),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id),
  foreign key (tenant_id, quote_id) references quotes (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);
create index on machines (tenant_id, customer_id);
alter table machines enable row level security;
create policy tenant on machines using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert, update on machines to machineos_app;
alter table tasks add column machine_id uuid, add column from_qr boolean not null default false, add column done_at timestamptz,
  add foreign key (tenant_id, machine_id) references machines (tenant_id, id);
create index on tasks (tenant_id, machine_id);
create function task_done() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.stage = 'done' and (tg_op = 'INSERT' or old.stage <> 'done') then new.done_at := now(); elsif new.stage <> 'done' then new.done_at := null; end if;
  return new;
end $$;
create trigger task_done before insert or update of stage on tasks for each row execute function task_done();
-- What anyone who scans the code may see. Never the customer's name, and never what a repair was about.
create function machine_public(tok text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('company', coalesce((select nullif(b.legal_name, '') from business b where b.tenant_id = m.tenant_id), t.name),
    'model', m.model, 'serial', m.serial, 'installed_on', m.installed_on, 'warranty_until', m.warranty_until, 'next_service_on', m.next_service_on,
    'serviced', (select coalesce(jsonb_agg(d order by d desc), '[]') from (select distinct (k.done_at at time zone 'Asia/Kolkata')::date as d from tasks k where k.machine_id = m.id and k.stage = 'done' and k.done_at is not null order by d desc limit 5) x))
  from machines m join tenants t on t.id = m.tenant_id where m.token = tok and m.active and 'service' = any(t.parts) $$;
create function machine_find(tok text) returns table (tenant_id uuid, id uuid) language sql stable security definer set search_path = public, pg_temp as $$
  select m.tenant_id, m.id from machines m join tenants t on t.id = m.tenant_id where m.token = tok and m.active and 'service' = any(t.parts) $$;
revoke execute on function machine_public(text), machine_find(text), task_done() from public;
grant execute on function machine_public(text), machine_find(text) to machineos_app;
