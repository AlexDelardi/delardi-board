-- public.stk_arrived_sort(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_arrived_sort(p_piece uuid)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(stk_piece_arrived(p_piece)::timestamptz, make_timestamptz(stk_piece_arrived_year(p_piece), 1, 1, 0, 0, 0));
$function$;
revoke execute on function public.stk_arrived_sort(uuid) from public, anon, authenticated;
grant execute on function public.stk_arrived_sort(uuid) to service_role;
