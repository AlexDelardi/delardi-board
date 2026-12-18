-- public.tsk_me(p_user text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_me(p_user text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u board_users%rowtype;
begin
  select * into u from board_users where name = p_user and active;
  if not found or not (u.can_use_floor_tasks or u.can_use_backoffice_tasks) then
    raise exception 'This account does not have access to the task tracker.';
  end if;
  return jsonb_build_object('name', u.name, 'floor', u.can_use_floor_tasks, 'backoffice', u.can_use_backoffice_tasks,
    'manage', u.can_manage_tasks, 'sensitive', u.can_view_sensitive and u.can_use_backoffice_tasks, 'crm', u.can_view_crm,
    -- the suggestions inbox is gone; the key stays, always false, for a page that still reads it
    'inbox', false);
end $function$;
revoke execute on function public.tsk_me(text) from public, anon, authenticated;
grant execute on function public.tsk_me(text) to service_role;
