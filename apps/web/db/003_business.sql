-- Price list, quotations, invoices, payments, bills and lead sources. All money is whole paise.
alter table customers add column gstin text not null default '', add column state_code text not null default '',
  add column address text not null default '', add column source text not null default '';

create table business (
  tenant_id uuid primary key references tenants,
  legal_name text not null default '', address text not null default '', gstin text not null default '',
  state_code text not null default '', bank text not null default '', terms text not null default '',
  min_margin int not null default 0 check (min_margin between 0 and 90),
  closed_through date                    -- nothing dated on or before this can change
);
create table counters (
  tenant_id uuid not null references tenants, series text not null, n int not null,
  primary key (tenant_id, series)
);
create table products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  name text not null, hsn text not null default '',
  price bigint not null check (price >= 0), cost bigint not null default 0 check (cost >= 0),
  gst_pct numeric(4,2) not null default 18 check (gst_pct between 0 and 40),
  active boolean not null default true,
  unique (tenant_id, id), unique (tenant_id, name)
);
create table quotes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  number text not null, customer_id uuid not null, created_by uuid not null,
  status text not null default 'draft' check (status in ('draft','sent','accepted','lost')),
  export boolean not null default false,
  lines jsonb not null,                  -- a copy, so later price changes don't alter old quotes
  taxable bigint not null, gst bigint not null, total bigint not null, cost bigint not null,
  needs_approval boolean not null, approved_by uuid,
  notes text not null default '', lost_reason text not null default '', valid_until date not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id), unique (tenant_id, number),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id),
  foreign key (tenant_id, approved_by) references users (tenant_id, id)
);
create index on quotes (tenant_id, customer_id);
create table invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  number text not null, quote_id uuid not null, customer_id uuid not null,
  mode text not null check (mode in ('intra','inter','export')),
  seller jsonb not null, buyer jsonb not null, lines jsonb not null,
  taxable bigint not null, gst bigint not null, total bigint not null,
  issued_on date not null, due_on date not null,
  cancelled_at timestamptz, cancel_reason text not null default '',
  unique (tenant_id, id), unique (tenant_id, number),
  foreign key (tenant_id, quote_id) references quotes (tenant_id, id),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id)
);
create unique index one_live_invoice on invoices (quote_id) where cancelled_at is null;
create table payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  quote_id uuid not null,                -- an advance can arrive before the invoice
  amount bigint not null check (amount > 0), paid_on date not null, method text not null, note text not null default '',
  created_by uuid not null, voided_at timestamptz, voided_by uuid,
  foreign key (tenant_id, quote_id) references quotes (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id),
  foreign key (tenant_id, voided_by) references users (tenant_id, id)
);
create index on payments (quote_id);
create table bills (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants,
  payee text not null, category text not null, source text not null default '',
  amount bigint not null check (amount > 0), gst bigint not null default 0 check (gst between 0 and amount),
  bill_no text not null default '', billed_on date not null, due_on date, paid_on date,
  created_by uuid not null,
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);

do $$ declare t text; begin
  foreach t in array array['business','counters','products','quotes','invoices','payments','bills'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
    execute format('grant select, insert, update on %I to machineos_app', t);
  end loop;
end $$;
-- An issued invoice can be cancelled, never rewritten.
revoke update on invoices from machineos_app;
grant update (cancelled_at, cancel_reason) on invoices to machineos_app;
