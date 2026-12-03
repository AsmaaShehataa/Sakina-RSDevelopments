-- Sparks: a quiet place to capture ideas, vote on them and move them through statuses
-- (Notion "Ideas" for Team Space). NEW tables only. No existing table, column or row is altered.
--
-- Scope (all optional, at most one): department_id / team_id / project_id. A spark with no scope is
-- visible to every signed-in member; a scoped spark is visible to members of that department / team /
-- project, to its author, and to admins (Super Admin, department admins, sprint admins).
-- Deleting is soft (deleted_at). Comments are intentionally not part of this MVP.

create table if not exists sparks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  title         text not null check (length(btrim(title)) between 1 and 160),
  body          text not null default '' check (length(body) <= 4000),
  status        text not null default 'new' check (status in ('new','exploring','planned','shipped','parked')),
  author_id     uuid not null references members(id),
  department_id uuid references departments(id),
  team_id       uuid references teams(id),
  project_id    uuid references projects(id),
  deleted_at    timestamptz,
  deleted_by    uuid references members(id),
  version       int  not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint sparks_one_scope check (
    (case when department_id is null then 0 else 1 end)
  + (case when team_id is null then 0 else 1 end)
  + (case when project_id is null then 0 else 1 end) <= 1)
);
create index if not exists sparks_ws_idx on sparks (workspace_id, deleted_at, created_at desc);
create index if not exists sparks_author_idx on sparks (author_id);
create index if not exists sparks_status_idx on sparks (workspace_id, status) where deleted_at is null;

create table if not exists spark_votes (
  spark_id   uuid not null references sparks(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (spark_id, member_id)
);
create index if not exists spark_votes_member_idx on spark_votes (member_id);
