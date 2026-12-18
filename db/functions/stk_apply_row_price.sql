-- public.stk_apply_row_price(p_piece uuid, r jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_apply_row_price(p_piece uuid, r jsonb, p_actor text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_price bigint; v_old bigint; v_state text;
begin
  begin v_price := stk_row_price(r); exception when others then return false; end;   -- a waiting row with a bad price: left as it is
  if v_price is null then return false; end if;
  select o.price_uzs, o.state into v_old, v_state from ops_pieces o where o.piece_id = p_piece for update;
  if not found or v_state in ('sold', 'not_received') or v_price is not distinct from v_old then return false; end if;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'price', v_old::text, v_price::text, 'upload', p_actor);
  update ops_pieces set price_uzs = v_price, updated_at = now() where piece_id = p_piece;
  return true;
end $function$;
revoke execute on function public.stk_apply_row_price(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.stk_apply_row_price(uuid, jsonb, text) to service_role;
