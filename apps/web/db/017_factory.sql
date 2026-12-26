-- The factory floor: job cards with a QR code, finished stock, and loading by scanning.
alter table business add column job_steps jsonb not null default '[]';   -- empty means our own list
alter table products add column job_steps jsonb,                         -- null means the company's list
  add column track boolean not null default false;                       -- finished pieces of this are counted
-- A worker has no login. The PIN says who did a step. We make it, so it is never a PIN someone uses elsewhere.
alter table workers add column pin text check (pin ~ '^\d{4}$'), add unique (tenant_id, pin);

create table jobs (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants, number text not null,
  order_id uuid, line int, product_id uuid,              -- without an order, it is made for stock
  name text not null, about text not null default '', qty numeric(12,3) not null check (qty > 0), unit text not null default 'Nos', serial text not null default '', due_on date,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  problem text not null default '', problem_at timestamptz, done_at timestamptz, cancelled_at timestamptz, machine_id uuid,
  created_by uuid not null, created_at timestamptz not null default now(),
  unique (tenant_id, id), unique (tenant_id, number), check ((order_id is null) = (line is null)),
  foreign key (tenant_id, order_id) references orders (tenant_id, id),
  foreign key (tenant_id, product_id) references products (tenant_id, id),
  foreign key (tenant_id, machine_id) references machines (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);
create index on jobs (tenant_id, order_id);
create unique index one_card_per_serial on jobs (tenant_id, serial) where serial <> '' and cancelled_at is null;
create table job_steps (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants, job_id uuid not null, position int not null, name text not null,
  started_at timestamptz, finished_at timestamptz, bad numeric(12,3) not null default 0 check (bad >= 0), note text not null default '',
  worker_id uuid, user_id uuid,                          -- who touched it last: a worker with a PIN, or someone in the office
  unique (job_id, position),
  foreign key (tenant_id, job_id) references jobs (tenant_id, id) on delete cascade,
  foreign key (tenant_id, worker_id) references workers (tenant_id, id),
  foreign key (tenant_id, user_id) references users (tenant_id, id)
);
create table product_moves (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants, product_id uuid not null,
  qty numeric(12,3) not null, why text not null check (why in ('count', 'made', 'sold', 'sent', 'returned', 'cancelled')), about text not null default '', by_user uuid not null, at timestamptz not null default now(),
  foreign key (tenant_id, product_id) references products (tenant_id, id),
  foreign key (tenant_id, by_user) references users (tenant_id, id)
);
create index on product_moves (product_id);
create table dispatches (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants, number text not null, order_id uuid not null,
  transporter text not null default '', vehicle_no text not null default '', lr_no text not null default '', eway_no text not null default '', driver_phone text not null default '',
  sent_at timestamptz, sent_by uuid, cancelled_at timestamptz, created_by uuid not null, created_at timestamptz not null default now(),
  unique (tenant_id, id), unique (tenant_id, number),
  foreign key (tenant_id, order_id) references orders (tenant_id, id),
  foreign key (tenant_id, sent_by) references users (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);
create unique index one_load_at_a_time on dispatches (order_id) where sent_at is null and cancelled_at is null;
create table dispatch_items (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants, dispatch_id uuid not null, line int not null, qty numeric(12,3) not null check (qty > 0),
  job_id uuid, machine_id uuid, serial text not null default '', scanned boolean not null default false, by_user uuid not null, at timestamptz not null default now(),
  foreign key (tenant_id, dispatch_id) references dispatches (tenant_id, id) on delete cascade,
  foreign key (tenant_id, job_id) references jobs (tenant_id, id),
  foreign key (tenant_id, machine_id) references machines (tenant_id, id),
  foreign key (tenant_id, by_user) references users (tenant_id, id)
);
create index on dispatch_items (dispatch_id);

do $$ declare t text; begin
  foreach t in array array['jobs','job_steps','product_moves','dispatches','dispatch_items'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
    execute format('grant select, insert, update on %I to machineos_app', t);
  end loop;
end $$;
revoke update on product_moves from machineos_app;
grant delete on dispatch_items to machineos_app;

-- What someone holding the card may see. No customer, no price, and not which worker did what.
create function job_public(tok text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('company', coalesce((select nullif(b.legal_name, '') from business b where b.tenant_id = j.tenant_id), t.name),
    'number', j.number, 'name', j.name, 'about', j.about, 'qty', j.qty, 'unit', j.unit, 'serial', j.serial, 'due_on', j.due_on, 'problem', j.problem, 'done', j.done_at is not null,
    'steps', (select jsonb_agg(jsonb_build_object('position', s.position, 'name', s.name, 'started', s.started_at is not null, 'finished', s.finished_at is not null, 'bad', s.bad) order by s.position) from job_steps s where s.job_id = j.id))
  from jobs j join tenants t on t.id = j.tenant_id where j.token = tok and j.cancelled_at is null and 'orders' = any(t.parts) $$;
create function job_find(tok text) returns table (tenant_id uuid, id uuid) language sql stable security definer set search_path = public, pg_temp as $$
  select j.tenant_id, j.id from jobs j join tenants t on t.id = j.tenant_id where j.token = tok and j.cancelled_at is null and 'orders' = any(t.parts) $$;
revoke execute on function job_public(text), job_find(text) from public;
grant execute on function job_public(text), job_find(text) to machineos_app;
