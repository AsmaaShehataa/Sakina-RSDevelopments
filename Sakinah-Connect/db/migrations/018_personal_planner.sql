-- My Space Planning: personal calendar / time-block events (owner-only).

create table personal_planner_events (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  owner_id      uuid not null references members(id) on delete cascade,
  title         text not null,
  kind          text not null default 'block'
                check (kind in ('block', 'meeting', 'focus')),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  description   text not null default '',
  location      text not null default '',
  meeting_url   text not null default '',
  color         text not null default '#37b24d',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint personal_planner_events_range_chk check (ends_at > starts_at)
);

create index personal_planner_events_owner_range_idx
  on personal_planner_events (workspace_id, owner_id, starts_at, ends_at);
