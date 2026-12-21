-- Cash Registry, wave 4.2b (20261223_reg_w4_2b_drafts_clients.sql): up to five suspended sales per mode, the limit
-- counted under an advisory lock of the mode, a piece in one suspended sale only, and a new client saved only when the
-- sale is posted (the CRM's own crm_client_add and its checks; never in training).
-- Invented fixtures (names "Zz …", serials ZZ.08.…). Rolled back; the client-number sequence is put back at the end
-- (a rollback does not undo a sequence).
\set QUIET on
set client_min_messages = warning;
select last_value as prs_last, is_called as prs_called from public.crm_client_prs_seq \gset
begin;
alter sequence pos_ticket_no_seq restart;
alter sequence pos_training_no_seq restart;

-- expects p_sql to be refused with a message starting with p_prefix, leaving no ticket, no suspended sale, no client
create function pg_temp.t8_refused(p_sql text, p_prefix text) returns void language plpgsql as $$
declare t0 bigint := (select count(*) from ops_tickets); d0 bigint := (select count(*) from pos_drafts);
        c0 bigint := (select count(*) from crm_clients); e0 bigint := (select count(*) from crm_events);
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not like p_prefix || '%' then raise exception 'expected "%", got "%"', p_prefix, sqlerrm; end if;
    if (select count(*) from ops_tickets) <> t0 then raise exception 'a refusal left a ticket'; end if;
    if (select count(*) from pos_drafts) <> d0 then raise exception 'a refusal left a suspended sale'; end if;
    if (select count(*) from crm_clients) <> c0 then raise exception 'a refusal left a client record'; end if;
    if (select count(*) from crm_events) <> e0 then raise exception 'a refusal left a CRM event'; end if;
    return;
  end;
  raise exception 'expected "%", but it went through: %', p_prefix, p_sql;
end $$;
create function pg_temp.t8_piece(p_serial text, p_price bigint) returns uuid language sql as $$
  insert into ops_pieces(store_id, brand, serial, state, price_uzs) values (1, 'T8 Brand', p_serial, 'in_stock', p_price)
  returning piece_id;
$$;
create function pg_temp.t8_sale(p_piece uuid, p_price bigint) returns jsonb language sql as $$
  select jsonb_build_object('seller', 'T8 Rep', 'lines', jsonb_build_array(jsonb_build_object('piece_id', p_piece, 'price_uzs', p_price)),
                            'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', p_price)));
$$;

do $$
begin
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set mode = 'training', main_ticket_no = 'till', cash_notice_uzs = 170000000;
  -- wave 5, slice 5.3b: a seller is a person who sells, the sales rep name their label, and on the seller list
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP T8 Source', 'zzp-hash-reg-t8-1', true, true, 'T8 Rep');
  insert into crm_sales_reps(source_name, label, active) values ('ZZP T8 Source', 'T8 Rep', true);
  insert into board_users(name, signin_hash, active, can_view_sales, can_post_sales, can_view_crm, can_edit_crm) values
    ('Zz Clerk',  'zz-hash-t8-1', true, true, true, true, true),
    ('Zz Viewer', 'zz-hash-t8-2', true, true, true, true, false),
    ('Zz Poster', 'zz-hash-t8-3', true, true, true, false, false);
  -- a client already on file, with a phone number
  insert into crm_clients(client_id, record_type, record_state, name_colibri, phone_colibri, client_owner)
  values ('DLD-9801', 'client', 'open', 'Zz Karimova Dilnoza', '+998 90 555 01 02', 'ZZP T8 Source');
end $$;

