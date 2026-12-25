-- Catalogue: Reserved and Marketing set there, and the filter's three states (20270120_cat_state_01_labels.sql).
-- Invented fixtures (brand "Zz Statebrand", references ZZ-ST-*, serials ZZ.ST.*). Rolled back, with the run of the
-- rollback file and of the migration again: nothing here commits.
\set QUIET on
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_state_01_labels_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270120_cat_state_01_labels.sql db/migrations/archive/20270120_cat_state_01_labels.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;
create function pg_temp.zz_p(p text) returns uuid language sql as $$ select piece_id from public.ops_pieces where serial = 'ZZ.ST.' || p $$;
create function pg_temp.zz_tags(p text) returns text language sql as $$
  select coalesce(string_agg(distinct t.v, ',' order by t.v), '') from public.cat_filter_candidates_v2 c, jsonb_array_elements_text(c.c->'availability') t(v)
   where c.model_id = p and t.v <> 'all' $$;
create function pg_temp.zz_req(p_action text, p_f jsonb, p_more jsonb default '{}') returns jsonb language sql as $$
  select public.cat_filter_v2(jsonb_build_object('action', p_action, 'filters', '{"category":null,"types":[],"brands":[],"collections":[],"availability":"all","materials":[],"stone_types":[],"stone_presence":null,"movements":[],"case_diameters_mm":[],"case_unspecified":false,"sizes":[],"genders":[],"price_min_uzs":null,"price_max_uzs":null,"q":"","incomplete":false}'::jsonb || p_f,
    'sort', 'brand', 'limit', 60, 'offset', 0) || p_more) $$;
create function pg_temp.zz_ids(p text) returns text language sql as $$
  select coalesce(string_agg(e->>'model_id', ',' order by e->>'model_id'), '') from jsonb_array_elements(pg_temp.zz_req('list', jsonb_build_object('brands', jsonb_build_array('Zz Statebrand'), 'availability', p))->'rows') e $$;
create function pg_temp.zz_avail(p jsonb) returns jsonb language sql as $$
  select jsonb_object_agg(o->>'value', (o->>'count')::int) from jsonb_array_elements(p->'facets') g, jsonb_array_elements(g->'options') o where g->>'key' = 'availability' $$;
-- the message a change is refused with, or 'done'
create function pg_temp.zz_set(p text, p_from text, p_to text, p_actor text, p_note text default null, p_client text default null, p_until date default null, p_since timestamptz default null) returns text language plpgsql as $$
begin
  perform public.cat_set_piece_state(pg_temp.zz_p(p), p_from, p_to, p_actor, p_note, p_client, p_until,
    coalesce(p_since, (select state_since from public.ops_pieces where serial = 'ZZ.ST.' || p))); return 'done';
exception when raise_exception then return sqlerrm; end $$;

