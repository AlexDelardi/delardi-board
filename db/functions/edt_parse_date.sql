-- public.edt_parse_date(p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.edt_parse_date(p jsonb)
 RETURNS date
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v text; d date;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'string' then raise exception 'That is not a real date.'; end if;
  v := btrim(p #>> '{}');
  if v = '' then return null; end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'That is not a real date.'; end if;
  begin d := v::date; exception when others then d := null; end;
  if d is null or to_char(d, 'YYYY-MM-DD') <> v then raise exception 'That is not a real date.'; end if;
  return d;
end $function$;
revoke execute on function public.edt_parse_date(jsonb) from public, anon, authenticated;
grant execute on function public.edt_parse_date(jsonb) to service_role;
