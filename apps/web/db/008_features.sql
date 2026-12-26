-- What kind of business a workspace is, and which parts of the app it uses. Existing workspaces keep every part.
alter table tenants add column kind text not null default '' check (kind in ('', 'manufacturer', 'dealer', 'trader', 'service', 'other')),
  add column parts text[] not null default '{quotes,money,reminders,marketing,attendance}';
drop function session_lookup(text);
create function session_lookup(h text) returns table (id uuid, tenant_id uuid, name text, role text, company text, kind text, parts text[])
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.tenant_id, u.name, u.role, t.name, t.kind, t.parts from sessions s
  join users u on u.id = s.user_id join tenants t on t.id = u.tenant_id
  where s.token_hash = h and s.expires_at > now() and u.active $$;
-- Only reaches the current workspace.
create function workspace_setup(new_kind text, new_parts text[]) returns void
language sql security definer set search_path = public, pg_temp as $$
  update tenants set kind = new_kind, parts = new_parts where id = nullif(current_setting('app.tenant_id', true), '')::uuid $$;
revoke execute on function session_lookup(text), workspace_setup(text, text[]) from public;
grant execute on function session_lookup(text), workspace_setup(text, text[]) to machineos_app;
