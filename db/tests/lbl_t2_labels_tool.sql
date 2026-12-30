-- Labels, part 2 (20270130_lbl_02_labels_tool.sql): the right "Print tags", the tool's entry in the list of tools, the
-- record of prints (lbl_prints) and the five functions the Labels page will ask through its service.
--   1. the undo, the step, the step again            5. the list and its filters (lbl_list)
--   2. the right, in Access and on the home page     6. the record of a print (lbl_record)
--   3. who is refused (lbl_me)                        7. the locks, and the table's own rules
--   4. what the page gets when it opens (lbl_start)   8. the step again after use, the undo after use, the step once more
-- Invented fixtures (people "Zz Lbl ...", brands "Zz Lbl Alpha", "Zz Lbl Beta" and "Zz Lbl Many", designs ZZ-LBL-A and
-- ZZ-LBL-B, serials ZZ.LBL.*, receipts of the supplier "Zz Lbl Supplier", days in 2030). Rolled back: nothing here commits.
-- Run: db/dev/run_sql_tests.sh lbl_t2   (the local test database must be up: db/dev/local_db.sh start)
\set QUIET on
-- the rollback file without its own "begin;", "commit;" and notify, and the migration as the paste holds it (its
-- include lines replaced by the function files), so that both run inside this test's transaction
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/lbl_02_labels_tool_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270130_lbl_02_labels_tool.sql db/migrations/archive/20270130_lbl_02_labels_tool.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- the structure check (db/checks/drift.sql, its one query without the last ";")
\set drift_q `sed -E '$ s/;[[:space:]]*$//' db/checks/drift.sql`
begin;
set local client_min_messages = warning;
select set_config('zz.drift_q', :'drift_q', true) as a \gset zz_

-- ---- helpers
-- the answer of db/checks/drift.sql now, as "column=value" pairs in the order of the column names
create function pg_temp.zz_drift() returns text language plpgsql as $$
declare v text;
begin
  execute 'select string_agg(e.key || ''='' || e.value, '' '' order by e.key) from (select to_jsonb(d) j from ('
          || current_setting('zz.drift_q') || ') d) x, jsonb_each_text(x.j) e' into v;
  return v;
end $$;
-- every row of the list of tools, as one text
create function pg_temp.zz_tools() returns text language sql as $$
  select string_agg(t::text, E'\n' order by t.id) from public.app_tools t
$$;
-- what a statement says when it is refused; 'it ran' when it is not (what it did then stays)
create function pg_temp.zz_says(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'it ran';
exception when others then return sqlerrm;
end $$;
-- a fixture piece by the end of its serial, and what the page sends for it: the piece, its code, today's price
create function pg_temp.zz_id(p_serial text) returns uuid language sql as $$
  select o.piece_id from public.ops_pieces o where o.serial = 'ZZ.LBL.' || p_serial
$$;
create function pg_temp.zz_sent(p_serial text) returns jsonb language sql as $$
  select jsonb_build_object('piece_id', o.piece_id, 'tag_code', o.tag_code, 'price_uzs', o.price_uzs)
    from public.ops_pieces o where o.serial = 'ZZ.LBL.' || p_serial
$$;
-- the serials of a list of pieces, in the list's order, without their common start
create function pg_temp.zz_serials(p jsonb) returns text language sql as $$
  select coalesce(string_agg(replace(x.e->>'serial', 'ZZ.LBL.', ''), ' ' order by x.n), '') from jsonb_array_elements(p) with ordinality x(e, n)
$$;
-- one piece of a list, by the end of its serial
create function pg_temp.zz_piece(p jsonb, p_serial text) returns jsonb language sql as $$
  select x.e from jsonb_array_elements(p) x(e) where x.e->>'serial' = 'ZZ.LBL.' || p_serial
$$;

-- ======================================================================================================
-- 1. the undo, the step, the step again
-- ======================================================================================================
select set_config('zz.drift_built', pg_temp.zz_drift(), true) as a, set_config('zz.tools_built', pg_temp.zz_tools(), true) as b \gset zz_
:rollback_body
;
:rollback_body
;
do $$
begin
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_print_tags'), 'undo: the column is gone';
  assert to_regclass('public.lbl_prints') is null and to_regclass('public.lbl_prints_print_id_seq') is null and to_regclass('public.lbl_prints_piece_at') is null,
         'undo: the table is gone, with its sequence and its index';
  assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lbl_me', 'lbl_rows', 'lbl_start', 'lbl_list', 'lbl_record')),
         'undo: the five functions are gone';
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lbl_tag_code_make', 'lbl_tag_code_ok', 'lbl_tag_code_trg')) = 3,
         'undo: the tag code''s own functions (part 1) stay';
  assert not exists (select 1 from app_tools where id = 'labels') and tool_id('labels') is null, 'undo: no Labels entry';
  assert (select "position" from app_tools where id = 'access') = 7, 'undo: Access is back at position 7';
  assert jsonb_array_length(hub_registry()) = 7 and hub_registry()->6->>'id' = 'access', 'undo: seven tools, Access last: ' || hub_registry()::text;
  assert acc_right_keys() = array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue', 'can_reserve_pieces', 'can_ask_assistant',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance', 'can_edit_performance', 'can_view_manager_kpis', 'can_view_my_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins'], 'undo: the rights Access manages are those of before: ' || array_to_string(acc_right_keys(), ',');
  assert (select count(*) from lock_open_objects()) = 0, 'undo: nothing open';
end $$;

-- the step
:migration_body
;
do $$
declare r jsonb := hub_registry();
begin
  assert (select data_type = 'boolean' and column_default = 'false' and is_nullable = 'NO' from information_schema.columns
           where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_print_tags'), 'the step: the column, false by default and never empty';
  assert not exists (select 1 from board_users where can_print_tags), 'the step gives the right to nobody';
  assert to_regclass('public.lbl_prints') is not null, 'the step: the table';
  assert (select string_agg(column_name || ' ' || data_type || ' ' || is_nullable, ', ' order by ordinal_position) from information_schema.columns
           where table_schema = 'public' and table_name = 'lbl_prints')
         = 'print_id bigint NO, batch_id uuid NO, piece_id uuid NO, store_id smallint NO, tag_code text NO, layout text NO, price_uzs bigint YES, '
           || 'reprint boolean NO, printed_by text NO, printed_at timestamp with time zone NO', 'the step: the table''s columns';
  assert (select is_identity = 'YES' from information_schema.columns where table_schema = 'public' and table_name = 'lbl_prints' and column_name = 'print_id')
     and (select column_default = 'now()' from information_schema.columns where table_schema = 'public' and table_name = 'lbl_prints' and column_name = 'printed_at'),
         'the step: the number is given by the table, the moment too';
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('lbl_me', 'lbl_rows', 'lbl_start', 'lbl_list', 'lbl_record')) = 5,
         'the step: the five functions';
  assert (select "position" = 7 and aliases = '{}' and open_rights = '{can_print_tags}' and no_right = 'grey' and active from app_tools where id = 'labels'),
         'the step: the Labels entry, opened by the new right';
  assert (select "position" from app_tools where id = 'access') = 8, 'the step: Access moved to position 8';
  assert jsonb_array_length(r) = 8 and r->6->>'id' = 'labels' and r->7->>'id' = 'access', 'the step: Labels seventh, Access eighth: ' || r::text;
  assert pg_temp.zz_drift() = current_setting('zz.drift_built'),
         format(E'the step after the undo: the structure is the built database''s:\n%s\nand not\n%s', pg_temp.zz_drift(), current_setting('zz.drift_built'));
  assert pg_temp.zz_tools() = current_setting('zz.tools_built'), 'the step after the undo: the list of tools is the built database''s';
  assert (select count(*) from lock_open_objects()) = 0, 'the step: nothing open';
end $$;

-- the step again: nothing changes
:migration_body
;
do $$
begin
  assert pg_temp.zz_drift() = current_setting('zz.drift_built'), 'run again: the same structure';
  assert pg_temp.zz_tools() = current_setting('zz.tools_built'), 'run again: the same list of tools';
  assert (select count(*) from app_tools where id in ('labels', 'access')) = 2 and (select count(*) from app_tools) = 8, 'run again: one Labels entry, eight tools';
  assert not exists (select 1 from board_users where can_print_tags), 'run again: still given to nobody';
  assert (select count(*) from lock_open_objects()) = 0, 'run again: nothing open';
