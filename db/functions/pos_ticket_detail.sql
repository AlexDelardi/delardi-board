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
    'ticket', to_jsonb(t) - 'seller_raw' - 'card_no' - 'source_file' - 'seller_id',
    -- a line's seller link (ops_ticket_lines.seller_id, wave 5 slice 5.3b) stays out, as the ticket's does
    'lines', coalesce((select jsonb_agg((to_jsonb(l) - 'extra' - 'ticket_id' - 'seller_id')
                                        || jsonb_build_object('seller', l.extra->>'seller') order by l.line_no)
                         from ops_ticket_lines l where l.ticket_id = t.ticket_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(y) - 'ticket_id' order by y.payment_id)
                            from ops_ticket_payments y where y.ticket_id = t.ticket_id), '[]'::jsonb),
    'client_name', coalesce((select display_name from crm_queue where client_id = t.client_id), t.client_raw));
end $function$;
revoke execute on function public.pos_ticket_detail(uuid) from public, anon, authenticated;
grant execute on function public.pos_ticket_detail(uuid) to service_role;
