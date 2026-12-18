-- public.stk_train_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_set_state(p_piece uuid, p_state text, p_actor text, p_note text DEFAULT NULL::text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_from text;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  select state into v_from from stk_train_pieces where piece_id = p_piece for update;
  if not found then raise exception 'No piece with that reference.'; end if;
  if not ((v_from = 'in_stock' and p_state in ('reserved', 'booked_out', 'damaged'))
       or (v_from in ('reserved', 'booked_out', 'damaged') and p_state = 'in_stock')) then
    raise exception 'That change is not possible: the piece has moved meanwhile.';
  end if;
  update stk_train_pieces
     set state = p_state, state_since = now(),
         hold_client_id = case when p_state in ('reserved', 'booked_out') then p_client end,
         hold_until     = case when p_state in ('reserved', 'booked_out') then p_until end,
         state_note     = case when p_state = 'in_stock' then null else p_note end
   where piece_id = p_piece;
  insert into stk_train_events(piece_id, from_state, to_state, reason, actor, note)
  values (p_piece, v_from, p_state, case when p_state = 'reserved' then 'reserved' when p_state = 'booked_out' then 'booked_out'
            when p_state = 'damaged' then 'damaged' when v_from = 'reserved' then 'released'
            when v_from = 'booked_out' then 'returned_from_loan' else 'repaired' end, p_actor, p_note);
end $function$;
revoke execute on function public.stk_train_set_state(uuid, text, text, text, text, date) from public, anon, authenticated;
grant execute on function public.stk_train_set_state(uuid, text, text, text, text, date) to service_role;
