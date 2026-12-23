-- Cash Registry, wave 6, slice 6.4, part C (20270104_reg_01_post_refs.sql): one reference per posting attempt.
-- pos_post_once posts a sale once under its reference; pos_post_check says posted, not posted (and closes the
-- reference) or still running. Tried here with real second sessions (dblink), because the point is what happens when
-- two requests meet. That needs committed rows, so the whole test runs in a scratch copy of the local test database
-- (zz_pos_t11), which is dropped at the end; the test database itself is not touched.
-- Invented fixtures only (people "ZZP ..." and "Zz ...", serials ZZ.11.*).
\set QUIET on
set client_min_messages = warning;
\set home :DBNAME
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270104_reg_01_post_refs.sql db/migrations/archive/20270104_reg_01_post_refs.sql 2>/dev/null | head -1)"`
\set rollback_body `cat db/rollback/reg_01_post_refs_rollback.sql`
\set links_check `grep -v '^--' db/checks/people_links.sql | sed -E 's/;[[:space:]]*$//'`
\c template1
set client_min_messages = warning;
drop database if exists zz_pos_t11 with (force);
create database zz_pos_t11 template :"home";
\c zz_pos_t11
set client_min_messages = warning;
create extension if not exists dblink;

-- ---------------------------------------------------------------- fixtures and helpers
insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
update pos_settings set mode = 'live', main_ticket_no = 'till', cash_notice_uzs = 170000000;
insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP T11 Source', 'zzp-hash-pos-t11-1', true, true, 'T11 Rep');
insert into crm_sales_reps(source_name, label, active) values ('ZZP T11 Source', 'T11 Rep', true);
insert into board_users(name, signin_hash, active, can_view_sales, can_post_sales, can_view_crm, can_edit_crm) values
  ('Zz Ann', 'zz-hash-t11-2', true, true, true, true, true), ('Zz Bob', 'zz-hash-t11-3', true, true, true, true, true);
insert into ops_pieces(store_id, brand, serial, state, price_uzs)
  select 1, 'T11 Brand', 'ZZ.11.' || lpad(g::text, 2, '0'), 'in_stock', 1000000 from generate_series(1, 20) g;

