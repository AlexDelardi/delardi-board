-- public.prune_board_ephemera()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.prune_board_ephemera()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  delete from public.editor_sessions where expires_at < now() - interval '1 day';
  delete from public.auth_attempts   where created_at  < now() - interval '7 days';
$function$;
revoke execute on function public.prune_board_ephemera() from public, anon, authenticated;
grant execute on function public.prune_board_ephemera() to service_role;
