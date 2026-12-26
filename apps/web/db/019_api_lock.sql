-- Hosts such as Supabase put a public web API on the database and give its roles (anon, authenticated, service_role)
-- rights on everything new. This app never uses that API: only machineos_app, from our own server, may come in.
alter table tenants enable row level security;
alter table sessions enable row level security;
alter table sales enable row level security;
alter table tokens enable row level security;
alter table owners enable row level security;
alter table owner_sessions enable row level security;
alter table owner_log enable row level security;
alter table errors enable row level security;
alter table if exists migrations enable row level security;

revoke execute on all functions in schema public from public;
grant execute on function invoice_credited(uuid), invoice_left(invoices) to machineos_app;
-- From now on a new function is closed until a migration grants it.
alter default privileges revoke execute on functions from public;

do $$
declare r text;
begin
  for r in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on all tables in schema public from %I', r);
    execute format('revoke all on all sequences in schema public from %I', r);
    execute format('revoke all on all functions in schema public from %I', r);
    execute format('alter default privileges in schema public revoke all on tables from %I', r);
    execute format('alter default privileges in schema public revoke all on sequences from %I', r);
    execute format('alter default privileges in schema public revoke all on functions from %I', r);
  end loop;
end $$;
