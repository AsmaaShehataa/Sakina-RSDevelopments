-- Notion-style block document for the task Notes tab (TipTap JSON).
alter table tasks
  add column if not exists notes_doc jsonb not null
  default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb;
