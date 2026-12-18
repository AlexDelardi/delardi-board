-- public.ops_resolve_review(p_review bigint, p_resolution text, p_actor text, p_note text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_resolve_review(p_review bigint, p_resolution text, p_actor text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_piece uuid; v_kind text; v_state text;
begin
  if not ops_has_right(p_actor, 'manage_stock') then
    raise exception 'not allowed: % lacks manage stock', p_actor;
  end if;
  select r.piece_id, r.kind into v_piece, v_kind from ops_review r
   where r.review_id = p_review and r.status = 'open' for update;
  if not found then raise exception 'review % is not open', p_review; end if;
  if p_resolution is null or p_resolution <> all (
       case when v_kind in ('overdue_in_transit', 'dropped_from_incoming')
            then array['still_in_transit', 'not_delivered']
            else array['sold', 'damaged', 'booked_out', 'still_in_stock'] end) then
    raise exception 'resolution % is not allowed for %', p_resolution, v_kind;
  end if;
  select state into v_state from ops_pieces where piece_id = v_piece for update;
  if p_resolution = 'sold' then
    if v_state <> 'sold' then raise exception 'state % → sold is not allowed', v_state; end if;
  elsif p_resolution in ('damaged', 'booked_out') and v_state <> p_resolution then
    perform ops_move_state(v_piece, p_resolution, p_actor, p_note, null, null,
                           'review_resolved', 'review', p_review::text);
  elsif p_resolution = 'not_delivered' and v_state <> 'not_received' then
    perform ops_move_state(v_piece, 'not_received', p_actor, p_note, null, null,
                           'review_resolved', 'review', p_review::text);
  end if;
  update ops_review
     set status = 'resolved', resolution = p_resolution, resolved_by = p_actor,
         resolved_at = now(), note = coalesce(p_note, note)
   where review_id = p_review;
end $function$;
revoke execute on function public.ops_resolve_review(bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.ops_resolve_review(bigint, text, text, text) to service_role;