do $$
declare b constant jsonb := '{"brands":["Zz Statebrand"]}'; today constant date := (now() at time zone 'Asia/Tashkent')::date; r record; f jsonb; k text;
begin
  -- ---- the right: off by default, in Access beside the Catalogue's own, and only with "See the Catalogue"
  assert (select column_default = 'false' and is_nullable = 'NO' from information_schema.columns where table_name = 'board_users' and column_name = 'can_reserve_pieces'), 'off by default';
  assert array_position(acc_right_keys(), 'can_reserve_pieces') = array_position(acc_right_keys(), 'can_manage_catalogue') + 1, 'its place in Access';
  insert into board_users(name, signin_hash, active, can_view_catalogue, can_reserve_pieces, can_manage_stock) values
    ('Zz Holder', 'zz-hash-st-1', true, true, true, false), ('Zz Looker', 'zz-hash-st-2', true, true, false, false), ('Zz Stock', 'zz-hash-st-3', true, true, false, true),
    ('Zz Blind', 'zz-hash-st-4', true, false, true, false), ('Zz Off', 'zz-hash-st-5', false, true, true, false);
  assert ops_has_right('Zz Holder', 'reserve_pieces') and ops_has_right('Zz Stock', 'reserve_pieces'), 'the right, or Manage stock';
  assert not ops_has_right('Zz Looker', 'reserve_pieces') and not ops_has_right('Zz Blind', 'reserve_pieces') and not ops_has_right('Zz Off', 'reserve_pieces') and not ops_has_right('Zz Nobody', 'reserve_pieces'), 'nobody else';
  assert not ops_has_right('Zz Holder', 'manage_stock'), 'it opens nothing of Inventory';
  assert not has_function_privilege('anon', 'public.cat_set_piece_state(uuid,text,text,text,text,text,date,timestamptz)', 'execute') and (select count(*) from lock_open_objects()) = 0, 'closed to the outside';

  -- ---- fixtures
  insert into crm_clients(client_id, record_type, name_colibri) values ('ZZ-ST-C1', 'client', 'Zz State Client');
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    select x, x, 'Zz Statebrand', 'jewellery', 'ring', false, 'Zz State ring ' || x from unnest(array['ZZ-ST-A', 'ZZ-ST-B', 'ZZ-ST-C', 'ZZ-ST-D']) x;
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) select model_id || '-WG', model_id, 'WG', false, 1 from cat_models where brand = 'Zz Statebrand';
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs)
    select 1, 'Zz Statebrand', 'ZZ.ST.' || s, m, m, m || '-WG', st, 5000000 from (values
      ('A1', 'ZZ-ST-A', 'in_stock'), ('A2', 'ZZ-ST-A', 'in_stock'), ('B1', 'ZZ-ST-B', 'in_stock'), ('C1', 'ZZ-ST-C', 'damaged'), ('C2', 'ZZ-ST-C', 'in_transit'), ('D1', 'ZZ-ST-D', 'sold')) x(s, m, st);

  -- ---- who may, and what is refused: nothing is written
  assert pg_temp.zz_set('A1', 'in_stock', 'reserved', 'Zz Looker') = 'Your account cannot reserve or lend pieces.', 'without the right';
  for r in select * from (values ('in_stock', 'damaged'), ('damaged', 'in_stock'), ('in_stock', 'sold'), ('in_transit', 'reserved'), ('reserved', 'booked_out'), ('in_stock', 'in_stock'), (null, 'reserved'), ('in_stock', null)) x(a, z) loop
    assert pg_temp.zz_set('C1', r.a, r.z, 'Zz Holder') = 'That change is not made in the Catalogue.', format('%s to %s', r.a, r.z);
  end loop;
  assert pg_temp.zz_set('D1', 'in_stock', 'reserved', 'Zz Holder') = 'The piece has changed meanwhile. Look again.', 'sold meanwhile';
  assert pg_temp.zz_set('NONE', 'in_stock', 'reserved', 'Zz Holder') = 'The piece was not found.', 'no such piece';
  assert pg_temp.zz_set('A1', 'in_stock', 'booked_out', 'Zz Holder', '  ') = 'Write who has it and why.', 'marketing needs its note';
  assert pg_temp.zz_set('A1', 'in_stock', 'reserved', 'Zz Holder', null, 'ZZ-NOPE') = 'No client with that reference.', 'an unknown client';
  assert pg_temp.zz_set('A1', 'in_stock', 'reserved', 'Zz Holder', null, null, today - 1) = 'The date is in the past.', 'a date gone by';
  assert (select count(*) from ops_piece_events e join ops_pieces p using (piece_id) where p.brand = 'Zz Statebrand') = 0, 'refused: nothing written';

  -- ---- reserved, by two people at once, and back
  assert pg_temp.zz_set('A1', 'in_stock', 'reserved', 'Zz Holder', ' Zz note ', ' zz-st-c1 ', today) = 'done', 'reserved until today';
  assert (select state = 'reserved' and hold_client_id = 'ZZ-ST-C1' and hold_until = today and state_note = 'Zz note' from ops_pieces where serial = 'ZZ.ST.A1'), 'what is kept';
  assert pg_temp.zz_set('A1', 'in_stock', 'booked_out', 'Zz Stock', 'Zz shoot') = 'The piece has changed meanwhile. Look again.', 'the second person is told';
  assert (select from_state = 'in_stock' and to_state = 'reserved' and reason = 'reserved' and actor = 'Zz Holder' from ops_piece_events where piece_id = pg_temp.zz_p('A1')), 'the history names who';
  assert pg_temp.zz_set('B1', 'in_stock', 'booked_out', 'Zz Stock', 'Zz shoot', 'ZZ-ST-C1', today + 5) = 'done', 'Manage stock does it too';
  assert (select state = 'booked_out' and hold_client_id is null and hold_until = today + 5 from ops_pieces where serial = 'ZZ.ST.B1'), 'marketing keeps no client';

  -- released and reserved again for somebody else since the page was read: the same state, another hold
  assert pg_temp.zz_set('A1', 'reserved', 'in_stock', 'Zz Holder', null, null, null, now() - interval '1 hour') = 'The piece has changed meanwhile. Look again.', 'another hold than the one seen';
  assert (select hold_client_id = 'ZZ-ST-C1' and state_note = 'Zz note' from ops_pieces where serial = 'ZZ.ST.A1'), 'and it stands';
  begin perform cat_set_piece_state(pg_temp.zz_p('A1'), 'reserved', 'in_stock', 'Zz Holder'); assert false, 'a caller must say since when'; exception when raise_exception then assert sqlerrm = 'The piece has changed meanwhile. Look again.'; end;

  -- ---- the tags: each state, whatever else of the design can be had; "held" as before
  perform cat_refresh_if_dirty();
  assert pg_temp.zz_tags('ZZ-ST-A') = 'boutique,reserved', format('one in stock, one reserved: %s', pg_temp.zz_tags('ZZ-ST-A'));
  assert pg_temp.zz_tags('ZZ-ST-B') = 'held,marketing' and pg_temp.zz_tags('ZZ-ST-C') = 'damaged,transit' and pg_temp.zz_tags('ZZ-ST-D') = 'out', 'the others';
  assert pg_temp.zz_ids('reserved') = 'ZZ-ST-A' and pg_temp.zz_ids('marketing') = 'ZZ-ST-B' and pg_temp.zz_ids('damaged') = 'ZZ-ST-C' and pg_temp.zz_ids('boutique') = 'ZZ-ST-A' and pg_temp.zz_ids('held') = 'ZZ-ST-B', 'the lists';
  -- ---- a label with a size and a price: they are the labelled piece's own, and no other list moves
  update ops_pieces set size = '52' where serial = 'ZZ.ST.A2';
  update ops_pieces set size = '54', price_uzs = 9000000 where serial = 'ZZ.ST.A1';
  perform cat_refresh_if_dirty();
  for r in select * from (values ('reserved', '54', 0, 'ZZ-ST-A'), ('reserved', '52', 0, ''), ('boutique', '52', 0, 'ZZ-ST-A'), ('boutique', '54', 0, ''), ('all', '54', 0, ''), ('all', '52', 0, 'ZZ-ST-A'),
      ('reserved', null, 8000000, 'ZZ-ST-A'), ('reserved', null, 9500000, ''), ('all', null, 8000000, ''), ('boutique', null, 8000000, '')) x(av, sz, pmin, want) loop
    assert (select coalesce(string_agg(e->>'model_id', ','), '') from jsonb_array_elements(pg_temp.zz_req('list', jsonb_build_object('brands', jsonb_build_array('Zz Statebrand'), 'availability', r.av,
        'sizes', coalesce((select jsonb_agg(size_key) from cat_size_options where size_meta->>'value' = r.sz and size_meta->>'product_type' = 'ring'), '[]'), 'price_min_uzs', nullif(r.pmin, 0)))->'rows') e) = r.want,
      format('%s, size %s, from %s', r.av, r.sz, r.pmin);
  end loop;
  assert (select bool_and(serial is null) and count(*) = 3 from cat_filter_candidates_v2 where origin = 'label' and model_id like 'ZZ-ST-%'), 'a row each, without its serial';
  assert (select (e->>'price_min_uzs')::bigint = 5000000 and (e->>'price_max_uzs')::bigint = 5000000 from jsonb_array_elements(pg_temp.zz_req('list', '{"brands":["Zz Statebrand"],"q":"ZZ-ST-A"}')->'rows') e), 'the price of the design in a plain list';
  -- ---- who is told: the three to piece_states, "held" to held_reasons alone; the ready answer and the counted one alike
  foreach k in array array['{}', '{"brands":["Zz Statebrand"]}'] loop
    f := pg_temp.zz_avail(pg_temp.zz_req('facets', k::jsonb));
    assert not f ?| array['held', 'reserved', 'marketing', 'damaged'], format('not asked: %s', f);
    f := pg_temp.zz_avail(pg_temp.zz_req('facets', k::jsonb, '{"held_reasons":true}'));
    assert f ? 'held' and not f ?| array['reserved', 'marketing', 'damaged'], format('the page of before: %s', f);
    f := pg_temp.zz_avail(pg_temp.zz_req('facets', k::jsonb, '{"held_reasons":true,"piece_states":true}'));
    assert f ?& array['reserved', 'marketing', 'damaged'] and not f ? 'held', format('the new page: %s', f);
  end loop;
  assert f = '{"all":4,"boutique":1,"transit":1,"out":1,"reserved":1,"marketing":1,"damaged":1}', format('the counts: %s', f);

  -- ---- back in stock: the hold is empty again and the tags follow
  assert pg_temp.zz_set('A1', 'reserved', 'in_stock', 'Zz Holder') = 'done' and pg_temp.zz_set('B1', 'booked_out', 'in_stock', 'Zz Holder') = 'done', 'back';
  assert (select bool_and(state = 'in_stock' and hold_client_id is null and hold_until is null and state_note is null) from ops_pieces where serial in ('ZZ.ST.A1', 'ZZ.ST.B1')), 'nothing left of the hold';
  perform cat_refresh_if_dirty();
  assert pg_temp.zz_tags('ZZ-ST-A') = 'boutique' and pg_temp.zz_tags('ZZ-ST-B') = 'boutique', 'the tags follow';
