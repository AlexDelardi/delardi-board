-- People, wave 5, slice 3b, step 5 (20261230_acc_w5_03b5_tasks_list.sql): the old seller list as a view.
-- crm_sales_reps is a view over the stored rows (crm_rep_names) with the label and "active" of the linked person; the
-- store's row and the rows with no person keep their own. Writes go to crm_rep_names through the INSTEAD OF trigger:
-- the Colibri import adds a seller and its undo takes it away, older fixtures insert and update as before. A sales rep
-- name changed in Access renames the seller in the view and never relinks or unlinks a row; a person added, switched on
-- or given a label only links the rows that have none. acc_person_of reads every source name, old spelling and label as
-- before. Part 2 runs the rollback (twice) and the migration (twice): the table is back, then the built database.
-- Invented fixtures only: people and sellers 'ZZP ...', labels 'Zz ...', clients ZZP4-*. Everything is rolled back.
\set QUIET on
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b5_tasks_list_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b5_tasks_list.sql db/migrations/archive/20261230_acc_w5_03b5_tasks_list.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
\ir fixtures/frozen_history.sql
set local client_min_messages = warning;

create function pg_temp.zz_id(p text) returns uuid language sql as $$ select id from board_users where name = p $$;
-- the view's rows of the fixtures, as text
create function pg_temp.zz_view() returns text language sql as $$
  select string_agg(source_name || ':' || label || ':' || active || ':' || coalesce((select u.name from board_users u where u.id = r.person_id), '-'), ', ' order by source_name)
    from crm_sales_reps r where source_name like 'ZZP%' or source_name = 'Unassigned'
$$;
-- the database's shape: the seller list's objects, the functions that read it, and the rights
create function pg_temp.zz_objects() returns text language sql as $$
  select string_agg(x, E'\n' order by x) from (
    select 'relation ' || c.relname || ' ' || c.relkind::text || ' ' || coalesce(c.relacl::text, '-') || ' ' || coalesce(array_to_string(c.reloptions, ','), '-') x
      from pg_class c where c.relnamespace = 'public'::regnamespace
       and c.relname in ('crm_sales_reps', 'crm_rep_names', 'crm_rep_aliases', 'acc_seller_names', 'crm_sales_reps_id_seq')
    union all
    select 'column ' || table_name || '.' || column_name || ' ' || data_type || ' ' || coalesce(column_default, '-')
      from information_schema.columns where table_schema = 'public' and table_name in ('crm_sales_reps', 'crm_rep_names', 'crm_rep_aliases')
    union all
    select 'trigger ' || tgrelid::regclass || ' ' || pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
    union all
    select 'view ' || c.relname || ' ' || md5(pg_get_viewdef(c.oid)) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
    union all
    select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
    union all
    select 'function ' || p.oid::regprocedure || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl::text, '-')
      from pg_proc p where p.pronamespace = 'public'::regnamespace) o
$$;
select pg_temp.zz_objects() as objects_new \gset
select set_config('zz.objects_new', :'objects_new', true) as a \gset zz_
select count(*) as reps_before from crm_rep_names \gset

