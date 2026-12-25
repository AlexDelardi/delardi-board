-- Invented figures for Performance: :perf_n tickets over four years (2024 to 2027), with every special case the figures
-- know, spread by a fixed rule (the same rows each time; another :perf_seed spreads them differently). Used by
-- db/tests/perf_t9_same_answers.sql and db/dev/bench_perf.sql, inside a transaction that is rolled back.
-- People 'Zz9 ...', clients 'ZZ9-...', models 'ZZ9-...', tickets 'Z9-...'. Nothing here is a real name or figure.
--   tickets: Colibri, the till (with a Colibri number and without), training, void; no seller, the store as seller, a name
--     that is no one, a former seller, another spelling of a seller; no client; two and three receipts of a client on one
--     day, by one seller or two; a second store; a month and the last months of a year without a ticket
--   beside them 30 fixed tickets: ten clients back after 300 days with two receipts on the day of return, in 2026 and 2027,
--     by one seller or two, the first without a seller, posted in the order of the numbers and against it, and in Colibri
--   and seven more of 2021 and 2022: a year that is over and sold nothing after September, after one that sold until December,
--     one brand of it in November only
--   lines: none, one to four, refunds alone and beside a sale, quantity 2, no price, no net, a brand spelled differently
--   corrections: basis, seller (a person, a name that is no one), client, blanks, a note alone
--   rules: two seller rules that both match, a rule for a name that is no one, basis rules by client and by note
--   months: with and without plan, a plan of 0, a typed rate, visits of 0; the split with typed counts, no commission, not
--     eligible, switched off, no person
--   schemes: none before 2024-03, then two; all kinds of programme, one unknown kind, one without a rule
create function pg_temp.z9(p_salt text, p_g bigint, p_m int) returns int language sql immutable as
  $$ select ((hashtextextended(p_salt || ':' || p_g, 7) & 2147483647) % p_m)::int $$;
select set_config('zz9.n', :'perf_n', true) is not null and set_config('zz9.seed', :'perf_seed', true) is not null as set \gset perf_

insert into ops_stores(store_id, code, name) values (902, 'ZZ-9', 'Zz9 Second Store');
insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_view_performance, can_edit_performance, can_view_my_performance, can_view_manager_kpis) values
  ('Zz9 Chief', 'zz9-h-0', true, false, null, true, true, true, true),
  ('Zz9 Ann', 'zz9-h-1', true, true, 'Ann Zz9', false, false, true, false),
  ('Zz9 Bee', 'zz9-h-2', true, true, 'Bee Zz9', false, false, true, false),
  ('Zz9 Cee Person', 'zz9-h-3', true, true, 'Cee Zz9', false, false, true, false),
  ('Zz9 Dee Person', 'zz9-h-4', false, true, 'Dee Zz9', false, false, false, false),
  ('Zz9 Eve', 'zz9-h-5', true, false, null, false, false, true, false);
insert into crm_sales_reps(source_name, label, active) values
  ('Zz9 Ann', 'Ann Zz9', true), ('Zz9 Bee', 'Bee Zz9', true), ('Zz9 Cee Colibri', 'Cee Zz9', true), ('Zz9 Dee Colibri', 'Dee Zz9', false);
insert into crm_clients(client_id, record_type, name_confirmed, name_colibri, name_marketing)
  select 'ZZ9-' || g, 'client', case when g % 3 = 0 then 'Zz9 Confirmed ' || g when g % 3 = 1 then '  ' end, case when g % 4 <> 0 then 'Zz9 Colibri ' || g end, 'Zz9 Form ' || g
    from generate_series(1, greatest(:perf_n / 3, 12)) g;
insert into crm_clients(client_id, record_type, name_colibri) select 'ZZ9-N' || g, 'client', 'Zz9 Fresh ' || g from generate_series(1, :perf_n) g;
insert into cat_models(model_id, article, brand, category, retail_category) values
  ('ZZ9-W1', 'ZZ9-W1', 'Zz9 Watch', 'watch', 'Watches'), ('ZZ9-W2', 'ZZ9-W2', 'Zz9 Skip', 'watch', 'Watches'),
  ('ZZ9-J1', 'ZZ9-J1', 'Zz9 Brand', 'jewellery', 'Rings'), ('ZZ9-J2', 'ZZ9-J2', '  ', 'jewellery', 'Rings');
