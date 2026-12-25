-- public.cat_rebuild_facets_v2()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_rebuild_facets_v2()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare previous_guard text := current_setting('delardi.facet_refresh_v2',true);
begin
  if previous_guard='on' then return; end if;
  perform set_config('delardi.facet_refresh_v2','on',true);
  perform 1 from public.cat_facet_revision where singleton for update;
  drop table if exists pg_temp._cat_facet_stage_v2;
  create temporary table _cat_facet_stage_v2 on commit drop as
  with attrs as materialized (
  select v.variant_id,
    coalesce(jsonb_object_agg(a.key,jsonb_build_object('value',a.value,'num',a.value_num,'flag',a.flag)) filter(where a.key is not null),'{}'::jsonb) a,
    coalesce(string_agg(a.value,' | ' order by a.key) filter(where a.key in ('metal','metal_colour','fineness','case_material','bezel_material')),'') metal_attr_text,
    coalesce(string_agg(a.value,' | ' order by a.key) filter(where a.key in ('stones','centre_stone_type','gem_set','natural_or_lab')),'') stone_attr_text
  from public.cat_variants v left join public.cat_attributes a using(variant_id)
  group by v.variant_id
),
variant_facts as materialized (
  select v.*, m.category, m.retail_category, x.a,
    lower(coalesce(x.metal_attr_text,'') || ' | ' || coalesce(m.material,'') || ' | ' || coalesce(v.material,'') || ' ' || coalesce(v.colour_code,'')) metal_text,
    lower(coalesce(x.stone_attr_text,'')) stone_text
  from (
    select v.* from public.cat_variants v
    union all
    select (jsonb_populate_record(null::public.cat_variants,jsonb_build_object('model_id',m.model_id))).*
      from public.cat_models m where not exists(select 1 from public.cat_variants v where v.model_id=m.model_id)
  ) v join public.cat_models m using(model_id) left join attrs x using(variant_id)
),
pieces as materialized (
  select v.model_id,v.variant_id,'boutique'::text origin,p.serial,p.size,p.price_uzs::numeric price from variant_facts v join public.cat_live_pieces p using(variant_id)
  union all
  select v.model_id,v.variant_id,'transit',i.serial,i.size,null::numeric from variant_facts v join public.cat_live_incoming i using(variant_id)
    where not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial)
  union all
  select v.model_id,v.variant_id,'historical',null::text,
    case when v.retail_category='ring' and v.a->'ring_size'->>'flag' in ('confirmed','colibri_only') then v.a->'ring_size'->>'value'
      when v.retail_category in ('necklace','bracelet') and v.a->'chain_or_bracelet_length_cm'->>'flag' in ('confirmed','colibri_only')
      then coalesce(v.a->'chain_or_bracelet_length_cm'->>'num',v.a->'chain_or_bracelet_length_cm'->>'value') || ' cm' end,
    v.price_uzs::numeric from variant_facts v
    where not exists(select 1 from public.cat_live_pieces p where p.variant_id=v.variant_id)
      and not exists(select 1 from public.cat_live_incoming i where i.variant_id=v.variant_id and not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial))
  union all
  -- here but not offered: known by its id, for its size only
  select v.model_id,v.variant_id,'label',o.piece_id::text,o.size,null::numeric from variant_facts v join public.ops_pieces o using(variant_id) where o.state in ('damaged','reserved','booked_out')
),
source as materialized (
  select v.*,p.origin,p.serial,p.price,p.size raw_size,
    case when v.retail_category in ('ring','necklace','bracelet') and nullif(btrim(p.size),'') is not null then
      jsonb_build_object('product_type',v.retail_category,
        'kind',case when v.retail_category='ring' then 'ring_size' when btrim(p.size) ~* '^[0-9]+([.,][0-9]+)?\s*cm$' then 'length' when btrim(p.size) in ('S','M','L','XS','XL') then 'named' else 'source_size' end,
        'system','unspecified',
        'unit',case when v.retail_category<>'ring' and btrim(p.size) ~* '^[0-9]+([.,][0-9]+)?\s*cm$' then 'cm' else null end,
        'value',case when v.retail_category<>'ring' and btrim(p.size) ~* '^[0-9]+([.,][0-9]+)?\s*cm$' then replace(regexp_replace(btrim(p.size),'\s*cm$','','i'),',','.') else btrim(p.size) end)
      end size_meta
  from variant_facts v join pieces p on p.model_id=v.model_id and p.variant_id is not distinct from v.variant_id
),
material_facets as materialized (
  select s.metal_text,s.category,coalesce((select jsonb_agg(k order by k) from (
      select distinct k from (values
        ('white_gold','(white|белое)\s*(gold|золото)|\mwg\M'),
        ('yellow_gold','(yellow|жёлтое|желтое)\s*(gold|золото)|\myg\M'),
        ('rose_gold','(rose|red|pink|розовое|красное)\s*(gold|золото)|\m(pg|rg)\M|5n|4n'),
        ('platinum','platinum|платин'),
        ('silver','silver|серебр|\m925\M'),
        ('steel','steel|сталь'),
        ('titanium','titan|титан'),
        ('ceramic','ceramic|керамик'),
        ('carbon','carbon|карбон'),
        ('aluminium','alumin|алюмин'),
        ('rubber','rubber|каучук'),
        ('leather','leather|calf|alligator|кожа'),
        ('gold','gold|золот')) d(k,pattern)
      where metal_text ~ pattern
        and not (category='watch' and k in ('rubber','leather'))
        and not (k='gold' and metal_text ~ '((white|белое)\s*(gold|золото)|\mwg\M)|((yellow|жёлтое|желтое)\s*(gold|золото)|\myg\M)|((rose|red|pink|розовое|красное)\s*(gold|золото)|\m(pg|rg)\M|5n|4n)')
    ) q),'[]'::jsonb) materials
  from (select distinct metal_text,category from source) s
),
stone_facets as materialized (
  select s.stone_text,coalesce((select jsonb_agg(k order by k) from (
      select distinct k from (values
        ('diamond','diamond|бриллиант|алмаз'),
        ('lab_diamond','lab-grown|lab grown|лаборатор'),
        ('sapphire','sapphire|сапфир'),
        ('emerald','emerald|изумруд'),
        ('ruby','ruby|rubies|рубин'),
        ('rubellite','rubellite|рубел'),
        ('tsavorite','tsavorite|цаворит'),
        ('tanzanite','tanzanite|танзанит'),
        ('topaz','topaz|топаз'),
        ('amethyst','amethyst|аметист'),
        ('pearl','(?<!mother.of.)pearl|жемчуг'),
        ('mother_of_pearl','mother.of.pearl|перламутр|abalone'),
        ('opal','\mopal(?!escent)|опал(?!есц)'),
        ('turquoise','turquoise|бирюз'),
        ('malachite','malachite|малахит'),
        ('lapis','lapis|лазурит'),
        ('onyx','onyx|оникс'),
        ('agate','agate|агат'),
        ('crystal','crystal|кристал|opalescent|опалесц')) d(k,pattern)
      where stone_text ~ pattern
    ) q),'[]'::jsonb) stones
  from (select distinct stone_text from source) s
),
normalised as materialized (
  select s.*,
    case when size_meta is not null then 'sz_'||md5(size_meta::text) end size_key,
    mf.materials,sf.stones,
    case when (a->'case_diameter_mm'->>'num')::numeric between 10 and 70 then (a->'case_diameter_mm'->>'num')::numeric end case_mm_v2,
    case when lower(a->'movement_type'->>'value') in ('automatic','quartz','manual') then lower(a->'movement_type'->>'value') end movement_v2
  from source s join material_facets mf on mf.metal_text=s.metal_text and mf.category=s.category join stone_facets sf on sf.stone_text=s.stone_text
)
  select n.*, case when n.stones<>'[]'::jsonb then 'with_stones'
  when n.a->'stones'->>'flag'='confirmed' and lower(btrim(n.a->'stones'->>'value')) in ('none','no stones','without stones','без камней','нет камней')
    and coalesce(lower(btrim(n.a->'centre_stone_type'->>'value')),'') in ('','none','no stones','without stones','без камней','нет камней') then 'without_stones' else 'unspecified' end stone_presence_v2 from normalised n;

  delete from public.cat_variant_facets f where not exists(select 1 from public.cat_variants v where v.variant_id=f.variant_id);
  insert into public.cat_variant_facets(variant_id,materials,stone_types,stone_presence,case_mm,movement,spec_size_key,spec_size_meta)
  select distinct on(n.variant_id) n.variant_id,
    array(select jsonb_array_elements_text(n.materials)),array(select jsonb_array_elements_text(n.stones)),
    n.stone_presence_v2,n.case_mm_v2,n.movement_v2,
    case when n.origin='historical' then n.size_key end,case when n.origin='historical' then n.size_meta end
  from pg_temp._cat_facet_stage_v2 n where n.variant_id is not null order by n.variant_id,n.origin
  on conflict(variant_id) do update set materials=excluded.materials,stone_types=excluded.stone_types,
    stone_presence=excluded.stone_presence,case_mm=excluded.case_mm,movement=excluded.movement,
    spec_size_key=excluded.spec_size_key,spec_size_meta=excluded.spec_size_meta;

  delete from public.cat_piece_sizes where true;
  insert into public.cat_piece_sizes(source_kind,source_id,variant_id,serial,raw_size,size_key,size_meta)
    select 'boutique',p.id::text,p.variant_id,p.serial,p.size,n.size_key,n.size_meta
    from public.cat_live_pieces p join pg_temp._cat_facet_stage_v2 n on n.variant_id=p.variant_id and n.origin='boutique'
      and n.serial is not distinct from p.serial and n.raw_size is not distinct from p.size and n.price is not distinct from p.price_uzs
    group by p.id,p.variant_id,p.serial,p.size,n.size_key,n.size_meta
    union all
    select 'transit',i.serial,i.variant_id,i.serial,i.size,n.size_key,n.size_meta
    from public.cat_live_incoming i join pg_temp._cat_facet_stage_v2 n on n.variant_id=i.variant_id and n.origin='transit' and n.serial=i.serial;
  insert into public.cat_size_options(size_key,size_meta)
    select distinct size_key,size_meta from pg_temp._cat_facet_stage_v2 where size_key is not null
    on conflict(size_key) do update set size_meta=excluded.size_meta;

  delete from public.cat_filter_candidates_v2 where true;
  with variant_facts as materialized (
  select v.variant_id,v.model_id,v.sort_order,case when v.to_order then v.order_price_uzs else v.price_uzs end price_uzs,f.materials,f.stone_types,f.stone_presence,f.case_mm,f.movement,f.spec_size_key,f.spec_size_meta,v.to_order,
    v.qty_damaged+v.qty_reserved+v.qty_booked_out>0 has_held
  from public.cat_variants v left join public.cat_variant_facets f using(variant_id)
  union all
  select null,m.model_id,null,null,
    array(select jsonb_array_elements_text(o.materials)),array(select jsonb_array_elements_text(o.stones)),
    o.stone_presence_v2,o.case_mm_v2,o.movement_v2,o.size_key,o.size_meta,false,false
  from public.cat_models m join pg_temp._cat_facet_stage_v2 o using(model_id)
  where o.variant_id is null and not exists(select 1 from public.cat_variants v where v.model_id=m.model_id)
),
pieces as materialized (
  select v.model_id,p.variant_id,'boutique'::text origin,p.serial,p.price_uzs::numeric price,ps.size_key,ps.size_meta,null::text label
  from public.cat_live_pieces p join variant_facts v using(variant_id)
    left join public.cat_piece_sizes ps on ps.source_kind='boutique' and ps.source_id=p.id::text
  union all
  select v.model_id,i.variant_id,'transit',i.serial,null::numeric,ps.size_key,ps.size_meta,null
  from public.cat_live_incoming i join variant_facts v using(variant_id)
    left join public.cat_piece_sizes ps on ps.source_kind='transit' and ps.source_id=i.serial
  where not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial)
  union all
  select v.model_id,v.variant_id,'historical',null,v.price_uzs::numeric,v.spec_size_key,v.spec_size_meta,null
  from variant_facts v where not exists(select 1 from public.cat_live_pieces p where p.variant_id=v.variant_id)
    and not exists(select 1 from public.cat_live_incoming i where i.variant_id=v.variant_id and not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial))
  union all
  -- each piece that is damaged, reserved or lent (booked out reads "Marketing"), with its own size and price: found under its
  -- label and nowhere else (cat_filter_v2); without its serial, which would hide the design from a search for it
  select distinct v.model_id,v.variant_id,'label',null,coalesce(o.price_uzs,v.price_uzs)::numeric,n.size_key,n.size_meta,case o.state when 'booked_out' then 'marketing' else o.state end
  from variant_facts v join public.ops_pieces o using(variant_id) join pg_temp._cat_facet_stage_v2 n on n.origin='label' and n.serial=o.piece_id::text
  where o.state in ('damaged','reserved','booked_out')
),
normalised as materialized (
  select v.model_id,v.variant_id,v.sort_order,p.origin,p.serial,p.price,p.size_key,p.size_meta,coalesce(v.to_order,false) to_order,coalesce(v.has_held,false) has_held,p.label,
    to_jsonb(coalesce(v.materials,'{}'::text[])) materials,to_jsonb(coalesce(v.stone_types,'{}'::text[])) stones,
    coalesce(v.stone_presence,'unspecified') stone_presence_v2,v.case_mm case_mm_v2,v.movement movement_v2
  from variant_facts v join pieces p on p.model_id=v.model_id and p.variant_id is not distinct from v.variant_id
),
facts as materialized (
  select n.model_id,n.variant_id,n.sort_order,n.origin,n.price,n.size_meta,n.size_key,
    jsonb_build_object('category',jsonb_build_array(m.category),'types',jsonb_build_array(m.retail_category),
      'brands',jsonb_build_array(m.brand),'collections',case when m.collection is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('brand',m.brand,'collection',m.collection)) end,
      'genders',case when m.gender is null then '[]'::jsonb else jsonb_build_array(m.gender) end,
      'availability',case when n.label is not null then jsonb_build_array(n.label) else jsonb_build_array('all') || case when n.origin<>'historical' then jsonb_build_array(n.origin) else '[]'::jsonb end ||
        case when n.to_order then '["order"]'::jsonb else '[]'::jsonb end ||
        -- nothing in the boutique, on its way or to order: "held" on the colours whose pieces are here but not offered
        -- (damaged, reserved, booked out), "out" only when the design has no such piece at all
        case when m.to_order or m.model_id in(select pp.model_id from pieces pp where pp.origin in ('boutique','transit')) then '[]'::jsonb
          when n.has_held then '["held"]'::jsonb
          when m.model_id in(select vh.model_id from variant_facts vh where vh.has_held) then '[]'::jsonb
          else '["out"]'::jsonb end end,
      'materials',n.materials,'stone_types',n.stones,
      'stone_presence',jsonb_build_array(n.stone_presence_v2),
      'movements',case when n.movement_v2 is null then '[]'::jsonb else jsonb_build_array(n.movement_v2) end,
      'case_diameters_mm',case when n.case_mm_v2 is null then '[]'::jsonb else jsonb_build_array(n.case_mm_v2) end,
      'sizes',case when n.size_key is null then '[]'::jsonb else jsonb_build_array(n.size_key) end,
      'price',n.price,'incomplete',cardinality(m.missing_crucial)>0,
      'serial',lower(n.serial),
      'known_serials','[]'::jsonb,
      'search',lower(coalesce(m.search_text,''))) c
  from normalised n join public.cat_models m using(model_id)
  where not m.hidden
)
  insert into public.cat_filter_candidates_v2(candidate_id,model_id,variant_id,sort_order,origin,serial,price,size_key,size_meta,c)
  select row_number() over(order by model_id,variant_id,origin,price,size_key,c::text),model_id,variant_id,sort_order,origin,
    c->>'serial',price,size_key,size_meta,c-'known_serials' from facts;
  delete from public.cat_filter_options_v2 where true;
  insert into public.cat_filter_options_v2(group_key,value)
  select distinct g.key,x.value from public.cat_filter_candidates_v2 t
    cross join unnest(array['category','types','brands','collections','availability','materials','stone_types','stone_presence','movements','case_diameters_mm','sizes','genders']) g(key)
    cross join lateral jsonb_array_elements(t.c->g.key) x;

  with payload as (with normalised as materialized (select * from public.cat_filter_candidates_v2),
size_catalog as materialized (select size_key,size_meta from public.cat_size_options),
input as (
  select '{"action":"facets","filter_version":2,"filters":{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false},"sort":"newest","limit":60,"offset":0}'::jsonb->'filters' f
),
request as (
  select f || jsonb_build_object('sizes',coalesce((select jsonb_agg(e.value order by e.value) from jsonb_array_elements(f->'sizes') e where not exists (
    select 1 from size_catalog sc where to_jsonb(sc.size_key)=e.value and (
      (f->>'category' is not null and f->>'category'<>'jewellery') or
      (jsonb_array_length(f->'types')>0 and not (f->'types') @> jsonb_build_array(sc.size_meta->'product_type'))
    ))),'[]'::jsonb)) f,
    coalesce((select jsonb_agg(jsonb_build_object('field','sizes','removed',e.value,'reason','incompatible_type')) from jsonb_array_elements(f->'sizes') e where exists (
      select 1 from size_catalog sc where to_jsonb(sc.size_key)=e.value and (
        (f->>'category' is not null and f->>'category'<>'jewellery') or
        (jsonb_array_length(f->'types')>0 and not (f->'types') @> jsonb_build_array(sc.size_meta->'product_type'))
      ))),'[]'::jsonb) adjustments
  from input
),
facts as materialized (
  select n.model_id,n.variant_id,n.sort_order,n.origin,n.price,n.size_meta,n.size_key,
    n.c || jsonb_build_object('known_serials',(select coalesce(jsonb_agg(distinct p.serial),'[]'::jsonb) from public.cat_filter_candidates_v2 p
      where p.serial in (select regexp_split_to_table(lower((select f->>'q' from request)),'\s+')))) c
  from normalised n
),
checks as materialized (select facts.*,array_remove(array[case when ((f->'category' is null or f->'category'='null'::jsonb or f->'category'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'category')='array' then f->'category' else jsonb_build_array(f->'category') end) x where (c->'category') @> jsonb_build_array(x.value)))) is not true then 'category'::text end,
case when ((f->'types' is null or f->'types'='null'::jsonb or f->'types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'types')='array' then f->'types' else jsonb_build_array(f->'types') end) x where (c->'types') @> jsonb_build_array(x.value)))) is not true then 'types'::text end,
case when ((f->'brands' is null or f->'brands'='null'::jsonb or f->'brands'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'brands')='array' then f->'brands' else jsonb_build_array(f->'brands') end) x where (c->'brands') @> jsonb_build_array(x.value)))) is not true then 'brands'::text end,
case when ((f->'collections' is null or f->'collections'='null'::jsonb or f->'collections'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'collections')='array' then f->'collections' else jsonb_build_array(f->'collections') end) x where (c->'collections') @> jsonb_build_array(x.value)))) is not true then 'collections'::text end,
case when (((f->'availability' is null or f->'availability'='null'::jsonb or f->'availability'='[]'::jsonb or f->'availability'='"all"'::jsonb) and c->'availability' ? 'all' or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'availability')='array' then f->'availability' else jsonb_build_array(f->'availability') end) x where (c->'availability') @> jsonb_build_array(x.value)))) is not true then 'availability'::text end,
case when ((f->'materials' is null or f->'materials'='null'::jsonb or f->'materials'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'materials')='array' then f->'materials' else jsonb_build_array(f->'materials') end) x where (c->'materials') @> jsonb_build_array(x.value)))) is not true then 'materials'::text end,
case when ((f->'stone_types' is null or f->'stone_types'='null'::jsonb or f->'stone_types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_types')='array' then f->'stone_types' else jsonb_build_array(f->'stone_types') end) x where (c->'stone_types') @> jsonb_build_array(x.value)))) is not true then 'stone_types'::text end,
case when ((f->'stone_presence' is null or f->'stone_presence'='null'::jsonb or f->'stone_presence'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'stone_presence')='array' then f->'stone_presence' else jsonb_build_array(f->'stone_presence') end) x where (c->'stone_presence') @> jsonb_build_array(x.value)))) is not true then 'stone_presence'::text end,
case when ((f->'movements' is null or f->'movements'='null'::jsonb or f->'movements'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'movements')='array' then f->'movements' else jsonb_build_array(f->'movements') end) x where (c->'movements') @> jsonb_build_array(x.value)))) is not true then 'movements'::text end,
case when ((f->'sizes' is null or f->'sizes'='null'::jsonb or f->'sizes'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'sizes')='array' then f->'sizes' else jsonb_build_array(f->'sizes') end) x where (c->'sizes') @> jsonb_build_array(x.value)))) is not true then 'sizes'::text end,
case when ((f->'genders' is null or f->'genders'='null'::jsonb or f->'genders'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'genders')='array' then f->'genders' else jsonb_build_array(f->'genders') end) x where (c->'genders') @> jsonb_build_array(x.value)))) is not true then 'genders'::text end,
case when (((coalesce(jsonb_array_length(f->'case_diameters_mm'),0)=0 and not coalesce((f->>'case_unspecified')::boolean,false)) or ((c->'case_diameters_mm') <@ (f->'case_diameters_mm') and (c->'case_diameters_mm') <> '[]'::jsonb) or (coalesce((f->>'case_unspecified')::boolean,false) and (c->'case_diameters_mm')='[]'::jsonb))) is not true then 'case_diameters_mm'::text end,
case when (((f->>'price_min_uzs' is null or (c->>'price')::numeric >= (f->>'price_min_uzs')::numeric) and (f->>'price_max_uzs' is null or (c->>'price')::numeric <= (f->>'price_max_uzs')::numeric))) is not true then 'price'::text end,
case when ((not coalesce((f->>'incomplete')::boolean,false) or (c->>'incomplete')::boolean)) is not true then 'incomplete'::text end,
case when (not exists(select 1 from regexp_split_to_table(lower(coalesce(f->>'q','')), '\s+') w where w<>'' and case when (c->'known_serials') ? w then coalesce(c->>'serial','')<>w else position(w in c->>'search')=0 end)) is not true then 'q'::text end],null) failed_groups from facts cross join request),
matched as materialized (select * from checks where cardinality(failed_groups)=0),
groups(key,mode) as (values ('category','single'),('types','multi'),('brands','multi'),('collections','multi'),('availability','single'),('materials','multi'),('stone_types','multi'),('stone_presence','single'),('movements','multi'),('case_diameters_mm','multi'),('sizes','multi'),('genders','multi')),
universe as materialized (
  select group_key key,value from public.cat_filter_options_v2
  union select 'case_diameters_mm','"unspecified"'::jsonb
  union select g.key,e.value from groups g cross join request r cross join lateral jsonb_array_elements(case when g.key='case_diameters_mm' then r.f->g.key
    when jsonb_typeof(r.f->g.key)='array' then r.f->g.key when r.f->g.key <> 'null'::jsonb then jsonb_build_array(r.f->g.key) else '[]'::jsonb end) e
),
group_matches as (
  select g.key,t.model_id,t.c from groups g cross join checks t where t.failed_groups <@ array[g.key]
),
counts as materialized (
  select u.key,u.value,coalesce(z.n,0) n from universe u left join (
    select key,value,count(*) n from (select distinct t.key,v.value,t.model_id from group_matches t
      cross join lateral jsonb_array_elements(case when t.key='case_diameters_mm' and t.c->t.key='[]'::jsonb then '["unspecified"]'::jsonb else t.c->t.key end) v
     ) distinct_models group by key,value
  ) z on z.key=u.key and z.value=u.value
),
facet_rows as (
  select g.key,g.mode,
    case when g.key in ('movements','case_diameters_mm') then (r.f->>'category' is null or r.f->>'category'='watch') and (jsonb_array_length(r.f->'types')=0 or r.f->'types' @> '["watch"]'::jsonb)
      when g.key='sizes' then r.f->>'category' is null or r.f->>'category'='jewellery' else true end applicable,
    coalesce((select jsonb_agg(jsonb_build_object('value',ct.value,'count',ct.n,
      'selected',coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'disabled',ct.n=0 and not coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'metadata',case when ct.key='sizes' then (select sc.size_meta || jsonb_build_object('provenance',(select jsonb_agg(distinct n.origin) from normalised n where n.size_key=sc.size_key)) from size_catalog sc where to_jsonb(sc.size_key)=ct.value limit 1) end) order by ct.value)
      from counts ct where ct.key=g.key),'[]'::jsonb) options
  from groups g cross join request r
)
  select jsonb_build_object('facets',(select jsonb_agg(to_jsonb(facet_rows) order by key) from facet_rows),'total',(select count(distinct model_id) from matched)) v)
  update public.cat_facet_revision set unfiltered_facets=(select (v->'facets') from payload),
    total_models=(select (v->>'total')::bigint from payload) where singleton;

  update public.cat_facet_revision set counter=counter+1,rebuilt_at=clock_timestamp() where singleton;
  perform set_config('delardi.facet_refresh_v2',coalesce(previous_guard,''),true);
exception when others then
  perform set_config('delardi.facet_refresh_v2',coalesce(previous_guard,''),true);
  raise;
end
$function$;
revoke execute on function public.cat_rebuild_facets_v2() from public, anon, authenticated;
grant execute on function public.cat_rebuild_facets_v2() to service_role;
