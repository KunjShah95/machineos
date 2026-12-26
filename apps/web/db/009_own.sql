-- Each company's own logo, document prefixes, stage names, extra fields, and removable sample data.
alter table business add column logo bytea, add column series jsonb not null default '{}';
alter table customers add column extra jsonb not null default '{}', add column sample boolean not null default false;
alter table products add column extra jsonb not null default '{}', add column sample boolean not null default false;
alter table tasks add column sample boolean not null default false;
grant delete on products to machineos_app;
alter table tenants add column settings jsonb not null default '{}';
drop function session_lookup(text);
create function session_lookup(h text) returns table (id uuid, tenant_id uuid, name text, role text, company text, kind text, parts text[], settings jsonb)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.tenant_id, u.name, u.role, t.name, t.kind, t.parts, t.settings from sessions s
  join users u on u.id = s.user_id join tenants t on t.id = u.tenant_id
  where s.token_hash = h and s.expires_at > now() and u.active $$;
-- Only reaches the current workspace.
create function workspace_settings(new_settings jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  update tenants set settings = new_settings where id = nullif(current_setting('app.tenant_id', true), '')::uuid $$;
revoke execute on function session_lookup(text), workspace_settings(jsonb) from public;
grant execute on function session_lookup(text), workspace_settings(jsonb) to machineos_app;
