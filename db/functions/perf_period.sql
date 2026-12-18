-- public.perf_period(p_from date, p_to date, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_period(p_from date, p_to date, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with t as (select * from perf_tickets(p_from, p_to, p_store)),
       r as (select * from t where basis = 'retail'),
       a as (
         select coalesce(sum(net), 0) net, coalesce(sum(gross), 0) gross, count(*) filter (where has_sale) tickets, coalesce(sum(units), 0) units,
                coalesce(sum(net / perf_fx(p_store, month)), 0) net_usd,
                count(*) filter (where has_sale and units >= 2) multi,
                count(*) filter (where large) large_tickets, coalesce(sum(net) filter (where large), 0) large_net,
                count(distinct client_id) filter (where has_sale and client_id is not null) clients
           from r)
  select jsonb_build_object(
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
    'lifecycle', (select jsonb_object_agg(k, jsonb_build_object('tickets', (select count(*) from r where r.lifecycle = k),
                           'net', (select coalesce(sum(r.net), 0) from r where r.lifecycle = k)))
                    from unnest(array['new', 'returning', 'recaptured', 'no_record']) k),
    'excluded', jsonb_build_object('tickets', (select count(*) from t where basis <> 'retail'), 'net', (select coalesce(sum(net), 0) from t where basis <> 'retail')))
    from a;
$function$;
revoke execute on function public.perf_period(date, date, smallint) from public, anon, authenticated;
grant execute on function public.perf_period(date, date, smallint) to service_role;
