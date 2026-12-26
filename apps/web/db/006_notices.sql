-- Notifications are worked out from the records themselves, so they need to know when things happened.
alter table users add column notices_seen_at timestamptz not null default now(), add column notices_off text[] not null default '{}';
alter table tasks add column assigned_at timestamptz;
update tasks set assigned_at = created_at;
alter table tasks alter assigned_at set not null, alter assigned_at set default now();
create function note_assignment() returns trigger language plpgsql as
  $$ begin if new.assignee_id is distinct from old.assignee_id then new.assigned_at := now(); end if; return new; end $$;
create trigger note_assignment before update on tasks for each row execute function note_assignment();
alter table quotes add column asked_at timestamptz, add column approved_at timestamptz, add column accepted_at timestamptz;
update quotes set asked_at = created_at where needs_approval;
update quotes set accepted_at = created_at where status = 'accepted';
alter table payments add column created_at timestamptz;
update payments set created_at = paid_on;
alter table payments alter created_at set not null, alter created_at set default now();
-- How a bill was paid, and its UTR or cheque number.
alter table bills add column paid_by text not null default '', add column paid_ref text not null default '';
