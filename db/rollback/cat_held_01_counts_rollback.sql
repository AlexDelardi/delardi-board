-- Rollback of 20270102_cat_held_01_counts: the six functions get their texts of before back, byte for byte, and the
-- three held counts leave cat_variants and cat_models. A damaged, reserved or booked-out piece then counts as nothing
-- again and its design reads "Sold out". One transaction. No piece, stock figure or price changes.
--
-- FIRST put the catalogue-api of before back: the new one reads the three columns and every list would fail without
-- them. The page needs nothing: it shows the reasons only when the service says it has them, and today's words
-- otherwise.
--
-- The locks are the step's own, in its order (the register, the catalogue writers' lock, the two tables), and the
-- filter caches are marked as due, so the next read of a list takes the "held" tags out. A lock that is not free
-- within 5 seconds stops it with nothing changed: run it again. Safe to run twice.
-- Then notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';
lock table public.ops_pieces in exclusive mode;
do $$ begin perform pg_advisory_xact_lock(hashtext('cat_refresh_stock')); end $$;

CREATE OR REPLACE FUNCTION public.cat_models_is_new_default()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.is_new := coalesce(new.is_new, false);
  new.to_order := coalesce(new.to_order, false);
  new.avail_rank := coalesce(new.avail_rank, public.cat_avail_rank(new.in_stock, new.qty_transit, new.to_order));
  new.hidden := coalesce(new.hidden, false);
  return new;
end $function$;
revoke execute on function public.cat_models_is_new_default() from public, anon, authenticated;
grant execute on function public.cat_models_is_new_default() to service_role;

CREATE OR REPLACE FUNCTION public.cat_variants_to_order_default()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.to_order := coalesce(new.to_order, false);
  return new;
end $function$;
revoke execute on function public.cat_variants_to_order_default() from public, anon, authenticated;
grant execute on function public.cat_variants_to_order_default() to service_role;

CREATE OR REPLACE FUNCTION public.cat_refresh_stock(p_models text[] DEFAULT NULL::text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n int;
begin
  -- One refresh at a time: two sales of the same colour committed side by side would each count the other's piece
  -- as still in stock. Waiting here means the counts below are read after the other change is committed.
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
  update cat_variants v set qty_stock = c.s, in_stock = c.s > 0, qty_transit = c.t
    from (select t.variant_id,
                 (count(*) filter (where o.state = 'in_stock'))::int s,
                 (count(*) filter (where o.state = 'in_transit'))::int t
            from cat_variants t left join ops_pieces o on o.variant_id = t.variant_id
           where p_models is null or t.model_id = any(p_models)
           group by t.variant_id) c
   where v.variant_id = c.variant_id
     and (v.qty_stock, v.in_stock, v.qty_transit) is distinct from (c.s, c.s > 0, c.t);

  update cat_models m
     set qty_stock = x.s, in_stock = x.s > 0, qty_transit = x.t,
         price_min_uzs = coalesce(x.pmin, m.price_min_uzs), price_max_uzs = coalesce(x.pmax, m.price_max_uzs),   -- nothing in stock: the last known price stays
         size_keys = x.sizes
    from (select m2.model_id,
                 coalesce((select sum(v.qty_stock) from cat_variants v where v.model_id = m2.model_id), 0)::int s,
                 coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m2.model_id), 0)::int t,
                 l.pmin, l.pmax, coalesce(l.sizes, '{}') sizes
            from cat_models m2
            left join lateral (
              select min(p.price_uzs) pmin, max(p.price_uzs) pmax,
                     array_agg(distinct btrim(p.size) order by btrim(p.size)) filter (where p.size is not null and btrim(p.size) <> '') sizes
                from cat_live_pieces p join cat_variants v using (variant_id) where v.model_id = m2.model_id) l on true
           where p_models is null or m2.model_id = any(p_models)) x
   where m.model_id = x.model_id
     and (m.qty_stock, m.in_stock, m.qty_transit, m.price_min_uzs, m.price_max_uzs, m.size_keys)
         is distinct from (x.s, x.s > 0, x.t, coalesce(x.pmin, m.price_min_uzs), coalesce(x.pmax, m.price_max_uzs), x.sizes);
  get diagnostics n = row_count;
  -- the rank (0 in stock, 1 in transit, 2 to order, 3 otherwise) follows the counts
  update cat_models m set avail_rank = cat_avail_rank(m.in_stock, m.qty_transit, m.to_order)
   where (p_models is null or m.model_id = any(p_models))
     and m.avail_rank is distinct from cat_avail_rank(m.in_stock, m.qty_transit, m.to_order);
  update cat_facet_revision set dirty = true where singleton and not dirty;
  perform cat_refresh_hidden(p_models);   -- F8: a piece arrives: shown again
  return n;
