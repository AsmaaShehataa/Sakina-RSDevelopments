-- Personal task types for My Space composer (Task / Bug / Meeting note).

alter table personal_tasks
  add column item_type text not null default 'task'
  check (item_type in ('task', 'bug', 'meeting_note'));

create index personal_tasks_item_type_idx
  on personal_tasks (workspace_id, owner_id, item_type);