insert into perf_basis_rules(kind, pattern, basis) values ('client', 'ZZ9-5', 'founder'), ('note', 'zz9staff', 'staff'), ('client', 'ZZ9-7', 'trade'), ('note', 'зз9сотр', 'other');
insert into perf_seller_rules(pattern, seller) values ('zz9sold bee', 'Zz9 Bee'), ('zz9sold', 'Zz9 Dee Person'), ('зз9продал', 'Zz9 Nobody');

do $$
declare
  n int := current_setting('zz9.n')::int; sd text := current_setting('zz9.seed') || '/';
  g int; i int; v_day date := '2024-01-02'; v_cl text; v_who text; v_src text; v_id uuid; k int; v_note text; v_store int; nl int; v_kind text; m date;
  v_clients int := greatest(n / 3, 12); r int;
begin
  for g in 1..n loop
    -- a day of the four years; every fifth ticket is the last one's client on the last one's day, every 25th a third one
    k := case when g % 5 = 0 then 1 when g % 25 = 1 and g > 1 then 2 else 0 end;
    if k = 0 then
      v_day := '2024-01-02'::date + pg_temp.z9(sd || 'day', g, 1455);
      -- no ticket in November 2025 and after October 2024 (a year that ends early); one in December 2026 always
      if v_day >= '2024-11-01' and v_day < '2025-01-01' then v_day := v_day - 200; end if;
      if v_day >= '2025-11-01' and v_day < '2025-12-01' then v_day := v_day + 31; end if;
      if g = 3 then v_day := '2026-12-15'; end if;
      if g = 4 then v_day := '2025-12-31'; end if;
      if g = 8 then v_day := '2027-01-01'; end if;
      -- in 2027 every other one is a client nobody has seen before
      v_cl := case when pg_temp.z9(sd || 'nocl', g, 9) = 0 then null when v_day >= '2027-01-01' and pg_temp.z9(sd || 'fresh', g, 2) = 0 then 'ZZ9-N' || g else 'ZZ9-' || (1 + pg_temp.z9(sd || 'cl', g, v_clients)) end;
    end if;
    v_store := case when pg_temp.z9(sd || 'store', g, 11) = 0 then 902 else 1 end;
    v_who := (array['Zz9 Ann', 'Zz9 Ann', 'Ann Zz9', 'Zz9 Bee', 'Zz9 Bee', 'Zz9 Cee Colibri', 'Zz9 Cee Person', 'Zz9 Dee Colibri', 'Zz9 Eve', 'Zz9 Nobody', 'Unassigned', null])[1 + pg_temp.z9(sd || 'who', g, 12)];
    v_src := case pg_temp.z9(sd || 'src', g, 20) when 0 then 'training' when 1 then 'delardi' when 2 then 'delardi' when 3 then 'delardi' else 'colibri' end;
    if v_day >= '2027-01-01' and v_src = 'colibri' and g % 4 <> 0 then v_src := 'delardi'; end if;
    v_note := (array[null, '', 'card', 'cash', 'ZZ9SOLD Bee, card', 'zz9sold', 'ЗЗ9ПРОДАЛ кто-то', 'Zz9Staff', 'зз9СОТР', null, null, 'gift 100%'])[1 + pg_temp.z9(sd || 'note', g, 12)];
    insert into ops_tickets(store_id, source, ticket_no, display_no, sold_at, status, seller, client_id, client_raw, note, loaded_at, void_reason, voided_by, voided_at)
      values (v_store, v_src, case when v_src = 'colibri' then g::text else 'Z9-' || g end, case when v_src = 'delardi' and g % 2 = 0 then 'C' || g end, v_day,
              case when pg_temp.z9(sd || 'void', g, 23) = 0 then 'void' else 'posted' end, v_who, v_cl, 'raw ' || g, v_note,
              -- the till's receipts of a day are not always posted in the order of their numbers here: the time decides
              (v_day + time '10:00' + make_interval(mins => pg_temp.z9(sd || 'min', g, 500))) at time zone 'Asia/Tashkent',
              case when pg_temp.z9(sd || 'void', g, 23) = 0 then 'zz' end, case when pg_temp.z9(sd || 'void', g, 23) = 0 then 'Zz9 Chief' end, case when pg_temp.z9(sd || 'void', g, 23) = 0 then now() end)
      returning ticket_id into v_id;
    nl := pg_temp.z9(sd || 'lines', g, 16);
    nl := case when nl = 0 then 0 when nl < 9 then 1 when nl < 13 then 2 when nl < 15 then 3 else 4 end;
    for i in 1..nl loop
      r := pg_temp.z9(sd || 'kind' || i, g, 10);
      v_kind := case when r = 0 or (r = 1 and i > 1) then 'refund' else 'sale' end;
      insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_list, price_current, net, brand_raw, model_id)
        select v_id, i, v_kind, 'Zz9', case when pg_temp.z9(sd || 'qty' || i, g, 8) = 0 then 2 else 1 end,
               case when pg_temp.z9(sd || 'pl' || i, g, 5) > 0 then x.p end, case when pg_temp.z9(sd || 'pc' || i, g, 5) > 0 then x.p end,
               case when pg_temp.z9(sd || 'net' || i, g, 19) > 0 then round(x.p * (100 - pg_temp.z9(sd || 'disc' || i, g, 4) * 3.5) / 100) end,
               (array['Zz9 Brand', 'zz9 brand ', 'Zz9 Watch', 'ZZ9 WATCH', 'Zz9 Skip', 'Zz9 Other', null, '  '])[1 + pg_temp.z9(sd || 'br' || i, g, 8)],
               (array['ZZ9-W1', 'ZZ9-W2', 'ZZ9-J1', 'ZZ9-J2', null, null])[1 + pg_temp.z9(sd || 'mod' || i, g, 6)]
          from (select (1 + pg_temp.z9(sd || 'price' || i, g, 97)) * 1370001::numeric * case when pg_temp.z9(sd || 'big' || i, g, 14) = 0 then 9 else 1 end as p) x;
    end loop;
    -- corrections: about every eighth ticket
    r := pg_temp.z9(sd || 'mark', g, 64);
    if r < 8 then
      insert into perf_ticket_marks(ticket_id, basis, seller, client_id, note, updated_by) values (v_id,
        case r when 0 then 'retail' when 1 then 'trade' when 2 then 'staff' end,
        case r when 1 then ' ' when 3 then 'Zz9 Bee' when 4 then 'Zz9 Nobody' when 5 then 'Zz9 Dee Person' end,
        case r when 0 then '' when 3 then 'ZZ9-' || (1 + pg_temp.z9(sd || 'mcl', g, v_clients)) when 6 then 'ZZ9-' || (1 + pg_temp.z9(sd || 'mcl', g, v_clients)) end,
        case when r in (2, 7) then 'zz9 note' end, 'Zz9 Chief');
    end if;
  end loop;

  -- clients back after a long time, two receipts on the day of return (g, the day, the sellers of receipt a and b, the minute
  -- each was posted, the source, the store); the purchase before is 300 days older
  for r, v_day, v_who, v_note, i, k, v_src, v_store in select * from (values
      (1, date '2026-03-12', 'Zz9 Ann', 'Zz9 Ann', 1, 2, 'delardi', 1), (2, '2026-12-12', 'Zz9 Ann', 'Zz9 Bee', 2, 1, 'delardi', 1), (3, '2026-12-13', 'Zz9 Bee', 'Zz9 Ann', 1, 2, 'colibri', 1),
      (4, '2027-01-14', 'Zz9 Ann', 'Zz9 Ann', 1, 2, 'delardi', 1), (5, '2027-01-14', 'Zz9 Ann', 'Zz9 Bee', 2, 1, 'delardi', 1), (6, '2027-03-15', 'Zz9 Bee', 'Zz9 Ann', 2, 1, 'colibri', 1),
      (7, '2027-03-15', null, 'Zz9 Ann', 1, 2, 'delardi', 1), (8, '2027-05-16', 'Zz9 Bee', null, 1, 2, 'delardi', 1), (9, '2027-06-17', 'Zz9 Bee', 'Zz9 Ann', 1, 2, 'delardi', 902),
      (10, '2027-07-18', 'Zz9 Cee Person', 'Zz9 Nobody', 1, 2, 'delardi', 1)) x loop
    insert into crm_clients(client_id, record_type, name_colibri) values ('ZZ9-R' || r, 'client', 'Zz9 Back ' || r);
    for g in 0..2 loop
      insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, client_id, loaded_at)
        values (v_store, v_src, case when v_src = 'colibri' then '' else 'Z9-' end || (90000 + r * 10 + g), case when g = 0 then v_day - 300 else v_day end, 'posted',
                case g when 2 then v_note else v_who end, 'ZZ9-R' || r, (v_day + time '12:00' + make_interval(mins => case g when 1 then i when 2 then k else 0 end)) at time zone 'Asia/Tashkent')
        returning ticket_id into v_id;
      insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (v_id, 1, 'sale', 'Zz9', 1, 7000000, 7000000, 'Zz9 Brand');
    end loop;
  end loop;

  -- 2022 has no ticket after September, 2021 had; every month of 2022 but April has a target
  for g, v_day, r in select * from (values (1, date '2021-02-03', 40000000), (2, '2021-09-30', 250000000), (3, '2021-11-11', 30000000), (4, '2021-12-31', 170000000),
      (5, '2022-01-01', 60000000), (6, '2022-04-05', 210000000), (7, '2022-09-30', 90000000)) x loop
    insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, loaded_at) values (1, 'delardi', 'Z9-' || (80000 + g), v_day, 'posted', 'Zz9 Ann', v_day) returning ticket_id into v_id;
    insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw) values (v_id, 1, 'sale', 'Zz9', 1, r, r, case g when 3 then 'Zz9 Late' else 'Zz9 Brand' end);
  end loop;
  insert into perf_months(store_id, month, plan_uzs, updated_by) select 1, make_date(2022, k.n, 1), case when k.n <> 4 then 50000000 end, 'Zz9 Chief' from generate_series(1, 12) k(n);

  -- the months: plan, rate, visits, the split
  for m in select x::date from generate_series(date '2023-12-01', date '2028-02-01', interval '1 month') x loop
    g := (extract(year from m) * 12 + extract(month from m))::int;
    for v_store in select unnest(array[1, 902]) loop
      if pg_temp.z9(sd || 'pm' || v_store, g, 5) > 0 then
        insert into perf_months(store_id, month, plan_uzs, plan_tickets, plan_large_tickets, plan_large_uzs, visits, visits_appointment, fx, note, updated_by)
        values (v_store, m, (array[null, 0, 90000000, 250000000, 400000001, 777000000])[1 + pg_temp.z9(sd || 'plan' || v_store, g, 6)],
                (array[null, 0, 6, 9])[1 + pg_temp.z9(sd || 'pt', g, 4)], (array[null, 1, 2])[1 + pg_temp.z9(sd || 'pl', g, 3)], (array[null, 130000000])[1 + pg_temp.z9(sd || 'plu', g, 2)],
                (array[null, 0, 17, 40])[1 + pg_temp.z9(sd || 'v', g, 4)], null, (array[null, null, 12650.50, 13000])[1 + pg_temp.z9(sd || 'fx' || v_store, g, 4)], null, 'Zz9 Chief');
      end if;
      i := 0;
      for v_who in select unnest(array['Zz9 Ann', 'Zz9 Bee', 'Zz9 Cee Person', 'Zz9 Dee Person', 'Zz9 Nobody']) loop
        i := i + 1;
        if pg_temp.z9(sd || 'sm' || v_who || v_store, g, 5) > 1 then
          insert into perf_seller_months(store_id, month, seller, plan_uzs, commission, programme_counts, paid_uzs, share_pct, eligible, pos)
          values (v_store, m, v_who, (array[null, 30000000, 77000000, 200000000])[1 + pg_temp.z9(sd || 'sp' || v_who, g, 4)], pg_temp.z9(sd || 'cm' || v_who, g, 5) > 0,
                  (array['{}', '{}', '{"newc":3}', '{"two_piece":0,"brandx":null}', '{"focus":7,"zz":1,"recaptured":1}'])[1 + pg_temp.z9(sd || 'pc' || v_who, g, 5)]::jsonb,
                  (array[null, null, 1500000])[1 + pg_temp.z9(sd || 'pd' || v_who, g, 3)], (array[null, 25.5, 40])[1 + pg_temp.z9(sd || 'sh' || v_who, g, 3)],
                  pg_temp.z9(sd || 'el' || v_who, g, 6) > 0, case when g % 2 = 0 then i end);
        end if;
      end loop;
    end loop;
  end loop;
