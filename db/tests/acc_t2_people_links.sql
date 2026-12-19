-- People, wave 5, slice 3, step 1 (20261229_acc_w5_03a_people_links.sql): one list of people, and a person link
-- beside every seller and owner name.
-- Part 1 runs the rollback file (the state before the step) and lays invented fixtures in it. Part 2 runs the
-- migration and checks the former sellers, "Sells", the seller list's and old spellings' people, the resolver, the
-- backfill (every row linked, no "last changed" date moved), the triggers on each of the seven tables, and who still
-- shows in the pick lists. Part 3 checks that the migration stops on a label that is already a person's name. Part 4
-- runs the rollback file (twice) and checks the state before the step is back with the other data kept, then the
-- migration twice (it is safe to run again).
-- Invented fixtures only: people and sellers 'ZZP ...', clients ZZP-*, tickets ZZP-T*, rule pattern ZZP-*, months
-- in 2035. Everything is rolled back: nothing here commits.
\set QUIET on
-- the rollback file and the migration (as production gets it: db/dev/make_paste.sh --body), each without its own
-- "begin;" and "commit;", so that they run inside this test's transaction; the migration from wherever it is now
-- (db/migrations/, or the archive after a baseline refresh)
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03a_people_links_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261229_acc_w5_03a_people_links.sql db/migrations/archive/20261229_acc_w5_03a_people_links.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

-- ---- helpers
-- the database's shape: every column of the tables the step touches; every trigger, index and reference; every
-- function's text, settings and rights
create function pg_temp.zz_objects() returns text language sql as $$
  select string_agg(x, E'\n' order by x) from (
    select 'column ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') x
      from information_schema.columns where table_schema = 'public'
       and table_name in ('board_users', 'crm_sales_reps', 'crm_rep_aliases', 'ops_tickets', 'pos_drafts', 'perf_seller_months',
                          'perf_seller_rules', 'perf_ticket_marks', 'crm_clients', 'tsk_tasks')
    union all
    select 'trigger ' || tgrelid::regclass || ' ' || pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
    union all
    select 'index ' || indexname || ' ' || indexdef from pg_indexes where schemaname = 'public'
    union all
    select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint
     where connamespace = 'public'::regnamespace
    union all
    select 'function ' || p.oid::regprocedure || ' ' || md5(p.prosrc) || ' ' || coalesce(array_to_string(p.proconfig, ','), '-')
           || ' ' || coalesce(p.proacl::text, '-') || ' ' || p.provolatile::text || p.prosecdef::text
      from pg_proc p where p.pronamespace = 'public'::regnamespace) o
$$;
create function pg_temp.zz_id(p text) returns uuid language sql as $$ select id from board_users where name = p $$;
-- the rows the fixtures hold, names and dates (the link columns are not part of it)
create function pg_temp.zz_rows() returns text language sql as $$
  select concat_ws(E'\n',
    (select string_agg(ticket_no || ':' || coalesce(seller, '-') || ':' || updated_at, ',' order by ticket_no) from ops_tickets where ticket_no like 'ZZP-T%'),
    (select string_agg(coalesce(seller, '-') || ':' || updated_at, ',' order by created_by) from pos_drafts where created_by like 'ZZP%'),
    (select string_agg(month || ':' || seller, ',' order by month, seller) from perf_seller_months where seller like 'ZZP%'),
    (select string_agg(pattern || ':' || seller, ',' order by pattern) from perf_seller_rules where pattern like 'ZZP-%'),
    (select string_agg(seller || ':' || updated_at, ',' order by seller) from perf_ticket_marks where updated_by = 'ZZP test'),
    (select string_agg(client_id || ':' || coalesce(client_owner, '-') || ':' || coalesce(assigned_owner, '-') || ':' || updated_at, ',' order by client_id)
       from crm_clients where client_id like 'ZZP-%'),
    (select string_agg(title || ':' || coalesce(owner, '-') || ':' || coalesce(helper, '-') || ':' || updated_at, ',' order by title)
       from tsk_tasks where title like 'ZZP%'),
    (select string_agg(name || ':' || active || ':' || coalesce(crm_rep_label, '-'), ',' order by name) from board_users where name like 'ZZP%' and role is distinct from 'Former sales executive'),
    (select string_agg(source_name || ':' || label || ':' || active, ',' order by source_name) from crm_sales_reps),
    (select string_agg(alias || ':' || source_name, ',' order by alias) from crm_rep_aliases))
