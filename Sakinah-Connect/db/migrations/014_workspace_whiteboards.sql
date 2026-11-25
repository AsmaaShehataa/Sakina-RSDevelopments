-- Workspace-level whiteboards (independent of task boards).
create table workspace_whiteboards (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null,
  scene         jsonb not null default '{"type":"excalidraw","version":2,"source":"sakinah-connect","elements":[],"appState":{},"files":{}}'::jsonb,
  version       int not null default 1,
  template_key  text,
  created_by    uuid references members(id) on delete set null,
  updated_by    uuid references members(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint workspace_whiteboards_template_key_chk
    check (template_key is null or template_key in ('org_chart', 'action_plan', 'journey_map'))
);

create unique index workspace_whiteboards_name_uq
  on workspace_whiteboards (workspace_id, lower(name));

create index workspace_whiteboards_updated_idx
  on workspace_whiteboards (workspace_id, updated_at desc);

create index workspace_whiteboards_created_by_idx
  on workspace_whiteboards (workspace_id, created_by);

create table workspace_whiteboard_favorites (
  member_id     uuid not null references members(id) on delete cascade,
  whiteboard_id uuid not null references workspace_whiteboards(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (member_id, whiteboard_id)
);

create index workspace_whiteboard_favorites_board_idx
  on workspace_whiteboard_favorites (whiteboard_id);
