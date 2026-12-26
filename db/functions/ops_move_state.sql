-- public.ops_move_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date, p_reason text, p_ref_kind text, p_ref_id text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_move_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date, p_reason text, p_ref_kind text, p_ref_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_from text; v_reason text; v_client text;
begin
  -- for whom it is held: a merged record stands for the one that was kept. The history keeps it too (26 Dec 2026). The
  -- client is locked, and before the piece: a record being deleted or merged now is waited for, and then read again.
  if p_state in ('reserved', 'booked_out') and p_client is not null then
    perform 1 from crm_clients where client_id = p_client for share;
    v_client := coalesce((select n.client_now from crm_client_now n where n.client_id = p_client), p_client);
    perform 1 from crm_clients where client_id = v_client for share;
    if exists (select 1 from crm_clients c where c.client_id = v_client and c.record_state in ('deleted', 'to_delete')) then raise exception 'No client with that reference.'; end if;
  end if;
  select state into v_from from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'piece % not found', p_piece; end if;
  if not ((v_from = 'in_stock' and p_state in ('reserved', 'booked_out', 'damaged'))
       or (v_from in ('reserved', 'booked_out', 'damaged') and p_state = 'in_stock')
       or (v_from = 'reserved' and p_state = 'reserved' and coalesce(p_reason = 'reservation_changed', false))   -- another day, client or note
       or (v_from = 'in_transit' and p_state = 'not_received' and p_ref_kind = 'review')) then
    raise exception 'state % → % is not allowed', v_from, p_state;
  end if;
  v_reason := coalesce(p_reason, case
    when p_state = 'reserved'   then 'reserved'
    when p_state = 'booked_out' then 'booked_out'
    when p_state = 'damaged'    then 'damaged'
    when v_from  = 'reserved'   then 'released'
    when v_from  = 'booked_out' then 'returned_from_loan'
    when v_from  = 'damaged'    then 'repaired' end);
  update ops_pieces
     set state          = p_state,
         state_since    = now(),
         hold_client_id = v_client,
         hold_until     = case when p_state in ('reserved', 'booked_out') then p_until end,
         state_note     = case when p_state = 'in_stock' then null else p_note end,
         updated_at     = now()
   where piece_id = p_piece;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor, note, client_id)
  values (p_piece, v_from, p_state, v_reason, p_ref_kind, p_ref_id, p_actor, p_note, v_client);
end $function$;
revoke execute on function public.ops_move_state(uuid, text, text, text, text, date, text, text, text) from public, anon, authenticated;
grant execute on function public.ops_move_state(uuid, text, text, text, text, date, text, text, text) to service_role;
