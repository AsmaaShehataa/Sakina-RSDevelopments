-- Collaborators help finish work; only the primary assignee may change status.

create table if not exists task_collaborators (
  task_id    uuid not null references tasks(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, member_id)
);

create index if not exists task_collaborators_member_idx on task_collaborators (member_id);