$$;
select pg_temp.zz_objects() as objects_new \gset
select set_config('zz.objects_new', :'objects_new', true) as a \gset zz_

-- ======================================================================================================
-- Part 1: the state before the step, and the fixtures
-- ======================================================================================================
:rollback_body
;
select pg_temp.zz_objects() as objects_old \gset
select set_config('zz.objects_old', :'objects_old', true) as a \gset zz_
do $$
declare v_t uuid;
begin
  assert to_regprocedure('public.acc_person_of(text)') is null, 'before: no resolver';
  assert not exists (select 1 from information_schema.columns where table_name = 'board_users' and column_name = 'sells'), 'before: no "Sells"';
  -- the seller list starts empty here, as the test database is built
  delete from crm_rep_aliases;
  delete from crm_sales_reps;
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  -- people: a current seller (with a seller row), one who starts later (a label, no seller row), a sales person with no
  -- label, a person named as a task helper, and one whose name a second person will share but for its case (Part 2)
  insert into board_users(name, signin_hash, active, crm_rep_label, can_post_sales, role) values
    ('ZZP Seller A', 'zzp-hash-a', true, 'ZZP Seller A', true, 'Sales executive'),
    ('ZZP Starter',  'zzp-hash-s', true, 'ZZP Starter', false, 'Sales executive'),
    ('ZZP Plain',    'zzp-hash-p', true, null, false, 'Sales executive'),
    ('ZZP Helper',   'zzp-hash-h', true, null, false, null),
    ('ZZP Case',     'zzp-hash-c1', true, null, false, null);
  update board_users set can_use_floor_tasks = true where name in ('ZZP Plain', 'ZZP Helper');
  -- the seller list: the current seller, two former sellers (full name, short label), and the store
  insert into crm_sales_reps(source_name, label, active) values
    ('ZZP Seller A', 'ZZP Seller A', true),
    ('ZZP Former Bee Full', 'ZZP Bee F.', false),
    ('ZZP Former Cee Full', 'ZZP Cee F.', false),
    ('Unassigned', 'Shared (store)', true);
  insert into crm_rep_aliases(alias, source_name) values ('zzp bee old', 'ZZP Former Bee Full'), ('ZZP A-alt', 'ZZP Seller A'),
    ('ZZP Store Old', 'Unassigned');

  -- rows that name them, each with a "last changed" date of 2030 (set with the triggers off, here in the test only)
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, status, walk_in, updated_at) values
    (1, 'delardi', 'ZZP-T1', date '2035-10-01', 'ZZP Seller A', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T2', date '2035-10-02', 'ZZP Former Bee Full', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'colibri', 'ZZP-T3', date '2035-10-03', ' zzp former cee full ', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T4', date '2035-10-04', null, 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T5', date '2035-10-05', 'zzp bee old', 'posted', true, timestamptz '2030-01-01 00:00+00');
  select ticket_id into v_t from ops_tickets where ticket_no = 'ZZP-T1';
  insert into pos_drafts(mode, seller, created_by, updated_at) values
    ('live', 'ZZP Former Bee Full', 'ZZP d1', timestamptz '2030-01-01 00:00+00'),
    ('live', null, 'ZZP d2', timestamptz '2030-01-01 00:00+00');
  insert into perf_seller_months(store_id, month, seller, share_pct, person_id) values
    (1, date '2035-10-01', 'ZZP Former Cee Full', 50, null),
    (1, date '2035-10-01', 'ZZP Seller A', 50, null),
    -- a link that perf_save_month wrote: kept as it is
    (1, date '2035-12-01', 'ZZP Seller A', 100, pg_temp.zz_id('ZZP Seller A'));
  insert into perf_seller_rules(pattern, seller) values ('ZZP-PAT', 'ZZP Former Bee Full');
  insert into perf_ticket_marks(ticket_id, seller, updated_by, updated_at) values (v_t, 'ZZP Seller A', 'ZZP test', timestamptz '2030-01-01 00:00+00');
  insert into crm_clients(client_id, record_type, client_owner, assigned_owner) values
    ('ZZP-C1', 'client', 'ZZP Former Cee Full', 'ZZP Seller A'),
    ('ZZP-C2', 'client', 'Unassigned', 'Unassigned'),
    ('ZZP-C3', 'client', null, null),
    ('ZZP-C4', 'client', 'ZZP Seller A', null);
  insert into tsk_tasks(scope_id, title, created_by, owner, helper) values
    (1, 'ZZP task 1', 'ZZP test', 'ZZP Plain', 'ZZP Helper'),
    (1, 'ZZP task 2', 'ZZP test', 'zzp plain', null),
    -- helpers as free text: two people in one, and junk (tsk_tasks.helper stays plain text, no link)
    (1, 'ZZP task 3', 'ZZP test', null, 'ZZP Plain, ZZP Helper'),
    (1, 'ZZP task 4', 'ZZP test', 'ZZP Plain', 'zzp ?? ask later; ZZP Nobody');
  set local session_replication_role = replica;
  update crm_clients set updated_at = timestamptz '2030-01-01 00:00+00' where client_id like 'ZZP-%';
  update tsk_tasks set updated_at = timestamptz '2030-01-01 00:00+00' where title like 'ZZP%';
  set local session_replication_role = origin;
end $$;
select pg_temp.zz_rows() as rows_old \gset
select set_config('zz.rows_old', :'rows_old', true) as a \gset zz_
select count(*) as people_old from board_users \gset
select set_config('zz.people_old', :'people_old', true) as a \gset zz_

-- ======================================================================================================
-- Part 2: the migration
-- ======================================================================================================
:migration_body
;
do $$
declare a uuid := pg_temp.zz_id('ZZP Seller A'); b uuid; c uuid; p uuid := pg_temp.zz_id('ZZP Plain'); h uuid := pg_temp.zz_id('ZZP Helper');
  v_t uuid; v_d bigint; v_r bigint; n int;
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_new'), 'the migration makes what the built database has';
  -- ---- the former sellers: made from the seller list, switched off, no rights, no sign-in
  b := pg_temp.zz_id('ZZP Bee F.'); c := pg_temp.zz_id('ZZP Cee F.');
  assert b is not null and c is not null, 'the two former sellers are people, under their label';
  assert (select count(*) from board_users) = current_setting('zz.people_old')::int + 2, 'two people added, no more';
  assert (select bool_and(not active and sells and role = 'Former sales executive' and crm_rep_label = name and signin_hash like 'none:%'
                          and passcode_enc is null and passcode_set_at is null)
            from board_users where id in (b, c)), 'former sellers: switched off, selling, their label, a sign-in value of none';
  assert not exists (select 1 from board_users u, jsonb_each(to_jsonb(u)) e where u.id in (b, c) and e.key like 'can\_%' and e.value = 'true'::jsonb),
         'former sellers: no right at all';
  assert (select count(distinct signin_hash) from board_users where id in (b, c)) = 2, 'their sign-in values differ';
  -- sign-in (home/api): signin_hash = sha256 hex of the passcode, and active. Their value is never 64 hex characters.
  assert not exists (select 1 from board_users where id in (b, c) and signin_hash ~ '^[0-9a-f]{64}$'), 'no passcode hash can equal it';
  assert not exists (select 1 from board_users where signin_hash = encode(sha256(''::bytea), 'hex') and active), 'an empty passcode finds no one';
  assert (select count(*) from acc_log where person_id in (b, c)) = 0, 'nothing written to Access''s history';
  -- ---- "Sells": the people with a seller label
  assert (select string_agg(name || '=' || sells, ',' order by name) from board_users where name like 'ZZP%' and active)
       = 'ZZP Case=false,ZZP Helper=false,ZZP Plain=false,ZZP Seller A=true,ZZP Starter=true', 'sells: the labelled people';
  -- ---- the seller list and the old spellings point at people; the store at no one
  assert (select string_agg(source_name || '=' || coalesce(person_id::text, '-'), ',' order by source_name) from crm_sales_reps)
       = format('Unassigned=-,ZZP Former Bee Full=%s,ZZP Former Cee Full=%s,ZZP Seller A=%s', b, c, a), 'the seller list''s people';
  assert (select string_agg(alias || '=' || coalesce(person_id::text, '-'), ',' order by alias) from crm_rep_aliases)
       = format('ZZP A-alt=%s,ZZP Store Old=-,zzp bee old=%s', a, b), 'the old spellings'' people';
  -- ---- the resolver
  assert acc_person_of('ZZP Plain') = p, 'resolver: a person''s name';
  assert acc_person_of('  zzp PLAIN ') = p, 'resolver: case and spaces';
  assert acc_person_of('ZZP Bee F.') = b, 'resolver: a label';
  assert acc_person_of('zzp former bee full') = b, 'resolver: a seller''s source name';
  assert acc_person_of('ZZP BEE OLD') = b, 'resolver: an old spelling';
  assert acc_person_of('ZZP A-alt') = a, 'resolver: an old spelling of a current seller';
  assert acc_person_of('Unassigned') is null and acc_person_of(' shared (STORE) ') is null and acc_person_of('ZZP Store Old') is null,
         'resolver: the store is no person';
  assert acc_person_of('') is null and acc_person_of('   ') is null and acc_person_of(null) is null, 'resolver: empty is no person';
  assert acc_person_of('ZZP Nobody') is null, 'resolver: an unknown name';
  assert acc_person_of('zzp CASE') = pg_temp.zz_id('ZZP Case'), 'resolver: one person by case';
  insert into board_users(name, signin_hash, active) values ('zzp case', 'zzp-hash-c2', true);
  assert acc_person_of('ZZP CASE') is null, 'resolver: two people by case: no guess';
  delete from board_users where name = 'zzp case';
  insert into crm_sales_reps(source_name, label, active, person_id) values ('ZZP Twin 1', 'ZZP Twin', false, a), ('ZZP Twin 2', 'ZZP Twin', false, b);
  assert acc_person_of('ZZP Twin') is null, 'resolver: one label, two people: no guess';
  assert acc_person_of('ZZP Twin 2') = b, 'resolver: each source name its own person';
  delete from crm_sales_reps where source_name like 'ZZP Twin%';
  -- ---- the backfill: every row linked, nothing else changed
  assert pg_temp.zz_rows() = current_setting('zz.rows_old'), 'the backfill changed no name and no "last changed" date';
  assert (select string_agg(ticket_no || '=' || coalesce(seller_id::text, '-'), ',' order by ticket_no) from ops_tickets where ticket_no like 'ZZP-T%')
       = format('ZZP-T1=%s,ZZP-T2=%s,ZZP-T3=%s,ZZP-T4=-,ZZP-T5=%s', a, b, c, b), 'tickets linked';
  assert (select string_agg(coalesce(seller_id::text, '-'), ',' order by created_by) from pos_drafts where created_by like 'ZZP%') = b || ',-', 'suspended sales linked';
  assert (select string_agg(month || '=' || person_id, ',' order by month, seller) from perf_seller_months where seller like 'ZZP%')
       = format('2035-10-01=%s,2035-10-01=%s,2035-12-01=%s', c, a, a), 'the split: empty links filled, the kept one kept';
  assert (select person_id from perf_seller_rules where pattern = 'ZZP-PAT') = b, 'seller rule linked';
  assert (select person_id from perf_ticket_marks where updated_by = 'ZZP test') = a, 'ticket mark linked';
  assert (select string_agg(client_id || '=' || coalesce(client_owner_id::text, '-') || '/' || coalesce(assigned_owner_id::text, '-'), ',' order by client_id)
            from crm_clients where client_id like 'ZZP-%')
       = format('ZZP-C1=%s/%s,ZZP-C2=-/-,ZZP-C3=-/-,ZZP-C4=%s/-', c, a, a), 'clients linked, the store as no one';
  assert (select string_agg(title || '=' || coalesce(owner_id::text, '-'), ',' order by title) from tsk_tasks where title like 'ZZP%')
       = format('ZZP task 1=%s,ZZP task 2=%s,ZZP task 3=-,ZZP task 4=%s', p, p, p), 'tasks linked by owner';
  -- the helper is free text: several people or junk in it stopped nothing (the migration got here), and it has no link
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tsk_tasks'
                      and column_name like 'helper%' and column_name <> 'helper'), 'task helper: no link column';
  assert (select string_agg(title || '=' || helper, ',' order by title) from tsk_tasks where title in ('ZZP task 3', 'ZZP task 4'))
       = 'ZZP task 3=ZZP Plain, ZZP Helper,ZZP task 4=zzp ?? ask later; ZZP Nobody', 'task helper: the free text kept as it was';

  -- ---- the triggers: a new row and a changed name take the person; a link set by the writer stays
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, status, walk_in) values (1, 'delardi', 'ZZP-T9', date '2035-11-01', 'ZZP Cee F.', 'posted', true)
  returning ticket_id into v_t;
  assert (select seller_id from ops_tickets where ticket_id = v_t) = c, 'ticket: a new row';
  update ops_tickets set seller = 'ZZP Seller A' where ticket_id = v_t;
  assert (select seller_id from ops_tickets where ticket_id = v_t) = a, 'ticket: a changed name';
  update ops_tickets set note = 'zzp' where ticket_id = v_t;
  assert (select seller_id from ops_tickets where ticket_id = v_t) = a, 'ticket: another change leaves the link';
  update ops_tickets set seller = 'Unassigned' where ticket_id = v_t;
  assert (select seller_id from ops_tickets where ticket_id = v_t) is null, 'ticket: the store is no one';
  update ops_tickets set seller = 'ZZP Nobody', seller_id = b where ticket_id = v_t;
  assert (select seller_id from ops_tickets where ticket_id = v_t) = b, 'ticket: a link the writer sets stays';
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, seller_id, status, walk_in) values (1, 'delardi', 'ZZP-T8', date '2035-11-01', 'ZZP Plain', a, 'posted', true);
  assert (select seller_id from ops_tickets where ticket_no = 'ZZP-T8') = a, 'ticket: a link given on insert stays';

  insert into pos_drafts(mode, seller, created_by) values ('live', 'zzp cee f.', 'ZZP d3') returning draft_id into v_d;
  assert (select seller_id from pos_drafts where draft_id = v_d) = c, 'suspended sale: a new row';
  update pos_drafts set seller = 'ZZP Former Bee Full' where draft_id = v_d;
  assert (select seller_id from pos_drafts where draft_id = v_d) = b, 'suspended sale: a changed name';

  insert into perf_seller_months(store_id, month, seller, share_pct) values (1, date '2035-11-01', 'ZZP Seller A', 100);
  assert (select person_id from perf_seller_months where month = date '2035-11-01' and seller = 'ZZP Seller A') = a, 'split: a new row';
  update perf_seller_months set seller = 'ZZP Former Bee Full' where month = date '2035-11-01' and seller = 'ZZP Seller A';
  assert (select person_id from perf_seller_months where month = date '2035-11-01' and seller = 'ZZP Former Bee Full') = b, 'split: a changed name';
  -- perf_save_month's own upsert: the link it gives stays
  insert into perf_seller_months(store_id, month, seller, share_pct, person_id) values (1, date '2035-11-01', 'ZZP Former Bee Full', 100, c)
  on conflict (store_id, month, seller) do update set person_id = excluded.person_id;
  assert (select person_id from perf_seller_months where month = date '2035-11-01' and seller = 'ZZP Former Bee Full') = c, 'split: an upsert''s link stays';

  insert into perf_seller_rules(pattern, seller) values ('ZZP-PAT2', 'ZZP Seller A') returning rule_id into v_r;
  assert (select person_id from perf_seller_rules where rule_id = v_r) = a, 'seller rule: a new row';
  update perf_seller_rules set seller = 'ZZP Cee F.' where rule_id = v_r;
  assert (select person_id from perf_seller_rules where rule_id = v_r) = c, 'seller rule: a changed name';

  insert into perf_ticket_marks(ticket_id, seller, updated_by) values (v_t, 'ZZP Bee F.', 'ZZP test2');
  assert (select person_id from perf_ticket_marks where ticket_id = v_t) = b, 'ticket mark: a new row';
  update perf_ticket_marks set seller = null where ticket_id = v_t;
  assert (select person_id from perf_ticket_marks where ticket_id = v_t) is null, 'ticket mark: the name taken away';

  insert into crm_clients(client_id, record_type, client_owner, assigned_owner) values ('ZZP-C9', 'client', 'ZZP Former Bee Full', 'ZZP Seller A');
  assert (select client_owner_id = b and assigned_owner_id = a from crm_clients where client_id = 'ZZP-C9'), 'client: a new row';
  update crm_clients set assigned_owner = 'Unassigned' where client_id = 'ZZP-C9';
  assert (select client_owner_id = b and assigned_owner_id is null from crm_clients where client_id = 'ZZP-C9'), 'client: one owner changed, the other kept';
  update crm_clients set client_owner = 'ZZP Seller A', assigned_owner = 'zzp cee f.' where client_id = 'ZZP-C9';
  assert (select client_owner_id = a and assigned_owner_id = c from crm_clients where client_id = 'ZZP-C9'), 'client: both owners changed';

  insert into tsk_tasks(scope_id, title, created_by, owner, helper) values (1, 'ZZP task 9', 'ZZP test', 'ZZP Helper', 'ZZP Plain, ZZP Nobody');
  assert (select owner_id = h from tsk_tasks where title = 'ZZP task 9'), 'task: a new row (a free-text helper stops nothing)';
  update tsk_tasks set owner = 'ZZP Plain', helper = 'junk; ZZP Helper' where title = 'ZZP task 9';
  assert (select owner_id = p from tsk_tasks where title = 'ZZP task 9'), 'task: owner changed';
  update tsk_tasks set updated_at = timestamptz '2031-01-01 00:00+00' where title = 'ZZP task 9';
  update tsk_tasks set owner = 'ZZP Helper' where title = 'ZZP task 9';
  assert (select owner_id = h and updated_at = timestamptz '2031-01-01 00:00+00' from tsk_tasks where title = 'ZZP task 9'),
         'task: the trigger writes no "last changed" date';

  -- ---- who shows where: the former sellers in no pick list and no count of the switched-on
  assert not exists (select 1 from jsonb_array_elements(perf_sellers()) e where (e->>'person_id')::uuid in (b, c)), 'not in the split''s seller list';
  assert exists (select 1 from jsonb_array_elements(perf_sellers()) e where (e->>'person_id')::uuid = a), 'the current seller is';
  assert (select count(*) from board_users where active and can_manage_access)
       = (select count(*) from board_users where active and can_manage_access and id not in (b, c)), 'no administrator added';
