-- Performance, wave 6, slice 6.5b: the functions of 20270108_perf_w6_01_figures give the answers the ones before gave, to
-- the last figure (the answers are compared as text, so 1.0 is not 1.00), for every month and year there is, two stores,
-- every person. Only what the step means to change differs, and it is checked against a count of its own:
--   * the programmes "new client" and "recaptured" (a client back) from January 2027 on;
--   * "complete" of a year that is not over;
--   * a year that is over and has no ticket in its last months: compared whole, no longer up to its last ticket (only such a
--     year; its new answer is put together from the parts of the old one, and nothing else in it may differ). The same for
--     perf_brands of such a year: last year's sales and pieces are those of the whole last year, "through" is December (and
--     for a span no screen asks for, when it is over and its last months have no ticket);
--   * dollars in perf_my, and the store's share of its target there, which is cut and no longer rounded up.
-- From January 2027 the sellers' lines are also set beside Managers' count of these clients.
-- Invented figures only (db/tests/fixtures/perf_many.sql). Everything is rolled back.
-- The functions of before are slow, so the suite looks at every fourth month and at all from December 2026 on (My performance:
-- also at every person and month where both the person and the store have a target). Every month, with
-- more tickets, spread another way (about four minutes; done on 25 Dec 2026 with 620 tickets, spread 1, 2 and 3):
--   psql ... -v perf_n=620 -v perf_seed=2 -v perf_step=1 -f db/tests/perf_t9_same_answers.sql
-- When these figures are next changed on purpose, this test has done its work and goes.
\set QUIET on
\if :{?perf_n}
\else
  \set perf_n 160
\endif
\if :{?perf_seed}
\else
  \set perf_seed 1
\endif
\if :{?perf_step}
\else
  \set perf_step 4
\endif
begin;
set local client_min_messages = warning;
select set_config('zz9.step', :'perf_step', true) as step \gset
\o /dev/null
\i db/tests/fixtures/perf_old_beside_new.sql
\i db/tests/fixtures/perf_many.sql
\o

create temp table z9_n(what text primary key, n int not null) on commit drop;
create function pg_temp.same(p_what text, p_ref text, p_old text, p_new text) returns void language plpgsql as $$
declare i int := 1;
begin
  if p_old is distinct from p_new then
    while substr(p_old, i, 1) = substr(p_new, i, 1) and i < length(p_old) loop i := i + 1; end loop;
    raise exception '% % differs at character %: before "%", now "%"', p_what, p_ref, i, substr(p_old, greatest(i - 160, 1), 260), substr(p_new, greatest(i - 160, 1), 260);
  end if;
  insert into z9_n values (p_what, 1) on conflict (what) do update set n = z9_n.n + 1;
end $$;
-- the old answer of Brands for a period that is over and ends early, as it should be now: last year's sales and pieces are those
-- of the old answer for the whole period a year before (p_ly), and a brand sold only in the part left out before is a line more,
-- with nothing else in it. All the rest is the old answer.
create function pg_temp.brands_whole(p_old jsonb, p_ly jsonb, p_through date) returns jsonb language sql as $$
  with pr as (select lower(x->>'brand') k, x from jsonb_array_elements(p_ly->'brands') x where (x->>'tickets')::int > 0 or (x->>'units')::int <> 0 or (x->>'net')::numeric <> 0),
       ob as (select lower(x->>'brand') k, x from jsonb_array_elements(p_old->'brands') x),
       al as (select coalesce(ob.k, pr.k) k,
                     coalesce(ob.x, jsonb_build_object('brand', pr.x->>'brand', 'net', 0, 'share', case when (p_old->'total'->>'net')::numeric > 0 then 0.0000 end, 'discount_pct', null, 'units', 0, 'tickets', 0, 'asp', null,
                       'stock_units', 0, 'stock_value', null, 'incoming_units', 0, 'arr_units', null, 'arr_rrp_usd', null, 'arr_sold_units', null, 'arr_left_units', null))
                     || jsonb_build_object('ly_net', coalesce((pr.x->>'net')::numeric, 0), 'ly_units', coalesce((pr.x->>'units')::int, 0)) x
                from ob full join pr on pr.k = ob.k)
  select p_old || jsonb_build_object('through', p_through, 'total', p_old->'total' || jsonb_build_object('ly_net', p_ly->'total'->'net'),
    'brands', (select coalesce(jsonb_agg(al.x order by (al.x->>'net')::numeric desc, (al.x->>'ly_net')::numeric desc, (al.x->>'stock_units')::int desc, al.k), '[]'::jsonb) from al)) $$;
