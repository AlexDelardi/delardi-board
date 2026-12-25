-- public.dev_this(p_actor text, p_marker_hash text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.dev_this(p_actor text, p_marker_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The number of the browser that is asking, for the list of devices; null when it is not remembered. Only for an
-- administrator. It gets the marker's fingerprint, never the marker, and keeps nothing.
declare me jsonb := acc_me(p_actor);
begin
  return jsonb_build_object('id', ses_device_of(p_marker_hash));
end $function$;
revoke execute on function public.dev_this(text, text) from public, anon, authenticated;
grant execute on function public.dev_this(text, text) to service_role;
