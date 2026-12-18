-- public.usage_tool_of(s editor_sessions)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.usage_tool_of(s editor_sessions)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case
    when s.can_use_access then 'access'
    when s.can_use_perf then 'performance'
    when s.can_use_stock then 'inventory'
    when s.can_use_sales then 'registry'
    when s.can_use_tasks then 'tasks'
    when s.can_view_catalogue then 'catalogue'
    when s.can_view_crm then 'crm'
    when s.can_view_board then 'board'
    else 'other' end
$function$;
revoke execute on function public.usage_tool_of(editor_sessions) from public, anon, authenticated;
grant execute on function public.usage_tool_of(editor_sessions) to service_role;
