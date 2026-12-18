-- public.stk_rows(p jsonb, p_skip text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_rows(p jsonb, p_skip text DEFAULT NULL::text)
 RETURNS SETOF stk_row
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_skip   text := coalesce(p_skip, '');
  v_brands text[] := case when jsonb_typeof(p->'brands') = 'array' and jsonb_array_length(p->'brands') > 0
                          then array(select jsonb_array_elements_text(p->'brands')) end;
  v_states text[] := case when jsonb_typeof(p->'states') = 'array' then array(select jsonb_array_elements_text(p->'states')) end;
begin
  return query
  select b.* from stk_base(case when v_skip = 'brand' then p - 'brand' else p end) b
   where (v_skip = 'brand' or v_brands is null or b.brand = any(v_brands))
     and (v_skip = 'state' or v_states is null or b.state = any(v_states));
end $function$;
revoke execute on function public.stk_rows(jsonb, text) from public, anon, authenticated;
grant execute on function public.stk_rows(jsonb, text) to service_role;
