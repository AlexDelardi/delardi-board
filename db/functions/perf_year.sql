-- public.perf_year(p_year integer, p_store smallint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_year(p_year integer, p_store smallint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_from date := make_date(p_year, 1, 1);
  v_last date;      -- the last month of the year that has a ticket
  v_to   date;      -- the day after the period compared
  cur jsonb; ly jsonb; v_months jsonb; v_plan_td numeric; v_plan_full numeric;
begin
  select date_trunc('month', max(sold_at))::date into v_last from ops_tickets
   where store_id = p_store and status = 'posted' and source <> 'training' and sold_at >= v_from and sold_at < v_from + interval '1 year';
  v_to := coalesce((v_last + interval '1 month')::date, (v_from + interval '1 year')::date);
  cur := perf_period(v_from, v_to, p_store);
  ly  := perf_period((v_from - interval '1 year')::date, (v_to - interval '1 year')::date, p_store);
  select jsonb_agg(jsonb_build_object('month', g.m, 'in_period', g.m < v_to,
           'net', (k.p->>'net')::numeric, 'tickets', (k.p->>'tickets')::int, 'units', (k.p->>'units')::int, 'atv', (k.p->>'atv')::numeric,
           'upt', (k.p->>'upt')::numeric, 'discount_pct', (k.p->>'discount_pct')::numeric,
           'large_net', (k.p->'large'->>'net')::numeric, 'large_tickets', (k.p->'large'->>'tickets')::int, 'base_net', (k.p->'base'->>'net')::numeric,
           'ly_net', (l.p->>'net')::numeric, 'ly_tickets', (l.p->>'tickets')::int, 'ly_atv', (l.p->>'atv')::numeric,
           'plan', pm.plan_uzs, 'visits', pm.visits,
           'conversion', case when pm.visits > 0 then round((k.p->>'tickets')::numeric / pm.visits, 4) end) order by g.m)
    into v_months
    from (select (v_from + make_interval(months => i))::date m from generate_series(0, 11) i) g
    cross join lateral (select perf_period(g.m, (g.m + interval '1 month')::date, p_store) p) k
    cross join lateral (select perf_period((g.m - interval '1 year')::date, (g.m - interval '11 months')::date, p_store) p) l
    left join perf_months pm on pm.store_id = p_store and pm.month = g.m;
  select sum(plan_uzs) filter (where month < v_to), sum(plan_uzs) into v_plan_td, v_plan_full
    from perf_months where store_id = p_store and month >= v_from and month < v_from + interval '1 year';
  return jsonb_build_object(
    'year', p_year, 'store_id', p_store, 'through', (v_to - interval '1 month')::date, 'complete', v_to = (v_from + interval '1 year')::date,
    'months', v_months, 'cur', cur, 'ly', ly,
    'ly_full', perf_period((v_from - interval '1 year')::date, v_from, p_store),
    'plan', jsonb_build_object('to_date', v_plan_td, 'full', v_plan_full,
              -- attainment only over the months that have a plan, so a year with two planned months is not judged on twelve
              'net_planned_months', (select sum((m->>'net')::numeric) from jsonb_array_elements(v_months) m where (m->>'plan') is not null and (m->>'in_period')::boolean),
              'attainment', case when v_plan_td > 0 then round((select sum((m->>'net')::numeric) from jsonb_array_elements(v_months) m
                                   where (m->>'plan') is not null and (m->>'in_period')::boolean) / v_plan_td, 4) end),
    'bridge', jsonb_build_object('ly',
      perf_bridge((ly->>'tickets')::numeric, (ly->'large'->>'tickets')::numeric, (ly->>'net')::numeric, (ly->'large'->>'net')::numeric,
                  (cur->>'tickets')::numeric, (cur->'large'->>'tickets')::numeric, (cur->>'net')::numeric, (cur->'large'->>'net')::numeric)));
end $function$;
revoke execute on function public.perf_year(integer, smallint) from public, anon, authenticated;
grant execute on function public.perf_year(integer, smallint) to service_role;
