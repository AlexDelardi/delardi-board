-- public.perf_periods(p_from date[], p_to date[], p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_periods(p_from date[], p_to date[], p_store smallint DEFAULT 1)
 RETURNS TABLE(n integer, doc jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- wave 6, slice 6.5b: the figures of several periods from one reading of the tickets. Period n is from p_from[n] to the
  -- day before p_to[n]; doc is its document. perf_period is this function for one period, so there is one definition.
  -- The tickets are read for the span that holds every period: a ticket's figures and its client's history do not depend
  -- on the span asked for.
  with pp as (
    select x.n::int as n, x.f, x.t from unnest(p_from, p_to) with ordinality x(f, t, n)
  ), t as materialized (
    select k.* from (select min(pp.f) as f, max(pp.t) as t from pp) w cross join lateral perf_tickets(w.f, w.t, p_store) k
  ), fx as materialized (
    select d.month, perf_fx(p_store, d.month) as fx from (select distinct t.month from t) d
  ), r as (
    select pp.n, t.*, t.basis = 'retail' as retail, case when t.basis = 'retail' then t.net / (select fx.fx from fx where fx.month = t.month) end as net_usd
      from pp join t on t.sold_at >= pp.f and t.sold_at < pp.t
  ), g as (
    select r.n, sum(r.net) filter (where r.retail) net, sum(r.gross) filter (where r.retail) gross,
           count(*) filter (where r.retail and r.has_sale) tickets, sum(r.units) filter (where r.retail) units, sum(r.net_usd) net_usd,
           count(*) filter (where r.retail and r.has_sale and r.units >= 2) multi,
           count(*) filter (where r.retail and r.large) large_tickets, sum(r.net) filter (where r.retail and r.large) large_net,
           count(distinct r.client_id) filter (where r.retail and r.has_sale and r.client_id is not null) clients,
           count(*) filter (where not r.retail) out_tickets, sum(r.net) filter (where not r.retail) out_net
      from r group by r.n
  ), a as (
    select pp.n, coalesce(g.net, 0) net, coalesce(g.gross, 0) gross, coalesce(g.tickets, 0) tickets, coalesce(g.units, 0) units,
           coalesce(g.net_usd, 0) net_usd, coalesce(g.multi, 0) multi, coalesce(g.large_tickets, 0) large_tickets, coalesce(g.large_net, 0) large_net,
           coalesce(g.clients, 0) clients, coalesce(g.out_tickets, 0) out_tickets, coalesce(g.out_net, 0) out_net
      from pp left join g on g.n = pp.n
  ), life as (
    select pp.n, k.k, count(r.n) tickets, coalesce(sum(r.net), 0) net
      from pp cross join unnest(array['new', 'returning', 'recaptured', 'no_record']) k(k)
      left join r on r.n = pp.n and r.lifecycle = k.k
     group by pp.n, k.k
  ), lc as (
    select life.n, jsonb_object_agg(life.k, jsonb_build_object('tickets', life.tickets, 'net', life.net)) doc from life group by life.n
  )
  select a.n, jsonb_build_object(
    'net', a.net, 'gross', a.gross, 'net_usd', round(a.net_usd, 2),
    'discount_pct', case when a.gross > 0 then round((a.gross - a.net) / a.gross, 4) end,
    'tickets', a.tickets, 'units', a.units,
    'upt', case when a.tickets > 0 then round(a.units::numeric / a.tickets, 2) end,
    'atv', case when a.tickets > 0 then round(a.net / a.tickets) end,
    'asp', case when a.units > 0 then round(a.net / a.units) end,
    'multi_item_share', case when a.tickets > 0 then round(a.multi::numeric / a.tickets, 4) end,
    'large', jsonb_build_object('tickets', a.large_tickets, 'net', a.large_net),
    'base', jsonb_build_object('tickets', a.tickets - a.large_tickets, 'net', a.net - a.large_net,
              'avg', case when a.tickets - a.large_tickets > 0 then round((a.net - a.large_net) / (a.tickets - a.large_tickets)) end),
    'clients', a.clients,
    'lifecycle', lc.doc,
    'excluded', jsonb_build_object('tickets', a.out_tickets, 'net', a.out_net))
    from a join lc on lc.n = a.n;
$function$;
revoke execute on function public.perf_periods(date[], date[], smallint) from public, anon, authenticated;
grant execute on function public.perf_periods(date[], date[], smallint) to service_role;