-- one piece at its price, paid in cash; p_more is laid over it
create function zz_sale(p_no int, p_more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('walk_in', true, 'seller', 'T11 Rep', 'expect_mode', (select mode from pos_settings where id = 1),
    'lines', jsonb_build_array(jsonb_build_object('piece_id', (select piece_id from ops_pieces where serial = 'ZZ.11.' || lpad(p_no::text, 2, '0')),
                                                  'price_uzs', 1000000, 'discount_pct', 0)),
    'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 1000000))) || p_more $$;
create function zz_ref(p_no int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-' || lpad(p_no::text, 12, '0'))::uuid $$;
create function zz_once(p_sale jsonb, p_ref int, p_who text) returns text language sql as $$
  select format('select pos_post_once(%L::jsonb, %L::uuid, %L)', p_sale, zz_ref(p_ref), p_who) $$;
create function zz_check(p_ref int, p_who text, p_manage boolean default false) returns text language sql as $$
  select format('select pos_post_check(%L::uuid, %L, %L::boolean)', zz_ref(p_ref), p_who, p_manage) $$;
-- runs it in another session, as a request of its own; an error comes back as {error, code}
create function zz_run(p_conn text, p_sql text) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  select r.x into x from dblink(p_conn, p_sql) as r(x jsonb);
  return x;
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end $$;
-- the same without waiting, and its answer later
create function zz_send(p_conn text, p_sql text) returns void language plpgsql as $$
begin
  if dblink_send_query(p_conn, p_sql) <> 1 then raise exception 'not sent: %', dblink_error_message(p_conn); end if;
end $$;
create function zz_get(p_conn text) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  begin
    select r.x into x from dblink_get_result(p_conn) as r(x jsonb);
  exception when others then x := jsonb_build_object('error', sqlerrm, 'code', sqlstate);
  end;
  perform 1 from dblink_get_result(p_conn) as r(x jsonb);   -- the closing empty result, so the session can be used again
  return x;
end $$;
-- until the other session waits for a lock (pg_locks is read fresh each time)
create function zz_waits(p_conn text) returns void language plpgsql as $$
declare v_pid int := (select pid from zz_pids where conn = p_conn);
begin
  for i in 1 .. 200 loop
    if exists (select 1 from pg_locks where pid = v_pid and not granted) then return; end if;
    perform pg_sleep(0.01);
  end loop;
  raise exception 'session % never waited', p_conn;
end $$;
create table zz_pids (conn text primary key, pid int);
create function zz_tickets() returns bigint language sql volatile as $$ select count(*) from ops_tickets $$;
create function zz_piece(p_no int) returns text language sql volatile as $$ select state from ops_pieces where serial = 'ZZ.11.' || lpad(p_no::text, 2, '0') $$;

select format('host=%s port=%s dbname=%s user=%s', split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user) as conninfo \gset
select dblink_connect('a', :'conninfo') as x, dblink_connect('b', :'conninfo') as y \gset
-- the limits the services' calls have on production
select dblink_exec('a', 'set lock_timeout = ''8s''; set statement_timeout = ''8s''') as x, dblink_exec('b', 'set lock_timeout = ''8s''; set statement_timeout = ''8s''') as y \gset
insert into zz_pids select 'a', x from dblink('a', 'select pg_backend_pid()') r(x int);
insert into zz_pids select 'b', x from dblink('b', 'select pg_backend_pid()') r(x int);

-- ---------------------------------------------------------------- 1. a post, asked again, and the check
do $$
declare x jsonb; y jsonb; c jsonb; n bigint := zz_tickets();
begin
  x := zz_run('a', zz_once(zz_sale(1), 1, 'Zz Ann'));
  assert x->>'state' = 'posted' and x->>'ticket_no' like 'D-%' and x->>'repeated' = 'false' and x->>'status' = 'posted'
     and x->>'post_ref' = zz_ref(1)::text and x->>'mode' = 'live' and (x->>'total')::numeric = 1000000, 'posted ' || x::text;
  assert zz_tickets() = n + 1 and zz_piece(1) = 'sold', 'one ticket, the piece sold';
  -- the same request again: the same ticket, nothing posted
  y := zz_run('b', zz_once(zz_sale(1), 1, 'Zz Ann'));
  assert y = x || '{"repeated": true}', 'asked again: the same answer ' || y::text;
  assert zz_tickets() = n + 1, 'asked again: no second ticket';
  -- the check: with the ticket for the person who posted
  c := zz_run('b', zz_check(1, 'Zz Ann'));
  assert c = jsonb_build_object('state', 'posted', 'mine', true, 'ticket_id', x->'ticket_id', 'ticket_no', x->'ticket_no', 'display_no', x->'display_no',
                                'mode', 'live', 'total', 1000000, 'status', 'posted'), 'check of the own attempt ' || c::text;
  -- another person: only that it was posted; with Manage the till (as the service read it) the ticket too
  assert zz_run('b', zz_check(1, 'Zz Bob')) = '{"state": "posted", "mine": false}', 'another person: no number, no total';
  assert zz_run('b', format('select pos_post_check(%L::uuid, %L)', zz_ref(1), 'Zz Bob')) = '{"state": "posted", "mine": false}', 'no word on Manage the till: closed';
  assert zz_run('b', format('select pos_post_check(%L::uuid, %L, null)', zz_ref(1), 'Zz Bob')) = '{"state": "posted", "mine": false}', 'an empty word: closed';
  assert zz_run('b', zz_check(1, 'Zz Bob', true)) = c || '{"mine": false}', 'Manage the till: with the ticket';
  -- the same reference with another sale, another mode shown, or by another person: refused, with nothing of the ticket
  foreach y in array array[zz_run('b', zz_once(zz_sale(2), 1, 'Zz Ann')), zz_run('b', zz_once(zz_sale(1) || '{"expect_mode": "training"}', 1, 'Zz Ann')),
      zz_run('b', zz_once(zz_sale(1) || '{"walk_in": false, "new_client": {"name": "Zz Someone New"}}', 1, 'Zz Ann')),
      zz_run('b', zz_once(zz_sale(1), 1, 'Zz Bob'))] loop
    assert y = '{"code": "P0001", "error": "This posting reference belongs to another sale."}', 'another sale or person ' || y::text;
  end loop;
  assert zz_tickets() = n + 1 and zz_piece(2) = 'in_stock', 'and nothing was posted';
  -- the reference in capital letters is the same reference
  assert zz_run('b', format('select pos_post_check(%L::uuid, %L)', upper(zz_ref(1)::text), 'Zz Ann'))->>'state' = 'posted', 'capital letters';
end $$;

-- ---------------------------------------------------------------- 2. the races
do $$
declare x jsonb; y jsonb; n bigint; t timestamptz; r pos_post_refs%rowtype;
begin
  -- two requests, one reference, the same moment: the second waits, then gets the same ticket
  n := zz_tickets();
  perform dblink_exec('a', 'begin');
  x := zz_run('a', zz_once(zz_sale(2), 2, 'Zz Ann'));
  perform zz_send('b', zz_once(zz_sale(2), 2, 'Zz Ann'));
  perform zz_waits('b');
  perform dblink_exec('a', 'commit');
  y := zz_get('b');
  assert x->>'state' = 'posted' and y = x || '{"repeated": true}' and zz_tickets() = n + 1, 'two at once: one ticket ' || y::text;

  -- the check while the post runs, for a short time: it waits, then says posted
  perform dblink_exec('a', 'begin');
  x := zz_run('a', zz_once(zz_sale(3), 3, 'Zz Ann'));
  perform zz_send('b', zz_check(3, 'Zz Ann'));
  perform zz_waits('b');
  perform dblink_exec('a', 'commit');
  y := zz_get('b');
  assert y->>'state' = 'posted' and y->'ticket_id' = x->'ticket_id', 'check during a short post ' || y::text;

  -- the post runs longer than the check waits: running, and that answer changes nothing; later: posted
  perform dblink_exec('a', 'begin');
  x := zz_run('a', zz_once(zz_sale(4), 4, 'Zz Ann'));
  t := clock_timestamp();
  y := zz_run('b', zz_check(4, 'Zz Ann'));
  assert y = '{"state": "running"}', 'check during a long post ' || y::text;
  assert clock_timestamp() - t between interval '2.5 seconds' and interval '6 seconds', 'it waits about 3 seconds, not the 8 of the service: ' || (clock_timestamp() - t);
  perform dblink_exec('a', 'commit');
  y := zz_run('b', zz_check(4, 'Zz Ann'));
  assert y->>'state' = 'posted' and y->'ticket_id' = x->'ticket_id', 'and later posted ' || y::text;

  -- the post fails (its transaction is undone) while the check waits: not posted, and closed
  n := zz_tickets();
  perform dblink_exec('a', 'begin');
  x := zz_run('a', zz_once(zz_sale(5), 5, 'Zz Ann'));
  perform zz_send('b', zz_check(5, 'Zz Bob'));
  perform zz_waits('b');
  perform dblink_exec('a', 'rollback');
  y := zz_get('b');
  assert y = '{"state": "not_posted"}' and zz_tickets() = n and zz_piece(5) = 'in_stock', 'the post failed under the check ' || y::text;
  -- the first request arrives late, after "not posted": refused, the piece stays in stock; asking again says the same
  y := zz_run('a', zz_once(zz_sale(5), 5, 'Zz Ann'));
  assert y = '{"code": "P0001", "error": "This attempt was closed as not posted. Post the sale again."}', 'late request ' || y::text;
  assert zz_tickets() = n and zz_piece(5) = 'in_stock', 'the late request posted nothing';
  assert zz_run('b', zz_check(5, 'Zz Ann')) = '{"state": "not_posted"}', 'asked again: the same';
  select * into r from pos_post_refs where post_ref = zz_ref(5);
  assert r.state = 'closed' and r.actor = 'Zz Bob' and r.actor_id = (select id from board_users where name = 'Zz Bob') and r.digest is null, 'closed by the one who asked, linked';

  -- the check first, the request meeting it before it is saved: the request waits, then is refused
  perform dblink_exec('b', 'begin');
  y := zz_run('b', zz_check(6, 'Zz Ann'));
  assert y = '{"state": "not_posted"}', 'check of a reference nobody used';
  perform zz_send('a', zz_once(zz_sale(6), 6, 'Zz Ann'));
  perform zz_waits('a');
  perform dblink_exec('b', 'commit');
  x := zz_get('a');
  assert x->>'error' like 'This attempt was closed as not posted.%' and zz_piece(6) = 'in_stock', 'the request behind the check ' || x::text;

  -- two checks at once agree
  perform dblink_exec('a', 'begin');
  x := zz_run('a', zz_check(7, 'Zz Ann'));
  perform zz_send('b', zz_check(7, 'Zz Bob'));
  perform zz_waits('b');
  perform dblink_exec('a', 'commit');
  assert x = '{"state": "not_posted"}' and zz_get('b') = x, 'two checks';
end $$;

-- ---------------------------------------------------------------- 3. a refused sale closes its reference
-- The network can send one request twice. When the copy that is answered was refused, the till says "not posted" and
-- gives the sale back; the other copy, still on its way, must not post it after the cause is gone.
do $$
declare x jsonb; y jsonb; n bigint := zz_tickets(); d bigint; r pos_post_refs%rowtype; m text;
begin
  d := (zz_run('b', format('select pos_suspend(%L::jsonb, %L)', zz_sale(8), 'Zz Bob'))->>'draft_id')::bigint;
  x := zz_run('a', zz_once(zz_sale(8), 8, 'Zz Ann'));
  assert x = jsonb_build_object('state', 'refused', 'post_ref', zz_ref(8), 'message', 'piece ZZ.11.08 is in suspended sale ' || d), 'refused, with the sentence ' || x::text;
  assert (select state = 'closed' and digest is null and ticket_id is null and answer is null from pos_post_refs where post_ref = zz_ref(8)), 'a refused sale leaves a closed row and no fingerprint of it';
  -- word for word what pos_post_sale says
  begin
    perform pos_post_sale(zz_sale(8), 'Zz Ann');
    assert false, 'pos_post_sale should refuse too';
  exception when raise_exception then m := sqlerrm;
  end;
  assert m = x->>'message', 'the same sentence as pos_post_sale';
  select * into r from pos_post_refs where post_ref = zz_ref(8);
  assert r.state = 'closed' and r.ticket_id is null and r.answer is null and r.actor = 'Zz Ann', 'the reference is closed';
  assert zz_run('b', zz_check(8, 'Zz Ann')) = '{"state": "not_posted"}', 'and the check says so';
  assert zz_tickets() = n and zz_piece(8) = 'in_stock' and exists (select 1 from pos_drafts where draft_id = d), 'nothing else is left of it';
  -- the cause goes; the next press of Post has its own reference and posts; then the second copy of the first arrives
  perform zz_run('b', format('select to_jsonb(1) from pos_cancel_draft(%s, %L)', d, 'Zz Bob'));
  assert not exists (select 1 from pos_drafts where draft_id = d), 'the suspended sale is cancelled';
  y := zz_run('a', zz_once(zz_sale(8), 8, 'Zz Ann'));
  assert y->>'error' = 'This attempt was closed as not posted. Post the sale again.' and zz_tickets() = n and zz_piece(8) = 'in_stock', 'the late copy posts nothing ' || y::text;
  y := zz_run('a', zz_once(zz_sale(8), 9, 'Zz Ann'));
  assert y->>'state' = 'posted' and zz_tickets() = n + 1, 'the next press posts ' || y::text;
  -- a wrong seller, as in every refusal
  x := zz_run('a', zz_once(zz_sale(9) || '{"seller": "Zz Nobody"}', 10, 'Zz Ann'));
  assert x->>'state' = 'refused' and x->>'message' like 'choose a seller%' and zz_run('b', zz_check(10, 'Zz Ann'))->>'state' = 'not_posted', 'wrong seller ' || x::text;
  -- a refused copy while the check waits for it
  perform dblink_exec('a', 'begin');
  x := zz_run('a', zz_once(zz_sale(9) || '{"seller": "Zz Nobody"}', 11, 'Zz Ann'));
  perform zz_send('b', zz_check(11, 'Zz Ann'));
  perform zz_waits('b');
  perform dblink_exec('a', 'commit');
  assert zz_get('b') = '{"state": "not_posted"}', 'refused under the check';

  -- a fault is no refusal: it is raised under its own code and leaves no row, so the till asks, and only then it closes
  n := zz_tickets();
  x := zz_run('a', zz_once(jsonb_set(zz_sale(9), '{lines,0,price_uzs}', '"abc"'), 12, 'Zz Ann'));
  assert x ? 'error' and x->>'code' <> 'P0001' and not exists (select 1 from pos_post_refs where post_ref = zz_ref(12)), 'a fault leaves no row ' || x::text;
  for x in select zz_run('a', q) from unnest(array[format('select pos_post_once(%L::jsonb, null, %L)', zz_sale(9), 'Zz Ann'),
      format('select pos_post_once(null, %L::uuid, %L)', zz_ref(12), 'Zz Ann'), zz_once(zz_sale(9), 12, null), zz_once(zz_sale(9), 12, '  '),
      'select pos_post_check(null, ''Zz Ann'')', zz_check(12, null), zz_check(12, ' ')]) q loop
    assert x->>'code' = '22004', 'without a reference, a sale or a person: a fault, no answer ' || x::text;
  end loop;
  assert not exists (select 1 from pos_post_refs where post_ref = zz_ref(12)) and zz_tickets() = n, 'and nothing is written';
end $$;

-- ---------------------------------------------------------------- 4. void, the mode, a suspended sale, a new client
do $$
declare x jsonb; y jsonb; n bigint; c bigint; r pos_post_refs%rowtype; s jsonb; d bigint;
begin
  -- a void puts the piece back in stock; the reference stays with its ticket, so nothing is sold again
  n := zz_tickets();
  x := zz_run('a', format('select pos_void_ticket((select ticket_id from pos_post_refs where post_ref = %L), %L, %L)', zz_ref(1), 'Zz test', 'Zz Bob'));
  assert zz_piece(1) = 'in_stock', 'voided: the piece is back';
  assert zz_run('b', zz_check(1, 'Zz Ann')) @> '{"state": "posted", "mine": true, "status": "void"}', 'check after a void';
  y := zz_run('a', zz_once(zz_sale(1), 1, 'Zz Ann'));
  assert y @> '{"state": "posted", "repeated": true, "status": "void"}' and zz_tickets() = n and zz_piece(1) = 'in_stock', 'asked again after a void: nothing sold ' || y::text;

  -- a sale posted from a suspended one: the suspended sale is gone, the repeat answers all the same
  s := zz_sale(10);
  y := zz_run('b', format('select pos_suspend(%L::jsonb, %L)', s, 'Zz Ann'));
  d := (y->>'draft_id')::bigint;
  s := s || jsonb_build_object('draft_id', d);
  x := zz_run('a', zz_once(s, 13, 'Zz Ann'));
  assert x->>'state' = 'posted' and not exists (select 1 from pos_drafts where draft_id = d), 'posted from a suspended sale ' || x::text;
  assert zz_run('b', zz_once(s, 13, 'Zz Ann')) = x || '{"repeated": true}', 'asked again without its suspended sale';

  -- a new client is made once, and nothing of the form is kept here
  c := (select count(*) from crm_clients);
  s := zz_sale(11, '{"walk_in": false, "new_client": {"name": "Zz Rahimova Nigora", "phone": "+998 90 777 11 11", "note": "Zz earrings"}}');
  x := zz_run('a', zz_once(s, 14, 'Zz Ann'));
  assert x->>'new_client_id' like 'PRS-%' and (select count(*) from crm_clients) = c + 1, 'a new client is made ' || x::text;
  assert zz_run('b', zz_once(s, 14, 'Zz Ann')) = x || '{"repeated": true}' and (select count(*) from crm_clients) = c + 1, 'asked again: no second client';
  y := zz_run('b', zz_once(jsonb_set(s, '{new_client,phone}', '"+998 90 777 11 12"'), 14, 'Zz Ann'));
  assert y->>'error' = 'This posting reference belongs to another sale.' and (select count(*) from crm_clients) = c + 1, 'another phone is another sale';
  select * into r from pos_post_refs where post_ref = zz_ref(14);
  assert to_jsonb(r)::text !~* 'rahimova|777|earrings', 'no name, phone or note in the row';
  assert (select array_agg(k order by k) from jsonb_object_keys(r.answer) k)
         = array['cash_notice', 'colibri_no', 'display_no', 'mode', 'new_client_id', 'ticket_id', 'ticket_no', 'total'], 'the answer holds these fields only';
  assert r.answer->>'new_client_id' = (select client_id from ops_tickets where ticket_id = r.ticket_id), 'the one client field is what the ticket holds';
  assert r.digest ~ '^[0-9a-f]{64}$', 'a fingerprint';
  -- refused after the client's checks: no client
  x := zz_run('a', zz_once(zz_sale(12, '{"walk_in": false, "new_client": {"name": "Zz Other Person", "phone": "+998 90 777 11 11"}}'), 15, 'Zz Ann'));
  assert x->>'message' like 'Already on file: PRS-%' and (select count(*) from crm_clients) = c + 1, 'a client on file is refused as before ' || x::text;
  assert not exists (select 1 from pos_post_refs p where to_jsonb(p)::text ~* 'on file|other person'), 'and the sentence is not kept';

  -- the till is switched to training: a live attempt is answered as before; a sale of the other mode is refused
  s := zz_sale(12);
  perform zz_run('b', format('select pos_set_mode(%L, %L)', 'training', 'Zz Bob'));
  assert (select mode from pos_settings where id = 1) = 'training', 'switched';
  assert zz_run('b', zz_check(2, 'Zz Ann')) @> '{"state": "posted", "mode": "live"}', 'check after a switch';
  x := zz_run('a', zz_once(s, 16, 'Zz Ann'));
  assert x->>'message' = 'the till was switched to training — reload', 'a live sale in training ' || x::text;
end $$;

-- ---------------------------------------------------------------- 5. training
do $$
declare x jsonb; y jsonb; n bigint := zz_tickets(); s jsonb := zz_sale(13); k bigint;
begin
  x := zz_run('a', zz_once(s, 17, 'Zz Ann'));
  assert x->>'ticket_no' like 'T-%' and x->>'mode' = 'training' and zz_piece(13) = 'in_stock', 'a test sale: the piece is not sold ' || x::text;
  -- the case nothing guarded before: the same test sale sent twice was two tickets
  assert zz_run('b', zz_once(s, 17, 'Zz Ann')) = x || '{"repeated": true}' and zz_tickets() = n + 1, 'one test ticket';
  k := (select count(*) from pos_post_refs);
  perform zz_run('b', format('select pos_clear_training(%L)', 'Zz Bob'));
  assert zz_tickets() = n and (select count(*) from pos_post_refs) = k, 'test sales cleared: the references stay';
  assert (select ticket_id is null and state = 'posted' from pos_post_refs where post_ref = zz_ref(17)), 'with an empty link';
  y := zz_run('b', zz_check(17, 'Zz Ann'));
  assert y @> jsonb_build_object('state', 'posted', 'status', 'cleared', 'ticket_no', x->'ticket_no', 'mode', 'training') and y->'ticket_id' = 'null', 'check after clearing ' || y::text;
  y := zz_run('a', zz_once(s, 17, 'Zz Ann'));
  assert y @> '{"repeated": true, "status": "cleared"}' and zz_tickets() = n, 'asked again after clearing: no new ticket ' || y::text;
end $$;

-- ---------------------------------------------------------------- 6. whose attempt it is: the link first, then the name
do $$
declare x jsonb;
begin
  -- the person is removed: the link empties, the name stays and decides
  assert (select actor_id is not null from pos_post_refs where post_ref = zz_ref(3)), 'linked';
  update pos_post_refs set actor_id = null where post_ref = zz_ref(3);
  -- another person has the name on the row: the link decides
  update pos_post_refs set actor_id = (select id from board_users where name = 'Zz Bob') where post_ref = zz_ref(4);
end $$;
do $$
begin
  assert zz_run('b', zz_check(3, 'Zz Ann'))->>'mine' = 'true' and zz_run('b', zz_check(3, 'Zz Bob')) = '{"state": "posted", "mine": false}', 'no link: by the name';
  assert zz_run('b', zz_check(4, 'Zz Ann')) = '{"state": "posted", "mine": false}' and zz_run('b', zz_check(4, 'Zz Bob'))->>'mine' = 'true', 'a link: by the link';
  -- the same rule in pos_post_once (the sale as it was sent, while the till was live)
  assert zz_run('b', zz_once(zz_sale(4, '{"expect_mode": "live"}'), 4, 'Zz Ann'))->>'error' = 'This posting reference belongs to another sale.', 'post again, a link: by the link';
  assert zz_run('b', zz_once(zz_sale(4, '{"expect_mode": "live"}'), 4, 'Zz Bob'))->>'repeated' = 'true', 'post again, the linked person';
  assert zz_run('b', zz_once(zz_sale(3, '{"expect_mode": "live"}'), 3, 'Zz Ann'))->>'repeated' = 'true'
     and zz_run('b', zz_once(zz_sale(3, '{"expect_mode": "live"}'), 3, 'Zz Bob'))->>'code' = 'P0001', 'post again, no link: by the name';
  assert zz_run('b', zz_check(4, 'Zz Nobody')) = '{"state": "posted", "mine": false}', 'a name that is no person''s has no linked attempt';
end $$;

-- ---------------------------------------------------------------- 7. the table's own rules, and who may use it
do $$
declare q text;
begin
  foreach q in array array[
    $q$insert into pos_post_refs(post_ref, state, actor) values (zz_ref(90), 'open', 'Zz Ann')$q$,
    $q$insert into pos_post_refs(post_ref, state, actor) values (zz_ref(90), 'posted', 'Zz Ann')$q$,
    $q$update pos_post_refs set state = 'closed' where post_ref = zz_ref(2)$q$] loop
    begin
      execute q;
      assert false, 'the table took: ' || q;
    exception when check_violation then null;
    end;
  end loop;
  begin
    update pos_post_refs set ticket_id = (select ticket_id from pos_post_refs where post_ref = zz_ref(2)) where post_ref = zz_ref(3);
    assert false, 'two references for one ticket';
  exception when unique_violation then null;
  end;
  assert not exists (select 1 from (values ('anon'), ('authenticated')) r(x), (values ('select'), ('insert'), ('update'), ('delete'), ('truncate')) v(p)
                      where has_table_privilege(r.x, 'public.pos_post_refs', v.p)), 'the outside roles have no right on the table';
  assert (select relrowsecurity from pg_class where oid = 'public.pos_post_refs'::regclass) and not exists (select 1 from pg_policy where polrelid = 'public.pos_post_refs'::regclass), 'row security on, no policy';
  assert not has_function_privilege('anon', 'public.pos_post_once(jsonb, uuid, text)', 'execute') and not has_function_privilege('authenticated', 'public.pos_post_once(jsonb, uuid, text)', 'execute')
     and not has_function_privilege('anon', 'public.pos_post_check(uuid, text, boolean)', 'execute') and not has_function_privilege('authenticated', 'public.pos_post_check(uuid, text, boolean)', 'execute')
     and has_function_privilege('service_role', 'public.pos_post_once(jsonb, uuid, text)', 'execute') and has_function_privilege('service_role', 'public.pos_post_check(uuid, text, boolean)', 'execute'), 'the functions: services only';
end $$;
-- as the service runs it
set role service_role;
select pos_post_check(zz_ref(2), 'Zz Ann')->>'state' = 'posted' as service_ok \gset
reset role;
\if :service_ok
\else
  do $$ begin raise exception 'service_role cannot ask'; end $$;
\endif
-- the read-only check counts these links too
select x.logs_unlinked as u0 from (
:links_check
) x \gset
update pos_post_refs set actor_id = null where post_ref = zz_ref(2);
select x.logs_unlinked - :u0 = 1 as links_ok from (
:links_check
) x \gset
\if :links_ok
\else
  do $$ begin raise exception 'db/checks/people_links.sql does not count pos_post_refs'; end $$;
\endif

-- ---------------------------------------------------------------- 8. the undo keeps the table; the step again, twice
create table zz_before as select md5(string_agg(to_jsonb(p)::text, ',' order by post_ref)) h, count(*) n from pos_post_refs p;
:rollback_body
:rollback_body
do $$
begin
  assert to_regprocedure('public.pos_post_once(jsonb, uuid, text)') is null and to_regprocedure('public.pos_post_check(uuid, text, boolean)') is null, 'undone: the functions are gone';
  assert (select md5(string_agg(to_jsonb(p)::text, ',' order by post_ref)) || count(*) = (select z.h || z.n from zz_before z) from pos_post_refs p), 'undone: every row stays';
end $$;
:migration_body
:migration_body
do $$
declare x jsonb; n bigint := zz_tickets();
begin
  assert (select md5(string_agg(to_jsonb(p)::text, ',' order by post_ref)) || count(*) = (select z.h || z.n from zz_before z) from pos_post_refs p), 'again: the rows are as they were';
  assert (select count(*) from pg_trigger where tgrelid = 'public.pos_post_refs'::regclass and not tgisinternal) = 1
     and (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'pos_post_refs') = 3, 'again: one trigger, three indexes';
  assert zz_run('b', zz_check(17, 'Zz Ann')) @> '{"state": "posted", "status": "cleared"}', 'again: an old attempt is still known';
  x := zz_run('a', zz_once(zz_sale(14), 18, 'Zz Ann'));
  assert x->>'state' = 'posted' and zz_tickets() = n + 1, 'again: it posts';
end $$;

select dblink_disconnect('a') as x, dblink_disconnect('b') as y \gset
\c template1
set client_min_messages = warning;
drop database zz_pos_t11 with (force);
\set QUIET off
select 'pos_t11 ok' as result;
