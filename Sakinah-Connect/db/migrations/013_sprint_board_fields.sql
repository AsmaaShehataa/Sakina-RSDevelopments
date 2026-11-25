-- Sprint board: estimate, parent task, and standalone tasks (sprint-only, no project).

alter table tasks add column if not exists estimate_minutes int;
alter table tasks add column if not exists parent_task_id uuid references tasks(id) on delete set null;

create index if not exists tasks_parent_idx on tasks (parent_task_id) where parent_task_id is not null and deleted_at is null;

-- Sprint counter for standalone task keys (SP-001, …).
alter table sprints add column if not exists task_counter int not null default 0;
alter table sprints add column if not exists key_prefix text;
update sprints set key_prefix = 'SP' where key_prefix is null or btrim(key_prefix) = '';
alter table sprints alter column key_prefix set default 'SP';
alter table sprints alter column key_prefix set not null;

-- Allow tasks without a project when they belong to a sprint.
alter table tasks alter column project_id drop not null;
alter table tasks alter column milestone_id drop not null;

-- Standalone tasks must have a sprint; project-backed tasks keep both FKs.
alter table tasks drop constraint if exists tasks_standalone_or_project_chk;
alter table tasks add constraint tasks_standalone_or_project_chk check (
  (project_id is not null and milestone_id is not null)
  or (project_id is null and milestone_id is null and sprint_id is not null)
);

create index if not exists tasks_sprint_standalone_idx
  on tasks (sprint_id)
  where deleted_at is null and project_id is null;
