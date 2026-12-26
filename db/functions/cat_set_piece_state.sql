-- public.cat_set_piece_state(p_piece uuid, p_from text, p_state text, p_actor text, p_note text, p_client text, p_until date, p_since timestamp with time zone)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_set_piece_state(p_piece uuid, p_from text, p_state text, p_actor text, p_note text DEFAULT NULL::text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  p ops_pieces%rowtype; v_record text; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_client text := nullif(upper(btrim(coalesce(p_client, ''))), '');
begin
  -- Reserved and Marketing ("booked_out"), set and taken off in the Catalogue. Damaged, a status by hand and everything
  -- else stay with Inventory. What is written, and the history, is ops_move_state's, as for Inventory's own buttons.
  if not ops_has_right(p_actor, 'reserve_pieces') then raise exception 'Your account cannot reserve or lend pieces.'; end if;
  -- reserved to reserved: another day, client or note, without the piece going back in stock in between (26 Dec 2026)
  if not coalesce((p_from = 'in_stock' and p_state in ('reserved', 'booked_out')) or (p_from in ('reserved', 'booked_out') and p_state = 'in_stock')
       or (p_from = 'reserved' and p_state = 'reserved'), false) then
    raise exception 'That change is not made in the Catalogue.';
  end if;
  -- the client first, then the piece, as a merge locks them: a record being deleted or merged now is waited for
  if p_state <> 'reserved' then v_client := null; end if;
  if v_client is not null then select record_state into v_record from crm_clients where client_id = v_client for share; end if;
  select * into p from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  -- the page says what it saw, and since when it stood: somebody else may have reserved, sold or returned the piece since,
  -- or released it and reserved it for another client
  if p.state <> p_from or p.state_since is distinct from p_since then raise exception 'The piece has changed meanwhile. Look again.'; end if;
  if p_state = 'booked_out' and v_note is null then raise exception 'Write who has it and why.'; end if;
  if length(v_note) > 500 then raise exception 'The note can be at most 500 characters.'; end if;
  -- a day gone by stays as it is when only the client or the note changes
  if p_state <> 'in_stock' and p_until is distinct from (case when p_from = 'reserved' and p_state = 'reserved' then p.hold_until end) and p_until < (now() at time zone 'Asia/Tashkent')::date then raise exception 'The date is in the past.'; end if;
  if v_client is not null and coalesce(v_record in ('deleted', 'to_delete'), true) then raise exception 'No client with that reference.'; end if;
  if p_from = p_state and p_until is not distinct from p.hold_until and v_client is not distinct from p.hold_client_id and v_note is not distinct from p.state_note then return; end if;
  perform ops_move_state(p_piece, p_state, p_actor, v_note, v_client, case when p_state <> 'in_stock' then p_until end,
    case when p_from = p_state then 'reservation_changed' end, 'manual', null);
end $function$;
revoke execute on function public.cat_set_piece_state(uuid, text, text, text, text, text, date, timestamp with time zone) from public, anon, authenticated;
grant execute on function public.cat_set_piece_state(uuid, text, text, text, text, text, date, timestamp with time zone) to service_role;
