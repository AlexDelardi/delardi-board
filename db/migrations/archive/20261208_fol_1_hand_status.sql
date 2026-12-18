-- Editor follow-ups, decisions 1 and 2.
--   1. A status set by hand wins over the Colibri load. "By hand" = the piece's latest status event is a manual
--      correction (ops_state_by_hand). While that holds:
--      - a piece set In transit by hand is not moved to In stock by a load that lists its serial in stock;
--      - a piece set Not received by hand is not created again when a load lists its serial (no live piece carries
--        it), and no review is raised for it;
--      - the load's answer counts both as kept_by_hand (only when above zero).
--      A piece set Not received by answering a review is not "by hand": it is created again as today.
--   2. ops_edit_state closes the piece's open missing_from_export, dropped_from_incoming and overdue_in_transit
--      reviews: resolved, resolution status_by_hand, by the editor, with the editor's note. Serial reviews stay open.

create or replace function public.ops_state_by_hand(p_piece uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select e.reason = 'manual_correction'
                     from ops_piece_events e
                    where e.piece_id = p_piece
                    order by e.at desc, e.event_id desc
                    limit 1), false);
$$;
revoke execute on function public.ops_state_by_hand(uuid) from public, anon, authenticated;

alter table public.ops_review drop constraint ops_review_resolution_check;
alter table public.ops_review add constraint ops_review_resolution_check
  check (resolution = any (array['sold', 'damaged', 'booked_out', 'still_in_stock', 'still_in_transit', 'not_delivered', 'status_by_hand']));

-- ops_sync_pieces
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ops_sync_pieces(bigint)'::regprocedure);
  n := replace(d, 'v_ours int := 0; v_diffs int := 0; v_completed int := 0;',
                  'v_ours int := 0; v_diffs int := 0; v_completed int := 0; v_by_hand int := 0;');
  if n = d then raise exception 'fol_1: ops_sync_pieces declare not patched'; end if;
  d := n;
  n := replace(d, '  -- 1. in transit, now in stock → arrived
',
'  -- a piece set In transit by hand stays there when the load lists it in stock (it arrives through "Arrived", an upload
  -- or another hand change); counted as kept_by_hand
  v_by_hand := (select count(*) from ops_pieces o join ops_sync_load l on o.brand = l.brand and upper(btrim(o.serial)) = l.k
                 where o.state = ''in_transit'' and l.src = ''in_stock'' and ops_state_by_hand(o.piece_id));

  -- 1. in transit, now in stock → arrived
');
  if n = d then raise exception 'fol_1: ops_sync_pieces step 1 count not patched'; end if;
  d := n;
  n := replace(d, '     where o.state = ''in_transit'' and l.src = ''in_stock''
       and o.brand = l.brand and upper(btrim(o.serial)) = l.k
    returning',
'     where o.state = ''in_transit'' and l.src = ''in_stock''
       and o.brand = l.brand and upper(btrim(o.serial)) = l.k
       and not ops_state_by_hand(o.piece_id)
    returning');
  if n = d then raise exception 'fol_1: ops_sync_pieces step 1 not patched'; end if;
  d := n;
  n := replace(d, '  create temp table ops_sync_new on commit drop as
  select l.* from ops_sync_load l
   where not exists (select 1 from ops_pieces o
                      where o.state not in (''sold'', ''not_received'') and o.brand = l.brand and upper(btrim(o.serial)) = l.k)
     and not exists (select 1 from ops_sync_ours u where u.brand = l.brand and u.k = l.k);',
'  -- a serial of a piece set Not received by hand (no live piece carries it) is not created again and raises no review
  v_by_hand := v_by_hand + (select count(*) from ops_sync_load l
   where not exists (select 1 from ops_pieces o
                      where o.state not in (''sold'', ''not_received'') and o.brand = l.brand and upper(btrim(o.serial)) = l.k)
     and not exists (select 1 from ops_sync_ours u where u.brand = l.brand and u.k = l.k)
     and exists (select 1 from ops_pieces o
                  where o.state = ''not_received'' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
                    and ops_state_by_hand(o.piece_id)));
  create temp table ops_sync_new on commit drop as
  select l.* from ops_sync_load l
   where not exists (select 1 from ops_pieces o
                      where o.state not in (''sold'', ''not_received'') and o.brand = l.brand and upper(btrim(o.serial)) = l.k)
     and not exists (select 1 from ops_sync_ours u where u.brand = l.brand and u.k = l.k)
     and not exists (select 1 from ops_pieces o
                      where o.state = ''not_received'' and o.brand = l.brand and upper(btrim(o.serial)) = l.k
                        and ops_state_by_hand(o.piece_id));');
  if n = d then raise exception 'fol_1: ops_sync_pieces step 4 not patched'; end if;
  d := n;
  n := replace(d, 'case when v_completed > 0 then jsonb_build_object(''serial_completed'', v_completed) else ''{}''::jsonb end;',
                  'case when v_completed > 0 then jsonb_build_object(''serial_completed'', v_completed) else ''{}''::jsonb end
         || case when v_by_hand > 0 then jsonb_build_object(''kept_by_hand'', v_by_hand) else ''{}''::jsonb end;');
  if n = d then raise exception 'fol_1: ops_sync_pieces answer not patched'; end if;
  execute n;
end $do$;

-- ops_edit_state: close the reviews the status change answers
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ops_edit_state(uuid,text,text,text,text,date)'::regprocedure);
  n := replace(d, '''manual_correction'', ''manual'', p_actor, v_note);',
'''manual_correction'', ''manual'', p_actor, v_note);
  -- the status was set by a person: the questions about where the piece is are answered (serial reviews stay open)
  update ops_review set status = ''resolved'', resolution = ''status_by_hand'', resolved_by = p_actor, resolved_at = now(), note = v_note
   where piece_id = p_piece and status = ''open''
     and kind in (''missing_from_export'', ''dropped_from_incoming'', ''overdue_in_transit'');');
  if n = d then raise exception 'fol_1: ops_edit_state not patched'; end if;
  execute n;
end $do$;
