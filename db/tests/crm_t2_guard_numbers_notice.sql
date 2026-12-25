-- CRM, wave 3, slice 4 (20261220_crm_w3_4_guard_numbers_notice.sql): a client with purchases cannot be deleted,
-- client numbers come from the two sequences, and every export leaves one notice in Access with no client data.
-- Invented fixtures only (names "Zz …", references ZZD-…). The main block is rolled back. The sequences are not
-- rolled back by a rollback, so their values are kept here first and put back at the end.
\set QUIET on
set client_min_messages = warning;
select last_value as dld_last, is_called as dld_called from public.crm_client_dld_seq \gset
select last_value as prs_last, is_called as prs_called from public.crm_client_prs_seq \gset
-- since wave 5, slice 5.3b step 4 the CRM's views and functions are 5.3b4's: undone first inside this block (its own
-- begin and commit left out), so that this migration can be run again on the state it was written for; 5.3b5 (the
-- seller list as a view) is undone before it, as production would
\set rollback_b4_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b4_crm_rollback.sql`
\set rollback_b5_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b5_tasks_list_rollback.sql`
-- since follow-up 5.5 the CRM's copy of the sales is the frozen crm_purchase_history, and the Colibri refresh this
-- migration holds (crm_import_apply, which writes the copy as crm_transactions) is quarantined: 5.5 is undone first
-- of all, so that this block runs on the state the migration was written for. What 5.5 itself does is tested in
-- ops_t5_freeze_copy.sql.
\set rollback_55_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_05_freeze_copy_rollback.sql`
begin;
:rollback_55_body
;
:rollback_b5_body
;
:rollback_b4_body
;

-- the highest numbers on file, as in production today (DLD-0324, PRS-343), with older ones below them
insert into crm_clients(client_id, record_type, name_colibri) values
  ('DLD-0007', 'client', 'Zz Old Dld'), ('DLD-0324', 'client', 'Zz High Dld'),
  ('PRS-012', 'prospect', 'Zz Old Prs'), ('PRS-343', 'prospect', 'Zz High Prs');
-- the sequences as they are just after being created (an earlier test may have drawn from them; put back at the end)
select setval('public.crm_client_dld_seq', 1, false) as dld_fresh, setval('public.crm_client_prs_seq', 1, false) as prs_fresh \gset
-- the migration run again (as it would be on production) sets the sequences from these
\i db/migrations/archive/20261220_crm_w3_4_guard_numbers_notice.sql

do $$
declare
  v_id text; v_id2 text; ok boolean; v_t text; n int; b bigint; res jsonb; d jsonb; v_log bigint;
begin
  -- ---------------------------------------------------------------- the delete guard
  insert into crm_clients(client_id, record_type, name_colibri) values
    ('ZZD-1', 'client', 'Zz Buyer'), ('ZZD-2', 'client', 'Zz Nobuy'), ('ZZD-3', 'client', 'Zz Keeper'), ('ZZD-4', 'prospect', 'Zz Prospect Buyer');
  insert into crm_transactions(client_id, sold_at, brand, item, qty, net_uzs) values
    ('ZZD-1', date '2030-03-01', 'Zz', 'Ring', 1, 1000000), ('ZZD-4', date '2030-03-02', 'Zz', 'Ring', 1, 2000000);

  n := (select count(*) from crm_events where client_id = 'ZZD-1');
  begin perform crm_set_state('ZZD-1', 'deleted', 'a duplicate', 'Zz Tester'); ok := false;
  exception when others then
    ok := sqlstate = 'P0001' and sqlerrm = 'This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.';
    v_t := sqlerrm;
  end;
  assert ok, format('a client with a purchase is not deleted: %s', v_t);
  assert (select record_state from crm_clients where client_id = 'ZZD-1') = 'open'
     and (select count(*) from crm_events where client_id = 'ZZD-1') = n, 'and nothing changed on it';
  begin perform crm_set_state('ZZD-4', 'deleted', 'a duplicate', 'Zz Tester'); ok := false;
  exception when others then ok := sqlerrm like 'This client has purchases%'; end;
  assert ok, 'a prospect with a purchase line is not deleted either';

  -- without purchases: deleted as before, and restored as before
  perform crm_set_state('ZZD-2', 'deleted', 'a duplicate', 'Zz Tester');
  assert (select record_state = 'deleted' and state_reason = 'a duplicate' from crm_clients where client_id = 'ZZD-2'), 'a client without purchases is deleted';
  perform crm_set_state('ZZD-2', 'open', null, 'Zz Tester');
  assert (select record_state from crm_clients where client_id = 'ZZD-2') = 'open', 'and restored';
  -- the other states are unaffected for a client with purchases
  perform crm_set_state('ZZD-1', 'parked', 'later', 'Zz Tester');
  assert (select record_state from crm_clients where client_id = 'ZZD-1') = 'parked', 'set aside';
  perform crm_set_state('ZZD-1', 'open', null, 'Zz Tester');
  -- merge is unaffected: the purchases move to the record kept, and the merged one is not deleted but merged
  perform crm_merge('ZZD-3', 'ZZD-1', 'same person', 'Zz Tester');
  assert (select record_state from crm_clients where client_id = 'ZZD-1') = 'merged'
     and (select count(*) from crm_transactions where client_id = 'ZZD-3') = 1, 'merge still works on a client with purchases';
  -- the guard reads the purchases as they are: once moved away, the emptied record could be deleted, but a merged
  -- record cannot be changed at all (as before)
  begin perform crm_set_state('ZZD-1', 'deleted', 'a duplicate', 'Zz Tester'); ok := false;
  exception when others then ok := sqlerrm = 'This record was merged into another one and cannot be changed.'; end;
  assert ok, 'a merged record keeps its own refusal';
  -- crm_set_state is the only function that writes record_state = 'deleted'
  assert (select string_agg(p.proname, ', ' order by p.proname) from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prosrc ~* 'record_state\s*=\s*(p_state|''deleted'')') = 'crm_set_state',
         format('who sets the state: %s', (select string_agg(p.proname, ', ') from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prosrc ~* 'record_state\s*=\s*(p_state|''deleted'')'));

  -- ---------------------------------------------------------------- client numbers
  -- two adds by hand: two different numbers, right after the highest, in the old format
  v_id := crm_client_add('{"name": "Zz Number One", "force": true}', 'Zz Tester');
  v_id2 := crm_client_add('{"name": "Zz Number Two", "force": true}', 'Zz Tester');
  assert v_id = 'PRS-344' and v_id2 = 'PRS-345', format('two adds continue after PRS-343: %s, %s', v_id, v_id2);
  assert (select count(*) from crm_clients where client_id in (v_id, v_id2) and record_type = 'prospect' and added_by_hand) = 2, 'both are on file';
  -- a number already on file is passed over, whatever its zeros
  insert into crm_clients(client_id, record_type, name_colibri) values ('PRS-346', 'prospect', 'Zz Taken'), ('PRS-0347', 'prospect', 'Zz Taken Padded');
  v_id := crm_client_add('{"name": "Zz Number Three", "force": true}', 'Zz Tester');
  assert v_id = 'PRS-348', format('taken numbers are skipped: %s', v_id);
  -- a lead from a Telegram load draws from the same sequence: a lead and a hand add get distinct, consecutive numbers
  res := crm_telegram_load('[{"tg": "zz-tg-1", "link": "lead", "name": "Zz Tg Lead", "asof": "2030-05-01"}]', 'Zz Tester', 'zz-test');
  assert (res->>'leads')::int = 1, 'the load made one lead: ' || res::text;
  v_id := (select client_id from crm_telegram_chats where telegram_id = 'zz-tg-1');
  v_id2 := crm_client_add('{"name": "Zz Number Four", "force": true}', 'Zz Tester');
  assert v_id = 'PRS-349' and v_id2 = 'PRS-350', format('a Telegram lead, then a hand add: %s, %s', v_id, v_id2);
  assert (select record_type = 'prospect' and in_telegram and telegram_id = 'zz-tg-1' from crm_clients where client_id = v_id), 'the lead is on file';
  -- DLD: four digits, after DLD-0324
  v_id := crm_next_client_id('DLD');
  assert v_id = 'DLD-0325', format('the next DLD number: %s', v_id);
  -- a Colibri refresh numbers a new client from the same sequence
  update pos_settings set go_live_date = null;
  insert into crm_import_batches(created_by, period_from, period_to) values ('test', '2030-05-01', '2030-05-31') returning id into b;
  insert into crm_import_lines(batch_id, row_no, sold_at, name_raw, name_key, item, article, qty, gross, discount_pct, net) values
    (b, 1, '2030-05-10', 'Zzbrand Newclientov', crm_name_key('Zzbrand Newclientov'), 'ZZ ring', 'ZZ-W34-1', 1, 500000, 0, 500000);
  res := crm_import_apply(b, 'test');
  assert (res->'applied'->>'new_clients')::int = 1, 'the refresh made one client: ' || res::text;
  assert (select client_id from crm_transactions where article = 'ZZ-W34-1') = 'DLD-0326',
         format('the refresh''s new client: %s', (select client_id from crm_transactions where article = 'ZZ-W34-1'));
  -- no old "highest + 1" left in the three functions, nor anywhere else
  assert (select bool_and(p.prosrc like '%crm_next_client_id(%' and p.prosrc not like '%max(substring(client_id%') from pg_proc p
           where p.oid in ('public.crm_client_add(jsonb,text)'::regprocedure, 'public.crm_import_apply(bigint,text)'::regprocedure,
                           'public.crm_telegram_load(jsonb,text,text)'::regprocedure)), 'all three draw from the sequences';
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%max(substring(client_id%'),
         format('no other "highest + 1": %s', (select string_agg(p.proname, ', ') from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prosrc like '%max(substring(client_id%'));
  -- a longer number is written in full, never cut (the old 'FM000' gave "PRS-###" from 1000 on)
  -- (the Telegram load's old lpad(..., 3, '0') cut PRS-1000 to "PRS-100")
  insert into crm_clients(client_id, record_type, name_colibri) values ('PRS-999', 'prospect', 'Zz Prs 999');
  perform setval('public.crm_client_prs_seq', 999, true);
  perform setval('public.crm_client_dld_seq', 9999, true);
  res := crm_telegram_load('[{"tg": "zz-tg-2", "link": "lead", "name": "Zz Tg Lead Two", "asof": "2030-05-01"}]', 'Zz Tester', 'zz-test');
  v_id := (select client_id from crm_telegram_chats where telegram_id = 'zz-tg-2');
  assert v_id = 'PRS-1000' and crm_next_client_id('DLD') = 'DLD-10000', format('past the padding: %s', v_id);
  begin perform crm_next_client_id('ZZZ'); ok := false; exception when others then ok := sqlerrm = 'Unknown client number prefix.'; end;
  assert ok, 'an unknown prefix';
  begin perform crm_next_client_id(null); ok := false; exception when others then ok := sqlerrm = 'Unknown client number prefix.'; end;
  assert ok, 'no prefix';

  -- rights: the service role only
  assert has_sequence_privilege('service_role', 'public.crm_client_dld_seq', 'usage,select,update')
     and has_sequence_privilege('service_role', 'public.crm_client_prs_seq', 'usage,select,update')
     and not has_sequence_privilege('anon', 'public.crm_client_prs_seq', 'usage') and not has_sequence_privilege('authenticated', 'public.crm_client_dld_seq', 'usage'),
         'the sequences are the service role''s';
  assert (select bool_and(has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
                          and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute')
                          and not p.prosecdef and p.proconfig = array['search_path=public, pg_temp'])
            from pg_proc p where p.oid in ('public.crm_next_client_id(text)'::regprocedure, 'public.crm_client_add(jsonb,text)'::regprocedure,
                                           'public.crm_import_apply(bigint,text)'::regprocedure, 'public.crm_set_state(text,text,text,text)'::regprocedure,
                                           'public.crm_export_record(text,text,jsonb,integer,boolean)'::regprocedure,
                                           'public.crm_telegram_load(jsonb,text,text)'::regprocedure)), 'the functions are the service role''s, as before';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing is open to the outside roles';
end $$;

-- run once more, the migration never lowers a sequence: it keeps a number already drawn (PRS-1000 above), even
-- though the highest on file is lower
\i db/migrations/archive/20261220_crm_w3_4_guard_numbers_notice.sql
do $$ begin
  assert crm_next_client_id('PRS') = 'PRS-1001' and crm_next_client_id('DLD') = 'DLD-10001', 'run again: not lowered';
end $$;

-- ---------------------------------------------------------------- the export notice, called as crm-api calls it
insert into board_users(name, signin_hash, active, can_manage_access) values ('Zz Exp Admin', 'zz-exp-1', true, true);
create temp table zz_before as select coalesce(max(id), 0) as last_id from sec_notices;
grant select on zz_before to service_role;
set local role service_role;
select crm_export_record('Zz Exporter', 'list', '{"q": "Zz Secret Client +998901234567"}'::jsonb, 12, true) as exp1 \gset
select crm_export_record('  Zz Exporter ', 'birthdays', null, 1, false) as exp2 \gset
reset role;
select set_config('zz.exp1', :'exp1', true) as zz1, set_config('zz.exp2', :'exp2', true) as zz2 \gset
do $$
declare d jsonb;
begin
  assert (select count(*) from sec_notices where id > (select last_id from zz_before)) = 2, 'one notice per export';
  assert (select string_agg(kind || '|' || body || '|' || coalesce(ip, '-') || '|' || person, E'\n' order by id) from sec_notices where id > (select last_id from zz_before))
       = 'crm_export|CRM export by Zz Exporter: client list, 12 rows, with phone numbers.|-|Zz Exporter' || E'\n'
      || 'crm_export|CRM export by Zz Exporter: birthday list, 1 row, without phone numbers.|-|Zz Exporter',
         format('the notices: %s', (select string_agg(body, ' / ' order by id) from sec_notices where id > (select last_id from zz_before)));
  assert not exists (select 1 from sec_notices where id > (select last_id from zz_before) and (body ~ 'Secret|998|DLD-|PRS-' or body ~ '\d{5,}')),
         'no client data, no filter, no phone in a notice';
  -- the export log is as before
  assert (select string_agg(actor || '|' || kind || '|' || filters::text || '|' || rows_out || '|' || with_phones, E'\n' order by id)
            from crm_export_log where id in (current_setting('zz.exp1')::bigint, current_setting('zz.exp2')::bigint))
       = 'Zz Exporter|list|{"q": "Zz Secret Client +998901234567"}|12|true' || E'\n' || 'Zz Exporter|birthdays|{}|1|false', 'the log lines';
  -- Access lists them for the administrator
  d := ntc_list('Zz Exp Admin', 'crm_export');
  assert jsonb_array_length(d->'rows') >= 2 and (d->'rows'->0->>'body') like 'CRM export by Zz Exporter: birthday list%' and not (d->'rows'->0->>'read')::boolean,
         'Access lists the notice, unread: ' || d::text;
end $$ ;
rollback;
select setval('public.crm_client_dld_seq', :dld_last, :'dld_called'::boolean) as dld_back \gset
select setval('public.crm_client_prs_seq', :prs_last, :'prs_called'::boolean) as prs_back \gset

-- ---------------------------------------------------------------- the rollback file, then the migration again
-- The rollback restores the five functions byte for byte (the values are those of the functions before this
-- migration, as db/schema.sql has them; compare with production's before applying, with \r stripped) and drops the
-- new function and the sequences. It commits, so it runs outside the block above; the migration is then applied again.
-- Slice 5.2b step 2 (20261228_ops_w5_02b2_switch_readers.sql) changed functions and views this migration holds: run
-- again on today's database, this migration would put their old texts back. So that slice's rollback file runs first
-- (back to the state this migration's rollback expects), and its migration runs again at the end: the database is
-- then again the one the repository builds (the tests after this one read it), which the last check below asserts.
-- Wave 5, slice 5.3b step 4 (20261230_acc_w5_03b4_crm.sql) changed crm_queue, crm_sale_facts, crm_client_totals_next
-- and seven CRM functions again (the person links): its rollback file runs before that slice's, the slice's migration
-- runs again with those seven function files as they were before 5.3b4 (commit 3ad4626: today's read crm_queue's owner
-- columns, which are not there yet at that point), and 5.3b4's migration runs again on top. 5.3b5 (the seller list as a
-- view) is undone before 5.3b4 and applied again after it.
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) renamed and froze the CRM's copy of the sales and changed six more
-- of that slice's function files: its rollback file runs first of all (the copy is crm_transactions again, which every
-- older file here names), the slice's migration runs with those six files as they were before 5.5 (commit b62b3c1),
-- and 5.5's migration runs again last (as production gets it: db/dev/make_paste.sh --body).
-- Wave 6, slice 6.6b (20270110_acc_w6_01_access.sql) changed crm_export_record after all of these: it is undone before
-- them and applied again after them, in the same way.
\set accw_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270110_acc_w6_01_access.sql db/migrations/archive/20270110_acc_w6_01_access.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set m55_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270101_ops_w5_05_freeze_copy.sql db/migrations/archive/20270101_ops_w5_05_freeze_copy.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set later_body `perl -pe 's{^-- include: (db/functions/([a-z0-9_]+)[.]sql)[ ]*$}{my ($f, $n) = ($1, $2); ($n =~ /^(?:crm_assign_owner|crm_client_add|crm_merge|crm_cockpit|crm_insights|crm_attention_ids|cat_model_buyers)$/) ? qx(git show 3ad4626:$f) : ($n =~ /^(?:pos_void_ticket|crm_brand_canon|ops_sales_compare|ops_sales_compare_detail|ops_load_tickets|ops_link_crm_tickets)$/) ? qx(git show b62b3c1:$f) : qx(cat $f)}e' "$(ls db/migrations/20261228_ops_w5_02b2_switch_readers.sql db/migrations/archive/20261228_ops_w5_02b2_switch_readers.sql 2>/dev/null | head -1)"`
\set b4_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b4_crm.sql db/migrations/archive/20261230_acc_w5_03b4_crm.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b5_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b5_tasks_list.sql db/migrations/archive/20261230_acc_w5_03b5_tasks_list.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
select string_agg(x, ', ' order by x) as later_start from (
  select p.proname || ' ' || md5(p.prosrc) x from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('crm_recompute_purchases', 'crm_merge', 'crm_set_state', 'crm_cockpit', 'cat_model_buyers', 'crm_insights', 'crm_health',
                       'crm_attention_ids', 'crm_brand_canon', 'ops_sales_compare_detail', 'ops_sales_compare', 'crm_category_word', 'crm_export_record')
  union all
  select c.relname || ' ' || md5(pg_get_viewdef(c.oid)) from pg_class c where c.relnamespace = 'public'::regnamespace
     and c.relname in ('crm_lines', 'crm_lines_copy', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now', 'crm_client_totals_next', 'crm_queue')) f \gset
set client_min_messages = warning;
\i db/rollback/acc_w6_01_access_rollback.sql
\i db/rollback/ops_w5_05_freeze_copy_rollback.sql
\i db/rollback/acc_w5_03b5_tasks_list_rollback.sql
\i db/rollback/acc_w5_03b4_crm_rollback.sql
\i db/rollback/ops_w5_02b2_switch_readers_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_new from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('crm_set_state', 'crm_client_add', 'crm_import_apply', 'crm_export_record', 'crm_next_client_id', 'crm_telegram_load') \gset
\i db/rollback/crm_w3_4_guard_numbers_notice_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_rb from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('crm_set_state', 'crm_client_add', 'crm_import_apply', 'crm_export_record', 'crm_next_client_id', 'crm_telegram_load') \gset
select (select count(*) from pg_class where relname in ('crm_client_dld_seq', 'crm_client_prs_seq')) as rb_seqs,
       (select count(*) from lock_open_objects()) as rb_open,
       (select string_agg(p.proname || ' ' || l.lanname, ', ' order by p.proname) from pg_proc p join pg_language l on l.oid = p.prolang
         where p.pronamespace = 'public'::regnamespace and p.proname in ('crm_set_state', 'crm_client_add', 'crm_import_apply', 'crm_export_record')) as rb_lang \gset
begin;
\i db/migrations/archive/20261220_crm_w3_4_guard_numbers_notice.sql
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_again from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('crm_set_state', 'crm_client_add', 'crm_import_apply', 'crm_export_record', 'crm_next_client_id', 'crm_telegram_load') \gset
select (select count(*) from lock_open_objects()) as again_open \gset
select set_config('zz.fn_rb', :'fn_rb', false) as s1, set_config('zz.fn_new', :'fn_new', false) as s2, set_config('zz.fn_again', :'fn_again', false) as s3,
       set_config('zz.rb_lang', :'rb_lang', false) as s4, set_config('zz.counts', :'rb_seqs' || ' ' || :'rb_open' || ' ' || :'again_open', false) as s5 \gset
do $$ begin
  assert current_setting('zz.fn_rb') = 'crm_client_add 2c9cddb094370e821a063068abf2c90e 3282, crm_export_record fc7df145f45fecff3ad975476a155820 330, '
                                    || 'crm_import_apply 2b18bd4d2db567d8284975e5b43777bb 11441, crm_set_state b33dc372bc6c7ce138d6e72559ff7cb9 2028, '
                                    || 'crm_telegram_load a9f47b53b6d94ab618f19fb8a0bd310d 4004',
         'the rollback restores the five functions as they were, and crm_next_client_id is gone: ' || current_setting('zz.fn_rb');
  assert current_setting('zz.rb_lang') = 'crm_client_add plpgsql, crm_export_record sql, crm_import_apply plpgsql, crm_set_state plpgsql',
         'with their languages: ' || current_setting('zz.rb_lang');
  assert current_setting('zz.counts') = '0 0 0', 'sequences left after the rollback, open objects after it and after applying again: ' || current_setting('zz.counts');
  assert current_setting('zz.fn_again') = current_setting('zz.fn_new'), 'applied again, the functions are the same';
  assert crm_next_client_id('PRS') = 'PRS-001' and crm_next_client_id('DLD') = 'DLD-0001', 'and the new sequences start from the highest on file (none here)';
end $$;
-- the later slice's migration again: the database as the repository builds it
begin;
:later_body
;
commit;
begin;
:b4_body
;
commit;
begin;
:b5_body
;
commit;
begin;
:m55_body
;
commit;
begin;
:accw_body
;
commit;
select string_agg(x, ', ' order by x) as later_end from (
  select p.proname || ' ' || md5(p.prosrc) x from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('crm_recompute_purchases', 'crm_merge', 'crm_set_state', 'crm_cockpit', 'cat_model_buyers', 'crm_insights', 'crm_health',
                       'crm_attention_ids', 'crm_brand_canon', 'ops_sales_compare_detail', 'ops_sales_compare', 'crm_category_word', 'crm_export_record')
  union all
  select c.relname || ' ' || md5(pg_get_viewdef(c.oid)) from pg_class c where c.relnamespace = 'public'::regnamespace
     and c.relname in ('crm_lines', 'crm_lines_copy', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now', 'crm_client_totals_next', 'crm_queue')) f \gset
select set_config('zz.later', :'later_start' || '|' || :'later_end', false) as s9 \gset
do $$ begin
  assert split_part(current_setting('zz.later'), '|', 1) = split_part(current_setting('zz.later'), '|', 2),
         'the later slice applied again: its functions and views are as they were: ' || current_setting('zz.later');
end $$;
select 'crm_t2 ok' as result;
