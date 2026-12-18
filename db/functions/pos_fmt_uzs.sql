-- public.pos_fmt_uzs(p numeric)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_fmt_uzs(p numeric)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when p is null then '' when p < 0 then '-' else '' end
      || regexp_replace(abs(round(p))::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g')
$function$;
revoke execute on function public.pos_fmt_uzs(numeric) from public, anon, authenticated;
grant execute on function public.pos_fmt_uzs(numeric) to service_role;
