-- Catalogue and CRM: a piece reserved for a client (20270122_cat_reserve_01_client.sql): its history, Change, the client's
-- Reservations, merge and delete, the Cockpit's list. Invented fixtures (serials ZZ.RC.*, clients ZZRC-*). Rolled back,
-- with the run of the rollback file and of the migration again: nothing here commits.
\set QUIET on
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/cat_reserve_01_client_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270122_cat_reserve_01_client.sql db/migrations/archive/20270122_cat_reserve_01_client.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;
create function pg_temp.zz_p(p text) returns uuid language sql as $$ select piece_id from public.ops_pieces where serial = 'ZZ.RC.' || p $$;
create function pg_temp.zz_set(p text, p_from text, p_to text, p_client text default null, p_until date default null, p_note text default null, p_since timestamptz default null) returns text language plpgsql as $$
begin
  perform public.cat_set_piece_state(pg_temp.zz_p(p), p_from, p_to, 'Zz Holder', p_note, p_client, p_until,
    coalesce(p_since, (select state_since from public.ops_pieces where serial = 'ZZ.RC.' || p)));
  -- one transaction has one now(): the piece's own time moves on by hand, as it does between two people
  update public.ops_pieces set state_since = clock_timestamp() where serial = 'ZZ.RC.' || p and state = p_to;
  return 'done';
exception when raise_exception then return sqlerrm; end $$;
-- "serial:ended" of what was, or the serials of what is reserved now
create function pg_temp.zz_now(p text) returns text language sql as $$ select coalesce(string_agg(replace(e->>'serial', 'ZZ.RC.', ''), ','), '') from jsonb_array_elements(public.crm_client_reservations(p)->'now') e $$;
create function pg_temp.zz_before(p text) returns text language sql as $$ select coalesce(string_agg(replace(e->>'serial', 'ZZ.RC.', '') || ':' || (e->>'ended'), ','), '') from jsonb_array_elements(public.crm_client_reservations(p)->'before') e $$;
create function pg_temp.zz_said(p text) returns text language plpgsql as $$ begin execute p; return 'done'; exception when raise_exception then return sqlerrm; end $$;
create function pg_temp.zz_sell(p text, p_client text, p_no text) returns uuid language plpgsql as $$
declare v_t uuid; v_l uuid;
begin
  insert into public.ops_tickets(store_id, source, ticket_no, sold_at, status, client_id, walk_in) values (1, 'delardi', p_no, current_date, 'posted', p_client, p_client is null) returning ticket_id into v_t;
  insert into public.ops_ticket_lines(ticket_id, line_no, piece_id, serial_raw, qty, net) values (v_t, 1, pg_temp.zz_p(p), 'ZZ.RC.' || p, 1, 5000000) returning line_id into v_l;
  perform public.ops_apply_ticket_line(v_l, 'Zz Holder');
  return v_t;
end $$;

