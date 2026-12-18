-- public.pos_key_label(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_key_label(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when nullif(btrim(p), '') is null then null
              else upper(left(replace(btrim(p), '_', ' '), 1)) || lower(substr(replace(btrim(p), '_', ' '), 2)) end
$function$;
revoke execute on function public.pos_key_label(text) from public, anon, authenticated;
grant execute on function public.pos_key_label(text) to service_role;
