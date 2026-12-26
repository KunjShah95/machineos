-- Numbered receipts and vouchers, and a UPI ID for the payment code on invoices.
alter table business add column upi text not null default '';
alter table payments add column number text;
alter table bills add column number text;
create function pg_temp.fy(d date) returns text language sql as
  $$ select y || '-' || (y + 1) from (select extract(year from d - interval '3 months')::int % 100 as y) x $$;
update payments p set number = x.number from (select id, 'RCT/' || pg_temp.fy(paid_on) || '/' ||
  lpad(row_number() over (partition by tenant_id, pg_temp.fy(paid_on) order by paid_on, id)::text, 4, '0') as number from payments) x where x.id = p.id;
update bills b set number = x.number from (select id, 'PV/' || pg_temp.fy(billed_on) || '/' ||
  lpad(row_number() over (partition by tenant_id, pg_temp.fy(billed_on) order by billed_on, id)::text, 4, '0') as number from bills) x where x.id = b.id;
insert into counters (tenant_id, series, n)
  select tenant_id, 'RCT/' || pg_temp.fy(paid_on), count(*) from payments group by 1, 2
  union all select tenant_id, 'PV/' || pg_temp.fy(billed_on), count(*) from bills group by 1, 2;
alter table payments alter number set not null, add unique (tenant_id, number);
alter table bills alter number set not null, add unique (tenant_id, number);
