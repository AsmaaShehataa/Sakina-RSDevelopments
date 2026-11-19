-- Company (workspace) → Departments → Sprints → Projects → Milestones → Tasks
-- Phase 1: full relational model (requests/events/rollover tables included for later phases).

-- ---------------------------------------------------------------- departments
create table departments (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  name          text not null,
  description   text not null default '',
  archived_at   timestamptz,
  archived_by   uuid references members(id),
  version       int  not null default 1,
  created_by    uuid references members(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index departments_name_uq on departments (workspace_id, lower(name)) where archived_at is null;
create index departments_ws_idx on departments (workspace_id, archived_at);

create table department_members (
  department_id uuid not null references departments(id) on delete cascade,
  member_id     uuid not null references members(id) on delete cascade,
  is_primary    boolean not null default false,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now(),
  primary key (department_id, member_id)
);
create unique index department_members_primary_uq on department_members (member_id) where is_primary;
create index department_members_member_idx on department_members (member_id);
create index department_admins_idx on department_members (department_id) where is_admin;

-- ---------------------------------------------------------------- evolve sprints
alter table sprints add column if not exists managing_department_id uuid references departments(id);
alter table sprints add column if not exists description text not null default '';
alter table sprints add column if not exists closure_reason text;
alter table sprints add column if not exists closed_by uuid references members(id);
alter table sprints add column if not exists closed_at timestamptz;
alter table sprints add column if not exists closure_kind text check (closure_kind is null or closure_kind in ('completed','closed_with_rollover'));

drop index if exists sprints_one_current_uq;

-- Drop legacy check before remapping statuses
alter table sprints drop constraint if exists sprints_status_check;

-- Map legacy statuses → planning / current / closed
update sprints set status = 'planning' where status = 'future';
update sprints set status = 'closed', closed_at = coalesce(completed_at, now()) where status = 'past';

alter table sprints add constraint sprints_status_check check (status in ('planning','current','closed'));

create table sprint_participating_departments (
  sprint_id     uuid not null references sprints(id) on delete cascade,
  department_id uuid not null references departments(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (sprint_id, department_id)
);

create table sprint_members (
  sprint_id  uuid not null references sprints(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sprint_id, member_id)
);
create index sprint_members_member_idx on sprint_members (member_id);

create table sprint_admins (
  sprint_id  uuid not null references sprints(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sprint_id, member_id)
);

-- ---------------------------------------------------------------- projects under sprints
alter table projects add column if not exists sprint_id uuid references sprints(id);
alter table projects add column if not exists description text not null default '';
alter table projects add column if not exists objectives text not null default '';

create table project_members (
  project_id uuid not null references projects(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  role       text not null check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  primary key (project_id, member_id)
);
create index project_members_member_idx on project_members (member_id);
create index project_owners_idx on project_members (project_id) where role = 'owner';

create table migration_project_splits (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id),
  source_project_id uuid not null references projects(id),
  clone_project_id  uuid not null references projects(id),
  sprint_id       uuid not null references sprints(id),
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- project requests (Phase 2 APIs)
create table project_requests (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references workspaces(id),
  sprint_id         uuid not null references sprints(id),
  requester_id      uuid not null references members(id),
  proposed_name     text not null,
  description       text not null default '',
  objective         text not null default '',
  proposed_member_ids uuid[] not null default '{}',
  proposed_starts_on date,
  proposed_ends_on   date,
  status            text not null default 'pending'
                    check (status in ('pending','changes_requested','approved','rejected')),
  reviewer_id       uuid references members(id),
  review_note       text,
  reviewed_at       timestamptz,
  created_project_id uuid references projects(id),
  version           int not null default 1,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index project_requests_sprint_idx on project_requests (sprint_id, status) where deleted_at is null;

-- ---------------------------------------------------------------- task assignees + history
create table task_assignees (
  task_id    uuid not null references tasks(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, member_id)
);
create index task_assignees_member_idx on task_assignees (member_id);

create table task_status_history (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  task_id      uuid not null references tasks(id) on delete cascade,
  from_status  text,
  to_status    text not null,
  actor_id     uuid references members(id),
  note         text,
  created_at   timestamptz not null default now()
);
create index task_status_history_task_idx on task_status_history (task_id, created_at);

alter table tasks add column if not exists planned_start_on date;
alter table tasks add column if not exists work_started_at timestamptz;
alter table tasks add column if not exists reviewer_id uuid references members(id);

-- Priority: low/normal/high/urgent → 1/3/5
alter table tasks alter column priority drop default;
alter table tasks add column if not exists priority_n int;

update tasks set priority_n = case priority
  when 'low' then 1
  when 'normal' then 3
  when 'high' then 5
  when 'urgent' then 5
  else 3
end;

alter table tasks drop column priority;
alter table tasks rename column priority_n to priority;
alter table tasks alter column priority set not null;
alter table tasks alter column priority set default 3;
alter table tasks add constraint tasks_priority_check check (priority in (1, 3, 5));

-- Stage rename approved → successfully_done
update tasks set stage = 'successfully_done' where stage = 'approved';
alter table tasks drop constraint if exists tasks_stage_check;
alter table tasks add constraint tasks_stage_check
  check (stage in ('todo','in_progress','ready_for_review','in_review','needs_changes','successfully_done'));

-- Subtask simple incomplete/done
update subtasks set status = 'done' where status = 'done';
update subtasks set status = 'incomplete' where status in ('todo','in_progress');
alter table subtasks drop constraint if exists subtasks_status_check;
alter table subtasks alter column status set default 'incomplete';
alter table subtasks add constraint subtasks_status_check check (status in ('incomplete','done'));

-- ---------------------------------------------------------------- rollover (Phase 2)
create table rollover_events (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references workspaces(id),
  task_id             uuid not null references tasks(id),
  source_sprint_id    uuid not null references sprints(id),
  source_project_id   uuid not null references projects(id),
  source_milestone_id uuid not null references milestones(id),
  dest_sprint_id      uuid not null references sprints(id),
  dest_project_id     uuid not null references projects(id),
  dest_milestone_id   uuid not null references milestones(id),
  reason              text not null,
  actor_id            uuid references members(id),
  batch_id            uuid,
  created_at          timestamptz not null default now()
);
create index rollover_events_task_idx on rollover_events (task_id, created_at);

-- ---------------------------------------------------------------- project events (Phase 3)
create table project_events (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  project_id    uuid not null references projects(id),
  task_id       uuid references tasks(id),
  title         text not null,
  description   text not null default '',
  event_type    text not null check (event_type in ('meeting','visit','interview')),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  timezone      text not null default 'Africa/Cairo',
  location      text,
  meeting_url   text,
  organizer_id  uuid not null references members(id),
  status        text not null default 'scheduled'
                check (status in ('proposed','scheduled','cancelled')),
  version       int not null default 1,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index project_events_project_idx on project_events (project_id, starts_at) where deleted_at is null;

create table project_event_participants (
  event_id   uuid not null references project_events(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, member_id)
);

-- ---------------------------------------------------------------- attachments: Drive links
alter table attachments add column if not exists kind text not null default 'file';
alter table attachments add constraint attachments_kind_check check (kind in ('file','drive_link'));
alter table attachments add column if not exists drive_url text;
-- Drive links may omit binary storage
alter table attachments alter column mime drop not null;
alter table attachments alter column size drop not null;
alter table attachments alter column checksum drop not null;
alter table attachments alter column storage_key drop not null;

-- ---------------------------------------------------------------- bootstrap + backfill
do $$
declare
  ws record;
  dept_id uuid;
  mig_sprint_id uuid;
  proj record;
  sprint_counts record;
  preferred uuid;
  clone_id uuid;
  clone_prefix text;
  n int;
  mid uuid;
begin
  for ws in select id from workspaces loop
    -- Department General
    insert into departments (workspace_id, name, description)
    values (ws.id, 'General', 'Default department created during hierarchy migration')
    returning id into dept_id;

    -- Members → primary department; managers become dept admins then demoted to employee
    insert into department_members (department_id, member_id, is_primary, is_admin)
    select dept_id, m.id, true, (m.role = 'manager')
    from members m where m.workspace_id = ws.id
    on conflict do nothing;

    update members set role = 'employee', updated_at = now()
    where workspace_id = ws.id and role = 'manager';

    -- Attach sprints to General; ensure at least one planning sprint for orphans
    update sprints set managing_department_id = dept_id where workspace_id = ws.id;

    if not exists (select 1 from sprints where workspace_id = ws.id and status = 'planning') then
      insert into sprints (workspace_id, name, status, managing_department_id, starts_on, ends_on, position, description)
      values (ws.id, 'Migration Sprint', 'planning', dept_id, current_date, current_date + 13, 0, 'Holds projects that had no sprint assignment')
      returning id into mig_sprint_id;
    else
      select id into mig_sprint_id from sprints
      where workspace_id = ws.id and status = 'planning'
      order by position, created_at limit 1;
    end if;

    -- Sprint admins: department admins of managing dept
    insert into sprint_admins (sprint_id, member_id)
    select s.id, dm.member_id
    from sprints s
    join department_members dm on dm.department_id = s.managing_department_id and dm.is_admin
    where s.workspace_id = ws.id
    on conflict do nothing;

    -- Also add super_admins as sprint admins for continuity
    insert into sprint_admins (sprint_id, member_id)
    select s.id, m.id
    from sprints s
    cross join members m
    where s.workspace_id = ws.id and m.workspace_id = ws.id and m.role = 'super_admin'
    on conflict do nothing;

    -- Assign each project to a sprint (0 / 1 / N task sprints)
    for proj in
      select p.* from projects p where p.workspace_id = ws.id and p.deleted_at is null
    loop
      -- Collect distinct sprint_ids from tasks
      create temporary table if not exists _proj_sprints (
        sprint_id uuid
      ) on commit drop;
      delete from _proj_sprints;
      insert into _proj_sprints (sprint_id)
      select distinct t.sprint_id from tasks t
      where t.project_id = proj.id and t.deleted_at is null and t.sprint_id is not null;

      select count(*) into n from _proj_sprints;

      if n = 0 then
        update projects set sprint_id = mig_sprint_id, description = coalesce(nullif(description,''), purpose)
        where id = proj.id;
      elsif n = 1 then
        select sprint_id into preferred from _proj_sprints limit 1;
        update projects set sprint_id = preferred, description = coalesce(nullif(description,''), purpose)
        where id = proj.id;
      else
        -- Prefer current sprint if present, else most tasks
        select ps.sprint_id into preferred
        from _proj_sprints ps
        join sprints s on s.id = ps.sprint_id
        order by case when s.status = 'current' then 0 else 1 end,
                 (select count(*) from tasks t where t.project_id = proj.id and t.sprint_id = ps.sprint_id and t.deleted_at is null) desc
        limit 1;

        update projects set sprint_id = preferred, description = coalesce(nullif(description,''), purpose)
        where id = proj.id;

        for sprint_counts in select sprint_id from _proj_sprints where sprint_id <> preferred loop
          clone_prefix := left(proj.key_prefix || substr(replace(sprint_counts.sprint_id::text,'-',''),1,2), 6);
          n := 0;
          while exists (select 1 from projects where workspace_id = ws.id and key_prefix = clone_prefix) loop
            n := n + 1;
            clone_prefix := left(proj.key_prefix || n::text, 6);
          end loop;

          insert into projects (
            workspace_id, key_prefix, name, type, purpose, status, sprint_id, description, objectives,
            context, context_links, target_date, assignee_id, created_by, is_sample
          )
          select workspace_id, clone_prefix, name || ' (' || (select name from sprints where id = sprint_counts.sprint_id) || ')',
                 type, purpose, status, sprint_counts.sprint_id, coalesce(nullif(description,''), purpose), objectives,
                 context, context_links, target_date, assignee_id, created_by, is_sample
          from projects where id = proj.id
          returning id into clone_id;

          insert into migration_project_splits (workspace_id, source_project_id, clone_project_id, sprint_id)
          values (ws.id, proj.id, clone_id, sprint_counts.sprint_id);

          -- Ensure a milestone on the clone
          insert into milestones (workspace_id, project_id, title, outcome, position, created_by)
          select workspace_id, clone_id, 'Migrated work', 'Tasks moved during hierarchy migration', 0, created_by
          from projects where id = clone_id;

          update tasks t set
            project_id = clone_id,
            milestone_id = (select id from milestones where project_id = clone_id order by position limit 1),
            updated_at = now()
          where t.project_id = proj.id and t.sprint_id = sprint_counts.sprint_id and t.deleted_at is null;
        end loop;
      end if;
    end loop;

    drop table if exists _proj_sprints;

    -- Denormalize task.sprint_id from project
    update tasks t set sprint_id = p.sprint_id
    from projects p where p.id = t.project_id and t.workspace_id = ws.id;

    -- Project members from creator / assignee
    insert into project_members (project_id, member_id, role)
    select p.id, p.created_by, 'owner'
    from projects p
    where p.workspace_id = ws.id and p.deleted_at is null and p.created_by is not null
    on conflict do nothing;

    insert into project_members (project_id, member_id, role)
    select p.id, p.assignee_id, 'member'
    from projects p
    where p.workspace_id = ws.id and p.deleted_at is null and p.assignee_id is not null
    on conflict do nothing;

    -- Ensure every project has an owner (fallback: first super_admin)
    for proj in
      select p.id from projects p
      where p.workspace_id = ws.id and p.deleted_at is null
        and not exists (select 1 from project_members pm where pm.project_id = p.id and pm.role = 'owner')
    loop
      select m.id into mid from members m where m.workspace_id = ws.id and m.role = 'super_admin' limit 1;
      if mid is not null then
        insert into project_members (project_id, member_id, role) values (proj.id, mid, 'owner')
        on conflict (project_id, member_id) do update set role = 'owner';
      end if;
    end loop;

    -- Sprint members from project members + task assignees
    insert into sprint_members (sprint_id, member_id)
    select distinct p.sprint_id, pm.member_id
    from projects p
    join project_members pm on pm.project_id = p.id
    where p.workspace_id = ws.id and p.sprint_id is not null
    on conflict do nothing;

    insert into sprint_members (sprint_id, member_id)
    select distinct t.sprint_id, t.assignee_id
    from tasks t
    where t.workspace_id = ws.id and t.sprint_id is not null and t.assignee_id is not null and t.deleted_at is null
    on conflict do nothing;

    insert into sprint_members (sprint_id, member_id)
    select sa.sprint_id, sa.member_id from sprint_admins sa
    join sprints s on s.id = sa.sprint_id where s.workspace_id = ws.id
    on conflict do nothing;

    -- Task assignees from legacy assignee_id
    insert into task_assignees (task_id, member_id)
    select t.id, t.assignee_id from tasks t
    where t.workspace_id = ws.id and t.assignee_id is not null and t.deleted_at is null
    on conflict do nothing;
  end loop;
end $$;

-- Require project.sprint_id and sprint.managing_department_id
alter table projects alter column sprint_id set not null;
alter table sprints alter column managing_department_id set not null;

create index projects_sprint_idx on projects (sprint_id) where deleted_at is null;

-- Members role: keep manager in check for safety during transition, but backfill demoted them
-- Tighten to super_admin | employee after demotion
alter table members drop constraint if exists members_role_check;
alter table members add constraint members_role_check check (role in ('super_admin','employee','manager'));
