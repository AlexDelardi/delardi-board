-- public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o record; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_hold boolean; v_client text := nullif(btrim(coalesce(p_client, '')), '');
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  -- for whom it is held: a merged record stands for the one that was kept. The history keeps it too (26 Dec 2026). The
  -- client is locked, and before the piece: a record being deleted or merged now is waited for, and then read again.
  v_hold := coalesce(p_state in ('reserved', 'booked_out'), false);
  if not v_hold then v_client := null; end if;
  if v_client is not null then
    perform 1 from crm_clients where client_id = v_client for share;
    v_client := coalesce((select n.client_now from crm_client_now n where n.client_id = v_client), v_client);
    perform 1 from crm_clients where client_id = v_client for share;
    if exists (select 1 from crm_clients c where c.client_id = v_client and c.record_state in ('deleted', 'to_delete')) then raise exception 'No client with that reference.'; end if;
  end if;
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

  begin
    update ops_pieces set state = p_state, state_since = now(),
           state_note = case when p_state = 'in_stock' then null else v_note end,
           hold_client_id = v_client,
           hold_until = case when v_hold then p_until end,
           arrived_on = case when p_state = 'in_stock' and o.state in ('in_transit', 'not_received') and o.arrived_on is null
                             and not stk_piece_has_arrival_doc(p_piece)
                             then (now() at time zone 'Asia/Tashkent')::date else o.arrived_on end,
           updated_at = now()
     where piece_id = p_piece;
  exception when unique_violation then
    -- a Not received piece back to a live status while another live piece of the brand carries its serial
    raise exception 'Another piece already carries this serial.';
  end;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, actor, note, client_id)
    values (p_piece, o.state, p_state, 'manual_correction', 'manual', p_actor, v_note, v_client);
  -- the status was set by a person: the questions about where the piece is are answered (serial reviews stay open)
  update ops_review set status = 'resolved', resolution = 'status_by_hand', resolved_by = p_actor, resolved_at = now(), note = v_note
   where piece_id = p_piece and status = 'open'
     and kind in ('missing_from_export', 'dropped_from_incoming', 'overdue_in_transit');
end $function$;
revoke execute on function public.ops_edit_state(uuid, text, text, text, text, date) from public, anon, authenticated;
grant execute on function public.ops_edit_state(uuid, text, text, text, text, date) to service_role;