end $function$;
revoke execute on function public.cat_refresh_stock(text[]) from public, anon, authenticated;
grant execute on function public.cat_refresh_stock(text[]) to service_role;

CREATE OR REPLACE FUNCTION public.cat_apply_incoming()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer; r record;
begin
  -- 1. a shipped reference that is another size of a design we have: attach to that model, size on the piece
  update cat_incoming i set model_id = x.model_id, variant_id = x.variant_id, size = coalesce(i.size, x.size)
  from (select i2.serial, coalesce(al.model_id, sib.model_id) model_id, coalesce(al.variant_id, sib.variant_id) variant_id,
               cat_size_from_ref(i2.article) size
        from cat_incoming i2
        left join cat_article_alias al on upper(al.article) = upper(i2.article)
        left join lateral (select v.model_id, v.variant_id from cat_variants v join cat_models m using (model_id)
                           join cat_size_coded_brands b on b.brand = m.brand
                           where left(m.model_id, length(m.model_id)-3) = left(i2.article, length(i2.article)-3)
                             and m.model_id <> i2.article
                             and split_part(v.variant_id, '-', 2) = split_part(i2.variant_id, '-', 2)
                           order by m.in_stock desc, m.model_id limit 1) sib on true
        where not exists (select 1 from cat_variants v where v.variant_id = i2.variant_id)
          and coalesce(al.model_id, sib.model_id) is not null) x
  where x.serial = i.serial;
  -- 2. a reference not in the catalogue at all: copy the model from clone_from (kept for brands without size codes)
  for r in select distinct i.model_id, i.variant_id, i.clone_from, tv.model_id as tmodel
           from cat_incoming i join cat_variants tv on tv.variant_id = i.clone_from
           where i.clone_from is not null and not exists (select 1 from cat_variants v where v.variant_id = i.variant_id) loop
    if not exists (select 1 from cat_models where model_id = r.model_id) then
      insert into cat_models select (jsonb_populate_record(null::cat_models, to_jsonb(m) || jsonb_build_object(
          'model_id', r.model_id, 'article', r.model_id, 'in_stock', false, 'qty_stock', 0,
          'price_min_uzs', null, 'price_max_uzs', null, 'variant_count', 1, 'arrival_years', '{}'::int[],
          'latest_arrival_year', null, 'updated_at', now(),
          'to_order', false, 'order_price_min_uzs', null, 'order_price_max_uzs', null, 'avail_rank', 3,
          'gone_since', null, 'hidden', false))).*   -- the copy is a design that is shipping, whatever the template is
        from cat_models m where m.model_id = r.tmodel;
    end if;
    insert into cat_variants select (jsonb_populate_record(null::cat_variants, to_jsonb(v) || jsonb_build_object(
        'variant_id', r.variant_id, 'model_id', r.model_id, 'in_stock', false, 'qty_stock', 0, 'qty_in', 0, 'qty_sold', 0,
        'price_uzs', null, 'arrival_years', '{}'::int[], 'updated_at', now(),
        'to_order', false, 'order_price_uzs', null, 'order_sizes', null, 'to_order_since', null, 'to_order_by', null))).*
      from cat_variants v where v.variant_id = r.clone_from;
    insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
      select r.variant_id, a.key, a.value, a.value_num, a.flag, a.import_run from cat_attributes a
      where a.variant_id = r.clone_from and a.key not in ('receipt_name', 'ring_size');
  end loop;
  -- 3. counts: shipped pieces whose serial is not in stock yet
  update cat_variants v set qty_transit = coalesce((select count(*) from cat_incoming i
      where i.variant_id = v.variant_id and not exists (select 1 from cat_pieces p where p.serial = i.serial)), 0)
    where v.qty_transit <> coalesce((select count(*) from cat_incoming i
      where i.variant_id = v.variant_id and not exists (select 1 from cat_pieces p where p.serial = i.serial)), 0);
  update cat_models m set qty_transit = coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m.model_id), 0)
    where m.qty_transit <> coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m.model_id), 0);
  select count(*) into n from cat_variants where qty_transit > 0;
  return n;
