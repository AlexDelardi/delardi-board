-- Rollback of 20270106_cat_fold_02_page: the four functions as they were, without the switch and the new functions.
-- To go back to one card per reference nothing of this is needed: update cat_facet_revision set folded = false where singleton;
-- Run this only after catalogue-api and the page from before are live again. Then notify pgrst, 'reload schema';
-- Folds and answers (step 1) stay. Safe to run twice.
begin;
set local lock_timeout = '5s';
-- public.cat_model_buyers(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_model_buyers(p_model text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Who bought a design: the sales as the screens read them (crm_lines_next: the tickets, and the lines of history
  -- that have no ticket). A voided or a training ticket is not in that reading; the client is the record the sale
  -- belongs to now (a merged record's sales are its survivor's); the seller is the ticket line's: since wave 5, slice
  -- 5.3b the label of its person (the line's own seller's when the line names one, else the ticket's; for a line of
  -- history, the person its name reads as), 'Shared (store)' for the store, else the name as stored.
  select coalesce(jsonb_agg(r order by r->>'sold_at' desc, (r->>'id')::bigint desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', t.id,
      'sold_at', t.sold_at,
      'client_id', t.client_id,
      'client_name', q.display_name,
      'related_party', coalesce(c.related_party, false),
      'seller', coalesce(acc_seller_label(case when l.line_id is null then acc_person_of(t.advisor, 'seller')
                                               when nullif(btrim(l.extra->>'seller'), '') is not null then l.seller_id
                                               else k.seller_id end),
                         case when lower(btrim(t.advisor)) in ('unassigned', 'shared (store)') then 'Shared (store)' end, t.advisor),
      'variant_id', t.cat_variant_id,
      'size', l.size,
      'serial', l.serial_raw,
      'qty', t.qty,
      'net_uzs', t.net_uzs,
      'ticket_id', t.ticket_id,
      'ticket_no', coalesce(k.display_no, k.ticket_no),
      'refund', coalesce(l.kind = 'refund', false) or coalesce(t.qty, 0) < 0) r
    from crm_lines_next t
    left join crm_clients c on c.client_id = t.client_id
    left join crm_queue q on q.client_id = t.client_id
    left join ops_ticket_lines l on l.line_id = t.ticket_line_id
    left join ops_tickets k on k.ticket_id = l.ticket_id
    where t.cat_model_id = p_model
  ) x
$function$;
revoke execute on function public.cat_model_buyers(text) from public, anon, authenticated;
grant execute on function public.cat_model_buyers(text) to service_role;
-- public.cat_filter_v2(p_request jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_filter_v2(p_request jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with normalised as materialized (select * from public.cat_filter_candidates_v2),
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
models as materialized (
  select m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank,
    bool_or(t.origin='boutique') has_boutique,bool_or(t.origin='transit') has_transit,min(t.price) eligible_min,max(t.price) eligible_max,
    coalesce(array_agg(distinct t.variant_id order by t.variant_id) filter(where t.variant_id is not null),'{}'::text[]) matched_variant_ids,
    (array_agg(t.variant_id order by (t.origin='boutique') desc,(t.origin='transit') desc,coalesce((t.c->'availability') ? 'order',false) desc,t.sort_order nulls last,t.variant_id))[1] preferred_variant_id
  from matched t join public.cat_models m using(model_id)
  group by m.model_id,m.brand,m.collection,m.model_name,m.latest_arrival_year,m.latest_arrival_date,m.completeness,m.to_order,m.avail_rank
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
    case when p_request->>'sort'='completeness' then x.completeness end asc nulls last,x.model_id) rn from models x
),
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
select case when p_request->>'action'='facets' and r.f='{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb and (select unfiltered_facets is not null from public.cat_facet_revision where singleton) then jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,
  'total',(select total_models from public.cat_facet_revision where singleton),'facets',(select case when coalesce(p_request->>'held_reasons','')='true' then fr.unfiltered_facets else (
    select jsonb_agg(case when g.x->>'key'='availability' then jsonb_set(g.x,'{options}',
        (select coalesce(jsonb_agg(o.x order by o.n),'[]'::jsonb) from jsonb_array_elements(g.x->'options') with ordinality o(x,n) where o.x->'value'<>'"held"'::jsonb))
      else g.x end order by g.n) from jsonb_array_elements(fr.unfiltered_facets) with ordinality g(x,n)) end
    from public.cat_facet_revision fr where fr.singleton)) else jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,'total',(select count(distinct model_id) from matched)) ||
case when p_request->>'action'='facets' then jsonb_build_object('facets',(select jsonb_agg(to_jsonb(facet_rows) order by key) from facet_rows))
else jsonb_build_object('limit',(p_request->>'limit')::int,'offset',(p_request->>'offset')::int,'rows',coalesce((
  select jsonb_agg(
    (select jsonb_object_agg(e.key,e.value) from jsonb_each(to_jsonb(m)) e where e.key = any(array['model_id','article','brand','category','retail_category','subcategory','collection','model_name','gender','material','name_en','name_ru','in_stock','qty_stock','qty_transit','price_min_uzs','price_max_uzs','latest_arrival_year','variant_count','completeness','missing_crucial','has_unconfirmed','image_key','metal_keys','stone_keys','movement','case_mm','to_order','order_price_min_uzs','order_price_max_uzs'])) ||
    jsonb_build_object('matched_variant_ids',x.matched_variant_ids,'preferred_variant_id',x.preferred_variant_id,
      'price_min_uzs',x.eligible_min,'price_max_uzs',x.eligible_max,
      'eligible_availability',jsonb_build_object('boutique',x.has_boutique,'transit',x.has_transit,'order',x.to_order),
      'eligible_attributes',(select jsonb_build_object('materials',t.c->'materials','stone_types',t.c->'stone_types','stone_presence',t.c->'stone_presence','movements',t.c->'movements','case_diameters_mm',t.c->'case_diameters_mm') from matched t where t.variant_id=x.preferred_variant_id limit 1),
      'colours',(select jsonb_agg(jsonb_build_object('variant_id',v.variant_id,'colour_code',v.colour_code,'in_stock',v.in_stock,'qty_transit',v.qty_transit,'to_order',v.to_order) order by v.sort_order,v.variant_id) from public.cat_variants v where v.model_id=m.model_id)) order by x.rn)
  from ordered x join public.cat_models m using(model_id) where x.rn>(p_request->>'offset')::int and x.rn<=(p_request->>'offset')::int+(p_request->>'limit')::int
),'[]'::jsonb)) end end from request r cross join revision
$function$;
revoke execute on function public.cat_filter_v2(jsonb) from public, anon, authenticated;
grant execute on function public.cat_filter_v2(jsonb) to service_role;
-- public.cat_reference()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_reference()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'brands', (select jsonb_agg(jsonb_build_object('brand', brand, 'models', n, 'in_stock', s, 'in_transit', t, 'to_order', o) order by brand)
               from (select brand, count(*) n, count(*) filter (where in_stock) s, count(*) filter (where qty_transit > 0) t,
                            count(*) filter (where to_order) o
                       from (select * from cat_models where not hidden) cat_models group by brand) b),
    'categories', (select jsonb_agg(jsonb_build_object('category', category, 'retail_category', retail_category, 'models', n, 'in_stock', s) order by category, retail_category)
               from (select category, retail_category, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1,2) c),
    'collections', (select jsonb_agg(jsonb_build_object('brand', brand, 'collection', collection, 'models', n, 'in_stock', s) order by brand, collection)
               from (select brand, collection, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models where collection is not null group by 1,2) k),
    'metals', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(metal_keys) k, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1) x),
    'stones', (select jsonb_agg(jsonb_build_object('key', k, 'models', n, 'in_stock', s) order by s desc)
               from (select unnest(stone_keys) k, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1) x),
    'movements', (select jsonb_agg(jsonb_build_object('key', movement, 'models', n, 'in_stock', s) order by s desc)
               from (select movement, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models where movement is not null group by 1) x),
    'sizes', (select jsonb_agg(jsonb_build_object('cat', retail_category, 'size', sz, 'models', n, 'in_stock', s) order by retail_category, sz)
               from (select retail_category, unnest(size_keys) sz, count(*) n, count(*) filter (where in_stock) s from (select * from cat_models where not hidden) cat_models group by 1,2) x),
    'case_mm', (select jsonb_build_object('min', min(case_mm), 'max', max(case_mm), 'models', count(*)) from (select * from cat_models where not hidden) cat_models where case_mm is not null),
    'expected', (select jsonb_agg(jsonb_build_object('category', category, 'key', key, 'section', section, 'crucial', crucial) order by category, sort_order) from cat_expected_keys),
    'run', (select jsonb_build_object('id', id, 'run_at', run_at, 'source_built', source_built, 'counts', counts) from cat_import_runs order by id desc limit 1)
  );
