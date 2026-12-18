-- public.perf_manager_date(v jsonb, p_what text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_manager_date(v jsonb, p_what text)
 RETURNS date
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '% must be a date.', p_what; end if;
  begin
    return (v #>> '{}')::date;
  exception when others then
    raise exception '% must be a date.', p_what;
  end;
end $function$;
revoke execute on function public.perf_manager_date(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_manager_date(jsonb, text) to service_role;
