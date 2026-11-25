-- Collaborating departments on a project (owning department stays on projects.department_id).
create table project_participating_departments (
  project_id    uuid not null references projects(id) on delete cascade,
  department_id uuid not null references departments(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (project_id, department_id)
);

create index project_participating_departments_dept_idx
  on project_participating_departments (department_id);
