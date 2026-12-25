-- Rollback of 20270120_cat_state_01_labels: the four functions get their texts of before back, byte for byte,
-- cat_set_piece_state goes, and so does the right "Reserve and lend pieces" with whoever held it. A piece that is
-- Reserved or Marketing stays so (Inventory calls the second "Booked out" again if its page goes back too) and is put
-- back in stock in Inventory.
--
-- FIRST put the catalogue-api of before back: the new one reads the column and calls the function. The Catalogue page can
-- stay: it asks only a service that says it knows piece states. Access lists the rights the database names.
-- The next read of a list takes the three tags out. A lock not free within 5 seconds stops it with nothing changed: run it
-- again. Safe to run twice. Then notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.acc_right_keys()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance', 'can_view_manager_kpis', 'can_view_my_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins']
$function$;
revoke execute on function public.acc_right_keys() from public, anon, authenticated;
grant execute on function public.acc_right_keys() to service_role;

CREATE OR REPLACE FUNCTION public.ops_has_right(p_actor text, p_right text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((
    select case p_right when 'manage_stock' then u.can_manage_stock
                        when 'edit_stock' then u.can_manage_stock and u.can_edit_stock
                         when 'view_stock' then u.can_view_stock
                        when 'view_cost' then u.can_view_cost
                        when 'view_performance' then u.can_view_performance
                        when 'manage_catalogue' then u.can_view_catalogue and u.can_manage_catalogue
                        when 'manage_till' then u.can_manage_till   -- wave 4.2a: "Manage the till" (above 40% discount)
                        else false end
      from board_users u
     where u.name = p_actor and u.active
     limit 1), false);
$function$;
revoke execute on function public.ops_has_right(text, text) from public, anon, authenticated;
grant execute on function public.ops_has_right(text, text) to service_role;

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
  select v.model_id,p.variant_id,'boutique'::text origin,p.serial,p.price_uzs::numeric price,ps.size_key,ps.size_meta
  from public.cat_live_pieces p join variant_facts v using(variant_id)
    left join public.cat_piece_sizes ps on ps.source_kind='boutique' and ps.source_id=p.id::text
  union all
  select v.model_id,i.variant_id,'transit',i.serial,null::numeric,ps.size_key,ps.size_meta
  from public.cat_live_incoming i join variant_facts v using(variant_id)
    left join public.cat_piece_sizes ps on ps.source_kind='transit' and ps.source_id=i.serial
  where not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial)
  union all
  select v.model_id,v.variant_id,'historical',null,v.price_uzs::numeric,v.spec_size_key,v.spec_size_meta
  from variant_facts v where not exists(select 1 from public.cat_live_pieces p where p.variant_id=v.variant_id)
    and not exists(select 1 from public.cat_live_incoming i where i.variant_id=v.variant_id and not exists(select 1 from public.cat_live_pieces p where p.serial=i.serial))
),
normalised as materialized (
  select v.model_id,v.variant_id,v.sort_order,p.origin,p.serial,p.price,p.size_key,p.size_meta,coalesce(v.to_order,false) to_order,coalesce(v.has_held,false) has_held,
    to_jsonb(coalesce(v.materials,'{}'::text[])) materials,to_jsonb(coalesce(v.stone_types,'{}'::text[])) stones,
    coalesce(v.stone_presence,'unspecified') stone_presence_v2,v.case_mm case_mm_v2,v.movement movement_v2
  from variant_facts v join pieces p on p.model_id=v.model_id and p.variant_id is not distinct from v.variant_id
),
facts as materialized (
  select n.model_id,n.variant_id,n.sort_order,n.origin,n.price,n.size_meta,n.size_key,
    jsonb_build_object('category',jsonb_build_array(m.category),'types',jsonb_build_array(m.retail_category),
      'brands',jsonb_build_array(m.brand),'collections',case when m.collection is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('brand',m.brand,'collection',m.collection)) end,
      'genders',case when m.gender is null then '[]'::jsonb else jsonb_build_array(m.gender) end,
      'availability',jsonb_build_array('all') || case when n.origin<>'historical' then jsonb_build_array(n.origin) else '[]'::jsonb end ||
        case when n.to_order then '["order"]'::jsonb else '[]'::jsonb end ||
        -- nothing in the boutique, on its way or to order: "held" on the colours whose pieces are here but not offered
        -- (damaged, reserved, booked out), "out" only when the design has no such piece at all
        case when m.to_order or m.model_id in(select pp.model_id from pieces pp where pp.origin<>'historical') then '[]'::jsonb
          when n.has_held then '["held"]'::jsonb
          when m.model_id in(select vh.model_id from variant_facts vh where vh.has_held) then '[]'::jsonb
          else '["out"]'::jsonb end,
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
case when ((f->'availability' is null or f->'availability'='null'::jsonb or f->'availability'='[]'::jsonb or f->'availability'='"all"'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'availability')='array' then f->'availability' else jsonb_build_array(f->'availability') end) x where (c->'availability') @> jsonb_build_array(x.value)))) is not true then 'availability'::text end,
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

