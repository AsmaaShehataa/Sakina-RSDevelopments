-- Sakinah Connect - initial schema
-- Hierarchy: Project -> Milestone -> Task -> Subtask (Subtasks have no children).
-- Every business table is scoped to a workspace. Deletion is soft (deleted_at) and
-- reversible; audit/history tables are append-only (enforced by triggers below).

create table workspaces (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null default 'Sakinah Connect',
  company_name       text not null default 'Sakinah Developments',
  primary_language   text not null default 'en' check (primary_language in ('en','ar')),
  secondary_language text default 'ar' check (secondary_language in ('en','ar')),
  timezone           text not null default 'Africa/Cairo',
  date_format        text not null default 'dd/mm/yyyy',
  time_format        text not null default '12-hour' check (time_format in ('12-hour','24-hour')),
  version            int  not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------- members / auth
create table members (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references workspaces(id),
  email             text,                       -- normalised lower-case; nullable while Pending
  display_name      text not null,
  role              text not null check (role in ('owner','engineer')),
  state             text not null default 'pending' check (state in ('pending','active','inactive')),
  password_hash     text,
  is_protected      boolean not null default false,   -- the protected Owner identity
  preferences       jsonb not null default '{}'::jsonb,
  session_epoch     int  not null default 1,           -- bump to revoke every session
  version           int  not null default 1,
  last_login_at     timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index members_email_uq on members (workspace_id, email) where email is not null;
create unique index members_single_owner_uq on members (workspace_id) where role = 'owner';

-- Defence in depth: the protected Owner can never be demoted, deactivated, re-keyed or deleted,
-- no matter which code path (generic edit, import, clone, restore, bulk) attempts it.
create function protect_owner_member() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.is_protected then raise exception 'protected_owner: the Owner cannot be deleted'; end if;
    return old;
  end if;
  if old.is_protected then
    if new.role <> old.role or new.is_protected <> old.is_protected
       or new.state <> old.state or new.workspace_id <> old.workspace_id then
      raise exception 'protected_owner: the Owner identity, role and state are protected';
    end if;
  elsif new.role = 'owner' and old.role <> 'owner' then
    raise exception 'protected_owner: Owner authority cannot be granted';
  end if;
  return new;
end $$;
create trigger members_protect_owner before update or delete on members
  for each row execute function protect_owner_member();

create table sessions (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references members(id) on delete cascade,
  token_hash   text not null unique,
  epoch        int  not null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  last_seen_at timestamptz not null default now(),
  user_agent   text
);
create index sessions_member_idx on sessions (member_id);

-- Single-use, expiring links (activation / password reset). Prepared, never auto-sent.
create table member_tokens (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references members(id) on delete cascade,
  kind        text not null check (kind in ('activation','reset')),
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_by  uuid references members(id),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- hierarchy
create table projects (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references workspaces(id),
  key_prefix           text not null,
  name                 text not null,
  type                 text not null check (type in ('internal_software','automation')),
  purpose              text not null default '',
  status               text not null default 'planned' check (status in ('planned','active','paused')),
  archived_at          timestamptz,
  archived_by          uuid references members(id),
  context              text not null default '',
  context_links        jsonb not null default '[]'::jsonb,
  context_revision     int  not null default 1,
  current_milestone_id uuid,
  target_date          date,
  assignee_id          uuid references members(id),
  task_counter         int  not null default 0,
  completed_at         timestamptz,
  is_sample            boolean not null default false,
  version              int  not null default 1,
  deleted_at           timestamptz,
  deleted_by           uuid references members(id),
  delete_batch         uuid,
  created_by           uuid references members(id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index projects_prefix_uq on projects (workspace_id, key_prefix);
create index projects_ws_idx on projects (workspace_id, deleted_at, archived_at);

create table project_decisions (
  id          uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  project_id  uuid not null references projects(id),
  body        text not null,
  author_id   uuid not null references members(id),
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  deleted_by  uuid references members(id)
);
create index project_decisions_idx on project_decisions (project_id, created_at desc);

create table milestones (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  project_id    uuid not null references projects(id),
  title         text not null,
  outcome       text not null default '',
  target_date   date,
  position      int  not null default 0,
  completed_at  timestamptz,
  is_sample     boolean not null default false,
  version       int  not null default 1,
  deleted_at    timestamptz,
  deleted_by    uuid references members(id),
  delete_batch  uuid,
  created_by    uuid references members(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index milestones_project_idx on milestones (project_id, deleted_at, position);

create table tasks (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references workspaces(id),
  project_id        uuid not null references projects(id),
  milestone_id      uuid not null references milestones(id),
  seq               int  not null,
  key               text not null,
  title             text not null,
  description       text not null default '',
  expected_result   text not null default '',
  classification    text check (classification in ('task','bug','improvement','setup','documentation')),
  assignee_id       uuid references members(id),
  priority          text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  due_date          date,
  stage             text not null default 'todo'
                    check (stage in ('todo','in_progress','ready_for_review','in_review','needs_changes','approved')),
  position          int  not null default 0,
  content_revision  int  not null default 1,
  review_version    int  not null default 1,
  version           int  not null default 1,
  details           jsonb not null default '{}'::jsonb,
  tested_build      text,
  environment       text check (environment in ('local','test','production')),
  ready_at          timestamptz,
  ready_by          uuid references members(id),
  approved_at       timestamptz,
  approved_by       uuid references members(id),
  returned_at       timestamptz,
  is_sample         boolean not null default false,
  deleted_at        timestamptz,
  deleted_by        uuid references members(id),
  delete_batch      uuid,
  created_by        uuid references members(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index tasks_key_uq on tasks (workspace_id, key);
create index tasks_project_idx   on tasks (project_id) where deleted_at is null;
create index tasks_milestone_idx on tasks (milestone_id, stage, position) where deleted_at is null;
create index tasks_assignee_idx  on tasks (assignee_id, stage) where deleted_at is null;
create index tasks_due_idx       on tasks (due_date) where deleted_at is null;
create index tasks_stage_idx     on tasks (workspace_id, stage) where deleted_at is null;

create table subtasks (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references workspaces(id),
  task_id        uuid not null references tasks(id),
  title          text not null,
  assignee_id    uuid references members(id),
  status         text not null default 'todo' check (status in ('todo','in_progress','done')),
  position       int  not null default 0,
  completed_at   timestamptz,
  completed_by   uuid references members(id),
  version        int  not null default 1,
  deleted_at     timestamptz,
  deleted_by     uuid references members(id),
  delete_batch   uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index subtasks_task_idx on subtasks (task_id, position) where deleted_at is null;

-- ---------------------------------------------------------------- acceptance & review
-- One row per acceptance condition. The condition is also the check that gets run.
create table checks (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references workspaces(id),
  task_id                uuid not null references tasks(id),
  condition              text not null,
  position               int  not null default 0,
  required               boolean not null default true,
  status                 text not null default 'not_run'
                         check (status in ('not_run','passed','failed','not_applicable')),
  na_reason              text,
  expected_result        text,
  actual_result          text,
  evidence_note          text,
  tested_by              uuid references members(id),
  tested_at              timestamptz,
  tested_content_revision int,
  tested_build           text,
  version                int  not null default 1,
  deleted_at             timestamptz,
  deleted_by             uuid references members(id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index checks_task_idx on checks (task_id, position) where deleted_at is null;

create table task_links (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  task_id       uuid not null references tasks(id),
  kind          text not null default 'review' check (kind in ('review','repository','workflow','other')),
  label         text not null,
  url           text not null,
  created_by    uuid references members(id),
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index task_links_task_idx on task_links (task_id) where deleted_at is null;

create table review_snapshots (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references workspaces(id),
  task_id              uuid not null references tasks(id),
  seq                  int  not null,
  content_revision     int  not null,
  review_version       int  not null,
  context_revision     int  not null default 1,
  project_id           uuid not null,
  milestone_id         uuid not null,
  checks               jsonb not null default '[]'::jsonb,
  files                jsonb not null default '[]'::jsonb,
  subtasks_done        int  not null default 0,
  subtasks_total       int  not null default 0,
  actor_id             uuid references members(id),
  created_at           timestamptz not null default now(),
  valid                boolean not null default true,
  invalidated_at       timestamptz,
  invalidated_reason   text,
  decision             text check (decision in ('approved','needs_changes','reopened')),
  decided_by           uuid references members(id),
  decided_at           timestamptz
);
create unique index review_snapshots_seq_uq on review_snapshots (task_id, seq);
create index review_snapshots_task_idx on review_snapshots (task_id, seq desc);

create table blockers (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references workspaces(id),
  task_id               uuid not null references tasks(id),
  reason                text not null,
  accountable_member_id uuid references members(id),
  created_by            uuid references members(id),
  created_at            timestamptz not null default now(),
  resolved_at           timestamptz,
  resolved_by           uuid references members(id),
  resolution_note       text,
  deleted_at            timestamptz
);
create index blockers_task_idx on blockers (task_id) where deleted_at is null;

-- ---------------------------------------------------------------- comments
create table comments (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references workspaces(id),
  task_id            uuid not null references tasks(id),
  subtask_id         uuid references subtasks(id),
  parent_comment_id  uuid references comments(id),
  author_id          uuid not null references members(id),
  current_revision   int  not null default 1,
  created_at         timestamptz not null default now(),
  edited_at          timestamptz,
  deleted_at         timestamptz,
  deleted_by         uuid references members(id),
  is_sample          boolean not null default false
);
create index comments_task_idx on comments (task_id, created_at);

create table comment_revisions (
  id          uuid primary key default gen_random_uuid(),
  comment_id  uuid not null references comments(id),
  revision    int  not null,
  body        text not null,
  mentions    uuid[] not null default '{}',
  created_at  timestamptz not null default now(),
  unique (comment_id, revision)
);

-- Per recipient, per comment revision. opened_at = the exact comment was reached.
-- read_at = the recipient explicitly chose "Mark as read".
create table comment_recipient_state (
  comment_id    uuid not null references comments(id),
  revision      int  not null,
  recipient_id  uuid not null references members(id),
  workspace_id  uuid not null references workspaces(id),
  task_id       uuid not null references tasks(id),
  created_at    timestamptz not null default now(),
  opened_at     timestamptz,
  read_at       timestamptz,
  primary key (comment_id, revision, recipient_id)
);
create index comment_recipient_queue_idx on comment_recipient_state (recipient_id, created_at desc)
  where opened_at is null and read_at is null;

-- ---------------------------------------------------------------- files
create table attachments (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  task_id       uuid not null references tasks(id),
  comment_id    uuid references comments(id),
  name          text not null,
  mime          text not null,
  size          bigint not null,
  checksum      text not null,
  storage_key   text not null unique,
  version       int  not null default 1,
  replaces_id   uuid references attachments(id),
  is_evidence   boolean not null default false,
  uploader_id   uuid references members(id),
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references members(id)
);
create index attachments_task_idx on attachments (task_id) where deleted_at is null;

-- ---------------------------------------------------------------- notifications / activity
create table notifications (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  recipient_id  uuid not null references members(id),
  kind          text not null,
  task_id       uuid references tasks(id),
  comment_id    uuid references comments(id),
  comment_revision int,
  title         text not null default '',
  payload       jsonb not null default '{}'::jsonb,
  dedupe_key    text not null,
  actor_id      uuid references members(id),
  created_at    timestamptz not null default now(),
  seen_at       timestamptz,
  dismissed_at  timestamptz,
  unique (recipient_id, dedupe_key)
);
create index notifications_recipient_idx on notifications (recipient_id, created_at desc);

create table activity (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  actor_id      uuid references members(id),
  action        text not null,
  entity_type   text not null,
  entity_id     uuid,
  project_id    uuid,
  milestone_id  uuid,
  task_id       uuid,
  old_values    jsonb,
  new_values    jsonb,
  note          text,
  created_at    timestamptz not null default now()
);
create index activity_task_idx on activity (task_id, created_at desc);
create index activity_project_idx on activity (project_id, created_at desc);

create table completion_events (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  entity_type   text not null check (entity_type in ('milestone','project')),
  entity_id     uuid not null,
  event         text not null check (event in ('completed','reopened')),
  created_at    timestamptz not null default now()
);
create index completion_events_idx on completion_events (entity_type, entity_id, created_at desc);

create table idempotency_keys (
  member_id   uuid not null references members(id),
  key         text not null,
  method      text not null,
  path        text not null,
  status      int  not null,
  response    jsonb,
  created_at  timestamptz not null default now(),
  primary key (member_id, key)
);

-- History is immutable: no edits and no deletions, from any code path.
create function forbid_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'immutable_record: % on % is not allowed', tg_op, tg_table_name;
end $$;
create trigger activity_immutable before update or delete on activity
  for each row execute function forbid_mutation();
create trigger comment_revisions_immutable before update or delete on comment_revisions
  for each row execute function forbid_mutation();
create trigger completion_events_immutable before update or delete on completion_events
  for each row execute function forbid_mutation();

-- Comment authorship is immutable.
create function comments_author_immutable() returns trigger language plpgsql as $$
begin
  if new.author_id <> old.author_id or new.task_id <> old.task_id or new.created_at <> old.created_at then
    raise exception 'immutable_record: comment authorship cannot change';
  end if;
  return new;
end $$;
create trigger comments_author_guard before update on comments
  for each row execute function comments_author_immutable();
