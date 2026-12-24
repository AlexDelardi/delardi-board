-- public.cat_buyers_of(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_buyers_of(p_models text[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Who bought these references (one, or all of a fold): the sales as the screens read them (crm_lines_next: the tickets, and the lines of history
  -- that have no ticket). A voided or a training ticket is not in that reading; the client is the record the sale
  -- belongs to now (a merged record's sales are its survivor's); the seller is the ticket line's: since wave 5, slice
  -- 5.3b the label of its person (the line's own seller's when the line names one, else the ticket's; for a line of
  -- history, the person its name reads as), 'Shared (store)' for the store, else the name as stored.
  select coalesce(jsonb_agg(r order by r->>'sold_at' desc, (r->>'id')::bigint desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', t.id,
      'sold_at', t.sold_at,
      'client_id', t.client_id,
      'client_name', q.display_name,
      'related_party', coalesce(c.related_party, false),
      'seller', coalesce(acc_seller_label(case when l.line_id is null then acc_person_of(t.advisor, 'seller')
                                               when nullif(btrim(l.extra->>'seller'), '') is not null then l.seller_id
                                               else k.seller_id end),
                         case when lower(btrim(t.advisor)) in ('unassigned', 'shared (store)') then 'Shared (store)' end, t.advisor),
      'model_id', t.cat_model_id,
      'variant_id', t.cat_variant_id,
      'size', l.size,
      'serial', l.serial_raw,
      'qty', t.qty,
      'net_uzs', t.net_uzs,
      'ticket_id', t.ticket_id,
      'ticket_no', coalesce(k.display_no, k.ticket_no),
      'refund', coalesce(l.kind = 'refund', false) or coalesce(t.qty, 0) < 0) r
    from crm_lines_next t
    left join crm_clients c on c.client_id = t.client_id
    left join crm_queue q on q.client_id = t.client_id
    left join ops_ticket_lines l on l.line_id = t.ticket_line_id
    left join ops_tickets k on k.ticket_id = l.ticket_id
    where t.cat_model_id = any(p_models)
  ) x
$function$;
revoke execute on function public.cat_buyers_of(text[]) from public, anon, authenticated;
grant execute on function public.cat_buyers_of(text[]) to service_role;
