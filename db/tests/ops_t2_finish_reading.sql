-- Sales, wave 5, slice 2, part B, step 1 (20261227_ops_w5_02b1_finish_reading.sql): the purchase number on the ticket
-- line, the till and the Colibri link writing under it, the seller Colibri recorded on the lines of its tickets 500
-- and 580, the loader keeping it, and the rollback file. The views and the comparison themselves are tested in
-- ops_t1_sales_side_by_side.sql.
-- Part 1 tests the database as it is. Part 2 runs the rollback file of step 2, then this step's rollback file, checks
-- what it leaves, builds the state from
-- before the slice by hand (lines of the copy under numbers of their own), runs the migration twice and checks what
-- it does to that state.
-- Invented fixtures (clients ZZF-*; tickets ZZF-* and, in a store of this test's own, 9077, tickets 500, 580 and 777;
-- design ZZF-M; sellers "Zz ..."; days in February 2034). Everything is rolled back: nothing here commits. (A
-- sequence does not go back with a rollback: the numbers this test takes are gone, as with every test that sells.)
\set QUIET on
-- the rollback file without its own "begin;" and "commit;", so that it runs inside this test's transaction; and the
-- migration as production got it (every include line replaced by its function file, see below), from wherever it
-- is now (db/migrations/, or the archive after a baseline refresh)
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_02b1_finish_reading_rollback.sql`
-- step 2 of 5.2b (20261228_ops_w5_02b2_switch_readers.sql) builds on this step: crm_lines reads crm_lines_next, and
-- the readers moved to crm_sale_facts. Its rollback file runs first (here inside the transaction too), so that part 2
-- starts from the state this step left, as production would undo the two: step 2 first, then step 1.
\set rollback2_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_02b2_switch_readers_rollback.sql`
-- Wave 5, slice 5.3b step 2 (20261230_acc_w5_03b2_till.sql) changed pos_post_sale again (the seller links); its
-- rollback runs before step 2's, so that the till is the one this step gave it (the text of commit 3f903e7)
\set rollback_till_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b2_till_rollback.sql`
-- Wave 5, slice 5.3b step 4 (20261230_acc_w5_03b4_crm.sql) gave crm_sale_facts and crm_queue columns of their own (the
-- person links) that step 2's rollback cannot take back in place: its rollback runs first of all
\set rollback_crm_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b4_crm_rollback.sql`
-- and 5.3b5 (20261230_acc_w5_03b5_tasks_list.sql, the seller list as a view) is undone before it, as production would
\set rollback_55_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_05_freeze_copy_rollback.sql`
\set rollback_b5_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b5_tasks_list_rollback.sql`
-- The migration's include lines stand for the function files as they were when this step went live (commit 3f903e7,
-- the baseline after it): today's ops_sales_compare_detail reads crm_lines_copy, which step 2 makes and its rollback
-- drops, so today's file could not load here.
\set migration_body `perl -pe 's{^-- include: (db/functions/[a-z0-9_]+[.]sql)[ ]*$}{qx(git show 3f903e7:$1)}e' "$(ls db/migrations/20261227_ops_w5_02b1_finish_reading.sql db/migrations/archive/20261227_ops_w5_02b1_finish_reading.sql 2>/dev/null | head -1)"`
begin;
\ir fixtures/frozen_history.sql

-- ---- helpers
create function pg_temp.zz_view_shape(p text) returns text language sql as $$
  select (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
            from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)
         || ' | ' || c.relkind::text || ' ' || pg_get_userbyid(c.relowner) || ' ' || array_to_string(c.reloptions, ',')
         || ' | ' || (select string_agg(r || ':' || (select string_agg(case when has_table_privilege(r, c.oid, pr) then '1' else '0' end, '' order by ord)
                                                       from unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) with ordinality as x(pr, ord)), ' ' order by r)
                        from unnest(array['anon', 'authenticated', 'service_role']) r)
    from pg_class c where c.oid = ('public.' || p)::regclass
$$;
-- what the slice makes or changes, as one text: each view's shape, rights and query; each function's text, owner
-- and rights; the column, its two indexes and the index on the client
create function pg_temp.zz_objects() returns text language sql as $$
  select (select string_agg(v || ': ' || pg_temp.zz_view_shape(v) || ' | ' || md5(pg_get_viewdef(('public.' || v)::regclass)), E'\n' order by v)
            from unnest(array['ops_sale_lines', 'crm_lines_next', 'crm_client_totals_next']) v)
         || E'\n' ||
         (select string_agg(p.proname || ': ' || md5(pg_get_functiondef(p.oid)) || ' ' || pg_get_userbyid(p.proowner) || ' ' || p.proacl::text, E'\n' order by p.proname)
            from pg_proc p where p.pronamespace = 'public'::regnamespace
             and p.proname in ('ops_sales_compare', 'ops_sales_compare_detail', 'pos_post_sale', 'ops_link_crm_tickets', 'ops_load_tickets'))
         || E'\n' ||
         coalesce((select format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull || ' ' || pg_get_expr(d.adbin, d.adrelid) || ' ' || col_description(a.attrelid, a.attnum)
                     from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                    where a.attrelid = 'public.ops_ticket_lines'::regclass and a.attname = 'purchase_no' and not a.attisdropped), 'no column')
         || E'\n' ||
         coalesce((select string_agg(indexdef, E'\n' order by indexname) from pg_indexes
                    where schemaname = 'public' and indexname in ('ops_ticket_lines_purchase_no_key', 'ops_tickets_client')), 'no index')
