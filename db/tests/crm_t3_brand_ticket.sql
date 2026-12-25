-- CRM, wave 3, slice 4, task 3.4-2 (20261220_crm_w3_4_guard_numbers_notice.sql, its last section): a purchase line
-- matched to the Catalogue shows and counts the Catalogue's brand wherever the CRM reads a brand (crm_lines, the
-- queue's brands_bought, the insights, the "bought brand X" filter as crm-api asks it, the health page), the stored
-- label is never written, and each line carries its Cash Registry ticket. Invented fixtures only ("Zz …", ZZL-…).
-- The main block is rolled back.
\set QUIET on
set client_min_messages = warning;
begin;
\ir fixtures/frozen_history.sql

do $$
declare
  v_t uuid; v_l uuid; v_t2 uuid; v_l2 uuid; d jsonb; n int; ok boolean;
begin
  -- the Catalogue: three designs; one is spelled in capitals (the CRM's spelling wins, as the import spells a label)
  insert into cat_models(model_id, article, brand, category, retail_category) values
    ('ZZL-M1', 'ZZL-A1', 'Fabio Collection', 'jewellery', 'Rings'),
    ('ZZL-M2', 'ZZL-A2', 'Messika', 'jewellery', 'Rings'),
    ('ZZL-M3', 'ZZL-A3', 'GIRARD-PERREGAUX', 'watch', 'Watches');

  insert into crm_clients(client_id, record_type, name_colibri, purchase_occasions, first_purchase_at, last_purchase_at, lifetime_spend_uzs) values
    ('ZZL-1', 'client', 'Zz Lines One', 3, '2022-03-01', '2030-04-03', 6000000),
    ('ZZL-2', 'client', 'Zz Lines Two', 1, '2030-04-03', '2030-04-03', 2000000),
    ('ZZL-3', 'client', 'Zz Lines Three', 1, '2022-05-01', '2022-05-01', 500000);
  -- the two sales through the till: since 5.2b step 2 the screens read them from the ticket (its client, its line's
  -- design and amount), the copy's line beside it as the till writes it
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, client_id) values (1, 'delardi', 'ZZL-T1', '2030-04-02', 'posted', 'ZZL-1') returning ticket_id into v_t;
  insert into ops_ticket_lines(ticket_id, line_no, article, qty, net, model_id) values (v_t, 1, 'ZZL-A1', 1, 3000000, 'ZZL-M1') returning line_id into v_l;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, client_id) values (1, 'delardi', 'ZZL-T2', '2030-04-03', 'posted', 'ZZL-2') returning ticket_id into v_t2;
  insert into ops_ticket_lines(ticket_id, line_no, article, qty, net, model_id) values (v_t2, 1, 'ZZL-A2', 1, 2000000, 'ZZL-M2') returning line_id into v_l2;
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, brand, category, item, qty, net_uzs, article, ticket_line_id) values
    -- stored Palmiero, the Catalogue says Fabio Collection; with a ticket
    ('ZZL-1', '2030-04-02', 'Palmiero', 'Rings', 'Zz ring', 1, 3000000, 'ZZL-A1', v_l),
    -- stored Cyrus, the Catalogue says Girard-Perregaux (in capitals); no ticket
    ('ZZL-1', '2030-04-01', 'Cyrus', 'Watches', 'Zz watch', 1, 2500000, 'ZZL-A3', null),
    -- a 2022 sale with no Catalogue match and no ticket: its stored label stays
    ('ZZL-1', '2022-03-01', 'Zzbrand Kept', 'Rings', 'Zz old ring', 1, 500000, null, null),
    -- stored Unassigned, the Catalogue names the brand
    ('ZZL-2', '2030-04-03', 'Unassigned', 'Rings', 'Zz ring two', 1, 2000000, 'ZZL-A2', v_l2),
    -- stored Unassigned, not matched: stays Unassigned
    ('ZZL-3', '2022-05-01', 'Unassigned', 'Rings', 'Zz unknown', 1, 500000, null, null);
  -- the links as the linking job sets them (the insert trigger relinks from the article against the real Catalogue)
  update crm_purchase_history set cat_model_id = case article when 'ZZL-A1' then 'ZZL-M1' when 'ZZL-A2' then 'ZZL-M2' when 'ZZL-A3' then 'ZZL-M3' end
   where client_id like 'ZZL-%';
  perform pg_temp.zz_history_close();

  -- ---------------------------------------------------------------- crm_lines
  assert (select string_agg(client_id || '|' || brand || '|' || brand_stored || '|' || coalesce(ticket_no, '-') || '|' || (ticket_id is not distinct from
            case ticket_no when 'ZZL-T1' then v_t when 'ZZL-T2' then v_t2 end)::text, E'\n' order by client_id, sold_at)
            from crm_lines where client_id like 'ZZL-%')
       = E'ZZL-1|Zzbrand Kept|Zzbrand Kept|-|true\nZZL-1|Girard-Perregaux|Cyrus|-|true\nZZL-1|Fabio Collection|Palmiero|ZZL-T1|true\n'
      || E'ZZL-2|Messika|Unassigned|ZZL-T2|true\nZZL-3|Unassigned|Unassigned|-|true',
         format('the lines as the CRM reads them: %s', (select string_agg(client_id || '|' || brand || '|' || brand_stored || '|' || coalesce(ticket_no, '-'), ' / ' order by client_id, sold_at)
            from crm_lines where client_id like 'ZZL-%'));
  -- the stored labels are never written
  assert (select string_agg(brand, ',' order by client_id, sold_at) from crm_purchase_history where client_id like 'ZZL-%')
       = 'Zzbrand Kept,Cyrus,Palmiero,Unassigned,Unassigned', 'the stored labels stay as they are';
  -- every column of a line is there, with the stored label, the ticket and its number besides
  assert (select array_agg(attname::text order by attnum) from pg_attribute where attrelid = 'public.crm_lines'::regclass and attnum > 0)
       = (select array_agg(attname::text order by attnum) from pg_attribute where attrelid = 'public.crm_purchase_history'::regclass and attnum > 0 and not attisdropped)
         || array['brand_stored', 'ticket_id', 'ticket_no'], 'crm_lines has the line''s columns, then brand_stored, ticket_id, ticket_no';
  assert (select count(*) from crm_lines where client_id like 'ZZL-%') = 5, 'one row per line (the joins add none)';

  -- ---------------------------------------------------------------- the queue, the filter, the insights
  assert (select string_agg(client_id || ':' || brands_bought, ',' order by client_id) from crm_queue where client_id like 'ZZL-%') = 'ZZL-1:3,ZZL-2:1,ZZL-3:0',
         format('brands_bought counts the Catalogue''s brands: %s', (select string_agg(client_id || ':' || brands_bought, ',' order by client_id) from crm_queue where client_id like 'ZZL-%'));
  -- "bought brand X" (crm-api: crm_lines?brand=eq.X&select=client_id)
  assert (select string_agg(distinct client_id, ',') from crm_lines where brand = 'Fabio Collection') = 'ZZL-1', 'bought Fabio Collection';
  assert (select string_agg(distinct client_id, ',') from crm_lines where brand = 'Messika') = 'ZZL-2', 'bought Messika';
  assert not exists (select 1 from crm_lines where brand in ('Palmiero', 'Cyrus')), 'nobody bought the old labels';
  assert (select string_agg(distinct client_id, ',') from crm_lines where brand = 'Unassigned') = 'ZZL-3', 'only the unmatched line is unassigned';
  d := crm_insights(false);
  assert (select string_agg(e->>'brand' || ':' || (e->>'lines') || ':' || (e->>'clients'), ',' order by e->>'brand') from jsonb_array_elements(d->'brands') e)
       = 'Fabio Collection:1:1,Girard-Perregaux:1:1,Messika:1:1,Unassigned:1:1,Zzbrand Kept:1:1',
         'the insights count the Catalogue''s brands: ' || (d->'brands')::text;
  assert (select string_agg(e->>'bucket' || ':' || (e->>'clients'), ',' order by e->>'bucket') from jsonb_array_elements(d->'multi_brand') e) = '0:1,1:1,3+:1',
         'brands per client: ' || (d->'multi_brand')::text;
  assert not exists (select 1 from jsonb_array_elements(d->'brand_years') e where e->>'brand' in ('Palmiero', 'Cyrus')), 'no old label by year';
  assert exists (select 1 from jsonb_array_elements(d->'brand_pairs') e where e->>'a' = 'Fabio Collection' and e->>'b' = 'Girard-Perregaux'), 'pairs: ' || (d->'brand_pairs')::text;

  -- ---------------------------------------------------------------- the health page
  assert crm_attention_ids('brand_unassigned') = array['ZZL-3'], 'brand not identified: only the unmatched line''s client';
  d := crm_health();
  assert (d->'lines'->>'total')::int = 5 and (d->'lines'->>'no_brand')::int = 1 and (d->'lines'->>'no_brand_spend')::numeric = 500000,
         'the health page''s lines: ' || (d->'lines')::text;

  -- ---------------------------------------------------------------- the Catalogue changes, the CRM follows
  update cat_models set brand = 'Leo Pizzo' where model_id = 'ZZL-M2';
  assert (select brand from crm_lines where client_id = 'ZZL-2') = 'Leo Pizzo', 'a brand fixed in the Catalogue shows at the next read';
  -- a blank or "Unassigned" Catalogue brand never hides a stored label; a design no longer on file neither
  update cat_models set brand = 'Unassigned' where model_id = 'ZZL-M1';
  update cat_models set brand = ' ' where model_id = 'ZZL-M3';
  assert (select string_agg(brand, ',' order by sold_at) from crm_lines where client_id = 'ZZL-1') = 'Zzbrand Kept,Cyrus,Palmiero', 'the stored labels come back';
  -- "Unassigned" in any case and with spaces around is no brand either
  update cat_models set brand = ' unassigned ' where model_id = 'ZZL-M1';
  update cat_models set brand = 'UNASSIGNED' where model_id = 'ZZL-M3';
  assert (select string_agg(brand, ',' order by sold_at) from crm_lines where client_id = 'ZZL-1') = 'Zzbrand Kept,Cyrus,Palmiero',
         'unassigned in any case keeps the stored label: ' || (select string_agg(brand, ',' order by sold_at) from crm_lines where client_id = 'ZZL-1');
  -- the Catalogue's label equal to the stored one is shown as it is (no lookup)
  update cat_models set brand = 'Palmiero' where model_id = 'ZZL-M1';
  assert (select brand from crm_lines where client_id = 'ZZL-1' and article = 'ZZL-A1') = 'Palmiero', 'the same label as stored';
  perform pg_temp.zz_history_open();
  update crm_purchase_history set cat_model_id = 'ZZL-GONE' where client_id = 'ZZL-2';
  perform pg_temp.zz_history_close();
  update ops_ticket_lines set model_id = 'ZZL-GONE' where line_id = v_l2;      -- a sale through the till: its line's design
  assert (select brand from crm_lines where client_id = 'ZZL-2') = 'Unassigned', 'a design not on file: the stored label';

  -- ---------------------------------------------------------------- rights
  assert has_table_privilege('service_role', 'public.crm_lines', 'select')
     and not has_table_privilege('anon', 'public.crm_lines', 'select') and not has_table_privilege('authenticated', 'public.crm_lines', 'select'),
         'crm_lines is the service role''s';
  assert (select reloptions from pg_class where oid = 'public.crm_lines'::regclass) = array['security_invoker=true']
     and (select reloptions from pg_class where oid = 'public.crm_queue'::regclass) = array['security_invoker=true'], 'both views run as the caller';
  assert (select bool_and(has_function_privilege('service_role', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
                          and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute')
                          and not p.prosecdef and p.proconfig = array['search_path=public, pg_temp'])
            from pg_proc p where p.oid in ('public.crm_insights(boolean)'::regprocedure, 'public.crm_health()'::regprocedure,
                                           'public.crm_attention_ids(text)'::regprocedure)), 'the functions are the service role''s, as before';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing is open to the outside roles';
end $$;

-- the same reads as the service role (as crm-api makes them)
set local role service_role;
select (select count(*) from public.crm_lines where client_id like 'ZZL-%') as sr_lines,
       (select brands_bought from public.crm_queue where client_id = 'ZZL-1') as sr_bought \gset
reset role;
select set_config('zz.sr', :'sr_lines' || ' ' || :'sr_bought', true) as zz \gset
do $$ begin assert current_setting('zz.sr') = '5 3', 'as the service role: ' || current_setting('zz.sr'); end $$;
rollback;

-- ---------------------------------------------------------------- the rollback file, then the migration again
-- The rollback restores crm_queue (as pg_get_viewdef gave it before) and the three functions byte for byte (as in
-- db/schema.sql), and drops crm_lines. It commits, so it runs outside the block above; the migration is then applied again.
-- Slice 5.2b step 2 (20261228_ops_w5_02b2_switch_readers.sql) changed functions and views this migration holds: run
-- again on today's database, this migration would put their old texts back. So that slice's rollback file runs first
-- (back to the state this migration's rollback expects), and its migration runs again at the end: the database is
-- then again the one the repository builds (the tests after this one read it), which the last check below asserts.
-- Wave 5, slice 5.3b step 4 (20261230_acc_w5_03b4_crm.sql) changed crm_queue, crm_sale_facts, crm_client_totals_next
-- and seven CRM functions again (the person links): its rollback file runs before that slice's, the slice's migration
-- runs again with those seven function files as they were before 5.3b4 (commit 3ad4626: today's read crm_queue's owner
-- columns, which are not there yet at that point), and 5.3b4's migration runs again on top. 5.3b5 (the seller list as a
-- view) is undone before 5.3b4 and applied again after it.
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) renamed and froze the CRM's copy of the sales and changed six more
-- of that slice's function files: its rollback file runs first of all (the copy is crm_transactions again, which every
-- older file here names), the slice's migration runs with those six files as they were before 5.5 (commit b62b3c1),
-- and 5.5's migration runs again last (as production gets it: db/dev/make_paste.sh --body).
-- Wave 6, slice 6.6b (20270110_acc_w6_01_access.sql) changed crm_export_record after all of these: it is undone before
-- them and applied again after them, in the same way.
\set accw_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270110_acc_w6_01_access.sql db/migrations/archive/20270110_acc_w6_01_access.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set m55_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270101_ops_w5_05_freeze_copy.sql db/migrations/archive/20270101_ops_w5_05_freeze_copy.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set later_body `perl -pe 's{^-- include: (db/functions/([a-z0-9_]+)[.]sql)[ ]*$}{my ($f, $n) = ($1, $2); ($n =~ /^(?:crm_assign_owner|crm_client_add|crm_merge|crm_cockpit|crm_insights|crm_attention_ids|cat_model_buyers)$/) ? qx(git show 3ad4626:$f) : ($n =~ /^(?:pos_void_ticket|crm_brand_canon|ops_sales_compare|ops_sales_compare_detail|ops_load_tickets|ops_link_crm_tickets)$/) ? qx(git show b62b3c1:$f) : qx(cat $f)}e' "$(ls db/migrations/20261228_ops_w5_02b2_switch_readers.sql db/migrations/archive/20261228_ops_w5_02b2_switch_readers.sql 2>/dev/null | head -1)"`
\set b4_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b4_crm.sql db/migrations/archive/20261230_acc_w5_03b4_crm.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set b5_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b5_tasks_list.sql db/migrations/archive/20261230_acc_w5_03b5_tasks_list.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
select string_agg(x, ', ' order by x) as later_start from (
  select p.proname || ' ' || md5(p.prosrc) x from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('crm_recompute_purchases', 'crm_merge', 'crm_set_state', 'crm_cockpit', 'cat_model_buyers', 'crm_insights', 'crm_health',
                       'crm_attention_ids', 'crm_brand_canon', 'ops_sales_compare_detail', 'ops_sales_compare', 'crm_category_word', 'crm_export_record')
  union all
  select c.relname || ' ' || md5(pg_get_viewdef(c.oid)) from pg_class c where c.relnamespace = 'public'::regnamespace
     and c.relname in ('crm_lines', 'crm_lines_copy', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now', 'crm_client_totals_next', 'crm_queue')) f \gset
set client_min_messages = warning;
\i db/rollback/acc_w6_01_access_rollback.sql
\i db/rollback/ops_w5_05_freeze_copy_rollback.sql
\i db/rollback/acc_w5_03b5_tasks_list_rollback.sql
\i db/rollback/acc_w5_03b4_crm_rollback.sql
\i db/rollback/ops_w5_02b2_switch_readers_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_new from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('crm_insights', 'crm_health', 'crm_attention_ids') \gset
select md5(pg_get_viewdef('public.crm_queue'::regclass)) as q_new \gset
\i db/rollback/crm_w3_4_guard_numbers_notice_rollback.sql
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_rb from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('crm_insights', 'crm_health', 'crm_attention_ids') \gset
select md5(pg_get_viewdef('public.crm_queue'::regclass)) || ' ' || length(pg_get_viewdef('public.crm_queue'::regclass)) as q_rb,
       (select count(*) from pg_class where relname = 'crm_lines') as rb_view, (select count(*) from lock_open_objects()) as rb_open \gset
begin;
\i db/migrations/archive/20261220_crm_w3_4_guard_numbers_notice.sql
commit;
select string_agg(p.proname || ' ' || md5(p.prosrc) || ' ' || length(p.prosrc), ', ' order by p.proname) as fn_again from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('crm_insights', 'crm_health', 'crm_attention_ids') \gset
select md5(pg_get_viewdef('public.crm_queue'::regclass)) as q_again, (select count(*) from lock_open_objects()) as again_open \gset
select set_config('zz.fn_rb', :'fn_rb', false) as s1, set_config('zz.fn_new', :'fn_new', false) as s2, set_config('zz.fn_again', :'fn_again', false) as s3,
       set_config('zz.q', :'q_rb' || '|' || :'q_new' || '|' || :'q_again', false) as s4,
       set_config('zz.counts', :'rb_view' || ' ' || :'rb_open' || ' ' || :'again_open', false) as s5 \gset
do $$ begin
  assert current_setting('zz.fn_rb') = 'crm_attention_ids eafafc815aa85f67ca77db6f27d23da4 2906, crm_health 89c2f4c4ff80a73b335d1a97af271066 4953, '
                                    || 'crm_insights 2528a66dd8b243449a240c33cea107b8 10107',
         'the rollback restores the three functions as they were: ' || current_setting('zz.fn_rb');
  assert split_part(current_setting('zz.q'), '|', 1) = '73908e3542b2fa16c7c69dfb20934e36 7645', 'and crm_queue as it was: ' || current_setting('zz.q');
  assert split_part(current_setting('zz.q'), '|', 2) = split_part(current_setting('zz.q'), '|', 3), 'applied again, crm_queue is the same';
  assert current_setting('zz.counts') = '0 0 0', 'crm_lines left after the rollback, open objects after it and after applying again: ' || current_setting('zz.counts');
  assert current_setting('zz.fn_again') = current_setting('zz.fn_new'), 'applied again, the functions are the same';
end $$;
-- the later slice's migration again: the database as the repository builds it
begin;
:later_body
;
commit;
begin;
:b4_body
;
commit;
begin;
:b5_body
;
commit;
begin;
:m55_body
;
commit;
begin;
:accw_body
;
commit;
select string_agg(x, ', ' order by x) as later_end from (
  select p.proname || ' ' || md5(p.prosrc) x from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('crm_recompute_purchases', 'crm_merge', 'crm_set_state', 'crm_cockpit', 'cat_model_buyers', 'crm_insights', 'crm_health',
                       'crm_attention_ids', 'crm_brand_canon', 'ops_sales_compare_detail', 'ops_sales_compare', 'crm_category_word', 'crm_export_record')
  union all
  select c.relname || ' ' || md5(pg_get_viewdef(c.oid)) from pg_class c where c.relnamespace = 'public'::regnamespace
     and c.relname in ('crm_lines', 'crm_lines_copy', 'crm_lines_next', 'crm_sale_facts', 'crm_client_now', 'crm_client_totals_next', 'crm_queue')) f \gset
select set_config('zz.later', :'later_start' || '|' || :'later_end', false) as s9 \gset
do $$ begin
  assert split_part(current_setting('zz.later'), '|', 1) = split_part(current_setting('zz.later'), '|', 2),
         'the later slice applied again: its functions and views are as they were: ' || current_setting('zz.later');
end $$;
select 'crm_t3 ok' as result;