end $$;

-- ======================================================================================================
-- Part 3: the migration stops on a former seller's label that is already a person's name, changing nothing
-- ======================================================================================================
select set_config('zz.body', :'migration_body', true) as a \gset zz_
do $$
declare n int := (select count(*) from board_users);
begin
  insert into crm_sales_reps(source_name, label, active) values ('ZZP Former Dee Full', 'ZZP Plain', false);
  n := n;
  begin
    execute current_setting('zz.body');
    raise exception 'the migration went through';
  exception when raise_exception then
    assert sqlerrm = '1 former seller label(s) are empty or already a person''s name: rename first', format('the migration said: %s', sqlerrm);
  end;
  assert (select count(*) from board_users) = n, 'it added no one';
  delete from crm_sales_reps where source_name = 'ZZP Former Dee Full';
  -- a switched-on seller with no person
  insert into crm_sales_reps(source_name, label, active) values ('ZZP Ghost', 'ZZP Ghost', true);
  begin
    execute current_setting('zz.body');
    raise exception 'the migration went through';
  exception when raise_exception then
    assert sqlerrm = '1 switched-on seller(s) in crm_sales_reps have no person whose label (crm_rep_label) is theirs', format('the migration said: %s', sqlerrm);
  end;
  delete from crm_sales_reps where source_name = 'ZZP Ghost';
