-- public.ntc_unread(p_name text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ntc_unread(p_name text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when exists (select 1 from board_users u where u.name = p_name and u.active and u.can_manage_access)
              then (select count(*)::int from sec_notices where read_at is null) else 0 end;
$function$;
revoke execute on function public.ntc_unread(text) from public, anon, authenticated;
grant execute on function public.ntc_unread(text) to service_role;
