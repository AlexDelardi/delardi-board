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
  v_p jsonb[];                                                                     -- wave 6, slice 6.5b
  v_over boolean := (now() at time zone 'Asia/Tashkent')::date >= make_date(p_year + 1, 1, 1);   -- the year's last day has passed
begin
  select date_trunc('month', max(sold_at))::date into v_last from ops_tickets
   where store_id = p_store and status = 'posted' and source <> 'training' and sold_at >= v_from and sold_at < v_from + interval '1 year';
  -- a year that is over is compared whole, also when its last months had no sale; one that is not, over the months up to its last ticket
  v_to := case when v_over then (v_from + interval '1 year')::date else coalesce((v_last + interval '1 month')::date, (v_from + interval '1 year')::date) end;
  -- wave 6, slice 6.5b: every period of the screen from one reading of the tickets: 1 to 12 the months of last year,
  -- 13 to 24 the months of the year, 25 the period compared, 26 the same months last year, 27 all of last year
  select array_agg(k.doc order by k.n) into v_p
    from perf_periods(array(select (v_from - interval '1 year' + make_interval(months => i))::date from generate_series(0, 23) i order by i)
                        || v_from || (v_from - interval '1 year')::date || (v_from - interval '1 year')::date,
                      array(select (v_from - interval '1 year' + make_interval(months => i + 1))::date from generate_series(0, 23) i order by i)
                        || v_to || (v_to - interval '1 year')::date || v_from,
                      p_store) k;
  cur := v_p[25];
  ly  := v_p[26];
  select jsonb_agg(jsonb_build_object('month', g.m, 'in_period', g.m < v_to,
           'net', (g.p->>'net')::numeric, 'tickets', (g.p->>'tickets')::int, 'units', (g.p->>'units')::int, 'atv', (g.p->>'atv')::numeric,
           'upt', (g.p->>'upt')::numeric, 'discount_pct', (g.p->>'discount_pct')::numeric,
           'large_net', (g.p->'large'->>'net')::numeric, 'large_tickets', (g.p->'large'->>'tickets')::int, 'base_net', (g.p->'base'->>'net')::numeric,
           'ly_net', (g.l->>'net')::numeric, 'ly_tickets', (g.l->>'tickets')::int, 'ly_atv', (g.l->>'atv')::numeric,
           'plan', pm.plan_uzs, 'visits', pm.visits,
           'conversion', case when pm.visits > 0 then round((g.p->>'tickets')::numeric / pm.visits, 4) end) order by g.m)
    into v_months
    from (select (v_from + make_interval(months => i))::date m, v_p[i + 13] p, v_p[i + 1] l from generate_series(0, 11) i) g
    left join perf_months pm on pm.store_id = p_store and pm.month = g.m;
  select sum(plan_uzs) filter (where month < v_to), sum(plan_uzs) into v_plan_td, v_plan_full
    from perf_months where store_id = p_store and month >= v_from and month < v_from + interval '1 year';
  return jsonb_build_object(
    'year', p_year, 'store_id', p_store, 'through', (v_to - interval '1 month')::date,
    -- a running year is never complete, also when its last month has a ticket (Tashkent time)
    'complete', v_over and v_to = (v_from + interval '1 year')::date,
    'months', v_months, 'cur', cur, 'ly', ly,
    'ly_full', v_p[27],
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
