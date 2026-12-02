-- Team Space: optional named teams (cross-department squads) and per-member capacity.
-- NEW tables only. No existing table, column or row is altered.
-- Teams start empty; Team Space falls back to departments / sprint rosters until
-- teams are created and people are added.

create table if not exists teams (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references workspaces(id),
  department_id    uuid references departments(id),
  name             text not null check (length(btrim(name)) between 1 and 120),
  description      text not null default '',
  default_capacity int  not null default 6 check (default_capacity between 1 and 100),
  archived_at      timestamptz,
  archived_by      uuid references members(id),
  version          int  not null default 1,
  created_by       uuid references members(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists teams_name_uq on teams (workspace_id, lower(name)) where archived_at is null;
create index if not exists teams_ws_idx on teams (workspace_id, archived_at);
create index if not exists teams_department_idx on teams (department_id) where department_id is not null;

create table if not exists team_members (
  team_id              uuid not null references teams(id) on delete cascade,
  member_id            uuid not null references members(id) on delete cascade,
  role                 text not null default 'member' check (role in ('lead','member')),
  -- Open (not completed) sprint tasks this person can comfortably hold; null = team default.
  capacity_open_tasks  int check (capacity_open_tasks is null or capacity_open_tasks between 1 and 100),
  created_at           timestamptz not null default now(),
  primary key (team_id, member_id)
);
create index if not exists team_members_member_idx on team_members (member_id);
