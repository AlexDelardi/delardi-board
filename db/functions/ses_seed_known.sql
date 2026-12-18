-- public.ses_seed_known()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_seed_known()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.ses_known_addresses (ip, last_ok_at)
  select ip, max(created_at) from public.auth_attempts
   where ok and ip is not null and ip <> '' and ip <> 'unknown'
   group by ip
  on conflict (ip) do update set last_ok_at = greatest(public.ses_known_addresses.last_ok_at, excluded.last_ok_at);
$function$;
revoke execute on function public.ses_seed_known() from public, anon, authenticated;
grant execute on function public.ses_seed_known() to service_role;