end $$;

-- ======================================================================================================
-- 2. the right, in Access and on the home page
-- ======================================================================================================
do $$
declare v_id uuid; j jsonb; r jsonb := hub_registry();
begin
  insert into board_users(name, signin_hash, active) values ('Zz Lbl Printer', 'zz-hash-lbl2-1', true), ('Zz Lbl None', 'zz-hash-lbl2-2', true);
  insert into board_users(name, signin_hash, active, can_manage_access) values ('Zz Lbl Admin', 'zz-hash-lbl2-3', true, true);
  select id into v_id from board_users where name = 'Zz Lbl Printer';

  assert array_position(acc_right_keys(), 'can_print_tags') = array_position(acc_right_keys(), 'can_manage_access') - 1
     and array_position(acc_right_keys(), 'can_print_tags') = array_position(acc_right_keys(), 'can_view_email_suggestions') + 1
     and cardinality(acc_right_keys()) = 29, 'its place in Access: directly before "Manage access": ' || array_to_string(acc_right_keys(), ',');

  -- a new person does not have it; Access gives it and takes it, at once, and writes both down
  assert not (hub_tools('Zz Lbl Printer')->>'labels')::boolean, 'a new person: Labels is closed';
  j := acc_set_right('Zz Lbl Admin', v_id, 'can_print_tags', true);
  assert (j->'rights'->>'can_print_tags')::boolean and (select can_print_tags from board_users where id = v_id), 'Access gives it: ' || j::text;
  assert (hub_tools('Zz Lbl Printer')->>'labels')::boolean, 'given: Labels opens';
  assert not (hub_tools('Zz Lbl None')->>'labels')::boolean and not (hub_tools('Zz Lbl Admin')->>'labels')::boolean,
         'Labels opens only for the person who has the right, not for an administrator without it';
  j := acc_set_right('Zz Lbl Admin', v_id, 'can_print_tags', false);
  assert not (j->'rights'->>'can_print_tags')::boolean and not (hub_tools('Zz Lbl Printer')->>'labels')::boolean, 'Access takes it: Labels is closed again';
  assert (select string_agg(old_value || '>' || new_value, ' ' order by log_id) from acc_log where person_id = v_id and action = 'right' and field = 'can_print_tags')
         = 'false>true true>false', 'both are in the history';

  -- the entry as the pages get it
  assert r->6 = '{"id":"labels","aliases":[],"name":{"en":"Label Printing","ru":"Печать бирок"},"short":{"en":"Labels","ru":"Бирки"},
                  "desc":{"en":"Print the tag with its QR code for any piece, one by one or a whole arrival.","ru":"Напечатать бирку с QR-кодом: по одной или на всю поставку."},
                  "art":"labels.webp","no_right":"grey"}'::jsonb, 'the Labels entry, word for word: ' || (r->6)::text;
  assert tool_id('labels') = 'labels', 'labels is a tool';
  assert hub_open('Zz Lbl None', 'labels') is false, 'opening it without the right: no';
end $$;

-- ======================================================================================================
-- 3. who is refused
-- ======================================================================================================
do $$
declare t text; f text; v_no constant text := 'This account does not have access to Labels.';
begin
  update board_users set can_print_tags = true where name = 'Zz Lbl Printer';
  insert into board_users(name, signin_hash, active, can_print_tags) values ('Zz Lbl Second', 'zz-hash-lbl2-4', true, true), ('Zz Lbl Gone', 'zz-hash-lbl2-5', false, true);

  assert lbl_me('Zz Lbl Printer') = '{"name":"Zz Lbl Printer"}'::jsonb, 'with the right: ' || lbl_me('Zz Lbl Printer')::text;
  -- no right; switched off with the right; an administrator without it; nobody we know
  foreach t in array array['Zz Lbl None', 'Zz Lbl Gone', 'Zz Lbl Admin', 'Zz Lbl Nobody'] loop
    foreach f in array array[
      format('select lbl_me(%L)', t),
      format('select lbl_start(%L)', t),
      format('select lbl_list(%L, %L)', t, '{"which":"all"}'),
      format('select lbl_list(%L, %L)', t, '{"pieces":["00000000-0000-4000-8000-000000000001"]}'),
      format('select lbl_list(%L, %L)', t, '{"pieces":"zz"}'),
      format('select lbl_record(%L, gen_random_uuid(), %L, %L)', t, 'tag_58x31', '[]'),
      format('select lbl_record(%L, gen_random_uuid(), %L, %L)', t, 'no_such_layout', '[]')] loop
      assert pg_temp.zz_says(f) = v_no, format('%s: %s', f, pg_temp.zz_says(f));
    end loop;
  end loop;
  assert pg_temp.zz_says('select lbl_me(null)') = v_no and pg_temp.zz_says('select lbl_start(null)') = v_no, 'no name at all: refused';
  -- the right taken while the page is open: the next call is refused
  assert pg_temp.zz_says($q$select lbl_start('Zz Lbl Second')$q$) = 'it ran', 'with the right: answered';
  update board_users set can_print_tags = false where name = 'Zz Lbl Second';
  assert pg_temp.zz_says($q$select lbl_start('Zz Lbl Second')$q$) = v_no and pg_temp.zz_says($q$select lbl_list('Zz Lbl Second', '{}')$q$) = v_no, 'the right taken: refused at once';
  update board_users set can_print_tags = true where name = 'Zz Lbl Second';
end $$;

-- ======================================================================================================
-- 4. what the page gets when it opens (lbl_start)
-- ======================================================================================================
-- what is in store before the fixtures (nothing on a freshly built database): the counts are compared with these
select set_config('zz.counts_before', (lbl_start('Zz Lbl Printer')->'counts')::text, true) as a \gset zz_
do $$
declare v_r1 bigint; v_r2 bigint; v_r3 bigint;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, name_ru, metal_keys) values
    ('ZZ-LBL-A', 'ZZ-LBL-A', 'Zz Lbl Alpha', 'jewellery', 'ring', false, 'Zz Alpha ring', 'Зз Альфа кольцо', '{white_gold}'),
    ('ZZ-LBL-B', 'ZZ-LBL-B', 'Zz Lbl Beta', 'watch', 'watch', false, 'Zz Beta watch', null, '{}');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-LBL-A-WG', 'ZZ-LBL-A', 'WG', false, 1);
  insert into cat_attributes(variant_id, key, value, value_num, flag) values
    ('ZZ-LBL-A-WG', 'total_stone_carat', '0.45', 0.45, 'confirmed'), ('ZZ-LBL-A-WG', 'zz_other_key', '9', 9, 'confirmed');
  -- three receipts: with an arrival date (and an earlier invoice date), with an invoice date only, with neither
  insert into ops_receipts(supplier, invoice_no, invoice_date, arrival_date) values ('Zz Lbl Supplier', 'ZZ-LBL-INV-1', date '2030-03-01', date '2030-03-10') returning receipt_id into v_r1;
  insert into ops_receipts(supplier, invoice_no, invoice_date) values ('Zz Lbl Supplier', 'ZZ-LBL-INV-2', date '2030-02-05') returning receipt_id into v_r2;
  insert into ops_receipts(supplier, invoice_no) values ('Zz Lbl Supplier', 'ZZ-LBL-INV-3') returning receipt_id into v_r3;

  -- in store, one in each of the four states and a few more; the arrival date of each is in the last two columns
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs, barcode, size, receipt_id, arrived_on) values
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.A0', 'ZZ-LBL-Z', 'ZZ-LBL-A', null,          'in_stock',   500000,    null,            null, v_r1, null),
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.A1', null,       'ZZ-LBL-A', 'ZZ-LBL-A-WG', 'in_stock',   115171875, '9900000000011', '17', v_r1, date '2030-01-01'),
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.A2', 'ZZ-LBL-A', 'ZZ-LBL-A', null,          'reserved',   2000000,   null,            null, v_r1, null),
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.A3', 'ZZ-LBL-A', 'ZZ-LBL-A', null,          'booked_out', 2000000,   null,            null, v_r2, date '2030-01-01'),
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.A4', 'ZZ-LBL-A', 'ZZ-LBL-A', null,          'damaged',    3000000,   null,            null, v_r3, date '2030-01-20'),
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.A5', 'ZZ-LBL-A', 'ZZ-LBL-A', null,          'in_stock',   null,      null,            null, null, null),
    (1, 'Zz Lbl Beta',  'ZZ.LBL.B1', null,       'ZZ-LBL-B', null,          'in_stock',   7000000,   null,            null, null, date '2030-03-10'),
    (1, 'Zz Lbl Beta',  'ZZ.LBL.B_2', 'ZZ-LBL-B-OWN', null,  null,          'in_stock',   null,      null,            null, null, null);
  -- not in store: one on its way (it has no code) and one sold (it keeps the code of its time in store)
  insert into ops_pieces(store_id, brand, serial, article, model_id, state, price_uzs, receipt_id) values
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.TRANSIT', 'ZZ-LBL-A', 'ZZ-LBL-A', 'in_transit', 2000000, v_r1),
    (1, 'Zz Lbl Alpha', 'ZZ.LBL.SOLD',    'ZZ-LBL-A', 'ZZ-LBL-A', 'in_stock',   2000000, v_r1);
  update ops_pieces set state = 'sold', state_since = now() where serial = 'ZZ.LBL.SOLD';
  assert (select tag_code is null from ops_pieces where serial = 'ZZ.LBL.TRANSIT') and (select lbl_tag_code_ok(tag_code) from ops_pieces where serial = 'ZZ.LBL.SOLD'),
         'setup: on its way without a code, sold with its code';
  assert (select count(*) = 8 and bool_and(lbl_tag_code_ok(tag_code)) from ops_pieces where brand like 'Zz Lbl %' and state in ('in_stock', 'reserved', 'booked_out', 'damaged')),
         'setup: eight pieces in store, a code each';
