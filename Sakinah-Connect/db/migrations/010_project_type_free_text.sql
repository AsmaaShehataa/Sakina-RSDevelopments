-- Project type is free text (no longer limited to internal_software / automation).
alter table projects drop constraint if exists projects_type_check;