-- ======================================================================================================
-- Part 1: the view
-- ======================================================================================================
do $$
declare ann uuid; bob uuid; v_b bigint; d jsonb; n int; v_p uuid; v_on boolean; v_t text;
begin
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set go_live_date = null where id = 1;
  -- the shape: the same five columns as the table, in order and type; a view read with the caller's rights; the table
  -- and the view open to service_role only
  assert (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum) from pg_attribute a
           where a.attrelid = 'public.crm_sales_reps'::regclass and a.attnum > 0 and not a.attisdropped)
       = (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum) from pg_attribute a
           where a.attrelid = 'public.crm_rep_names'::regclass and a.attnum > 0 and not a.attisdropped), 'the view has the table''s five columns';
  assert (select relkind from pg_class where oid = 'public.crm_sales_reps'::regclass) = 'v'
     and (select relkind from pg_class where oid = 'public.crm_rep_names'::regclass) = 'r'
     and (select relkind from pg_class where oid = 'public.crm_rep_aliases'::regclass) = 'r', 'a view over a table; the old spellings stay a table';
  assert (select 'security_invoker=true' = any (reloptions) from pg_class where oid = 'public.crm_sales_reps'::regclass), 'the view reads with the caller''s rights';
  assert not has_table_privilege('anon', 'public.crm_sales_reps', 'select') and not has_table_privilege('authenticated', 'public.crm_sales_reps', 'insert')
     and not has_table_privilege('anon', 'public.crm_rep_names', 'select') and has_table_privilege('service_role', 'public.crm_sales_reps', 'delete')
     and has_table_privilege('service_role', 'public.crm_rep_names', 'update'), 'service_role only';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';
  assert (select count(*) from crm_sales_reps) = (select count(*) from crm_rep_names), 'one row per stored row';

  -- ---- fixtures: two sellers (Ann's Colibri spelling and an old spelling of hers), the store, an import's empty row
  insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_manage_access) values
    ('ZZP Ann Src', 'zzp4-hash-1', true, true, 'Zz Ann', false), ('ZZP Bob Src', 'zzp4-hash-2', true, true, 'Zz Bob', false),
    ('ZZP Admin', 'zzp4-hash-3', true, false, null, true);
  ann := pg_temp.zz_id('ZZP Ann Src'); bob := pg_temp.zz_id('ZZP Bob Src');
  -- older fixtures insert into the view as into the table: the id and "active" from the view's defaults
  insert into crm_sales_reps(source_name, label) values ('ZZP Ann Src', 'Zz Ann'), ('ZZP Bob Src', 'Zz Bob');
  if not exists (select 1 from crm_sales_reps where source_name = 'Unassigned') then
    insert into crm_sales_reps(source_name, label) values ('Unassigned', 'Shared (store)');
    perform set_config('zz.store_added', 'yes', true);
  end if;
  insert into crm_sales_reps(source_name, label, active) values ('ZZP Sales rep 7', 'Sales rep 7', false);
  insert into crm_rep_aliases(alias, source_name) values ('ZZP Ann Old', 'ZZP Ann Src');
  assert (select count(*) from crm_rep_names where source_name like 'ZZP%' or source_name = 'Unassigned') = 4 and
         (select bool_and(id is not null and active is not null) from crm_rep_names), 'the inserts reach the table, with an id and "active"';
  assert pg_temp.zz_view() = 'Unassigned:Shared (store):true:-, ZZP Ann Src:Zz Ann:true:ZZP Ann Src, ZZP Bob Src:Zz Bob:true:ZZP Bob Src, ZZP Sales rep 7:Sales rep 7:false:-',
         'the view: the sellers linked by their label, the store and the empty row with their own: ' || pg_temp.zz_view();
  assert (select person_id from crm_rep_aliases where alias = 'ZZP Ann Old') = ann, 'the old spelling follows its seller';
  -- a write gives back the view's row (RETURNING): the id given, the person linked by the table's trigger
  insert into crm_sales_reps(source_name, label, active) values ('ZZP Bob Two', 'Zz Bob', false) returning id, person_id, active into n, v_p, v_on;
  assert n is not null and v_p = bob and v_on, 'an insert gives back the row as the view shows it (linked to Bob, active as he is)';
  update crm_sales_reps set source_name = 'ZZP Bob Three' where id = n returning source_name into v_t;
  assert v_t = 'ZZP Bob Three', 'an update gives back the row';
  delete from crm_sales_reps where id = n returning source_name into v_t;
  assert v_t = 'ZZP Bob Three' and not exists (select 1 from crm_rep_names where id = n), 'a delete gives back the row and reaches the table';

  -- ---- "active" and the label follow the person
  update board_users set active = false where id = bob;
  assert (select active from crm_sales_reps where source_name = 'ZZP Bob Src') = false, 'Bob switched off: not active in the list';
  assert (select active from crm_rep_names where source_name = 'ZZP Bob Src'), '... the stored row is untouched';
  assert (select person_id from crm_rep_names where source_name = 'ZZP Bob Src') = bob, '... and keeps its person';
  update board_users set active = true, sells = false where id = bob;
  assert (select active from crm_sales_reps where source_name = 'ZZP Bob Src') = false, 'Bob no longer sells: not active in the list';
  update board_users set sells = true where id = bob;
  assert (select active from crm_sales_reps where source_name = 'ZZP Bob Src'), 'Bob sells again: active';

  -- ---- a sales rep name changed in Access renames the seller, and never relinks or unlinks
  d := acc_save_person('ZZP Admin', jsonb_build_object('person_id', ann, 'rep', 'Zz Anna'));
  assert (select label = 'Zz Anna' and person_id = ann from crm_sales_reps where source_name = 'ZZP Ann Src'), 'the view shows the new label, the link stays';
  assert (select label = 'Zz Ann' and person_id = ann from crm_rep_names where source_name = 'ZZP Ann Src'), 'the stored label is as it was';
  assert (select person_id from crm_rep_aliases where alias = 'ZZP Ann Old') = ann, 'the old spelling keeps her';
  -- her old label is still the stored label of her row: it still reads as her, and no one else may take it
  assert acc_person_of('Zz Ann', 'seller') = ann and acc_person_of(' zz ann ', 'person') = ann and acc_person_of('Zz Anna', 'seller') = ann,
         'renamed: the old label (stored on her row) and the new one read as her';
  assert acc_seller_pick('Zz Ann', 'zz') = ann, 'renamed: picking by the old label is her';
  begin
    perform acc_save_person('ZZP Admin', jsonb_build_object('person_id', bob, 'rep', 'Zz Ann'));
    assert false, 'not reached';
  exception when raise_exception then
    assert sqlerrm = 'Someone else already has that sales rep name.', 'renamed: her old label is refused for Bob: ' || sqlerrm;
  end;
  assert (select crm_rep_label from board_users where id = bob) = 'Zz Bob', '... and Bob keeps his';
  -- the same for a person who does not sell (checked before the write: no read-back for a non-seller)
  begin
    perform acc_save_person('ZZP Admin', jsonb_build_object('person_id', pg_temp.zz_id('ZZP Admin'), 'rep', 'zz ann'));
    assert false, 'not reached';
  exception when raise_exception then
    assert sqlerrm = 'Someone else already has that sales rep name.', 'renamed: her old label is refused for a non-seller: ' || sqlerrm;
  end;
  assert (select crm_rep_label from board_users where name = 'ZZP Admin') is null, '... and nothing saved';
  -- a row with her new label and no person is linked to her; a row already someone's is never moved
  insert into crm_sales_reps(source_name, label, active) values ('ZZP Anna Two', 'Zz Anna', false);
  assert (select person_id from crm_rep_names where source_name = 'ZZP Anna Two') = ann, 'a new row with her label: hers';
  d := acc_save_person('ZZP Admin', jsonb_build_object('person_id', ann, 'rep', 'Zz Ann'));
  assert (select count(*) from crm_rep_names where person_id = ann) = 2, 'renamed back: both rows stay hers';
  d := acc_save_person('ZZP Admin', jsonb_build_object('person_id', ann, 'active', false));
  assert (select count(*) from crm_rep_names where person_id = ann) = 2, 'switched off: her rows stay hers';
  assert (select bool_and(not active) from crm_sales_reps where person_id = ann), '... and show as not active';
  d := acc_save_person('ZZP Admin', jsonb_build_object('person_id', ann, 'active', true));
  -- a person given the label of a row with no person links it
  update board_users set crm_rep_label = 'Sales rep 7', sells = false where name = 'ZZP Admin';
  assert (select person_id from crm_rep_names where source_name = 'ZZP Sales rep 7') = pg_temp.zz_id('ZZP Admin'), 'an empty row is linked by its label';
  assert (select label = 'Sales rep 7' and not active from crm_sales_reps where source_name = 'ZZP Sales rep 7'), 'shown as the person (who does not sell)';
  update board_users set crm_rep_label = 'Zz Admin' where name = 'ZZP Admin';
  assert (select person_id from crm_rep_names where source_name = 'ZZP Sales rep 7') = pg_temp.zz_id('ZZP Admin'), '... and kept when the person''s label changes';
  update crm_sales_reps set person_id = null where source_name = 'ZZP Sales rep 7';
  update board_users set crm_rep_label = null where name = 'ZZP Admin';
  -- a row's own label changed keeps its person; the store row keeps its own
  update crm_sales_reps set label = 'Zz Bob Renamed' where source_name = 'ZZP Bob Src';
  assert (select label = 'Zz Bob Renamed' and person_id = bob from crm_rep_names where source_name = 'ZZP Bob Src'), 'a label written to the list is stored, the person kept';
  assert (select label from crm_sales_reps where source_name = 'ZZP Bob Src') = 'Zz Bob', 'the view still shows the person''s label';
  update crm_sales_reps set label = 'Zz Bob' where source_name = 'ZZP Bob Src';
  update crm_sales_reps set active = false where source_name = 'ZZP Sales rep 7';
  assert (select label = 'Sales rep 7' and not active from crm_rep_names where source_name = 'ZZP Sales rep 7'), 'an update of "active" alone leaves the stored label';
  assert pg_temp.zz_view() like 'Unassigned:Shared (store):true:-, %', 'the store keeps its own label and "active"';

  -- ---- acc_person_of reads every spelling as before (as the stored table read it), and the store is no one
  assert acc_person_of('ZZP Ann Src', 'seller') = ann and acc_person_of('zzp ann old', 'seller') = ann and acc_person_of(' Zz Ann ', 'seller') = ann
     and acc_person_of('ZZP Bob Src', 'seller') = bob and acc_person_of('Zz Bob', 'seller') = bob and acc_person_of('Zz Bob', 'person') = bob,
         'source names, old spellings and labels read as their person';
  assert acc_person_of('Unassigned', 'seller') is null and acc_person_of('Shared (store)', 'seller') is null and acc_person_of('ZZP Sales rep 7', 'seller') is null,
         'the store and the empty row: no one';
  assert acc_seller_pick('Zz Ann', 'zz') = ann and acc_seller_pick('Shared (store)', 'zz') is null, 'picking still works';

  -- ---- the Colibri import: a seller it has never seen is added through the view, and its undo takes it away
  insert into crm_clients(client_id, record_type, name_colibri, client_owner) values ('ZZP4-1', 'client', 'Zz Four One', 'ZZP Ann Src');
  insert into crm_import_batches(created_by, period_from, period_to) values ('ZZP test', '2037-05-01', '2037-05-31') returning id into v_b;
  insert into crm_import_lines(batch_id, row_no, sold_at, name_raw, name_key, item, article, qty, gross, discount_pct, net) values
    (v_b, 1, '2037-05-03', 'Zz Four One', crm_name_key('Zz Four One'), 'ZZ ring', 'ZZP4-A', 1, 500000, 0, 500000);
  insert into crm_import_sales(batch_id, row_no, sold_at, item, article, qty, seller, gross, net, discount_pct) values
    (v_b, 1, '2037-05-03', 'ZZ ring', 'ZZP4-A', 1, 'ZZP New Colibri', 500000, 500000, 0);
  select coalesce(max(substring(label from 'Sales rep (\d+)')::int), 0) into n from crm_sales_reps;
  -- (quarantined by follow-up 5.5 and refused by the frozen purchase history: run as the owner with the freeze off, to show
  -- that the kept text still works)
  perform pg_temp.zz_history_open();
  perform crm_import_apply(v_b, 'ZZP test');
  perform pg_temp.zz_history_close();
  assert (select label = 'Sales rep ' || (n + 1) and not active and person_id is null from crm_sales_reps where source_name = 'ZZP New Colibri'),
         'the import added the new seller (next label, not active) through the view: '
         || coalesce((select label || ':' || active from crm_sales_reps where source_name = 'ZZP New Colibri'), 'none');
  assert exists (select 1 from crm_rep_names where source_name = 'ZZP New Colibri'), '... into the table';
  perform pg_temp.zz_history_open();
  perform crm_import_undo(v_b, 'ZZP test');
  perform pg_temp.zz_history_close();
  assert not exists (select 1 from crm_rep_names where source_name = 'ZZP New Colibri'), 'the undo took it away again';
  -- a delete through the view
  delete from crm_sales_reps where source_name = 'ZZP Anna Two';
  assert not exists (select 1 from crm_rep_names where source_name = 'ZZP Anna Two'), 'a delete reaches the table';
