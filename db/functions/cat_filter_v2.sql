-- public.cat_filter_v2(p_request jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_filter_v2(p_request jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
-- folds true: one row per design. The references of a fold (cat_fold_members) are counted, paged and sorted as one, and the
-- row is the reference that can best be had among those that match (matched_models: all of them). Without it a reference
-- is a row, as ever. gid is what is counted. offered true: what is sold out is left out (client view).
-- A reserved, lent or damaged piece has rows of its own (origin 'label', the tag of its state and not "all"): they match only
-- when that state is the choice, so the size and the price asked for are then that piece's, and they change no other list.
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
    -- why a piece is not offered is told only to a caller that asks, or when it is the choice made: the three states to
    -- piece_states (the staff's page), the one word "held" to held_reasons alone (the staff's page of before)
    coalesce((select jsonb_agg(jsonb_build_object('value',ct.value,'count',ct.n,
      'selected',coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'disabled',ct.n=0 and not coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'metadata',case when ct.key='sizes' then (select sc.size_meta || jsonb_build_object('provenance',(select jsonb_agg(distinct n.origin) from normalised n where n.size_key=sc.size_key)) from size_catalog sc where to_jsonb(sc.size_key)=ct.value limit 1) end) order by ct.value)
      from counts ct where ct.key=g.key
        and (ct.key<>'availability' or r.f->'availability'=ct.value or case
          when ct.value='"held"'::jsonb then coalesce(p_request->>'held_reasons','')='true' and coalesce(p_request->>'piece_states','')<>'true'
          when ct.value in ('"damaged"'::jsonb,'"reserved"'::jsonb,'"marketing"'::jsonb) then coalesce(p_request->>'piece_states','')='true'
          else true end)),'[]'::jsonb) options
  from groups g cross join request r
),
revision as (select md5(coalesce((select max(id)::text from public.cat_import_runs),'0')||':'||counter::text) id from public.cat_facet_revision where singleton)
select case when p_request->>'action'='facets' and r.f='{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb and (select unfiltered_facets is not null from public.cat_facet_revision where singleton) 
  and coalesce(p_request->>'folds','')<>'true' and coalesce(p_request->>'offered','')<>'true'   -- the ready answer counts references
  then jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,
  'total',(select total_models from public.cat_facet_revision where singleton),'facets',(select (
    select jsonb_agg(case when g.x->>'key'='availability' then jsonb_set(g.x,'{options}',
        (select coalesce(jsonb_agg(o.x order by o.n),'[]'::jsonb) from jsonb_array_elements(g.x->'options') with ordinality o(x,n) where case
          when o.x->'value'='"held"'::jsonb then coalesce(p_request->>'held_reasons','')='true' and coalesce(p_request->>'piece_states','')<>'true'
          when o.x->'value' in ('"damaged"'::jsonb,'"reserved"'::jsonb,'"marketing"'::jsonb) then coalesce(p_request->>'piece_states','')='true'
          else true end))
      else g.x end order by g.n) from jsonb_array_elements(fr.unfiltered_facets) with ordinality g(x,n))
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
