-- public.ops_apply_ticket_line(p_line uuid, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_apply_ticket_line(p_line uuid, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_kind text; v_piece uuid; v_status text; v_state text; v_sold_line uuid;
begin
  select l.kind, l.piece_id, t.status into v_kind, v_piece, v_status
    from ops_ticket_lines l join ops_tickets t using (ticket_id)
   where l.line_id = p_line;
  if not found then raise exception 'ticket line % not found', p_line; end if;
  if v_piece is null or v_status = 'void' then return; end if;

  select state, sold_line_id into v_state, v_sold_line from ops_pieces where piece_id = v_piece for update;

  if v_kind = 'sale' then
    if v_state = 'sold' and v_sold_line = p_line then return; end if;
    if v_state in ('sold', 'not_received') then
      insert into ops_review(piece_id, kind, note)
      select v_piece, 'ticket_conflict', format('sale line %s on a piece that is %s', p_line, v_state)
       where not exists (select 1 from ops_review r
                          where r.piece_id = v_piece and r.kind = 'ticket_conflict' and r.status = 'open');
      return;
    end if;
    update ops_pieces
       set state = 'sold', state_since = now(), sold_line_id = p_line,
           hold_client_id = null, hold_until = null, state_note = null, updated_at = now()
     where piece_id = v_piece;
    insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    values (v_piece, v_state, 'sold', 'sold', 'ticket_line', p_line::text, p_actor);
    update ops_review set status = 'auto_closed', resolved_at = now(), resolved_by = p_actor
     where piece_id = v_piece and status = 'open';

  elsif v_kind = 'refund' then
    if v_state <> 'sold' then return; end if;
    -- the serial is already live again as another piece (reused after sale): flag instead of failing
    if exists (select 1 from ops_pieces o, ops_pieces me
                where me.piece_id = v_piece and o.piece_id <> v_piece
                  and o.state not in ('sold', 'not_received')
                  and o.brand = me.brand and upper(btrim(o.serial)) = upper(btrim(me.serial))) then
      insert into ops_review(piece_id, kind, note)
      select v_piece, 'ticket_conflict', format('refund line %s but the serial is live as another piece', p_line)
       where not exists (select 1 from ops_review r
                          where r.piece_id = v_piece and r.kind = 'ticket_conflict' and r.status = 'open');
      return;
    end if;
    update ops_pieces
       set state = 'in_stock', state_since = now(), sold_line_id = null, updated_at = now()
     where piece_id = v_piece;
    insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
    values (v_piece, 'sold', 'in_stock', 'refunded', 'ticket_line', p_line::text, p_actor);
  end if;
end $function$;
revoke execute on function public.ops_apply_ticket_line(uuid, text) from public, anon, authenticated;
grant execute on function public.ops_apply_ticket_line(uuid, text) to service_role;
