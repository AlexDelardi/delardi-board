-- public.sec_notice(p_kind text, p_body text, p_ip text, p_person text, p_data jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.sec_notice(p_kind text, p_body text, p_ip text, p_person text, p_data jsonb DEFAULT NULL::jsonb)
 RETURNS bigint
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.sec_notices (kind, body, ip, person, data) values (p_kind, p_body, p_ip, p_person, p_data) returning id;
$function$;
revoke execute on function public.sec_notice(text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.sec_notice(text, text, text, text, jsonb) to service_role;
