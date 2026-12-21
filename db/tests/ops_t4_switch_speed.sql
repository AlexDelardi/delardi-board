-- Sales, wave 5, slice 2, part B, step 2 (20261228_ops_w5_02b2_switch_readers.sql): the new reading is fast enough
-- for the screens. Synthetic volume, a little above production's: 2,000 clients (120 of them merged, 20 of those two
-- merges deep), 8,000 tickets of one line each with their lines in the copy, 1,000 lines of history, 200 designs
-- with two colours each. Then, timed (the limits are generous; the times are printed as notices):
--   * one client's purchase list (crm_lines, as crm-api reads it): under 50 ms;
--   * the client list's brand count for everyone (select sum(brands_bought) from crm_queue): under 3 s;
--   * every client's six figures (crm_client_totals_next, all of it): under 3 s.
-- The plan of one client's list is printed too (it should find the client's tickets through ops_tickets_client and
-- the history through the copy's client index); it is not asserted, as plans change with the data.
-- Invented fixtures (clients ZZY-*; tickets ZZY-T*; designs ZZY-M*; brands "Zz Ybrand ..."). Rolled back.
\set QUIET on
begin;
\ir fixtures/frozen_history.sql
do $$
declare
  t0 timestamptz; ms numeric; v_max numeric := 0; n bigint; v text; i int;
