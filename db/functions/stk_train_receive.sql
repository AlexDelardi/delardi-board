-- public.stk_train_receive(p_piece uuid, p_actor text, p_note text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_receive(p_piece uuid, p_actor text, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t stk_train_pieces%rowtype;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  select * into t from stk_train_pieces where piece_id = p_piece for update;
  if not found then raise exception 'No piece with that reference.'; end if;
  if t.state <> 'in_transfer' then raise exception 'This piece is not in transfer.'; end if;
  update stk_train_pieces set state = 'in_stock', state_since = now(), store_id = t.to_store_id, to_store_id = null, state_note = null
   where piece_id = p_piece;
  insert into stk_train_events(piece_id, from_state, to_state, reason, from_store_id, to_store_id, actor, note)
  values (p_piece, 'in_transfer', 'in_stock', 'transfer_received', t.store_id, t.to_store_id, p_actor, nullif(btrim(coalesce(p_note, '')), ''));
end $function$;
revoke execute on function public.stk_train_receive(uuid, text, text) from public, anon, authenticated;
grant execute on function public.stk_train_receive(uuid, text, text) to service_role;