create temp view z9_months as select x::date m, (extract(month from x)::int + extract(year from x)::int) % current_setting('zz9.step')::int = 0 as fourth
  from generate_series(date '2023-12-01', date '2028-01-01', interval '1 month') x
 where (extract(month from x)::int + extract(year from x)::int) % current_setting('zz9.step')::int = 0 or x >= '2026-12-01';

do $$
<<perf_t>>
declare
  m date; st smallint; y int; o jsonb; w jsonb; r record; so jsonb; sn jsonb; po jsonb; pw jsonb; i int; j int; v_cnt int; v_paid int; v_before numeric; v_tot numeric;
  v_kind text; v_typed int; v_less jsonb := '{"new":0,"recaptured":0}'; v_same jsonb := '{"new":0,"recaptured":0}'; v_cards int := 0;
  v_today date := (now() at time zone 'Asia/Tashkent')::date; v_rules jsonb; v_from date := '2027-01-01'; a text; b text; e record;
  v_net numeric; v_plan numeric; v_cut int := 0; v_even int := 0; v_whole int := 0; v_wbr int := 0; v_late int := 0; v_early boolean;
begin
  -- the fixtures hold the cases this is about
  assert (select count(*) from (select client_id, sold_at from perf_tickets('2024-01-01', '2028-01-01') where lifecycle = 'new' group by 1, 2 having count(*) > 1 and min(sold_at) < v_from) x) > 1
     and (select count(*) from (select client_id, sold_at from perf_tickets('2024-01-01', '2028-01-01') where lifecycle = 'new' group by 1, 2 having count(*) > 1 and min(sold_at) >= v_from) x) > 0
     and (select count(*) from (select client_id, sold_at from perf_tickets('2024-01-01', '2028-01-01') where lifecycle = 'recaptured' group by 1, 2 having count(*) > 1 and min(sold_at) < v_from) x) > 0
     and (select count(*) from (select client_id, sold_at from perf_tickets('2024-01-01', '2028-01-01') where lifecycle = 'recaptured' group by 1, 2 having count(*) > 1 and min(sold_at) >= v_from) x) > 0
     and exists (select 1 from perf_tickets('2024-01-01', '2028-01-01') where seller is null and basis = 'retail') and exists (select 1 from perf_tickets('2024-01-01', '2028-01-01') where net < 0)
     and exists (select 1 from perf_tickets('2024-01-01', '2028-01-01') where lifecycle = 'recaptured') and (select count(distinct basis) from perf_tickets('2024-01-01', '2028-01-01')) >= 4
     and exists (select 1 from perf_tickets('2024-01-01', '2028-01-01', 902::smallint)), 'the special cases are there';

  -- the tickets themselves, whole and in odd spans
  for r in select * from (values (date '2024-01-01', date '2028-01-01'), ('2025-02-10', '2026-07-19'), ('2026-12-15', '2026-12-16'), ('2027-01-01', '2027-02-01'), ('2026-05-01', '2026-05-01'), ('2030-01-01', '2020-01-01'), (null, '2027-01-01'), ('2024-01-01', null)) v(f, t),
                       unnest(array[1, 902, 7]::smallint[]) s(st) loop
    select string_agg(x::text, E'\n' order by x.ticket_id) into a from perf_old.perf_tickets(r.f, r.t, r.st) x;
    select string_agg(x::text, E'\n' order by x.ticket_id) into b from perf_tickets(r.f, r.t, r.st) x;
    perform pg_temp.same('perf_tickets', concat_ws(' ', r.f, r.t, r.st), a, b);
    perform pg_temp.same('perf_period', concat_ws(' ', r.f, r.t, r.st), perf_old.perf_period(r.f, r.t, r.st)::text, perf_period(r.f, r.t, r.st)::text);
    if r.f is not null and r.t is not null then
      o := perf_old.perf_brands(r.f, r.t, r.st); w := perf_brands(r.f, r.t, r.st);
      if v_today >= r.t and (o->>'through')::date < (r.t - interval '1 month')::date then     -- no screen asks for such a span; it follows the same rule as a year
        o := pg_temp.brands_whole(o, perf_old.perf_brands((r.f - interval '1 year')::date, (r.t - interval '1 year')::date, r.st), (r.t - interval '1 month')::date);
        perform pg_temp.same('perf_brands of an odd span that is over and ends early, now whole', concat_ws(' ', r.f, r.t, r.st), o::text, w::text);
      else
        perform pg_temp.same('perf_brands', concat_ws(' ', r.f, r.t, r.st), o::text, w::text);
      end if;
    end if;
  end loop;

  foreach st in array array[1, 902]::smallint[] loop
    -- the years: the same but for "complete", which now also asks that the year is over, and for a year that is over and has
    -- no ticket in its last months, which is now compared whole
    for y in 2022..2029 loop
      continue when st <> 1 and y % 3 <> 0 and current_setting('zz9.step') <> '1';
      o := perf_old.perf_year(y, st); w := perf_year(y, st);
      v_early := v_today > make_date(y, 12, 31) and (o->>'through')::date < make_date(y, 12, 1);
      if v_early then
        if o->'ly' <> o->'ly_full' and o->'bridge'->'ly' <> 'null'::jsonb then v_whole := v_whole + 1; end if;
        -- the old answer with its own whole last year, whole target and all twelve months in the place of those up to the last ticket
        o := o || jsonb_build_object('through', make_date(y, 12, 1), 'complete', true, 'ly', o->'ly_full',
          'months', (select jsonb_agg(x || '{"in_period":true}' order by x->>'month') from jsonb_array_elements(o->'months') x),
          'plan', (select jsonb_build_object('full', o->'plan'->'full', 'to_date', o->'plan'->'full', 'net_planned_months', sum((x->>'net')::numeric),
                            'attainment', case when (o->'plan'->>'full')::numeric > 0 then round(sum((x->>'net')::numeric) / (o->'plan'->>'full')::numeric, 4) end)
                     from jsonb_array_elements(o->'months') x where x->>'plan' is not null),
          'bridge', jsonb_build_object('ly', perf_bridge((o->'ly_full'->>'tickets')::numeric, (o->'ly_full'->'large'->>'tickets')::numeric, (o->'ly_full'->>'net')::numeric, (o->'ly_full'->'large'->>'net')::numeric,
                                                         (o->'cur'->>'tickets')::numeric, (o->'cur'->'large'->>'tickets')::numeric, (o->'cur'->>'net')::numeric, (o->'cur'->'large'->>'net')::numeric)));
        perform pg_temp.same('perf_year of a year that is over and ends early, now whole', y || ' ' || st, o::text, w::text);
      else
        perform pg_temp.same('perf_year', y || ' ' || st, (o - 'complete')::text, (w - 'complete')::text);
        assert (w->>'complete')::boolean = ((o->>'complete')::boolean and v_today > make_date(y, 12, 31)), 'complete ' || y || ' ' || st;
      end if;
      o := perf_old.perf_brands(make_date(y, 1, 1), make_date(y + 1, 1, 1), st); w := perf_brands(make_date(y, 1, 1), make_date(y + 1, 1, 1), st);
      if v_early then
        assert o->>'through' < make_date(y, 12, 1)::text, 'Brands ended early as well ' || y || ' ' || st;
        po := perf_old.perf_brands(make_date(y - 1, 1, 1), make_date(y, 1, 1), st);
        if o->'total'->'ly_net' <> po->'total'->'net' then v_wbr := v_wbr + 1; end if;
        pw := pg_temp.brands_whole(o, po, make_date(y, 12, 1));
        v_late := v_late + jsonb_array_length(pw->'brands') - jsonb_array_length(o->'brands');
        o := pw;
        perform pg_temp.same('perf_brands of a year that is over and ends early, now whole', y || ' ' || st, o::text, w::text);
      else
        perform pg_temp.same('perf_brands', y || ' ' || st, o::text, w::text);
      end if;
    end loop;

    for m in select z9_months.m from z9_months where st = 1 or z9_months.fourth order by 1 loop
      perform pg_temp.same('perf_brands', m || ' ' || st, perf_old.perf_brands(m, (m + interval '1 month')::date, st)::text, perf_brands(m, (m + interval '1 month')::date, st)::text);
      o := perf_old.perf_month(m + 10, st); w := perf_month(m + 10, st);
      perform pg_temp.same('perf_incentive in perf_month', m || ' ' || st, (w->'incentive')::text, coalesce(perf_incentive(m, st)::text, 'null'));
      if m < v_from then
        perform pg_temp.same('perf_month', m || ' ' || st, o::text, w::text);
      else
        perform pg_temp.same('perf_month without the estimate', m || ' ' || st, (o - 'incentive')::text, (w - 'incentive')::text);
        o := o->'incentive'; w := w->'incentive';
        assert jsonb_array_length(o->'sellers') = jsonb_array_length(w->'sellers'), 'the same lines ' || m;
        v_rules := w->'scheme'->'rules'; v_tot := 0;
        for i in 0..jsonb_array_length(w->'sellers') - 1 loop
          so := o->'sellers'->i; sn := w->'sellers'->i; v_before := 0;
          perform pg_temp.same('a line of the estimate, but the programmes', m || ' ' || st || ' ' || i, (so - array['programmes', 'programmes_before_cap', 'programmes_total', 'total'])::text,
                               (sn - array['programmes', 'programmes_before_cap', 'programmes_total', 'total'])::text);
          for j in 0..jsonb_array_length(sn->'programmes') - 1 loop
            po := so->'programmes'->j; pw := sn->'programmes'->j;
            v_kind := v_rules->'programmes'->j->'rule'->>'value';
            if v_kind is null or v_kind not in ('new', 'recaptured') then
              perform pg_temp.same('a programme that counts neither new clients nor clients back', m || ' ' || i || ' ' || j, po::text, pw::text);
            else
              -- counted another way: each such client of the month, its first receipt picked by the clock and the number
              select count(*) into v_cnt from (
                select distinct on (t.client_id) t.client_id, coalesce(t.seller_id::text, t.seller) k
                  from perf_old.perf_tickets(m, (m + interval '1 month')::date, st) t join ops_tickets q on q.ticket_id = t.ticket_id
                 where t.lifecycle = v_kind
                 order by t.client_id, case q.source when 'colibri' then 1 else 2 end, case q.source when 'colibri' then null else q.loaded_at end, regexp_replace(q.ticket_no, '\D', '', 'g')::int) f
               where f.k = coalesce(sn->>'person_id', sn->>'seller');
              assert (pw->>'auto')::int = v_cnt and v_cnt <= (po->>'auto')::int, format('%s clients %s %s: %s, %s counted here, %s before', v_kind, m, sn->>'seller', pw->>'auto', v_cnt, po->>'auto');
              if v_cnt < (po->>'auto')::int then v_less := v_less || jsonb_build_object(v_kind, (v_less->>v_kind)::int + 1); else v_same := v_same || jsonb_build_object(v_kind, (v_same->>v_kind)::int + 1); end if;
              -- a count typed by hand wins, as before
              v_typed := (select (x.programme_counts->>(pw->>'key'))::int from perf_seller_months x where x.store_id = st and x.month = m and coalesce(x.person_id::text, x.seller) = coalesce(sn->>'person_id', sn->>'seller'));
              v_cnt := coalesce(v_typed, v_cnt);
              v_paid := case when (sn->>'eligible')::boolean then least(v_cnt, (pw->>'max')::int) else 0 end;
              assert (pw->>'count')::int = v_cnt and (pw->>'paid_count')::int = v_paid and (pw->>'amount')::numeric = v_paid * (pw->>'pays')::numeric, 'what such clients pay: ' || pw::text;
              perform pg_temp.same('"' || v_kind || '" but its count', m || ' ' || i, (po - array['auto', 'count', 'paid_count', 'amount'])::text, (pw - array['auto', 'count', 'paid_count', 'amount'])::text);
            end if;
            v_before := v_before + (pw->>'amount')::numeric;
          end loop;
          assert (sn->>'programmes_before_cap')::numeric = v_before and (sn->>'programmes_total')::numeric = least(v_before, (v_rules->>'person_cap')::numeric)
             and (sn->>'total')::numeric = (sn->>'commission')::numeric + (sn->>'programmes_total')::numeric, 'the line adds up: ' || sn::text;
          v_tot := v_tot + (sn->>'total')::numeric;
        end loop;
        assert o->'store' = w->'store' and o->'scheme' = w->'scheme' and (w->'total'->>'total')::numeric = v_tot and o->'total'->'commission' = w->'total'->'commission' and o->'total'->'paid' = w->'total'->'paid', 'the totals ' || m;
        -- Managers and the sellers agree: a card of the first store alone counts the clients once each; the sellers' lines and
        -- the clients whose first receipt has no seller are all of them
        foreach v_kind in array array['new', 'recaptured'] loop
          select coalesce(sum((p.x->>'auto')::int), 0) into v_cnt from jsonb_array_elements(w->'sellers') s, jsonb_array_elements(s->'programmes') with ordinality p(x, n)
           where v_rules->'programmes'->(p.n::int - 1)->'rule'->>'value' = v_kind;
          select v_cnt + count(*) into v_cnt from (
            select distinct on (t.client_id) coalesce(t.seller_id::text, t.seller) k from perf_old.perf_tickets(m, (m + interval '1 month')::date, st) t join ops_tickets q on q.ticket_id = t.ticket_id
             where t.lifecycle = v_kind order by t.client_id, q.source, case q.source when 'colibri' then null else q.loaded_at end, regexp_replace(q.ticket_no, '\D', '', 'g')::int) f where f.k is null;
          assert v_cnt = (select count(distinct t.client_id) from perf_tickets(m, (m + interval '1 month')::date, st) t where t.lifecycle = v_kind), format('%s: the %s clients of the store, once each', m, v_kind);
          if st = 1 and extract(month from m)::int % 2 = 1 and m <= date '2027-12-01' then
            assert v_cnt = (select (l->>'actual')::int from jsonb_array_elements(perf_managers('Zz9 Chief', m)->'cards') c, jsonb_array_elements(c->'lines') l
                             where c->>'name' = 'Zz9 Eve' and c->'stores' = '[1]' and l->>'kind' = case v_kind when 'new' then 'new_clients' else v_kind end), format('%s: Managers and the sellers agree on the %s clients', m, v_kind);
            v_cards := v_cards + 1;
          end if;
        end loop;
      end if;
    end loop;
  end loop;
  assert (v_less->>'new')::int > 0 and (v_same->>'new')::int > 0 and (v_less->>'recaptured')::int > 0 and (v_same->>'recaptured')::int > 0, format('from 2027 some counts went down (%s), others did not (%s)', v_less, v_same);
  assert v_whole > 0, 'a year that is over and ends early, after one that sold in its last months';
  assert v_wbr > 0 and v_late > 0, format('the same on Brands: %s such years, %s brands of last year''s last months only', v_wbr, v_late);
  assert v_cards = 12, 'Managers and the sellers were compared in six months: ' || v_cards;
  insert into z9_n values ('Managers beside the sellers', v_cards), ('counts of new clients that went down', (v_less->>'new')::int), ('counts of clients back that went down', (v_less->>'recaptured')::int);

  -- the managers' cards of every month
  for m in select z9_months.m from z9_months order by 1 loop
    perform pg_temp.same('perf_managers', m::text, perf_old.perf_managers('Zz9 Chief', m)::text, perf_managers('Zz9 Chief', m)::text);
  end loop;

  -- My performance of every person and month; in the short run of every fourth month, and wherever person and store have a target
  for m in select x::date from generate_series(date '2023-12-01', date '2028-01-01', interval '1 month') x order by 1 loop
    v_plan := (select pm.plan_uzs from perf_months pm where pm.store_id = 1 and pm.month = m); v_net := null;
    for e in select u.id, u.name from board_users u where u.name like 'Zz9 %' and u.active and u.sells
                and (exists (select 1 from z9_months x where x.m = perf_t.m and x.fourth)
                     or v_plan > 0 and exists (select 1 from perf_seller_months s where s.store_id = 1 and s.month = m and s.person_id = u.id and s.plan_uzs > 0)) loop
      o := perf_old.perf_my('Zz9 Chief', m, e.id); w := perf_my('Zz9 Chief', m, e.id);
      -- the store's share, apart: both against the store's sales and target themselves; before rounded, now cut
      if w->'store' is not null then
        v_net := coalesce(v_net, (perf_old.perf_period(m, (m + interval '1 month')::date, 1::smallint)->>'net')::numeric);
        assert (o->'store'->>'attainment') is not distinct from (case when v_plan > 0 then round(v_net / v_plan, 4) end)::text
           and (w->'store'->>'attainment') is not distinct from (case when v_plan > 0 then trunc(v_net / v_plan, 4) end)::text,
          format('the store''s share %s: %s of %s, before %s, now %s', m, v_net, v_plan, o->'store', w->'store');
        if v_plan > 0 then
          perform pg_temp.same('a share of the store in perf_my', m || ' ' || e.name, null, null);
          if (w->'store'->>'attainment')::numeric < (o->'store'->>'attainment')::numeric then v_cut := v_cut + 1; else v_even := v_even + 1; end if;
        end if;
        o := o #- '{store,attainment}'; w := w #- '{store,attainment}';
      end if;
      if m >= v_from and w->>'state' = 'ok' then
        -- the programmes are those of the estimate, compared above
        assert w->'programmes_total' = (select s->'programmes_total' from jsonb_array_elements(perf_incentive(m)->'sellers') s where s->>'person_id' = e.id::text), 'the same programmes on both tabs';
        o := o - array['programmes', 'programmes_total']; w := w - array['programmes', 'programmes_total'];
      end if;
      perform pg_temp.same('perf_my without dollars', m || ' ' || e.name, (o - array['fx', 'target_usd', 'sold_usd', 'to_go_usd'])::text, (w - array['fx', 'target_usd', 'sold_usd', 'to_go_usd'])::text);
      if (o->>'fx')::numeric = 12000 then
        perform pg_temp.same('perf_my at 12 000', m || ' ' || e.name, o::text, w::text);
      elsif w->>'state' = 'ok' then
        assert (w->>'fx')::numeric = 12000 and (w->>'target_usd')::numeric = round((w->>'target_uzs')::numeric / 12000) and (w->>'sold_usd')::numeric = round((w->>'sold_uzs')::numeric / 12000)
           and (w->>'to_go_usd')::numeric = round((w->>'to_go_uzs')::numeric / 12000), 'dollars at 12 000: ' || w::text;
        perform pg_temp.same('perf_my at another rate', m || ' ' || e.name, null, null);
      end if;
    end loop;
  end loop;
  assert v_cut > 0 and v_even > 0, format('some shares of the store were rounded up before (%s), others not (%s)', v_cut, v_even);
  insert into z9_n values ('shares of the store that were rounded up before', v_cut);
end $$;
select string_agg(format('%s %s', n, what), ', ' order by what) || '. perf_t9_same_answers ok' as result from z9_n;
rollback;
