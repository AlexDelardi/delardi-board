-- public.pos_can_add_client(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_can_add_client(p_actor text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_view_crm and u.can_edit_crm)
$function$;
revoke execute on function public.pos_can_add_client(text) from public, anon, authenticated;
grant execute on function public.pos_can_add_client(text) to service_role;
