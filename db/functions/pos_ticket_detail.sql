-- public.pos_ticket_detail(p_ticket uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_ticket_detail(p_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t ops_tickets%rowtype;
begin
  select * into t from ops_tickets where ticket_id = p_ticket;
  if not found then return null; end if;
  return jsonb_build_object(
    -- the seller links (ops_tickets.seller_id, ops_ticket_lines.seller_id) stay out; the label the till shows for each
    -- goes beside the stored name as seller_label (wave 5, slice 5.3b; a line's is null when it has no seller of its own).
    -- The links of who entered and who voided the ticket (slice 5.3c) stay out too
    'ticket', (to_jsonb(t) - 'seller_raw' - 'card_no' - 'source_file' - 'seller_id' - 'entered_by_id' - 'voided_by_id')
              || jsonb_build_object('seller_label', pos_seller_label(t.seller_id, t.seller)),
    'lines', coalesce((select jsonb_agg((to_jsonb(l) - 'extra' - 'ticket_id' - 'seller_id')
                                        || jsonb_build_object('seller', l.extra->>'seller',
                                                              'seller_label', pos_seller_label(l.seller_id, l.extra->>'seller'))
                                        order by l.line_no)
                         from ops_ticket_lines l where l.ticket_id = t.ticket_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(y) - 'ticket_id' order by y.payment_id)
                            from ops_ticket_payments y where y.ticket_id = t.ticket_id), '[]'::jsonb),
    'client_name', coalesce((select display_name from crm_queue where client_id = t.client_id), t.client_raw));
end $function$;
revoke execute on function public.pos_ticket_detail(uuid) from public, anon, authenticated;
grant execute on function public.pos_ticket_detail(uuid) to service_role;