end $$;

-- ======================================================================================================
-- Part 2: the rollback (twice): the table under its old name, as 03b4 left it; then the migration (twice)
-- ======================================================================================================
select string_agg(source_name || ':' || label || ':' || active || ':' || coalesce(person_id::text, '-'), ', ' order by id) as stored from crm_rep_names \gset
select set_config('zz.stored', :'stored', true) as a \gset zz_
:rollback_body
;
:rollback_body
;
do $$
begin
  assert (select relkind from pg_class where oid = 'public.crm_sales_reps'::regclass) = 'r' and to_regclass('public.crm_rep_names') is null,
         'rollback: crm_sales_reps is the table again';
  assert (select string_agg(source_name || ':' || label || ':' || active || ':' || coalesce(person_id::text, '-'), ', ' order by id) from crm_sales_reps)
       = current_setting('zz.stored'), 'rollback: the stored rows, unchanged';
  assert exists (select 1 from pg_trigger where tgname = 'crm_sales_reps_person_link' and tgrelid = 'public.crm_sales_reps'::regclass), 'rollback: its triggers, by their old names';
  assert to_regprocedure('public.acc_seller_list_write()') is null, 'rollback: the write trigger''s function is gone';
  assert (select prosrc like '%lower(btrim(r.label)) = any (v_labels)%' and prosrc not like '%crm_rep_names%'
            from pg_proc where oid = 'public.acc_fill_seller_list_links()'::regprocedure), 'rollback: the seller list trigger as after 03b4';
  assert (select prosrc like '%lower(btrim(t.owner)) = v_name%' from pg_proc where oid = 'public.acc_tasks_of(text,uuid,uuid)'::regprocedure), 'rollback: tasks by name';
  assert acc_person_of('ZZP Ann Old', 'seller') = pg_temp.zz_id('ZZP Ann Src') and acc_person_of('Zz Ann', 'seller') = pg_temp.zz_id('ZZP Ann Src'),
         'rollback: the resolver reads the table';
  assert (select count(*) from lock_open_objects()) = 0, 'rollback: nothing open';
end $$;
-- the fixtures go, so that the counts and the shape can be compared with the built database
delete from crm_rep_aliases where alias like 'ZZP%';
delete from crm_sales_reps where source_name like 'ZZP%' or (source_name = 'Unassigned' and current_setting('zz.store_added', true) = 'yes');
:migration_body
;
:migration_body
;
do $$
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_new'),
         format(E'run again: the objects are the built database''s:\n%s\nand not\n%s', pg_temp.zz_objects(), current_setting('zz.objects_new'));
  assert (select count(*) from crm_sales_reps) = (select count(*) from crm_rep_names), 'run again: one row per stored row';
end $$;
select (select count(*) from crm_sales_reps) = :reps_before as same_count \gset
\set QUIET off
select case when :'same_count' = 't' then 'acc_t4 ok' else 'acc_t4 FAILED: the list has another number of rows' end as result;
rollback;
