-- Milestone archive (hide from active project work without deleting)
alter table milestones add column if not exists archived_at timestamptz;
alter table milestones add column if not exists archived_by uuid references members(id);

create index if not exists milestones_project_archived_idx
  on milestones (project_id, archived_at, deleted_at, position);
