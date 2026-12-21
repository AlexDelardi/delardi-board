-- People, wave 5, slice 3b: the five steps one at a time (20261230_acc_w5_03b1_foundation.sql to _03b5_tasks_list.sql).
-- The go-live runs the five pastes one after the other while the services keep running, so the database must work
-- after EACH step, not only after the last: a step must not include a function file whose current text needs an
-- object a later step makes (03b1 once included pos_ticket_detail, whose text calls pos_seller_label from 03b2: every
-- open of a ticket would have failed between the two steps). This test undoes the five steps (their rollbacks, 03b5
-- first) down to 5.3a's state, lays invented fixtures, and then, before any step and after each one, calls what the
-- live services call: the till (pos_post_sale and pos_suspend, each undone again, pos_ticket_detail on a ticket and on
-- the sale just posted, pos_ticket_list, pos_drafts_list), Performance (perf_month, perf_incentive, perf_my, perf_sellers),
-- the CRM (crm_cockpit, crm_insights), Access (acc_person_json, acc_save_person undone again, acc_tasks_of) and Tasks
-- (tsk_snapshot, tsk_save undone again). Each call that raises is listed with its step; the test fails on any.
-- Invented fixtures only: people and sellers 'ZZP ...', pieces ZZP5.*, tasks 'Zz ...'. Everything is rolled back.
\set QUIET on
\set rollback_b1_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b1_foundation_rollback.sql`
\set rollback_b2_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b2_till_rollback.sql`
\set rollback_b3_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b3_perf_rollback.sql`
\set rollback_b4_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b4_crm_rollback.sql`
\set rollback_b5_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b5_tasks_list_rollback.sql`
\set b1_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b1_foundation.sql db/migrations/archive/20261230_acc_w5_03b1_foundation.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b2_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b2_till.sql db/migrations/archive/20261230_acc_w5_03b2_till.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b3_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b3_perf.sql db/migrations/archive/20261230_acc_w5_03b3_perf.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b4_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b4_crm.sql db/migrations/archive/20261230_acc_w5_03b4_crm.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b5_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b5_tasks_list.sql db/migrations/archive/20261230_acc_w5_03b5_tasks_list.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) renamed and froze the CRM's copy of the sales, which the older
-- steps and their rollback files still name (crm_transactions). Its rollback runs before theirs, and its migration
-- again after they are applied again (as production got them: db/dev/make_paste.sh --body).
\set rollback_55_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_05_freeze_copy_rollback.sql`
\set m55_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270101_ops_w5_05_freeze_copy.sql db/migrations/archive/20270101_ops_w5_05_freeze_copy.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

-- ---- down to 5.3a's state, as the go-live starts from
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

-- ---- helpers
create function pg_temp.zz_id(p text) returns uuid language sql as $$ select id from board_users where name = p $$;
create sequence pg_temp.zz_serial;
-- a sale of one new piece by p_seller, with a line of its own seller p_line (or none), paid in cash
create function pg_temp.zz_sale(p_seller text, p_line text) returns jsonb language plpgsql as $$
declare pc uuid;
begin
  insert into ops_pieces(store_id, brand, serial, state, price_uzs)
  values (1, 'ZZP Brand', 'ZZP5.' || lpad(nextval('pg_temp.zz_serial')::text, 4, '0'), 'in_stock', 1000000) returning piece_id into pc;
  return jsonb_build_object('walk_in', true, 'seller', p_seller,
    'lines', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('piece_id', pc, 'price_uzs', 1000000, 'discount_pct', 0, 'seller', p_line))),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 1000000)));
end $$;
-- what the services call, each in a block of its own; a write is undone again (the sentinel ZZ999). Gives the calls
-- that raised, one line each, named with the step.
create function pg_temp.zz_smoke(p_step text) returns text[] language plpgsql as $$
declare
  bad text[] := '{}';
  sel uuid := pg_temp.zz_id('ZZP Step Sel');
  t0 uuid := current_setting('zz.ticket')::uuid;
  m date := date '2036-02-01';
  r jsonb;
  c text;
