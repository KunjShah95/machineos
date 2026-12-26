-- Raw material: what there is, what open orders need, and what was ordered from suppliers.
create table materials (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants,
  name text not null, unit text not null default 'pcs', min_level numeric(14, 3) not null default 0 check (min_level >= 0),
  supplier text not null default '', supplier_phone text, active boolean not null default true,
  unique (tenant_id, id), unique (tenant_id, name)
);
-- Stock is the sum of these. A mistake is corrected with another line, never by changing one.
create table stock_moves (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants, material_id uuid not null,
  qty numeric(14, 3) not null check (qty <> 0), why text not null check (why in ('count', 'in', 'out', 'order', 'supplier')),
  about text not null default '', by_user uuid not null, at timestamptz not null default now(),
  foreign key (tenant_id, material_id) references materials (tenant_id, id),
  foreign key (tenant_id, by_user) references users (tenant_id, id)
);
create index on stock_moves (tenant_id, material_id, id);
create table recipes (
  tenant_id uuid not null references tenants, product_id uuid not null, material_id uuid not null, qty numeric(14, 3) not null check (qty > 0),
  primary key (tenant_id, product_id, material_id),
  foreign key (tenant_id, product_id) references products (tenant_id, id) on delete cascade,
  foreign key (tenant_id, material_id) references materials (tenant_id, id)
);
create table supplier_orders (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants, number text not null,
  supplier text not null, phone text, lines jsonb not null, status text not null default 'ordered' check (status in ('ordered', 'received', 'cancelled')),
  created_by uuid not null, created_at timestamptz not null default now(), closed_at timestamptz,
  unique (tenant_id, id), unique (tenant_id, number),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);
do $$ declare t text; begin
  foreach t in array array['materials','stock_moves','recipes','supplier_orders'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
    execute format('grant select, insert on %I to machineos_app', t);
  end loop;
end $$;
grant update on materials, supplier_orders to machineos_app;
grant delete on recipes to machineos_app;
