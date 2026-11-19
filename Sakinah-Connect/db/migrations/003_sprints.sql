-- Workspace-wide Notion-like sprints (parallel to Project → Milestone → Task).

create table sprints (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id),
  name            text not null,
  status          text not null check (status in ('current','future','past')),
  starts_on       date,
  ends_on         date,
  planning_notes  text not null default '',
  position        int  not null default 0,
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index sprints_one_current_uq on sprints (workspace_id) where status = 'current';
create index sprints_workspace_status_idx on sprints (workspace_id, status, position);
create index sprints_workspace_idx on sprints (workspace_id, position);

alter table tasks add column sprint_id uuid references sprints(id) on delete set null;
create index tasks_sprint_idx on tasks (sprint_id) where deleted_at is null and sprint_id is not null;
