-- CRM and Cash Registry, wave 6, slice 6.4 (20270103_crm_01_two_letter_names.sql): a client's name needs two letters of any
-- script. crm_client_add by itself and through the sale (training and live); the sentence of the refusal word for word as
-- before; the step twice, its rollback twice and the step again leave every record and suspended sale byte for byte; a
-- new client held with a suspended sale from before the step still posts.
-- Invented fixtures (names "Zz …", «Ян», "Li"; serials ZZ.05.…). Everything is rolled back; the client-number sequence is
-- put back at the end (a rollback does not undo a sequence).
\set QUIET on
set client_min_messages = warning;
-- the step as production gets it, and its rollback, without their own "begin;" and "commit;", to run inside this test
\set step_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270103_crm_01_two_letter_names.sql db/migrations/archive/20270103_crm_01_two_letter_names.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set step_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/crm_two_letter_names_rollback.sql`
select last_value as prs_last, is_called as prs_called from public.crm_client_prs_seq \gset
begin;
alter sequence pos_ticket_no_seq restart;
alter sequence pos_training_no_seq restart;

-- what crm_client_add says to a name: 'ok', or its refusal; nothing it did stays
create function pg_temp.zz_add(p_name text) returns text language plpgsql as $$
begin
  begin
    perform crm_client_add(jsonb_build_object('name', p_name, 'force', true), 'Zz Clerk');
    raise exception using errcode = 'ZZRAN', message = 'ok';
  exception when others then return sqlerrm;
  end;
end $$;
-- the function's text and rights; every client, history line and suspended sale
create function pg_temp.zz_fn() returns text language sql as $$
  select md5(pg_get_functiondef(p.oid)) || ' ' || p.proacl::text from pg_proc p where p.oid = 'public.crm_client_add(jsonb,text)'::regprocedure
$$;
create function pg_temp.zz_rows() returns text language sql as $$
  select (select count(*) || ':' || md5(coalesce(string_agg(md5(c::text), '' order by c.client_id), '')) from crm_clients c) || ' '
      || (select count(*) || ':' || md5(coalesce(string_agg(md5(e::text), '' order by e.id), '')) from crm_events e) || ' '
      || (select count(*) || ':' || md5(coalesce(string_agg(md5(d::text), '' order by d.draft_id), '')) from pos_drafts d)
$$;
create function pg_temp.zz_piece(p_serial text) returns uuid language sql as $$
  insert into ops_pieces(store_id, brand, serial, state, price_uzs) values (1, 'T5 Brand', p_serial, 'in_stock', 1000000) returning piece_id;
$$;
create function pg_temp.zz_sale(p_piece uuid, p_client jsonb, p_draft bigint default null) returns jsonb language sql as $$
  select jsonb_build_object('seller', 'T5 Rep', 'new_client', p_client, 'draft_id', p_draft,
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p_piece, 'price_uzs', 1000000)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 1000000)));
$$;
create function pg_temp.zz_suspend(p_piece uuid, p_name text) returns bigint language sql as $$
  select (pos_suspend(jsonb_build_object('seller', 'T5 Rep', 'new_client', jsonb_build_object('name', p_name, 'phone', '+998 90 555 07 07', 'force', true),
    'lines', jsonb_build_array(jsonb_build_object('piece_id', p_piece))), 'Zz Clerk')->>'draft_id')::bigint;
$$;

do $$ begin
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set mode = 'live', main_ticket_no = 'till', cash_notice_uzs = 170000000;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP T5 Source', 'zzp-hash-crm-t5-1', true, true, 'T5 Rep');
  insert into crm_sales_reps(source_name, label, active) values ('ZZP T5 Source', 'T5 Rep', true);
  insert into board_users(name, signin_hash, active, can_view_sales, can_post_sales, can_view_crm, can_edit_crm) values
    ('Zz Clerk', 'zz-hash-crm-t5-2', true, true, true, true, true);
  -- records on file from before, one of them with a name the rule would not take today
  insert into crm_clients(client_id, record_type, record_state, name_colibri) values
    ('DLD-9811', 'client', 'open', 'Zz Karimova Dilnoza'), ('DLD-9812', 'client', 'open', '7 7');
end $$;

---------------------------------------------------------------- 1. the rule
do $$
declare n text;
begin
  foreach n in array array['Ян', 'Li', 'O''B', 'Ў.Қ.', 'Я н', '李明', ' Ян ', 'Zz Ян Ли', repeat('Я', 120)] loop
    assert pg_temp.zz_add(n) = 'ok', format('"%s" is a name: %s', n, pg_temp.zz_add(n));
  end loop;
  foreach n in array array['', '   ', '12', '123', '+998 90 123', '—', '— —', '...', 'Я', 'Я.', 'Я 5', '1L2'] loop
    assert pg_temp.zz_add(n) = 'Write the client''s name.', format('"%s" is no name: %s', n, pg_temp.zz_add(n));
  end loop;
  assert pg_temp.zz_add(null) = 'Write the client''s name.', 'none at all';
  assert pg_temp.zz_add(repeat('Я', 121)) = 'Keep the name under 120 characters.', 'the other end as before';
end $$;

---------------------------------------------------------------- 2. the step, its rollback, and what was there before
select pg_temp.zz_fn() as fn_new, pg_temp.zz_rows() as rows_0 \gset
:step_rollback
;
select pg_temp.zz_fn() as fn_old, pg_temp.zz_rows() as rows_1, pg_temp.zz_add('Ян') as old_yan, pg_temp.zz_add('123') as old_123 \gset
:step_rollback
;
select pg_temp.zz_fn() as fn_old2 \gset
-- with the function of before: three suspended sales with a new client each
select pg_temp.zz_piece('ZZ.05.00001') as p1, pg_temp.zz_piece('ZZ.05.00002') as p2, pg_temp.zz_piece('ZZ.05.00003') as p3, pg_temp.zz_piece('ZZ.05.00004') as p4 \gset
select pg_temp.zz_suspend(:'p1', 'Zz Saidova Malika') as d1, pg_temp.zz_suspend(:'p2', 'Ян') as d2, pg_temp.zz_suspend(:'p3', '123') as d3 \gset
select pg_temp.zz_rows() as rows_2 \gset
:step_body
;
:step_body
;
select pg_temp.zz_fn() as fn_again, pg_temp.zz_rows() as rows_3 \gset
select set_config('zz.fn', concat_ws('|', :'fn_new', :'fn_old', :'fn_old2', :'fn_again'), true) as a, set_config('zz.rows', concat_ws('|', :'rows_0', :'rows_1', :'rows_2', :'rows_3'), true) as b,
       set_config('zz.old', :'old_yan' || '|' || :'old_123', true) as c, set_config('zz.p', concat_ws(' ', :'p1', :'p2', :'p3', :'p4'), true) as d, set_config('zz.d', concat_ws(' ', :'d1', :'d2', :'d3'), true) as e \gset zz_
do $$
declare f text[] := string_to_array(current_setting('zz.fn'), '|'); r text[] := string_to_array(current_setting('zz.rows'), '|');
        p uuid[] := string_to_array(current_setting('zz.p'), ' ')::uuid[]; d bigint[] := string_to_array(current_setting('zz.d'), ' ')::bigint[];
        res jsonb; v text; n0 bigint;
begin
  assert f[1] = f[4] and f[2] = f[3] and f[1] <> f[2], 'the step twice, the rollback twice: one text each ' || current_setting('zz.fn');
  assert split_part(f[1], ' ', 2) = split_part(f[2], ' ', 2), 'the rights stay';
  assert current_setting('zz.old') = 'Write the client''s name.|ok', 'the function of before: ' || current_setting('zz.old');
  assert r[1] = r[2] and r[3] = r[4], 'no client, history line or suspended sale is touched';
  assert (select name_colibri from crm_clients where client_id = 'DLD-9812') = '7 7', 'a name on file that is no name today stays';

  -- the sales suspended before the step: posted with the client they hold
  res := pos_post_sale(pg_temp.zz_sale(p[1], (select new_client from pos_drafts where draft_id = d[1]), d[1]), 'Zz Clerk');
  assert (select name_marketing = 'Zz Saidova Malika' and record_type = 'client' from crm_clients where client_id = res->>'new_client_id'), 'a sale from before posts ' || res::text;
  res := pos_post_sale(pg_temp.zz_sale(p[2], (select new_client from pos_drafts where draft_id = d[2]), d[2]), 'Zz Clerk');
  assert (select name_marketing = 'Ян' from crm_clients where client_id = res->>'new_client_id'), '«Ян», which the function of before refused, posts ' || res::text;
  assert not exists (select 1 from pos_drafts where draft_id in (d[1], d[2])), 'both suspended sales are gone';
  -- one that holds figures for a name: refused with the known sentence, everything stays, and it posts with a name
  begin
    perform pos_post_sale(pg_temp.zz_sale(p[3], (select new_client from pos_drafts where draft_id = d[3]), d[3]), 'Zz Clerk'); v := 'posted';
  exception when others then v := sqlerrm; end;
  assert v = 'Write the client''s name.' and exists (select 1 from pos_drafts where draft_id = d[3])
     and (select state from ops_pieces where piece_id = p[3]) = 'in_stock', '"123" on a sale: ' || v;
  res := pos_post_sale(pg_temp.zz_sale(p[3], '{"name": "Li", "force": true}', d[3]), 'Zz Clerk');
  assert (select name_marketing = 'Li' from crm_clients where client_id = res->>'new_client_id'), 'put right, it posts ' || res::text;

  -- training: the same rule, no record
  update pos_settings set mode = 'training';
  n0 := (select count(*) from crm_clients);
  res := pos_post_sale(pg_temp.zz_sale(p[4], '{"name": "Ян", "force": true}'), 'Zz Clerk');
  assert res->>'ticket_no' like 'T-%' and (select count(*) from crm_clients) = n0, 'training ' || res::text;
  begin perform pos_post_sale(pg_temp.zz_sale(p[4], '{"name": "Я."}'), 'Zz Clerk'); v := 'posted'; exception when others then v := sqlerrm; end;
  assert v = 'Write the client''s name.', 'training refuses as live does: ' || v;
  -- «Ян» on file is found by the next «ян»
  begin perform crm_client_add('{"name": "ян"}', 'Zz Clerk'); v := 'added'; exception when others then v := sqlerrm; end;
  assert v like 'Already on file: PRS-%', 'the same short name is found on file: ' || v;
  assert (select count(*) from lock_open_objects()) = 0, 'nothing is open to the outside roles';
end $$;
rollback;
select setval('public.crm_client_prs_seq', :prs_last, :'prs_called') as x \gset
\set QUIET off
select 'crm_t5 ok' as result;
