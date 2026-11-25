-- My Space: personal projects, tasks, notes, and links to workspace tasks (owner-only).

create table personal_projects (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  owner_id      uuid not null references members(id) on delete cascade,
  name          text not null,
  purpose       text not null default '',
  status        text not null default 'active'
                check (status in ('active', 'paused', 'done')),
  accent        text not null default '#111310',
  position      int not null default 0,
  notes_doc     jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  archived_at   timestamptz,
  version       int not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index personal_projects_owner_idx
  on personal_projects (workspace_id, owner_id, position, created_at desc);

create table personal_tasks (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references workspaces(id) on delete cascade,
  owner_id             uuid not null references members(id) on delete cascade,
  personal_project_id  uuid references personal_projects(id) on delete set null,
  title                text not null,
  stage                text not null default 'todo'
                       check (stage in ('todo', 'in_progress', 'ready_for_review', 'in_review', 'needs_changes', 'successfully_done')),
  priority             int not null default 3 check (priority in (1, 3, 5)),
  due_date             date,
  estimate_minutes     int check (estimate_minutes is null or estimate_minutes >= 0),
  notes_doc            jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  position             int not null default 0,
  version              int not null default 1,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index personal_tasks_owner_idx
  on personal_tasks (workspace_id, owner_id, updated_at desc);

create index personal_tasks_project_idx
  on personal_tasks (personal_project_id)
  where personal_project_id is not null;

-- Link assigned workspace tasks into a personal project (regrouping only).
create table personal_project_task_links (
  personal_project_id  uuid not null references personal_projects(id) on delete cascade,
  workspace_task_id    uuid not null references tasks(id) on delete cascade,
  created_at           timestamptz not null default now(),
  primary key (personal_project_id, workspace_task_id)
);

create unique index personal_project_task_links_task_uq
  on personal_project_task_links (workspace_task_id, personal_project_id);

create index personal_project_task_links_task_idx
  on personal_project_task_links (workspace_task_id);

create table personal_notes (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  owner_id      uuid not null references members(id) on delete cascade,
  title         text not null default 'Untitled',
  notes_doc     jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  position      int not null default 0,
  version       int not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index personal_notes_owner_idx
  on personal_notes (workspace_id, owner_id, updated_at desc);
