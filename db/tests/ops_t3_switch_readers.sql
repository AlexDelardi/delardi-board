-- Sales, wave 5, slice 2, part B, step 2 (20261228_ops_w5_02b2_switch_readers.sql): the screens read the sales from
-- the tickets. crm_lines is the first 22 columns of crm_lines_next; the client list's brand count, the cockpit's
-- follow-ups, "who bought this", the stored figures, the merge and the delete guard read crm_sale_facts; the copy's
-- reading is kept as crm_lines_copy for the comparison.
-- Part 1 tests the database as it is. Part 2 runs the rollback file, checks that the state of step 1 is back, checks
-- that the migration stops while a ticket line has no line in the copy, then runs the migration twice and checks
-- again.
-- Invented fixtures (clients ZZX-*; tickets ZZX-T*; designs ZZX-M-*; brands "Zz X..."; sellers "Zz X..."; days in
-- May and June 2035 and in 2020-2021, which no other test uses). Everything is rolled back: nothing here commits.
\set QUIET on
-- the rollback file and the migration (as production gets it: db/dev/make_paste.sh --body), each without its own
-- "begin;" and "commit;", so that they run inside this test's transaction; the migration from wherever it is now
-- (db/migrations/, or the archive after a baseline refresh)
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_02b2_switch_readers_rollback.sql`
-- Wave 5, slice 5.3b step 4 (20261230_acc_w5_03b4_crm.sql) changed crm_queue, crm_sale_facts, crm_client_totals_next
-- and seven CRM functions again (the person links). Its rollback runs before 5.2b step 2's, and 5.2b step 2's migration
-- is run with those seven function files as they were before 5.3b4 (commit 3ad4626: today's read crm_queue's new owner
-- columns, which do not exist yet at that point), then 5.3b4's migration on top, as production got them.
-- Follow-up 5.5 changed six more of this migration's function files (they name the renamed table, or are closed to
-- service_role): 5.2b step 2's migration is run with those six as they were before it (commit b62b3c1), on the table
-- under its old name, and follow-up 5.5's migration is run on top at the very end.
\set migration_body `perl -pe 's{^-- include: (db/functions/([a-z0-9_]+)[.]sql)[ ]*$}{my ($f, $n) = ($1, $2); ($n =~ /^(?:crm_assign_owner|crm_client_add|crm_merge|crm_cockpit|crm_insights|crm_attention_ids|cat_model_buyers)$/) ? qx(git show 3ad4626:$f) : ($n =~ /^(?:pos_void_ticket|crm_brand_canon|ops_sales_compare|ops_sales_compare_detail|ops_load_tickets|ops_link_crm_tickets)$/) ? qx(git show b62b3c1:$f) : qx(cat $f)}e' "$(ls db/migrations/20261228_ops_w5_02b2_switch_readers.sql db/migrations/archive/20261228_ops_w5_02b2_switch_readers.sql 2>/dev/null | head -1)"`
-- 5.3b5 (the seller list as a view) is undone before 5.3b4, and applied again after it
\set rollback_b5_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b5_tasks_list_rollback.sql`
\set rollback_b4_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b4_crm_rollback.sql`
\set b5_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b5_tasks_list.sql db/migrations/archive/20261230_acc_w5_03b5_tasks_list.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b4_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b4_crm.sql db/migrations/archive/20261230_acc_w5_03b4_crm.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- what step 1 left, from the repository at commit 3f903e7 (the baseline once step 1 was live): the twelve function
-- files the slice changes, and the views crm_queue, crm_lines_next and crm_client_totals_next as db/schema.sql had them
\set files_3f9 `for f in crm_recompute_purchases crm_merge crm_set_state crm_cockpit cat_model_buyers crm_insights crm_health crm_attention_ids crm_brand_canon ops_sales_compare_detail ops_sales_compare pos_void_ticket ops_load_tickets ops_link_crm_tickets; do git show 3f903e7:db/functions/$f.sql; done`
\set views_3f9 `git show 3f903e7:db/schema.sql | sed -n -E '/^CREATE VIEW public[.](crm_queue|crm_lines_next|crm_client_totals_next) /,/;$/p'`
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) renamed and froze the CRM's copy of the sales, which the older
-- steps and their rollback files still name (crm_transactions). Its rollback runs before theirs, and its migration
-- again after they are applied again (as production got them: db/dev/make_paste.sh --body).
\set rollback_55_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_05_freeze_copy_rollback.sql`
\set m55_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270101_ops_w5_05_freeze_copy.sql db/migrations/archive/20270101_ops_w5_05_freeze_copy.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
\ir fixtures/frozen_history.sql
select set_config('zz.files_3f9', :'files_3f9', true) as a, set_config('zz.views_3f9', :'views_3f9', true) as b \gset zz_

-- ---- helpers
create function pg_temp.zz_line(p text) returns uuid language sql as $$
  select l.line_id from ops_ticket_lines l join ops_tickets k using (ticket_id) where k.ticket_no like 'ZZX-T%' and l.item_name = p
