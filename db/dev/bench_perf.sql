-- How long the Performance figures take as the tickets grow, before and after 20270108_perf_w6_01_figures: invented tickets
-- over four years (db/tests/fixtures/perf_many.sql), on the local test database only. Rolled back.
--   psql ... -v perf_n=1200 [-v old=0] -f db/dev/bench_perf.sql        (from the repository's root; old=0: today's functions only)
-- One line per answer: tickets | answer | before, ms | now, ms (the middle one of three calls; the old functions once).
\set QUIET on
\set ON_ERROR_STOP on
\if :{?perf_n}
\else
  \set perf_n 600
\endif
\if :{?old}
\else
  \set old 1
\endif
\set perf_seed 1
begin;
set local client_min_messages = warning;
\o /dev/null
\i db/tests/fixtures/perf_old_beside_new.sql
\i db/tests/fixtures/perf_many.sql
select set_config('zz9.old', :'old', true);
\o
create function pg_temp.ms(p_sql text, p_times int) returns numeric language plpgsql as $$
declare t0 timestamptz; a numeric[] := '{}'; x text;
begin
  for i in 1..p_times loop t0 := clock_timestamp(); execute p_sql into x; a := a || round(extract(epoch from clock_timestamp() - t0) * 1000, 1); end loop;
  return (select v from unnest(a) v order by v offset p_times / 2 limit 1);
end $$;
\pset format unaligned
\pset tuples_only on
select :perf_n, w.what, case when current_setting('zz9.old') = '1' then pg_temp.ms(replace(w.q, 'F.', 'perf_old.'), 1) end as before, pg_temp.ms(replace(w.q, 'F.', 'public.'), 3) as now
  from (values (1, 'month', $$select F.perf_month('2026-11-01')::text$$), (2, 'year', $$select F.perf_year(2026)::text$$), (3, 'brands, month', $$select F.perf_brands('2026-11-01', '2026-12-01')::text$$),
               (4, 'brands, year', $$select F.perf_brands('2026-01-01', '2027-01-01')::text$$), (5, 'estimate', $$select F.perf_incentive('2026-11-01')::text$$),
               (6, 'my performance', $$select F.perf_my('Zz9 Chief', '2026-11-01', (select id from board_users where name = 'Zz9 Ann'))::text$$),
               (7, 'managers', $$select F.perf_managers('Zz9 Chief', '2026-10-01')::text$$), (8, 'tickets of a month', $$select string_agg(x::text, '') from F.perf_tickets('2026-11-01', '2026-12-01') x$$)) w(o, what, q)
 order by w.o;
rollback;