$function$;
revoke execute on function public.cat_reference() from public, anon, authenticated;
grant execute on function public.cat_reference() to service_role;
-- public.cat_merge_sizes()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_merge_sizes()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g record; o record; canon text; cv text; n int := 0;
begin
  for g in select left(m.model_id, length(m.model_id)-3) base, array_agg(m.model_id order by m.in_stock desc, m.model_id) ids
           from cat_models m join cat_size_coded_brands b on b.brand = m.brand
           where length(m.model_id) > 6
           group by 1 having count(*) > 1 loop
    -- the established model stays: named in an alias, else the one with photos, else in stock, else the lowest reference
    canon := coalesce((select a.model_id from cat_article_alias a where a.model_id = any(g.ids) limit 1),
                      (select m.model_id from cat_models m where m.model_id = any(g.ids)
                       order by exists (select 1 from cat_photos p where p.model_id = m.model_id) desc, m.in_stock desc, m.model_id limit 1));
    for o in select model_id from cat_models where model_id = any(g.ids) and model_id <> canon loop
      for cv in select v.variant_id from cat_variants v where v.model_id = o.model_id loop
        declare tv text := (select t.variant_id from cat_variants t where t.model_id = canon
                             and t.colour_code is not distinct from (select colour_code from cat_variants where variant_id = cv) limit 1);
        begin
          if tv is null then
            update cat_variants set model_id = canon where variant_id = cv;   -- a colour the canonical model lacks
            update ops_pieces p set model_id = canon, size = coalesce(p.size, cat_size_from_ref(o.model_id)), updated_at = now()
             where p.variant_id = cv and p.state not in ('sold', 'not_received');
            tv := cv;
          else
            update cat_pieces p set variant_id = tv, size = coalesce(p.size, cat_size_from_ref(o.model_id)) where p.variant_id = cv;
            update ops_pieces p set variant_id = tv, model_id = canon, size = coalesce(p.size, cat_size_from_ref(o.model_id)), updated_at = now()
             where p.variant_id = cv and p.state not in ('sold', 'not_received');
            update cat_variants t set
              qty_stock = t.qty_stock + s.qty_stock, qty_in = coalesce(t.qty_in,0) + coalesce(s.qty_in,0),
              qty_sold = coalesce(t.qty_sold,0) + coalesce(s.qty_sold,0), in_stock = t.in_stock or s.in_stock,
              price_uzs = coalesce(s.price_uzs, t.price_uzs),
              to_order = t.to_order or s.to_order,
              order_price_uzs = case when s.to_order then s.order_price_uzs else t.order_price_uzs end,
              order_sizes = case when s.to_order then s.order_sizes else t.order_sizes end,
              to_order_since = case when s.to_order then s.to_order_since else t.to_order_since end,
              to_order_by = case when s.to_order then s.to_order_by else t.to_order_by end,
              arrival_years = (select array_agg(distinct y order by y) from unnest(coalesce(t.arrival_years,'{}') || coalesce(s.arrival_years,'{}')) y)
            from cat_variants s where t.variant_id = tv and s.variant_id = cv;
            insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
              select tv, a.key, a.value, a.value_num, a.flag, a.import_run from cat_attributes a
              where a.variant_id = cv and not exists (select 1 from cat_attributes b where b.variant_id = tv and b.key = a.key);
            delete from cat_attributes where variant_id = cv;
            delete from cat_variants where variant_id = cv;
          end if;
          insert into cat_article_alias(article, model_id, variant_id, size, reason)
            values (o.model_id, canon, tv, cat_size_from_ref(o.model_id), 'same design, another size (size-coded reference)')
            on conflict (article) do update set model_id = excluded.model_id, variant_id = excluded.variant_id;
        end;
      end loop;
      update cat_photos set model_id = canon where model_id = o.model_id
        and not exists (select 1 from cat_photos q where q.model_id = canon);
      delete from cat_models where model_id = o.model_id;
      n := n + 1;
    end loop;
    -- the canonical model's totals
    update cat_models m set
      in_stock = exists (select 1 from cat_variants v where v.model_id = m.model_id and v.in_stock),
      qty_stock = (select coalesce(sum(qty_stock),0) from cat_variants v where v.model_id = m.model_id),
      variant_count = (select count(*) from cat_variants v where v.model_id = m.model_id),
      price_min_uzs = coalesce((select min(p.price_uzs) from cat_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id), m.price_min_uzs),
      price_max_uzs = coalesce((select max(p.price_uzs) from cat_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id), m.price_max_uzs)
    where m.model_id = canon;
  end loop;
  return n;
end $function$;
revoke execute on function public.cat_merge_sizes() from public, anon, authenticated;
grant execute on function public.cat_merge_sizes() to service_role;
drop function if exists public.cat_buyers_of(text[]);
drop function if exists public.cat_fold_versions(text[]);
drop function if exists public.cat_fold_label(text, text, text, text, text, text);
alter table public.cat_facet_revision drop column if exists folded;
commit;
