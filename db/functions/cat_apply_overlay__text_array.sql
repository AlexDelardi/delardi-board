-- public.cat_apply_overlay(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_apply_overlay(p_models text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer; r record; added int;
  -- the colours of the designs in scope (null: every colour)
  v_vars text[] := case when p_models is not null then array(select cv.variant_id from cat_variants cv where cv.model_id = any(p_models)) end;
begin
  -- keys each model gains for the first time (for completeness)
  create temp table _ov_new on commit drop as
    select v.model_id, count(distinct o.key) filter (where a.key is null) n_new
    from cat_overlay o join cat_variants v using (variant_id)
    left join cat_attributes a on a.variant_id = o.variant_id and a.key = o.key
    join cat_models m on m.model_id = v.model_id
    join cat_expected_keys e on e.category = m.category and e.key = o.key
    where p_models is null or v.model_id = any(p_models)
    group by v.model_id;
  delete from cat_attributes a using cat_overlay o where a.variant_id = o.variant_id and a.key = o.key
    and (v_vars is null or o.variant_id = any(v_vars));
  insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
    select o.variant_id, o.key, o.value, o.value_num, o.flag, null
    from cat_overlay o join cat_variants v using (variant_id)
    where p_models is null or v.model_id = any(p_models);
  get diagnostics n = row_count;
  -- model columns that mirror attributes
  update cat_models m set
    name_en = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'name_en' limit 1), m.name_en),
    name_ru = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'name_ru' limit 1), m.name_ru),
    model_name = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'model_name' limit 1), m.model_name),
    collection = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'collection' limit 1), m.collection),
    subcategory = coalesce((select o.value from cat_overlay o join cat_variants v using (variant_id) where v.model_id = m.model_id and o.key = 'subcategory' limit 1), m.subcategory)
  where m.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id))
    and (p_models is null or m.model_id = any(p_models));
  -- sources
  update cat_variants v set sources = (select array_agg(distinct s) from unnest(coalesce(v.sources, '{}') ||
      (select array_agg(distinct split_part(o.source, ', p.', 1)) from cat_overlay o where o.variant_id = v.variant_id)) s)
  where v.variant_id in (select variant_id from cat_overlay) and (v_vars is null or v.variant_id = any(v_vars));
  -- completeness, crucial gaps, unconfirmed marks
  update cat_models m set
    completeness = least(100, m.completeness + round(100.0 * x.n_new / 33)),
    missing_crucial = coalesce((select array_agg(e.key order by e.sort_order) from cat_expected_keys e
        where e.category = m.category and e.crucial and not exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
          where v.model_id = m.model_id and a.key = e.key)), '{}'),
    has_unconfirmed = exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
          where v.model_id = m.model_id and a.flag = 'unconfirmed')
  from _ov_new x where x.model_id = m.model_id;
  -- unconfirmed marks for every design the overlay touches (corrections carry their own flag)
  update cat_models m set has_unconfirmed = x.h
    from (select m2.model_id, exists (select 1 from cat_attributes a join cat_variants v using (variant_id)
                                       where v.model_id = m2.model_id and a.flag = 'unconfirmed') h
            from cat_models m2
           where m2.model_id in (select v.model_id from cat_overlay o join cat_variants v using (variant_id))
             and (p_models is null or m2.model_id = any(p_models))) x
  where m.model_id = x.model_id and m.has_unconfirmed is distinct from x.h;
  -- v2 facet cache: refresh after a floor edit, but not when cat_load already
  -- owns the transaction (it sets cat.skip_v2 and rebuilds once at its end).
  if coalesce(current_setting('cat.skip_v2', true), 'off') <> 'on' then
    perform cat_rebuild_facets_v2_safe();
  end if;
  return n;
end $function$;
revoke execute on function public.cat_apply_overlay(text[]) from public, anon, authenticated;
grant execute on function public.cat_apply_overlay(text[]) to service_role;
