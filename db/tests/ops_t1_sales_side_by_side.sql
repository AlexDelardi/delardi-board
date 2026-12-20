-- Sales, wave 5, slice 2 (5.2a, then 5.2b step 1: 20261227_ops_w5_02b1_finish_reading.sql): the views ops_sale_lines,
-- crm_lines_next and crm_client_totals_next read the sales from the tickets and the Catalogue, and
-- ops_sales_compare() / ops_sales_compare_detail() say where that reading and the CRM's copy differ (crm_lines_copy:
-- since 5.2b step 2, crm_lines reads the new reading, and the copy's reading has that name).
-- This file tests the objects as they are now. The purchase number itself, the seller fix, the till, the loader and
-- the rollback file of step 1 are in ops_t2_finish_reading.sql.
-- Invented fixtures (clients ZZS-*; tickets ZZS-T*; designs ZZ-SS-*; brands "Zz Sale" and "Zz Other"; sellers "Zz ...";
-- days in March 2033 and November 2011, which no other test uses). Other tests leave rows of their own in this
-- database, so every answer of the comparison is read for the fixtures only (pg_temp.zz_diffs). Everything is rolled
-- back: nothing here commits.
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql): the copy is now the frozen purchase history, and the comparison
-- is quarantined (closed to service_role; it runs here as the owner). The views this file tests are the live reading
-- and stay. The file rewrites the copy from its first fixture to its last case, to show what each difference looks
-- like, so the two freeze triggers are off for the whole of it (inside this transaction, which is rolled back). It
-- calls no function that could write the table; that nothing in production writes it is proved in
-- ops_t5_freeze_copy.sql, with the triggers on.
\set QUIET on
begin;
\ir fixtures/frozen_history.sql
select pg_temp.zz_history_open() \gset zz_open_
-- Until follow-up 5.5 a trigger on the copy (crm_transactions_cat_link, dropped with the freeze) matched a line to the
-- Catalogue again whenever its article or item was written. Every case below was written under that rule and the rows
-- production froze were stored under it, so this test puts the same rule on the table for its own transaction.
create function pg_temp.zz_cat_link() returns trigger language plpgsql set search_path = public as $$
declare r record; d record;
begin
  select * into r from cat_match_article(new.article);
  select * into d from cat_txn_display(r.model_id, r.variant_id, new.item);
  new.cat_model_id := r.model_id; new.cat_variant_id := d.variant_id;
  new.cat_name_ru := d.name_ru; new.cat_name_en := d.name_en; new.cat_thumb_url := d.thumb_url;
  return new;
end $$;
create trigger zz_cat_link before insert or update of article, item on public.crm_purchase_history
  for each row execute function pg_temp.zz_cat_link();

-- ---- helpers
-- a fixture's ticket line and its line of the copy, by the wording of the item (every fixture line has its own)
create function pg_temp.zz_line(p text) returns uuid language sql as $$
  select l.line_id from ops_ticket_lines l join ops_tickets k using (ticket_id) where k.ticket_no like 'ZZS-T%' and l.item_name = p
$$;
create function pg_temp.zz_copy(p text) returns bigint language sql as $$
  select min(t.id) from crm_purchase_history t where t.client_id like 'ZZS-%' and t.item = p
$$;
-- a line of the copy, as the till writes it: under the number of its ticket line (a second line for the same ticket
-- line, and a line with no ticket line, take a number of the copy's own), then given the Catalogue link the fixture
-- wants and the colour, names and picture the Catalogue gives for it today (the insert trigger links by the article,
-- and an update of other columns does not run it)
create function pg_temp.zz_add_copy(p_client text, p_day date, p_brand text, p_category text, p_item text, p_qty int,
                                    p_gross numeric, p_disc numeric, p_net numeric, p_seller text, p_article text,
                                    p_model text, p_variant text, p_line uuid) returns bigint language plpgsql as $$
declare v bigint;
begin
  select l.purchase_no into v from ops_ticket_lines l
   where l.line_id = p_line and not exists (select 1 from crm_purchase_history t where t.id = l.purchase_no);
  insert into crm_purchase_history(id, client_id, sold_at, brand, category, item, qty, gross_uzs, discount_pct, net_uzs, advisor, article, ticket_line_id)
    values (coalesce(v, nextval('crm_transactions_id_seq')), p_client, p_day, p_brand, p_category, p_item, p_qty, p_gross, p_disc, p_net, p_seller, p_article, p_line)
    returning id into v;
  perform pg_temp.zz_store(v, p_model, p_variant);
  return v;
end $$;
-- the copy's stored Catalogue fields of one line: the design and colour given, and the names and picture the
-- Catalogue gives for them now
create function pg_temp.zz_store(p_id bigint, p_model text, p_variant text) returns void language sql as $$
  update crm_purchase_history t set cat_model_id = p_model, cat_variant_id = d.variant_id,
         cat_name_ru = d.name_ru, cat_name_en = d.name_en, cat_thumb_url = d.thumb_url
    from crm_purchase_history x cross join lateral cat_txn_display(p_model, p_variant, x.item) d
   where t.id = p_id and x.id = p_id
$$;
-- the differences the comparison lists for the fixtures, each as "what.field:which", sorted. A line is named by its
-- item wording (the ticket line's, else the copy's), a client by its id, a day by its date, a brand by its name.
create function pg_temp.zz_diffs() returns text[] language sql as $$
  select coalesce(array_agg(q.x order by q.x), '{}')
    from (select d.what || '.' || d.field || ':' || case d.what
                   when 'line' then coalesce((select l.item_name from ops_ticket_lines l where l.line_id = d.ticket_line_id),
                                             (select t.item from crm_purchase_history t where t.id = d.id), '?')
                   when 'client' then d.client_id
                   when 'day' then d.day::text
                   else d.brand end as x
            from ops_sales_compare_detail() d
           where case d.what
                   when 'line' then d.client_id like 'ZZS-%'
                   when 'client' then d.client_id like 'ZZS-%'
                   when 'day' then d.day between date '2033-03-01' and date '2033-03-09' or d.day between date '2011-11-11' and date '2011-11-12'
                   else d.brand in ('Zz Sale', 'Zz Other') end) q
$$;
-- ops_sales_compare(): its keys, each count against a count made here, and the differences against the detail
-- (every kind the detail lists is named with its count, and no other kind is named)
create function pg_temp.zz_compare_ok() returns text language plpgsql as $$
declare c jsonb := ops_sales_compare(); d jsonb;
begin
  if (select array_agg(k order by k) from jsonb_object_keys(c) k) is distinct from
     array['clients_with_lines', 'copy_lines', 'differences', 'next_from_tickets', 'next_history', 'next_lines',
           'ticket_lines_counted', 'ticket_lines_no_client', 'tickets_of_merged_clients'] then
    return 'keys: ' || (select string_agg(k, ',' order by k) from jsonb_object_keys(c) k);
  end if;
  if (c->>'copy_lines')::bigint <> (select count(*) from crm_purchase_history) then return 'copy_lines'; end if;
  if (c->>'next_lines')::bigint <> (select count(*) from crm_lines_next) then return 'next_lines'; end if;
  if (c->>'next_from_tickets')::bigint <> (select count(*) from ops_ticket_lines l join ops_tickets k using (ticket_id)
        left join crm_purchase_history t on t.ticket_line_id = l.line_id
       where k.status = 'posted' and k.source <> 'training' and k.client_id is not null) then return 'next_from_tickets'; end if;
  if (c->>'next_history')::bigint <> (select count(*) from crm_purchase_history where ticket_line_id is null and sold_at < date '2023-01-01') then return 'next_history'; end if;
  if (c->>'ticket_lines_counted')::bigint <> (select count(*) from ops_ticket_lines l join ops_tickets k using (ticket_id)
       where k.status = 'posted' and k.source <> 'training') then return 'ticket_lines_counted'; end if;
  if (c->>'ticket_lines_no_client')::bigint <> (select count(*) from ops_ticket_lines l join ops_tickets k using (ticket_id)
       where k.status = 'posted' and k.source <> 'training' and k.client_id is null) then return 'ticket_lines_no_client'; end if;
  if (c->>'tickets_of_merged_clients')::bigint <> (select count(*) from ops_tickets k join crm_clients m on m.client_id = k.client_id
       where nullif(m.merged_into, '') is not null and exists (select 1 from ops_ticket_lines l where l.ticket_id = k.ticket_id)) then return 'tickets_of_merged_clients'; end if;
  if (c->>'clients_with_lines')::bigint <> (select count(distinct client_id) from crm_lines_next) then return 'clients_with_lines'; end if;
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) into d
    from (select what || '.' || field k, count(*) n from ops_sales_compare_detail() group by 1) x;
  if c->'differences' is distinct from d then return 'differences: ' || (c->'differences')::text || ' and not ' || d::text; end if;
  if exists (select 1 from jsonb_each_text(c->'differences') e where e.value::bigint < 1) then return 'a kind with no difference is named'; end if;
  return 'ok';