end $$;
do $$
declare s jsonb := lbl_start('Zz Lbl Printer'); c0 jsonb := current_setting('zz.counts_before')::jsonb; mine jsonb;
begin
  assert (select array_agg(k order by k) from jsonb_object_keys(s) k) = array['arrivals', 'brands', 'counts', 'me'], 'the answer''s keys: ' || s::text;
  assert s->'me' = '{"name":"Zz Lbl Printer"}'::jsonb, 'who asks: ' || (s->'me')::text;
  -- the four states in store are counted; the piece on its way and the sold one are not
  assert (select array_agg(k order by k) from jsonb_object_keys(s->'counts') k) = array['in_store', 'no_tag', 'price_changed'], 'the counts'' keys';
  assert (s->'counts'->>'in_store')::int = (c0->>'in_store')::int + 8 and (s->'counts'->>'no_tag')::int = (c0->>'no_tag')::int + 8
     and (s->'counts'->>'price_changed')::int = (c0->>'price_changed')::int, format('eight more in store, none with a tag: %s after %s', s->'counts', c0);
  -- the brands, by name, with how many pieces and how many without a tag
  select jsonb_agg(b order by n) into mine from jsonb_array_elements(s->'brands') with ordinality x(b, n) where b->>'brand' like 'Zz Lbl %';
  assert mine = '[{"brand":"Zz Lbl Alpha","n":6,"no_tag":6},{"brand":"Zz Lbl Beta","n":2,"no_tag":2}]'::jsonb, 'the brands: ' || mine::text;
  -- the arrivals, newest first, no date last. The date: the receipt's arrival date (A0, A1, A2: not its invoice date and
  -- not the piece's own), else its invoice date (A3: not the piece's own), else the piece's own (A4, B1), else none (A5, B_2)
  select jsonb_agg(a order by n) into mine from jsonb_array_elements(s->'arrivals') with ordinality x(a, n) where a->>'brand' like 'Zz Lbl %';
  assert mine = '[{"key":"Zz Lbl Alpha|2030-03-10","brand":"Zz Lbl Alpha","arrived":"2030-03-10","n":3,"no_tag":3},
                  {"key":"Zz Lbl Beta|2030-03-10","brand":"Zz Lbl Beta","arrived":"2030-03-10","n":1,"no_tag":1},
                  {"key":"Zz Lbl Alpha|2030-02-05","brand":"Zz Lbl Alpha","arrived":"2030-02-05","n":1,"no_tag":1},
                  {"key":"Zz Lbl Alpha|2030-01-20","brand":"Zz Lbl Alpha","arrived":"2030-01-20","n":1,"no_tag":1},
                  {"key":"Zz Lbl Alpha|","brand":"Zz Lbl Alpha","arrived":null,"n":1,"no_tag":1},
                  {"key":"Zz Lbl Beta|","brand":"Zz Lbl Beta","arrived":null,"n":1,"no_tag":1}]'::jsonb, 'the arrivals: ' || mine::text;
  -- the date is the one Inventory shows, for every piece
  assert not exists (select 1 from lbl_rows() r where r.arrived is distinct from stk_piece_arrived(r.piece_id)), 'the arrival date is Inventory''s';
  assert (select count(*) from lbl_rows() r where r.brand like 'Zz Lbl %') = 8
     and not exists (select 1 from lbl_rows() r where r.serial in ('ZZ.LBL.TRANSIT', 'ZZ.LBL.SOLD')), 'the rows behind it: in store only';
end $$;

-- ======================================================================================================
-- 5. the list and its filters (lbl_list)
-- ======================================================================================================
-- prints written straight into the record, to have every state of a tag: A1 printed twice, last at today's price (ok);
-- A2 printed twice, last at another price (price changed); A4 printed with no price though it has one (price changed);
-- A5 printed with no price and has none (ok)
select set_config('zz.at', (now() - interval '1 day')::text, true) as a \gset zz_
insert into lbl_prints(batch_id, piece_id, store_id, tag_code, layout, price_uzs, reprint, printed_by, printed_at)
select gen_random_uuid(), o.piece_id, o.store_id, o.tag_code, v.layout, v.price, v.reprint, v.who, v.at
  from (values ('ZZ.LBL.A1', 'tag_58x31',      1::bigint,          false, 'Zz Lbl Printer', now() - interval '2 days'),
               ('ZZ.LBL.A1', 'dumbbell_56x13', 115171875::bigint,  true,  'Zz Lbl Second',  current_setting('zz.at')::timestamptz),
               ('ZZ.LBL.A2', 'tag_58x31',      2000000::bigint,    false, 'Zz Lbl Printer', now() - interval '2 days'),
               ('ZZ.LBL.A2', 'tag_58x31',      1999999::bigint,    true,  'Zz Lbl Printer', now() - interval '1 day'),
               ('ZZ.LBL.A4', 'tag_58x31',      null::bigint,       false, 'Zz Lbl Printer', now() - interval '1 day'),
               ('ZZ.LBL.A5', 'tag_58x31',      null::bigint,       false, 'Zz Lbl Printer', now() - interval '1 day')) v(serial, layout, price, reprint, who, at)
  join ops_pieces o on o.serial = v.serial;
do $$
declare
  l jsonb; a jsonb; v_code text := (select tag_code from ops_pieces where serial = 'ZZ.LBL.A1');
  v_all constant text := 'A1 A2 A0 A3 A4 A5 B1 B_2';
  -- the list for a filter, as "total: serials"
  -- (only the fixtures' brands are looked at, so that pieces of another test's making could not disturb it)
