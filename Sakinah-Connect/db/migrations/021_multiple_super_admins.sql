-- Allow multiple Super Admins per workspace.
-- The bootstrap Owner (is_protected) remains undeletable / undeposable.
-- Additional Super Admins may be created or promoted by an existing Super Admin.

drop index if exists members_single_super_admin_uq;

create or replace function protect_super_admin_member() returns trigger language plpgsql as $$
begin
  if TG_OP = 'DELETE' then
    if old.is_protected then
      raise exception 'protected_owner: the Super Admin cannot be deleted';
    end if;
    return old;
  end if;

  -- Protected Owner identity cannot change role/state/protection flag.
  if old.is_protected then
    if new.role is distinct from old.role
       or new.state is distinct from old.state
       or new.is_protected is distinct from old.is_protected then
      raise exception 'protected_owner: the Super Admin identity, role and state are protected';
    end if;
  end if;

  return new;
end;
$$;
