-- public.acc_logins(p_actor text, p_days integer)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_logins(p_actor text, p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor);
begin
  if not (me->>'logins')::boolean then raise exception 'This account does not have access to the login log.'; end if;
  return usage_report(p_days);
end $function$;
revoke execute on function public.acc_logins(text, integer) from public, anon, authenticated;
grant execute on function public.acc_logins(text, integer) to service_role;
