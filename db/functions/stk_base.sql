-- public.stk_base(p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_base(p jsonb)
 RETURNS SETOF stk_row
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_q     text := btrim(coalesce(p->>'q', ''));
  v_words text[];
  v_brand text := nullif(btrim(coalesce(p->>'brand', '')), '');
  v_cat   text := nullif(btrim(coalesce(p->>'category', '')), '');
  v_min   numeric := nullif(btrim(coalesce(p->>'price_min', '')), '')::numeric;
  v_max   numeric := nullif(btrim(coalesce(p->>'price_max', '')), '')::numeric;
begin
  if v_q <> '' then
    -- each word with \ % _ escaped, so it matches literally; every word must match somewhere
    select array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%') into v_words
      from regexp_split_to_table(v_q, '\s+') w where w <> '';
  end if;
  return query
  select x.* from (
    select o.piece_id, o.serial, o.barcode, o.brand, coalesce(o.article, m.article) article, m.collection, m.model_name,
           v.colour_code colour, o.size, m.retail_category category, o.state, o.state_since,
           o.price_uzs::numeric price_uzs
      from ops_pieces o
      left join cat_models m on m.model_id = o.model_id
      left join cat_variants v on v.variant_id = o.variant_id
     where (v_words is null or not exists (
              select 1 from unnest(v_words) w
               where not (coalesce(o.serial ilike w escape '\', false) or coalesce(o.barcode ilike w escape '\', false)
                          or coalesce(coalesce(o.article, m.article) ilike w escape '\', false)
                          or coalesce(o.brand ilike w escape '\', false) or coalesce(m.collection ilike w escape '\', false)
                          or coalesce(m.model_name ilike w escape '\', false)
                          or exists (select 1 from ops_piece_codes c where c.piece_id = o.piece_id and c.code ilike w escape '\'))))
       and (v_brand is null or o.brand = v_brand)
       and (v_cat is null or m.retail_category = v_cat)
  ) x
  where (v_min is null or x.price_uzs >= v_min) and (v_max is null or x.price_uzs <= v_max);
end $function$;
revoke execute on function public.stk_base(jsonb) from public, anon, authenticated;
grant execute on function public.stk_base(jsonb) to service_role;
