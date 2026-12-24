-- public.cat_load(p jsonb, p_source text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_load(p jsonb, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '120s'
AS $function$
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
  perform cat_link_purchase_history();   -- the purchase history's Catalogue link follows the new catalogue (its two link columns only)
  v_ops := ops_sync_pieces(run_id);  -- the piece register takes in what this load brings
  -- Both refreshes below end with cat_refresh_hidden for every design, so "hidden" follows gone_since before the
  -- search text, the facets, the v2 filter cache and cat_reference() are rebuilt: a gone design is out of all of
  -- them in this same load, and one that came back is in.
  perform cat_refresh_to_order(null);   -- the designs' to-order columns from their colours (a size fold moves marks)
  perform cat_refresh_stock();       -- counts, prices and sizes are the register's, never the load's own
  perform cat_rebuild_search();
  perform cat_rebuild_facets();
  perform cat_rebuild_facets_v2_safe();   -- keep the v2 filter cache in step with this load
  -- the references this load brought find their cards (a person's answer stays). Never a reason for a load to fail
  begin perform cat_fold_fill();
  exception when others then raise warning 'cat_fold_fill failed; new references stand alone until the next load: %', sqlerrm;
  end;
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
grant execute on function public.cat_load(jsonb, text) to service_role;