begin
  foreach c in array array['pos_ticket_detail', 'pos_ticket_list', 'pos_drafts_list', 'perf_month', 'perf_incentive',
                           'perf_my', 'perf_sellers', 'crm_cockpit', 'crm_insights', 'acc_person_json', 'acc_tasks_of',
                           'tsk_snapshot'] loop
    begin
      case c
        when 'pos_ticket_detail' then
          r := pos_ticket_detail(t0);
          if r->'ticket' is null then raise exception 'no ticket'; end if;
        when 'pos_ticket_list' then perform pos_ticket_list('{"seller":"ZZP Step S."}'::jsonb);
        when 'pos_drafts_list' then perform pos_drafts_list('live');
        when 'perf_month' then perform perf_month(m, 1::smallint);
        when 'perf_incentive' then perform perf_incentive(m, 1::smallint);
        when 'perf_my' then perform perf_my('ZZP Step Sel', m, null, 1::smallint);
        when 'perf_sellers' then perform perf_sellers();
        when 'crm_cockpit' then perform crm_cockpit('ZZP Step S.', m, 30);
        when 'crm_insights' then perform crm_insights(false);
        when 'acc_person_json' then perform acc_person_json(sel);
        when 'acc_tasks_of' then perform acc_tasks_of('ZZP Step Admin', sel);
        when 'tsk_snapshot' then perform tsk_snapshot('ZZP Step Admin');
      end case;
    exception when others then
      bad := bad || format('%s: %s: %s', p_step, c, sqlerrm);
    end;
  end loop;
  -- the writes, each undone again
  foreach c in array array['pos_post_sale', 'pos_suspend', 'acc_save_person', 'tsk_save'] loop
    begin
      case c
        when 'pos_post_sale' then
          r := pos_post_sale(pg_temp.zz_sale('ZZP Step S.', 'ZZP Step S.'), 'ZZP test');
          r := pos_ticket_detail((r->>'ticket_id')::uuid);
          if r->'ticket' is null or jsonb_array_length(r->'lines') <> 1 then raise exception 'the sale just posted: no detail'; end if;
        when 'pos_suspend' then perform pos_suspend(pg_temp.zz_sale('ZZP Step S.', null) - 'payments', 'ZZP test');
        when 'acc_save_person' then perform acc_save_person('ZZP Step Admin', jsonb_build_object('person_id', sel, 'role', 'ZZP role ' || p_step));
        when 'tsk_save' then
          perform tsk_save('ZZP Step Admin', jsonb_build_object('scope_id', current_setting('zz.scope')::smallint, 'title', 'Zz step task', 'owner', 'ZZP Step Sel'));
      end case;
      raise exception using errcode = 'ZZ999', message = 'undo';
    exception
      when sqlstate 'ZZ999' then null;
      when others then bad := bad || format('%s: %s: %s', p_step, c, sqlerrm);
    end;
  end loop;
  return bad;
end $$;
-- the calls that raised so far, kept across the steps
select set_config('zz.bad', '{}', true) as a \gset zz_
create function pg_temp.zz_check(p_step text) returns void language plpgsql as $$
begin
  perform set_config('zz.bad', (current_setting('zz.bad')::text[] || pg_temp.zz_smoke(p_step))::text, true);
end $$;

-- ---- fixtures, on 5.3a's state: a seller on the list, an admin, the till live, one ticket posted by the old till
do $$
declare r jsonb;
begin
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set shop_address = 'ZZP street 1', shop_address_ru = 'ZZP улица 1', main_ticket_no = 'till';
  perform pos_set_mode('live', 'ZZP test');
  insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_manage_access, can_use_floor_tasks, can_manage_tasks, can_view_crm, can_view_my_performance) values
    ('ZZP Step Sel',   'zzp5-hash-s', true, true,  'ZZP Step S.', false, true, false, false, true),
    ('ZZP Step Admin', 'zzp5-hash-a', true, false, null,          true,  true, true,  true,  true);
  insert into crm_sales_reps(source_name, label, active) values ('ZZP STEP SEL', 'ZZP Step S.', true);
  insert into crm_sales_reps(source_name, label, active) select 'Unassigned', 'Shared (store)', true
   where not exists (select 1 from crm_sales_reps where source_name = 'Unassigned');
  r := pos_post_sale(pg_temp.zz_sale('ZZP Step S.', null), 'ZZP test');
  perform set_config('zz.ticket', r->>'ticket_id', true);
  perform set_config('zz.scope', (select min(scope_id)::text from tsk_scopes where ribbon = 'floor'), true);
  assert current_setting('zz.scope') <> '', 'fixtures: a floor scope';
end $$;

-- ---- before any step (5.3a), then after each step
select pg_temp.zz_check('5.3a');
:b1_body
;
select pg_temp.zz_check('after 03b1');
:b2_body
;
select pg_temp.zz_check('after 03b2');
:b3_body
;
select pg_temp.zz_check('after 03b3');
:b4_body
;
select pg_temp.zz_check('after 03b4');
:b5_body
;
-- follow-up 5.5 again, on top
:m55_body
;
select pg_temp.zz_check('after 03b5');
do $$
begin
  assert to_regclass('public.crm_rep_names') is not null, 'the five steps are applied again';
  assert current_setting('zz.bad')::text[] = '{}'::text[],
         E'calls that raised between the steps:\n' || array_to_string(current_setting('zz.bad')::text[], E'\n');
end $$;
\set QUIET off
select 'acc_t5 ok' as result;
rollback;
