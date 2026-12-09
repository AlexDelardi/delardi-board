-- A Catalogue load hides a design Colibri no longer sends; it never deletes it. Needs 20261207_ord_3b_review_fixes.sql.
set local lock_timeout = '5s';

-- Until now cat_load() deleted every design that was missing from the load, and the delete took the design's colours,
-- photos and error reports with it. A design Colibri drops for a while and sends again came back bare. The owner's
-- decision: a design Colibri no longer sends is hidden, never deleted; if Colibri sends it again it comes back.
--
--   * cat_models.gone_since: when a load first missed the design; null while Colibri sends it.
--   * cat_refresh_hidden(): "hidden" is true for a gone design too, unless one of the load's guards holds for it now
--     (marked to order, a shipment in cat_incoming, a piece held): a gone design that a stock upload gives a piece or
--     a mark is shown at once, not at the next load. Every reader already leaves hidden designs out (the API asks for
--     hidden = false, cat_reference(), the facets and the v2 filter cache read "where not hidden", and a hidden
--     design's page answers "gone"), so nothing else changes for the pages.
--   * cat_load(): the delete becomes "set gone_since"; a design in the load, or kept by one of the old guards, has
--     gone_since cleared. A gone design keeps its colours (out of stock), attributes, photos (cat_photos), error
--     reports (cat_reports), brand-catalogue values (cat_overlay) and the CRM purchase lines matched to it.
--     cat_links, cat_pieces and cat_expected_keys are emptied and loaded again by every load, as before: they are
--     what the load brings, not people's work. The size fold (cat_merge_sizes) is not changed.
--     The answer keeps its keys: models_removed and photos_unlinked are now always 0; models_hidden, models_back and
--     models_gone are new; models and variants leave out what is gone, so they count the same designs as before.
--
--   * stk_row_design() and cat_match_article(): Colibri sometimes sends a design again under a re-keyed reference
--     (ZZ-RV-1 becomes ZZRV1), which leaves a gone design and a live one with the same brand and the same reference
--     once the punctuation is dropped. A live design is preferred: the gone twin no longer makes every upload row
--     "design_unclear", and a CRM purchase line is matched to the live colour. A gone design is still matched when it
--     is the only one.
--   * cat_apply_incoming(): a design copied from a template for a shipment does not copy the template's gone_since
--     and hidden.
--
-- No data changes here: nothing is hidden or shown until the next load runs. A design deleted by an earlier load does
-- not come back by itself. Safe to run twice. The five functions keep their rights (service_role only).
-- Rollback: rollback/cat_w3_1_hide_not_delete_rollback.sql (it also clears gone_since).

alter table public.cat_models add column if not exists gone_since timestamptz;
comment on column public.cat_models.gone_since is
  'When a Catalogue load first found that Colibri no longer sends this design; null while Colibri sends it. A gone design is hidden, not deleted, and comes back when Colibri sends it again.';

-- "hidden" has two reasons now: a design the to-order rows created, taken off order and never held (F8), and a design
-- Colibri no longer sends, while none of the load's guards holds for it. Only rows that change are written, as before.
create or replace function public.cat_refresh_hidden(p_models text[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $function$
begin
  update cat_models m set hidden = x.h
    from (select m2.model_id,
                 ((not m2.to_order and m2.new_since is not null and m2.import_run is null
                   and not exists (select 1 from ops_pieces o where o.model_id = m2.model_id))
                  -- gone: Colibri no longer sends it (gone_since is set and cleared by cat_load only), and none of the
                  -- load's guards holds now: not marked to order, not shipping, no piece of it held. A gone design a
                  -- stock upload puts a piece on is shown at once; the next load then clears its date.
                  or (m2.gone_since is not null and not m2.to_order
                      and not exists (select 1 from cat_incoming i where i.model_id = m2.model_id)
                      and not exists (select 1 from ops_pieces o where o.model_id = m2.model_id and o.state not in ('sold', 'not_received')))) h
            from cat_models m2 where p_models is null or m2.model_id = any(p_models)) x
   where m.model_id = x.model_id and m.hidden is distinct from x.h;
  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
end $function$;
revoke execute on function public.cat_refresh_hidden(text[]) from public, anon, authenticated;

-- The whole load, as it stands after the earlier migrations, with the changes listed above.
create or replace function public.cat_load(p jsonb, p_source text) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '120s' as $function$
declare run_id bigint; c jsonb; v_variants_removed int; v_variants_kept int; v_ops jsonb;
begin
  -- A load and a sale must not wait on each other: the load takes the piece register first and for itself
  -- (reads go on), so anything changing a piece either finishes before the load starts or waits for it to end.
  lock table ops_pieces in exclusive mode;
  -- then the catalogue writers' lock (see cat_refresh_stock), so a cache rebuild started by a read finishes first
  -- and none starts while the load runs. This order matters: the register first, this second.
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
  perform set_config('cat.skip_v2', 'on', true);  -- one v2 rebuild at load end, not inside the mid-load overlay
  insert into cat_import_runs(source_file, source_built, notes)
    values (p_source, p->>'built', 'full load') returning id into run_id;

  create temp table _load_variant_ids on commit drop as
    select distinct e->>'variant_id' variant_id from jsonb_array_elements(p->'variants') e;

  delete from cat_links where true;
  delete from cat_attributes a where a.variant_id in (select variant_id from _load_variant_ids);
  delete from cat_pieces where true;
  delete from cat_expected_keys where true;

  -- the designs that were gone before this load, for the two counts at the end (newly hidden, back)
  create temp table _load_gone_before on commit drop as
    select model_id from cat_models where gone_since is not null;

  -- The designs Colibri no longer sends. The guards are the ones the load has always had: a design still shipping
  -- (cat_incoming), one a stock upload created or marked to order, and one we hold a piece of are never on this list.
  create temp table _load_models_gone on commit drop as
    select model_id from cat_models
     where model_id not in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
       and new_since is null   -- created by a stock upload (marked new or not), not in Colibri yet
       and not to_order        -- marked to order by a stock upload
       and model_id not in (select model_id from cat_incoming)
       and model_id not in (select x.model_id from ops_pieces x where x.model_id is not null and x.state not in ('sold', 'not_received'));   -- we hold a piece of it
  -- Hidden, never deleted: the row stays, and with it the colours, photos, error reports and brand-catalogue values
  -- that hang on it. The first load that misses the design dates it; later loads leave the date alone. Its stock
  -- figures go to zero here, as its colours' do further down; cat_refresh_stock() at the end counts the piece
  -- register and finds the same zero (a design with a held piece is never on the list).
  update cat_models m set gone_since = coalesce(m.gone_since, now()), in_stock = false, qty_stock = 0
   where m.model_id in (select model_id from _load_models_gone)
     and (m.gone_since is null or m.in_stock or m.qty_stock <> 0);
  -- A design that was gone and is not on the list now is back: Colibri sends it again (the insert below says so too),
  -- or one of the guards keeps it (marked to order, shipping, a piece held).
  update cat_models m set gone_since = null
   where m.gone_since is not null and m.model_id not in (select model_id from _load_models_gone);

  insert into cat_models
    select (r).* from (select jsonb_populate_record(null::cat_models,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now(), 'search_text', '', 'gone_since', null)) r   -- a design in the load is never gone, whatever the payload carries
      from jsonb_array_elements(p->'models') e) s
  on conflict (model_id) do update set
    article = excluded.article, brand = excluded.brand, brand_raw = excluded.brand_raw, category = excluded.category,
    retail_category = excluded.retail_category, subcategory = excluded.subcategory, collection = excluded.collection,
    model_name = excluded.model_name, gender = coalesce(excluded.gender, cat_models.gender), material = excluded.material,
    name_en = excluded.name_en, name_ru = excluded.name_ru, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, price_min_uzs = excluded.price_min_uzs, price_max_uzs = excluded.price_max_uzs,
    latest_arrival_year = excluded.latest_arrival_year, arrival_years = excluded.arrival_years,
    variant_count = excluded.variant_count, completeness = excluded.completeness,
    missing_crucial = excluded.missing_crucial, has_unconfirmed = excluded.has_unconfirmed,
    import_run = excluded.import_run, updated_at = excluded.updated_at,
    gone_since = null;   -- sent again: back in the Catalogue

  insert into cat_variants
    select (r).* from (select jsonb_populate_record(null::cat_variants,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now())) r
      from jsonb_array_elements(p->'variants') e) s
  on conflict (variant_id) do update set
    model_id = excluded.model_id, colour_code = excluded.colour_code, colour_name_en = excluded.colour_name_en,
    colour_name_ru = excluded.colour_name_ru, material = excluded.material, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, qty_in = excluded.qty_in, qty_sold = excluded.qty_sold,
    price_uzs = excluded.price_uzs, arrival_years = excluded.arrival_years,
    description_ru = excluded.description_ru, description_en = excluded.description_en,
    found_online = excluded.found_online, confidence = excluded.confidence, sources = excluded.sources,
    conflicts = excluded.conflicts, notes = excluded.notes, sort_order = excluded.sort_order,
    import_run = excluded.import_run, updated_at = excluded.updated_at, qty_transit = excluded.qty_transit;

  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run, barcode)
    select x.serial, x.variant_id, x.size, x.price_uzs, run_id, nullif(btrim(x.barcode), '')
    from jsonb_to_recordset(p->'pieces') as x(serial text, variant_id text, size text, price_uzs bigint, barcode text);

  -- variants Colibri no longer sends: removed if nothing points at them, else kept and out of stock.
  -- The colours of a gone design are always kept (last line), so what hangs on a colour stays with it.
  delete from cat_variants v
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_pieces x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_reports x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_overlay x where x.variant_id = v.variant_id)
     and not exists (select 1 from ops_pieces x where x.variant_id = v.variant_id and x.state not in ('sold', 'not_received'))   -- we hold a piece in it
     and not v.to_order   -- a colour marked to order
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.new_since is not null)   -- a colour of a design the upload created
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null);   -- a colour of a gone design: hidden with it, not removed
  get diagnostics v_variants_removed = row_count;
  update cat_variants v set in_stock = false, qty_stock = 0
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and (v.in_stock or v.qty_stock <> 0);
  -- colours of designs still in the Catalogue that the load did not bring (a gone design's colours are not counted)
  v_variants_kept := (select count(*) from cat_variants v where v.variant_id not in (select variant_id from _load_variant_ids)
                        and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null));

  insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
    select x.variant_id, x.key, x.value, x.value_num, x.flag, run_id
    from jsonb_to_recordset(p->'attributes') as x(variant_id text, key text, value text, value_num numeric, flag text);
  insert into cat_links select * from jsonb_populate_recordset(null::cat_links, p->'links');
  insert into cat_expected_keys select * from jsonb_populate_recordset(null::cat_expected_keys, p->'expected');
  perform cat_merge_sizes();       -- one model per design: size-coded references fold into it
  -- The fold can choose a gone design as the one that stays (it is the one named in an alias, or the one with photos)
  -- and fold into it a reference this load brought. Colibri then does send that design, under another size: not gone.
  update cat_models m set gone_since = null
   where m.gone_since is not null
     and exists (select 1 from cat_article_alias a
                  where a.model_id = m.model_id
                    and a.article in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
                    and not exists (select 1 from cat_models x where x.model_id = a.article));
  perform cat_apply_incoming();    -- pieces shipped but not in Colibri yet: "in transit"
  perform cat_apply_overlay();     -- brand-catalogue values (brand wins) survive every reload
  perform cat_link_transactions();   -- CRM purchase lines follow the new catalogue
  v_ops := ops_sync_pieces(run_id);  -- the piece register takes in what this load brings
  -- Both refreshes below end with cat_refresh_hidden for every design, so "hidden" follows gone_since before the
  -- search text, the facets, the v2 filter cache and cat_reference() are rebuilt: a gone design is out of all of
  -- them in this same load, and one that came back is in.
  perform cat_refresh_to_order(null);   -- the designs' to-order columns from their colours (a size fold moves marks)
  perform cat_refresh_stock();       -- counts, prices and sizes are the register's, never the load's own
  perform cat_rebuild_search();
  perform cat_rebuild_facets();
  perform cat_rebuild_facets_v2_safe();   -- keep the v2 filter cache in step with this load
  update cat_facet_revision set dirty = false where singleton;
  -- 'models' and 'variants' count what is in the Catalogue as the load leaves it, as they always did: a gone design
  -- and its colours used to be deleted before the count, now they are left out of it. 'models_gone' is how many
  -- designs are gone in all; 'models_hidden' the ones this load hid, 'models_back' the ones it brought back.
  -- 'models_removed' and 'photos_unlinked' keep their places for whoever reads them: a load removes no design and
  -- no photo any more, so both are 0.
  c := jsonb_build_object(
    'models', (select count(*) from cat_models where gone_since is null),
    'variants', (select count(*) from cat_variants v
                  where not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null)),
    'pieces', (select count(*) from cat_pieces), 'attributes', (select count(*) from cat_attributes),
    'links', (select count(*) from cat_links), 'expected', (select count(*) from cat_expected_keys),
    'overlay', (select count(*) from cat_overlay),
    'in_transit', (select coalesce(sum(qty_transit),0) from cat_variants),
    'models_removed', 0, 'photos_unlinked', 0,
    'models_hidden', (select count(*) from cat_models where gone_since is not null
                       and model_id not in (select model_id from _load_gone_before)),
    'models_back', (select count(*) from cat_models where gone_since is null
                     and model_id in (select model_id from _load_gone_before)),
    'models_gone', (select count(*) from cat_models where gone_since is not null),
    'variants_removed', v_variants_removed, 'variants_kept_not_in_load', v_variants_kept,
    'ops', v_ops);
  update cat_import_runs set counts = c where id = run_id;
  drop table _load_variant_ids;
  drop table _load_models_gone;
  drop table _load_gone_before;
  return c || jsonb_build_object('run', run_id);
