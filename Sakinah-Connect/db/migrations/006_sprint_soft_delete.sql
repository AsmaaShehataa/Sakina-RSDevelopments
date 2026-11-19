-- Soft-delete for sprints (Sprint Admin only delete)
alter table sprints add column if not exists deleted_at timestamptz;
alter table sprints add column if not exists deleted_by uuid references members(id);
alter table sprints add column if not exists delete_batch uuid;

create index if not exists sprints_workspace_alive_idx
  on sprints (workspace_id, status, position)
  where deleted_at is null;

-- Only one live "current" sprint per workspace
drop index if exists sprints_one_current_uq;
create unique index sprints_one_current_uq on sprints (workspace_id)
  where status = 'current' and deleted_at is null;
