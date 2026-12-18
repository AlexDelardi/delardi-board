-- The last administrator cannot be lost.
--
-- No change to board_users may leave zero active people with the manage-access right: deleting such a person,
-- switching them off, or taking the right away is refused when nobody else active holds it.
-- Without this, one slip locks everyone out of the Access tool.
--
-- The check runs AFTER each row change. In a single statement that touches several rows, an after-row trigger
-- fires once the whole statement is done, so it sees the final state (a before-row check would see the other
-- rows still unchanged and let "switch all managers off" through). An advisory lock makes two sessions that each
-- remove a different manager at the same moment wait for one another, so the second one sees the first one's result.

create or replace function public.acc_keep_last_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Only a change that takes an active administrator out of the role matters.
  if old.active and old.can_manage_access
     and not (tg_op = 'UPDATE' and new.active and new.can_manage_access) then
    perform pg_advisory_xact_lock(hashtext('board_users_keep_last_admin'));
    if not exists (select 1 from public.board_users where active and can_manage_access) then
      raise exception 'This is the last administrator. Give the right to someone else first.' using errcode = 'P0001';
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.acc_keep_last_admin() from public, anon, authenticated;

drop trigger if exists board_users_keep_last_admin on public.board_users;
create trigger board_users_keep_last_admin
  after update or delete on public.board_users
  for each row execute function public.acc_keep_last_admin();