end $$;

insert into perf_schemes(valid_from, name, rules) values
  ('2024-03-01', 'Zz9 first', '{"bands":[{"from":0.85,"rate":0.004},{"from":1.05,"rate":0.007}],"programmes":[{"key":"newc","label":"New client","pays":220000,"max":2,"rule":{"kind":"lifecycle","value":"new"}},
     {"key":"odd","label":"Unknown","pays":1,"max":1,"rule":{"kind":"zz"}},{"key":"none","label":"No rule","pays":1,"max":1}]}'),
  ('2025-02-01', 'Zz9 second', '{"bands":[{"from":0.2,"rate":0.004},{"from":0.85,"rate":0.0075},{"from":1.25,"rate":0.012}],
      "guardrail":[{"from":1.02,"factor":1},{"from":0.92,"factor":0.96},{"from":0.82,"factor":0.91},{"from":0,"factor":0.83}],"person_cap":1500000,
      "programmes":[{"key":"two_piece","label":"Two-piece ticket","label_ru":"Две вещи","pays":270000,"max":2,"rule":{"kind":"multi_item"}},
        {"key":"focus","label":"Watch focus","pays":640000,"max":3,"rule":{"kind":"category","category":"watch","exclude_brands":["Zz9 Skip"]}},
        {"key":"cat","label":"Jewellery","pays":1000,"max":9,"rule":{"kind":"category","category":"jewellery"}},
        {"key":"brandx","label":"Brand","pays":330000,"max":2,"rule":{"kind":"brand","brands":["zz9 brand","ZZ9 Watch "]}},
        {"key":"recaptured","label":"Recaptured","pays":430000,"max":2,"rule":{"kind":"lifecycle","value":"recaptured"}},
        {"key":"ret","label":"Returning","pays":10000,"max":5,"rule":{"kind":"lifecycle","value":"returning"}},
        {"key":"walk","label":"No record","pays":5000,"max":5,"rule":{"kind":"lifecycle","value":"no_record"}},
        {"key":"newc","label":"New client","pays":220000,"max":4,"rule":{"kind":"lifecycle","value":"new"}}]}');

