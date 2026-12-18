-- public.tool_id(p_label text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tool_id(p_label text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select t.id from public.app_tools t where t.active and (t.id = p_label or p_label = any (t.aliases)) order by (t.id = p_label) desc, t.position limit 1
$function$;
revoke execute on function public.tool_id(text) from public, anon, authenticated;
grant execute on function public.tool_id(text) to service_role;
