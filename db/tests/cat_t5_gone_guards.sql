-- Catalogue, wave 3, task 1 (20261217_cat_w3_1_hide_not_delete.sql), the review's points: a gone design that gets a
-- piece, a mark or a shipment is shown at once; a gone twin of a live design (a re-keyed reference) is never the
-- match; a design copied from a gone template for a shipment is shown.
-- Invented fixtures (brand "Zz Rekey"; references ZZ-RV-*, ZZRV*; shipments ZZ-SHIP-RV*; serial ZZ.RV.I1; client
-- ZZ-RV-C1). Rolled back.
begin;
\ir fixtures/frozen_history.sql
do $$
declare res jsonb; d jsonb; pl jsonb; v_piece uuid; v_run bigint; v_t text; m record;
  v_past constant timestamptz := timestamptz '2026-01-05 10:00+00';
  f constant text[] := array['stk_row_design(text,text,jsonb)', 'cat_match_article(text)', 'cat_apply_incoming()'];
begin
  -- ---- the three functions keep their rights and settings
  for v_t in select unnest(f) loop
    assert not has_function_privilege('anon', 'public.' || v_t, 'execute') and not has_function_privilege('authenticated', 'public.' || v_t, 'execute')
       and not has_function_privilege('public', 'public.' || v_t, 'execute') and has_function_privilege('service_role', 'public.' || v_t, 'execute'),
           format('%s is for service_role only', v_t);
    assert (select prosecdef from pg_proc where oid = ('public.' || v_t)::regprocedure), format('%s runs as its owner', v_t);
  end loop;
  assert (select array_agg(provolatile::text || ' ' || proconfig::text order by proname) from pg_proc where oid = any(array(select ('public.' || x)::regprocedure::oid from unnest(f) x)))
         = array['v {search_path=public}', 's {search_path=public}', 's {"search_path=public, pg_temp"}'],
         format('their settings: %s', (select array_agg(provolatile::text || ' ' || proconfig::text order by proname) from pg_proc where oid = any(array(select ('public.' || x)::regprocedure::oid from unnest(f) x))));
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';

  -- ---- fixtures: designs a load brought once; some of them a later load dated as gone
  insert into cat_import_runs(source_file, notes) values ('cat t5', 'fixture') returning id into v_run;
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, import_run, gone_since)
    select x.id, x.id, 'Zz Rekey', 'jewellery', 'ring', false, 'Zz Rekey ring ' || x.id, v_run, case when x.gone then v_past end
      from (values ('ZZ-RV-G', true),      -- (a) gone, then given a piece
                   ('ZZ-RV-1', true), ('ZZRV1', false),     -- (b) a gone design and its live twin
                   ('ZZ-RV-ONLY', true),                    -- (b) gone, with no twin
                   ('ZZ-RV-2', false), ('ZZRV2', false),    -- (b) two live designs with one reference: unclear, as before
                   ('ZZ-RV-3', true), ('ZZRV3', true),      -- (b) two gone designs with one reference: unclear too
                   ('ZZ-RV-T', true)) x(id, gone);          -- (d) a gone template
  -- the gone twin's colour sorts first, so only "live first" can choose the live one
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
    select model_id || '-WG', model_id, 'WG', false, case when model_id = 'ZZRV1' then 2 else 1 end from cat_models where brand = 'Zz Rekey';
  perform cat_refresh_hidden(array(select model_id from cat_models where brand = 'Zz Rekey'));
  assert (select count(*) filter (where hidden) = 6 and count(*) filter (where not hidden) = 3 and bool_and(hidden = (gone_since is not null))
            from cat_models where brand = 'Zz Rekey'), 'fixture: the gone designs are hidden, the others shown';
  perform set_config('client_min_messages', 'warning', true);   -- the rebuilds drop scratch tables "if exists"

  -- ---- (a) a stock upload puts a piece on a gone design: shown at once
  res := stk_import(jsonb_build_object('file_name', 'cat t5 a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Rekey","Артикул":"ZZ-RV-G","Код цвета":"WG"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-RV1"}'::jsonb))), 'Alex', true);
  select piece_id into v_piece from ops_pieces where shipment = 'ZZ-SHIP-RV1' and variant_id = 'ZZ-RV-G-WG' and state = 'in_transit';
  assert v_piece is not null and (res->'summary'->>'create')::int = 1 and not (res->'rows'->0->>'new_design')::boolean, format('(a) the upload put a piece on the gone design: %s', res);
  assert (select not hidden and gone_since = v_past and qty_transit = 1 from cat_models where model_id = 'ZZ-RV-G'),
         format('(a) shown at once, its date left for the next load: %s', (select to_jsonb(x) - 'search_text' from cat_models x where model_id = 'ZZ-RV-G'));
  assert (select dirty from cat_facet_revision where singleton), '(a) and the search and filters are due a rebuild';
  -- the piece arrives: on the shelf and in the Catalogue
  update ops_pieces set state = 'in_stock', state_since = now() where piece_id = v_piece;
  assert (select not hidden and in_stock and qty_stock = 1 from cat_models where model_id = 'ZZ-RV-G'), '(a) in stock and shown';
  -- sold: nothing holds the design any more, so it is hidden again
  update ops_pieces set state = 'sold', state_since = now() where piece_id = v_piece;
  assert (select hidden and not in_stock and gone_since = v_past from cat_models where model_id = 'ZZ-RV-G'), '(a) sold: hidden again';
  -- a second piece, not received in the end; this time the design is also marked to order, and that guard holds it
  res := stk_import(jsonb_build_object('file_name', 'cat t5 a2.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Rekey","Артикул":"ZZ-RV-G","Код цвета":"WG"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-RV2"}'::jsonb))), 'Alex', true);
  select piece_id into v_piece from ops_pieces where shipment = 'ZZ-SHIP-RV2' and variant_id = 'ZZ-RV-G-WG' and state = 'in_transit';
  assert v_piece is not null and (select not hidden from cat_models where model_id = 'ZZ-RV-G'), format('(a) a second piece: shown again: %s', res);
  update cat_variants set to_order = true, order_price_uzs = 2000000, to_order_since = now(), to_order_by = 'Alex' where variant_id = 'ZZ-RV-G-WG';
  perform cat_refresh_to_order(array['ZZ-RV-G']);
  update ops_pieces set state = 'not_received', state_since = now() where piece_id = v_piece;
  assert (select not hidden and to_order from cat_models where model_id = 'ZZ-RV-G'), '(a) not received, but marked to order: still shown';
  update cat_variants set to_order = false, order_price_uzs = null, to_order_since = null, to_order_by = null where variant_id = 'ZZ-RV-G-WG';
  perform cat_refresh_to_order(array['ZZ-RV-G']);
  assert (select hidden and not to_order from cat_models where model_id = 'ZZ-RV-G'), '(a) off order, no piece held: hidden again';
  -- a shipment (cat_incoming) holds it too
  insert into cat_incoming(serial, variant_id, model_id, size, source, shipped_on) values ('ZZ.RV.I0', 'ZZ-RV-G-WG', 'ZZ-RV-G', '17', 'test', current_date - 3);
  perform cat_refresh_hidden(array['ZZ-RV-G']);
  assert (select not hidden from cat_models where model_id = 'ZZ-RV-G'), '(a) shipping: shown';
  delete from cat_incoming where serial = 'ZZ.RV.I0';
  perform cat_refresh_hidden(array['ZZ-RV-G']);
  assert (select hidden from cat_models where model_id = 'ZZ-RV-G'), '(a) no shipment left: hidden';
  -- none of this touched the other gone designs
  assert (select count(*) from cat_models where brand = 'Zz Rekey' and hidden) = 6, '(a) the other gone designs stay hidden';

  -- ---- (b) a gone design and its live twin: the live one is the match
  d := stk_row_design('Zz Rekey', 'ZZRV1', '{"colibri":{"Код цвета":"WG"}}'::jsonb);
  assert d = '{"model_id":"ZZRV1","variant_id":"ZZRV1-WG"}'::jsonb, format('(b) the new reference finds the live design: %s', d);
  d := stk_row_design('Zz Rekey', 'ZZ-RV-1', '{"colibri":{"Код цвета":"WG"}}'::jsonb);
  assert d = '{"model_id":"ZZRV1","variant_id":"ZZRV1-WG"}'::jsonb, format('(b) the old reference finds the live design too: %s', d);
  res := stk_import(jsonb_build_object('file_name', 'cat t5 b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Rekey","Артикул":"ZZRV1","Код цвета":"WG"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-RV3"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', '{"Бренд":"Zz Rekey","Артикул":"ZZ-RV-1","Код цвета":"WG"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-RV3"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'error')::int = 0 and (res->'summary'->>'create')::int = 2 and res::text not like '%design_unclear%'
     and (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-RV3' and variant_id = 'ZZRV1-WG' and state = 'in_transit') = 2
     and not exists (select 1 from ops_pieces where variant_id = 'ZZ-RV-1-WG'), format('(b) both upload rows land on the live design: %s', res);
  assert (select hidden and gone_since = v_past from cat_models where model_id = 'ZZ-RV-1') and (select not hidden and qty_transit = 2 from cat_models where model_id = 'ZZRV1'),
         '(b) the gone twin stays hidden, the live design has the pieces';
  select * into m from cat_match_article('ZZRV1-WG');
  assert m.model_id = 'ZZRV1' and m.variant_id = 'ZZRV1-WG', format('(b) a purchase line finds the live colour: %s', to_jsonb(m));
  select * into m from cat_match_article('ZZ-RV-1-WG');
  assert m.model_id = 'ZZRV1' and m.variant_id = 'ZZRV1-WG', format('(b) under the old reference too: %s', to_jsonb(m));
  insert into crm_clients(client_id, record_type, name_confirmed) values ('ZZ-RV-C1', 'client', 'Zz Rekey Client');
  -- a purchase in the purchase history (frozen since follow-up 5.5: seeded with its triggers off, unmatched). The
  -- Catalogue load's match (cat_link_purchase_history) links it from its article, to the live design and colour.
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, qty, net_uzs, item, article) values ('ZZ-RV-C1', '2026-02-03', 1, 5000000, 'Zz Rekey ring', 'ZZRV1-WG');
  perform pg_temp.zz_history_close();
  perform set_config('zz.history_frozen_sum', pg_temp.zz_history_frozen_sum(), true);
  perform cat_link_purchase_history();
  assert (select cat_model_id = 'ZZRV1' and cat_variant_id = 'ZZRV1-WG' from crm_purchase_history where client_id = 'ZZ-RV-C1'), '(b) the purchase is linked to the live colour';
  assert pg_temp.zz_history_frozen_sum() = current_setting('zz.history_frozen_sum'), '(b) the match wrote the two link columns only';
  assert (select cat_model_id = 'ZZRV1' and cat_variant_id = 'ZZRV1-WG' from crm_lines where client_id = 'ZZ-RV-C1'), '(b) the purchase reads with the live colour';
  -- a gone design with no twin is still the match (an upload row then puts its piece on it, and (a) shows it)
  d := stk_row_design('Zz Rekey', 'ZZ-RV-ONLY', '{"colibri":{"Код цвета":"WG"}}'::jsonb);
  assert d = '{"model_id":"ZZ-RV-ONLY","variant_id":"ZZ-RV-ONLY-WG"}'::jsonb, format('(b) a gone design alone is matched: %s', d);
  select * into m from cat_match_article('ZZ-RV-ONLY-WG');
  assert m.model_id = 'ZZ-RV-ONLY' and m.variant_id = 'ZZ-RV-ONLY-WG', format('(b) and found for a purchase line: %s', to_jsonb(m));
  -- what was unclear before is unclear still: two live designs, or two gone ones, with one reference
  d := stk_row_design('Zz Rekey', 'ZZRV2', '{"colibri":{"Код цвета":"WG"}}'::jsonb);
  assert d = '{"reason":"design_unclear"}'::jsonb, format('(b) two live designs: %s', d);
  d := stk_row_design('Zz Rekey', 'ZZRV3', '{"colibri":{"Код цвета":"WG"}}'::jsonb);
  assert d = '{"reason":"design_unclear"}'::jsonb, format('(b) two gone designs: %s', d);
  assert stk_row_design('Zz Rekey', 'ZZ-RV-NONE', '{"colibri":{"Код цвета":"WG"}}'::jsonb) = '{"reason":"no_design"}'::jsonb, '(b) no design: as before';

  -- ---- (d) a shipment's design copied from a gone template is shown
  insert into cat_incoming(serial, variant_id, model_id, size, source, shipped_on, clone_from)
    values ('ZZ.RV.I1', 'ZZ-RV-N-WG', 'ZZ-RV-N', '17', 'test', current_date - 5, 'ZZ-RV-T-WG');
  perform cat_apply_incoming();
  assert (select not hidden and gone_since is null and qty_transit = 1 and model_name = 'Zz Rekey ring ZZ-RV-T' from cat_models where model_id = 'ZZ-RV-N')
     and exists (select 1 from cat_variants where variant_id = 'ZZ-RV-N-WG' and model_id = 'ZZ-RV-N'),
         format('(d) the copy is not gone and not hidden: %s', (select to_jsonb(x) - 'search_text' from cat_models x where model_id = 'ZZ-RV-N'));
  perform cat_refresh_hidden(array['ZZ-RV-N', 'ZZ-RV-T']);
  assert (select not hidden from cat_models where model_id = 'ZZ-RV-N') and (select hidden and gone_since = v_past from cat_models where model_id = 'ZZ-RV-T'),
         '(d) a refresh leaves it shown, and the template hidden';

  -- ---- the next load: a design a guard holds loses its date; the others keep theirs
  res := stk_import(jsonb_build_object('file_name', 'cat t5 e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', '{"Бренд":"Zz Rekey","Артикул":"ZZ-RV-G","Код цвета":"WG"}'::jsonb,
                       'extra', '{"status":"В пути","shipment":"ZZ-SHIP-RV4"}'::jsonb))), 'Alex', true);
  assert (select not hidden and gone_since = v_past from cat_models where model_id = 'ZZ-RV-G'), format('load: a piece is held again: %s', res);
  pl := jsonb_build_object('built', 'cat t5',
    'models', (select jsonb_agg(jsonb_build_object('model_id', id, 'article', id, 'brand', 'Zz Rekey',
        'brand_raw', jsonb_build_array('Zz Rekey'), 'category', 'jewellery', 'retail_category', 'ring', 'model_name', 'Zz Rekey ring ' || id,
        'in_stock', false, 'qty_stock', 0, 'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
        'has_unconfirmed', false, 'metal_keys', '[]'::jsonb, 'stone_keys', '[]'::jsonb, 'size_keys', '[]'::jsonb, 'qty_transit', 0)) from unnest(array['ZZRV1', 'ZZ-RV-2', 'ZZRV2']) id),
    'variants', (select jsonb_agg(jsonb_build_object('variant_id', id || '-WG', 'model_id', id, 'colour_code', 'WG', 'in_stock', false, 'qty_stock', 0, 'qty_in', 0,
        'qty_sold', 0, 'arrival_years', '[]'::jsonb, 'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)) from unnest(array['ZZRV1', 'ZZ-RV-2', 'ZZRV2']) id),
    'pieces', '[]'::jsonb, 'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  res := cat_load(pl, 'cat t5 load');
  assert (select not hidden and gone_since is null and qty_transit = 1 from cat_models where model_id = 'ZZ-RV-G'), 'load: the design with a held piece is not gone any more';
  assert (select not hidden and gone_since is null from cat_models where model_id = 'ZZ-RV-N'), 'load: the shipment''s copy is shown';
  assert (select count(*) from cat_models where model_id in ('ZZ-RV-1', 'ZZ-RV-ONLY', 'ZZ-RV-3', 'ZZRV3', 'ZZ-RV-T') and hidden and gone_since = v_past) = 5,
         format('load: the designs nothing holds stay gone, with their first date: %s',
                (select jsonb_object_agg(model_id, jsonb_build_array(hidden, gone_since)) from cat_models where brand = 'Zz Rekey'));
  assert (select count(*) from cat_models where model_id in ('ZZRV1', 'ZZ-RV-2', 'ZZRV2') and not hidden and gone_since is null) = 3, 'load: the designs it brought are shown';
  assert (select count(*) from lock_open_objects()) = 0, 'still nothing open to the outside roles';
end $$;
select 'cat_t5 ok' as result;
rollback;
