-- public.pos_ticket_by_line(p_line uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_ticket_by_line(p_line uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select ticket_id from ops_ticket_lines where line_id = p_line
$function$;
revoke execute on function public.pos_ticket_by_line(uuid) from public, anon, authenticated;
grant execute on function public.pos_ticket_by_line(uuid) to service_role;
