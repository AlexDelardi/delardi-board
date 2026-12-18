-- public.cat_rebuild_facets(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_rebuild_facets(p_models text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  metals text[][] := array[
    ['white_gold',  '(white|белое)\s*(gold|золото)|\mwg\M'],
    ['yellow_gold', '(yellow|жёлтое|желтое)\s*(gold|золото)|\myg\M'],
    ['rose_gold',   '(rose|red|pink|розовое|красное)\s*(gold|золото)|\m(pg|rg)\M|5n|4n'],
    ['platinum',    'platinum|платин'],
    ['silver',      'silver|серебр|\m925\M'],
    ['steel',       'steel|сталь'],
    ['titanium',    'titan|титан'],
    ['ceramic',     'ceramic|керамик'],
    ['carbon',      'carbon|карбон'],
    ['aluminium',   'alumin|алюмин'],
    ['rubber',      'rubber|каучук'],
    ['leather',     'leather|calf|alligator|кожа'],
    ['gold',        'gold|золот']];
  stones text[][] := array[
    ['diamond',     'diamond|бриллиант|алмаз'],
    ['lab_diamond', 'lab-grown|lab grown|лаборатор'],
    ['sapphire',    'sapphire|сапфир'],
    ['emerald',     'emerald|изумруд'],
    ['ruby',        'ruby|rubies|рубин'],
    ['rubellite',   'rubellite|рубел'],
    ['tsavorite',   'tsavorite|цаворит'],
    ['tanzanite',   'tanzanite|танзанит'],
    ['topaz',       'topaz|топаз'],
    ['amethyst',    'amethyst|аметист'],
    ['pearl',       '(?<!mother.of.)pearl|жемчуг'],
    ['mother_of_pearl', 'mother.of.pearl|перламутр|abalone'],
    ['opal',        '\mopal(?!escent)|опал(?!есц)'],
    ['turquoise',   'turquoise|бирюз'],
    ['malachite',   'malachite|малахит'],
    ['lapis',       'lapis|лазурит'],
    ['onyx',        'onyx|оникс'],
    ['agate',       'agate|агат'],
    ['crystal',     'crystal|кристал|opalescent|опалесц']];
begin
  -- each design's two texts: its metal words (attributes, the design's material, its colours' materials and codes) and
  -- its stone words, as the loop built them
  with t as materialized (
    select m.model_id, m.category,
           lower(coalesce((select string_agg(a.value, ' | ') from cat_attributes a join cat_variants v using (variant_id)
                            where v.model_id = m.model_id and a.key in ('metal','metal_colour','fineness','case_material','bezel_material')), ''))
             || ' | ' || lower(coalesce(m.material, '')) || ' | '
             || lower(coalesce((select string_agg(coalesce(v.material,'') || ' ' || coalesce(v.colour_code,''), ' | ')
                                  from cat_variants v where v.model_id = m.model_id), '')) mtxt,
           lower(coalesce((select string_agg(a.value, ' | ') from cat_attributes a join cat_variants v using (variant_id)
                            where v.model_id = m.model_id and a.key in ('stones','centre_stone_type','gem_set','natural_or_lab')), '')) stxt
      from cat_models m where p_models is null or m.model_id = any(p_models)),
  -- the keys each design's texts match, in the patterns' order: pattern by pattern over all designs (the lateral join
  -- keeps the pattern outside), so each pattern is compiled once
  mh as materialized (
    select h.model_id, array_agg(p.k order by p.i) ks
      from (select i, metals[i][1] k, metals[i][2] re from generate_subscripts(metals, 1) i) p
      cross join lateral (select t.model_id from t where t.mtxt ~ p.re) h
     group by h.model_id),
  sh as materialized (
    select h.model_id, array_agg(p.k order by p.i) ks
      from (select i, stones[i][1] k, stones[i][2] re from generate_subscripts(stones, 1) i) p
      cross join lateral (select t.model_id from t where t.stxt ~ p.re) h
     group by h.model_id),
  -- a gold of a colour drops the plain gold; a watch's strap materials are not its metals
  f as (
    select t.model_id,
           case when t.category = 'watch' then array_remove(array_remove(g.mk, 'leather'), 'rubber') else g.mk end mk,
           coalesce(sh.ks, '{}'::text[]) sk
      from t left join mh on mh.model_id = t.model_id left join sh on sh.model_id = t.model_id
      cross join lateral (select case when coalesce(mh.ks, '{}'::text[]) && array['white_gold','yellow_gold','rose_gold']
                                      then array_remove(coalesce(mh.ks, '{}'::text[]), 'gold') else coalesce(mh.ks, '{}'::text[]) end mk) g)
  update cat_models m set metal_keys = f.mk, stone_keys = f.sk,
    movement = (select lower(a.value) from cat_attributes a join cat_variants v using (variant_id)
                where v.model_id = m.model_id and a.key = 'movement_type' and lower(a.value) in ('automatic','quartz','manual') limit 1),
    case_mm = (select a.value_num from cat_attributes a join cat_variants v using (variant_id)
               where v.model_id = m.model_id and a.key = 'case_diameter_mm' and a.value_num between 10 and 70 limit 1)
    from f
   where m.model_id = f.model_id;

  -- v6 (27 Oct 2026): the sizes a model has in stock, from its physical pieces.
  -- Used by the per-category size filter. Only in-stock piece sizes, cleaned of blanks.
  update cat_models set size_keys = '{}' where size_keys <> '{}' and (p_models is null or model_id = any(p_models));
  update cat_models m set size_keys = s.sizes
    from (select v.model_id, array_agg(distinct btrim(p.size) order by btrim(p.size)) as sizes
          from cat_live_pieces p join cat_variants v using (variant_id)
          where p.size is not null and btrim(p.size) <> ''
          group by v.model_id) s
   where s.model_id = m.model_id and (p_models is null or m.model_id = any(p_models));
end $function$;
revoke execute on function public.cat_rebuild_facets(text[]) from public, anon, authenticated;
grant execute on function public.cat_rebuild_facets(text[]) to service_role;