$$;
-- a ticket line of this test, by the wording of its item
create function pg_temp.zz_line(p text) returns uuid language sql as $$
  select l.line_id from ops_ticket_lines l where l.item_name = p and l.item_name like 'Zz F%'
$$;
-- is the seller of this line listed as a difference by the comparison?
create function pg_temp.zz_seller_differs(p text) returns boolean language sql as $$
  select exists (select 1 from ops_sales_compare_detail() d where d.what = 'line' and d.field = 'seller' and d.ticket_line_id = pg_temp.zz_line(p))
$$;

-- ======================================================================================================
-- Part 1: the database as it is
-- ======================================================================================================
do $$
declare
  pl jsonb; r jsonb; res jsonb; res2 jsonb; l jsonb; tk jsonb; p1 uuid; p2 uuid; p3 uuid;
  v_hist text; v_tid uuid; v_tid2 uuid; v_line uuid; v_no bigint; v_no2 bigint; v_copy bigint; v_seq bigint; v_n int; v_old bigint[];
begin
  -- ---- the column
  assert (select format_type(a.atttypid, a.atttypmod) = 'bigint' and a.attnotnull
             and pg_get_expr(d.adbin, d.adrelid) = 'nextval(''crm_transactions_id_seq''::regclass)'
            from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
           where a.attrelid = 'public.ops_ticket_lines'::regclass and a.attname = 'purchase_no'),
         'purchase_no: bigint, never empty, by default the next number of the copy''s sequence';
  assert (select i.indisunique from pg_index i where i.indexrelid = 'public.ops_ticket_lines_purchase_no_key'::regclass), 'purchase_no: a unique index';
  assert to_regclass('public.ops_tickets_client') is not null, 'the index on a ticket''s client';
  assert (select count(*) = count(distinct purchase_no) from ops_ticket_lines), 'no number twice';
  assert not exists (select 1 from ops_ticket_lines l join crm_purchase_history t on t.ticket_line_id = l.line_id where t.id <> l.purchase_no),
         'a ticket line and its line of the copy have one number';
  assert (select attname from pg_attribute where attrelid = 'public.ops_sale_lines'::regclass and attnum > 0 order by attnum desc limit 1) = 'purchase_no',
         'ops_sale_lines: purchase_no is the last column';

  -- ---- fixtures
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  insert into crm_clients(client_id, record_type, name_colibri, name_confirmed) values ('ZZF-A', 'client', 'Zz Fclient', 'Zz Fclient');
  -- wave 5, slice 5.3b: a seller is a person who sells, the sales rep name their label, and on the seller list
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP F Source', 'zzp-hash-ops-t2-1', true, true, 'Zz F Rep');
  insert into crm_sales_reps(source_name, label) values ('ZZP F Source', 'Zz F Rep');

  -- ---- a new ticket line takes a number by itself: the next of the copy's sequence, which no line of the copy has
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, status, walk_in)
    values (1, 'colibri', 'ZZF-N1', date '2034-02-01', 'Zz Anna', 'ZZF-A', 'posted', false) returning ticket_id into v_tid;
  select last_value into v_seq from crm_transactions_id_seq;
  insert into ops_ticket_lines(ticket_id, line_no, item_name, net) values (v_tid, 1, 'Zz F new 1', 100), (v_tid, 2, 'Zz F new 2', 100);
  assert (select array_agg(purchase_no order by line_no) from ops_ticket_lines where ticket_id = v_tid) = array[v_seq + 1, v_seq + 2],
         'a new line takes the next number of the sequence';
  assert not exists (select 1 from crm_purchase_history t join ops_ticket_lines l on l.purchase_no = t.id where l.ticket_id = v_tid), 'a number no line of the copy has';
  -- and the next line of the copy takes the number after them, not one of them
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, item, qty, net_uzs) values ('ZZF-A', date '2034-02-01', 'Zz F copy only', 1, 1) returning id into v_copy;
  perform pg_temp.zz_history_close();
  assert v_copy = v_seq + 3, 'the copy''s own next number comes after the lines''';
  -- unique and never empty
  begin
    update ops_ticket_lines set purchase_no = v_seq + 1 where line_id = pg_temp.zz_line('Zz F new 2');
    raise exception 'two lines took one number';
  exception when unique_violation then null;
  end;
  begin
    update ops_ticket_lines set purchase_no = null where line_id = pg_temp.zz_line('Zz F new 2');
    raise exception 'a line lost its number';
  exception when not_null_violation then null;
  end;
  -- the views show it
  assert (select s.purchase_no = v_seq + 1 from ops_sale_lines s where s.line_id = pg_temp.zz_line('Zz F new 1')), 'ops_sale_lines shows the number';
  assert (select n.id = v_seq + 1 and n.origin = 'ticket' from crm_lines_next n where n.ticket_line_id = pg_temp.zz_line('Zz F new 1')),
         'crm_lines_next: the id of a ticket line the copy lacks is its purchase number';

  -- ---- Colibri's loader and the link step: a line the link step links takes the number of its line in the copy.
  -- (Before the till goes live below: from that day on the loader refuses Colibri's tickets.)
  l := jsonb_build_object('line_no', 1, 'kind', 'sale', 'article', 'ZZF-ART-K', 'colour', null, 'item_name', 'Zz F linked',
         'size', null, 'qty', 1, 'price_list', null, 'price_current', null, 'discount_pct', null, 'discount_amt', null,
         'net', 123000, 'brand_raw', 'Zz F Brand', 'serial_raw', null, 'sk', '5', 'vip', null);
  tk := jsonb_build_object('ticket_no', 'ZZF-K1', 'sold_at', '2034-02-10', 'seller_raw', null, 'client_raw', null, 'note', null,
         'source_file', 'ZZF-sales.xlsx', 'payments', '[]'::jsonb);
  r := ops_load_tickets(jsonb_build_object('tickets', jsonb_build_array(
         tk || jsonb_build_object('lines', jsonb_build_array(l, l || jsonb_build_object('line_no', 2, 'item_name', 'Zz F not linked', 'article', 'ZZF-ART-Q'))))), 'ops t2');
  assert (r->>'tickets_new')::int = 1, 'the loader made the ticket: ' || r::text;
  v_line := pg_temp.zz_line('Zz F linked');
  select purchase_no into v_no from ops_ticket_lines where line_id = v_line;
  select purchase_no into v_no2 from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F not linked');
  assert v_no is not null and v_no2 is not null and v_no <> v_no2, 'the loader''s lines have numbers of their own';
  -- the line of the copy, older than the ticket line: it has a number of its own
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, item, qty, net_uzs, article) values ('ZZF-A', date '2034-02-10', 'Zz F linked', 1, 123000, 'zzf-art-k')
    returning id into v_copy;
  perform pg_temp.zz_history_close();
  assert v_copy <> v_no, 'before the link: two numbers';
  -- (the link step is quarantined by follow-up 5.5 and refused by the frozen purchase history: it runs here as the
  -- owner with the freeze off, to show that its kept text still does what step 1 gave it)
  perform pg_temp.zz_history_open();
  r := ops_link_crm_tickets('ops t2');
  perform pg_temp.zz_history_close();
  assert (select ticket_line_id from crm_purchase_history where id = v_copy) = v_line, 'the link step linked the line: ' || r::text;
  assert (select purchase_no from ops_ticket_lines where line_id = v_line) = v_copy, 'the linked line took the number of its line in the copy';
  assert (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F not linked')) = v_no2, 'a line that was not linked keeps its number';
  assert (select count(*) = 1 and bool_and(n.id = v_copy and n.origin = 'ticket') from crm_lines_next n where n.ticket_line_id = v_line),
         'the purchase keeps the number the CRM knows it by';
  assert not exists (select 1 from crm_lines_next where id = v_no), 'the line''s first number names nothing any more';
  -- the link step again: nothing moves (so nothing is written, and the freeze can stay on)
  r := ops_link_crm_tickets('ops t2');
  assert (select purchase_no from ops_ticket_lines where line_id = v_line) = v_copy and (r->>'linked')::int = 0, 'the link step again: the same';

  -- ---- the loader keeps a line's own seller, which the export does not hold
  update ops_ticket_lines set extra = extra || '{"seller": "Zz Bella"}' where line_id = v_line;
  r := ops_load_tickets(jsonb_build_object('tickets', jsonb_build_array(
         tk || jsonb_build_object('lines', jsonb_build_array(l, l || jsonb_build_object('line_no', 2, 'item_name', 'Zz F not linked', 'article', 'ZZF-ART-Q'))))), 'ops t2');
  assert (r->>'tickets_same')::int = 1 and (r->>'tickets_changed')::int = 0, 'the same export again: the ticket is not taken for changed: ' || r::text;
  assert (select extra = '{"sk": "5", "vip": null, "seller": "Zz Bella"}' from ops_ticket_lines where line_id = v_line), 'the same export again: the line''s seller stays';
  -- the export changes the line: the export's fields are written, the seller and the number stay
  r := ops_load_tickets(jsonb_build_object('tickets', jsonb_build_array(
         tk || jsonb_build_object('lines', jsonb_build_array(l || jsonb_build_object('size', '17', 'sk', '7'),
                                                             l || jsonb_build_object('line_no', 2, 'item_name', 'Zz F not linked', 'article', 'ZZF-ART-Q'))))), 'ops t2');
  assert (r->>'tickets_changed')::int = 1, 'a changed export: the ticket is changed: ' || r::text;
  assert (select size = '17' and extra = '{"sk": "7", "vip": null, "seller": "Zz Bella"}' and purchase_no = v_copy from ops_ticket_lines where line_id = v_line),
         format('a changed export: the export''s fields, the line''s seller and number: %s', (select to_jsonb(x) from ops_ticket_lines x where line_id = v_line));
  assert (select extra = '{"sk": "5", "vip": null}' and purchase_no = v_no2 from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F not linked')),
         'a line with no seller of its own gets none';
  assert (select seller = 'Zz Bella' from ops_sale_lines where line_id = v_line), 'the line reads under its own seller';

  -- ---- the till: a real sale. The line of the copy is written under the number of its ticket line.
  pl := jsonb_build_object('built', 'ops t2',
    'models', jsonb_build_array(jsonb_build_object('model_id', 'ZZF-M', 'article', 'ZZF-ART', 'brand', 'Zz F Brand',
                'brand_raw', jsonb_build_array('Zz F Brand'), 'category', 'jewellery', 'retail_category', 'Jewellery',
                'collection', 'Zz Collection', 'model_name', 'Zz F ring', 'in_stock', true, 'qty_stock', 3,
                'arrival_years', '[]'::jsonb, 'variant_count', 1, 'completeness', 0, 'missing_crucial', '[]'::jsonb,
                'has_unconfirmed', false, 'metal_keys', '["gold_white"]'::jsonb, 'stone_keys', '["diamond"]'::jsonb,
                'size_keys', '[]'::jsonb, 'qty_transit', 0)),
    'variants', jsonb_build_array(jsonb_build_object('variant_id', 'ZZF-M-V1', 'model_id', 'ZZF-M', 'colour_code', 'WG',
                'in_stock', true, 'qty_stock', 3, 'qty_in', 3, 'qty_sold', 0, 'arrival_years', '[]'::jsonb,
                'found_online', false, 'sources', '[]'::jsonb, 'sort_order', 1, 'qty_transit', 0)),
    'pieces', jsonb_build_array(
      jsonb_build_object('serial', 'ZZ.77.00001', 'variant_id', 'ZZF-M-V1', 'size', '16', 'price_uzs', 1000000),
      jsonb_build_object('serial', 'ZZ.77.00002', 'variant_id', 'ZZF-M-V1', 'size', '17', 'price_uzs', 2000000),
      jsonb_build_object('serial', 'ZZ.77.00003', 'variant_id', 'ZZF-M-V1', 'size', '18', 'price_uzs', 3000000)),
    'attributes', '[]'::jsonb, 'links', '[]'::jsonb, 'expected', '[]'::jsonb);
  r := cat_load(pl, 'ops t2');
  select piece_id into p1 from ops_pieces where serial = 'ZZ.77.00001';
  select piece_id into p2 from ops_pieces where serial = 'ZZ.77.00002';
  select piece_id into p3 from ops_pieces where serial = 'ZZ.77.00003';
  assert p1 is not null and p2 is not null and p3 is not null, 'fixture pieces loaded';
  perform pos_set_mode('live', 'ops t2');
  -- follow-up 5.5: from here on the till writes the tickets only; the purchase history must stay as it is, byte for byte
  v_hist := pg_temp.zz_history_sum();
  res := pos_post_sale(jsonb_build_object('client_id', 'ZZF-A', 'walk_in', false, 'seller', 'Zz F Rep',
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 1000000),
                                      jsonb_build_object('piece_id', p2, 'price_uzs', 2000000)),
           'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'uzcard', 'amount', 3000000))),
         'ops t2');
  assert res->>'mode' = 'live', 'a live sale: ' || res::text;
  v_tid := (res->>'ticket_id')::uuid;
  assert (select count(*) from ops_ticket_lines where ticket_id = v_tid) = 2, 'the sale has two lines';
  assert not exists (select 1 from crm_purchase_history t join ops_ticket_lines l on l.line_id = t.ticket_line_id or l.purchase_no = t.id where l.ticket_id = v_tid)
     and pg_temp.zz_history_sum() = v_hist, 'the till: no line in the purchase history, which is as it was';
  assert (select count(*) from crm_lines_next n join crm_lines o on o.id = n.id join ops_ticket_lines l on l.line_id = n.ticket_line_id and l.purchase_no = n.id
           where l.ticket_id = v_tid and n.origin = 'ticket') = 2, 'the sale reads under the numbers of its ticket lines, in crm_lines too';
  -- the comparison of the copy with the tickets (quarantined) now names every new sale as a line only on a ticket:
  -- that is all it can say of it, which is why it no longer means anything
  assert (select count(*) = 2 and bool_and(d.field = 'only_in_tickets') from ops_sales_compare_detail() d
           where d.what = 'line' and d.ticket_line_id in (select line_id from ops_ticket_lines where ticket_id = v_tid)),
         format('a sale just posted is, to the old comparison, a line only on a ticket: %s',
                (select string_agg(d.field, ',') from ops_sales_compare_detail() d where d.what = 'line' and d.ticket_line_id in (select line_id from ops_ticket_lines where ticket_id = v_tid)));

  -- ---- a voided sale, then a new one: the new lines take new numbers, never the voided lines'
  select array_agg(purchase_no) into v_old from ops_ticket_lines where ticket_id = v_tid;
  perform pos_void_ticket(v_tid, 'Zz F wrong piece', 'ops t2');
  assert (select array_agg(purchase_no order by purchase_no) from ops_ticket_lines where ticket_id = v_tid) = (select array_agg(x order by x) from unnest(v_old) x),
         'void: the lines keep their numbers';
  assert pg_temp.zz_history_sum() = v_hist, 'void: the purchase history is as it was';
  assert not exists (select 1 from crm_lines_next where id = any (v_old)), 'void: and they are not in the purchase list';
  res := pos_post_sale(jsonb_build_object('client_id', 'ZZF-A', 'walk_in', false, 'seller', 'Zz F Rep',
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p1, 'price_uzs', 1000000),
                                      jsonb_build_object('piece_id', p3, 'price_uzs', 3000000)),
           'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'uzcard', 'amount', 4000000))),
         'ops t2');
  v_tid2 := (res->>'ticket_id')::uuid;
  assert (select count(*) = 2 and bool_and(purchase_no > all (v_old)) from ops_ticket_lines where ticket_id = v_tid2),
         'after a void: the same piece sold again has a new number';
  assert (select count(*) = 2 and bool_and(n.id = l.purchase_no) from crm_lines_next n join ops_ticket_lines l on l.line_id = n.ticket_line_id where l.ticket_id = v_tid2),
         'after a void: the new sale reads under the new numbers';
  assert pg_temp.zz_history_sum() = v_hist, 'after a void: the purchase history is still as it was';
  assert (select count(*) = count(distinct purchase_no) from ops_ticket_lines), 'after a void: no number twice';
  assert (select count(*) = count(distinct id) from crm_lines_next where client_id = 'ZZF-A'), 'after a void: no id twice in the purchase list';
  -- a training sale takes numbers too and has no line in the purchase history
  perform pos_set_mode('training', 'ops t2');
  res := pos_post_sale(jsonb_build_object('client_id', 'ZZF-A', 'walk_in', false, 'seller', 'Zz F Rep',
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p2, 'price_uzs', 2000000)),
           'payments', jsonb_build_array(jsonb_build_object('method', 'card', 'card_type', 'uzcard', 'amount', 2000000))),
         'ops t2');
  assert res->>'mode' = 'training', 'a training sale: ' || res::text;
  assert (select count(*) = 1 and bool_and(l.purchase_no is not null and not exists (select 1 from crm_purchase_history t where t.id = l.purchase_no))
            from ops_ticket_lines l where l.ticket_id = (res->>'ticket_id')::uuid), 'a training line has a number and no line of the copy';

