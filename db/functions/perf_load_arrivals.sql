-- public.perf_load_arrivals(p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_load_arrivals(p jsonb, p_actor text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n int;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  -- a payload without rows gives null here, and null must not pass as "fine"
  if coalesce(jsonb_typeof(p->'rows'), '') <> 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'No arrival rows were sent.'; end if;
  delete from perf_arrivals where true;
  insert into perf_arrivals(month, brand, units, rrp_usd, sold_units, left_units, source)
  -- one line per month and brand, whatever the spelling of the brand in the rows
  select ((r->>'month') || '-01')::date, max(btrim(r->>'brand')), sum(coalesce((r->>'units')::int, 0)), sum(coalesce((r->>'rrp_usd')::numeric, 0)),
         sum(coalesce((r->>'sold_units')::int, 0)), sum(coalesce((r->>'left_units')::int, 0)), p->>'source'
    from jsonb_array_elements(p->'rows') r
   where btrim(coalesce(r->>'brand', '')) <> ''
   group by ((r->>'month') || '-01')::date, lower(btrim(r->>'brand'));
  get diagnostics n = row_count;
  insert into perf_input_log(actor, what, ref, new) values (p_actor, 'arrivals', p->>'source', jsonb_build_object('rows', n));
  return n;
end $function$;
revoke execute on function public.perf_load_arrivals(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_load_arrivals(jsonb, text) to service_role;