end $$;

-- ---- the step again, the undo twice, the step once more
create temp table zz_fns on commit drop as select p.oid::regprocedure::text n, md5(p.prosrc) h, p.proacl::text a from pg_proc p where p.pronamespace = 'public'::regnamespace;
:migration_body
;
do $$ begin assert (select can_reserve_pieces from board_users where name = 'Zz Holder'), 'the step again keeps a right that was given'; end $$;
:rollback_body
;
:rollback_body
;
do $$
begin
  assert to_regprocedure('public.cat_set_piece_state(uuid,text,text,text,text,text,date,timestamptz)') is null and not 'can_reserve_pieces' = any (acc_right_keys()), 'undo: the function and the right are gone';
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text where p.pronamespace = 'public'::regnamespace and z.h <> md5(p.prosrc)) = 4, 'undo: four texts of before';
  assert cat_refresh_if_dirty() and pg_temp.zz_tags('ZZ-ST-C') = 'transit', 'undo: the tags of before';
end $$;
:migration_body
;
do $$
begin
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text and z.h = md5(p.prosrc) and z.a is not distinct from p.proacl::text where p.pronamespace = 'public'::regnamespace) = (select count(*) from zz_fns), 'the step after an undo: the same functions';
  assert not exists (select 1 from board_users where can_reserve_pieces) and cat_refresh_if_dirty() and pg_temp.zz_tags('ZZ-ST-C') = 'damaged,transit' and (select count(*) from lock_open_objects()) = 0, 'and nobody has the right';
end $$;
\set QUIET off
select 'cat_t12 ok' as result;
rollback;
