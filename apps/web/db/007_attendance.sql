-- Everyone whose attendance is kept: people with a login, and factory workers without one.
create table workers (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants,
  name text not null, work text not null default '', user_id uuid, active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id), unique (tenant_id, user_id),
  foreign key (tenant_id, user_id) references users (tenant_id, id)
);
-- One row per person per day. A cleared mark stays as null, so it still says who changed it last.
create table attendance (
  tenant_id uuid not null references tenants, worker_id uuid not null, day date not null,
  mark text check (mark in ('present', 'half', 'leave', 'absent')),
  overtime numeric(3, 1) not null default 0 check (overtime between 0 and 16),
  marked_by uuid not null, marked_at timestamptz not null default now(),
  primary key (tenant_id, worker_id, day),
  foreign key (tenant_id, worker_id) references workers (tenant_id, id),
  foreign key (tenant_id, marked_by) references users (tenant_id, id)
);
create index on attendance (tenant_id, day);

do $$ declare t text; begin
  foreach t in array array['workers','attendance'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
    execute format('grant select, insert, update on %I to machineos_app', t);
  end loop;
end $$;
