-- Party, product and material masters: who the contact is, product groups, prices that start on a date, and material IDs by production stage.
alter table customers add column designation text not null default '';
alter table products add column category text not null default '';
-- A price from a date onwards. products.price stays the price for a product with no row here.
create table product_prices (
  tenant_id uuid not null references tenants, product_id uuid not null, from_on date not null, price bigint not null check (price >= 0),
  by_user uuid not null, at timestamptz not null default now(),
  primary key (tenant_id, product_id, from_on),
  foreign key (tenant_id, product_id) references products (tenant_id, id) on delete cascade,
  foreign key (tenant_id, by_user) references users (tenant_id, id)
);
alter table product_prices enable row level security;
create policy tenant on product_prices using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert, update, delete on product_prices to machineos_app;

alter table materials add column code text not null default '',
  add column stage text not null default 'raw' check (stage in ('raw', 'machining', 'semi', 'colour', 'packing', 'accessories'));
-- Material that is already there starts as raw material and gets an ID.
update materials m set code = 'RM-' || lpad(x.n::text, 4, '0') from (select id, row_number() over (partition by tenant_id order by name) as n from materials) x where x.id = m.id;
insert into counters (tenant_id, series, n) select tenant_id, 'RM', count(*) from materials group by tenant_id;
create unique index one_material_per_code on materials (tenant_id, lower(code)) where code <> '';