end $$;

-- ======================================================================================================
-- Part 2: the rollback file, then the migration again
-- ======================================================================================================
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) renamed and froze the CRM's copy of the sales. Everything below
-- is the world of before it (the copy is crm_transactions, and the till, the link step and the loader write it), so
-- its rollback file runs first, before the fixtures of this part and the older rollback files.
:rollback_55_body
;
-- Tickets 500 and 580 of Colibri, as the migration left them (one line each carries Colibri's seller), in a store
-- of this test's own; beside them what the rollback must not touch: a Colibri ticket with another number and the
-- till's own tickets 500 and 580, each with a line that has a seller of its own.
do $$
begin
  insert into ops_stores(store_id, code, name) values (9077, 'ZZF-STORE', 'Zz F store');
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, status, walk_in) values
    (9077, 'colibri',  '500', date '2034-02-03', 'Zz Anna', 'ZZF-A', 'posted', false),
    (9077, 'colibri',  '580', date '2034-02-04', 'Zz Anna', 'ZZF-A', 'posted', false),
    (9077, 'colibri',  '777', date '2034-02-05', 'Zz Anna', 'ZZF-A', 'posted', false),
    (9077, 'delardi',  '500', date '2034-02-06', 'Zz Anna', 'ZZF-A', 'posted', false),
    (9077, 'training', '580', date '2034-02-06', 'Zz Anna', 'ZZF-A', 'posted', false);
  insert into ops_ticket_lines(ticket_id, line_no, item_name, net, extra)
  select k.ticket_id, x.line_no, x.item_name, 1000, x.extra::jsonb
    from (values
      ('colibri',  '500', 1, 'Zz F 500-1',  '{"sk": "1", "vip": null}'),
      ('colibri',  '500', 2, 'Zz F 500-2',  '{"sk": "1", "vip": null, "seller": "Zz Bella"}'),
      ('colibri',  '500', 3, 'Zz F 500-3',  null),
      ('colibri',  '500', 4, 'Zz F 500-4',  '{"sk": null, "vip": null}'),
      ('colibri',  '580', 1, 'Zz F 580-1',  '{"seller": "Zz Cara"}'),
      ('colibri',  '580', 2, 'Zz F 580-2',  '{"sk": "2", "vip": null}'),
      ('colibri',  '777', 1, 'Zz F 777-1',  '{"seller": "Zz Bella"}'),
      ('delardi',  '500', 1, 'Zz F D500-1', '{"seller": "Zz Bella"}'),
      ('training', '580', 1, 'Zz F T580-1', '{"seller": "Zz Bella"}')
    ) as x(source, ticket_no, line_no, item_name, extra)
    join ops_tickets k on k.store_id = 9077 and k.source = x.source and k.ticket_no = x.ticket_no;
  -- the copy's lines the migration read those sellers from; 500-3 has a seller of its own that is not the copy's
  -- (it was there before the slice): the rollback must leave it
  update ops_ticket_lines set extra = '{"seller": "Zz Eve"}' where line_id = pg_temp.zz_line('Zz F 500-3');
  insert into crm_transactions(client_id, sold_at, item, qty, net_uzs, advisor, ticket_line_id)
  select 'ZZF-A', date '2034-02-03', x.item, 1, 1000, x.advisor, pg_temp.zz_line(x.item)
    from (values ('Zz F 500-2', ' Zz Bella '), ('Zz F 580-1', 'Zz Cara'), ('Zz F 500-3', 'Zz Bella')) as x(item, advisor);