do $$
declare today constant date := (now() at time zone 'Asia/Tashkent')::date; j jsonb; n int; v_t uuid; v_since timestamptz;
begin
  insert into board_users(name, signin_hash, active, can_view_catalogue, can_reserve_pieces, can_edit_stock, can_view_stock, can_manage_stock, sells, crm_rep_label) values
    ('Zz Holder', 'zz-hash-rc-1', true, true, true, true, true, true, false, null), ('ZZRC Ann', 'zz-hash-rc-2', true, false, false, false, false, false, true, 'Zz Rc Ann');
  insert into crm_sales_reps(id, source_name, label, active) values (9911, 'ZZ RC ANN SRC', 'Zz Rc Ann', true);
  insert into crm_clients(client_id, record_type, name_colibri, client_owner) values
    ('ZZRC-1', 'client', 'Zz Rc One', 'ZZ RC ANN SRC'), ('ZZRC-2', 'client', 'Zz Rc Two', 'ZZ RC ANN SRC'), ('ZZRC-3', 'client', 'Zz Rc Three', null), ('ZZRC-4', 'client', 'Zz Rc Four', null);
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name) values ('ZZ-RC-A', 'ZZ-RC-A', 'Zz Rcbrand', 'jewellery', 'ring', false, 'Zz Rc ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-RC-A-WG', 'ZZ-RC-A', 'WG', false, 1);
  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, state, price_uzs, size)
    select 1, 'Zz Rcbrand', 'ZZ.RC.' || s, 'ZZ-RC-A', 'ZZ-RC-A', 'ZZ-RC-A-WG', 'in_stock', 5000000, '52' from unnest(array['1', '2', '3', '4', '5', '6']) s;

  assert not has_function_privilege('anon', 'public.crm_client_reservations(text)', 'execute') and not has_function_privilege('authenticated', 'public.crm_client_reservations(text)', 'execute')
     and has_function_privilege('service_role', 'public.crm_client_reservations(text)', 'execute') and (select count(*) from lock_open_objects()) = 0, 'closed to the outside';
  assert crm_client_reservations('ZZRC-1') = '{"now":[],"before":[]}', 'nothing yet';

  -- ---- reserved: the piece, its history, the client's page
  assert pg_temp.zz_set('1', 'in_stock', 'reserved', ' zzrc-1 ', today + 3, 'wants to think') = 'done', 'reserve';
  j := crm_client_reservations('ZZRC-1')->'now'->0;
  assert j->>'serial' = 'ZZ.RC.1' and j->>'brand' = 'Zz Rcbrand' and (j->>'until')::date = today + 3 and j->>'note' = 'wants to think' and j->>'by' = 'Zz Holder'
     and (j->>'price_uzs')::bigint = 5000000 and j->>'cat_model_id' = 'ZZ-RC-A' and j->>'cat_variant_id' = 'ZZ-RC-A-WG' and j->>'size' = '52', 'what the page is told: ' || j::text;
  assert (select client_id = 'ZZRC-1' and to_state = 'reserved' from ops_piece_events where piece_id = pg_temp.zz_p('1') order by event_id desc limit 1), 'the history says for whom';

  -- ---- Change: the day, then the note; one reservation all the while; an old page is refused; nothing changed, nothing written
  v_since := (select state_since from ops_pieces where serial = 'ZZ.RC.1');
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'ZZRC-1', today + 9, 'wants to think') = 'done', 'another day';
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'ZZRC-1', today + 1, null, v_since) = 'The piece has changed meanwhile. Look again.', 'the page of before the change';
  n := (select count(*) from ops_piece_events where piece_id = pg_temp.zz_p('1'));
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'zzrc-1', today + 9, ' wants to think ') = 'done', 'the same again';
  assert (select count(*) from ops_piece_events where piece_id = pg_temp.zz_p('1')) = n, 'nothing different';
  assert pg_temp.zz_now('ZZRC-1') = '1' and pg_temp.zz_before('ZZRC-1') = '', 'still one reservation';
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'ZZRC-1', today - 1) = 'The date is in the past.', 'a new day gone by';
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'ZZRC-NOPE', today + 9) = 'No client with that reference.', 'an unknown client';
  assert pg_temp.zz_set('1', 'reserved', 'booked_out', null, null, 'x') = 'That change is not made in the Catalogue.', 'not from reserved to Marketing';
  update ops_pieces set hold_until = today - 2 where serial = 'ZZ.RC.1';
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'ZZRC-1', today - 2, 'called') = 'done', 'a day gone by stays when only the note changes';
  assert pg_temp.zz_said(format('select ops_move_state(%L, ''reserved'', ''Zz Holder'', null, null, null, null, ''manual'', null)', pg_temp.zz_p('1'))) like 'state % is not allowed', 'only as a change';

  -- ---- to another client, and to nobody
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'ZZRC-2', today + 5) = 'done', 'another client';
  assert pg_temp.zz_now('ZZRC-1') = '' and pg_temp.zz_before('ZZRC-1') = '1:changed' and pg_temp.zz_now('ZZRC-2') = '1', 'it moved: ' || pg_temp.zz_before('ZZRC-1');
  assert pg_temp.zz_set('1', 'reserved', 'reserved', null, today + 5) = 'done' and pg_temp.zz_now('ZZRC-2') = '' and pg_temp.zz_before('ZZRC-2') = '1:changed', 'nobody';
  assert pg_temp.zz_set('1', 'reserved', 'in_stock') = 'done', 'back';

  -- ---- how it ended: released; sold to the client after it was put back; sold to somebody else; sold straight from reserved
  assert pg_temp.zz_set('2', 'in_stock', 'reserved', 'ZZRC-1') = 'done' and pg_temp.zz_set('2', 'reserved', 'in_stock') = 'done' and pg_temp.zz_before('ZZRC-1') = '2:released,1:changed', 'released: ' || pg_temp.zz_before('ZZRC-1');
  assert pg_temp.zz_set('2', 'in_stock', 'reserved', 'ZZRC-1') = 'done' and pg_temp.zz_now('ZZRC-1') = '2' and pg_temp.zz_set('2', 'reserved', 'in_stock') = 'done', 'a second time';
  v_t := pg_temp.zz_sell('2', 'ZZRC-1', 'ZZ-RC-T1');
  assert pg_temp.zz_before('ZZRC-1') = '2:bought,2:released,1:changed', 'bought, the last time only: ' || pg_temp.zz_before('ZZRC-1');
  j := crm_client_reservations('ZZRC-1')->'before'->0;
  assert (j->>'ticket_id')::uuid = v_t and j->>'ticket_no' = 'ZZ-RC-T1' and (j->>'sold_at')::date = current_date, 'the ticket: ' || j::text;
  update ops_tickets set status = 'void' where ticket_id = v_t;
  assert pg_temp.zz_before('ZZRC-1') = '2:released,2:released,1:changed', 'a voided sale is none';
  assert pg_temp.zz_set('3', 'in_stock', 'reserved', 'ZZRC-1') = 'done' and pg_temp.zz_set('3', 'reserved', 'in_stock') = 'done', 'third';
  perform pg_temp.zz_sell('3', 'ZZRC-2', 'ZZ-RC-T2');
  assert split_part(pg_temp.zz_before('ZZRC-1'), ',', 1) = '3:released' and pg_temp.zz_before('ZZRC-2') = '1:changed', 'sold to another: nothing said of whom';
  assert pg_temp.zz_set('4', 'in_stock', 'reserved', 'ZZRC-1') = 'done', 'fourth';
  perform pg_temp.zz_sell('4', null, 'ZZ-RC-T3');
  assert split_part(pg_temp.zz_before('ZZRC-1'), ',', 1) = '4:sold', 'sold straight from reserved to nobody named';

  -- ---- reserved in Inventory: the same register. A line of the history that changes nothing does not end it
  perform ops_edit_state(pg_temp.zz_p('5'), 'reserved', 'Zz Holder', 'by hand', 'ZZRC-3', today);
  insert into ops_piece_events(piece_id, from_state, to_state, reason, actor) values (pg_temp.zz_p('5'), 'reserved', 'reserved', 'review_resolved', 'Zz Holder');
  assert pg_temp.zz_now('ZZRC-3') = '5' and pg_temp.zz_before('ZZRC-3') = '' and crm_client_reservations('ZZRC-3')->'now'->0->>'by' = 'Zz Holder', 'from Inventory';
  perform ops_edit_state(pg_temp.zz_p('5'), 'damaged', 'Zz Holder', 'scratched');
  assert pg_temp.zz_before('ZZRC-3') = '5:other', 'ended by hand';
  -- lent to marketing with a client's name on it is not a reservation
  perform ops_edit_state(pg_temp.zz_p('5'), 'booked_out', 'Zz Holder', 'shoot', 'ZZRC-3');
  assert pg_temp.zz_now('ZZRC-3') = '', 'lent is not reserved';
  perform ops_edit_state(pg_temp.zz_p('5'), 'in_stock', 'Zz Holder', 'back');

  -- ---- delete: refused while a piece is reserved. A deleted client gets no reservation
  assert pg_temp.zz_set('5', 'in_stock', 'reserved', 'ZZRC-3', today) = 'done' and pg_temp.zz_set('6', 'in_stock', 'reserved', 'ZZRC-2', today - 0) = 'done', 'two more';
  assert pg_temp.zz_said($q$select crm_set_state('ZZRC-3', 'deleted', 'test entry', 'Zz Boss')$q$) like 'A piece is reserved for this client%', 'not deleted';
  assert pg_temp.zz_said($q$select crm_set_state('ZZRC-3', 'parked', 'test entry', 'Zz Boss')$q$) = 'done', 'set aside is fine';
  perform crm_set_state('ZZRC-3', 'open', null, 'Zz Boss');
  perform crm_set_state('ZZRC-4', 'deleted', 'test entry', 'Zz Boss');
  assert pg_temp.zz_set('1', 'in_stock', 'reserved', 'ZZRC-4') = 'No client with that reference.', 'nobody reserves for a deleted record';
  assert pg_temp.zz_said(format($q$select ops_move_state(%L, 'reserved', 'Zz Boss', null, 'ZZRC-4', null, null, 'manual', null)$q$, pg_temp.zz_p('1'))) = 'No client with that reference.'
     and pg_temp.zz_said(format($q$select ops_edit_state(%L, 'reserved', 'Zz Holder', 'Zz why', 'ZZRC-4', null)$q$, pg_temp.zz_p('1'))) = 'No client with that reference.', 'nor in Inventory';

  -- ---- merge: what is held and what was goes with the client; the old reference finds the one that was kept
  perform crm_merge('ZZRC-1', 'ZZRC-3', null, 'Zz Boss');
  assert (select hold_client_id = 'ZZRC-1' from ops_pieces where serial = 'ZZ.RC.5') and pg_temp.zz_now('ZZRC-1') = '5' and pg_temp.zz_before('ZZRC-1') like '%5:other%'
     and crm_client_reservations('ZZRC-3') = '{"now":[],"before":[]}', 'merged: ' || pg_temp.zz_before('ZZRC-1');
  assert pg_temp.zz_set('1', 'in_stock', 'reserved', 'ZZRC-3', today + 1) = 'done', 'the merged reference';
  assert (select hold_client_id = 'ZZRC-1' from ops_pieces where serial = 'ZZ.RC.1'), 'is held for the one that was kept';

  -- ---- the Cockpit: a rep's own clients, the day today or gone by
  update ops_pieces set hold_until = today - 4 where serial = 'ZZ.RC.6';
  j := crm_cockpit('Zz Rc Ann', today);
  assert (select string_agg((e->>'serial') || ':' || (e->>'client_id') || ':' || (e->>'in_days'), ',') from jsonb_array_elements(j->'reservations') e) = 'ZZ.RC.6:ZZRC-2:-4,ZZ.RC.5:ZZRC-1:0'
     and (j->'summary'->>'reservations')::int = 2 and j->'reservations'->0->>'name' = 'Zz Rc Two', 'ending: ' || (j->'reservations')::text;
  assert crm_cockpit('Unassigned', today)->'reservations' = '[]', 'not another owner''s';
