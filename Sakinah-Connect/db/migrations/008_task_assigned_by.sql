-- Who assigned the current assignee (project admin who set assignee_id).
alter table tasks
  add column if not exists assigned_by uuid references members(id);

create index if not exists tasks_assigned_by_idx on tasks (assigned_by) where deleted_at is null and assigned_by is not null;

-- Best-effort backfill: treat creator as assigner when a task already has an assignee.
update tasks
   set assigned_by = created_by
 where assignee_id is not null
   and assigned_by is null
   and created_by is not null;
