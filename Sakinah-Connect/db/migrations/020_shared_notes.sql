-- Shared notes: org-visible threads with view-only root + replies + access grants.

create table shared_notes (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  author_id     uuid not null references members(id) on delete cascade,
  title         text not null default 'Untitled',
  notes_doc     jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  version       int not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index shared_notes_workspace_updated_idx
  on shared_notes (workspace_id, updated_at desc);

create index shared_notes_author_idx
  on shared_notes (workspace_id, author_id, updated_at desc);

create table shared_note_replies (
  id            uuid primary key default gen_random_uuid(),
  note_id       uuid not null references shared_notes(id) on delete cascade,
  author_id     uuid not null references members(id) on delete cascade,
  body_doc      jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index shared_note_replies_note_idx
  on shared_note_replies (note_id, created_at);

create table shared_note_access (
  note_id       uuid not null references shared_notes(id) on delete cascade,
  member_id     uuid not null references members(id) on delete cascade,
  via           text not null check (via in ('share', 'mention')),
  created_by    uuid not null references members(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (note_id, member_id)
);

create index shared_note_access_member_idx
  on shared_note_access (member_id, note_id);