end $function$;
revoke execute on function public.cat_apply_incoming() from public, anon, authenticated;
grant execute on function public.cat_apply_incoming() to service_role;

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
  select v.variant_id,v.model_id,v.sort_order,case when v.to_order then v.order_price_uzs else v.price_uzs end price_uzs,f.materials,f.stone_types,f.stone_presence,f.case_mm,f.movement,f.spec_size_key,f.spec_size_meta,v.to_order
  from public.cat_variants v left join public.cat_variant_facets f using(variant_id)
  union all
  select null,m.model_id,null,null,
    array(select jsonb_array_elements_text(o.materials)),array(select jsonb_array_elements_text(o.stones)),
    o.stone_presence_v2,o.case_mm_v2,o.movement_v2,o.size_key,o.size_meta,false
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
  select v.model_id,v.variant_id,v.sort_order,p.origin,p.serial,p.price,p.size_key,p.size_meta,coalesce(v.to_order,false) to_order,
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
        case when not m.to_order and m.model_id not in(select pp.model_id from pieces pp where pp.origin<>'historical') then '["out"]'::jsonb else '[]'::jsonb end,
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
    coalesce((select jsonb_agg(jsonb_build_object('value',ct.value,'count',ct.n,
      'selected',coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'disabled',ct.n=0 and not coalesce(case when ct.key='case_diameters_mm' and ct.value='"unspecified"'::jsonb then (r.f->>'case_unspecified')::boolean
        when jsonb_typeof(r.f->ct.key)='array' then r.f->ct.key @> jsonb_build_array(ct.value) else r.f->ct.key=ct.value end,false),
      'metadata',case when ct.key='sizes' then (select sc.size_meta || jsonb_build_object('provenance',(select jsonb_agg(distinct n.origin) from normalised n where n.size_key=sc.size_key)) from size_catalog sc where to_jsonb(sc.size_key)=ct.value limit 1) end) order by ct.value)
      from counts ct where ct.key=g.key),'[]'::jsonb) options
  from groups g cross join request r
),
revision as (select md5(coalesce((select max(id)::text from public.cat_import_runs),'0')||':'||counter::text) id from public.cat_facet_revision where singleton)
select case when p_request->>'action'='facets' and r.f='{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb and (select unfiltered_facets is not null from public.cat_facet_revision where singleton) then jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,
  'total',(select total_models from public.cat_facet_revision where singleton),'facets',(select unfiltered_facets from public.cat_facet_revision where singleton)) else jsonb_build_object('filter_version',2,'normalised_filters',r.f,'adjustments',r.adjustments,'revision',revision.id,'total',(select count(distinct model_id) from matched)) ||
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

lock table public.cat_models, public.cat_variants in access exclusive mode;   -- designs first, as their readers do
alter table public.cat_variants drop column if exists qty_damaged, drop column if exists qty_reserved, drop column if exists qty_booked_out;
alter table public.cat_models drop column if exists qty_damaged, drop column if exists qty_reserved, drop column if exists qty_booked_out;
update public.cat_facet_revision set dirty = true where singleton and not dirty;

commit;
