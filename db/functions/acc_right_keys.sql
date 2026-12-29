-- public.acc_right_keys()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_right_keys()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue', 'can_reserve_pieces', 'can_ask_assistant',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance', 'can_view_manager_kpis', 'can_view_my_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_print_tags',
    'can_manage_access', 'can_view_logins']
$function$;
revoke execute on function public.acc_right_keys() from public, anon, authenticated;
grant execute on function public.acc_right_keys() to service_role;
