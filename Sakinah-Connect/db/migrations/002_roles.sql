-- Expand membership roles for company use:
--   super_admin (protected master) · manager · employee
-- Migrates legacy owner → super_admin and engineer → employee.

drop trigger if exists members_protect_owner on members;
drop function if exists protect_owner_member();

alter table members drop constraint if exists members_role_check;
update members set role = 'super_admin' where role = 'owner';
update members set role = 'employee' where role = 'engineer';
alter table members add constraint members_role_check check (role in ('super_admin','manager','employee'));

drop index if exists members_single_owner_uq;
create unique index members_single_super_admin_uq on members (workspace_id) where role = 'super_admin';

create function protect_super_admin_member() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.is_protected or old.role = 'super_admin' then
      raise exception 'protected_owner: the Super Admin cannot be deleted';
    end if;
    return old;
  end if;
  if old.is_protected or old.role = 'super_admin' then
    if new.role <> old.role or new.is_protected <> old.is_protected
       or new.state <> old.state or new.workspace_id <> old.workspace_id then
      raise exception 'protected_owner: the Super Admin identity, role and state are protected';
    end if;
  elsif new.role = 'super_admin' and old.role <> 'super_admin' then
    raise exception 'protected_owner: Super Admin authority cannot be granted';
  end if;
  return new;
end $$;

create trigger members_protect_super_admin before update or delete on members
  for each row execute function protect_super_admin_member();
