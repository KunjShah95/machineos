-- Direct selling. A sale is an accepted quotation that nobody had to quote, so payments, invoices and orders work the same way for it.
alter table quotes add column channel text not null default '',   -- empty for an ordinary quotation
  add column channel_ref text not null default '';                -- the order number on the website or marketplace
create unique index one_sale_per_ref on quotes (tenant_id, channel, channel_ref) where channel_ref <> '' and status <> 'lost';
create index on quotes (tenant_id, created_at) where channel <> '';
