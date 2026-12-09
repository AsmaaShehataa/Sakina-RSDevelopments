-- Per-message mention targets for Channels (@name and @all fan-out).
-- NEW table only. No existing table, column or row is altered.
-- via = 'name' : the author mentioned this member by name.
-- via = 'all'  : the member is in the audience of an @all mention (one row per recipient).
create table if not exists message_mentions (
  message_id uuid not null references messages(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  via        text not null check (via in ('name','all')),
  created_at timestamptz not null default now(),
  primary key (message_id, member_id, via)
);
create index if not exists message_mentions_member_idx on message_mentions (member_id, message_id);
