-- Terms a purchase order can be checked against, the customer's purchase order, and the order's journey after that.
alter table quotes add column terms jsonb not null default '{}';
create table purchase_orders (
  tenant_id uuid not null references tenants, quote_id uuid not null,
  number text not null, po_on date, lines jsonb not null, total bigint check (total >= 0), terms jsonb not null default '{}',
  level text not null check (level in ('ok', 'review', 'block')),
  created_by uuid not null, created_at timestamptz not null default now(), accepted_by uuid, accepted_at timestamptz,
  primary key (tenant_id, quote_id),
  foreign key (tenant_id, quote_id) references quotes (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id),
  foreign key (tenant_id, accepted_by) references users (tenant_id, id)
);
create table orders (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants,
  quote_id uuid not null, number text not null,
  stage text not null default 'confirmed' check (stage in ('confirmed', 'material', 'making', 'testing', 'ready', 'dispatched', 'installed')),
  promised_on date, transporter text not null default '', lr_no text not null default '', materials_used_at timestamptz,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  stage_at timestamptz not null default now(), created_at timestamptz not null default now(),
  unique (tenant_id, id), unique (tenant_id, quote_id),
  foreign key (tenant_id, quote_id) references quotes (tenant_id, id)
);
create table order_events (
  id bigint generated always as identity primary key, tenant_id uuid not null references tenants, order_id uuid not null,
  stage text not null, note text not null default '', told boolean not null default false, by_user uuid not null, at timestamptz not null default now(),
  foreign key (tenant_id, order_id) references orders (tenant_id, id) on delete cascade,
  foreign key (tenant_id, by_user) references users (tenant_id, id)
);
create index on order_events (tenant_id, order_id, id);
insert into orders (tenant_id, quote_id, number, created_at) select tenant_id, id, number, coalesce(accepted_at, created_at) from quotes where status = 'accepted';
-- The customer's own copy of the purchase order.
alter table files add column quote_id uuid, add foreign key (tenant_id, quote_id) references quotes (tenant_id, id);
create index on files (tenant_id, quote_id);
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'files'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%num_nonnulls%' loop execute format('alter table files drop constraint %I', c); end loop;
end $$;
alter table files add check (num_nonnulls(task_id, message_id, chat_message_id, quote_id) = 1);
do $$ declare t text; begin
  foreach t in array array['purchase_orders','orders','order_events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
    execute format('grant select, insert, update on %I to machineos_app', t);
  end loop;
end $$;
grant delete on purchase_orders, orders to machineos_app;
-- What anyone holding the link may see: no prices, no names, no addresses.
create function order_public(tok text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('company', coalesce((select nullif(b.legal_name, '') from business b where b.tenant_id = o.tenant_id), t.name), 'number', o.number, 'stage', o.stage,
    'stage_at', o.stage_at, 'promised_on', o.promised_on, 'transporter', o.transporter, 'lr_no', o.lr_no,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', l->>'name', 'qty', l->'qty')), '[]') from jsonb_array_elements(q.lines) l))
  from orders o join quotes q on q.id = o.quote_id join tenants t on t.id = o.tenant_id where o.token = tok and 'orders' = any(t.parts) $$;
revoke execute on function order_public(text) from public;
grant execute on function order_public(text) to machineos_app;
-- New companies start with these. Manufacturers already here get them too.
alter table tenants alter column parts set default '{quotes,money,reminders,marketing,attendance,orders,service,stock}';
update tenants set parts = parts || '{orders,service,stock}' where kind in ('', 'manufacturer') and 'quotes' = any(parts);