end $$;
-- ---- 5.3b5 (Tasks and the seller list), 5.3b4 (the CRM), 5.3b2 (the till) and step 2 undone first (their own
-- rollback files); what follows is about this step
:rollback_b5_body
;
:rollback_crm_body
;
:rollback_till_body
;
:rollback2_body
;
select pg_temp.zz_objects() as objects_new \gset
select set_config('zz.objects_new', :'objects_new', true) as a \gset zz_

-- ---- the rollback file (here inside the transaction, its own begin and commit left out)
:rollback_body
;
do $$
declare v text;
begin
  -- the column and the indexes are gone
  assert not exists (select 1 from pg_attribute where attrelid = 'public.ops_ticket_lines'::regclass and attname = 'purchase_no' and not attisdropped),
         'rollback: the column is gone';
  assert to_regclass('public.ops_ticket_lines_purchase_no_key') is null and to_regclass('public.ops_tickets_client') is null, 'rollback: the two indexes are gone';
  -- the three views are those of 5.2a, with security_invoker and the rights for service_role only
  assert pg_temp.zz_view_shape('ops_sale_lines') like '%, has_client boolean, client_merged boolean | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
         format('rollback: ops_sale_lines: %s', pg_temp.zz_view_shape('ops_sale_lines'));
  assert pg_temp.zz_view_shape('crm_lines_next') like 'id bigint, client_id text, %, variant_ticket text | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
         format('rollback: crm_lines_next: %s', pg_temp.zz_view_shape('crm_lines_next'));
  assert pg_temp.zz_view_shape('crm_client_totals_next') like '% | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
         format('rollback: crm_client_totals_next: %s', pg_temp.zz_view_shape('crm_client_totals_next'));
  foreach v in array array['ops_sale_lines', 'crm_lines_next', 'crm_client_totals_next'] loop
    assert not has_any_column_privilege('anon', 'public.' || v, 'select') and not has_any_column_privilege('authenticated', 'public.' || v, 'select'),
           format('rollback: %s: no column open either', v);
    assert not exists (select 1 from pg_class c, aclexplode(c.relacl) a where c.oid = ('public.' || v)::regclass
                          and a.grantee not in ('postgres'::regrole, 'service_role'::regrole)), format('rollback: %s: rights for nobody else', v);
  end loop;
  assert (select count(*) from pg_attribute where attrelid = 'public.crm_lines_next'::regclass and attnum > 0 and not attisdropped) = 28, 'rollback: crm_lines_next has its 28 columns';
  -- crm_lines_next reads from the copy again: a ticket line the copy lacks has no id, a line of the copy shows what it stores
  assert (select count(*) = 1 and bool_and(n.id is null) from crm_lines_next n where n.ticket_line_id = pg_temp.zz_line('Zz F 500-4')),
         'rollback: a ticket line the copy lacks has no id again';
  assert (select count(*) > 0 and bool_and(n.id = t.id and n.cat_name_ru is not distinct from t.cat_name_ru and n.category is not distinct from t.category)
            from crm_lines_next n join crm_transactions t on t.ticket_line_id = n.ticket_line_id where n.client_id = 'ZZF-A' and n.origin = 'ticket'),
         'rollback: a linked line reads its id, category and name from the copy again';
  -- the functions are those from before the slice
  assert (select prosrc not like '%purchase_no%' from pg_proc where oid = 'public.pos_post_sale(jsonb, text)'::regprocedure), 'rollback: pos_post_sale';
  assert (select prosrc not like '%purchase_no%' from pg_proc where oid = 'public.ops_link_crm_tickets(text)'::regprocedure), 'rollback: ops_link_crm_tickets';
  assert (select prosrc not like '%- ''seller''%' and prosrc like '%v_new.net, extra = v_new.extra%' from pg_proc where oid = 'public.ops_load_tickets(jsonb, text)'::regprocedure),
         'rollback: ops_load_tickets';
  assert (select prosrc like '%category_broad%' and prosrc like '%colour_kept_only%' and prosrc not like '%name_ru%'
            from pg_proc where oid = 'public.ops_sales_compare_detail()'::regprocedure), 'rollback: ops_sales_compare_detail';
  foreach v in array array['public.pos_post_sale(jsonb, text)', 'public.ops_link_crm_tickets(text)', 'public.ops_load_tickets(jsonb, text)',
                           'public.ops_sales_compare_detail()', 'public.ops_sales_compare()'] loop
    assert has_function_privilege('service_role', v, 'execute') and not has_function_privilege('anon', v, 'execute')
       and not has_function_privilege('authenticated', v, 'execute'), format('rollback: %s runs for service_role only', v);
  end loop;
  assert ops_sales_compare() ? 'differences', 'rollback: the comparison answers';
  -- the seller: off the lines of Colibri's tickets 500 and 580, the rest of the line's extra kept; nowhere else
  assert (select extra = '{"sk": "1", "vip": null}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-2')), 'rollback: Colibri 500: the seller is off, the rest stays';
  assert (select extra = '{}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 580-1')), 'rollback: Colibri 580: the seller is off';
  assert (select extra = '{"sk": "1", "vip": null}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-1'))
     , 'rollback: lines with no seller are as they were';
  assert (select extra = '{"seller": "Zz Eve"}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-3')),
         'rollback: a seller the migration did not write (not the copy''s) stays';
  -- back to bare lines for what follows
  delete from crm_transactions where ticket_line_id in (pg_temp.zz_line('Zz F 500-2'), pg_temp.zz_line('Zz F 580-1'), pg_temp.zz_line('Zz F 500-3'));
  update ops_ticket_lines set extra = null where line_id = pg_temp.zz_line('Zz F 500-3');
  assert (select extra = '{"seller": "Zz Bella"}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 777-1')), 'rollback: a Colibri ticket with another number is not touched';
  assert (select extra = '{"seller": "Zz Bella"}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F D500-1')), 'rollback: the till''s own ticket 500 is not touched';
  assert (select extra = '{"seller": "Zz Bella"}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F T580-1')), 'rollback: a training ticket 580 is not touched';
  assert (select extra ->> 'seller' = 'Zz Bella' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F linked')), 'rollback: nor a line of any other Colibri ticket';
  assert (select count(*) from lock_open_objects()) = 0, 'rollback: nothing open';
end $$;
-- the rollback file again: nothing left to undo, no error
:rollback_body
;

-- ---- the state from before the slice, by hand: every line of the copy under a number of its own, the sellers of
-- Colibri's tickets as Colibri split them
do $$
declare v_seq bigint;
begin
  update ops_ticket_lines set extra = null where line_id in (pg_temp.zz_line('Zz F 777-1'), pg_temp.zz_line('Zz F D500-1'));
  update ops_ticket_lines set extra = '{"seller": "Zz Eve"}' where line_id = pg_temp.zz_line('Zz F 500-3');     -- a seller of its own already
  insert into crm_transactions(client_id, sold_at, item, qty, net_uzs, advisor, ticket_line_id)
  select 'ZZF-A', k.sold_at, x.item, 1, 1000, x.advisor, pg_temp.zz_line(x.item)
    from (values ('Zz F 500-1',  ' Zz Anna '),   -- the ticket's seller, with spaces around: the same seller
                 ('Zz F 500-2',  ' Zz Bella '),  -- another seller
                 ('Zz F 500-3',  'Zz Bella'),    -- another seller, and the line has one of its own already
                 -- 500-4 has no line in the copy
                 ('Zz F 580-1',  'Zz Cara'),     -- another seller
                 ('Zz F 580-2',  null),          -- the copy names no seller
                 ('Zz F 777-1',  'Zz Dora'),     -- another seller, on a ticket with another number
                 ('Zz F D500-1', 'Zz Dora')      -- another seller, on the till's own ticket 500
         ) as x(item, advisor)
    join ops_ticket_lines l on l.line_id = pg_temp.zz_line(x.item) join ops_tickets k using (ticket_id);
  -- a line of the copy written once under a number of its own choosing, past the sequence
  select last_value into v_seq from crm_transactions_id_seq;
  insert into crm_transactions(id, client_id, sold_at, item, qty, net_uzs) values (v_seq + 40, 'ZZF-A', date '2034-02-07', 'Zz F far', 1, 1);
  perform set_config('zz.far', (v_seq + 40)::text, true);
  -- the comparison of 5.2a names the seller of these lines
  assert pg_temp.zz_seller_differs('Zz F 500-2') and pg_temp.zz_seller_differs('Zz F 580-1') and pg_temp.zz_seller_differs('Zz F 777-1')
     and pg_temp.zz_seller_differs('Zz F D500-1') and not pg_temp.zz_seller_differs('Zz F 500-1'), 'before: the seller differs on the split lines';
end $$;

-- ---- the migration
:migration_body
;
select string_agg(l.item_name || ' ' || l.purchase_no || ' ' || coalesce(l.extra::text, '-'), E'\n' order by l.item_name) as lines_once
  from ops_ticket_lines l where l.item_name like 'Zz F%' \gset
select set_config('zz.lines_once', :'lines_once', true) as a \gset zz_
do $$
declare v_far bigint := current_setting('zz.far')::bigint;
begin
  -- the number: a line with a line in the copy takes that line's id; every other line a new number no line of the
  -- copy has, past every number the copy uses
  assert (select count(*) = 7 and bool_and(l.purchase_no = t.id) from ops_ticket_lines l join crm_transactions t on t.ticket_line_id = l.line_id
           where l.item_name like 'Zz F 500-%' or l.item_name like 'Zz F 580-%' or l.item_name in ('Zz F 777-1', 'Zz F D500-1')),
         'backfill: a linked line has the id of its line in the copy';
  assert (select l.purchase_no = t.id from ops_ticket_lines l join crm_transactions t on t.ticket_line_id = l.line_id where l.line_id = pg_temp.zz_line('Zz F linked')),
         'backfill: the line the link step linked, too';
  assert (select l.purchase_no > v_far and not exists (select 1 from crm_transactions t where t.id = l.purchase_no)
            from ops_ticket_lines l where l.line_id = pg_temp.zz_line('Zz F 500-4')),
         format('backfill: a line the copy lacks has a new number, past every number of the copy: %s', (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-4')));
  assert (select count(*) = count(distinct purchase_no) and bool_and(purchase_no is not null) from ops_ticket_lines), 'backfill: every line has a number, none twice';
  assert not exists (select 1 from ops_ticket_lines l join crm_transactions t on t.id = l.purchase_no where t.ticket_line_id is distinct from l.line_id),
         'backfill: no line has the number of another line of the copy';
  assert (select count(*) = count(distinct id) from crm_lines_next where client_id = 'ZZF-A'), 'no id twice in the purchase list';
  -- the seller Colibri recorded: on the line of tickets 500 and 580 where the copy names another seller than the ticket
  assert (select extra = '{"sk": "1", "vip": null, "seller": "Zz Bella"}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-2')),
         format('seller: ticket 500, the line of the other seller has it, trimmed, the rest of extra kept: %s', (select extra from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-2')));
  assert (select extra = '{"seller": "Zz Cara"}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 580-1')), 'seller: ticket 580, on a line that had an empty extra';
  assert (select extra = '{"sk": "1", "vip": null}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-1')), 'seller: the ticket''s own seller is not written on the line';
  assert (select extra = '{"seller": "Zz Eve"}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-3')), 'seller: a line that has one of its own keeps it';
  assert (select extra = '{"sk": null, "vip": null}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 500-4')), 'seller: a line with no line in the copy gets none';
  assert (select extra = '{"sk": "2", "vip": null}' from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 580-2')), 'seller: the copy names none, the line gets none';
  assert (select extra is null from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F 777-1')), 'seller: a Colibri ticket with another number is not touched';
  assert (select extra is null from ops_ticket_lines where line_id = pg_temp.zz_line('Zz F D500-1')), 'seller: the till''s own ticket 500 is not touched';
  assert (select count(*) = 5 and bool_and(seller = 'Zz Anna') from ops_tickets where store_id = 9077), 'seller: the tickets'' own seller stays';
  -- the reading shows the line's seller, and the comparison no longer names these lines
  assert (select seller = 'Zz Bella' and ticket_seller = 'Zz Anna' from ops_sale_lines where line_id = pg_temp.zz_line('Zz F 500-2'))
     and (select seller = 'Zz Cara' and ticket_seller = 'Zz Anna' from ops_sale_lines where line_id = pg_temp.zz_line('Zz F 580-1'))
     and (select seller = 'Zz Anna' from ops_sale_lines where line_id = pg_temp.zz_line('Zz F 500-1')), 'ops_sale_lines: the line''s seller, the ticket''s beside it';
  assert (select advisor = 'Zz Bella' from crm_lines_next where ticket_line_id = pg_temp.zz_line('Zz F 500-2')), 'crm_lines_next: the line''s seller';
  assert not pg_temp.zz_seller_differs('Zz F 500-2') and not pg_temp.zz_seller_differs('Zz F 580-1') and not pg_temp.zz_seller_differs('Zz F 500-1'),
         'the comparison: the seller of the split lines of 500 and 580 no longer differs';
  assert pg_temp.zz_seller_differs('Zz F 777-1') and pg_temp.zz_seller_differs('Zz F D500-1') and pg_temp.zz_seller_differs('Zz F 500-3'),
         'the comparison: where nothing was written, the seller still differs';
  assert (select count(*) from lock_open_objects()) = 0, 'migration: nothing open';
end $$;

-- ---- the migration again: the same objects, the same numbers, the same sellers
:migration_body
;
do $$
declare v text;
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_new'),
         format(E'run again: the objects are as before the rollback:\n%s\nand not\n%s', pg_temp.zz_objects(), current_setting('zz.objects_new'));
  assert (select string_agg(l.item_name || ' ' || l.purchase_no || ' ' || coalesce(l.extra::text, '-'), E'\n' order by l.item_name)
            from ops_ticket_lines l where l.item_name like 'Zz F%') = current_setting('zz.lines_once'), 'run again: the same numbers and the same sellers';
  foreach v in array array['ops_sale_lines', 'crm_lines_next', 'crm_client_totals_next'] loop
    assert pg_temp.zz_view_shape(v) like '% | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
           format('run again: %s: %s', v, pg_temp.zz_view_shape(v));
  end loop;
  assert ops_sales_compare() ? 'differences', 'run again: the comparison answers';
  assert (select count(*) from lock_open_objects()) = 0, 'run again: nothing open';
end $$;
-- the migration stops, changing nothing, while a ticket line has two lines in the copy
select set_config('zz.body', :'migration_body', true) as a \gset zz_
do $$
begin
  insert into crm_transactions(client_id, sold_at, item, qty, net_uzs, ticket_line_id)
    values ('ZZF-A', date '2034-02-03', 'Zz F twice', 1, 1000, pg_temp.zz_line('Zz F 500-1'));
  begin
    execute current_setting('zz.body');
    raise exception 'the migration went through';
  exception when raise_exception then
    assert sqlerrm like 'a ticket line has two lines in the copy%', format('two lines in the copy: the migration said: %s', sqlerrm);
  end;
end $$;
\set QUIET off
select 'ops_t2 ok' as result;
rollback;
