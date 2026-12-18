-- public.stk_facet_values(p jsonb, p_col text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_facet_values(p jsonb, p_col text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if p_col = 'brand' then
    return coalesce((select jsonb_agg(jsonb_build_object('value', t.brand, 'count', t.n) order by t.brand)
                       from (select b.brand, count(*) n from stk_rows(p, 'brand') b where b.brand is not null group by b.brand) t), '[]'::jsonb);
  elsif p_col = 'state' then
    return coalesce((select jsonb_agg(jsonb_build_object('value', t.state, 'count', t.n) order by stk_sort_num('state', t.state, null, null))
                       from (select b.state, count(*) n from stk_rows(p, 'state') b group by b.state) t), '[]'::jsonb);
  end if;
  raise exception 'That column has no checklist.';
end $function$;
revoke execute on function public.stk_facet_values(jsonb, text) from public, anon, authenticated;
grant execute on function public.stk_facet_values(jsonb, text) to service_role;