begin
  -- each "which": without a tag is the start, also for no filter at all and for a word that is none of the three
  l := lbl_list('Zz Lbl Printer', '{"which":"all"}');
  assert (select array_agg(k order by k) from jsonb_object_keys(l) k) = array['pieces', 'total'], 'the answer''s keys: ' || l::text;
  assert pg_temp.zz_serials(l->'pieces') = v_all and (l->>'total')::int = 8,
         'all in store, by brand, arrival (newest first, none last), article, serial: ' || pg_temp.zz_serials(l->'pieces');
  assert (select string_agg(e->>'tag', ' ' order by n) from jsonb_array_elements(l->'pieces') with ordinality x(e, n)) = 'ok price_changed none none price_changed ok none none',
         'the state of each tag: ' || (select string_agg(e->>'tag', ' ' order by n) from jsonb_array_elements(l->'pieces') with ordinality x(e, n));
  foreach a in array array['{"which":"no_tag"}'::jsonb, '{}'::jsonb, null::jsonb, '{"which":null}'::jsonb, '{"which":""}'::jsonb, '{"which":"zz"}'::jsonb, '[]'::jsonb] loop
    l := lbl_list('Zz Lbl Printer', a);
    assert pg_temp.zz_serials(l->'pieces') = 'A0 A3 B1 B_2' and (l->>'total')::int = 4, format('no tag yet (%s): %s', a, pg_temp.zz_serials(l->'pieces'));
  end loop;
  l := lbl_list('Zz Lbl Printer', '{"which":"price_changed"}');
  assert pg_temp.zz_serials(l->'pieces') = 'A2 A4' and (l->>'total')::int = 2, 'price changed: ' || pg_temp.zz_serials(l->'pieces');

  -- the brand, the arrival (with a date and without), and the three together
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","brand":"Zz Lbl Beta"}')->'pieces') = 'B1 B_2', 'a brand';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","brand":"Zz Lbl"}') = '{"total":0,"pieces":[]}'::jsonb, 'a part of a brand is not a brand';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","arrival":"Zz Lbl Alpha|2030-03-10"}')->'pieces') = 'A1 A2 A0', 'an arrival with a date';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","arrival":"Zz Lbl Alpha|"}')->'pieces') = 'A5', 'an arrival without a date';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","arrival":"Zz Lbl Beta|"}')->'pieces') = 'B_2', 'the other brand''s pieces without a date';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","arrival":"|2030-03-10"}') = '{"total":0,"pieces":[]}'::jsonb, 'a date without its brand is no arrival';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"price_changed","brand":"Zz Lbl Alpha","arrival":"Zz Lbl Alpha|2030-03-10"}')->'pieces') = 'A2', 'which, brand and arrival together';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","brand":"Zz Lbl Beta","arrival":"Zz Lbl Alpha|2030-03-10"}') = '{"total":0,"pieces":[]}'::jsonb, 'a brand and another brand''s arrival: nothing';
  -- every brand and every arrival the page is given leads to its pieces
  assert not exists (select 1 from jsonb_array_elements(lbl_start('Zz Lbl Printer')->'arrivals') x(e)
                      where (lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'arrival', e->>'key'))->>'total')::int <> (e->>'n')::int
                         or (lbl_list('Zz Lbl Printer', jsonb_build_object('arrival', e->>'key'))->>'total')::int <> (e->>'no_tag')::int),
         'each arrival of lbl_start lists as many pieces as it says, and as many without a tag';
  assert not exists (select 1 from jsonb_array_elements(lbl_start('Zz Lbl Printer')->'brands') x(e)
                      where (lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'brand', e->>'brand'))->>'total')::int <> (e->>'n')::int
                         or (lbl_list('Zz Lbl Printer', jsonb_build_object('brand', e->>'brand'))->>'total')::int <> (e->>'no_tag')::int),
         'each brand of lbl_start lists as many pieces as it says, and as many without a tag';

  -- the search: a part of a serial in the other case; a part of an article (the piece's own, or its design's when the
  -- piece has none); the whole code, also typed in groups; the whole barcode; "%" and "_" are plain characters
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","q":"lbl.a3"}')->'pieces') = 'A3', 'a part of a serial, in small letters';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","q":"  LBL.A3 "}')->'pieces') = 'A3', 'spaces around it are not part of it';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","q":"lbl-z"}')->'pieces') = 'A0', 'a part of an article';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","q":"L-B"}')->'pieces') = 'B1 B_2', 'the design''s article where the piece has none, the piece''s own where it has';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'q', v_code))->'pieces') = 'A1', 'the whole code';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'q', ' ' || substr(v_code, 1, 4) || ' ' || substr(v_code, 5, 4) || ' ' || substr(v_code, 9, 4)))->'pieces') = 'A1',
         'the code typed in groups of four';
  assert lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'q', substr(v_code, 1, 11))) = '{"total":0,"pieces":[]}'::jsonb, 'eleven digits of a code find nothing';
  assert lbl_list('Zz Lbl Printer', jsonb_build_object('q', v_code)) = '{"total":0,"pieces":[]}'::jsonb, 'the search narrows what "which" shows: a code with a tag, among those without';
  assert lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'q', (select tag_code from ops_pieces where serial = 'ZZ.LBL.SOLD'))) = '{"total":0,"pieces":[]}'::jsonb,
         'the code of a sold piece: not in store, not listed';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","q":"123456789012"}') = '{"total":0,"pieces":[]}'::jsonb, 'twelve digits that are no piece''s code';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","q":"9900000000011"}')->'pieces') = 'A1', 'the whole barcode';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","q":"990000000001"}') = '{"total":0,"pieces":[]}'::jsonb
     and lbl_list('Zz Lbl Printer', '{"which":"all","q":"99000"}') = '{"total":0,"pieces":[]}'::jsonb, 'a part of a barcode finds nothing';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","q":"%"}') = '{"total":0,"pieces":[]}'::jsonb, '"%" matches nothing';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","q":"LBL_A"}') = '{"total":0,"pieces":[]}'::jsonb
     and lbl_list('Zz Lbl Printer', '{"which":"all","q":"_"}') ->> 'total' = '1', '"_" stands for itself, not for any character';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","q":"b_2"}')->'pieces') = 'B_2', 'a serial with "_" in it is found by it';
  assert lbl_list('Zz Lbl Printer', '{"which":"all","q":"transit"}') = '{"total":0,"pieces":[]}'::jsonb, 'a piece on its way is not listed';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"all","q":"   "}')->'pieces') = v_all, 'a search of spaces only is no search';

  -- by ids ("pieces"): exactly the named pieces that are in store, in the list's order whatever the order they are named
  -- in, of both brands and with every state of a tag (B1 none, A2 price changed, A1 ok); a piece named twice comes once
  a := jsonb_build_array(pg_temp.zz_id('B1'), pg_temp.zz_id('A2'), pg_temp.zz_id('A1'), pg_temp.zz_id('B1'));
  l := lbl_list('Zz Lbl Printer', jsonb_build_object('pieces', a));
  assert pg_temp.zz_serials(l->'pieces') = 'A1 A2 B1' and (l->>'total')::int = 3, 'by ids: ' || pg_temp.zz_serials(l->'pieces');
  assert (select string_agg(e->>'tag', ' ' order by n) from jsonb_array_elements(l->'pieces') with ordinality x(e, n)) = 'ok price_changed none', 'by ids: every state of a tag';
  assert (select array_agg(k order by k) from jsonb_object_keys(l) k) = array['pieces', 'total']
     and pg_temp.zz_piece(l->'pieces', 'A1') = pg_temp.zz_piece(lbl_list('Zz Lbl Printer', '{"which":"all"}')->'pieces', 'A1'), 'by ids: the same answer, a piece written the same way';
  -- the other keys are not looked at, each alone and all together, though each of them would leave these pieces out
  foreach l in array array['{"which":"price_changed"}'::jsonb, '{"which":"no_tag"}'::jsonb, '{"brand":"Zz Lbl Many"}'::jsonb, '{"arrival":"Zz Lbl Beta|"}'::jsonb, '{"q":"zz-no-such"}'::jsonb,
                           '{"q":"123456789012"}'::jsonb, '{"which":"no_tag","brand":"Zz Lbl Many","arrival":"Zz Lbl Beta|","q":"zz-no-such"}'::jsonb] loop
    assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', l || jsonb_build_object('pieces', a))->'pieces') = 'A1 A2 B1',
           format('by ids, with %s beside them: %s', l, pg_temp.zz_serials(lbl_list('Zz Lbl Printer', l || jsonb_build_object('pieces', a))->'pieces'));
  end loop;
  -- named, but not in store (sold, on its way) or not on file: not in the answer; the state is asked of today
  l := lbl_list('Zz Lbl Printer', jsonb_build_object('pieces', jsonb_build_array(pg_temp.zz_id('SOLD'), pg_temp.zz_id('A3'), pg_temp.zz_id('TRANSIT'), gen_random_uuid())));
  assert pg_temp.zz_serials(l->'pieces') = 'A3' and (l->>'total')::int = 1, 'by ids: a piece that is not in store is not given: ' || l::text;
  assert lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'pieces', jsonb_build_array(pg_temp.zz_id('SOLD')))) = '{"total":0,"pieces":[]}'::jsonb, 'by ids: only a sold one: nothing';
  -- an element that is no uuid in text is passed over, whatever it is; capitals are the same uuid
  l := lbl_list('Zz Lbl Printer', jsonb_build_object('pieces', jsonb_build_array('zz', '', 7, null, true, jsonb_build_array(pg_temp.zz_id('A2')), jsonb_build_object('piece_id', pg_temp.zz_id('A2')),
         pg_temp.zz_id('A2')::text || '0', ' ' || pg_temp.zz_id('A2')::text, upper(pg_temp.zz_id('A4')::text))));
  assert pg_temp.zz_serials(l->'pieces') = 'A4' and (l->>'total')::int = 1, 'by ids: what is no uuid is passed over: ' || pg_temp.zz_serials(l->'pieces');
  -- "pieces" that is no array, an empty one, and one with no uuid in it: no piece, never the whole list
  foreach a in array array['[]'::jsonb, 'null'::jsonb, '7'::jsonb, 'true'::jsonb, '{}'::jsonb, '""'::jsonb, to_jsonb(pg_temp.zz_id('A1')::text), jsonb_build_object('0', pg_temp.zz_id('A1')), '["zz", null]'::jsonb] loop
    l := lbl_list('Zz Lbl Printer', jsonb_build_object('which', 'all', 'pieces', a));
    assert l = '{"total":0,"pieces":[]}'::jsonb, format('"pieces" that names none (%s): %s', a, l->>'total');
  end loop;

  -- a piece, key by key: one with everything on it, and one with nothing but what the register needs
  l := lbl_list('Zz Lbl Printer', '{"which":"all"}');
  a := pg_temp.zz_piece(l->'pieces', 'A1');
  assert (select array_agg(k order by k) from jsonb_object_keys(a) k) = array['arrived', 'article', 'barcode', 'brand', 'carat', 'category', 'last', 'metal_keys', 'name_ru',
           'piece_id', 'price_uzs', 'prints', 'retail_category', 'serial', 'size', 'state', 'tag', 'tag_code'], 'the keys of a piece: ' || a::text;
  assert a = jsonb_build_object('piece_id', pg_temp.zz_id('A1'), 'tag_code', v_code, 'brand', 'Zz Lbl Alpha', 'article', 'ZZ-LBL-A', 'serial', 'ZZ.LBL.A1', 'size', '17',
           'state', 'in_stock', 'price_uzs', 115171875, 'barcode', '9900000000011', 'name_ru', 'Зз Альфа кольцо', 'category', 'jewellery', 'retail_category', 'ring',
           'metal_keys', '["white_gold"]'::jsonb, 'carat', 0.45, 'arrived', '2030-03-10', 'tag', 'ok', 'prints', 2,
           'last', jsonb_build_object('at', current_setting('zz.at')::timestamptz, 'by', 'Zz Lbl Second', 'layout', 'dumbbell_56x13', 'price_uzs', 115171875)),
         'a piece with everything on it (its newest print is the last): ' || a::text;
  a := pg_temp.zz_piece(l->'pieces', 'B_2');
  assert a = jsonb_build_object('piece_id', pg_temp.zz_id('B_2'), 'tag_code', (select tag_code from ops_pieces where serial = 'ZZ.LBL.B_2'), 'brand', 'Zz Lbl Beta',
           'article', 'ZZ-LBL-B-OWN', 'serial', 'ZZ.LBL.B_2', 'size', null, 'state', 'in_stock', 'price_uzs', null, 'barcode', null, 'name_ru', null, 'category', null,
           'retail_category', null, 'metal_keys', '[]'::jsonb, 'carat', null, 'arrived', null, 'tag', 'none', 'prints', 0, 'last', null),
         'a piece with no design, price, date or print: ' || a::text;
  a := pg_temp.zz_piece(l->'pieces', 'A2');
  assert a->>'state' = 'reserved' and a->>'tag' = 'price_changed' and (a->>'prints')::int = 2 and (a->'last'->>'price_uzs')::bigint = 1999999 and (a->>'price_uzs')::bigint = 2000000
     and a->'carat' = 'null'::jsonb, 'a piece whose newest print has another price (and no carats: its colour is not named): ' || a::text;
  assert (pg_temp.zz_piece(l->'pieces', 'A4')->'last'->'price_uzs') = 'null'::jsonb and pg_temp.zz_piece(l->'pieces', 'A4')->>'tag' = 'price_changed', 'printed without a price, has one now: changed';
  assert pg_temp.zz_piece(l->'pieces', 'A5')->>'tag' = 'ok' and pg_temp.zz_piece(l->'pieces', 'A5')->'price_uzs' = 'null'::jsonb, 'no price on the print and none today: not changed';
  assert pg_temp.zz_piece(l->'pieces', 'B1')->>'article' = 'ZZ-LBL-B' and pg_temp.zz_piece(l->'pieces', 'B1')->>'category' = 'watch', 'the design''s article and category';
