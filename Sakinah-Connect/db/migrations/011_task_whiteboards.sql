-- Shared Excalidraw scene per task (one board; team + personal clarifications).
create table task_whiteboards (
  task_id     uuid primary key references tasks(id) on delete cascade,
  workspace_id uuid not null references workspaces(id),
  scene       jsonb not null default '{"type":"excalidraw","version":2,"source":"sakinah-connect","elements":[],"appState":{},"files":{}}'::jsonb,
  version     int not null default 1,
  updated_by  uuid references members(id) on delete set null,
  updated_at  timestamptz not null default now()
);

create index task_whiteboards_workspace_idx on task_whiteboards (workspace_id);
