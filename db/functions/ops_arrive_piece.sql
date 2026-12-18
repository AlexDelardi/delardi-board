-- public.ops_arrive_piece(p_piece uuid, p_actor text, p_serial text, p_ref_id text, p_source text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_arrive_piece(p_piece uuid, p_actor text, p_serial text, p_ref_id text, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o record; v_serial text := nullif(btrim(coalesce(p_serial, '')), '');
begin
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if o.state <> 'in_transit' then raise exception 'The piece is not in transit.'; end if;
  -- a temporary number (the piece's own, or shaped like one) is not the serial the piece needs
  if v_serial is not null and (upper(v_serial) ~ '^T-\d{6}$' or upper(v_serial) = upper(btrim(coalesce(o.temp_serial, '')))) then
    raise exception 'serial needed';
  end if;
  if o.serial_pending then
    if v_serial is null then raise exception 'serial needed'; end if;
    if exists (select 1 from ops_pieces x where x.piece_id <> p_piece and ops_brand_key(x.brand) = ops_brand_key(o.brand)
                 and upper(btrim(x.serial)) = upper(v_serial) and x.state not in ('sold', 'not_received')) then
      raise exception 'serial already on file';
    end if;
    begin
      update ops_pieces set serial = v_serial, serial_pending = false, updated_at = now() where piece_id = p_piece;
    exception when unique_violation then raise exception 'serial already on file';
    end;
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'serial', o.serial, v_serial, p_source, p_actor);
  elsif v_serial is not null and upper(v_serial) <> upper(btrim(o.serial)) then
    raise exception 'The piece already has serial %.', o.serial;
  end if;
  update ops_pieces set state = 'in_stock', state_since = now(), arrived_on = (now() at time zone 'Asia/Tashkent')::date, updated_at = now() where piece_id = p_piece;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    values (p_piece, 'in_transit', 'in_stock', 'arrived', 'manual', p_ref_id, p_actor);
  return jsonb_build_object('piece_id', p_piece, 'serial', coalesce(v_serial, o.serial));
end $function$;
revoke execute on function public.ops_arrive_piece(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ops_arrive_piece(uuid, text, text, text, text) to service_role;
