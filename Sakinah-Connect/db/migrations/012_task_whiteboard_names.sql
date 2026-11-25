-- Multiple named whiteboards per task (choose / create / rename / delete).
alter table task_whiteboards add column if not exists id uuid;
update task_whiteboards set id = gen_random_uuid() where id is null;
alter table task_whiteboards alter column id set default gen_random_uuid();
alter table task_whiteboards alter column id set not null;

alter table task_whiteboards add column if not exists name text;
update task_whiteboards set name = 'Whiteboard' where name is null or btrim(name) = '';
alter table task_whiteboards alter column name set not null;

alter table task_whiteboards add column if not exists created_at timestamptz;
update task_whiteboards set created_at = coalesce(updated_at, now()) where created_at is null;
alter table task_whiteboards alter column created_at set default now();
alter table task_whiteboards alter column created_at set not null;

-- Replace task_id primary key with id.
alter table task_whiteboards drop constraint if exists task_whiteboards_pkey;
alter table task_whiteboards add primary key (id);

create unique index if not exists task_whiteboards_task_name_uq
  on task_whiteboards (task_id, lower(name));

create index if not exists task_whiteboards_task_updated_idx
  on task_whiteboards (task_id, updated_at desc);
