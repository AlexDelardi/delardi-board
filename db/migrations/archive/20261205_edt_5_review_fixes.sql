-- Stock editor mode, review fixes of step 2a.
--   F1 a serial corrected by hand stays one piece through the next Colibri loads. The owner does not correct Colibri,
--      so Colibri keeps listing the piece under its old serial:
--      - ops_pieces.colibri_serial: the serial Colibri knows the piece by, when it differs from ours (null otherwise);
--      - ops_edit_piece: a serial changed on a piece Colibri has seen (last_seen_run set) keeps the first serial
--        Colibri knew as colibri_serial; changing it back to that serial clears it. A piece Colibri has never seen, or
--        a serial-less piece (its temporary number is ours, not Colibri's), gets no alias;
--      - ops_sync_pieces: right after its load table is filled, a row whose brand + serial is a live piece's
--        colibri_serial is rewritten to that piece's serial, so every step sees the piece as seen (nothing created, no
--        review, the old serial never completes a serial-less piece). When the load also lists the piece's serial,
--        the aliased row is dropped. A live piece that carries the old serial as its own keeps the row.
--   F2 ops_edit_state: a move back to a live status that collides on the serial index answers with a sentence.
--   F3 ops_sync_pieces: the load fills shipped_on only when ours is empty (a date corrected by hand is kept).
--   F4 ops_edit_state: Not received → In stock sets the arrival date when it is empty, as In transit → In stock does.

alter table public.ops_pieces add column colibri_serial text;

-- F1: ops_edit_piece keeps the Colibri serial
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ops_edit_piece(uuid,jsonb,text)'::regprocedure);
  n := replace(d, 'serial_pending = o.serial_pending and n_serial is not distinct from o.serial, updated_at = now()',
                  'serial_pending = o.serial_pending and n_serial is not distinct from o.serial,
           colibri_serial = case when n_serial is not distinct from o.serial or o.last_seen_run is null or o.serial_pending
                                   then o.colibri_serial
                                 when upper(btrim(n_serial)) = upper(btrim(coalesce(o.colibri_serial, o.serial))) then null
                                 else coalesce(o.colibri_serial, o.serial) end,
           updated_at = now()');
  if n = d or position('colibri_serial = case' in n) = 0 then
    raise exception 'edt_5: ops_edit_piece not patched as expected';
  end if;
  execute n;
end $do$;

-- F1 and F3: ops_sync_pieces
do $do$
declare d text; n text; m text;
begin
  d := pg_get_functiondef('public.ops_sync_pieces(bigint)'::regprocedure);
  n := replace(d, '   order by l.brand, l.k, l.pri;
',
'   order by l.brand, l.k, l.pri;

  -- a serial corrected by hand (ops_pieces.colibri_serial): the row Colibri lists under the old serial is the piece
  -- under its serial (and its brand as we spell it). Read so before any step, so the piece is seen, nothing is created
  -- and no review is raised; for a piece since sold or not received, the sync''s rules for such a serial then apply
  -- to the corrected serial. A live piece comes before a sold one; a live piece that carries the old serial as its
  -- own keeps the row; when the load lists the piece''s serial too, the aliased row is dropped
  create temp table ops_sync_alias on commit drop as
  select distinct on (ops_brand_key(o.brand), upper(btrim(o.colibri_serial)))
         ops_brand_key(o.brand) bk, upper(btrim(o.colibri_serial)) ck, btrim(o.serial) serial, upper(btrim(o.serial)) k, o.brand
    from ops_pieces o
   where o.colibri_serial is not null
     and not exists (select 1 from ops_pieces x
                      where x.state not in (''sold'', ''not_received'') and ops_brand_key(x.brand) = ops_brand_key(o.brand)
                        and upper(btrim(x.serial)) = upper(btrim(o.colibri_serial)))
   order by ops_brand_key(o.brand), upper(btrim(o.colibri_serial)), (o.state in (''sold'', ''not_received'')),
            o.state_since desc nulls last, o.piece_id;
  delete from ops_sync_load l
   using ops_sync_alias a
   where a.bk = ops_brand_key(l.brand) and a.ck = l.k
     and exists (select 1 from ops_sync_load x where ops_brand_key(x.brand) = a.bk and x.k = a.k);
  update ops_sync_load l set serial = a.serial, k = a.k, brand = a.brand
    from ops_sync_alias a
   where a.bk = ops_brand_key(l.brand) and a.ck = l.k;
  drop table ops_sync_alias;
');
  m := replace(n, 'set shipped_on = coalesce(l.shipped_on, o.shipped_on), barcode = coalesce(o.barcode, l.barcode),',
                  'set shipped_on = coalesce(o.shipped_on, l.shipped_on), barcode = coalesce(o.barcode, l.barcode),');
  m := replace(m, 'the load only fills an
  --    empty barcode and the shipping date.', 'the load only fills an
  --    empty barcode and an empty shipping date.');
  if n = d or m = n or position('ops_sync_alias' in m) = 0 or position('coalesce(o.shipped_on, l.shipped_on)' in m) = 0
     or position('an empty shipping date' in m) = 0 then
    raise exception 'edt_5: ops_sync_pieces not patched as expected';
  end if;
  execute m;
end $do$;

-- F2 and F4: ops_edit_state (the whole body of edt_1 with the two changes)
create or replace function public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text,
                                                 p_client text default null, p_until date default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare o record; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_hold boolean;
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if p_state is null or p_state not in ('in_transit', 'in_stock', 'reserved', 'booked_out', 'damaged', 'not_received', 'sold') then
    raise exception 'Unknown status.';
  end if;
  if p_state = 'sold' then raise exception 'A sale is made at the till.'; end if;
  if o.state = 'sold' then raise exception 'A sold piece changes only through its ticket.'; end if;
  if o.state = p_state then raise exception 'The piece already has this status.'; end if;
  if v_note is null then raise exception 'Write why the status is changed.'; end if;
  -- a piece without its serial stays in transit or becomes not received: reserved, booked out and damaged all lead
  -- back to "in stock" through the ordinary buttons, which do not ask for a serial
  if o.serial_pending and p_state not in ('in_transit', 'not_received') then raise exception 'serial needed'; end if;

  v_hold := p_state in ('reserved', 'booked_out');
  begin
    update ops_pieces set state = p_state, state_since = now(),
           state_note = case when p_state = 'in_stock' then null else v_note end,
           hold_client_id = case when v_hold then nullif(btrim(coalesce(p_client, '')), '') end,
           hold_until = case when v_hold then p_until end,
           arrived_on = case when p_state = 'in_stock' and o.state in ('in_transit', 'not_received') and o.arrived_on is null
                             then (now() at time zone 'Asia/Tashkent')::date else o.arrived_on end,
           updated_at = now()
     where piece_id = p_piece;
  exception when unique_violation then
    -- a Not received piece back to a live status while another live piece of the brand carries its serial
    raise exception 'Another piece already carries this serial.';
  end;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, actor, note)
    values (p_piece, o.state, p_state, 'manual_correction', 'manual', p_actor, v_note);
end $$;
revoke execute on function public.ops_edit_state(uuid, text, text, text, text, date) from public, anon, authenticated;
