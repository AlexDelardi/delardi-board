-- public.perf_tickets(p_from date, p_to date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_tickets(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS TABLE(ticket_id uuid, ticket_no text, sold_at date, month date, source text, seller text, seller_id uuid, client_id text, client_raw text, note text, basis text, basis_by text, has_sale boolean, net numeric, gross numeric, units integer, large boolean, lifecycle text, days_since integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 6, slice 6.5b: one pass. Every counted ticket up to the end of the period is read once (the client's history
  -- needs the earlier ones); the client's last purchase before the day comes from a window over the client's tickets, not
  -- from a look-up per ticket. What only the answer needs (seller, names, the large-ticket line) is read for the period.
  with a as (
    select o.ticket_id, coalesce(o.display_no, o.ticket_no) as ticket_no, o.sold_at, date_trunc('month', o.sold_at)::date as month, o.source,
           o.seller as o_seller, o.seller_id as o_seller_id, nullif(btrim(k.seller), '') as k_seller, k.person_id as k_person_id,
           nullif(btrim(k.client_id), '') as k_client_id, coalesce(nullif(btrim(k.client_id), ''), o.client_id) as client_id, o.client_raw, o.note,
           coalesce(k.basis,
                    (select r.basis from perf_basis_rules r
                      where (r.kind = 'client' and r.pattern = coalesce(nullif(btrim(k.client_id), ''), o.client_id))
                         or (r.kind = 'note' and o.note ilike '%' || r.pattern || '%')
                      order by (r.kind = 'client') desc, r.rule_id limit 1),
                    'retail') as basis,
           case when k.basis is not null then 'mark' else 'rule' end as basis_by,
           coalesce(l.has_sale, false) as has_sale, coalesce(l.net, 0) as net, coalesce(l.gross, 0) as gross, coalesce(l.units, 0)::int as units
      from ops_tickets o
      left join perf_ticket_marks k on k.ticket_id = o.ticket_id
      left join lateral (
        select bool_or(x.kind = 'sale') as has_sale,
               sum(case when x.kind = 'refund' then -x.net else x.net end) as net,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.price_current, x.price_list, x.net) * coalesce(x.qty, 1)) as gross,
               sum((case when x.kind = 'refund' then -1 else 1 end) * coalesce(x.qty, 1)) as units
          from ops_ticket_lines x where x.ticket_id = o.ticket_id) l on true
     where o.store_id = p_store and o.status = 'posted' and o.source <> 'training' and o.sold_at < p_to
  ), h as (
    -- the client's previous retail purchase on an earlier day, over all time: the days before this one (groups: a day
    -- with two receipts is one step). A ticket with no client has none.
    select a.*, case when a.client_id is not null then
             max(a.sold_at) filter (where a.basis = 'retail' and a.has_sale)
               over (partition by a.client_id order by a.sold_at groups between unbounded preceding and 1 preceding) end as prev_at
      from a
  ), p as (
    select h.*, case when h.k_seller is null then
             (select r.rule_id from perf_seller_rules r where h.note ilike '%' || r.pattern || '%' order by r.rule_id limit 1) end as s_rule
      from h where h.sold_at >= p_from and h.sold_at < p_to
  ), s as (
    -- wave 5, slice 5.3b: whose sale it is goes by the person link: the correction's (perf_ticket_marks.person_id), else
    -- the seller rule's (perf_seller_rules.person_id), else the ticket's (ops_tickets.seller_id). seller is that person's
    -- label (the sales rep name, else the name); a name with no person (the store, a name that is no one) as stored.
    select p.*, case when p.k_seller is not null then p.k_person_id when sr.rule_id is not null then sr.person_id else p.o_seller_id end as seller_id,
           case when p.k_seller is not null then p.k_seller when sr.rule_id is not null then sr.seller else p.o_seller end as seller_name
      from p left join perf_seller_rules sr on sr.rule_id = p.s_rule
  ), fx as materialized (
    -- the month's rate, asked once per month and not once per ticket
    select d.month, perf_fx(p_store, d.month) as fx from (select distinct s.month from s) d
  )
  select s.ticket_id, s.ticket_no, s.sold_at, s.month, s.source, coalesce(nullif(btrim(u.crm_rep_label), ''), u.name, s.seller_name), s.seller_id,
         s.client_id,
         -- a corrected client is shown under its own name, not the name the ticket came with
         case when s.k_client_id is null then s.client_raw
              else (select coalesce(nullif(btrim(c.name_confirmed), ''), nullif(btrim(c.name_colibri), ''), nullif(btrim(c.name_marketing), ''))
                      from crm_clients c where c.client_id = s.k_client_id) end,
         s.note, s.basis, s.basis_by, s.has_sale, s.net, s.gross, s.units,
         s.has_sale and s.net >= 10000 * (select fx.fx from fx where fx.month = s.month) as large,
         case when s.basis <> 'retail' or not s.has_sale then null
              when s.client_id is null then 'no_record'
              when s.prev_at is null then 'new'
              when s.sold_at - s.prev_at <= 250 then 'returning'
              else 'recaptured' end as lifecycle,
         (s.sold_at - s.prev_at)::int as days_since
    from s left join board_users u on u.id = s.seller_id;
$function$;
revoke execute on function public.perf_tickets(date, date, smallint) from public, anon, authenticated;
grant execute on function public.perf_tickets(date, date, smallint) to service_role;