CREATE OR REPLACE FUNCTION public.cat_filter_v2(p_request jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
-- folds true: one row per design. The references of a fold (cat_fold_members) are counted, paged and sorted as one, and the
-- row is the reference that can best be had among those that match (matched_models: all of them). Without it a reference
-- is a row, as ever. gid is what is counted. offered true: what is sold out is left out (client view).
with folded as materialized (
  select f.model_id,f.fold_id,bool_or(not c.c->'availability' ? 'out') over(partition by f.fold_id) alive
  from public.cat_fold_members f join public.cat_filter_candidates_v2 c using(model_id)
  where f.fold_id is not null and p_request->>'folds'='true' and (select r.folded from public.cat_facet_revision r where r.singleton)   -- switched off, an open page that still asks gets references
),
normalised as materialized (
  select n.*,coalesce('fold '||fd.fold_id,n.model_id) gid,
    -- a fold is sold out only when nothing of it can be had
    case when fd.alive and n.c->'availability' ? 'out' then jsonb_set(n.c,'{availability}',(n.c->'availability')-'out') else n.c end cc,n.c->'availability' ? 'out' gone
  from public.cat_filter_candidates_v2 n left join (select distinct model_id,fold_id,alive from folded) fd using(model_id)
  where not (coalesce(p_request->>'offered','')='true' and n.c->'availability' ? 'out')
),
size_catalog as materialized (select size_key,size_meta from public.cat_size_options),
input as (
  select p_request->'filters' f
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
  select n.model_id,n.gid,n.gone,n.variant_id,n.sort_order,n.origin,n.price,n.size_meta,n.size_key,
    n.cc || jsonb_build_object('known_serials',(select coalesce(jsonb_agg(distinct p.serial),'[]'::jsonb) from public.cat_filter_candidates_v2 p
      where p.serial in (select regexp_split_to_table(lower((select f->>'q' from request)),'\s+')))) c
  from normalised n
),
checks as materialized (select facts.*,array_remove(array[case when ((f->'category' is null or f->'category'='null'::jsonb or f->'category'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'category')='array' then f->'category' else jsonb_build_array(f->'category') end) x where (c->'category') @> jsonb_build_array(x.value)))) is not true then 'category'::text end,
case when ((f->'types' is null or f->'types'='null'::jsonb or f->'types'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'types')='array' then f->'types' else jsonb_build_array(f->'types') end) x where (c->'types') @> jsonb_build_array(x.value)))) is not true then 'types'::text end,
case when ((f->'brands' is null or f->'brands'='null'::jsonb or f->'brands'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'brands')='array' then f->'brands' else jsonb_build_array(f->'brands') end) x where (c->'brands') @> jsonb_build_array(x.value)))) is not true then 'brands'::text end,
case when ((f->'collections' is null or f->'collections'='null'::jsonb or f->'collections'='[]'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'collections')='array' then f->'collections' else jsonb_build_array(f->'collections') end) x where (c->'collections') @> jsonb_build_array(x.value)))) is not true then 'collections'::text end,
case when ((f->'availability' is null or f->'availability'='null'::jsonb or f->'availability'='[]'::jsonb or f->'availability'='"all"'::jsonb or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f->'availability')='array' then f->'availability' else jsonb_build_array(f->'availability') end) x where (c->'availability') @> jsonb_build_array(x.value)))) is not true then 'availability'::text end,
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
models as materialized (
  select m.model_id,t.gid,m.image_key is null no_image,m.avail_rank+bool_and(t.gone)::int standing,   -- held stands before sold out
    m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank,
    bool_or(t.origin='boutique') has_boutique,bool_or(t.origin='transit') has_transit,min(t.price) eligible_min,max(t.price) eligible_max,
    (array_agg(t.variant_id order by (t.origin='boutique') desc,(t.origin='transit') desc,coalesce((t.c->'availability') ? 'order',false) desc,t.sort_order nulls last,t.variant_id))[1] preferred_variant_id
  from matched t join public.cat_models m using(model_id)
  group by m.model_id,t.gid,m.image_key,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank
),
-- the references of one gid as one row: what can best be had stands for the rest, with its own kind's prices
ranked as (
  select x.*,min(standing) over(partition by gid) best,
    row_number() over(partition by gid order by standing,no_image,eligible_min nulls last,latest_arrival_date desc nulls last,latest_arrival_year desc nulls last,model_id) pos   -- the lowest price, which the card says
  from models x
),
designs as materialized (
  select gid,max(model_id) filter(where pos=1) model_id,max(brand) filter(where pos=1) brand,max(collection) filter(where pos=1) collection,max(model_name) filter(where pos=1) model_name,
    max(latest_arrival_year) latest_arrival_year,max(latest_arrival_date) latest_arrival_date,min(completeness) completeness,bool_or(to_order) to_order,min(avail_rank) avail_rank,
    bool_or(has_boutique) has_boutique,bool_or(has_transit) has_transit,
    min(eligible_min) filter(where standing=best) eligible_min,max(eligible_max) filter(where standing=best) eligible_max,
    array_agg(model_id order by pos) matched_models,max(preferred_variant_id) filter(where pos=1) preferred_variant_id
  from ranked group by gid
),
ordered as (
  select x.*,row_number() over(order by
    case when p_request->>'sort'='newest' then x.avail_rank end asc nulls last,
    
    case when p_request->>'sort'='newest' then x.latest_arrival_date end desc nulls last,
    case when p_request->>'sort'='newest' then x.latest_arrival_year end desc nulls last,
    case when p_request->>'sort' in ('newest','brand') then x.brand end asc nulls last,
    case when p_request->>'sort'='brand' then x.collection end asc nulls last,
    case when p_request->>'sort'='brand' then x.model_name end asc nulls last,
    case when p_request->>'sort'='price_asc' then x.eligible_min end asc nulls last,
    case when p_request->>'sort'='price_desc' then x.eligible_max end desc nulls last,
    case when p_request->>'sort'='completeness' then x.completeness end asc nulls last,x.model_id) rn from designs x
),
groups(key,mode) as (values ('category','single'),('types','multi'),('brands','multi'),('collections','multi'),('availability','single'),('materials','multi'),('stone_types','multi'),('stone_presence','single'),('movements','multi'),('case_diameters_mm','multi'),('sizes','multi'),('genders','multi')),
universe as materialized (
  select group_key key,value from public.cat_filter_options_v2
  union select 'case_diameters_mm','"unspecified"'::jsonb
  union select g.key,e.value from groups g cross join request r cross join lateral jsonb_array_elements(case when g.key='case_diameters_mm' then r.f->g.key
    when jsonb_typeof(r.f->g.key)='array' then r.f->g.key when r.f->g.key <> 'null'::jsonb then jsonb_build_array(r.f->g.key) else '[]'::jsonb end) e
),
group_matches as (
  select g.key,t.gid,t.c from groups g cross join checks t where t.failed_groups <@ array[g.key]
),
counts as materialized (
  select u.key,u.value,coalesce(z.n,0) n from universe u left join (
    select key,value,count(*) n from (select distinct t.key,v.value,t.gid from group_matches t
      cross join lateral jsonb_array_elements(case when t.key='case_diameters_mm' and t.c->t.key='[]'::jsonb then '["unspecified"]'::jsonb else t.c->t.key end) v
     ) distinct_models group by key,value
  ) z on z.key=u.key and z.value=u.value
),
facet_rows as (
  select g.key,g.mode,
    case when g.key in ('movements','case_diameters_mm') then (r.f->>'category' is null or r.f->>'category'='watch') and (jsonb_array_length(r.f->'types')=0 or r.f->'types' @> '["watch"]'::jsonb)
      when g.key='sizes' then r.f->>'category' is null or r.f->>'category'='jewellery' else true end applicable,
    -- "held" is offered only to a caller that asks for it (held_reasons: the staff's page), or when it is the choice made
    coalesce((select jsonb_agg(jsonb_build_object('value',ct.value,'count',ct.n,
      'selected',coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'disabled',ct.n=0 and not coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'metadata',case when ct.key='sizes' then (select sc.size_meta || jsonb_build_object('provenance',(select jsonb_agg(distinct n.origin) from normalised n where n.size_key=sc.size_key)) from size_catalog sc where to_jsonb(sc.size_key)=ct.value limit 1) end) order by ct.value)
      from counts ct where ct.key=g.key
        and (ct.key<>'availability' or ct.value<>'"held"'::jsonb or r.f->'availability'='"held"'::jsonb or coalesce(p_request->>'held_reasons','')='true')),'[]'::jsonb) options
  from groups g cross join request r
),
revision as (select md5(coalesce((select max(id)::text from public.cat_import_runs),'0')||':'||counter::text) id from public.cat_facet_revision where singleton)
select case when p_request->>'action'='facets' and r.f='{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb and (select unfiltered_facets is not null from public.cat_facet_revision where singleton) 
  and coalesce(p_request->>'folds','')<>'true' and coalesce(p_request->>'offered','')<>'true'   -- the ready answer counts references
  then jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,
  'total',(select total_models from public.cat_facet_revision where singleton),'facets',(select case when coalesce(p_request->>'held_reasons','')='true' then fr.unfiltered_facets else (
    select jsonb_agg(case when g.x->>'key'='availability' then jsonb_set(g.x,'{options}',
        (select coalesce(jsonb_agg(o.x order by o.n),'[]'::jsonb) from jsonb_array_elements(g.x->'options') with ordinality o(x,n) where o.x->'value'<>'"held"'::jsonb))
      else g.x end order by g.n) from jsonb_array_elements(fr.unfiltered_facets) with ordinality g(x,n)) end
    from public.cat_facet_revision fr where fr.singleton)) else jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,'total',(select count(distinct gid) from matched)) ||