---------------------------------------------------------------- 1. five suspended sales per mode
do $$
declare p uuid[] := '{}'; i int; d bigint; ds bigint[] := '{}'; lv bigint; res jsonb;
begin
  for i in 1..8 loop p := p || pg_temp.t8_piece('ZZ.08.0000' || i, 1000000 * i); end loop;
  for i in 1..5 loop
    d := (pos_suspend(jsonb_build_object('walk_in', true, 'lines',
           jsonb_build_array(jsonb_build_object('piece_id', p[i], 'price_uzs', 1000000 * i))), 'Zz Clerk')->>'draft_id')::bigint;
    ds := ds || d;
  end loop;
  assert (select count(*) from pos_drafts where mode = 'training') = 5, 'five training suspended sales';
  -- the sixth is refused, with the sentence, and leaves nothing
  perform pg_temp.t8_refused(format('select pos_suspend(%L::jsonb, %L)', jsonb_build_object('walk_in', true,
            'lines', jsonb_build_array(jsonb_build_object('piece_id', p[6], 'price_uzs', 6000000))), 'Zz Clerk'),
         'Five sales are already suspended. Resume or cancel one of them first.');
  -- re-suspending one of the five (it was resumed and changed) is not a sixth
  res := pos_suspend(jsonb_build_object('draft_id', ds[2], 'walk_in', true, 'lines',
           jsonb_build_array(jsonb_build_object('piece_id', p[2], 'price_uzs', 2000000, 'discount_pct', 5))), 'Zz Clerk');
  assert (res->>'draft_id')::bigint = ds[2] and (select count(*) from pos_drafts where mode = 'training') = 5, 're-suspend keeps five';
  -- the other mode counts apart
  update pos_settings set mode = 'live';
  lv := (pos_suspend(jsonb_build_object('walk_in', true, 'lines',
          jsonb_build_array(jsonb_build_object('piece_id', p[7], 'price_uzs', 7000000))), 'Zz Clerk')->>'draft_id')::bigint;
  assert lv is not null, 'a live suspended sale beside five training ones';
  perform pos_cancel_draft(lv, 'Zz Clerk');
  update pos_settings set mode = 'training';
  -- each holds only its own pieces: a piece of one cannot go into another, nor into a new one
  perform pg_temp.t8_refused(format('select pos_suspend(%L::jsonb, %L)', jsonb_build_object('draft_id', ds[1], 'walk_in', true,
            'lines', jsonb_build_array(jsonb_build_object('piece_id', p[1]), jsonb_build_object('piece_id', p[3]))), 'Zz Clerk'),
         'piece ZZ.08.00003 is in suspended sale ' || ds[3]);
  -- a sale on screen with a piece of a suspended sale cannot be posted (as before)
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[4], 4000000) || '{"walk_in": true}', 'Zz Clerk'),
         'piece ZZ.08.00004 is in suspended sale ' || ds[4]);
  -- but another sale posts beside five suspended ones (no longer refused because a sale is suspended)
  res := pos_post_sale(pg_temp.t8_sale(p[8], 8000000) || '{"walk_in": true}', 'Zz Clerk');
  assert res->>'ticket_no' = 'T-000001' and (select count(*) from pos_drafts where mode = 'training') = 5, 'posted beside five, all five kept';
  -- posting a resumed one deletes that one only
  res := pos_post_sale(pg_temp.t8_sale(p[3], 3000000) || jsonb_build_object('walk_in', true, 'draft_id', ds[3]), 'Zz Clerk');
  assert not exists (select 1 from pos_drafts where draft_id = ds[3]), 'the posted one is gone';
  assert (select count(*) from pos_drafts where mode = 'training') = 4
     and (select array_agg(draft_id order by draft_id) from pos_drafts where mode = 'training') = array[ds[1], ds[2], ds[4], ds[5]],
         'the other four stay';
  -- with four left, a new one fits again; then the sixth is refused again
  perform pos_suspend(jsonb_build_object('walk_in', true, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[6], 'price_uzs', 6000000))), 'Zz Clerk');
  perform pg_temp.t8_refused(format('select pos_suspend(%L::jsonb, %L)', jsonb_build_object('walk_in', true,
            'lines', jsonb_build_array(jsonb_build_object('piece_id', p[7], 'price_uzs', 7000000))), 'Zz Clerk'),
         'Five sales are already suspended.');
  -- cancelling one makes room
  perform pos_cancel_draft(ds[5], 'Zz Clerk');
  perform pos_suspend(jsonb_build_object('walk_in', true, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[7], 'price_uzs', 7000000))), 'Zz Clerk');
  assert (select count(*) from pos_drafts where mode = 'training') = 5, 'five again after a cancel';
  -- the old one-per-mode index is gone
  assert not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'pos_drafts_one_per_mode'), 'index gone';
  -- the draft_id checks of pos_post_sale are kept: a draft that is gone, or of the other mode
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[5], 5000000) || jsonb_build_object('walk_in', true, 'draft_id', ds[5]), 'Zz Clerk'),
         'suspended sale ' || ds[5] || ' no longer exists');
  update pos_settings set mode = 'live';
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[1], 1000000) || jsonb_build_object('walk_in', true, 'draft_id', ds[1]), 'Zz Clerk'),
         'suspended sale ' || ds[1] || ' belongs to the other mode');
  update pos_settings set mode = 'training';
  delete from pos_drafts;