begin
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  -- the Catalogue: 200 designs in 20 brands, each with two colours
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
  select 'ZZY-M' || g, 'ZZY-A' || g, 'Zz Ybrand ' || (g % 20), case when g % 7 = 0 then 'watch' else 'jewellery' end,
         case when g % 7 = 0 then 'watch' when g % 3 = 0 then 'necklace' else 'ring' end, false, 'Zz Ymodel ' || g
    from generate_series(1, 200) g;
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order)
  select 'ZZY-M' || g || '-' || c, 'ZZY-M' || g, c, false, case c when 'WG' then 1 else 2 end
    from generate_series(1, 200) g, unnest(array['WG', 'YG']) c;
  -- the clients; 100 merged into another one, and 20 merged into one of those
  insert into crm_clients(client_id, record_type, name_confirmed)
  select 'ZZY-' || lpad(g::text, 4, '0'), 'client', 'Zz Yclient ' || g from generate_series(1, 2000) g;
  update crm_clients set record_state = 'merged', merged_into = 'ZZY-' || lpad((g - 1000)::text, 4, '0')
    from generate_series(1901, 2000) g where client_id = 'ZZY-' || lpad(g::text, 4, '0');
  update crm_clients set record_state = 'merged', merged_into = 'ZZY-' || lpad((g + 100)::text, 4, '0')
    from generate_series(1801, 1820) g where client_id = 'ZZY-' || lpad(g::text, 4, '0');
  -- 8,000 tickets of one line, four per client, over three years; a few voided and training ones
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, status, walk_in)
  select 1, case when g % 97 = 0 then 'training' when g % 2 = 0 then 'colibri' else 'delardi' end, 'ZZY-T' || g,
         date '2031-01-01' + (g % 1100), 'Zz Yseller ' || (g % 9), 'ZZY-' || lpad((1 + g % 2000)::text, 4, '0'),
         case when g % 89 = 0 then 'void' else 'posted' end, false
    from generate_series(1, 8000) g;
  insert into ops_ticket_lines(ticket_id, line_no, kind, article, item_name, model_id, variant_id, qty, price_current, net, brand_raw, extra)
  select k.ticket_id, 1, case when x.g % 50 = 0 then 'refund' else 'sale' end, 'ZZY-A' || (1 + x.g % 200), 'Zz Yitem ' || x.g,
         case when x.g % 10 = 0 then null else 'ZZY-M' || (1 + x.g % 200) end,
         case when x.g % 3 = 0 then 'ZZY-M' || (1 + x.g % 200) || '-WG' end,
         1, 1000000 + x.g, 1000000 + x.g, 'Zz Ybrand ' || ((1 + x.g % 200) % 20),
         case when x.g % 11 = 0 then '{"seller": "Zz Yother"}'::jsonb end
    from generate_series(1, 8000) x(g) join ops_tickets k on k.ticket_no = 'ZZY-T' || x.g and k.store_id = 1;
  -- the copy: a line for every posted, non-training ticket line (as the till writes it), and 1,000 lines of history
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(id, client_id, sold_at, brand, category, item, qty, gross_uzs, net_uzs, advisor, article, ticket_line_id)
  select l.purchase_no, k.client_id, k.sold_at, l.brand_raw, 'Jewellery', l.item_name, case when l.kind = 'refund' then -1 else 1 end,
         l.net, case when l.kind = 'refund' then -l.net else l.net end, k.seller, l.article, l.line_id
    from ops_ticket_lines l join ops_tickets k using (ticket_id)
   where k.ticket_no like 'ZZY-T%' and k.status = 'posted' and k.source <> 'training';
  insert into crm_purchase_history(client_id, sold_at, brand, category, item, qty, gross_uzs, net_uzs, advisor, article)
  select 'ZZY-' || lpad((1 + (g * 7) % 2000)::text, 4, '0'), date '2018-01-01' + (g % 1500), 'Zz Ybrand ' || (g % 20), 'Ring',
         'Zz Yold ' || g, 1, 500000, 500000, 'Zz Yold seller', 'ZZY-A' || (1 + g % 200)
    from generate_series(1, 1000) g;
  perform pg_temp.zz_history_close();
  analyze ops_tickets; analyze ops_ticket_lines; analyze crm_purchase_history; analyze crm_clients; analyze cat_models; analyze cat_variants;

  -- one client's purchase list, as crm-api asks it (crm_lines?client_id=eq.X&select=*&order=sold_at.desc,id.desc):
  -- the slowest of 20 clients, merged-into ones among them
  for i in 1 .. 20 loop
    v := 'ZZY-' || lpad((case when i <= 5 then 900 + i when i <= 10 then 920 + i else i * 97 end)::text, 4, '0');
    t0 := clock_timestamp();
    perform * from crm_lines where client_id = v order by sold_at desc, id desc;
    ms := extract(epoch from clock_timestamp() - t0) * 1000;
    v_max := greatest(v_max, ms);
  end loop;
  raise notice 'speed: one client''s crm_lines, the slowest of 20: % ms', round(v_max, 1);
  assert v_max < 50, format('one client''s crm_lines in under 50 ms: %s ms', round(v_max, 1));
  -- (a client merged into another reads the other's: four tickets of its own, four of the merged one, history)
  assert (select count(*) from crm_lines where client_id = 'ZZY-0901') >= 8, 'a survivor reads its merged record''s tickets';

  t0 := clock_timestamp();
  select sum(brands_bought) into n from crm_queue;
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  raise notice 'speed: select sum(brands_bought) from crm_queue: % ms (% clients in the database)', round(ms), (select count(*) from crm_clients);
  assert ms < 3000, format('the brand count for every client in under 3 s: %s ms', round(ms));

  t0 := clock_timestamp();
  select count(*), sum(lifetime_spend_uzs) into n from crm_client_totals_next;
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  raise notice 'speed: crm_client_totals_next, all of it: % ms', round(ms);
  assert ms < 3000, format('every client''s six figures in under 3 s: %s ms', round(ms));

  -- not limited, printed: the stored figures counted for everyone (as the migration does), "bought brand X" as
  -- crm-api asks it, and "who bought this" for one design
  t0 := clock_timestamp();
  perform crm_recompute_purchases(array(select client_id from crm_clients));
  raise notice 'speed: crm_recompute_purchases for every client: % ms', round(extract(epoch from clock_timestamp() - t0) * 1000);
  t0 := clock_timestamp();
  perform client_id from crm_lines where brand = 'Zz Ybrand 3';
  raise notice 'speed: crm_lines?brand=eq.X&select=client_id: % ms', round(extract(epoch from clock_timestamp() - t0) * 1000);
  t0 := clock_timestamp();
  perform cat_model_buyers('ZZY-M42');
  raise notice 'speed: cat_model_buyers for one design: % ms', round(extract(epoch from clock_timestamp() - t0) * 1000);
  t0 := clock_timestamp();
  perform crm_insights(false);
  raise notice 'speed: crm_insights: % ms', round(extract(epoch from clock_timestamp() - t0) * 1000);

  -- the plan of one client's list (printed, not asserted)
  for v in execute 'explain (costs off) select * from crm_lines where client_id = ''ZZY-0901'' order by sold_at desc, id desc' loop
    raise notice 'plan: %', v;
  end loop;
end $$;
\set QUIET off
select 'ops_t4 ok' as result;
rollback;
