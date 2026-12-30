-- public.lbl_start(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_start(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := lbl_me(p_actor);
begin
  -- What the Labels page needs when it opens: who asks, how many pieces are in store, have no tag yet or have a tag
  -- with another price than today's, and the two lists it filters by. The brands by name. The arrivals (a brand and
  -- the day its pieces arrived) newest first, those without a date last; "key" is what lbl_list takes as "arrival":
  -- the brand, "|", and the date or nothing.
  return (
    with r as materialized (select x.brand, x.arrived, x.prints, x.price_uzs, x.last_price from lbl_rows() x)
    select jsonb_build_object(
      'me', me,
      'counts', (select jsonb_build_object('in_store', count(*), 'no_tag', count(*) filter (where r.prints = 0),
                   'price_changed', count(*) filter (where r.prints > 0 and r.last_price is distinct from r.price_uzs)) from r),
      'brands', coalesce((
        select jsonb_agg(jsonb_build_object('brand', b.brand, 'n', b.n, 'no_tag', b.no_tag) order by b.brand)
          from (select r.brand, count(*) n, count(*) filter (where r.prints = 0) no_tag from r group by r.brand) b), '[]'::jsonb),
      'arrivals', coalesce((
        select jsonb_agg(jsonb_build_object('key', a.brand || '|' || coalesce(to_char(a.arrived, 'YYYY-MM-DD'), ''), 'brand', a.brand,
                           'arrived', a.arrived, 'n', a.n, 'no_tag', a.no_tag) order by a.arrived desc nulls last, a.brand)
          from (select r.brand, r.arrived, count(*) n, count(*) filter (where r.prints = 0) no_tag from r group by r.brand, r.arrived) a), '[]'::jsonb)));
end $function$;
revoke execute on function public.lbl_start(text) from public, anon, authenticated;
grant execute on function public.lbl_start(text) to service_role;