end $$;
-- the services' own role can do it all
set local role service_role;
select crm_merge('ZZRC-2', 'ZZRC-1', null, 'Zz Boss');
reset role;
do $$ begin assert (select count(*) from ops_pieces where hold_client_id = 'ZZRC-2') = 3 and pg_temp.zz_now('ZZRC-2') = '6,5,1', 'merged by the service: ' || pg_temp.zz_now('ZZRC-2'); end $$;

-- ---- the step again, the undo twice, the step once more: no line of the history is lost
create temp table zz_fns on commit drop as select p.oid::regprocedure::text n, md5(p.prosrc) h, p.proacl::text a from pg_proc p where p.pronamespace = 'public'::regnamespace;
create temp table zz_ev on commit drop as select * from ops_piece_events;
:migration_body
;
:rollback_body
;
:rollback_body
;
do $$
begin
  assert to_regprocedure('public.crm_client_reservations(text)') is null, 'undo: the function is gone';
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text where p.pronamespace = 'public'::regnamespace and z.h <> md5(p.prosrc)) = 6, 'undo: six texts of before';
  assert (select count(*) from ops_piece_events e join zz_ev z using (event_id) where e.client_id is not distinct from z.client_id) = (select count(*) from zz_ev), 'undo: the history keeps its clients';
  assert pg_temp.zz_set('1', 'reserved', 'reserved', 'ZZRC-2') = 'That change is not made in the Catalogue.' and pg_temp.zz_set('1', 'reserved', 'in_stock') = 'done', 'undo: as before';
end $$;
:migration_body
;
do $$
begin
  assert (select count(*) from pg_proc p join zz_fns z on z.n = p.oid::regprocedure::text and z.h = md5(p.prosrc) and z.a is not distinct from p.proacl::text where p.pronamespace = 'public'::regnamespace) = (select count(*) from zz_fns), 'the step after an undo: the same functions';
  assert pg_temp.zz_now('ZZRC-2') = '6,5' and (select count(*) from lock_open_objects()) = 0, 'and the same answers';
end $$;
\set QUIET off
select 'cat_t13 ok' as result;
rollback;
