-- The Performance functions of before 20270108_perf_w6_01_figures beside today's: schema perf_old holds the old texts,
-- taken from the step's undo file and set to call one another there; public has today's. Run it from the repository's
-- root, inside a transaction that is rolled back. Used by db/tests/perf_t9_same_answers.sql and db/dev/bench_perf.sql.
\set rollback_figures_body `sed -E '/^(begin|commit);[[:space:]]*$/d; /^notify /d' db/rollback/perf_w6_01_figures_rollback.sql`
:rollback_figures_body
create schema perf_old;
do $$
declare f regprocedure; d text;
begin
  assert to_regprocedure('public.perf_periods(date[],date[],smallint)') is null, 'the undo file takes the new function away';
  foreach f in array array['perf_tickets(date,date,smallint)', 'perf_period(date,date,smallint)', 'perf_incentive(date,smallint)', 'perf_month(date,smallint)',
                           'perf_year(integer,smallint)', 'perf_brands(date,date,smallint)', 'perf_my(text,date,uuid,smallint)',
                           'perf_manager_card_json(bigint,text)', 'perf_managers(text,date)']::regprocedure[] loop
    d := pg_get_functiondef(f);
    assert position('CREATE OR REPLACE FUNCTION public.' in d) = 1 and position('SET search_path TO ''public'', ''pg_temp''' in d) > 0, f::text;
    d := replace(replace(d, 'CREATE OR REPLACE FUNCTION public.', 'CREATE FUNCTION perf_old.'), 'SET search_path TO ''public'', ''pg_temp''', 'SET search_path TO ''perf_old'', ''public'', ''pg_temp''');
    execute d;
  end loop;
end $$;
\i db/functions/perf_tickets.sql
\i db/functions/perf_periods.sql
\i db/functions/perf_period.sql
\i db/functions/perf_incentive.sql
\i db/functions/perf_month.sql
\i db/functions/perf_year.sql
\i db/functions/perf_brands.sql
\i db/functions/perf_my.sql