end $function$;
revoke execute on function public.cat_load(jsonb, text) from public, anon, authenticated;

-- The three functions below are re-created whole, as they stand after the earlier migrations, each with one change.

-- A row of a stock upload finds its design: a design Colibri still sends is preferred to a gone one.
CREATE OR REPLACE FUNCTION public.stk_row_design(p_brand text, p_article text, r jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_models text[]; v_model text; v_vars text[]; v_code text := stk_cell(r->'colibri'->>'Код цвета'); v_name text := stk_cell(r->'colibri'->>'Наименование цвета');
  norm constant text := '[^0-9A-ZА-Я]'; v_alias text[]; v_bkey text; v_akey text;
begin
  if p_brand is null or p_article is null then return jsonb_build_object('reason', 'no_design'); end if;
  v_bkey := ops_brand_key(p_brand); v_akey := regexp_replace(upper(p_article), norm, '', 'g');
  -- the designs Colibri still sends, if any has this reference; else the gone ones (a gone twin of a live design is
  -- never the match, and never makes the match unclear)
  select coalesce(array_agg(distinct x.model_id) filter (where x.gone_since is null), array_agg(distinct x.model_id)) into v_models from (
    select m.model_id, m.gone_since from cat_models m
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey
    union
    select a.model_id, m.gone_since from cat_article_alias a join cat_models m on m.model_id = a.model_id
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(a.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey) x;
  if v_models is null then return jsonb_build_object('reason', 'no_design'); end if;
  if array_length(v_models, 1) > 1 then return jsonb_build_object('reason', 'design_unclear'); end if;
  v_model := v_models[1];
  select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model;
  if v_vars is null then return jsonb_build_object('reason', 'colour_unclear'); end if;
  -- one colour with a colour code, and the row names another code: a new colour of the design (stk_new_colour)
  if array_length(v_vars, 1) = 1 and v_code is not null
     and exists (select 1 from cat_variants x where x.variant_id = v_vars[1] and nullif(btrim(x.colour_code), '') is not null
                   and upper(btrim(x.colour_code)) <> upper(btrim(v_code))) then
    return jsonb_build_object('reason', 'new_colour', 'model_id', v_model);
  end if;
  if array_length(v_vars, 1) > 1 and v_code is not null then
    select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model and upper(btrim(colour_code)) = upper(v_code);
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 and v_name is not null then
    select array_agg(variant_id) into v_vars from cat_variants
     where model_id = v_model and lower(v_name) in (lower(btrim(colour_name_ru)), lower(btrim(colour_name_en)));
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then
    -- a reference that is itself the alias of one colour
    select array_agg(distinct a.variant_id) into v_alias from cat_article_alias a
     where a.model_id = v_model and a.variant_id is not null and regexp_replace(upper(a.article), norm, '', 'g') = v_akey;
    if coalesce(array_length(v_alias, 1), 0) = 1 then v_vars := v_alias; end if;
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then return jsonb_build_object('reason', 'colour_unclear', 'model_id', v_model); end if;
  return jsonb_build_object('model_id', v_model, 'variant_id', v_vars[1]);
end $function$;
revoke execute on function public.stk_row_design(text, text, jsonb) from public, anon, authenticated;

-- A reference to its design and colour (CRM purchase lines, photos, tickets): live designs' colours first.
CREATE OR REPLACE FUNCTION public.cat_match_article(a text, OUT model_id text, OUT variant_id text)
 RETURNS record
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with k as (select upper(regexp_replace(coalesce(a, ''), '[\s\-]+', '', 'g')) k)
  select coalesce(v.model_id, m.model_id, al.model_id), coalesce(v.variant_id, al.variant_id)
  from k
  -- (a colour of a design Colibri still sends comes before the same colour of a gone design)
  left join lateral (select cv.variant_id, cv.model_id from cat_variants cv left join cat_models cm on cm.model_id = cv.model_id
                     where upper(regexp_replace(cv.variant_id, '[\s\-]+', '', 'g')) = k.k
                     order by (cm.gone_since is not null), cv.sort_order limit 1) v on true
  left join lateral (select model_id from cat_models where model_id = k.k limit 1) m on true
  left join lateral (select x.model_id, x.variant_id from cat_article_alias x where upper(x.article) = k.k limit 1) al on true;
$function$;
revoke execute on function public.cat_match_article(text) from public, anon, authenticated;

-- Shipments: the design copied from a template (step 2) is never gone and never hidden.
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
