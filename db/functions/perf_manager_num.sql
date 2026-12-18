-- public.perf_manager_num(v jsonb, p_what text, p_decimals integer, p_max numeric)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_manager_num(v jsonb, p_what text, p_decimals integer DEFAULT 0, p_max numeric DEFAULT '1000000000000'::bigint)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'number' then raise exception '% must be a number.', p_what; end if;
  n := (v #>> '{}')::numeric;
  if n < 0 then raise exception '% cannot be below zero.', p_what; end if;
  if n > p_max then raise exception '% is too large.', p_what; end if;
  if n <> round(n, p_decimals) then
    if p_decimals = 0 then raise exception '% must be a whole number.', p_what; end if;
    raise exception '% can have at most % decimals.', p_what, p_decimals;
  end if;
  return n;
end $function$;
revoke execute on function public.perf_manager_num(jsonb, text, integer, numeric) from public, anon, authenticated;
grant execute on function public.perf_manager_num(jsonb, text, integer, numeric) to service_role;