-- the managers' cards: every kind of line, one store and two, a part of a month
insert into perf_manager_cards(person_id, month, stores, start_date, bonus, updated_by)
  select u.id, m::date, case when extract(month from m)::int % 2 = 0 then '{1,902}'::smallint[] else '{1}'::smallint[] end,
         case when extract(month from m)::int % 3 = 0 then m::date + 9 end, 10000000, 'Zz9 Chief'
    from board_users u, generate_series(date '2024-01-01', date '2027-12-01', interval '1 month') m where u.name in ('Zz9 Chief', 'Zz9 Eve') and (extract(month from m)::int % 2 = 0 or u.name = 'Zz9 Eve');
insert into perf_manager_lines(card_id, pos, kind, label, config, weight_pct)
  select c.card_id, x.pos, x.kind, x.label, x.config::jsonb, x.w from perf_manager_cards c cross join (values
    (1, 'store_target', null, '{"steps":[{"from_pct":50,"pays_pct":50},{"from_pct":100,"pays_pct":100}]}', 40), (2, 'discount', null, '{"max_pct":4.5}', 20),
    (3, 'recaptured', null, '{"target":1}', 15), (4, 'new_clients', null, '{"target":2}', 20), (5, 'manual', 'Zz9 visits', '{"target":5,"actual_manual":4}', 5)) x(pos, kind, label, config, w)
   where c.updated_by = 'Zz9 Chief';

insert into perf_arrivals(month, brand, units, rrp_usd, sold_units, left_units) values
  ('2025-03-01', 'Zz9 Brand', 5, 9000, 2, 3), ('2026-05-01', 'zz9 watch', 3, 12000.50, 0, 3), ('2027-01-01', 'Zz9 New', 1, 100, 0, 1);
insert into ops_pieces(store_id, brand, serial, state, price_uzs)
  select case when g % 7 = 0 then 902 else 1 end, (array['Zz9 Brand', 'zz9 brand', 'Zz9 Watch', 'Zz9 Stock only'])[1 + g % 4], 'ZZ9S' || g,
         (array['in_stock', 'in_stock', 'reserved', 'in_transit', 'damaged', 'not_received'])[1 + g % 6], case when g % 5 > 0 then g * 1000000 end from generate_series(1, 40) g;
analyze ops_tickets; analyze ops_ticket_lines; analyze crm_clients; analyze perf_ticket_marks;
