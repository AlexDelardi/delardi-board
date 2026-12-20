-- People, wave 5, slice 3, step 1 (20261229_acc_w5_03a_people_links.sql): one list of people, and a person link
-- beside every seller and owner name.
-- Part 1 runs the rollback file (the state before the step) and lays invented fixtures in it. Part 2 runs the
-- migration and checks the former sellers, "Sells", the seller list's and old spellings' people, the resolver, the
-- backfill (every row linked, no "last changed" date moved), a person named like another seller's source name (the
-- seller columns still link to the seller), the triggers on each of the seven tables and on the seller list, Access's
-- "No passcode" and its refusal to switch such a person on, the ticket detail without the link, and who still shows
-- in the pick lists. Part 3 checks that the migration stops on a label that is already a person's name. Part 4
-- runs the rollback file (twice) and checks the state before the step is back with the other data kept, then the
-- migration twice (it is safe to run again).
-- Since 5.3b1 (20261230_acc_w5_03b1_foundation.sql) the built database is 5.3a and 5.3b1, and since 5.3b2
-- (20261230_acc_w5_03b2_till.sql) 5.3b2 on top, and since 5.3b3 (20261230_acc_w5_03b3_perf.sql) 5.3b3, and since 5.3b4
-- (20261230_acc_w5_03b4_crm.sql) 5.3b4, and since 5.3b5 (20261230_acc_w5_03b5_tasks_list.sql) 5.3b5: Part 1 undoes
-- 5.3b5, 5.3b4, 5.3b3, 5.3b2, then 5.3b1 first (their rollbacks, as production would), Part 2 checks 5.3a alone, and
-- Part 4 ends with 5.3b1, 5.3b2, 5.3b3, 5.3b4, then 5.3b5, each run twice on top, which must give the built database
-- again. The 5.3a migration includes today's function files, so in Part 2 the link triggers run 5.3b1's
-- acc_fill_person_links (a link the writer sets brings the person's name with it) on 5.3a's triggers.
-- Invented fixtures only: people and sellers 'ZZP ...', clients ZZP-*, tickets ZZP-T*, rule pattern ZZP-*, months
-- in 2035. Everything is rolled back: nothing here commits.
\set QUIET on
-- the rollback file and the migration (as production gets it: db/dev/make_paste.sh --body), each without its own
-- "begin;" and "commit;", so that they run inside this test's transaction; the migration from wherever it is now
-- (db/migrations/, or the archive after a baseline refresh)
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03a_people_links_rollback.sql`
\set rollback_b1_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b1_foundation_rollback.sql`
\set rollback_b2_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b2_till_rollback.sql`
\set rollback_b3_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b3_perf_rollback.sql`
\set rollback_b4_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b4_crm_rollback.sql`
\set rollback_b5_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b5_tasks_list_rollback.sql`
\set b5_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b5_tasks_list.sql db/migrations/archive/20261230_acc_w5_03b5_tasks_list.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b4_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b4_crm.sql db/migrations/archive/20261230_acc_w5_03b4_crm.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b3_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b3_perf.sql db/migrations/archive/20261230_acc_w5_03b3_perf.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b2_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b2_till.sql db/migrations/archive/20261230_acc_w5_03b2_till.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b1_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b1_foundation.sql db/migrations/archive/20261230_acc_w5_03b1_foundation.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- Since 5.3b2 the 5.3a migration is run with pos_ticket_detail as 5.3a gave it (db/functions/ at commit 382b54c): today's
-- file reads the line link and pos_seller_label, which 5.3a's state does not have. Since 5.3b5 also with
-- acc_rep_person and acc_fill_seller_list_links as they were before 5.3b5 (commit 6f0f276): today's work on
-- crm_rep_names, which 5.3a's state does not have
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261229_acc_w5_03a_people_links.sql db/migrations/archive/20261229_acc_w5_03a_people_links.sql 2>/dev/null | head -1)" | python3 -c 'import sys, subprocess; s = sys.stdin.read(); old = lambda c, f: subprocess.check_output(["git", "show", c + ":db/functions/" + f + ".sql"], text=True); pairs = [(open("db/functions/" + f + ".sql").read(), old(c, f)) for c, f in (("382b54c", "pos_ticket_detail"), ("6f0f276", "acc_rep_person"), ("6f0f276", "acc_fill_seller_list_links"))]; assert all(s.count(a) == 1 for a, b in pairs); [s := s.replace(a, b) for a, b in pairs]; sys.stdout.write(s)' | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) renamed and froze the CRM's copy of the sales, which the older
-- steps and their rollback files still name (crm_transactions). Its rollback runs before theirs, and its migration
-- again after they are applied again (as production got them: db/dev/make_paste.sh --body).
\set rollback_55_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_05_freeze_copy_rollback.sql`
\set m55_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270101_ops_w5_05_freeze_copy.sql db/migrations/archive/20270101_ops_w5_05_freeze_copy.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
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
-- Part 1: the state before the step, and the fixtures (5.3b5, 5.3b4, 5.3b3, 5.3b2, then 5.3b1 undone first, as their
-- rollbacks say)
-- ======================================================================================================
-- follow-up 5.5 is undone first (see the top of this file)
:rollback_55_body
;
:rollback_b5_body
;
:rollback_b4_body
;
:rollback_b3_body
;
:rollback_b2_body
;
:rollback_b1_body
;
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
    ('ZZP Case',     'zzp-hash-c1', true, null, false, null),
    -- named exactly as a former seller's source name (the collision): a task owner, never that seller
    ('ZZP Kay',      'zzp-hash-k', true, null, false, null),
    -- the store's own label: no "Sells"
    ('ZZP Store Desk', 'zzp-hash-sd', true, 'Shared (Store)', false, null);
  update board_users set can_use_floor_tasks = true where name in ('ZZP Plain', 'ZZP Helper');
  -- the seller list: the current seller, three former sellers (full name, short label; one whose source name is
  -- another person's name), one row nothing names (as the import makes 'Sales rep N'), and the store
  insert into crm_sales_reps(source_name, label, active) values
    ('ZZP Seller A', 'ZZP Seller A', true),
    ('ZZP Former Bee Full', 'ZZP Bee F.', false),
    ('ZZP Former Cee Full', 'ZZP Cee F.', false),
    ('ZZP Kay', 'ZZP Kay K.', false),
    ('ZZP Empty Rep 9', 'ZZP Sales rep 9', false),
    ('Unassigned', 'Shared (store)', true);
  insert into crm_rep_aliases(alias, source_name) values ('zzp bee old', 'ZZP Former Bee Full'), ('ZZP A-alt', 'ZZP Seller A'),
    ('ZZP Store Old', 'Unassigned');

  -- rows that name them, each with a "last changed" date of 2030 (set with the triggers off, here in the test only)
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, status, walk_in, updated_at) values
    (1, 'delardi', 'ZZP-T1', date '2035-10-01', 'ZZP Seller A', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T2', date '2035-10-02', 'ZZP Former Bee Full', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'colibri', 'ZZP-T3', date '2035-10-03', ' zzp former cee full ', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T4', date '2035-10-04', null, 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T5', date '2035-10-05', 'zzp bee old', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T6', date '2035-10-06', 'ZZP Kay', 'posted', true, timestamptz '2030-01-01 00:00+00'),
    (1, 'delardi', 'ZZP-T7', date '2035-10-07', 'zzp store old', 'posted', true, timestamptz '2030-01-01 00:00+00');
  select ticket_id into v_t from ops_tickets where ticket_no = 'ZZP-T1';
  insert into pos_drafts(mode, seller, created_by, updated_at) values
    ('live', 'ZZP Former Bee Full', 'ZZP d1', timestamptz '2030-01-01 00:00+00'),
    ('live', null, 'ZZP d2', timestamptz '2030-01-01 00:00+00');
  insert into perf_seller_months(store_id, month, seller, share_pct, person_id) values
    (1, date '2035-10-01', 'ZZP Former Cee Full', 50, null),
    (1, date '2035-10-01', 'ZZP Seller A', 50, null),
    -- a link that perf_save_month wrote: kept as it is
    (1, date '2035-12-01', 'ZZP Seller A', 100, pg_temp.zz_id('ZZP Seller A'));
  -- a month saved the old way (no share): stays unlinked, as Performance reads it by the seller name
  insert into perf_seller_months(store_id, month, seller, plan_uzs) values (1, date '2035-09-01', 'ZZP Seller A', 1000000);
  insert into perf_seller_rules(pattern, seller) values ('ZZP-PAT', 'ZZP Former Bee Full');
  insert into perf_ticket_marks(ticket_id, seller, updated_by, updated_at) values (v_t, 'ZZP Seller A', 'ZZP test', timestamptz '2030-01-01 00:00+00');
  insert into crm_clients(client_id, record_type, client_owner, assigned_owner) values
    ('ZZP-C1', 'client', 'ZZP Former Cee Full', 'ZZP Seller A'),
    ('ZZP-C2', 'client', 'Unassigned', 'Unassigned'),
    ('ZZP-C3', 'client', null, null),
    ('ZZP-C4', 'client', 'ZZP Seller A', null),
    ('ZZP-C5', 'client', 'zzp kay', 'Shared (store)');
  insert into tsk_tasks(scope_id, title, created_by, owner, helper) values
    (1, 'ZZP task 1', 'ZZP test', 'ZZP Plain', 'ZZP Helper'),
    (1, 'ZZP task 2', 'ZZP test', 'zzp plain', null),
    -- helpers as free text: two people in one, and junk (tsk_tasks.helper stays plain text, no link)
    (1, 'ZZP task 3', 'ZZP test', null, 'ZZP Plain, ZZP Helper'),
    (1, 'ZZP task 4', 'ZZP test', 'ZZP Plain', 'zzp ?? ask later; ZZP Nobody'),
    (1, 'ZZP task 5', 'ZZP test', 'ZZP Kay', null);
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
  kp uuid := pg_temp.zz_id('ZZP Kay'); kf uuid; s uuid := pg_temp.zz_id('ZZP Starter');
  v_t uuid; v_d bigint; v_r bigint; n int; v_j jsonb;
begin
  -- (what the built database has is compared in Part 4, once 5.3b1 has run on top)
  -- ---- the former sellers: made from the seller list, switched off, no rights, no sign-in
  b := pg_temp.zz_id('ZZP Bee F.'); c := pg_temp.zz_id('ZZP Cee F.'); kf := pg_temp.zz_id('ZZP Kay K.');
  assert b is not null and c is not null and kf is not null, 'the three former sellers are people, under their label';
  assert pg_temp.zz_id('ZZP Sales rep 9') is null, 'a seller row nothing names becomes no person';
  assert (select count(*) from board_users) = current_setting('zz.people_old')::int + 3, 'three people added, no more';
  assert (select bool_and(not active and sells and role = 'Former sales executive' and crm_rep_label = name and signin_hash like 'none:%'
                          and passcode_enc is null and passcode_set_at is null)
            from board_users where id in (b, c, kf)), 'former sellers: switched off, selling, their label, a sign-in value of none';
  assert not exists (select 1 from board_users u, jsonb_each(to_jsonb(u)) e where u.id in (b, c, kf) and e.key like 'can\_%' and e.value = 'true'::jsonb),
         'former sellers: no right at all';
  assert (select count(distinct signin_hash) from board_users where id in (b, c, kf)) = 3, 'their sign-in values differ';
  -- sign-in (home/api): signin_hash = sha256 hex of the passcode, and active. Their value is never 64 hex characters.
  assert not exists (select 1 from board_users where id in (b, c, kf) and signin_hash ~ '^[0-9a-f]{64}$'), 'no passcode hash can equal it';
  assert not exists (select 1 from board_users where signin_hash = encode(sha256(''::bytea), 'hex') and active), 'an empty passcode finds no one';
  assert (select count(*) from acc_log where person_id in (b, c, kf)) = 0, 'nothing written to Access''s history';
  -- ---- "Sells": the people with a seller label, but not the store's
  assert (select string_agg(name || '=' || sells, ',' order by name) from board_users where name like 'ZZP%' and active)
       = 'ZZP Case=false,ZZP Helper=false,ZZP Kay=false,ZZP Plain=false,ZZP Seller A=true,ZZP Starter=true,ZZP Store Desk=false', 'sells: the labelled people';
  -- ---- the seller list and the old spellings point at people; the store and the row nothing names at no one
  assert (select string_agg(source_name || '=' || coalesce(person_id::text, '-'), ',' order by source_name) from crm_sales_reps)
       = format('Unassigned=-,ZZP Empty Rep 9=-,ZZP Former Bee Full=%s,ZZP Former Cee Full=%s,ZZP Kay=%s,ZZP Seller A=%s', b, c, kf, a), 'the seller list''s people';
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
  -- the collision: 'ZZP Kay' is a person's name and a former seller's source name
  assert acc_person_of('ZZP Kay', 'seller') = kf and acc_person_of(' zzp KAY ', 'seller') = kf, 'resolver: a seller''s name reads as the seller, not as the person so called';
  assert acc_person_of('ZZP Kay', 'person') = kp and acc_person_of('ZZP Kay') = kp, 'resolver: as a person''s name it is the person';
  assert acc_person_of('ZZP Kay K.', 'seller') = kf, 'resolver: the former seller''s label';
  assert acc_person_of('ZZP Empty Rep 9', 'seller') is null and acc_person_of('ZZP Sales rep 9', 'seller') is null, 'resolver: a seller with no person is no one';
  assert acc_person_of('ZZP Store Old', 'seller') is null and acc_person_of('Shared (store)', 'seller') is null, 'resolver (seller): the store is no one';
  assert acc_person_of('ZZP Plain', 'seller') = p, 'resolver (seller): a person''s name when the seller list does not know it';
  begin
    perform acc_person_of('ZZP Plain', 'other');
    raise exception 'zz: no refusal';
  exception when raise_exception then
    assert sqlerrm = 'acc_person_of: the kind is seller or person', sqlerrm;
  end;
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
       = format('ZZP-T1=%s,ZZP-T2=%s,ZZP-T3=%s,ZZP-T4=-,ZZP-T5=%s,ZZP-T6=%s,ZZP-T7=-', a, b, c, b, kf), 'tickets linked (the collision to the seller, the store''s old spelling to no one)';
  assert (select string_agg(coalesce(seller_id::text, '-'), ',' order by created_by) from pos_drafts where created_by like 'ZZP%') = b || ',-', 'suspended sales linked';
  assert (select string_agg(month || '=' || coalesce(person_id::text, '-'), ',' order by month, seller) from perf_seller_months where seller like 'ZZP%')
       = format('2035-09-01=-,2035-10-01=%s,2035-10-01=%s,2035-12-01=%s', c, a, a), 'the split: empty links filled, the kept one kept, the old way''s month left unlinked';
  assert (select person_id from perf_seller_rules where pattern = 'ZZP-PAT') = b, 'seller rule linked';
  assert (select person_id from perf_ticket_marks where updated_by = 'ZZP test') = a, 'ticket mark linked';
  assert (select string_agg(client_id || '=' || coalesce(client_owner_id::text, '-') || '/' || coalesce(assigned_owner_id::text, '-'), ',' order by client_id)
            from crm_clients where client_id like 'ZZP-%')
       = format('ZZP-C1=%s/%s,ZZP-C2=-/-,ZZP-C3=-/-,ZZP-C4=%s/-,ZZP-C5=%s/-', c, a, a, kf), 'clients linked, the store as no one, the collision to the seller';
  assert (select string_agg(title || '=' || coalesce(owner_id::text, '-'), ',' order by title) from tsk_tasks where title like 'ZZP%')
       = format('ZZP task 1=%s,ZZP task 2=%s,ZZP task 3=-,ZZP task 4=%s,ZZP task 5=%s', p, p, p, kp), 'tasks linked by owner (the collision to the person)';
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
  assert (select seller from ops_tickets where ticket_id = v_t) = 'ZZP Bee F.', 'ticket: ... and brings its person''s name (5.3b1)';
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
  insert into perf_seller_months(store_id, month, seller, plan_uzs) values (1, date '2035-08-01', 'ZZP Seller A', 1000000);
  update perf_seller_months set seller = 'ZZP Former Bee Full' where month = date '2035-08-01';
  assert (select person_id from perf_seller_months where month = date '2035-08-01') is null, 'split: a row saved the old way gets no link, new or renamed';
  delete from perf_seller_months where month = date '2035-08-01';
  -- perf_save_month's own upsert: the link it gives stays
  insert into perf_seller_months(store_id, month, seller, share_pct, person_id) values (1, date '2035-11-01', 'ZZP Former Bee Full', 100, c)
  on conflict (store_id, month, seller) do update set person_id = excluded.person_id;
  -- since 5.3b1 a link given with a name that is another person's brings the linked person's name: a new row
  assert (select person_id from perf_seller_months where month = date '2035-11-01' and seller = 'ZZP Cee F.') = c, 'split: an upsert''s link stays, under its person''s name';
  assert (select person_id from perf_seller_months where month = date '2035-11-01' and seller = 'ZZP Former Bee Full') = b, 'split: the other row is untouched';
  -- a link given with a name that is already that person's keeps the name as written
  insert into perf_seller_months(store_id, month, seller, share_pct, person_id) values (1, date '2035-11-01', 'ZZP A-alt', 50, a)
  on conflict (store_id, month, seller) do update set person_id = excluded.person_id;
  assert (select person_id from perf_seller_months where month = date '2035-11-01' and seller = 'ZZP A-alt') = a, 'split: a name that is the person''s stays as written';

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

  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, status, walk_in) values (1, 'delardi', 'ZZP-T10', date '2035-11-02', 'zzp kay', 'posted', true);
  assert (select seller_id from ops_tickets where ticket_no = 'ZZP-T10') = kf, 'ticket: a new row with the collision name links to the seller';
  insert into tsk_tasks(scope_id, title, created_by, owner) values (1, 'ZZP task 10', 'ZZP test', 'zzp kay');
  assert (select owner_id from tsk_tasks where title = 'ZZP task 10') = kp, 'task: a new row with the collision name links to the person';

  -- ---- the seller list's links stay current
  insert into crm_sales_reps(source_name, label, active) values ('ZZP New Src', ' zzp starter ', true);
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') = s, 'seller row: a new row takes the person whose label it is';
  insert into crm_rep_aliases(alias, source_name) values ('zzp new alt', 'ZZP New Src');
  assert (select person_id from crm_rep_aliases where alias = 'zzp new alt') = s, 'old spelling: a new one takes its seller''s person';
  update crm_sales_reps set label = 'ZZP Label X' where source_name = 'ZZP New Src';
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') is null, 'seller row: a label no one has: no person';
  assert (select person_id from crm_rep_aliases where alias = 'zzp new alt') is null, '... and its old spellings follow';
  update board_users set crm_rep_label = 'zzp label x' where id = p;
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') = p, 'a person given the label: the seller row is theirs';
  assert (select person_id from crm_rep_aliases where alias = 'zzp new alt') = p, '... and its old spellings';
  insert into board_users(name, signin_hash, active, crm_rep_label) values ('ZZP Twin P', 'zzp-hash-tp', true, 'ZZP Label X');
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') is null, 'a second person with the label: no guess';
  update board_users set active = false where name = 'ZZP Twin P';
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') = p, 'the second one switched off: the switched-on one''s';
  update board_users set active = true where name = 'ZZP Twin P';
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') is null, 'switched on again: no guess';
  delete from board_users where name = 'ZZP Twin P';
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') = p, 'the second one deleted: theirs again';
  update board_users set crm_rep_label = 'ZZP Label X ' where id = p;
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') = p, 'the label written again the same: no change';
  update board_users set crm_rep_label = null where id = p;
  assert (select person_id from crm_sales_reps where source_name = 'ZZP New Src') is null
     and (select person_id from crm_rep_aliases where alias = 'zzp new alt') is null, 'the label taken away: no person';
  update crm_rep_aliases set source_name = 'ZZP Seller A' where alias = 'zzp new alt';
  assert (select person_id from crm_rep_aliases where alias = 'zzp new alt') = a, 'old spelling moved to another seller: that seller''s person';
  insert into crm_rep_aliases(alias, source_name, person_id) values ('zzp given alt', 'ZZP Seller A', b);
  assert (select person_id from crm_rep_aliases where alias = 'zzp given alt') = b, 'old spelling: a person the writer gives stays';
  insert into crm_sales_reps(source_name, label, active) values ('Unassigned 2', 'Shared (store)', true), ('ZZP Store 3', 'shared (STORE)', true);
  assert (select count(*) from crm_sales_reps where source_name in ('Unassigned 2', 'ZZP Store 3') and person_id is null) = 2,
         'seller row: the store''s label is no one (even with a person labelled so)';
  delete from crm_rep_aliases where alias in ('zzp new alt', 'zzp given alt');
  delete from crm_sales_reps where source_name in ('ZZP New Src', 'Unassigned 2', 'ZZP Store 3');

  -- ---- Access: a person made without a passcode says so, and is not switched on before one is issued
  assert acc_person_json(b)->>'passcode' = 'none', 'Access: a former seller has no passcode';
  assert acc_person_json(a)->>'passcode' = 'earlier', 'Access: a person with an older passcode as before';
  begin
    update board_users set can_manage_access = true where id = h;
    begin
      perform acc_save_person('ZZP Helper', jsonb_build_object('person_id', b, 'active', true));
      raise exception 'zz: switched on';
    exception when raise_exception then
      assert sqlerrm = 'Issue a passcode first.', sqlerrm;
    end;
    assert not (select active from board_users where id = b), 'Access: still switched off';
    v_j := acc_set_passcode('ZZP Helper', b, repeat('e', 64), 'zzp-enc');
    assert v_j->>'passcode' = 'viewable', 'Access: with a passcode issued it can be looked up';
    v_j := acc_save_person('ZZP Helper', jsonb_build_object('person_id', b, 'active', true));
    assert (v_j->>'active')::boolean, 'Access: then switching on is allowed';
    raise exception 'zz_undo';
  exception when raise_exception then
    if sqlerrm <> 'zz_undo' then raise; end if;
  end;
  assert not (select active from board_users where id = b) and (select signin_hash like 'none:%' from board_users where id = b)
     and not (select can_manage_access from board_users where id = h), 'Access: the trial is undone';

  -- ---- the ticket detail leaves the link out
  v_j := pos_ticket_detail((select ticket_id from ops_tickets where ticket_no = 'ZZP-T1'));
  assert (v_j->'ticket') ? 'seller' and not ((v_j->'ticket') ? 'seller_id'), 'ticket detail: the name, not the link';

  -- ---- who shows where: the former sellers in no pick list and no count of the switched-on
  assert not exists (select 1 from jsonb_array_elements(perf_sellers()) e where (e->>'person_id')::uuid in (b, c, kf)), 'not in the split''s seller list';
  assert exists (select 1 from jsonb_array_elements(perf_sellers()) e where (e->>'person_id')::uuid = a), 'the current seller is';
  assert (select count(*) from board_users where active and can_manage_access)
       = (select count(*) from board_users where active and can_manage_access and id not in (b, c, kf)), 'no administrator added';
end $$;

-- ======================================================================================================
-- Part 3: the migration stops on a former seller's label that is already a person's name, changing nothing
-- ======================================================================================================
select set_config('zz.body', :'migration_body', true) as a \gset zz_
do $$
declare n int := (select count(*) from board_users);
begin
  insert into crm_sales_reps(source_name, label, active) values ('ZZP Former Dee Full', 'ZZP Plain', false);
  -- named on a client: a former seller to add (a row nothing names is not one: 'ZZP Empty Rep 9' in Part 2)
  insert into crm_clients(client_id, record_type, client_owner) values ('ZZP-C10', 'client', 'zzp former dee full');
  begin
    execute current_setting('zz.body');
    raise exception 'the migration went through';
  exception when raise_exception then
    assert sqlerrm = '1 former seller label(s) are empty or already a person''s name: rename first', format('the migration said: %s', sqlerrm);
  end;
  assert (select count(*) from board_users) = n, 'it added no one';
  delete from crm_clients where client_id = 'ZZP-C10';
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
delete from ops_tickets where ticket_no in ('ZZP-T8', 'ZZP-T9', 'ZZP-T10');
delete from pos_drafts where created_by = 'ZZP d3';
delete from perf_seller_months where month = date '2035-11-01';
delete from perf_seller_rules where pattern = 'ZZP-PAT2';
delete from crm_clients where client_id = 'ZZP-C9';
delete from tsk_tasks where title in ('ZZP task 9', 'ZZP task 10');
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

-- ---- the migration, twice, then 5.3b1, 5.3b2, 5.3b3, 5.3b4 and 5.3b5, each twice, on top: the built database again
:migration_body
;
select string_agg(id::text || signin_hash, ',' order by name) as former_ids from board_users where role = 'Former sales executive' \gset
select set_config('zz.former_ids', :'former_ids', true) as a \gset zz_
update board_users set sells = false where name = 'ZZP Starter';
:migration_body
;
:b1_body
;
:b1_body
;
:b2_body
;
:b2_body
;
:b3_body
;
:b3_body
;
:b4_body
;
:b4_body
;
:b5_body
;
:b5_body
;
-- follow-up 5.5 again, on top
:m55_body
;
do $$
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_new'),
         format(E'run again, with 5.3b1, 5.3b2, 5.3b3, 5.3b4 and 5.3b5: the objects are the built database''s:\n%s\nand not\n%s', pg_temp.zz_objects(), current_setting('zz.objects_new'));
  assert (select string_agg(id::text || signin_hash, ',' order by name) from board_users where role = 'Former sales executive') = current_setting('zz.former_ids'),
         'run again: the same former sellers, no new ones';
  assert (select count(*) from board_users) = current_setting('zz.people_old')::int + 3, 'run again: three people added in all';
  assert not (select sells from board_users where name = 'ZZP Starter'), 'run again: "Sells" is set once, not again';
  assert (select seller_id from ops_tickets where ticket_no = 'ZZP-T2') = pg_temp.zz_id('ZZP Bee F.'), 'run again: the links filled';
  assert pg_temp.zz_rows() = current_setting('zz.rows_old'), 'run again: no name and no date changed';
end $$;
\set QUIET off
select 'acc_t2 ok' as result;
rollback;