end $$;
-- the prints of this part go: the record starts empty for the next
delete from lbl_prints where piece_id in (select piece_id from ops_pieces where brand like 'Zz Lbl %');

-- the carats, as the list gives them and lbl_rows reads them: the number on file; without one (an Inventory upload stores
-- the text only) the text, when it is a plain number, as the Catalogue reads it (cat_fold_row); else none. One piece
-- each, taken back after: the parts below count the pieces above
savepoint zz_carat;
insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
select 'ZZ-LBL-A-C' || i, 'ZZ-LBL-A', 'ZZC' || i, false, 10 + i from generate_series(1, 8) i;
insert into cat_attributes(variant_id, key, value, value_num, flag) values
  ('ZZ-LBL-A-C1', 'total_stone_carat', '0,45',              null, 'unconfirmed'),
  ('ZZ-LBL-A-C2', 'total_stone_carat', ' 1.20 ',            null, 'unconfirmed'),
  ('ZZ-LBL-A-C3', 'total_stone_carat', '2',                 null, 'unconfirmed'),
  ('ZZ-LBL-A-C4', 'total_stone_carat', '0.45 ct VS',        null, 'unconfirmed'),
  ('ZZ-LBL-A-C5', 'total_stone_carat', '',                  null, 'unconfirmed'),
  ('ZZ-LBL-A-C6', 'total_stone_carat', '0,45',              0.5,  'confirmed'),
  ('ZZ-LBL-A-C7', 'total_stone_carat', '0.45 ct VS',        0.45, 'confirmed'),
  -- a wide space, as a copied text can bring: a space to the pattern, but not to the reading of a number
  ('ZZ-LBL-A-C8', 'total_stone_carat', U&'\2003' || '0,30', null, 'unconfirmed');
insert into ops_pieces(store_id, brand, serial, model_id, variant_id, state, price_uzs)
select 1, 'Zz Lbl Carat', 'ZZ.LBL.C' || i, 'ZZ-LBL-A', 'ZZ-LBL-A-C' || i, 'in_stock', 1000000 from generate_series(1, 8) i;
do $$
declare
  v_want constant text := 'C1 0.45, C2 1.2, C3 2, C4 none, C5 none, C6 0.5, C7 0.45, C8 0.3'; v_list text; v_rows text;
