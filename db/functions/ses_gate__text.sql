-- public.ses_gate(p_ip text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ses_gate(p_ip text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.ses_gate(p_ip, null) - 'device';
$function$;
revoke execute on function public.ses_gate(text) from public, anon, authenticated;
grant execute on function public.ses_gate(text) to service_role;