end $$;

-- ======================================================================================================
-- Part 4: the rollback file (twice), then the migration twice
-- ======================================================================================================
-- the rows the triggers added go first, so that what is left is the fixtures as Part 1 laid them
delete from ops_tickets where ticket_no in ('ZZP-T8', 'ZZP-T9');
delete from pos_drafts where created_by = 'ZZP d3';
delete from perf_seller_months where month = date '2035-11-01';
delete from perf_seller_rules where pattern = 'ZZP-PAT2';
delete from crm_clients where client_id = 'ZZP-C9';
delete from tsk_tasks where title = 'ZZP task 9';
:rollback_body
;
:rollback_body
;
do $$
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_old'),
         format(E'rollback: the database''s shape is as before the step:\n%s\nand not\n%s', pg_temp.zz_objects(), current_setting('zz.objects_old'));
  assert pg_temp.zz_rows() = current_setting('zz.rows_old'), 'rollback: the other data is kept, names and dates as they were';
  assert (select count(*) from board_users) = current_setting('zz.people_old')::int, 'rollback: the former sellers are gone, no one else';
  assert (select person_id from perf_seller_months where month = date '2035-10-01' and seller = 'ZZP Former Cee Full') is null,
         'rollback: a split row''s link to a removed former seller is emptied';
  assert (select person_id from perf_seller_months where month = date '2035-12-01' and seller = 'ZZP Seller A') = pg_temp.zz_id('ZZP Seller A'),
         'rollback: the split''s other links stay';