begin
  select string_agg(replace(e->>'serial', 'ZZ.LBL.', '') || ' ' || coalesce(trim_scale((e->>'carat')::numeric)::text, 'none'), ', ' order by e->>'serial')
    into v_list from jsonb_array_elements(lbl_list('Zz Lbl Printer', '{"which":"all","brand":"Zz Lbl Carat"}')->'pieces') x(e);
  select string_agg(replace(r.serial, 'ZZ.LBL.', '') || ' ' || coalesce(trim_scale(r.carat)::text, 'none'), ', ' order by r.serial)
    into v_rows from lbl_rows() r where r.brand = 'Zz Lbl Carat';
  assert v_list = v_want, format('the carats in the list: %s, and not %s', v_list, v_want);
  assert v_rows = v_want, format('the carats of lbl_rows: %s, and not %s', v_rows, v_want);
end $$;
rollback to savepoint zz_carat;
release savepoint zz_carat;

-- 501 pieces of one brand: all are counted, 500 are given
insert into ops_pieces(store_id, brand, serial, state, price_uzs)
select 1, 'Zz Lbl Many', 'ZZ.LBL.M' || lpad(i::text, 4, '0'), 'in_stock', 1000000 from generate_series(1, 501) i;
do $$
declare l jsonb := lbl_list('Zz Lbl Printer', '{"which":"all","brand":"Zz Lbl Many"}');
begin
  assert (l->>'total')::int = 501 and jsonb_array_length(l->'pieces') = 500, format('501 pieces: total %s, %s given', l->>'total', jsonb_array_length(l->'pieces'));
  assert l->'pieces'->0->>'serial' = 'ZZ.LBL.M0001' and l->'pieces'->499->>'serial' = 'ZZ.LBL.M0500', 'the first 500 in the list''s order';
  l := lbl_list('Zz Lbl Printer', '{"brand":"Zz Lbl Many","q":"m000"}');
  assert (l->>'total')::int = 9 and jsonb_array_length(l->'pieces') = 9, 'narrowed by a search (M0001 to M0009): all of them: ' || (l->>'total');
  l := lbl_list('Zz Lbl Printer', jsonb_build_object('pieces', (select jsonb_agg(piece_id) from ops_pieces where brand = 'Zz Lbl Many')));
  assert (l->>'total')::int = 501 and jsonb_array_length(l->'pieces') = 500 and l->'pieces'->499->>'serial' = 'ZZ.LBL.M0500',
         format('501 pieces named by their ids: the same cap: total %s, %s given', l->>'total', jsonb_array_length(l->'pieces'));
end $$;

-- ======================================================================================================
-- 6. the record of a print (lbl_record)
-- ======================================================================================================
do $$
declare
  r jsonb; l jsonb; s jsonb; n bigint; t text;
  b1 uuid := gen_random_uuid(); b2 uuid := gen_random_uuid(); b3 uuid := gen_random_uuid(); b4 uuid := gen_random_uuid(); b5 uuid := gen_random_uuid();
  c0 jsonb := lbl_start('Zz Lbl Printer')->'counts';
  v_stale constant text := 'A piece in this batch is not on file with that code. Load the list again.';
  v_layout constant text := 'That is not a tag layout.';
  v_size constant text := 'A batch takes 1 to 500 tags.';
  v_many jsonb := (select jsonb_agg(jsonb_build_object('piece_id', o.piece_id, 'tag_code', o.tag_code, 'price_uzs', o.price_uzs) order by o.serial)
                     from ops_pieces o where o.brand = 'Zz Lbl Many');
