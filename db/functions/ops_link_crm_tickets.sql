-- public.ops_link_crm_tickets(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_link_crm_tickets(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n_linked int := 0; v_n int; v_pass int; n_changed int; v_changed jsonb; v_result jsonb;
begin
  if p_actor is null or btrim(p_actor) = '' then raise exception 'actor required'; end if;

  -- pass 1: article with colour suffix; pass 2: article alone (on what pass 1 left)
  for v_pass in 1..2 loop
    with crm as (
      select c.id, c.sold_at::date d, upper(btrim(c.article)) a, c.net_uzs amt,
             row_number() over (partition by c.sold_at::date, upper(btrim(c.article)), c.net_uzs order by c.id) rn
        from crm_transactions c
       where c.ticket_line_id is null and c.article is not null and c.net_uzs is not null
    ), lines as (
      select x.line_id, x.d, x.a, x.amt,
             row_number() over (partition by x.d, x.a, x.amt
                                order by x.store_id, x.ticket_no, x.line_no, x.line_id) rn
        from (select l.line_id, t.sold_at d, t.store_id, t.ticket_no, l.line_no,
                     upper(btrim(case when v_pass = 1 then l.article || ' ' || l.colour else l.article end)) a,
                     case l.kind when 'refund' then -l.net else l.net end amt
                from ops_ticket_lines l join ops_tickets t using (ticket_id)
               where t.source = 'colibri' and l.article is not null and l.net is not null
                 and (v_pass = 2 or l.colour is not null)
                 and not exists (select 1 from crm_transactions u where u.ticket_line_id = l.line_id)) x
    )
    update crm_transactions c set ticket_line_id = p.line_id
      from (select crm.id, lines.line_id from crm join lines using (d, a, amt, rn)) p
     where c.id = p.id;
    get diagnostics v_n = row_count;
    n_linked := n_linked + v_n;
  end loop;
  -- a ticket line just linked takes the number of its line in the copy (one purchase, one number)
  update ops_ticket_lines l set purchase_no = c.id
    from crm_transactions c
   where c.ticket_line_id = l.line_id and l.purchase_no <> c.id;

  -- client recompute for every Colibri ticket with linked lines (crm_transactions.client_id is not null)
  with u as (
    update ops_tickets t set client_id = k.client_id, updated_at = now()
      from (select l.ticket_id,
                   case when count(distinct c.client_id) = 1 then min(c.client_id) end client_id
              from crm_transactions c join ops_ticket_lines l on l.line_id = c.ticket_line_id
             group by l.ticket_id) k
     where t.ticket_id = k.ticket_id and t.source = 'colibri' and t.client_id is distinct from k.client_id
    returning t.ticket_no)
  select count(*), coalesce(jsonb_agg(ticket_no order by ticket_no), '[]'::jsonb) into n_changed, v_changed from u;

  -- the client figures read the tickets: recount every client after a load (only records whose figures change are written)
  perform crm_recompute_purchases(array(select client_id from crm_clients));

  v_result := jsonb_build_object(
    'linked', n_linked,
    'tickets_client_changed', n_changed,
    'tickets_client_changed_list', v_changed,
    'tickets_with_client', (select count(*) from ops_tickets where source = 'colibri' and client_id is not null),
    'tickets_mixed_clients', (
      select coalesce(jsonb_agg(ticket_no order by ticket_no), '[]'::jsonb)
        from (select t.ticket_no
                from crm_transactions c join ops_ticket_lines l on l.line_id = c.ticket_line_id
                join ops_tickets t using (ticket_id)
               where t.source = 'colibri'
               group by t.ticket_id, t.ticket_no having count(distinct c.client_id) > 1) m),
    'crm_unlinked_2023plus', (select count(*) from crm_transactions
                               where ticket_line_id is null and sold_at >= date '2023-01-01'),
    'lines_unlinked', (select count(*) from ops_ticket_lines l join ops_tickets t using (ticket_id)
                        where t.source = 'colibri'
                          and not exists (select 1 from crm_transactions c where c.ticket_line_id = l.line_id)));

  insert into ops_link_runs(actor, result) values (p_actor, v_result);
  return v_result;
end $function$;
revoke execute on function public.ops_link_crm_tickets(text) from public, anon, authenticated;
grant execute on function public.ops_link_crm_tickets(text) to service_role;
