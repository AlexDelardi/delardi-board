-- public.stk_train_send(p_piece uuid, p_to_store text, p_actor text, p_note text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_send(p_piece uuid, p_to_store text, p_actor text, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t stk_train_pieces%rowtype; v_to smallint;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  select * into t from stk_train_pieces where piece_id = p_piece for update;
  if not found then raise exception 'No piece with that reference.'; end if;
  select store_id into v_to from stk_train_stores where code = upper(btrim(coalesce(p_to_store, '')));
  if v_to is null then raise exception 'No store with that code.'; end if;
  if t.state <> 'in_stock' then raise exception 'Only a piece that is in stock can be sent to another store.'; end if;
  if v_to = t.store_id then raise exception 'The piece is already in that store.'; end if;
  update stk_train_pieces set state = 'in_transfer', state_since = now(), to_store_id = v_to, state_note = nullif(btrim(coalesce(p_note, '')), ''),
         hold_client_id = null, hold_until = null
   where piece_id = p_piece;
  insert into stk_train_events(piece_id, from_state, to_state, reason, from_store_id, to_store_id, actor, note)
  values (p_piece, 'in_stock', 'in_transfer', 'transfer_sent', t.store_id, v_to, p_actor, nullif(btrim(coalesce(p_note, '')), ''));
end $function$;
revoke execute on function public.stk_train_send(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.stk_train_send(uuid, text, text, text) to service_role;