begin
  assert (select count(*) from lbl_prints) = 0, 'setup: the record is empty';

  -- the first print of three pieces. A2 is sent with the price that was drawn, which is no longer today's; A5 has none
  r := lbl_record('Zz Lbl Printer', b1, 'tag_58x31', jsonb_build_array(pg_temp.zz_sent('A1'), pg_temp.zz_sent('A2') || '{"price_uzs":1999999}', pg_temp.zz_sent('A5')));
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['pieces', 'recorded'] and (r->>'recorded')::int = 3, 'three recorded: ' || r::text;
  assert (select count(*) = 3 and bool_and(p.batch_id = b1 and p.layout = 'tag_58x31' and p.printed_by = 'Zz Lbl Printer' and p.store_id = 1 and not p.reprint
                   and p.tag_code = o.tag_code and p.printed_at = now())
            from lbl_prints p join ops_pieces o using (piece_id)), 'the rows: the batch, the layout, the person, the store, the code, not a reprint';
  assert (select price_uzs from lbl_prints where piece_id = pg_temp.zz_id('A1')) = 115171875
     and (select price_uzs from lbl_prints where piece_id = pg_temp.zz_id('A2')) = 1999999
     and (select price_uzs is null from lbl_prints where piece_id = pg_temp.zz_id('A5')), 'the price is the one sent: what is on the paper';
  -- the answer: the pieces as the list gives them, in its order, with the tag's new state
  l := lbl_list('Zz Lbl Printer', '{"which":"all","brand":"Zz Lbl Alpha"}');
  assert pg_temp.zz_serials(r->'pieces') = 'A1 A2 A5', 'the answer''s pieces, in the list''s order: ' || pg_temp.zz_serials(r->'pieces');
  assert r->'pieces' = jsonb_build_array(pg_temp.zz_piece(l->'pieces', 'A1'), pg_temp.zz_piece(l->'pieces', 'A2'), pg_temp.zz_piece(l->'pieces', 'A5')),
         'each of them is what the list gives now';
  assert pg_temp.zz_piece(r->'pieces', 'A1')->>'tag' = 'ok' and (pg_temp.zz_piece(r->'pieces', 'A1')->>'prints')::int = 1
     and pg_temp.zz_piece(r->'pieces', 'A1')->'last' = jsonb_build_object('at', now(), 'by', 'Zz Lbl Printer', 'layout', 'tag_58x31', 'price_uzs', 115171875),
         'after a record the tag is ok: ' || pg_temp.zz_piece(r->'pieces', 'A1')::text;
  assert pg_temp.zz_piece(r->'pieces', 'A2')->>'tag' = 'price_changed', 'drawn at a price that is no longer today''s: changed at once';
  assert pg_temp.zz_piece(r->'pieces', 'A5')->>'tag' = 'ok', 'no price on the paper and none today: ok';
  -- and the page's counts follow
  s := lbl_start('Zz Lbl Printer');
  assert (s->'counts'->>'no_tag')::int = (c0->>'no_tag')::int - 3 and (s->'counts'->>'price_changed')::int = (c0->>'price_changed')::int + 1
     and (s->'counts'->>'in_store')::int = (c0->>'in_store')::int, format('the counts: %s after %s', s->'counts', c0);
  assert exists (select 1 from jsonb_array_elements(s->'brands') x(e) where e = '{"brand":"Zz Lbl Alpha","n":6,"no_tag":3}'::jsonb)
     and exists (select 1 from jsonb_array_elements(s->'arrivals') x(e) where e->>'key' = 'Zz Lbl Alpha|2030-03-10' and (e->>'n')::int = 3 and (e->>'no_tag')::int = 1),
         'the brand and the arrival count fewer pieces without a tag';

  -- the same batch again (Print confirmed twice, or the answer lost and sent again): nothing new, the same answer
  n := (select count(*) from lbl_prints);
  r := lbl_record('Zz Lbl Printer', b1, 'tag_58x31', jsonb_build_array(pg_temp.zz_sent('A1'), pg_temp.zz_sent('A2') || '{"price_uzs":1999999}', pg_temp.zz_sent('A5')));
  assert (r->>'recorded')::int = 0 and (select count(*) from lbl_prints) = n, 'the same batch again: none recorded, no new row';
  assert pg_temp.zz_serials(r->'pieces') = 'A1 A2 A5' and (pg_temp.zz_piece(r->'pieces', 'A1')->>'prints')::int = 1, 'and the pieces are answered as before';
  -- sent again by another person, with another layout and price: the first record stands
  r := lbl_record('Zz Lbl Second', b1, 'dumbbell_56x13', jsonb_build_array(pg_temp.zz_sent('A1') || '{"price_uzs":5}'));
  assert (r->>'recorded')::int = 0 and (select count(*) = 1 and bool_and(layout = 'tag_58x31' and price_uzs = 115171875 and printed_by = 'Zz Lbl Printer')
                                          from lbl_prints where piece_id = pg_temp.zz_id('A1')), 'a batch on file is not written over';
  -- the batch with one piece more: only that one is new
  r := lbl_record('Zz Lbl Printer', b1, 'tag_58x31', jsonb_build_array(pg_temp.zz_sent('A1'), pg_temp.zz_sent('A3')));
  assert (r->>'recorded')::int = 1 and (select count(*) from lbl_prints) = n + 1 and (select not reprint from lbl_prints where piece_id = pg_temp.zz_id('A3')),
         'a piece more in a batch on file: one new row';
  -- a piece twice in one batch: one row
  r := lbl_record('Zz Lbl Printer', b2, 'tag_58x31', jsonb_build_array(pg_temp.zz_sent('A4'), pg_temp.zz_sent('A4')));
  assert (r->>'recorded')::int = 1 and (select count(*) from lbl_prints where piece_id = pg_temp.zz_id('A4')) = 1 and pg_temp.zz_serials(r->'pieces') = 'A4',
         'a piece twice in one batch: one row, one piece in the answer: ' || r::text;

  -- a second batch for a piece that has a tag: a reprint, by another person, in the other layout
  r := lbl_record('Zz Lbl Second', b3, 'dumbbell_56x13', jsonb_build_array(pg_temp.zz_sent('A1'), pg_temp.zz_sent('A0')));
  assert (r->>'recorded')::int = 2, 'a second batch: ' || r::text;
  assert (select reprint and layout = 'dumbbell_56x13' and printed_by = 'Zz Lbl Second' from lbl_prints where piece_id = pg_temp.zz_id('A1') and batch_id = b3), 'a piece with a row of another batch: a reprint';
  assert (select not reprint from lbl_prints where piece_id = pg_temp.zz_id('A1') and batch_id = b1), 'its first print stays a first print';
  assert (select not reprint from lbl_prints where piece_id = pg_temp.zz_id('A0') and batch_id = b3), 'a piece printed for the first time in that batch: not a reprint';
  assert (pg_temp.zz_piece(r->'pieces', 'A1')->>'prints')::int = 2 and pg_temp.zz_piece(r->'pieces', 'A1')->'last'->>'by' = 'Zz Lbl Second'
     and pg_temp.zz_piece(r->'pieces', 'A1')->'last'->>'layout' = 'dumbbell_56x13', 'the newest print is the last: ' || pg_temp.zz_piece(r->'pieces', 'A1')::text;

  -- ---- what is refused, with nothing written: the whole batch or none of it
  n := (select count(*) from lbl_prints);
  -- the code of another piece (beside a piece that is right); a piece nobody knows; an id that is not one; no code; a
  -- piece on its way, which has no code; something that is not a piece at all
  foreach r in array array[
    jsonb_build_array(pg_temp.zz_sent('B1'), pg_temp.zz_sent('A3') || jsonb_build_object('tag_code', (select tag_code from ops_pieces where serial = 'ZZ.LBL.A4'))),
    jsonb_build_array(pg_temp.zz_sent('B1') || jsonb_build_object('piece_id', gen_random_uuid())),
    jsonb_build_array(pg_temp.zz_sent('B1') || '{"piece_id":"not-an-id"}'),
    jsonb_build_array(pg_temp.zz_sent('B1') - 'tag_code'),
    jsonb_build_array(pg_temp.zz_sent('B1') - 'piece_id'),
    jsonb_build_array(pg_temp.zz_sent('B1') || '{"tag_code":"200000000012"}'),
    jsonb_build_array(pg_temp.zz_sent('TRANSIT')),
    jsonb_build_array(pg_temp.zz_sent('B1'), 'B1'),
    jsonb_build_array(pg_temp.zz_sent('B1'), null)] loop
    t := pg_temp.zz_says(format('select lbl_record(%L, %L, %L, %L)', 'Zz Lbl Printer', b4, 'tag_58x31', r));
    assert t = v_stale, format('not on file with that code: %s said %s', r, t);
  end loop;
  -- a layout that is none; no pieces, something that is no list, and one piece too many
  foreach t in array array['tag_99x99', 'TAG_58X31', ''] loop
    assert pg_temp.zz_says(format('select lbl_record(%L, %L, %L, %L)', 'Zz Lbl Printer', b4, t, jsonb_build_array(pg_temp.zz_sent('B1')))) = v_layout, 'an unknown layout: ' || t;
  end loop;
  assert pg_temp.zz_says(format('select lbl_record(%L, %L, null, %L)', 'Zz Lbl Printer', b4, jsonb_build_array(pg_temp.zz_sent('B1')))) = v_layout, 'no layout';
  foreach r in array array['[]'::jsonb, '{}'::jsonb, '"x"'::jsonb, pg_temp.zz_sent('B1'), v_many] loop
    assert pg_temp.zz_says(format('select lbl_record(%L, %L, %L, %L)', 'Zz Lbl Printer', b4, 'tag_58x31', r)) = v_size,
           format('1 to 500 tags: %s said %s', left(r::text, 60), pg_temp.zz_says(format('select lbl_record(%L, %L, %L, %L)', 'Zz Lbl Printer', b4, 'tag_58x31', r)));
  end loop;
  assert pg_temp.zz_says(format('select lbl_record(%L, %L, %L, null)', 'Zz Lbl Printer', b4, 'tag_58x31')) = v_size, 'no list at all';
  assert jsonb_array_length(v_many) = 501 and (select count(*) from lbl_prints) = n and not exists (select 1 from lbl_prints where batch_id = b4), 'refused: nothing was written';
  -- 500 is a batch
  r := lbl_record('Zz Lbl Printer', b4, 'dumbbell_56x13', v_many - 500);
  assert (r->>'recorded')::int = 500 and jsonb_array_length(r->'pieces') = 500 and (select count(*) from lbl_prints where batch_id = b4) = 500, '500 tags in one batch';

  -- ---- the price changes after the print: the tag is no longer right, and the count follows
  c0 := lbl_start('Zz Lbl Printer')->'counts';
  assert pg_temp.zz_piece(lbl_list('Zz Lbl Printer', '{"which":"all","q":"LBL.A1"}')->'pieces', 'A1')->>'tag' = 'ok', 'before the price changes: ok';
  update ops_pieces set price_uzs = 120000000 where serial = 'ZZ.LBL.A1';
  assert pg_temp.zz_piece(lbl_list('Zz Lbl Printer', '{"which":"all","q":"LBL.A1"}')->'pieces', 'A1')->>'tag' = 'price_changed', 'the price changed: the tag says so';
  assert pg_temp.zz_serials(lbl_list('Zz Lbl Printer', '{"which":"price_changed","brand":"Zz Lbl Alpha"}')->'pieces') = 'A1 A2', 'and "Price changed" lists it';
  assert (lbl_start('Zz Lbl Printer')->'counts'->>'price_changed')::int = (c0->>'price_changed')::int + 1
     and (lbl_start('Zz Lbl Printer')->'counts'->>'no_tag')::int = (c0->>'no_tag')::int, 'the count of changed prices follows; a changed price is not "no tag"';
  -- a piece without a price gets one: changed too; printed again at today's price: ok again
  update ops_pieces set price_uzs = 4000000 where serial = 'ZZ.LBL.A5';
  assert pg_temp.zz_piece(lbl_list('Zz Lbl Printer', '{"which":"all","q":"LBL.A5"}')->'pieces', 'A5')->>'tag' = 'price_changed', 'no price on the print, one today: changed';
  assert (lbl_start('Zz Lbl Printer')->'counts'->>'price_changed')::int = (c0->>'price_changed')::int + 2, 'and it is counted among the changed prices';
  r := lbl_record('Zz Lbl Printer', b5, 'tag_58x31', jsonb_build_array(pg_temp.zz_sent('A1'), pg_temp.zz_sent('A5')));
  assert (r->>'recorded')::int = 2 and pg_temp.zz_piece(r->'pieces', 'A1')->>'tag' = 'ok' and pg_temp.zz_piece(r->'pieces', 'A5')->>'tag' = 'ok'
     and (select bool_and(reprint) from lbl_prints where batch_id = b5), 'printed again at today''s price: ok again, both reprints';
  assert (lbl_start('Zz Lbl Printer')->'counts'->>'price_changed')::int = (c0->>'price_changed')::int, 'and the count is back';

  -- ---- a piece sold between the list and the confirmation: its print is recorded, and it is left out of the answer
  r := pg_temp.zz_sent('B1');
  update ops_pieces set state = 'sold', state_since = now() where serial = 'ZZ.LBL.B1';
  r := lbl_record('Zz Lbl Printer', gen_random_uuid(), 'tag_58x31', jsonb_build_array(r, pg_temp.zz_sent('B_2')));
  assert (r->>'recorded')::int = 2 and (select count(*) from lbl_prints where piece_id = pg_temp.zz_id('B1')) = 1, 'sold since the list was read: recorded all the same';
  assert pg_temp.zz_serials(r->'pieces') = 'B_2', 'and left out of the answer, like the list leaves it out: ' || pg_temp.zz_serials(r->'pieces');
  -- only sold pieces: recorded, and an empty list of pieces
  r := lbl_record('Zz Lbl Printer', gen_random_uuid(), 'tag_58x31', jsonb_build_array(pg_temp.zz_sent('SOLD')));
  assert r = '{"recorded":1,"pieces":[]}'::jsonb, 'a batch of sold pieces only: ' || r::text;
