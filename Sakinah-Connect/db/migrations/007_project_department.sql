-- Owning department for a project (must be one of the sprint's included departments).
alter table projects add column if not exists department_id uuid references departments(id);

create index if not exists projects_department_idx on projects (department_id) where deleted_at is null;
