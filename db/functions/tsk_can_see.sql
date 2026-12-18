-- public.tsk_can_see(p_me jsonb, p_ribbon text, p_sensitive boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.tsk_can_see(p_me jsonb, p_ribbon text, p_sensitive boolean)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((p_me->>p_ribbon)::boolean, false) and (not coalesce(p_sensitive, false) or coalesce((p_me->>'sensitive')::boolean, false))
$function$;
revoke execute on function public.tsk_can_see(jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.tsk_can_see(jsonb, text, boolean) to service_role;