case when p_request->>'action'='facets' then jsonb_build_object('facets',(select jsonb_agg(to_jsonb(facet_rows) order by key) from facet_rows))
else jsonb_build_object('limit',(p_request->>'limit')::int,'offset',(p_request->>'offset')::int,'rows',coalesce((
  select jsonb_agg(
    (select jsonb_object_agg(e.key,e.value) from jsonb_each(to_jsonb(m)) e where e.key = any(array['model_id','article','brand','category','retail_category','subcategory','collection','model_name','gender','material','name_en','name_ru','in_stock','qty_stock','qty_transit','price_min_uzs','price_max_uzs','latest_arrival_year','variant_count','completeness','missing_crucial','has_unconfirmed','image_key','metal_keys','stone_keys','movement','case_mm','to_order','order_price_min_uzs','order_price_max_uzs'])) ||
    case when p_request->>'folds'='true' then jsonb_build_object('matched_models',x.matched_models) else '{}'::jsonb end ||
    jsonb_build_object('matched_variant_ids',(select coalesce(array_agg(distinct t.variant_id order by t.variant_id) filter(where t.variant_id is not null),'{}'::text[]) from matched t where t.gid=x.gid),'preferred_variant_id',x.preferred_variant_id,
      'price_min_uzs',x.eligible_min,'price_max_uzs',x.eligible_max,
      'eligible_availability',jsonb_build_object('boutique',x.has_boutique,'transit',x.has_transit,'order',x.to_order),
      'eligible_attributes',(select jsonb_build_object('materials',t.c->'materials','stone_types',t.c->'stone_types','stone_presence',t.c->'stone_presence','movements',t.c->'movements','case_diameters_mm',t.c->'case_diameters_mm') from matched t where t.variant_id=x.preferred_variant_id limit 1),
      'colours',(select jsonb_agg(jsonb_build_object('variant_id',v.variant_id,'colour_code',v.colour_code,'in_stock',v.in_stock,'qty_transit',v.qty_transit,'to_order',v.to_order) order by v.sort_order,v.variant_id) from public.cat_variants v where v.model_id=m.model_id)) order by x.rn)
  from ordered x join public.cat_models m using(model_id) where x.rn>(p_request->>'offset')::int and x.rn<=(p_request->>'offset')::int+(p_request->>'limit')::int
),'[]'::jsonb)) end end from request r cross join revision
$function$;
revoke execute on function public.cat_filter_v2(jsonb) from public, anon, authenticated;
grant execute on function public.cat_filter_v2(jsonb) to service_role;

drop function if exists public.cat_set_piece_state(uuid, text, text, text, text, text, date, timestamp with time zone);
alter table public.board_users drop column if exists can_reserve_pieces;
update public.cat_facet_revision set dirty = true where singleton and not dirty;
commit;
