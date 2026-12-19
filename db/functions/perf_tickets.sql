-- public.perf_tickets(p_from date, p_to date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_tickets(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS TABLE(ticket_id uuid, ticket_no text, sold_at date, month date, source text, seller text, seller_id uuid, client_id text, client_raw text, note text, basis text, basis_by text, has_sale boolean, net numeric, gross numeric, units integer, large boolean, lifecycle text, days_since integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 5, slice 5.3b: whose sale it is goes by the person link: the correction's (perf_ticket_marks.person_id), else
  -- the seller rule's (perf_seller_rules.person_id), else the ticket's (ops_tickets.seller_id). seller is that person's
  -- label (the sales rep name, else the name); a name with no person (the store, a name that is no one) as stored.
  with t0 as (
    select o.ticket_id, coalesce(o.display_no, o.ticket_no) ticket_no, o.sold_at, date_trunc('month', o.sold_at)::date as month, o.source,
           o.seller as o_seller, o.seller_id as o_seller_id, nullif(btrim(k.seller), '') as k_seller, k.person_id as k_person_id,
           case when nullif(btrim(k.seller), '') is null then
             (select r.rule_id from perf_seller_rules r where o.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1) end as s_rule,
           coalesce(nullif(btrim(k.client_id), ''), o.client_id) as client_id,
           -- a corrected client is shown under its own name, not the name the ticket came with
           case when nullif(btrim(k.client_id), '') is null then o.client_raw
                else (select coalesce(nullif(btrim(c.name_confirmed), ''), nullif(btrim(c.name_colibri), ''), nullif(btrim(c.name_marketing), ''))
                        from crm_clients c where c.client_id = btrim(k.client_id)) end as client_raw, o.note,
           coalesce(k.basis,
                    (select r.basis from perf_basis_rules r
                      where (r.kind = 'client' and r.pattern = coalesce(nullif(btrim(k.client_id), ''), o.client_id))
                         or (r.kind = 'note' and o.note ilike '%' || r.pattern || '%')
                      order by (r.kind = 'client') desc, r.rule_id limit 1),
                    'retail') as basis,
           case when k.basis is not null then 'mark' else 'rule' end as basis_by
      from ops_tickets o
      left join perf_ticket_marks k on k.ticket_id = o.ticket_id
     where o.store_id = p_store and o.status = 'posted' and o.source <> 'training'
  ), t1 as (
    select t0.*,
           case when t0.k_seller is not null then t0.k_person_id when sr.rule_id is not null then sr.person_id else t0.o_seller_id end as seller_id,
           case when t0.k_seller is not null then t0.k_seller when sr.rule_id is not null then sr.seller else t0.o_seller end as seller_name
      from t0 left join perf_seller_rules sr on sr.rule_id = t0.s_rule
  ), t as (
    select t1.*, coalesce(nullif(btrim(u.crm_rep_label), ''), u.name, t1.seller_name) as seller
      from t1 left join board_users u on u.id = t1.seller_id
  ), s as (
    select t.*, coalesce(l.has_sale, false) as has_sale, coalesce(l.net, 0) as net, coalesce(l.gross, 0) as gross, coalesce(l.units, 0)::int as units
      from t
      left join lateral (
        select bool_or(x.kind = 'sale') as has_sale,
               sum(case when x.kind = 'refund' then -x.net else x.net end) as net,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.price_current, x.price_list, x.net) * coalesce(x.qty, 1)) as gross,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.qty, 1)) as units
          from ops_ticket_lines x where x.ticket_id = t.ticket_id) l on true
  ), h as (
    -- the client's previous retail purchase on an earlier day, over all time
    select s.*, (select max(p.sold_at) from s p where p.client_id = s.client_id and p.basis = 'retail' and p.has_sale and p.sold_at < s.sold_at) as prev_at
      from s
  )
  select h.ticket_id, h.ticket_no, h.sold_at, h.month, h.source, h.seller, h.seller_id, h.client_id, h.client_raw, h.note, h.basis, h.basis_by, h.has_sale,
         h.net, h.gross, h.units,
         h.has_sale and h.net >= 10000 * perf_fx(p_store, h.month) as large,
         case when h.basis <> 'retail' or not h.has_sale then null
              when h.client_id is null then 'no_record'
              when h.prev_at is null then 'new'
              when h.sold_at - h.prev_at <= 250 then 'returning'
              else 'recaptured' end as lifecycle,
         (h.sold_at - h.prev_at)::int as days_since
    from h
   where h.sold_at >= p_from and h.sold_at < p_to;
$function$;
revoke execute on function public.perf_tickets(date, date, smallint) from public, anon, authenticated;
grant execute on function public.perf_tickets(date, date, smallint) to service_role;
