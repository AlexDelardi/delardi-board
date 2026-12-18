-- public.stk_piece_detail(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_detail(p_piece uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o ops_pieces%rowtype; b stk_row; m cat_models%rowtype; v_client text;
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return null; end if;
  select * into b from stk_base('{}'::jsonb) x where x.piece_id = p_piece;
  select * into m from cat_models where model_id = o.model_id;
  select q.display_name into v_client from crm_queue q where q.client_id = o.hold_client_id;
  return jsonb_build_object(
    'piece', stk_row_json(b) || jsonb_build_object('hold_client_id', o.hold_client_id, 'hold_until', o.hold_until,
               'state_note', o.state_note, 'shipped_on', o.shipped_on, 'variant_id', o.variant_id, 'model_id', o.model_id,
               'shipment', o.shipment, 'arrived_on', o.arrived_on, 'arrival_doc', stk_piece_has_arrival_doc(p_piece), 'first_seen_at', o.first_seen_at),
    'model', jsonb_build_object('metal_keys', to_jsonb(m.metal_keys), 'stone_keys', to_jsonb(m.stone_keys),
               'gender', m.gender, 'subcategory', m.subcategory),
    'client_name', v_client,
    'changes', coalesce((
      select jsonb_agg(jsonb_build_object('at', c.at, 'field', c.field, 'old_value', c.old_value, 'new_value', c.new_value,
                'source', c.source, 'actor', c.actor,
                'old_label', case c.field
                  when 'colour' then coalesce((select coalesce(nullif(btrim(cv.colour_code), ''), cv.colour_name_en) from cat_variants cv where cv.variant_id = c.old_value), c.old_value)
                  when 'design' then coalesce((select cm.article from cat_models cm where cm.model_id = c.old_value), c.old_value) end,
                'new_label', case c.field
                  when 'colour' then coalesce((select coalesce(nullif(btrim(cv.colour_code), ''), cv.colour_name_en) from cat_variants cv where cv.variant_id = c.new_value), c.new_value)
                  when 'design' then coalesce((select cm.article from cat_models cm where cm.model_id = c.new_value), c.new_value) end) order by c.at desc, c.change_id desc)
        from (select * from ops_piece_changes x where x.piece_id = p_piece order by x.at desc, x.change_id desc limit 100) c), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.at, 'from_state', e.from_state, 'to_state', e.to_state,
                'reason', e.reason, 'ref_kind', e.ref_kind, 'ref_id', e.ref_id, 'actor', e.actor, 'note', e.note,
                'ticket_id', t.ticket_id, 'ticket_no', coalesce(t.display_no, t.ticket_no)) order by e.at desc, e.event_id desc)
        from ops_piece_events e
        left join ops_ticket_lines l on e.ref_kind = 'ticket_line' and l.line_id::text = e.ref_id
        left join ops_tickets t on t.ticket_id = l.ticket_id
       where e.piece_id = p_piece), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('review_id', r.review_id, 'kind', r.kind, 'status', r.status,
                'raised_at', r.raised_at, 'resolution', r.resolution, 'resolved_by', r.resolved_by,
                'resolved_at', r.resolved_at, 'note', r.note) order by r.raised_at desc, r.review_id desc)
        from ops_review r where r.piece_id = p_piece), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object('ticket_id', t.ticket_id, 'ticket_no', coalesce(t.display_no, t.ticket_no), 'source', t.source,
                'sold_at', t.sold_at, 'kind', l.kind, 'net', l.net, 'status', t.status)
                order by t.sold_at desc, t.ticket_no desc, l.line_no)
        from ops_ticket_lines l join ops_tickets t on t.ticket_id = l.ticket_id
       where l.piece_id = p_piece), '[]'::jsonb));
end $function$;
revoke execute on function public.stk_piece_detail(uuid) from public, anon, authenticated;
grant execute on function public.stk_piece_detail(uuid) to service_role;