end $$;
-- a former seller the step added but that something points at is kept
:migration_body
;
insert into acc_log(actor, person_id, person, action) select 'ZZP test', id, name, 'add' from board_users where name = 'ZZP Bee F.';
:rollback_body
;
do $$
begin
  assert exists (select 1 from board_users where name = 'ZZP Bee F.') and not exists (select 1 from board_users where name = 'ZZP Cee F.'),
         'rollback: a former seller named in Access''s history is kept, the other removed';
end $$;
delete from acc_log where actor = 'ZZP test';
delete from board_users where name = 'ZZP Bee F.';

-- ---- the migration, twice
:migration_body
;
select string_agg(id::text || signin_hash, ',' order by name) as former_ids from board_users where role = 'Former sales executive' \gset
select set_config('zz.former_ids', :'former_ids', true) as a \gset zz_
update board_users set sells = false where name = 'ZZP Starter';
:migration_body
;
do $$
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_new'), 'run again: the objects are as before';
  assert (select string_agg(id::text || signin_hash, ',' order by name) from board_users where role = 'Former sales executive') = current_setting('zz.former_ids'),
         'run again: the same former sellers, no new ones';
  assert (select count(*) from board_users) = current_setting('zz.people_old')::int + 2, 'run again: two people added in all';
  assert not (select sells from board_users where name = 'ZZP Starter'), 'run again: "Sells" is set once, not again';
  assert (select seller_id from ops_tickets where ticket_no = 'ZZP-T2') = pg_temp.zz_id('ZZP Bee F.'), 'run again: the links filled';
  assert pg_temp.zz_rows() = current_setting('zz.rows_old'), 'run again: no name and no date changed';
end $$;
\set QUIET off
select 'acc_t2 ok' as result;
rollback;
