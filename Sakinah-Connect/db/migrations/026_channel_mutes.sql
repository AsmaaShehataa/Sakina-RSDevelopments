-- Per-user channel mute (hides unread badges / notifications for that person only).
-- NEW table only. No existing table, column or row is altered.
create table if not exists channel_mutes (
  channel_id uuid not null references channels(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  muted_at   timestamptz not null default now(),
  primary key (channel_id, member_id)
);
create index if not exists channel_mutes_member_idx on channel_mutes (member_id);
