-- public.acc_keep_last_admin()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_keep_last_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;
revoke execute on function public.acc_keep_last_admin() from public, anon, authenticated;
grant execute on function public.acc_keep_last_admin() to service_role;