end $$;

-- ======================================================================================================
-- 7. the locks, and the table's own rules
-- ======================================================================================================
-- the service's role asks the three functions the page uses
set local role service_role;
do $$
declare b uuid := gen_random_uuid();
begin
  assert (public.lbl_start('Zz Lbl Printer')->'counts'->>'in_store')::int >= 500, 'the service role: lbl_start';
  assert (public.lbl_list('Zz Lbl Printer', '{"which":"all","q":"LBL.A0"}')->>'total')::int = 1, 'the service role: lbl_list';
  assert (public.lbl_record('Zz Lbl Printer', b, 'tag_58x31',
            (select jsonb_agg(jsonb_build_object('piece_id', e->>'piece_id', 'tag_code', e->>'tag_code', 'price_uzs', e->'price_uzs'))
               from jsonb_array_elements(public.lbl_list('Zz Lbl Printer', '{"which":"all","q":"LBL.A0"}')->'pieces') x(e)))->>'recorded')::int = 1, 'the service role: lbl_record';
end $$;
reset role;
do $$
declare r text; f text; v_piece uuid := pg_temp.zz_id('A0'); v_msg text;
begin
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles: ' || coalesce((select string_agg(name, ', ') from lock_open_objects()), '');
  assert (select c.relrowsecurity from pg_class c where c.oid = 'public.lbl_prints'::regclass)
     and not exists (select 1 from pg_policy where polrelid = 'public.lbl_prints'::regclass), 'lbl_prints: row level security on, no policy';
  foreach r in array array['anon', 'authenticated'] loop
    foreach f in array array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'] loop
      assert not has_table_privilege(r, 'public.lbl_prints', f), format('%s may %s lbl_prints', r, f);
    end loop;
    foreach f in array array['usage', 'select', 'update'] loop
      assert not has_sequence_privilege(r, 'public.lbl_prints_print_id_seq', f), format('%s has %s on the table''s sequence', r, f);
    end loop;
    foreach f in array array['public.lbl_me(text)', 'public.lbl_rows()', 'public.lbl_start(text)', 'public.lbl_list(text,jsonb)', 'public.lbl_record(text,uuid,text,jsonb)'] loop
      assert not has_function_privilege(r, f, 'execute'), format('%s may run %s', r, f);
    end loop;
    assert not has_column_privilege(r, 'public.board_users', 'can_print_tags', 'select') and not has_column_privilege(r, 'public.board_users', 'can_print_tags', 'update'),
           format('%s may reach the right''s column', r);
  end loop;
  foreach f in array array['public.lbl_me(text)', 'public.lbl_rows()', 'public.lbl_start(text)', 'public.lbl_list(text,jsonb)', 'public.lbl_record(text,uuid,text,jsonb)'] loop
    assert has_function_privilege('service_role', f, 'execute'), format('the service role may run %s', f);
    assert (select p.prosecdef and p.proconfig = array['search_path=public, pg_temp'] from pg_proc p where p.oid = f::regprocedure), format('%s: definer, with the search path of the others', f);
  end loop;

  -- the table's own rules, whoever writes: a layout is one of the two, a piece is once in a batch, a piece is a piece
  begin
    insert into lbl_prints(batch_id, piece_id, store_id, tag_code, layout, reprint, printed_by) values (gen_random_uuid(), v_piece, 1, '200000000011', 'tag_99x99', false, 'Zz Lbl Printer');
    v_msg := 'stored';
  exception when check_violation then v_msg := 'refused'; end;
  assert v_msg = 'refused', 'an unknown layout cannot be stored';
  begin
    insert into lbl_prints(batch_id, piece_id, store_id, tag_code, layout, reprint, printed_by)
    select batch_id, piece_id, store_id, tag_code, 'dumbbell_56x13', true, 'Zz Lbl Second' from lbl_prints where piece_id = v_piece limit 1;
    v_msg := 'stored';
  exception when unique_violation then v_msg := 'refused'; end;
  assert v_msg = 'refused', 'a piece is in a batch once';
  begin
    insert into lbl_prints(batch_id, piece_id, store_id, tag_code, layout, reprint, printed_by) values (gen_random_uuid(), gen_random_uuid(), 1, '200000000011', 'tag_58x31', false, 'Zz Lbl Printer');
    v_msg := 'stored';
  exception when foreign_key_violation then v_msg := 'refused'; end;
  assert v_msg = 'refused', 'a print is of a piece on file';
  assert (select pg_get_indexdef('public.lbl_prints_piece_at'::regclass) like '%USING btree (piece_id, printed_at DESC)'), 'the index: a piece''s prints, newest first';
end $$;

-- ======================================================================================================
-- 8. the step again after use, the undo after use, the step once more
-- ======================================================================================================
select set_config('zz.prints', (select count(*) || ':' || md5(string_agg(p::text, '|' order by p.print_id)) from lbl_prints p), true) as a \gset zz_
:migration_body
;
do $$
begin
  assert (select count(*) || ':' || md5(string_agg(p::text, '|' order by p.print_id)) from lbl_prints p) = current_setting('zz.prints'), 'run again after use: every print as it was';
  assert (select string_agg(name, ',' order by name) from board_users where can_print_tags) = 'Zz Lbl Gone,Zz Lbl Printer,Zz Lbl Second', 'run again after use: the right stays with who has it';
  assert pg_temp.zz_tools() = current_setting('zz.tools_built') and pg_temp.zz_drift() = current_setting('zz.drift_built'), 'run again after use: the same tools, the same structure';
end $$;
:rollback_body
;
do $$
begin
  assert to_regclass('public.lbl_prints') is null and not exists (select 1 from app_tools where id = 'labels') and (select "position" from app_tools where id = 'access') = 7
     and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_print_tags')
     and not 'can_print_tags' = any (acc_right_keys()), 'undo after use: the record, the entry and the right are gone';
  assert hub_tools('Zz Lbl Printer') is not null and not hub_tools('Zz Lbl Printer') ? 'labels', 'undo after use: sign-in answers without Labels';
  assert (select count(*) from ops_pieces where brand like 'Zz Lbl %') = 511 and (select count(*) from ops_pieces where brand like 'Zz Lbl %' and tag_code is null) = 1,
         'undo after use: the pieces and their codes are not touched';
end $$;
:migration_body
;
do $$
begin
  assert pg_temp.zz_drift() = current_setting('zz.drift_built') and pg_temp.zz_tools() = current_setting('zz.tools_built'), 'once more: the built structure and tools';
  assert not exists (select 1 from board_users where can_print_tags) and (select count(*) from lbl_prints) = 0, 'once more: nobody has the right, the record is empty';
  assert pg_temp.zz_says($q$select lbl_start('Zz Lbl Printer')$q$) = 'This account does not have access to Labels.', 'once more: closed until Access gives the right';
  assert (select count(*) from lock_open_objects()) = 0, 'once more: nothing open';
end $$;
\set QUIET off
select 'lbl_t2_labels_tool ok' as result;
rollback;
