-- Channels (ClickUp-style chat for Team Space): channels, direct messages, threads, reactions, read state.
-- NEW tables only. No existing table, column or row is altered.
--
-- One "conversation" table serves both:
--   kind = 'channel' : named channel, public or private. Public channels may be scoped to ONE
--                      department / team / project (visibility mirrors Sparks); private channels are
--                      visible to their members only (and Super Admin).
--   kind = 'dm'      : direct message (1:1, group up to 8, or a note-to-self). dm_key = sorted member ids;
--                      visible to participants ONLY (admins included).
-- Threads are one level deep (messages.parent_id -> a top-level message). Deletes are soft.
-- Default General / Welcome channels are created lazily per workspace by the app (is_default).

create table if not exists channels (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  kind          text not null default 'channel' check (kind in ('channel','dm')),
  name          text check (name is null or length(btrim(name)) between 1 and 80),
  topic         text not null default '' check (length(topic) <= 250),
  visibility    text not null default 'public' check (visibility in ('public','private')),
  department_id uuid references departments(id),
  team_id       uuid references teams(id),
  project_id    uuid references projects(id),
  is_default    boolean not null default false,
  dm_key        text,
  created_by    uuid references members(id),
  archived_at   timestamptz,
  archived_by   uuid references members(id),
  version       int  not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint channels_one_scope check (
    (case when department_id is null then 0 else 1 end)
  + (case when team_id is null then 0 else 1 end)
  + (case when project_id is null then 0 else 1 end) <= 1),
  constraint channels_kind_shape check (
    (kind = 'channel' and name is not null and dm_key is null)
    or (kind = 'dm' and dm_key is not null and visibility = 'private'
        and department_id is null and team_id is null and project_id is null))
);
create unique index if not exists channels_name_uq on channels (workspace_id, lower(name)) where kind = 'channel' and archived_at is null;
create unique index if not exists channels_dm_uq on channels (workspace_id, dm_key) where kind = 'dm';
create index if not exists channels_ws_idx on channels (workspace_id, kind, archived_at);

create table if not exists channel_members (
  channel_id uuid not null references channels(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  role       text not null default 'member' check (role in ('admin','member')),
  created_at timestamptz not null default now(),
  primary key (channel_id, member_id)
);
create index if not exists channel_members_member_idx on channel_members (member_id);

create table if not exists messages (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  channel_id   uuid not null references channels(id) on delete cascade,
  parent_id    uuid references messages(id) on delete cascade,
  author_id    uuid not null references members(id),
  body         text not null check (length(btrim(body)) between 1 and 4000),
  edited_at    timestamptz,
  deleted_at   timestamptz,
  deleted_by   uuid references members(id),
  created_at   timestamptz not null default now()
);
create index if not exists messages_channel_idx on messages (channel_id, parent_id, created_at desc);
create index if not exists messages_parent_idx on messages (parent_id, created_at) where parent_id is not null;

create table if not exists message_reactions (
  message_id uuid not null references messages(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  emoji      text not null check (length(emoji) between 1 and 32),
  created_at timestamptz not null default now(),
  primary key (message_id, member_id, emoji)
);

create table if not exists channel_reads (
  channel_id   uuid not null references channels(id) on delete cascade,
  member_id    uuid not null references members(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, member_id)
);
