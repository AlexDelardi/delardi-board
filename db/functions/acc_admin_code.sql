-- public.acc_admin_code(p_person uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_admin_code(p_person uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Is this person's passcode an administrator's? It is while they hold "manage access", switched on or off, and also when the
  -- right was taken away after the passcode was set: else one could take it, look the passcode up and give the right back.
  select coalesce((select u.can_manage_access
                          or exists (select 1 from acc_log l where l.person_id = u.id and l.action = 'right' and l.field = 'can_manage_access'
                                        and l.at >= coalesce(u.passcode_set_at, '-infinity'))
                     from board_users u where u.id = p_person), false);
$function$;
revoke execute on function public.acc_admin_code(uuid) from public, anon, authenticated;
grant execute on function public.acc_admin_code(uuid) to service_role;
