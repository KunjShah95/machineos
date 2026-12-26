-- Fuller quotations and invoices: units, extra charges, rounding, a delivery address, transport details, and credit notes.
alter table products add column unit text not null default 'Nos', add column about text not null default '';
alter table business add column lut_no text not null default '';
alter table quotes add column charges jsonb not null default '[]', add column round_off bigint not null default 0, add column ship_to jsonb, add column revision int not null default 0;
alter table invoices add column charges jsonb not null default '[]', add column round_off bigint not null default 0, add column ship_to jsonb,
  add column place text not null default '',            -- state code that decides the type of GST
  add column details jsonb not null default '{}',      -- the customer's purchase order, as it was that day
  add column transport jsonb not null default '{}';    -- the e-way bill comes after the invoice, so only this can be filled in later
update invoices set place = coalesce(buyer->>'state_code', '');
grant update (transport) on invoices to machineos_app;

create table credit_notes (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants,
  number text not null, invoice_id uuid not null, reason text not null, lines jsonb not null,  -- each line says which invoice line it is about
  taxable bigint not null check (taxable > 0), gst bigint not null check (gst >= 0), round_off bigint not null, total bigint not null check (total > 0),
  restocked boolean not null default false, issued_on date not null,
  refunded bigint not null default 0 check (refunded between 0 and total), refunded_on date, refund_method text not null default '',
  cancelled_at timestamptz, created_by uuid not null, created_at timestamptz not null default now(),
  unique (tenant_id, id), unique (tenant_id, number),
  foreign key (tenant_id, invoice_id) references invoices (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);
create index on credit_notes (invoice_id);
alter table credit_notes enable row level security;
create policy tenant on credit_notes using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert on credit_notes to machineos_app;
grant update (refunded, refunded_on, refund_method, cancelled_at) on credit_notes to machineos_app;

/* What credit notes took off an invoice, without the part that was already paid back. */
create function invoice_credited(inv uuid) returns bigint language sql stable set search_path = public, pg_temp as
  $$ select coalesce(sum(total - refunded), 0)::bigint from credit_notes where invoice_id = inv and cancelled_at is null $$;
create function invoice_left(i invoices) returns bigint language sql stable set search_path = public, pg_temp as
  $$ select i.total - invoice_credited(i.id) - (select coalesce(sum(p.amount), 0)::bigint from payments p where p.quote_id = i.quote_id and p.voided_at is null) $$;
grant execute on function invoice_credited(uuid), invoice_left(invoices) to machineos_app;