end $$;
-- One planted difference: p_sql plants it, the differences for the fixtures must then be exactly p_expect (each
-- named as often as it stands there), p_check (a condition) must hold, and the plant is undone again.
create function pg_temp.zz_plant(p_name text, p_sql text, p_expect text[], p_check text default null) returns void language plpgsql as $$
declare v text[]; e text[]; ok boolean;
begin
  begin
    execute p_sql;
    v := pg_temp.zz_diffs();
    select coalesce(array_agg(x order by x), '{}') into e from unnest(p_expect) x;
    if v is distinct from e then
      raise exception 'planted "%": the differences are % and not %', p_name, v, e;
    end if;
    if p_check is not null then
      execute 'select (' || p_check || ')' into ok;
      if ok is not true then raise exception 'planted "%": this does not hold: %', p_name, p_check; end if;
    end if;
    raise exception sqlstate 'ZZ001';
  exception when sqlstate 'ZZ001' then null;   -- only the undo; a failed check above has another code and stops the test
  end;
end $$;
create function pg_temp.zz_view_shape(p text) returns text language sql as $$
  select (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
            from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)
         || ' | ' || c.relkind::text || ' ' || pg_get_userbyid(c.relowner) || ' ' || array_to_string(c.reloptions, ',')
         || ' | ' || (select string_agg(r || ':' || (select string_agg(case when has_table_privilege(r, c.oid, pr) then '1' else '0' end, '' order by ord)
                                                       from unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) with ordinality as x(pr, ord)), ' ' order by r)
                        from unnest(array['anon', 'authenticated', 'service_role']) r)
    from pg_class c where c.oid = ('public.' || p)::regclass