$$;
-- what the slice makes or changes, as one text: each view's query, option and rights; each function's text,
-- settings and rights; the five indexes
create function pg_temp.zz_objects() returns text language sql as $$
  select string_agg(x, E'\n' order by x) from (
    select 'view ' || c.relname || ' ' || md5(pg_get_viewdef(c.oid)) || ' ' || coalesce(array_to_string(c.reloptions, ','), '-')
           || ' ' || coalesce(c.relacl, acldefault('r', c.relowner))::text x   -- none stored (a view from the baseline) means the owner's own rights
      from pg_class c where c.relnamespace = 'public'::regnamespace
       and c.relname in ('crm_lines', 'crm_lines_copy', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now', 'crm_client_totals_next', 'crm_queue')
    union all
    select 'function ' || p.proname || ' ' || md5(p.prosrc) || ' ' || coalesce(array_to_string(p.proconfig, ','), '-') || ' ' || coalesce(p.proacl::text, '-')
      from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('crm_recompute_purchases', 'crm_merge', 'crm_set_state', 'crm_cockpit', 'cat_model_buyers', 'crm_insights', 'crm_health',
                         'crm_attention_ids', 'crm_brand_canon', 'ops_sales_compare_detail', 'ops_sales_compare', 'crm_category_word')
    union all
    select 'index ' || i.indexname || ' ' || i.indexdef from pg_indexes i
     where i.schemaname = 'public' and i.indexname in ('cat_variants_article_key', 'cat_article_alias_upper', 'ops_ticket_lines_brand_lower',
                                                       'crm_transactions_brand_lower', 'crm_clients_merged_into')) o
$$;
-- the first 22 columns of a view: name and type
create function pg_temp.zz_cols22(p text) returns text language sql as $$
  select string_agg(attname || ' ' || format_type(atttypid, atttypmod), ', ' order by attnum) from pg_attribute
   where attrelid = ('public.' || p)::regclass and attnum between 1 and 22 and not attisdropped
$$;
-- a view's query as pg_dump prints it in db/schema.sql (every name with its schema)
create function pg_temp.zz_dumpdef(p text) returns text language sql set search_path = pg_catalog as $$
  select pg_get_viewdef(('public.' || p)::regclass)
$$;
-- a view reads with the caller's rights and is open to service_role only
create function pg_temp.zz_service_only(p text) returns boolean language sql as $$
  select coalesce((select reloptions @> array['security_invoker=true'] from pg_class where oid = ('public.' || p)::regclass), false)
     and has_table_privilege('service_role', 'public.' || p, 'select')
     and not has_table_privilege('anon', 'public.' || p, 'select') and not has_table_privilege('authenticated', 'public.' || p, 'select')
     and not has_any_column_privilege('anon', 'public.' || p, 'select') and not has_any_column_privilege('authenticated', 'public.' || p, 'select')
     and not exists (select 1 from pg_class c, aclexplode(c.relacl) a where c.oid = ('public.' || p)::regclass
                        and a.grantee not in ('postgres'::regrole, 'service_role'::regrole))
$$;
select pg_temp.zz_objects() as objects_new \gset
select set_config('zz.objects_new', :'objects_new', true) as a \gset zz_

-- ======================================================================================================
-- Part 1: the database as it is
-- ======================================================================================================
do $$
declare r record; d jsonb; ok boolean; v_err text;
begin
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  -- since 5.3b the cockpit's seller is a person with the Sells tick, tied to the seller list by label
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP Xrep', 'zzp-hash-ops-t3-1', true, true, 'Zz Xrep');
  insert into crm_sales_reps(source_name, label, active) values ('ZZX SRC', 'Zz Xrep', true);
  -- ---- the Catalogue: a ring, a necklace, a design with no type in each broad category
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name) values
    ('ZZX-M-R', 'ZZX-M-R', 'Zz Xbrand', 'jewellery', 'ring',     false, 'Zz Xring'),
    ('ZZX-M-N', 'ZZX-M-N', 'Zz Xbrand', 'jewellery', 'necklace', false, 'Zz Xnecklace'),
    ('ZZX-M-J', 'ZZX-M-J', 'Zz Xbrand', 'jewellery', '',         false, 'Zz Xpiece'),
    ('ZZX-M-T', 'ZZX-M-T', 'Zz Xwatch', 'watch',     ' ',        false, 'Zz Xtimer');

  -- ---- the clients: A (the rep's), T (a sale only on a ticket), V (only a voided ticket), K, D and E (merged below)
  insert into crm_clients(client_id, record_type, name_confirmed, client_owner) values
    ('ZZX-A', 'client', 'Zz Xa', 'ZZX SRC'), ('ZZX-T', 'client', 'Zz Xt', null), ('ZZX-V', 'client', 'Zz Xv', null),
    ('ZZX-K', 'client', 'Zz Xk', null), ('ZZX-D', 'client', 'Zz Xd', null), ('ZZX-E', 'client', 'Zz Xe', null);

  -- ---- the tickets
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, client_id, status, walk_in) values
    (1, 'delardi',  'ZZX-T1', date '2035-05-10', 'Zz Xana', 'ZZX-A', 'posted', false),
    (1, 'delardi',  'ZZX-T2', date '2035-05-11', 'Zz Xana', 'ZZX-A', 'void',   false),   -- voided
    (1, 'training', 'ZZX-T3', date '2035-05-11', 'Zz Xana', 'ZZX-A', 'posted', false),   -- a training ticket
    (1, 'delardi',  'ZZX-T4', date '2035-05-12', 'Zz Xana', 'ZZX-T', 'posted', false),
    (1, 'delardi',  'ZZX-T5', date '2035-06-01', 'Zz Xana', 'ZZX-K', 'posted', false),
    (1, 'colibri',  'ZZX-T6', date '2035-06-02', 'Zz Xana', 'ZZX-D', 'posted', false),
    (1, 'colibri',  'ZZX-T7', date '2035-06-03', 'Zz Xana', 'ZZX-E', 'posted', false),
    (1, 'delardi',  'ZZX-T8', date '2035-05-13', 'Zz Xana', 'ZZX-V', 'void',   false);
  insert into ops_ticket_lines(ticket_id, line_no, kind, article, item_name, model_id, qty, price_current, net, brand_raw, extra)
  select k.ticket_id, x.line_no, 'sale', x.model_id, x.item, x.model_id, 1, x.net, x.net, x.brand, x.extra::jsonb
    from (values
      ('ZZX-T1', 1, 'Zz X1',   'ZZX-M-R', 1000, 'Zz Xbrand', '{"seller": " Zz Xown "}'),   -- only on the ticket; its own seller
      ('ZZX-T1', 2, 'Zz X2',   'ZZX-M-J',  200, 'Zz Xbrand', '{"seller": "  "}'),          -- only on the ticket; a seller of spaces
      ('ZZX-T1', 3, 'Zz X3',   'ZZX-M-T',  300, 'Zz Xwatch', null),                        -- with its line in the copy
      ('ZZX-T1', 4, 'Zz X4',   'ZZX-M-R',  400, 'Zz Xbrand', null),                        -- with its line in the copy
      ('ZZX-T2', 1, 'Zz XV',   'ZZX-M-R', 5000, 'Zz Xvoid',  null),
      ('ZZX-T3', 1, 'Zz XT',   'ZZX-M-R', 6000, 'Zz Xvoid',  null),
      ('ZZX-T4', 1, 'Zz XD1',  'ZZX-M-N',  100, 'Zz Xbrand', null),
      ('ZZX-T5', 1, 'Zz XK1',  'ZZX-M-R',  700, 'Zz Xbrand', null),
      ('ZZX-T6', 1, 'Zz XD-1', 'ZZX-M-R',  800, 'Zz Xbrand', null),
      ('ZZX-T7', 1, 'Zz XE1',  'ZZX-M-R',  900, 'Zz Xbrand', null),
      ('ZZX-T8', 1, 'Zz XV8',  'ZZX-M-R',  100, 'Zz Xbrand', null)
    ) as x(ticket_no, line_no, item, model_id, net, brand, extra)
    join ops_tickets k on k.ticket_no = x.ticket_no and k.store_id = 1;

  -- ---- the copy: the two linked lines as the till writes them (the ticket line's number; the copy's own category),
  -- and the history (no ticket) of A, K, D and E
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(id, client_id, sold_at, brand, category, item, qty, gross_uzs, net_uzs, advisor, article, ticket_line_id)
  select l.purchase_no, 'ZZX-A', date '2035-05-10', l.brand_raw, 'Bracelet', l.item_name, 1, l.net, l.net, 'Zz Xana', l.article, l.line_id
    from ops_ticket_lines l where l.line_id in (pg_temp.zz_line('Zz X3'), pg_temp.zz_line('Zz X4'));
  insert into crm_purchase_history(client_id, sold_at, brand, category, item, qty, gross_uzs, net_uzs, advisor) values
    ('ZZX-A', date '2021-03-01', 'Zz Xold', 'Earrings',   'Zz XH1',   1, 50, 50, 'Zz Xold'),
    ('ZZX-A', date '2021-03-02', 'Zz Xold', 'Unassigned', 'Zz XH2',   1, 60, 60, 'Zz Xold'),
    ('ZZX-A', date '2021-03-03', 'Zz Xbrand', 'Ring',     'Zz XH3',   1, 70, 70, 'Zz Xold'),
    ('ZZX-K', date '2021-01-01', 'Zz Xold', 'Ring',       'Zz XKH',   1, 10, 10, 'Zz Xold'),
    ('ZZX-D', date '2021-01-02', 'Zz Xold', 'Ring',       'Zz XDH',   1, 20, 20, 'Zz Xold'),
    ('ZZX-E', date '2021-01-03', 'Zz Xold', 'Ring',       'Zz XEH',   1, 30, 30, 'Zz Xold');
  -- the designs the copy matched (the insert trigger relinks from the article and the item; set them afterwards, as
  -- the linking job does): the linked lines name the ticket's designs; the history line H3 the necklace
  update crm_purchase_history set cat_model_id = case item when 'Zz X3' then 'ZZX-M-T' when 'Zz X4' then 'ZZX-M-R' when 'Zz XH3' then 'ZZX-M-N' end,
         cat_variant_id = null
   where client_id like 'ZZX-%';
  perform pg_temp.zz_history_close();

  -- ---- the 22 columns, the rights
  assert pg_temp.zz_cols22('crm_lines') = pg_temp.zz_cols22('crm_lines_copy') and pg_temp.zz_cols22('crm_lines') = pg_temp.zz_cols22('crm_lines_next')
     and (select count(*) from pg_attribute where attrelid = 'public.crm_lines'::regclass and attnum > 0 and not attisdropped) = 22,
         format('the 22 columns of crm_lines, crm_lines_copy and crm_lines_next are the same: %s', pg_temp.zz_cols22('crm_lines'));
  assert pg_get_viewdef('public.crm_lines'::regclass) like '%FROM crm_lines_next;', 'crm_lines reads crm_lines_next';
  -- (crm_lines_copy, the copy's old reading, is quarantined since follow-up 5.5: closed to service_role too)
  assert not has_table_privilege('service_role', 'public.crm_lines_copy', 'select') and not has_table_privilege('anon', 'public.crm_lines_copy', 'select')
     and not has_table_privilege('authenticated', 'public.crm_lines_copy', 'select')
     and (select c.reloptions @> array['security_invoker=true'] from pg_class c where c.oid = 'public.crm_lines_copy'::regclass),
         'crm_lines_copy reads with the caller''s rights and is closed to every API role';
  assert pg_temp.zz_service_only('crm_sale_facts') and pg_temp.zz_service_only('crm_client_now')
     and pg_temp.zz_service_only('crm_queue') and pg_temp.zz_service_only('crm_lines') and pg_temp.zz_service_only('crm_lines_next')
     and pg_temp.zz_service_only('crm_client_totals_next'), 'the views read with the caller''s rights and are service_role''s only';
  assert has_function_privilege('service_role', 'public.crm_category_word(text,text,text)', 'execute')
     and not has_function_privilege('anon', 'public.crm_category_word(text,text,text)', 'execute')
     and not has_function_privilege('authenticated', 'public.crm_category_word(text,text,text)', 'execute'), 'crm_category_word is service_role''s only';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';

  -- ---- crm_lines: the sale only on a ticket is there, read from the ticket; voided and training tickets are not
  assert (select string_agg(item || '|' || id || '|' || coalesce(ticket_no, '-') || '|' || net_uzs || '|' || advisor, E'\n' order by sold_at, item)
            from crm_lines where client_id = 'ZZX-A')
       = E'Zz XH1|' || (select id from crm_purchase_history where item = 'Zz XH1') || E'|-|50|Zz Xold\n'
      || E'Zz XH2|' || (select id from crm_purchase_history where item = 'Zz XH2') || E'|-|60|Zz Xold\n'
      || E'Zz XH3|' || (select id from crm_purchase_history where item = 'Zz XH3') || E'|-|70|Zz Xold\n'
      || E'Zz X1|' || (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz X1')) || E'|ZZX-T1|1000|Zz Xown\n'
      || E'Zz X2|' || (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz X2')) || E'|ZZX-T1|200|Zz Xana\n'
      || E'Zz X3|' || (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz X3')) || E'|ZZX-T1|300|Zz Xana\n'
      || E'Zz X4|' || (select purchase_no from ops_ticket_lines where line_id = pg_temp.zz_line('Zz X4')) || E'|ZZX-T1|400|Zz Xana',
         format('A''s purchase list: the history, then the ticket''s four lines (two of them only on the ticket); the seller the line''s own (trimmed), else the ticket''s: %s',
                (select string_agg(item || '|' || id || '|' || coalesce(ticket_no, '-') || '|' || net_uzs || '|' || advisor, ' / ' order by sold_at, item) from crm_lines where client_id = 'ZZX-A'));
  assert not exists (select 1 from crm_lines where item in ('Zz XV', 'Zz XT', 'Zz XV8') or ticket_line_id in (pg_temp.zz_line('Zz XV'), pg_temp.zz_line('Zz XT'), pg_temp.zz_line('Zz XV8'))),
         'voided and training tickets never show';
  assert (select count(*) from crm_lines where client_id = 'ZZX-T') = 1, 'T''s sale, only on a ticket, shows';

  -- ---- the category in the CRM's words
  assert (select string_agg(item || ':' || category, ', ' order by item) from crm_lines where client_id = 'ZZX-A')
       = 'Zz X1:Ring, Zz X2:Jewellery – other, Zz X3:Bracelet, Zz X4:Ring, Zz XH1:Earrings, Zz XH2:Unassigned, Zz XH3:Necklace / pendant',
         format('category: the type wins (X4 over the copy''s Bracelet, H3 the design the copy stored); a design with no type gives the copy''s own (X3), '
                'with no copy the broad one (X2); no design, the copy''s own (H1), Unassigned kept (H2): %s',
                (select string_agg(item || ':' || category, ', ' order by item) from crm_lines where client_id = 'ZZX-A'));
  assert crm_category_word('ring', null, null) = 'Ring' and crm_category_word(' Necklace ', 'Ring', 'jewellery') = 'Necklace / pendant'
     and crm_category_word('earrings', null, null) = 'Earrings' and crm_category_word('bracelet', null, null) = 'Bracelet'
     and crm_category_word('watch', null, null) = 'Watch' and crm_category_word('strap', null, null) = 'Strap'
     and crm_category_word('clasp', null, null) = 'Clasp' and crm_category_word('bracelet_element', null, null) = 'Bracelet element'
     and crm_category_word('cufflinks', null, null) = 'Cufflinks' and crm_category_word('some_new_type', null, null) = 'Some New Type'
     and crm_category_word('', 'jewellery', null) = 'Jewellery – other' and crm_category_word(null, 'WATCH', null) = 'Watch'
     and crm_category_word(null, 'accessory', null) = 'Accessory' and crm_category_word(null, ' Rings ', null) = 'Rings'
     and crm_category_word(null, null, 'jewellery') = 'Jewellery – other' and crm_category_word(null, '', 'watch') = 'Watch'
     and crm_category_word(null, 'Unassigned', 'accessory') = 'Accessory' and crm_category_word(null, 'Unassigned', null) = 'Unassigned'
     and crm_category_word(null, null, null) is null, 'crm_category_word: each word';

  -- ---- the brand count of the client list, the merged list's facts, "who bought this"
  assert (select brands_bought from crm_queue where client_id = 'ZZX-A') = 3, 'brands_bought: Zz Xbrand, Zz Xwatch and Zz Xold; not the voided or training ticket''s';
  assert (select brands_bought from crm_queue where client_id = 'ZZX-T') = 1, 'brands_bought: a sale only on a ticket counts';
  d := cat_model_buyers('ZZX-M-R');
  assert (select string_agg((e->>'ticket_no') || ':' || (e->>'client_id') || ':' || (e->>'net_uzs') || ':' || (e->>'seller'), ', ' order by e->>'net_uzs')
            from jsonb_array_elements(d) e where e->>'client_id' in ('ZZX-A', 'ZZX-V'))
       = 'ZZX-T1:ZZX-A:1000:Zz Xown, ZZX-T1:ZZX-A:400:Zz Xana',
         format('who bought the ring: the sale only on the ticket and the linked one, not the voided or training ticket: %s', d);
  assert exists (select 1 from jsonb_array_elements(cat_model_buyers('ZZX-M-N')) e where e->>'client_id' = 'ZZX-A' and e->>'ticket_id' is null and (e->>'net_uzs')::int = 70),
         'who bought the necklace: a line of history, by the design the copy stored';

  -- ---- the cockpit's follow-ups (a purchase 2 to 75 days back)
  d := crm_cockpit('Zz Xrep', date '2035-05-20');
  assert (select count(*) = 1 and bool_and((z->>'sold_at')::date = date '2035-05-10' and (z->>'items')::int = 4 and (z->>'net')::int = 1900)
            from jsonb_array_elements(d->'follow_ups') z where z->>'client_id' = 'ZZX-A'),
         format('the follow-up holds the ticket''s four lines, two of them only on the ticket: %s', d->'follow_ups');

  -- ---- the stored figures
  perform crm_recompute_purchases(array['ZZX-A', 'ZZX-T', 'ZZX-V']);
  assert (select lifetime_spend_uzs = 2080 and purchase_occasions = 4 and items_bought = 7 and first_purchase_at = date '2021-03-01'
             and last_purchase_at = date '2035-05-10' and advisors_seen = 3 from crm_clients where client_id = 'ZZX-A'),
         format('A''s stored figures count the sales only on a ticket: %s', (select to_jsonb(c) - 'client_id' from (select lifetime_spend_uzs, purchase_occasions, items_bought,
                first_purchase_at, last_purchase_at, advisors_seen from crm_clients where client_id = 'ZZX-A') c));
  assert (select c.lifetime_spend_uzs = t.lifetime_spend_uzs and c.purchase_occasions = t.purchase_occasions and c.items_bought = t.items_bought
             and c.first_purchase_at = t.first_purchase_at and c.last_purchase_at = t.last_purchase_at and c.advisors_seen = t.advisors_seen
            from crm_clients c join crm_client_totals_next t using (client_id) where c.client_id = 'ZZX-A'), 'what is stored is what crm_client_totals_next counts';
  assert (select lifetime_spend_uzs = 100 and items_bought = 1 from crm_clients where client_id = 'ZZX-T'), 'T: the sale only on a ticket';
  assert (select lifetime_spend_uzs is null and purchase_occasions is null and items_bought is null and first_purchase_at is null
             and last_purchase_at is null and advisors_seen is null from crm_clients where client_id = 'ZZX-V'), 'V: only a voided ticket, six empty figures';

  -- ---- the delete guard
  begin perform crm_set_state('ZZX-T', 'deleted', 'a duplicate', 'Zz Xtester'); ok := false;
  exception when others then ok := sqlerrm like 'This client has purchases%'; v_err := sqlerrm; end;
  assert ok, format('a record whose only sale is on a ticket is not deleted: %s', coalesce(v_err, 'it was'));
  perform crm_set_state('ZZX-V', 'deleted', 'a duplicate', 'Zz Xtester');
  assert (select record_state = 'deleted' from crm_clients where client_id = 'ZZX-V'), 'a record with only a voided ticket can be deleted';

  -- ---- a line of the copy with no client: crm_sale_facts reads it (its third part), but the copy holds none, and
  -- cannot (crm_purchase_history.client_id is not null), so that part reads nothing today
  assert (select attnotnull from pg_attribute where attrelid = 'public.crm_purchase_history'::regclass and attname = 'client_id'),
         'the copy''s client is never empty';
  assert not exists (select 1 from crm_sale_facts where client_id is null), 'no line without a client';
  -- the rest of the database is in step (the migration's end check held when it was built); the fixtures' three
  -- lines only on a ticket and their three merge-chain lines are the difference
  assert (select count(*) from crm_lines) - (select count(*) from crm_lines_copy) = 6,
         format('crm_lines holds the copy''s lines and the six lines only on a ticket: %s and %s',
                (select count(*) from crm_lines), (select count(*) from crm_lines_copy));

  -- ---- the merge: E into D, then D into K. K reads all three records' tickets and history; D and E are empty.
  perform crm_merge('ZZX-D', 'ZZX-E', 'same person', 'Zz Xtester');
  assert (select string_agg(item, ',' order by item) from crm_lines where client_id = 'ZZX-D') = 'Zz XD-1,Zz XDH,Zz XE1,Zz XEH', 'one merge: D reads E''s ticket and history';
  assert (select lifetime_spend_uzs = 1750 and items_bought = 4 from crm_clients where client_id = 'ZZX-D'), 'one merge: D holds both';
  perform crm_merge('ZZX-K', 'ZZX-D', 'same person', 'Zz Xtester');
  assert (select string_agg(item || ':' || coalesce(client_on_ticket, '-'), ',' order by item) from crm_lines_next where client_id = 'ZZX-K')
       = 'Zz XD-1:ZZX-D,Zz XDH:-,Zz XE1:ZZX-E,Zz XEH:-,Zz XK1:ZZX-K,Zz XKH:-',
         format('two merges: K reads D''s and E''s tickets (they still name D and E) and the history moved to it: %s',
                (select string_agg(item || ':' || coalesce(client_on_ticket, '-'), ',' order by item) from crm_lines_next where client_id = 'ZZX-K'));
  assert not exists (select 1 from crm_lines where client_id in ('ZZX-D', 'ZZX-E')), 'nothing reads under the merged records';
  assert (select lifetime_spend_uzs = 2460 and purchase_occasions = 6 and items_bought = 6 and first_purchase_at = date '2021-01-01'
             and last_purchase_at = date '2035-06-03' from crm_clients where client_id = 'ZZX-K'),
         format('the survivor holds all three: %s', (select to_jsonb(c) from (select lifetime_spend_uzs, purchase_occasions, items_bought, first_purchase_at, last_purchase_at
                from crm_clients where client_id = 'ZZX-K') c));
  assert (select bool_and(lifetime_spend_uzs is null and purchase_occasions is null and items_bought is null and first_purchase_at is null
                          and last_purchase_at is null and advisors_seen is null) from crm_clients where client_id in ('ZZX-D', 'ZZX-E')),
         'the merged records have empty figures';
  assert (select brands_bought from crm_queue where client_id = 'ZZX-K') = 2, 'the survivor''s brand count: Zz Xbrand and Zz Xold';
  assert exists (select 1 from jsonb_array_elements(cat_model_buyers('ZZX-M-R')) e where e->>'client_id' = 'ZZX-K' and e->>'ticket_no' = 'ZZX-T7'),
         'who bought it: a twice-merged record''s ticket under the survivor';
end $$;

-- ======================================================================================================
-- Part 2: the rollback file, then the migration twice (5.3b5 and 5.3b4 undone first, and applied again on top at the end)
-- ======================================================================================================
-- follow-up 5.5 is undone first (see the top of this file)
:rollback_55_body
;
-- the copy's reading as step 2 kept it (the table under its old name again): what crm_lines must read after the rollback
select pg_get_viewdef('public.crm_lines_copy'::regclass) as copy_def \gset
select set_config('zz.copy_def', :'copy_def', true) as a \gset zz_
:rollback_b5_body
;
:rollback_b4_body
;
:rollback_body
;
do $$
declare v text;
begin
  -- crm_lines reads the copy again: its text is the one crm_lines_copy had
  assert pg_get_viewdef('public.crm_lines'::regclass) = current_setting('zz.copy_def'), 'rollback: crm_lines reads the copy again';
  assert (select count(*) from crm_lines) = (select count(*) from crm_transactions), 'rollback: one row per line of the copy';
  assert not exists (select 1 from crm_lines where ticket_line_id in (pg_temp.zz_line('Zz X1'), pg_temp.zz_line('Zz X2'))),
         'rollback: a sale only on a ticket is not in crm_lines';
  assert pg_temp.zz_cols22('crm_lines') = pg_temp.zz_cols22('crm_lines_next'), 'rollback: the 22 columns stay';
  -- the views and the functions of step 1
  foreach v in array array['crm_queue', 'crm_lines_next', 'crm_client_totals_next'] loop
    assert strpos(current_setting('zz.views_3f9'), pg_temp.zz_dumpdef(v)) > 0, format('rollback: %s is as step 1 left it', v);
    assert pg_temp.zz_service_only(v), format('rollback: %s keeps its option and its rights', v);
  end loop;
  assert pg_temp.zz_service_only('crm_lines'), 'rollback: crm_lines keeps its option and its rights';
  select string_agg(p.proname, ', ' order by p.proname) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('crm_recompute_purchases', 'crm_merge', 'crm_set_state', 'crm_cockpit', 'cat_model_buyers', 'crm_insights', 'crm_health',
                       'crm_attention_ids', 'crm_brand_canon', 'ops_sales_compare_detail', 'ops_sales_compare', 'pos_void_ticket',
                       'ops_load_tickets', 'ops_link_crm_tickets')
     and (strpos(current_setting('zz.files_3f9'), rtrim(pg_get_functiondef(p.oid), E'\n') || E';\n') = 0
          or not has_function_privilege('service_role', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'));
  assert v is null, format('rollback: the fourteen functions are their texts of commit 3f903e7, for service_role only; not: %s', v);
  assert (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
            and p.proname in ('crm_recompute_purchases', 'crm_merge', 'crm_set_state', 'crm_cockpit', 'cat_model_buyers', 'crm_insights', 'crm_health',
                              'crm_attention_ids', 'crm_brand_canon', 'ops_sales_compare_detail', 'ops_sales_compare', 'pos_void_ticket',
                       'ops_load_tickets', 'ops_link_crm_tickets')) = 14, 'rollback: the fourteen functions, once each';
  -- what the slice added is gone
  assert to_regclass('public.crm_sale_facts') is null and to_regclass('public.crm_client_now') is null and to_regclass('public.crm_lines_copy') is null,
         'rollback: the three views are gone';
  assert to_regprocedure('public.crm_category_word(text,text,text)') is null, 'rollback: crm_category_word is gone';
  -- the five indexes stay (dropping one would lock the till's tables)
  assert to_regclass('public.cat_variants_article_key') is not null and to_regclass('public.cat_article_alias_upper') is not null
     and to_regclass('public.ops_ticket_lines_brand_lower') is not null and to_regclass('public.crm_transactions_brand_lower') is not null
     and to_regclass('public.crm_clients_merged_into') is not null, 'rollback: the five indexes stay';
  -- the figures are counted from the copy again, not from the tickets. The two merges above were made with
  -- follow-up 5.5 live, so they moved no line of the copy (its rollback file says so): K holds its own line of history,
  -- and D's and E's lines still name D and E
  assert (select lifetime_spend_uzs = 10 and items_bought = 1 from crm_clients where client_id = 'ZZX-K'), 'rollback: the figures from the copy';
  assert (select string_agg(client_id || '=' || lifetime_spend_uzs, ',' order by client_id) from crm_clients where client_id in ('ZZX-D', 'ZZX-E'))
       = 'ZZX-D=20,ZZX-E=30', 'rollback: the copy''s lines of the merged records still name them';
  assert (select lifetime_spend_uzs = 880 from crm_clients where client_id = 'ZZX-A'), 'rollback: A from the copy (two linked lines and the history)';
  assert ops_sales_compare() ? 'differences', 'rollback: the comparison answers';
  assert (select count(*) from lock_open_objects()) = 0, 'rollback: nothing open';
end $$;
-- the rollback file again: nothing left to undo, no error
:rollback_body
;

-- the migration stops, changing nothing, while the new reading and the copy do not hold the same lines
-- (here: the fixtures' sales only on a ticket)
select set_config('zz.body', :'migration_body', true) as a \gset zz_
do $$
begin
  begin
    execute current_setting('zz.body');
    raise exception 'the migration went through';
  exception when raise_exception then
    assert sqlerrm = 'the new reading and the copy do not hold the same lines: see db/checks/sales_compare.sql', format('the migration said: %s', sqlerrm);
  end;
  assert to_regclass('public.crm_sale_facts') is null, 'it changed nothing';
  -- the lines the till would have written in the copy for them, under the ticket line's number
  insert into crm_transactions(id, client_id, sold_at, brand, category, item, qty, gross_uzs, net_uzs, advisor, article, ticket_line_id)
  select l.purchase_no, k.client_id, k.sold_at, l.brand_raw, null, l.item_name, 1, l.net, l.net, k.seller, l.article, l.line_id
    from ops_ticket_lines l join ops_tickets k using (ticket_id)
   where k.ticket_no like 'ZZX-T%' and k.status = 'posted' and k.source <> 'training'
     and not exists (select 1 from crm_transactions t where t.ticket_line_id = l.line_id);
end $$;

-- ---- the migration, twice, then 5.3b4 and 5.3b5 on top (the built database again)
:migration_body
;
:migration_body
;
:b4_body
;
:b5_body
;
-- follow-up 5.5 again, on top
:m55_body
;
do $$
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_new'),
         format(E'run again: the objects are as before the rollback:\n%s\nand not\n%s', pg_temp.zz_objects(), current_setting('zz.objects_new'));
  assert pg_get_viewdef('public.crm_lines'::regclass) like '%FROM crm_lines_next;', 'run again: crm_lines reads crm_lines_next';
  assert (select count(*) from crm_lines) = (select count(*) from crm_lines_copy), 'run again: as many lines as the copy';
  assert (select string_agg(item || ':' || category || ':' || advisor, ', ' order by item) from crm_lines where client_id = 'ZZX-A')
       = 'Zz X1:Ring:Zz Xown, Zz X2:Jewellery – other:Zz Xana, Zz X3:Bracelet:Zz Xana, Zz X4:Ring:Zz Xana, Zz XH1:Earrings:Zz Xold, '
      || 'Zz XH2:Unassigned:Zz Xold, Zz XH3:Necklace / pendant:Zz Xold',
         format('run again: A''s lines: %s', (select string_agg(item || ':' || category || ':' || advisor, ', ' order by item) from crm_lines where client_id = 'ZZX-A'));
  -- the figures are counted from the new reading again (the migration counts every client)
  assert (select lifetime_spend_uzs = 2080 and purchase_occasions = 4 and items_bought = 7 from crm_clients where client_id = 'ZZX-A'), 'run again: A''s figures';
  assert (select lifetime_spend_uzs = 2460 and items_bought = 6 from crm_clients where client_id = 'ZZX-K'), 'run again: the survivor''s figures';
  assert (select bool_and(lifetime_spend_uzs is null) from crm_clients where client_id in ('ZZX-D', 'ZZX-E')), 'run again: the merged records are empty';
  assert (select brands_bought from crm_queue where client_id = 'ZZX-A') = 3, 'run again: brands_bought';
  assert ops_sales_compare() ? 'differences', 'run again: the comparison answers';
  assert (select count(*) from lock_open_objects()) = 0, 'run again: nothing open';
end $$;
-- review fixes: a merge chain never grows; a record's "last changed" survives a recount that changes nothing; the
-- migration does not write a record whose figures stay; a void refreshes the ticket's client
do $$
declare v_at timestamptz;
begin
  -- after the two merges above, E points at K (the survivor), not at D
  assert (select merged_into from crm_clients where client_id = 'ZZX-E') = 'ZZX-K', 'a merge chain never grows: E points at K';
  -- a recount with nothing to change writes nothing (the date is set with the triggers off, here
  -- in the test only)
  set local session_replication_role = replica;
  update crm_clients set updated_at = timestamptz '2030-01-01 00:00+00' where client_id = 'ZZX-A';
  set local session_replication_role = origin;
  perform crm_recompute_purchases(array['ZZX-A']);
  assert (select updated_at from crm_clients where client_id = 'ZZX-A') = timestamptz '2030-01-01 00:00+00',
         'a recount that changes nothing leaves the record as it was';
  -- the migration's own recount: a system recount, the record's last change kept even where figures change
  set local session_replication_role = replica;
  update crm_clients set lifetime_spend_uzs = 1, updated_at = timestamptz '2030-01-01 00:00+00' where client_id = 'ZZX-A';
  set local session_replication_role = origin;
  perform set_config('crm.system_recompute', 'on', true);
  perform crm_recompute_purchases(array(select client_id from crm_clients));
  perform set_config('crm.system_recompute', 'off', true);
  assert (select lifetime_spend_uzs = 2080 and updated_at = timestamptz '2030-01-01 00:00+00' from crm_clients where client_id = 'ZZX-A'),
         'the migration''s recount sets the figures and keeps the record''s last change';
  -- naming a merged record brings its survivor along
  update crm_clients set lifetime_spend_uzs = 1 where client_id = 'ZZX-K';
  perform crm_recompute_purchases(array['ZZX-E']);
  assert (select lifetime_spend_uzs = 2460 from crm_clients where client_id = 'ZZX-K'), 'a merged record named: its survivor is counted';
  -- a Colibri load or a link run recounts the clients (Codex P2 on PR 104: a load can correct a ticket's amount)
  update crm_clients set lifetime_spend_uzs = 1 where client_id in ('ZZX-A', 'ZZX-K');
  perform ops_load_tickets(jsonb_build_object('tickets', '[]'::jsonb), 'ops t3');
  assert (select count(*) from crm_clients where client_id in ('ZZX-A', 'ZZX-K') and lifetime_spend_uzs = 1) = 0,
         'a ticket load recounts the clients';
  update crm_clients set lifetime_spend_uzs = 1 where client_id = 'ZZX-A';
  perform ops_link_crm_tickets('ops t3');
  assert (select lifetime_spend_uzs = 2080 from crm_clients where client_id = 'ZZX-A'), 'a link run recounts the clients';
end $$;
\set QUIET off
select 'ops_t3 ok' as result;
rollback;