end $$;

---------------------------------------------------------------- 2. the limit is counted under the mode's lock
-- pos_suspend of a NEW sale takes the transaction advisory lock of its mode (hashtext('pos_drafts:<mode>')) before it
-- counts, and keeps it until its transaction ends: a second device (here another session, through dblink) cannot take
-- it meanwhile, so it cannot count at the same moment; it waits, then counts what the first one committed. Section 1 shows
-- the other mode counts apart.
create extension if not exists dblink;
do $$
declare p uuid; got boolean; conn text := format('host=%s port=%s dbname=%s user=%s',
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
begin
  perform dblink_connect('t8', conn);
  p := pg_temp.t8_piece('ZZ.08.00101', 1000000);
  perform pos_suspend(jsonb_build_object('walk_in', true, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p))), 'Zz Clerk');
  select x into got from dblink('t8', format('select pg_try_advisory_lock(%s)', hashtext('pos_drafts:training'))) as r(x boolean);
  assert got = false, 'another session cannot take the training lock while a suspend is open';
  -- an unrelated key is free for it (the session works; only the mode's key is held)
  select x into got from dblink('t8', format('select pg_try_advisory_lock(%s)', hashtext('pos_drafts:zz-other'))) as r(x boolean);
  assert got = true, 'another key is free';
  perform dblink_disconnect('t8');
  -- the locks this transaction holds are the transaction kind of the two modes' keys (section 1 suspended in both)
  assert (select count(*) from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()) = 2, 'one lock per mode';
  delete from pos_drafts;
end $$;

---------------------------------------------------------------- 3. a new client is saved only when the sale is posted
do $$
declare p uuid[] := '{}'; i int; res jsonb; v_id text; nc jsonb; d bigint; v jsonb; n0 bigint; f jsonb; d2 bigint;
begin
  for i in 1..9 loop p := p || pg_temp.t8_piece('ZZ.08.0020' || i, 2000000); end loop;
  nc := jsonb_build_object('name', '  Zz Rahimova Nigora  ', 'phone', '+998 90 777 12 34', 'gender', 'F', 'owner', 'T8 Rep',
                           'how_met', 'Walk-in', 'note', 'Zz looking for earrings', 'colour', 'not a field');

  -- training: the CRM's checks run, but no record is ever made; the ticket is a Walk-in keeping the typed name
  n0 := (select count(*) from crm_clients);
  res := pos_post_sale(pg_temp.t8_sale(p[1], 2000000) || jsonb_build_object('new_client', nc), 'Zz Clerk');
  assert res->>'ticket_no' like 'T-%' and res->'new_client_id' = 'null'::jsonb, 'training post ' || res::text;
  assert (select count(*) from crm_clients) = n0, 'training made no CRM record';
  assert not exists (select 1 from crm_clients where name_marketing like 'Zz Rahimova%'), 'no record by that name';
  assert not exists (select 1 from crm_events where action in ('created_by_hand', 'created_at_till')), 'no CRM event';
  assert (select walk_in and client_id is null and client_raw = 'Zz Rahimova Nigora' and receipt_text like '%Client: Walk-in%'
            from ops_tickets where ticket_id = (res->>'ticket_id')::uuid), 'training ticket: Walk-in with the name';
  -- training refuses as live would (here: a record already on file with this phone)
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'Zz Somebody Else', 'phone', '+998 90 555 01 02')), 'Zz Clerk'),
         'Already on file: DLD-9801. Choose that client for this sale, or say it is a different person.');

  update pos_settings set mode = 'live';
  -- one of a client, Walk-in or a new client
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', nc, 'walk_in', true), 'Zz Clerk'), 'choose a client or walk-in');
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', nc, 'client_id', 'DLD-9801'), 'Zz Clerk'), 'choose a client or walk-in');
  -- the CRM edit right, read now: a viewer and a person without the CRM right are refused
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', nc), 'Zz Viewer'), 'Your account cannot add clients. Choose a client on file, or Walk-in.');
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', nc), 'Zz Poster'), 'Your account cannot add clients.');
  -- the CRM's own checks, with its sentences
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'Zz')), 'Zz Clerk'), 'Write the client''s name.');
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', '   ')), 'Zz Clerk'), 'Write the client''s name.');
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'Zz Phone Test', 'phone', 'abc')), 'Zz Clerk'), 'That is not a phone number.');
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'Zz Owner Test', 'owner', 'Zz Nobody')), 'Zz Clerk'),
         'Choose a current sales rep or the shared list.');
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'Zz Dob Test', 'dob', '1800-01-01')), 'Zz Clerk'),
         'That date of birth is outside the plausible range.');
  -- a record already on file: by phone, and by name; nothing is kept and the piece stays in stock
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'Zz Somebody Else', 'phone', '+998 (90) 555-01-02')), 'Zz Clerk'),
         'Already on file: DLD-9801. Choose that client for this sale, or say it is a different person.');
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[2], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'ZZ KARIMOVA  dilnoza')), 'Zz Clerk'),
         'Already on file: DLD-9801.');
  assert (select state from ops_pieces where piece_id = p[2]) = 'in_stock', 'a refused post sold nothing';
  -- a refused post drew no ticket number
  assert (select last_value from pos_ticket_no_seq) = 1 and not (select is_called from pos_ticket_no_seq), 'no live number drawn';
  -- a sale refused for another reason (payments) makes no client either
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', jsonb_set(pg_temp.t8_sale(p[2], 2000000), '{payments,0,amount}', '1999999')
            || jsonb_build_object('new_client', nc), 'Zz Clerk'), 'payments 1999999 do not match total 2000000');

  -- live: the record is made inside the post, with the CRM's function, and is the sale's client
  res := pos_post_sale(pg_temp.t8_sale(p[2], 2000000) || jsonb_build_object('new_client', nc), 'Zz Clerk');
  v_id := res->>'new_client_id';
  assert v_id like 'PRS-%' and res->>'ticket_no' = 'D-000001', 'live post makes the record ' || res::text;
  assert (select record_type = 'client' and added_by_hand and name_marketing = 'Zz Rahimova Nigora' and gender_marketing = 'F'
             and phone_marketing = '+998 90 777 12 34' and client_owner = 'ZZP T8 Source' and how_met = 'Walk-in'
            from crm_clients where client_id = v_id), 'the record as the CRM makes it, now a client';
  assert (select client_id = v_id and not walk_in and client_raw is null from ops_tickets where ticket_id = (res->>'ticket_id')::uuid), 'the ticket names it';
  assert (select count(*) from crm_lines_next where client_id = v_id and net_uzs = 2000000 and origin = 'ticket') = 1, 'its purchase, read from the ticket';
  assert not exists (select 1 from crm_purchase_history where client_id = v_id), 'and no line in the frozen purchase history';
  assert (select array_agg(action order by id) from crm_events where client_id = v_id)
         = array['created_by_hand', 'note', 'created_at_till', 'became_client'], 'events ' ||
         (select string_agg(action, ',' order by id) from crm_events where client_id = v_id);
  assert (select actor = 'Zz Clerk' and note = 'Added at the till with ticket D-000001.' from crm_events
           where client_id = v_id and action = 'created_at_till'), 'the till event names the ticket';
  assert not exists (select 1 from crm_events where action = 'created_at_till' and client_id <> v_id), 'one till event';
  -- the same person again: refused, the new record is now on file
  perform pg_temp.t8_refused(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.t8_sale(p[3], 2000000)
            || jsonb_build_object('new_client', jsonb_build_object('name', 'Zz Other Name', 'phone', '+998907771234')), 'Zz Clerk'),
         'Already on file: ' || v_id || '.');
  -- "a different person": force, as in the CRM
  res := pos_post_sale(pg_temp.t8_sale(p[3], 2000000) || jsonb_build_object('new_client',
           jsonb_build_object('name', 'Zz Other Name', 'phone', '+998907771234', 'force', true)), 'Zz Clerk');
  assert res->>'new_client_id' like 'PRS-%' and res->>'new_client_id' <> v_id, 'force makes a second record';

  -- a suspended sale keeps the form (only its fields, trimmed); no record is made by suspending
  n0 := (select count(*) from crm_clients);
  d := (pos_suspend(jsonb_build_object('seller', 'T8 Rep', 'new_client', jsonb_build_object('name', ' Zz Saidova Malika ', 'phone', '+998 93 123 45 00',
          'force', 'no', 'extra', 'dropped'), 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Clerk')->>'draft_id')::bigint;
  assert (select new_client = '{"name": "Zz Saidova Malika", "phone": "+998 93 123 45 00"}'::jsonb and client_id is null and not walk_in
            from pos_drafts where draft_id = d), 'held form ' || (select new_client::text from pos_drafts where draft_id = d);
  assert (select count(*) from crm_clients) = n0, 'suspending made no record';
  perform pg_temp.t8_refused(format('select pos_suspend(%L::jsonb, %L)', jsonb_build_object('walk_in', true,
            'new_client', jsonb_build_object('name', 'Zz X Y'), 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[5]))), 'Zz Clerk'),
         'choose a client or walk-in');
  perform pg_temp.t8_refused(format('select pos_suspend(%L::jsonb, %L)', jsonb_build_object(
            'new_client', jsonb_build_object('phone', '+998'), 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[5]))), 'Zz Clerk'),
         'Write the client''s name.');
  -- the till's list: the held form and the client's name only with the CRM right; pieces and total either way
  v := pos_drafts_view('live', true);
  assert jsonb_array_length(v) = 1 and v->0->'new_client' = '{"name": "Zz Saidova Malika", "phone": "+998 93 123 45 00"}'::jsonb
     and (v->0->>'has_new_client')::boolean and (v->0->>'pieces')::int = 1 and (v->0->>'total')::numeric = 2000000
     and v->0->>'created_by' = 'Zz Clerk' and v->0->>'seller' = 'T8 Rep', 'view with clients ' || v::text;
  v := pos_drafts_view('live', false);
  assert v->0->'new_client' = 'null'::jsonb and (v->0->>'has_new_client')::boolean and v::text not like '%Saidova%' and v::text not like '%93 123%',
         'view without clients ' || v::text;
  -- re-suspended with a client on file instead: the form goes, the client's name shows with the right only
  perform pos_suspend(jsonb_build_object('draft_id', d, 'client_id', 'DLD-9801', 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Clerk');
  assert (select new_client is null from pos_drafts where draft_id = d), 'the form is dropped when a client is chosen';
  v := pos_drafts_view('live', true);
  assert v->0->>'client_id' = 'DLD-9801' and v->0->>'client_name' = 'Zz Karimova Dilnoza' and not (v->0->>'has_new_client')::boolean, 'client name ' || v::text;
  assert pos_drafts_view('live', false)->0->'client_name' = 'null'::jsonb, 'no name without the right';
  -- and back to the form; posting the resumed sale makes the record and deletes only that suspended sale
  perform pos_suspend(jsonb_build_object('draft_id', d, 'new_client', jsonb_build_object('name', 'Zz Saidova Malika', 'phone', '+998 93 123 45 00'),
            'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Clerk');
  -- re-suspended by someone without the Clients edit right, who never gets the form back: sent with no client and no
  -- new_client key, the held form stays as it was (no right needed to keep it); by the CRM viewer and by the post-only person
  f := (select new_client from pos_drafts where draft_id = d);
  perform pos_suspend(jsonb_build_object('draft_id', d, 'seller', 'T8 Rep', 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Poster');
  assert (select new_client = f and client_id is null and not walk_in from pos_drafts where draft_id = d), 'kept on re-suspend without the right';
  perform pos_suspend(jsonb_build_object('draft_id', d, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Viewer');
  assert (select new_client = f from pos_drafts where draft_id = d), 'kept on re-suspend by the CRM viewer';
  -- and with the right too, when no key is sent
  perform pos_suspend(jsonb_build_object('draft_id', d, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Clerk');
  assert (select new_client = f from pos_drafts where draft_id = d), 'kept on re-suspend without the key';
  -- the same form sent back unchanged needs no right; a changed one does, and a new sale's form does
  perform pos_suspend(jsonb_build_object('draft_id', d, 'new_client', f, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Viewer');
  assert (select new_client = f from pos_drafts where draft_id = d), 'unchanged form kept by the CRM viewer';
  perform pg_temp.t8_refused(format('select pos_suspend(%L::jsonb, %L)', jsonb_build_object('draft_id', d,
            'new_client', f || '{"phone": "+998 93 000 00 00"}'::jsonb, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[4]))), 'Zz Viewer'),
         'Your account cannot add clients.');
  assert (select new_client = f from pos_drafts where draft_id = d), 'a refused change leaves the form';
  perform pg_temp.t8_refused(format('select pos_suspend(%L::jsonb, %L)', jsonb_build_object(
            'new_client', jsonb_build_object('name', 'Zz New Person'), 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[5]))), 'Zz Poster'),
         'Your account cannot add clients.');
  -- Walk-in or new_client null clears it, with or without the right
  d2 := (pos_suspend(jsonb_build_object('new_client', jsonb_build_object('name', 'Zz Second Person'),
           'lines', jsonb_build_array(jsonb_build_object('piece_id', p[5]))), 'Zz Clerk')->>'draft_id')::bigint;
  perform pos_suspend(jsonb_build_object('draft_id', d2, 'walk_in', true, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[5]))), 'Zz Poster');
  assert (select new_client is null and walk_in from pos_drafts where draft_id = d2), 'cleared with Walk-in';
  perform pos_suspend(jsonb_build_object('draft_id', d2, 'new_client', jsonb_build_object('name', 'Zz Second Person'),
            'lines', jsonb_build_array(jsonb_build_object('piece_id', p[5]))), 'Zz Clerk');
  perform pos_suspend(jsonb_build_object('draft_id', d2, 'new_client', null, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[5]))), 'Zz Viewer');
  assert (select new_client is null and not walk_in and client_id is null from pos_drafts where draft_id = d2), 'cleared with new_client null';
  perform pos_cancel_draft(d2, 'Zz Clerk');
  perform pos_suspend(jsonb_build_object('walk_in', true, 'lines', jsonb_build_array(jsonb_build_object('piece_id', p[6]))), 'Zz Clerk');
  res := pos_post_sale(pg_temp.t8_sale(p[4], 2000000) || jsonb_build_object('draft_id', d,
           'new_client', (select new_client from pos_drafts where draft_id = d)), 'Zz Clerk');
  assert (select name_marketing from crm_clients where client_id = res->>'new_client_id') = 'Zz Saidova Malika', 'made from the held form';
  assert not exists (select 1 from pos_drafts where draft_id = d) and (select count(*) from pos_drafts where mode = 'live') = 1, 'only that one went';
  -- the old list is unchanged for the service before this slice: no client name, no form
  assert pos_drafts_list('live')::text not like '%new_client%' and pos_drafts_list('live')::text not like '%client_name%', 'old list unchanged';
  update pos_settings set mode = 'training';
end $$;

-- closed to outsiders
do $$
begin
  assert not has_function_privilege('anon', 'public.pos_drafts_view(text, boolean)', 'execute')
     and not has_function_privilege('authenticated', 'public.pos_drafts_view(text, boolean)', 'execute')
     and not has_function_privilege('anon', 'public.pos_new_client_in(jsonb)', 'execute')
     and not has_function_privilege('authenticated', 'public.pos_new_client_in(jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.pos_can_add_client(text)', 'execute')
     and not has_function_privilege('authenticated', 'public.pos_can_add_client(text)', 'execute')
     and not has_function_privilege('anon', 'public.pos_post_sale(jsonb, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.pos_suspend(jsonb, text)', 'execute')
     and has_function_privilege('service_role', 'public.pos_drafts_view(text, boolean)', 'execute'), 'rights';
end $$;

select 'reg_t8 ok' as result;
rollback;
select setval('public.crm_client_prs_seq', :prs_last, :'prs_called'::boolean) as prs_back \gset