$$;
do $$
declare v_run bigint; v_n int; v_t text; v_a text[]; r record; f text; v_l uuid;
begin
  -- ---- fixtures: the Catalogue. Design A (a ring) with two colours and a picture; design B (a necklace) whose
  -- brand is spelt another way than the CRM spells it, with no colour and no picture.
  insert into cat_import_runs(source_file, notes) values ('ops t1', 'fixture') returning id into v_run;
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, image_key, import_run) values
    ('ZZ-SS-A', 'ZZ-SS-A', 'Zz Sale', 'jewellery', 'ring',     false, 'Zz ring',     'zz/a.jpg', v_run),
    ('ZZ-SS-B', 'ZZ-SS-B', 'ZZ SALE', 'jewellery', 'necklace', false, 'Zz necklace', null,       v_run),
    -- design H, for the line of history: its id is what its article "ZZ-SS-H" reads as without the dashes, so the
    -- article names it (cat_match_article), as the new reading finds the design of a line with no ticket
    ('ZZSSH',   'ZZ-SS-H', 'Zz Sale', 'jewellery', 'ring',     false, 'Zz old ring', 'zz/h.jpg', v_run);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values
    ('ZZ-SS-A-WG', 'ZZ-SS-A', 'WG', false, 1), ('ZZ-SS-A-YG', 'ZZ-SS-A', 'YG', false, 2);

  -- ---- fixtures: the clients. A and B are open; M1 was merged into A; M3 was merged into M2, and M2 into B.
  insert into crm_clients(client_id, record_type) values ('ZZS-A', 'client'), ('ZZS-B', 'client');
  insert into crm_clients(client_id, record_type, record_state, merged_into) values
    ('ZZS-M1', 'client', 'merged', 'ZZS-A'), ('ZZS-M2', 'client', 'merged', 'ZZS-B');
  insert into crm_clients(client_id, record_type, record_state, merged_into) values ('ZZS-M3', 'client', 'merged', 'ZZS-M2');

  -- ---- fixtures: the tickets
  insert into ops_tickets(store_id, source, ticket_no, display_no, sold_at, seller, client_id, status, walk_in) values
    (1, 'delardi',  'ZZS-T1', 'ZZS-D1', date '2033-03-01', 'Zz Anna', 'ZZS-A',  'posted', false),   -- three sale lines
    (1, 'delardi',  'ZZS-T2', null,     date '2033-03-02', 'Zz Anna', 'ZZS-A',  'posted', false),   -- a refund
    (1, 'delardi',  'ZZS-T3', null,     date '2033-03-01', 'Zz Anna', 'ZZS-A',  'void',   false),   -- voided
    (1, 'training', 'ZZS-T4', null,     date '2033-03-01', 'Zz Anna', 'ZZS-A',  'posted', false),   -- a training ticket
    (1, 'colibri',  'ZZS-T5', null,     date '2033-03-01', 'Zz Anna', null,     'posted', true),    -- no client
    (1, 'colibri',  'ZZS-T6', null,     date '2033-03-03', 'Zz Anna', 'ZZS-M1', 'posted', false),   -- the client was merged into A
    (1, 'colibri',  'ZZS-T7', null,     date '2033-03-03', 'Zz Cara', 'ZZS-M3', 'posted', false);   -- merged twice: M3 -> M2 -> B
  insert into ops_ticket_lines(ticket_id, line_no, kind, article, colour, item_name, size, model_id, variant_id, serial_raw, qty,
                               price_list, price_current, discount_pct, discount_amt, net, brand_raw, extra)
  select k.ticket_id, x.line_no, x.kind, x.article, x.colour, x.item_name, x.size, x.model_id, x.variant_id, x.serial_raw, x.qty,
         x.price_list, x.price_current, x.discount_pct, x.discount_amt, x.net, x.brand_raw, x.extra::jsonb
    from (values
      ('ZZS-T1', 1, 'sale',   'ZZ-SS-A', 'WG', 'Zz L1',  '54', 'ZZ-SS-A', 'ZZ-SS-A-WG', 'ZZ.SS.1', 1, 1000, 1000, 0.1,  100,  900, 'Zz Sale',  null),
      ('ZZS-T1', 2, 'sale',   'ZZ-SS-B', null, 'Zz L2',  null, 'ZZ-SS-B', null,         null,      2,  500,  500, null, null,  500, 'Zz Sale',  '{"seller": "Zz Bella"}'),  -- its own seller
      ('ZZS-T1', 3, 'sale',   'ZZ-SS-X', null, 'Zz L3',  null, null,      null,         null,      1,  200,  200, null, null,  200, 'Zz Other', '{"seller": "   "}'),       -- a seller of spaces; no design
      ('ZZS-T2', 1, 'refund', 'ZZ-SS-A', 'WG', 'Zz R1',  null, 'ZZ-SS-A', 'ZZ-SS-A-WG', null,      1, 1000, 1000, 0.1,  100,  900, 'Zz Sale',  '{"seller": ""}'),          -- an empty seller
      ('ZZS-T3', 1, 'sale',   'ZZ-SS-A', 'WG', 'Zz V1',  null, 'ZZ-SS-A', 'ZZ-SS-A-WG', null,      1,  700,  700, null, null,  700, 'Zz Sale',  null),
      ('ZZS-T4', 1, 'sale',   'ZZ-SS-A', 'WG', 'Zz TR1', null, 'ZZ-SS-A', 'ZZ-SS-A-WG', null,      1,  600,  600, null, null,  600, 'Zz Sale',  null),
      ('ZZS-T5', 1, 'sale',   'ZZ-SS-A', 'WG', 'Zz W1',  null, 'ZZ-SS-A', 'ZZ-SS-A-WG', null,      1,  400,  400, null, null,  400, 'Zz Sale',  null),
      ('ZZS-T6', 1, 'sale',   'ZZ-SS-A', 'WG', 'Zz M1L', null, 'ZZ-SS-A', 'ZZ-SS-A-WG', null,      1,  100,  100, null, null,  100, 'Zz Sale',  null),
      ('ZZS-T7', 1, 'sale',   'ZZ-SS-X', null, 'Zz M3L', null, null,      null,         null,      1,   50,   50, null, null,   50, 'Zz Other', null)
    ) as x(ticket_no, line_no, kind, article, colour, item_name, size, model_id, variant_id, serial_raw, qty,
           price_list, price_current, discount_pct, discount_amt, net, brand_raw, extra)
    join ops_tickets k on k.ticket_no = x.ticket_no and k.store_id = 1;

  -- ---- fixtures: the CRM's copy. One line for every ticket line that counts and has a client, with the same facts
  -- (the merged clients' lines under the surviving record, as a merge leaves them), and one line from before 2023
  -- with no ticket. The article of L2 is written in small letters with spaces: the same article.
  perform pg_temp.zz_add_copy('ZZS-A', date '2033-03-01', 'Zz Sale',  'Ring',               'Zz L1',   1,  1000, 0.1,   900, 'Zz Anna',  'ZZ-SS-A',    'ZZ-SS-A', 'ZZ-SS-A-WG', pg_temp.zz_line('Zz L1'));
  perform pg_temp.zz_add_copy('ZZS-A', date '2033-03-01', 'Zz Sale',  'Necklace / Pendant', 'Zz L2',   2,   500, null,  500, 'Zz Bella', ' zz-ss-b ',  'ZZ-SS-B', null,         pg_temp.zz_line('Zz L2'));
  perform pg_temp.zz_add_copy('ZZS-A', date '2033-03-01', 'Zz Other', 'Ring',               'Zz L3',   1,   200, null,  200, 'Zz Anna',  'ZZ-SS-X',    null,      null,         pg_temp.zz_line('Zz L3'));
  perform pg_temp.zz_add_copy('ZZS-A', date '2033-03-02', 'Zz Sale',  'Ring',               'Zz R1',  -1, -1000, 0.1,  -900, 'Zz Anna',  'ZZ-SS-A',    'ZZ-SS-A', 'ZZ-SS-A-WG', pg_temp.zz_line('Zz R1'));
  perform pg_temp.zz_add_copy('ZZS-A', date '2033-03-03', 'Zz Sale',  'Ring',               'Zz M1L',  1,   100, null,  100, 'Zz Anna',  'ZZ-SS-A',    'ZZ-SS-A', 'ZZ-SS-A-WG', pg_temp.zz_line('Zz M1L'));
  perform pg_temp.zz_add_copy('ZZS-B', date '2033-03-03', 'Zz Other', 'Ring',               'Zz M3L',  1,    50, null,   50, 'Zz Cara',  'ZZ-SS-X',    null,      null,         pg_temp.zz_line('Zz M3L'));
  perform pg_temp.zz_add_copy('ZZS-B', date '2011-11-11', 'Zz Sale',  'Ring',               'Zz H1',   1,   300, null,  300, 'Zz Old',   'ZZ-SS-H',    'ZZSSH',   null,         null);
  -- the six figures the client records store, counted from the copy as today
  perform crm_recompute_purchases(array['ZZS-A', 'ZZS-B']);

  -- ======================================================================================================
  -- ops_sale_lines
  -- ======================================================================================================
  assert (select count(*) from ops_sale_lines where ticket_no like 'ZZS-T%') = 9, 'one row per ticket line';
  -- a sale line: the ticket's facts beside the line's
  select * into r from ops_sale_lines where line_id = pg_temp.zz_line('Zz L1');
  assert r.ticket_no = 'ZZS-T1' and r.display_no = 'ZZS-D1' and r.store_id = 1 and r.source = 'delardi' and r.status = 'posted'
     and r.sold_on = date '2033-03-01' and r.line_no = 1 and r.kind = 'sale', 'a sale line: the ticket''s facts';
  assert r.qty = 1 and r.price_list = 1000 and r.gross_uzs = 1000 and r.discount_pct = 0.1 and r.discount_amt = 100 and r.net_uzs = 900,
         format('a sale line: the amounts: %s', to_jsonb(r));
  assert r.model_id = 'ZZ-SS-A' and r.variant_id = 'ZZ-SS-A-WG' and r.serial = 'ZZ.SS.1' and r.article = 'ZZ-SS-A' and r.colour = 'WG'
     and r.item_name = 'Zz L1' and r.size = '54' and r.brand_raw = 'Zz Sale' and r.piece_id is null, 'a sale line: the line''s own columns';
  assert r.seller = 'Zz Anna' and r.ticket_seller = 'Zz Anna' and r.client_id = 'ZZS-A' and r.client_now = 'ZZS-A'
     and r.counts and r.has_client and not r.client_merged, 'a sale line: seller, client and what it counts for';
  -- a refund line: quantity and the three amounts negative; the stored line is positive
  select * into r from ops_sale_lines where line_id = pg_temp.zz_line('Zz R1');
  assert r.kind = 'refund' and r.qty = -1 and r.gross_uzs = -1000 and r.discount_amt = -100 and r.net_uzs = -900
     and r.discount_pct = 0.1 and r.price_list = 1000 and r.counts, format('a refund line: %s', to_jsonb(r));
  assert (select qty = 1 and net = 900 from ops_ticket_lines where line_id = pg_temp.zz_line('Zz R1')), 'the ticket line itself is as it was';
  -- unknown stays empty: no discount on the line gives none in the view, not zero
  assert (select discount_pct is null and discount_amt is null from ops_sale_lines where line_id = pg_temp.zz_line('Zz L2')), 'no discount stays empty';
  -- the types of the amounts
  assert (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
            from pg_attribute a where a.attrelid = 'public.ops_sale_lines'::regclass
             and a.attname in ('qty', 'price_list', 'gross_uzs', 'discount_pct', 'discount_amt', 'net_uzs', 'sold_on'))
         = 'sold_on date, qty integer, price_list numeric(14,0), gross_uzs numeric(14,0), discount_pct numeric(6,4), discount_amt numeric(14,0), net_uzs numeric(14,0)',
         'the types of the amounts';
  -- what does not count: a voided ticket, a training ticket
  assert (select not counts and status = 'void' and has_client from ops_sale_lines where line_id = pg_temp.zz_line('Zz V1')), 'a voided ticket does not count';
  assert (select not counts and source = 'training' and has_client from ops_sale_lines where line_id = pg_temp.zz_line('Zz TR1')), 'a training ticket does not count';
  -- a ticket with no client counts as a sale and has no client
  assert (select counts and not has_client and client_id is null and client_now is null and not client_merged
            from ops_sale_lines where line_id = pg_temp.zz_line('Zz W1')), 'a ticket with no client: counts, has_client false';
  -- the seller: the line's own when it has one, else the ticket's; empty and spaces are no seller
  assert (select seller = 'Zz Bella' and ticket_seller = 'Zz Anna' from ops_sale_lines where line_id = pg_temp.zz_line('Zz L2')), 'the line''s own seller, the ticket''s beside it';
  assert (select seller = 'Zz Anna' from ops_sale_lines where line_id = pg_temp.zz_line('Zz L3')), 'a seller of spaces on the line: the ticket''s';
  assert (select seller = 'Zz Anna' from ops_sale_lines where line_id = pg_temp.zz_line('Zz R1')), 'an empty seller on the line: the ticket''s';
  -- a ticket of a merged client: read under the surviving record, the ticket not changed
  assert (select client_id = 'ZZS-M1' and client_now = 'ZZS-A' and client_merged and has_client and counts
            from ops_sale_lines where line_id = pg_temp.zz_line('Zz M1L')), 'merged once: client_now is the survivor';
  assert (select client_id = 'ZZS-M3' and client_now = 'ZZS-B' and client_merged
            from ops_sale_lines where line_id = pg_temp.zz_line('Zz M3L')), 'merged twice: client_now is the last survivor';
  assert (select client_id from ops_tickets where ticket_no = 'ZZS-T6') = 'ZZS-M1' and (select client_id from ops_tickets where ticket_no = 'ZZS-T7') = 'ZZS-M3',
         'the tickets still name the merged records';
  -- per day: the lines that count and their net
  assert (select array_agg(sold_on || ' ' || n || ' ' || net order by sold_on)
            from (select sold_on, count(*) n, sum(net_uzs) net from ops_sale_lines where ticket_no like 'ZZS-T%' and counts group by 1) d)
         = array['2033-03-01 4 2000', '2033-03-02 1 -900', '2033-03-03 2 150'], 'per day: lines counted and net';
  assert (select count(*) from ops_sale_lines s where s.ticket_no like 'ZZS-T%' and s.counts)
         = (select count(*) from ops_ticket_lines l join ops_tickets k using (ticket_id) where k.ticket_no like 'ZZS-T%' and k.status = 'posted' and k.source <> 'training'),
         'counts is: posted and not training';

  -- ======================================================================================================
  -- crm_lines_next
  -- ======================================================================================================
  -- the first 22 columns are the columns of crm_lines: name, type and order. A column added to crm_lines fails here.
  assert (select count(*) from pg_attribute where attrelid = 'public.crm_lines'::regclass and attnum > 0 and not attisdropped) = 22,
         'crm_lines has 22 columns (if this fails, crm_lines changed: crm_lines_next must follow it)';
  assert (select string_agg(attname || ' ' || format_type(atttypid, atttypmod), ', ' order by attnum) from pg_attribute
           where attrelid = 'public.crm_lines'::regclass and attnum > 0 and not attisdropped)
       = (select string_agg(attname || ' ' || format_type(atttypid, atttypmod), ', ' order by attnum) from pg_attribute
           where attrelid = 'public.crm_lines_next'::regclass and attnum between 1 and 22 and not attisdropped),
         'the first 22 columns of crm_lines_next are the columns of crm_lines';
  assert (select string_agg(attname || ' ' || format_type(atttypid, atttypmod), ', ' order by attnum) from pg_attribute
           where attrelid = 'public.crm_lines_next'::regclass and attnum > 22 and not attisdropped)
       = 'origin text, client_on_ticket text, category_catalogue text, item_ticket text, article_ticket text, variant_ticket text',
         'then the six more';

  -- which lines: every counted ticket line with a client, and the lines of the copy with no ticket
  assert (select array_agg(item order by item) from crm_lines_next where client_id like 'ZZS-%')
         = array['Zz H1', 'Zz L1', 'Zz L2', 'Zz L3', 'Zz M1L', 'Zz M3L', 'Zz R1'], 'the fixture''s lines';
  assert not exists (select 1 from crm_lines_next where ticket_line_id in (pg_temp.zz_line('Zz V1'), pg_temp.zz_line('Zz TR1'), pg_temp.zz_line('Zz W1'))),
         'voided, training and no-client lines are not in the purchase list';
  -- the id of a ticket line is its purchase number, and its line of the copy has the same one
  assert (select count(*) from crm_lines_next n join ops_ticket_lines l on l.line_id = n.ticket_line_id and l.purchase_no = n.id
           where n.client_id like 'ZZS-%' and n.origin = 'ticket') = 6, 'the id of a ticket line is its purchase number';
  assert (select count(*) from crm_lines_next n join crm_purchase_history t on t.id = n.id and t.ticket_line_id = n.ticket_line_id
           where n.client_id like 'ZZS-%' and n.origin = 'ticket') = 6, 'a linked line has the id of its line of the copy';
  assert (select count(*) = count(distinct id) from crm_lines_next where client_id like 'ZZS-%'), 'no id twice';
  -- for the same id, every one of the 22 columns but the category equals crm_lines_copy on the clean fixtures; the
  -- category is the same word, in the CRM's words (crm_category_word: the Catalogue's type put in them)
  assert (select count(*) from crm_lines_copy o join crm_lines_next n on n.id = o.id where o.client_id like 'ZZS-%') = 7, 'the seven lines are in both, under the same id';
  select string_agg(o.item || ': ' || (select to_jsonb(x) - 'category' from (select o.*) x)::text || ' / ' || to_jsonb(n)::text, E'\n') into v_t
    from crm_lines_copy o join crm_lines_next n on n.id = o.id
   where o.client_id like 'ZZS-%'
     and (select to_jsonb(x) - 'category' from (select o.*) x)
         is distinct from (to_jsonb(n) - 'category' - 'origin' - 'client_on_ticket' - 'category_catalogue' - 'item_ticket' - 'article_ticket' - 'variant_ticket');
  assert v_t is null, format('on fixtures that agree, each line reads the same in crm_lines_copy and in crm_lines_next: %s', v_t);
  assert not exists (select 1 from crm_lines_copy o join crm_lines_next n on n.id = o.id
                      where o.client_id like 'ZZS-%'
                        and (select to_jsonb(x) - 'category' from (select o.*) x)
                            is distinct from (to_jsonb(n) - 'category' - 'origin' - 'client_on_ticket' - 'category_catalogue' - 'item_ticket' - 'article_ticket' - 'variant_ticket')),
         'on fixtures that agree, each line reads the same in crm_lines_copy and in crm_lines_next';
  assert (select array_agg(n.item || ' ' || o.category || '>' || n.category order by n.item) from crm_lines_copy o join crm_lines_next n on n.id = o.id where o.client_id like 'ZZS-%')
         = array['Zz H1 Ring>Ring', 'Zz L1 Ring>Ring', 'Zz L2 Necklace / Pendant>Necklace / pendant', 'Zz L3 Ring>Ring', 'Zz M1L Ring>Ring', 'Zz M3L Ring>Ring', 'Zz R1 Ring>Ring'],
         'category: the Catalogue''s type for a line with a design, the copy''s own for a line without';
  -- the names, the colour and the picture are the Catalogue's, worked out when read: not empty on the fixtures
  assert (select cat_variant_id = 'ZZ-SS-A-WG' and cat_name_ru = 'Кольцо Zz Sale Zz ring, белое золото' and cat_name_en = 'Zz Sale Zz ring ring, white gold'
             and cat_thumb_url like '%/catalogue-photos/zz/a.jpg' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')),
         format('names, colour and picture of a line with a design and a colour: %s', (select to_jsonb(n) from crm_lines_next n where id = pg_temp.zz_copy('Zz L1')));
  assert (select cat_variant_id is null and cat_name_ru = 'Колье ZZ SALE Zz necklace' and cat_name_en = 'ZZ SALE Zz necklace necklace' and cat_thumb_url is null
            from crm_lines_next where id = pg_temp.zz_copy('Zz L2')),
         format('a design with no colour and no picture: %s', (select to_jsonb(n) from crm_lines_next n where id = pg_temp.zz_copy('Zz L2')));
  assert (select cat_model_id is null and cat_variant_id is null and cat_name_ru is null and cat_name_en is null and cat_thumb_url is null
            from crm_lines_next where id = pg_temp.zz_copy('Zz L3')), 'no design: no colour, name or picture';
  -- a line of history: the design its article names today, and that design's names and picture
  assert (select cat_model_id = 'ZZSSH' and cat_variant_id is null and cat_name_ru = 'Кольцо Zz Sale Zz old ring' and cat_thumb_url like '%zz/h.jpg'
            from crm_lines_next where id = pg_temp.zz_copy('Zz H1')),
         format('history: design, names and picture by the article: %s', (select to_jsonb(n) from crm_lines_next n where id = pg_temp.zz_copy('Zz H1')));
  -- the brand rule, the same as crm_lines_copy for the same line
  assert (select brand = 'Zz Sale' and brand_stored = 'Zz Sale' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')), 'brand: the design''s, spelt as the copy';
  assert (select n.brand = 'Zz Sale' and o.brand = 'Zz Sale' from crm_lines_next n join crm_lines_copy o using (id) where n.id = pg_temp.zz_copy('Zz L2')),
         'brand: a design whose brand is spelt another way reads in the CRM''s spelling, in both';
  assert (select n.brand = 'Zz Other' and o.brand = 'Zz Other' and n.cat_model_id is null from crm_lines_next n join crm_lines_copy o using (id) where n.id = pg_temp.zz_copy('Zz L3')),
         'brand: no design, the line''s own, in both';
  assert (select n.brand = 'Zz Sale' and o.brand = 'Zz Sale' from crm_lines_next n join crm_lines_copy o using (id) where n.id = pg_temp.zz_copy('Zz H1')),
         'brand: a line with no ticket, as crm_lines_copy';

  -- the sale's facts come from the ticket; the category, colour, names and picture from the Catalogue; the wording
  -- of the item and the article from the copy, the ticket's beside it. Here they are made to disagree on one line,
  -- and it is undone again.
  v_l := pg_temp.zz_line('Zz L1');
  begin
    update ops_tickets set sold_at = date '2033-03-04', seller = 'Zz Dora' where ticket_no = 'ZZS-T1';
    update ops_ticket_lines set qty = 3, price_current = 1100, discount_pct = 0.2, discount_amt = 220, net = 880, model_id = 'ZZ-SS-B',
           item_name = 'Zz ticket wording', article = 'ZZ-TICKET-ART', variant_id = null
     where line_id = v_l;
    update crm_purchase_history set category = 'Bracelet' where id = pg_temp.zz_copy('Zz L1');
    select * into r from crm_lines_next where id = pg_temp.zz_copy('Zz L1');
    assert r.sold_at = date '2033-03-04' and r.qty = 3 and r.gross_uzs = 1100 and r.discount_pct = 0.2 and r.net_uzs = 880
       and r.advisor = 'Zz Dora' and r.cat_model_id = 'ZZ-SS-B' and r.client_id = 'ZZS-A' and r.ticket_no = 'ZZS-T1',
           format('from the ticket: date, quantity, price, discount, net, seller, design: %s', to_jsonb(r));
    assert r.item = 'Zz L1' and r.article = 'ZZ-SS-A', format('from the copy: the wording of the item and the article: %s', to_jsonb(r));
    -- the ticket line names no colour, so the colour is the one the copy's article names; here it names none
    assert r.category = 'Necklace / pendant' and r.cat_variant_id is null and r.cat_name_ru = 'Колье ZZ SALE Zz necklace'
       and r.cat_name_en = 'ZZ SALE Zz necklace necklace' and r.cat_thumb_url is null,
           format('from the Catalogue, for the ticket''s design: category, colour, names, picture: %s', to_jsonb(r));
    assert r.category_catalogue = 'necklace' and r.item_ticket = 'Zz ticket wording' and r.article_ticket = 'ZZ-TICKET-ART'
       and r.variant_ticket is null and r.client_on_ticket = 'ZZS-A' and r.origin = 'ticket',
           format('beside them: the Catalogue''s category and the ticket''s item, article, colour and client: %s', to_jsonb(r));
    -- the colour: the ticket line's own first; with none on the line, the one the article of the copy names
    update ops_ticket_lines set model_id = 'ZZ-SS-A', variant_id = 'ZZ-SS-A-YG' where line_id = v_l;
    assert (select cat_variant_id = 'ZZ-SS-A-YG' and cat_name_ru = 'Кольцо Zz Sale Zz ring, жёлтое золото' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')),
           format('colour: the ticket line''s own: %s', (select to_jsonb(n) from crm_lines_next n where id = pg_temp.zz_copy('Zz L1')));
    update ops_ticket_lines set variant_id = null where line_id = v_l;
    update crm_purchase_history set article = 'zz-ss-a-yg' where id = pg_temp.zz_copy('Zz L1');
    assert (select cat_variant_id = 'ZZ-SS-A-YG' and variant_ticket is null from crm_lines_next where id = pg_temp.zz_copy('Zz L1')),
           'colour: none on the ticket line, the one the article names';
    update crm_purchase_history set article = 'ZZ-SS-A' where id = pg_temp.zz_copy('Zz L1');
    assert (select cat_variant_id is null and cat_name_ru = 'Кольцо Zz Sale Zz ring' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')),
           'colour: named nowhere, none; the name without a colour';
    -- the category, in the CRM's words (crm_category_word): the Catalogue's type; a design with no type gives the
    -- copy's; the copy with none, the broad one
    update cat_models set retail_category = '  ' where model_id = 'ZZ-SS-A';
    assert (select category = 'Bracelet' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')), 'category: the design has no type, the copy''s';
    update crm_purchase_history set category = null where id = pg_temp.zz_copy('Zz L1');
    assert (select category = 'Jewellery – other' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')), 'category: nor the copy, the design''s broad category';
    update cat_models set retail_category = 'ring' where model_id = 'ZZ-SS-A';
    assert (select category = 'Ring' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')), 'category: the Catalogue''s type first';
    -- history: the type of the design the copy stored, else the copy's own word
    update crm_purchase_history set category = 'Zz own word' where id = pg_temp.zz_copy('Zz H1');
    assert (select category = 'Ring' from crm_lines_next where id = pg_temp.zz_copy('Zz H1')), 'history: the Catalogue''s type';
    update cat_models set retail_category = '' where model_id = 'ZZSSH';
    assert (select category = 'Zz own word' from crm_lines_next where id = pg_temp.zz_copy('Zz H1')), 'history: no type, the copy''s';
    -- history: the design is the one the copy stored (5.2b step 2: no match again by the article)
    update crm_purchase_history set cat_model_id = 'ZZ-SS-B' where id = pg_temp.zz_copy('Zz H1');
    assert (select n.cat_model_id = 'ZZ-SS-B' and o.cat_model_id = 'ZZ-SS-B' and n.category = 'Necklace / pendant'
              from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz H1')),
           'history: the design the copy stored, and its type';
    raise exception sqlstate 'ZZ001';
  exception when sqlstate 'ZZ001' then null;
  end;
  -- the merged clients' lines: under the survivor, with the record the ticket names beside
  assert (select client_id = 'ZZS-A' and client_on_ticket = 'ZZS-M1' from crm_lines_next where id = pg_temp.zz_copy('Zz M1L')), 'merged once: under the survivor';
  assert (select client_id = 'ZZS-B' and client_on_ticket = 'ZZS-M3' from crm_lines_next where id = pg_temp.zz_copy('Zz M3L')), 'merged twice: under the last survivor';
  -- a line of the copy from before 2023 with no ticket: as it is, origin history
  select * into r from crm_lines_next where id = pg_temp.zz_copy('Zz H1');
  assert r.origin = 'history' and r.client_id = 'ZZS-B' and r.sold_at = date '2011-11-11' and r.net_uzs = 300 and r.qty = 1 and r.advisor = 'Zz Old'
     and r.ticket_line_id is null and r.ticket_id is null and r.ticket_no is null and r.client_on_ticket is null
     and r.item_ticket is null and r.article_ticket is null and r.variant_ticket is null and r.category_catalogue = 'ring',
         format('a line from before 2023 with no ticket: %s', to_jsonb(r));

  -- ======================================================================================================
  -- crm_client_totals_next
  -- ======================================================================================================
  -- the six figures equal what crm_recompute_purchases stored for the same clients
  assert (select count(*) from crm_clients c join crm_client_totals_next t using (client_id)
           where c.client_id in ('ZZS-A', 'ZZS-B')
             and c.lifetime_spend_uzs is not distinct from t.lifetime_spend_uzs and c.purchase_occasions is not distinct from t.purchase_occasions
             and c.items_bought is not distinct from t.items_bought and c.first_purchase_at is not distinct from t.first_purchase_at
             and c.last_purchase_at is not distinct from t.last_purchase_at and c.advisors_seen is not distinct from t.advisors_seen) = 2,
         'the six figures equal the stored ones';
  select * into r from crm_client_totals_next where client_id = 'ZZS-A';
  assert r.lifetime_spend_uzs = 800 and r.purchase_occasions = 3 and r.items_bought = 4 and r.first_purchase_at = date '2033-03-01'
     and r.last_purchase_at = date '2033-03-03' and r.advisors_seen = 2 and r.lines = 5 and r.history_lines = 0 and r.history_net_uzs is null,
         format('client A: %s', to_jsonb(r));
  select * into r from crm_client_totals_next where client_id = 'ZZS-B';
  assert r.lifetime_spend_uzs = 350 and r.purchase_occasions = 2 and r.items_bought = 2 and r.first_purchase_at = date '2011-11-11'
     and r.last_purchase_at = date '2033-03-03' and r.advisors_seen = 2 and r.lines = 2 and r.history_lines = 1 and r.history_net_uzs = 300,
         format('client B, with one line of history: %s', to_jsonb(r));
  assert not exists (select 1 from crm_client_totals_next where client_id in ('ZZS-M1', 'ZZS-M2', 'ZZS-M3')), 'a merged record has no totals of its own';
  assert (select string_agg(attname || ' ' || format_type(atttypid, atttypmod), ', ' order by attnum) from pg_attribute
           where attrelid = 'public.crm_client_totals_next'::regclass and attnum > 0)
       = 'client_id text, lifetime_spend_uzs numeric, purchase_occasions integer, items_bought integer, first_purchase_at date, last_purchase_at date, advisors_seen integer, lines integer, history_lines integer, history_net_uzs numeric',
         'the columns of crm_client_totals_next';

  -- ======================================================================================================
  -- the comparison
  -- ======================================================================================================
  -- the fixtures agree: no difference for them
  v_a := pg_temp.zz_diffs();
  assert v_a = '{}', format('fixtures that agree give no difference: %s', v_a);
  v_t := pg_temp.zz_compare_ok();
  assert v_t = 'ok', format('ops_sales_compare(): %s', v_t);
  -- the detail returns ids and the field, no name and no amount
  assert (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
            from pg_attribute a where a.attrelid = (select typrelid from pg_type where oid = (select prorettype from pg_proc where oid = 'public.ops_sales_compare_detail()'::regprocedure))) is null
     and (select pg_get_function_result('public.ops_sales_compare_detail()'::regprocedure))
         = 'TABLE(what text, field text, id bigint, ticket_line_id uuid, client_id text, day date, brand text)', 'the columns of the detail';

  -- ---- one planted difference of each kind. Each is undone before the next.
  -- a line the copy has and the tickets' reading has not: here a line of the copy on a voided ticket. The day and
  -- the brand then differ too, in lines, net and quantity.
  perform pg_temp.zz_plant('only in the copy',
    $p$ select pg_temp.zz_add_copy('ZZS-A', date '2033-03-01', 'Zz Sale', 'Ring', 'Zz V1 copy', 1, 700, null, 700, 'Zz Anna', 'ZZ-SS-A', 'ZZ-SS-A', 'ZZ-SS-A-WG', pg_temp.zz_line('Zz V1')) $p$,
    array['line.only_in_copy:Zz V1', 'day.lines:2033-03-01', 'day.net:2033-03-01', 'day.qty:2033-03-01', 'brand.lines:Zz Sale', 'brand.net:Zz Sale'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz V1 copy') and ticket_line_id = pg_temp.zz_line('Zz V1') and client_id = 'ZZS-A')
           from ops_sales_compare_detail() where field = 'only_in_copy' and client_id like 'ZZS-%')
        and (select count(*) = 1 and bool_and(id is null and ticket_line_id is null and client_id is null and brand is null)
               from ops_sales_compare_detail() where what = 'day' and field = 'net' and day = date '2033-03-01')
        and (select count(*) = 1 and bool_and(id is null and ticket_line_id is null and client_id is null and day is null)
               from ops_sales_compare_detail() where what = 'brand' and field = 'net' and brand = 'Zz Sale')
        and pg_temp.zz_compare_ok() = 'ok' $c$);
  -- a counted ticket line with a client and no line of the copy: in the purchase list under its own number,
  -- which no line of the copy has
  perform pg_temp.zz_plant('only in the tickets',
    $p$ delete from crm_purchase_history where id = pg_temp.zz_copy('Zz L1') $p$,
    array['line.only_in_tickets:Zz L1', 'day.lines:2033-03-01', 'day.net:2033-03-01', 'day.qty:2033-03-01', 'brand.lines:Zz Sale', 'brand.net:Zz Sale'],
    $c$ (select count(*) = 1 and bool_and(id = (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz L1'))
                                          and ticket_line_id = pg_temp.zz_line('Zz L1') and client_id = 'ZZS-A')
           from ops_sales_compare_detail() where field = 'only_in_tickets' and client_id like 'ZZS-%')
        and (select count(*) = 1 and bool_and(id = (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz L1'))
                    and not exists (select 1 from crm_purchase_history t where t.id = n.id)
                    and origin = 'ticket' and client_id = 'ZZS-A' and item = 'Zz L1' and article = 'ZZ-SS-A'
                    and category = 'Ring' and cat_variant_id = 'ZZ-SS-A-WG' and brand = 'Zz Sale' and brand_stored = 'Zz Sale'
                    and net_uzs = 900 and cat_name_ru = 'Кольцо Zz Sale Zz ring, белое золото' and cat_name_en = 'Zz Sale Zz ring ring, white gold'
                    and cat_thumb_url like '%zz/a.jpg' and import_batch is null)
               from crm_lines_next n where ticket_line_id = pg_temp.zz_line('Zz L1'))
        and (select lines = 5 and lifetime_spend_uzs = 800 from crm_client_totals_next where client_id = 'ZZS-A')
        and pg_temp.zz_compare_ok() = 'ok' $c$);
  -- two lines of the copy for one ticket line: the ticket line reads twice, both times under its purchase number,
  -- and both are named; the line of the copy that has another number is named as only in the copy
  perform pg_temp.zz_plant('twice in the copy',
    $p$ select pg_temp.zz_add_copy('ZZS-A', date '2033-03-01', 'Zz Sale', 'Ring', 'Zz L1', 1, 1000, 0.1, 900, 'Zz Anna', 'ZZ-SS-A', 'ZZ-SS-A', 'ZZ-SS-A-WG', pg_temp.zz_line('Zz L1'));
        select crm_recompute_purchases(array['ZZS-A']) $p$,
    array['line.copy_twice:Zz L1', 'line.copy_twice:Zz L1', 'line.only_in_copy:Zz L1'],
    $c$ (select count(*) = 2 and bool_and(ticket_line_id = pg_temp.zz_line('Zz L1') and client_id = 'ZZS-A')
           and bool_and(id = (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz L1')))
           from ops_sales_compare_detail() where field = 'copy_twice' and client_id like 'ZZS-%')
        and (select count(*) = 1 and bool_and(ticket_line_id = pg_temp.zz_line('Zz L1')
                    and id = (select max(t.id) from crm_purchase_history t where t.ticket_line_id = pg_temp.zz_line('Zz L1'))
                    and id <> (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz L1')))
               from ops_sales_compare_detail() where field = 'only_in_copy' and client_id like 'ZZS-%')
        and (ops_sales_compare()->'differences'->>'line.copy_twice')::int >= 2
        and pg_temp.zz_compare_ok() = 'ok' $c$);
  -- a line of the copy from 2023 or later with no ticket: kept as it is, origin unlinked
  perform pg_temp.zz_plant('unlinked',
    $p$ select pg_temp.zz_add_copy('ZZS-A', date '2033-03-01', 'Zz Sale', 'Ring', 'Zz U1', 1, 10, null, 10, 'Zz Anna', 'ZZ-SS-U', null, null, null);
        select crm_recompute_purchases(array['ZZS-A']) $p$,
    array['line.unlinked:Zz U1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz U1') and ticket_line_id is null and client_id = 'ZZS-A')
           from ops_sales_compare_detail() where field = 'unlinked' and client_id like 'ZZS-%')
        and (select origin = 'unlinked' and net_uzs = 10 and ticket_id is null and client_on_ticket is null from crm_lines_next where id = pg_temp.zz_copy('Zz U1'))
        and (select history_lines = 1 and history_net_uzs = 10 and lines = 6 from crm_client_totals_next where client_id = 'ZZS-A') $c$);
  -- the client: a line of history left under a merged record reads under the survivor. The survivor's stored
  -- figures do not hold it, so four of them differ too.
  perform pg_temp.zz_plant('client',
    $p$ select pg_temp.zz_add_copy('ZZS-M1', date '2011-11-12', 'Zz Sale', 'Ring', 'Zz HM', 1, 30, null, 30, 'Zz Anna', 'ZZ-SS-U', null, null, null) $p$,
    array['line.client:Zz HM', 'client.spend:ZZS-A', 'client.visits:ZZS-A', 'client.items:ZZS-A', 'client.first:ZZS-A'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz HM') and client_id = 'ZZS-A')
           from ops_sales_compare_detail() where what = 'line' and field = 'client' and client_id like 'ZZS-%')
        and (select origin = 'history' and client_id = 'ZZS-A' from crm_lines_next where id = pg_temp.zz_copy('Zz HM'))
        and (select client_id = 'ZZS-M1' from crm_lines_copy where id = pg_temp.zz_copy('Zz HM'))
        and (select history_lines = 1 and history_net_uzs = 30 and first_purchase_at = date '2011-11-12' from crm_client_totals_next where client_id = 'ZZS-A') $c$);
  -- the client again: the copy holds a linked line under another client than the ticket names. The stored figures
  -- are counted from the new reading (crm_recompute_purchases, since 5.2b step 2), which reads the ticket's client:
  -- they do not move, and no figure differs
  perform pg_temp.zz_plant('client, on a linked line',
    $p$ update crm_purchase_history set client_id = 'ZZS-B' where id = pg_temp.zz_copy('Zz L3');
        select crm_recompute_purchases(array['ZZS-A', 'ZZS-B']) $p$,
    array['line.client:Zz L3'],
    $c$ (select count(*) = 1 and bool_and(id = (select t.id from crm_purchase_history t where t.ticket_line_id = pg_temp.zz_line('Zz L3')) and client_id = 'ZZS-A')
           from ops_sales_compare_detail() where what = 'line' and field = 'client' and client_id like 'ZZS-%') $c$);
  -- the date: the ticket moves to another day; both days differ, and the client's last purchase
  perform pg_temp.zz_plant('date',
    $p$ update ops_tickets set sold_at = date '2033-03-05' where ticket_no = 'ZZS-T2' $p$,
    array['line.date:Zz R1', 'day.lines:2033-03-02', 'day.net:2033-03-02', 'day.qty:2033-03-02',
          'day.lines:2033-03-05', 'day.net:2033-03-05', 'day.qty:2033-03-05', 'client.last:ZZS-A'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz R1') and ticket_line_id = pg_temp.zz_line('Zz R1') and client_id = 'ZZS-A')
           from ops_sales_compare_detail() where field = 'date' and client_id like 'ZZS-%') $c$);
  -- the brand: the copy holds none, the ticket line has one
  perform pg_temp.zz_plant('brand',
    $p$ update crm_purchase_history set brand = null where id = pg_temp.zz_copy('Zz L3') $p$,
    array['line.brand:Zz L3', 'brand.lines:Zz Other', 'brand.net:Zz Other'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L3') and ticket_line_id = pg_temp.zz_line('Zz L3'))
           from ops_sales_compare_detail() where what = 'line' and field = 'brand' and client_id like 'ZZS-%')
        and (select o.brand is null and n.brand = 'Zz Other' and o.brand_stored is null and n.brand_stored is null
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L3')) $c$);
  -- quantity, price, discount, net, seller: changed on the ticket line
  perform pg_temp.zz_plant('qty',
    $p$ update ops_ticket_lines set qty = 3 where line_id = pg_temp.zz_line('Zz L2') $p$,
    array['line.qty:Zz L2', 'day.qty:2033-03-01', 'client.items:ZZS-A'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2') and ticket_line_id = pg_temp.zz_line('Zz L2') and client_id = 'ZZS-A')
           from ops_sales_compare_detail() where what = 'line' and field = 'qty' and client_id like 'ZZS-%') $c$);
  perform pg_temp.zz_plant('gross',
    $p$ update ops_ticket_lines set price_current = 600 where line_id = pg_temp.zz_line('Zz L2') $p$,
    array['line.gross:Zz L2'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2')) from ops_sales_compare_detail() where field = 'gross' and client_id like 'ZZS-%') $c$);
  perform pg_temp.zz_plant('discount',
    $p$ update ops_ticket_lines set discount_pct = 0.2 where line_id = pg_temp.zz_line('Zz L1') $p$,
    array['line.discount:Zz L1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L1')) from ops_sales_compare_detail() where field = 'discount' and client_id like 'ZZS-%') $c$);
  -- no discount on one side and a discount of zero on the other is its own kind, not a discount difference
  perform pg_temp.zz_plant('discount empty or zero',
    $p$ update ops_ticket_lines set discount_pct = 0 where line_id = pg_temp.zz_line('Zz L2') $p$,
    array['line.discount_empty_or_zero:Zz L2'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2')) from ops_sales_compare_detail() where field = 'discount_empty_or_zero' and client_id like 'ZZS-%')
        and (select discount_pct = 0 from crm_lines_next where id = pg_temp.zz_copy('Zz L2')) $c$);
  perform pg_temp.zz_plant('net',
    $p$ update ops_ticket_lines set net = 450 where line_id = pg_temp.zz_line('Zz L2') $p$,
    array['line.net:Zz L2', 'day.net:2033-03-01', 'brand.net:Zz Sale', 'client.spend:ZZS-A'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2')) from ops_sales_compare_detail() where what = 'line' and field = 'net' and client_id like 'ZZS-%') $c$);
  perform pg_temp.zz_plant('seller',
    $p$ update ops_ticket_lines set extra = '{"seller": "Zz Dora"}' where line_id = pg_temp.zz_line('Zz L2') $p$,
    array['line.seller:Zz L2'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2')) from ops_sales_compare_detail() where field = 'seller' and client_id like 'ZZS-%') $c$);
  -- the seller with spaces around in the copy is the same seller
  perform pg_temp.zz_plant('seller, spaces only',
    $p$ update crm_purchase_history set advisor = ' Zz Bella ' where id = pg_temp.zz_copy('Zz L2');
        select crm_recompute_purchases(array['ZZS-A']) $p$,
    array[]::text[]);
  -- the design: the copy names another one than the ticket line
  perform pg_temp.zz_plant('model',
    $p$ update crm_purchase_history set cat_model_id = 'ZZ-SS-B' where id = pg_temp.zz_copy('Zz L1') $p$,
    array['line.model:Zz L1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L1') and ticket_line_id = pg_temp.zz_line('Zz L1'))
           from ops_sales_compare_detail() where field = 'model' and client_id like 'ZZS-%')
        and (select cat_model_id = 'ZZ-SS-A' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')) $c$);
  -- what the screens show beside the sale's facts: the copy's stored value against the Catalogue's, read now
  perform pg_temp.zz_plant('category',
    $p$ update crm_purchase_history set category = 'Bracelet' where id = pg_temp.zz_copy('Zz L1') $p$,
    array['line.category:Zz L1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L1')) from ops_sales_compare_detail() where field = 'category' and client_id like 'ZZS-%')
        and (select o.category = 'Bracelet' and n.category = 'Ring' from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L1')) $c$);
  -- the till's way: the copy holds the design's broad category, the Catalogue knows the type. A kind of its own:
  -- expected, more detail and no fault.
  perform pg_temp.zz_plant('category, broad in the copy',
    $p$ update crm_purchase_history set category = (select category from cat_models where model_id = 'ZZ-SS-A') where id = pg_temp.zz_copy('Zz L1') $p$,
    array['line.category_broad:Zz L1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L1')) from ops_sales_compare_detail() where field = 'category_broad' and client_id like 'ZZS-%')
        and not exists (select 1 from ops_sales_compare_detail() where field in ('category', 'colour_kept_only') and client_id like 'ZZS-%') $c$);
  -- the same word in another case is no difference: both sides are compared trimmed and in small letters (the new
  -- reading's 'Necklace / pendant' and the copy's 'Necklace / Pendant' are the same word)
  perform pg_temp.zz_plant('category, the same word',
    $p$ update crm_purchase_history set category = ' RING ' where id = pg_temp.zz_copy('Zz L1') $p$,
    array[]::text[],
    $c$ (select o.category = 'Necklace / Pendant' and n.category = 'Necklace / pendant' from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L2')) $c$);
  -- the Catalogue changes after the sale: the new reading follows it at once, the copy holds what it stored.
  -- The type of design B changes: the category, and both names (they begin with the type's word).
  perform pg_temp.zz_plant('the Catalogue changes the type',
    $p$ update cat_models set retail_category = 'bracelet' where model_id = 'ZZ-SS-B' $p$,
    array['line.category:Zz L2', 'line.name_ru:Zz L2', 'line.name_en:Zz L2'],
    $c$ (select o.category = 'Necklace / Pendant' and n.category = 'Bracelet' and n.category_catalogue = 'bracelet'
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L2'))
        and (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2') and ticket_line_id = pg_temp.zz_line('Zz L2') and client_id = 'ZZS-A')
               from ops_sales_compare_detail() where field = 'category' and client_id like 'ZZS-%') $c$);
  -- the name of design B changes
  perform pg_temp.zz_plant('the Catalogue changes the name',
    $p$ update cat_models set model_name = 'Zz renamed' where model_id = 'ZZ-SS-B' $p$,
    array['line.name_ru:Zz L2', 'line.name_en:Zz L2'],
    $c$ (select o.cat_name_ru = 'Колье ZZ SALE Zz necklace' and n.cat_name_ru = 'Колье ZZ SALE Zz renamed'
                and o.cat_name_en = 'ZZ SALE Zz necklace necklace' and n.cat_name_en = 'ZZ SALE Zz renamed necklace'
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L2'))
        and (select count(*) = 2 and bool_and(id = pg_temp.zz_copy('Zz L2') and ticket_line_id = pg_temp.zz_line('Zz L2'))
               from ops_sales_compare_detail() where field in ('name_ru', 'name_en') and client_id like 'ZZS-%')
        and pg_temp.zz_compare_ok() = 'ok' $c$);
  -- one name only: design A gets a researched Russian name (on its other colour; the colour sold takes it over).
  -- The three lines of design A that have a ticket differ in the Russian name, and in nothing else.
  perform pg_temp.zz_plant('the Catalogue gains a researched name',
    $p$ insert into cat_attributes(variant_id, key, value, flag) values ('ZZ-SS-A-YG', 'name_ru', 'Zz исследованное имя', 'confirmed') $p$,
    array['line.name_ru:Zz L1', 'line.name_ru:Zz M1L', 'line.name_ru:Zz R1'],
    $c$ (select o.cat_name_ru = 'Кольцо Zz Sale Zz ring, белое золото' and n.cat_name_ru = 'Zz исследованное имя' and o.cat_name_en = n.cat_name_en
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz M1L')) $c$);
  -- the picture: design B gets one
  perform pg_temp.zz_plant('the Catalogue gains a picture',
    $p$ update cat_models set image_key = 'zz/b.jpg' where model_id = 'ZZ-SS-B' $p$,
    array['line.picture:Zz L2'],
    $c$ (select o.cat_thumb_url is null and n.cat_thumb_url like '%/catalogue-photos/zz/b.jpg'
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L2'))
        and (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2')) from ops_sales_compare_detail() where field = 'picture' and client_id like 'ZZS-%') $c$);
  -- the colour: design B gets its one colour, which a line that names none then shows
  perform pg_temp.zz_plant('the Catalogue gains the colour',
    $p$ insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-SS-B-X1', 'ZZ-SS-B', 'X1', false, 1) $p$,
    array['line.colour:Zz L2'],
    $c$ (select o.cat_variant_id is null and n.cat_variant_id = 'ZZ-SS-B-X1' and n.variant_ticket is null
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L2'))
        and (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L2')) from ops_sales_compare_detail() where field = 'colour' and client_id like 'ZZS-%') $c$);
  perform pg_temp.zz_plant('item',
    $p$ update crm_purchase_history set item = 'Zz other wording' where id = pg_temp.zz_copy('Zz L1');
        select pg_temp.zz_store(t.id, 'ZZ-SS-A', 'ZZ-SS-A-WG') from crm_purchase_history t where t.ticket_line_id = pg_temp.zz_line('Zz L1') $p$,
    array['line.item:Zz L1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz other wording') and ticket_line_id = pg_temp.zz_line('Zz L1'))
           from ops_sales_compare_detail() where field = 'item' and client_id like 'ZZS-%')
        and (select item = 'Zz other wording' and item_ticket = 'Zz L1' from crm_lines_next where ticket_line_id = pg_temp.zz_line('Zz L1')) $c$);
  perform pg_temp.zz_plant('article',
    $p$ update crm_purchase_history set article = 'ZZ-SS-OTHER' where id = pg_temp.zz_copy('Zz L1');
        select pg_temp.zz_store(pg_temp.zz_copy('Zz L1'), 'ZZ-SS-A', 'ZZ-SS-A-WG') $p$,
    array['line.article:Zz L1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L1')) from ops_sales_compare_detail() where field = 'article' and client_id like 'ZZS-%')
        and (select article = 'ZZ-SS-OTHER' and article_ticket = 'ZZ-SS-A' from crm_lines_next where id = pg_temp.zz_copy('Zz L1')) $c$);
  -- the colour: the copy and the ticket line name two; and the copy names one where the ticket line and the
  -- Catalogue name none (the same kind: 5.2a named it apart, that kind is gone)
  perform pg_temp.zz_plant('colour',
    $p$ update crm_purchase_history set cat_variant_id = 'ZZ-SS-A-YG' where id = pg_temp.zz_copy('Zz L1') $p$,
    array['line.colour:Zz L1'],
    $c$ (select count(*) = 1 and bool_and(id = pg_temp.zz_copy('Zz L1')) from ops_sales_compare_detail() where field = 'colour' and client_id like 'ZZS-%')
        and (select o.cat_variant_id = 'ZZ-SS-A-YG' and n.cat_variant_id = 'ZZ-SS-A-WG' and n.variant_ticket = 'ZZ-SS-A-WG'
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L1')) $c$);
  -- a colour the copy matched, the ticket line naming none: since 5.2b step 2 the new reading takes the copy's
  -- colour (when the copy's design is the line's), so the colour is the same; the names it worked out for the
  -- colour are not the ones the copy stored
  perform pg_temp.zz_plant('colour in the copy only',
    $p$ update crm_purchase_history set cat_variant_id = 'ZZ-SS-B-RG' where id = pg_temp.zz_copy('Zz L2') $p$,
    array['line.name_ru:Zz L2', 'line.name_en:Zz L2'],
    $c$ (select o.cat_variant_id = 'ZZ-SS-B-RG' and n.cat_variant_id = 'ZZ-SS-B-RG' and n.variant_ticket is null
               from crm_lines_copy o join crm_lines_next n using (id) where o.id = pg_temp.zz_copy('Zz L2')) $c$);
  -- a name or a picture stored in the copy that the Catalogue does not give (any more)
  perform pg_temp.zz_plant('name and picture in the copy only',
    $p$ update crm_purchase_history set cat_name_ru = 'Zz старое', cat_name_en = 'Zz old', cat_thumb_url = 'zz/old.jpg' where id = pg_temp.zz_copy('Zz L3') $p$,
    array['line.name_ru:Zz L3', 'line.name_en:Zz L3', 'line.picture:Zz L3']);
  -- an empty text and no text are the same name
  perform pg_temp.zz_plant('an empty name in the copy',
    $p$ update crm_purchase_history set cat_name_ru = ' ', cat_name_en = '', cat_thumb_url = '' where id = pg_temp.zz_copy('Zz L3') $p$,
    array[]::text[]);
  -- the six stored figures of a client record, one at a time
  foreach f in array array['spend|lifetime_spend_uzs = lifetime_spend_uzs + 1', 'visits|purchase_occasions = purchase_occasions + 1',
                           'items|items_bought = items_bought + 1', 'first|first_purchase_at = first_purchase_at - 1',
                           'last|last_purchase_at = last_purchase_at + 1', 'sellers_seen|advisors_seen = advisors_seen + 1'] loop
    perform pg_temp.zz_plant('stored ' || split_part(f, '|', 1),
      format($p$ update crm_clients set %s where client_id = 'ZZS-A' $p$, split_part(f, '|', 2)),
      array['client.' || split_part(f, '|', 1) || ':ZZS-A'],
      format($c$ (select count(*) = 1 and bool_and(id is null and ticket_line_id is null and day is null and brand is null)
                    from ops_sales_compare_detail() where what = 'client' and field = %L and client_id = 'ZZS-A') $c$, split_part(f, '|', 1)));
  end loop;
  -- sellers seen: none stored as zero, where the count gives none, is its own kind
  perform pg_temp.zz_plant('sellers seen empty or zero',
    $p$ insert into crm_clients(client_id, record_type) values ('ZZS-C', 'client');
        select pg_temp.zz_add_copy('ZZS-C', date '2011-11-11', 'Zz Sale', 'Ring', 'Zz HC', 1, 20, null, 20, null, 'ZZ-SS-U', null, null, null);
        select crm_recompute_purchases(array['ZZS-C']);
        update crm_clients set advisors_seen = 0 where client_id = 'ZZS-C' $p$,
    array['client.sellers_seen_empty_or_zero:ZZS-C'],
    $c$ (select advisors_seen is null and lines = 1 and history_lines = 1 from crm_client_totals_next where client_id = 'ZZS-C') $c$);
  -- a record that stores figures and has no line at all; a merged record that does is left out
  perform pg_temp.zz_plant('stored without lines',
    $p$ insert into crm_clients(client_id, record_type, lifetime_spend_uzs) values ('ZZS-D', 'client', 5);
        insert into crm_clients(client_id, record_type, record_state, merged_into, lifetime_spend_uzs, purchase_occasions, items_bought) values ('ZZS-E', 'client', 'merged', 'ZZS-A', 5, 1, 1) $p$,
    array['client.stored_without_lines:ZZS-D'],
    $c$ (select count(*) = 1 and bool_and(id is null and ticket_line_id is null) from ops_sales_compare_detail() where field = 'stored_without_lines' and client_id like 'ZZS-%')
        and pg_temp.zz_compare_ok() = 'ok' $c$);
  -- a record with zeros stored and no line is not a difference
  perform pg_temp.zz_plant('zeros stored and no line',
    $p$ insert into crm_clients(client_id, record_type, lifetime_spend_uzs, purchase_occasions, items_bought) values ('ZZS-D', 'client', 0, 0, 0) $p$,
    array[]::text[]);
  -- a date or a count of sellers stored for a client with no line is listed too
  perform pg_temp.zz_plant('a last purchase date stored and no line',
    $p$ insert into crm_clients(client_id, record_type, last_purchase_at) values ('ZZS-D', 'client', date '2033-03-01') $p$,
    array['client.stored_without_lines:ZZS-D']);
  perform pg_temp.zz_plant('sellers seen stored and no line',
    $p$ insert into crm_clients(client_id, record_type, advisors_seen) values ('ZZS-D', 'client', 1) $p$,
    array['client.stored_without_lines:ZZS-D']);

  -- every plant is undone: the fixtures agree again
  v_a := pg_temp.zz_diffs();
  assert v_a = '{}', format('after the plants, no difference again: %s', v_a);
end $$;

-- ---- the five objects: the views read with the caller's rights, belong to postgres, and are open to service_role
-- only; the functions run for service_role only
do $$
declare v text; f text;
begin
  assert pg_temp.zz_view_shape('ops_sale_lines') like '% | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
         format('ops_sale_lines: %s', pg_temp.zz_view_shape('ops_sale_lines'));
  assert pg_temp.zz_view_shape('crm_lines_next') like '% | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
         format('crm_lines_next: %s', pg_temp.zz_view_shape('crm_lines_next'));
  assert pg_temp.zz_view_shape('crm_client_totals_next') like '% | v postgres security_invoker=true | anon:0000000 authenticated:0000000 service_role:1111111',
         format('crm_client_totals_next: %s', pg_temp.zz_view_shape('crm_client_totals_next'));
  foreach v in array array['ops_sale_lines', 'crm_lines_next', 'crm_client_totals_next'] loop
    assert not has_any_column_privilege('anon', 'public.' || v, 'select') and not has_any_column_privilege('authenticated', 'public.' || v, 'select'),
           format('%s: no column open either', v);
    assert not exists (select 1 from pg_class c, aclexplode(c.relacl) a where c.oid = ('public.' || v)::regclass
                          and a.grantee not in ('postgres'::regrole, 'service_role'::regrole)), format('%s: rights for nobody else', v);
  end loop;
  foreach f in array array['public.ops_sales_compare()', 'public.ops_sales_compare_detail()'] loop
    -- quarantined by follow-up 5.5: closed to service_role too; the owner still runs them
    assert not has_function_privilege('service_role', f, 'execute') and not has_function_privilege('anon', f, 'execute')
       and not has_function_privilege('authenticated', f, 'execute'), format('%s: quarantined, runs for the owner only', f);
    assert (select p.proacl is not null and pg_get_userbyid(p.proowner) = 'postgres' and not p.prosecdef and p.provolatile = 's'
               and not exists (select 1 from aclexplode(p.proacl) a where a.grantee <> 'postgres'::regrole)
              from pg_proc p where p.oid = f::regprocedure), format('%s: owner postgres, open to nobody else, read-only (stable), the caller''s rights', f);
  end loop;
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';
end $$;
-- read as service_role, the role the services use: the views answer, the quarantined comparison is refused; as
-- anon: everything is refused
set local role service_role;
select count(*) as zz_n1 from ops_sale_lines \gset
select count(*) as zz_n2 from crm_lines_next \gset
select count(*) as zz_n3 from crm_client_totals_next \gset
reset role;
do $$
declare v text;
begin
  set local role service_role;
  foreach v in array array['select ops_sales_compare()', 'select 1 from ops_sales_compare_detail()', 'select 1 from crm_lines_copy'] loop
    begin
      execute v;
      raise exception 'service_role could run: %', v;
    exception when insufficient_privilege then null;
    end;
  end loop;
  reset role;
end $$;
do $$
declare v text;
begin
  set local role anon;
  foreach v in array array['select 1 from ops_sale_lines', 'select 1 from crm_lines_next', 'select 1 from crm_client_totals_next',
                           'select ops_sales_compare()', 'select 1 from ops_sales_compare_detail()'] loop
    begin
      execute v;
      raise exception 'anon could run: %', v;
    exception when insufficient_privilege then null;
    end;
  end loop;
  reset role;
end $$;
\set QUIET off
select 'ops_t1 ok' as result;
rollback;
