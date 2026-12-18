-- Catalogue, wave 5, slice 1, part A (20261225_cat_w5_01a_incoming_shipment.sql): the view cat_live_incoming shows a
-- piece in transit with the shipment written in the Inventory register; the older list cat_incoming is the fallback.
-- Invented fixtures (brand "Zz Ship"; design ZZ-SH-A; serials ZZ.SH.*; shipments ZZ-SHIP-*). Everything is rolled
-- back, the part that runs the rollback file and the migration again too: nothing here commits.
\set QUIET on
-- the rollback file without its own "begin;" and "commit;", so that it runs inside this test's transaction; and the
-- migration, which has none, from wherever it is now (db/migrations/, or the archive after a baseline refresh)
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_w5_01a_incoming_shipment_rollback.sql`
\set migration `ls db/migrations/20261225_cat_w5_01a_incoming_shipment.sql db/migrations/archive/20261225_cat_w5_01a_incoming_shipment.sql 2>/dev/null | head -1`
begin;
do $$
declare v_run bigint; v_n int; v_t text;
begin
  -- ---- fixtures: one design with one variant, pieces in the register, rows in the older list
  insert into cat_import_runs(source_file, notes) values ('cat t6', 'fixture') returning id into v_run;
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, import_run)
    values ('ZZ-SH-A', 'ZZ-SH-A', 'Zz Ship', 'jewellery', 'ring', false, 'Zz Ship ring', v_run);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-SH-A-WG', 'ZZ-SH-A', 'WG', false, 1);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, shipment, shipped_on) values
    (1, 'Zz Ship', 'ZZ.SH.REG',   'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', '54', 'in_transit', 'ZZ-SHIP-REG',   date '2026-02-01'),  -- register only
    (1, 'Zz Ship', 'ZZ.SH.OLD',   'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', '55', 'in_transit', null,            null),               -- older list only
    (1, 'Zz Ship', 'ZZ.SH.BOTH',  'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_transit', 'ZZ-SHIP-REG',   date '2026-02-01'),  -- both, different
    (1, 'Zz Ship', 'ZZ.SH.EMPTY', 'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_transit', '',              null),               -- register empty
    (1, 'Zz Ship', 'ZZ.SH.SPACE', 'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_transit', '   ',           null),               -- register spaces only
    (1, 'Zz Ship', 'ZZ.SH.TRIM',  'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_transit', '  ZZ-SHIP-REG ', null),              -- register with spaces around; no date
    (1, 'Zz Ship', 'ZZ.SH.DATE',  'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_transit', null,            date '2026-02-01'),  -- register: date only
    (1, 'Zz Ship', 'ZZ.SH.NONE',  'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_transit', null,            null),               -- nowhere
    (1, 'Zz Ship', 'ZZ.SH.TWIN',  'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_transit', null,            null),               -- two rows in the older list
    (1, 'Zz Ship', 'ZZ.SH.STOCK', 'ZZ-SH-A', 'ZZ-SH-A', 'ZZ-SH-A-WG', null, 'in_stock',   'ZZ-SHIP-REG',   date '2026-02-01'),  -- arrived
    (1, 'Zz Ship', 'ZZ.SH.NOVAR', 'ZZ-SH-A', 'ZZ-SH-A', null,         null, 'in_transit', 'ZZ-SHIP-REG',   date '2026-02-01');  -- no variant
  insert into cat_incoming(serial, variant_id, model_id, shipment, shipped_on, source) values
    ('ZZ.SH.OLD',   'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6'),
    ('ZZ.SH.BOTH',  'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6'),
    ('ZZ.SH.EMPTY', 'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6'),
    ('zz.sh.space ', 'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6'),   -- found whatever the capitals and outer spaces
    ('ZZ.SH.TRIM',  'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6'),
    ('ZZ.SH.DATE',  'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6'),
    -- two rows for one piece, differing only in capitals and spaces: the one that sorts first byte by byte is taken
    ('zz.sh.twin',  'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-TWIN-LOWER', date '2026-01-11', 'cat t6'),
    ('ZZ.SH.TWIN ', 'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-TWIN-UPPER', date '2026-01-12', 'cat t6'),
    ('ZZ.SH.STOCK', 'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6'),
    ('ZZ.SH.NOVAR', 'ZZ-SH-A-WG', 'ZZ-SH-A', 'ZZ-SHIP-OLD', date '2026-01-10', 'cat t6');

  -- ---- the shipment: the register first, the older list when the register has none
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.REG') = 'ZZ-SHIP-REG', 'in the register only: shown';
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.OLD') = 'ZZ-SHIP-OLD', 'in the older list only: shown';
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.BOTH') = 'ZZ-SHIP-REG', 'in both and different: the register wins';
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.EMPTY') = 'ZZ-SHIP-OLD', 'an empty register value falls back';
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.SPACE') = 'ZZ-SHIP-OLD', 'a register value of spaces falls back, the row found whatever its capitals and spaces';
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.TRIM') = 'ZZ-SHIP-REG', 'the register value is shown without the spaces around it';
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.DATE') = 'ZZ-SHIP-OLD', 'a date in the register does not stop the fallback of the shipment';
  assert (select shipment is null and shipped_on is null from cat_live_incoming where serial = 'ZZ.SH.NONE'), 'in neither: listed, with no shipment and no date';

  -- ---- the date shipped: the same order
  assert (select shipped_on from cat_live_incoming where serial = 'ZZ.SH.REG') = date '2026-02-01', 'date in the register only';
  assert (select shipped_on from cat_live_incoming where serial = 'ZZ.SH.OLD') = date '2026-01-10', 'date in the older list only';
  assert (select shipped_on from cat_live_incoming where serial = 'ZZ.SH.BOTH') = date '2026-02-01', 'date in both: the register wins';
  assert (select shipped_on from cat_live_incoming where serial = 'ZZ.SH.DATE') = date '2026-02-01', 'the register''s date with the older list''s shipment';
  assert (select shipped_on from cat_live_incoming where serial = 'ZZ.SH.TRIM') = date '2026-01-10', 'the register''s shipment with the older list''s date';
  assert (select shipped_on from cat_live_incoming where serial = 'ZZ.SH.SPACE') = date '2026-01-10', 'the date of the row found by the serial';

  -- ---- two rows of the older list for one piece: one row in the view, always from the same one of the two
  assert (select count(*) from cat_live_incoming where serial = 'ZZ.SH.TWIN') = 1, 'two rows in the older list give one row';
  assert (select shipment = 'ZZ-SHIP-TWIN-UPPER' and shipped_on = date '2026-01-12' from cat_live_incoming where serial = 'ZZ.SH.TWIN'),
         'the row whose serial sorts first byte by byte, shipment and date from that one row';

  -- ---- which pieces are listed: in transit and with a variant, one row each
  assert not exists (select 1 from cat_live_incoming where serial = 'ZZ.SH.STOCK'), 'a piece that arrived is not listed';
  assert not exists (select 1 from cat_live_incoming where serial = 'ZZ.SH.NOVAR'), 'a piece without a variant is not listed';
  select count(*) into v_n from cat_live_incoming where variant_id = 'ZZ-SH-A-WG';
  assert v_n = 9 and v_n = (select count(*) from ops_pieces where brand = 'Zz Ship' and state = 'in_transit' and variant_id is not null), format('one row per piece in transit: %s', v_n);
  assert (select count(*) = count(distinct serial) from cat_live_incoming), 'no serial twice';
  assert (select count(*) from cat_live_incoming) = (select count(*) from ops_pieces where state = 'in_transit' and variant_id is not null), 'the whole view: one row per piece in transit with a variant';
  -- the other columns are the register's own
  assert (select variant_id = 'ZZ-SH-A-WG' and model_id = 'ZZ-SH-A' and size = '54' from cat_live_incoming where serial = 'ZZ.SH.REG'), 'serial, variant, design and size from the register';
  -- read the way the catalogue service reads it: by variant, ordered by size then serial
  assert (select array_agg(serial order by size asc nulls last, serial) from cat_live_incoming where variant_id = 'ZZ-SH-A-WG')
         = array['ZZ.SH.REG', 'ZZ.SH.OLD', 'ZZ.SH.BOTH', 'ZZ.SH.DATE', 'ZZ.SH.EMPTY', 'ZZ.SH.NONE', 'ZZ.SH.SPACE', 'ZZ.SH.TRIM', 'ZZ.SH.TWIN'], 'the service''s read';

  -- ---- a piece that arrives leaves the list; the functions that read the view still count from it
  update ops_pieces set state = 'in_stock', state_since = now() where serial = 'ZZ.SH.NONE' and brand = 'Zz Ship';
  assert not exists (select 1 from cat_live_incoming where serial = 'ZZ.SH.NONE'), 'arrived: gone from the list';
  perform cat_refresh_stock(array['ZZ-SH-A-WG']);
  assert (select qty_transit from cat_variants where variant_id = 'ZZ-SH-A-WG') = 8, format('the variant''s count in transit: %s', (select qty_transit from cat_variants where variant_id = 'ZZ-SH-A-WG'));
end $$;

-- ---- the view as an object: columns, order and types, the option, the owner and the rights are as before
create function pg_temp.zz_view_shape() returns text language sql as $$
  select (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
            from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)
         || ' | ' || c.relkind::text || ' ' || pg_get_userbyid(c.relowner) || ' ' || array_to_string(c.reloptions, ',')
         || ' | ' || (select string_agg(r || ':' || (select string_agg(case when has_table_privilege(r, c.oid, p) then '1' else '0' end, '' order by ord)
                                                       from unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) with ordinality as x(p, ord)), ' ' order by r)
                        from unnest(array['anon', 'authenticated', 'service_role']) r)
    from pg_class c where c.oid = 'public.cat_live_incoming'::regclass
$$;
do $$
begin
  assert pg_temp.zz_view_shape() = 'serial text, variant_id text, model_id text, size text, shipped_on date, shipment text | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
         format('the view''s shape: %s', pg_temp.zz_view_shape());
  assert not has_any_column_privilege('anon', 'public.cat_live_incoming', 'select') and not has_any_column_privilege('authenticated', 'public.cat_live_incoming', 'select'), 'no column open either';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';
end $$;
select md5(pg_get_viewdef('public.cat_live_incoming'::regclass)) as text_new, pg_temp.zz_view_shape() as shape_new \gset

-- ---- the rollback file puts the old text back (here inside the transaction, its own begin and commit left out):
-- a shipment written only in the register is not shown again, the older list's still is, and the shape is the same
:rollback_body
;
select md5(pg_get_viewdef('public.cat_live_incoming'::regclass)) as text_old, pg_temp.zz_view_shape() as shape_old \gset
select set_config('zz.text_new', :'text_new', true) as a, set_config('zz.text_old', :'text_old', true) as b,
       set_config('zz.shape_new', :'shape_new', true) as c, set_config('zz.shape_old', :'shape_old', true) as d \gset zz_
do $$
begin
  assert current_setting('zz.text_old') <> current_setting('zz.text_new'), 'rollback: the view text changed';
  assert pg_get_viewdef('public.cat_live_incoming'::regclass) not like '%o.shipment%', 'rollback: the register''s shipment is not read';
  assert current_setting('zz.shape_old') = current_setting('zz.shape_new'), format('rollback: the same shape: %s', current_setting('zz.shape_old'));
  assert (select shipment is null and shipped_on = date '2026-02-01' from cat_live_incoming where serial = 'ZZ.SH.REG'), 'rollback: register-only shipment not shown, as before';
  assert (select shipment = 'ZZ-SHIP-OLD' and shipped_on is null from cat_live_incoming where serial = 'ZZ.SH.OLD'), 'rollback: the older list''s shipment shown, its date not, as before';
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.BOTH') = 'ZZ-SHIP-OLD', 'rollback: the older list wins, as before';
  assert (select count(*) from cat_live_incoming where variant_id = 'ZZ-SH-A-WG') = 8, 'rollback: the same pieces listed';
end $$;

-- ---- the migration again, twice: the new text, the same shape, the same answers
\i :migration
\i :migration
do $$
begin
  assert md5(pg_get_viewdef('public.cat_live_incoming'::regclass)) = current_setting('zz.text_new'), 'run again: the same view text';
  assert pg_temp.zz_view_shape() = current_setting('zz.shape_new'), format('run again: the same shape: %s', pg_temp.zz_view_shape());
  assert (select shipment from cat_live_incoming where serial = 'ZZ.SH.REG') = 'ZZ-SHIP-REG'
     and (select shipment from cat_live_incoming where serial = 'ZZ.SH.OLD') = 'ZZ-SHIP-OLD'
     and (select shipment from cat_live_incoming where serial = 'ZZ.SH.BOTH') = 'ZZ-SHIP-REG', 'run again: the register first, the older list after';
  assert (select count(*) from lock_open_objects()) = 0, 'run again: nothing open';
end $$;
\set QUIET off
select 'cat_t6 ok' as result;
rollback;
