-- People, wave 5, slice 3b, step 2 (20261230_acc_w5_03b2_till.sql): the till reads and writes the seller links.
-- Part 1 runs the step's rollback file (the till of before the step) and sells, suspends and prints with it: the
-- receipts, the list of suspended sales and the refusals it gives. Part 2 runs the migration twice and checks: the
-- line links the old till left empty are filled; the receipts and the list of suspended sales are the same, byte for
-- byte; a sale by label stores the link and the person's name, a split line its own link, the store 'Unassigned' with
-- no link; a Colibri spelling, an old spelling and the person's name pick the same seller (the sales-api of before the
-- step); a switched-off seller, a person who does not sell and a name that is no one are refused with the old
-- sentences; pos_rep_source; a suspended sale and its lines; the labels of suspended sales come from the link; the
-- ticket's detail (seller_label, no link); the ticket list and search by label, by Colibri spelling and by the store.
-- Part 3 runs the rollback (twice) and the migration (twice) again: the built database's functions come back.
-- Invented fixtures only: people and sellers 'ZZP ...', pieces ZZP10.*. Everything is rolled back: nothing commits.
\set QUIET on
-- (Follow-up 5.5, 20270101_ops_w5_05_freeze_copy.sql, changed pos_post_sale after this step: the till no longer writes
-- the CRM's copy of the sales, now the frozen crm_purchase_history. This step's rollback file holds the till of before
-- 5.3b, which writes that copy under its old name for a sale with a client; in production 5.5 would be undone before
-- it. The sales this test posts on the rolled-back till are walk-in sales, which never wrote the copy, so the file
-- runs on today's database as it is; the migration then puts today's pos_post_sale back, which the test checks.)
\set rollback_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b2_till_rollback.sql`
\set migration_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b2_till.sql db/migrations/archive/20261230_acc_w5_03b2_till.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;
alter sequence pos_ticket_no_seq restart;

-- ---- helpers
create function pg_temp.zz_id(p text) returns uuid language sql as $$ select id from board_users where name = p $$;
-- the till's functions: text, settings, rights
create function pg_temp.zz_objects() returns text language sql as $$
  select string_agg(p.oid::regprocedure || ' ' || md5(pg_get_functiondef(p.oid)) || ' ' || coalesce(p.proacl::text, '-'), E'\n' order by p.oid::regprocedure::text)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'pos\_%'
$$;
-- a sale of new pieces (one line per entry of p_lines: the line's own seller, or null), paid in cash
create function pg_temp.zz_sale(p_seller text, p_lines text[]) returns jsonb language plpgsql as $$
declare v jsonb := '[]'::jsonb; pc uuid; i int;
begin
  for i in 1 .. cardinality(p_lines) loop
    insert into ops_pieces(store_id, brand, serial, state, price_uzs)
    values (1, 'ZZP Brand', 'ZZP10.' || lpad(nextval('pg_temp.zz_serial')::text, 4, '0'), 'in_stock', 1000000) returning piece_id into pc;
    v := v || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('piece_id', pc, 'price_uzs', 1000000, 'discount_pct', 0, 'seller', p_lines[i])));
  end loop;
  return jsonb_build_object('walk_in', true, 'seller', p_seller, 'lines', v,
                            'payments', jsonb_build_array(jsonb_build_object('method', 'cash', 'amount', 1000000 * cardinality(p_lines))));
end $$;
create sequence pg_temp.zz_serial;
-- the sentence a statement is refused with, or 'went through'
create function pg_temp.zz_refusal(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'went through';
exception when sqlstate 'P0001' then
  return sqlerrm;
end $$;

select pg_temp.zz_objects() as objects_built \gset
select set_config('zz.objects_built', :'objects_built', true) as a \gset zz_

-- ---- fixtures: four sellers on the list (one switched off), a person who does not sell, the store
do $$
begin
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set shop_address = 'ZZP street 1', shop_address_ru = 'ZZP улица 1', main_ticket_no = 'till';
  perform pos_set_mode('live', 'ZZP test');
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values
    ('ZZP Tenna Ito', 'zzp-hash-t10-1', true,  true,  'ZZP Tenna'),   -- Colibri spells her otherwise
    ('ZZP Uma Vey',   'zzp-hash-t10-2', true,  true,  'ZZP Uma'),     -- her name is her Colibri spelling
    ('ZZP Olga Off',  'zzp-hash-t10-3', false, true,  'ZZP Olga'),    -- switched off
    ('ZZP Nora Desk', 'zzp-hash-t10-4', true,  false, null);          -- does not sell
  insert into crm_sales_reps(source_name, label, active) values
    ('ZZP TENNA I.', 'ZZP Tenna', true), ('ZZP Uma Vey', 'ZZP Uma', true), ('ZZP OLGA', 'ZZP Olga', false);
  insert into crm_sales_reps(source_name, label, active) select 'Unassigned', 'Shared (store)', true
   where not exists (select 1 from crm_sales_reps where source_name = 'Unassigned');
  insert into crm_rep_aliases(alias, source_name) values ('zzp t. ito', 'ZZP TENNA I.');
  assert (select count(*) from crm_sales_reps where source_name in ('ZZP TENNA I.', 'ZZP Uma Vey', 'ZZP OLGA') and person_id is not null) = 3,
         'fixtures: the seller list rows are linked to their people';
end $$;

-- ======================================================================================================
-- Part 1: the till of before the step (its rollback file)
-- ======================================================================================================
:rollback_body
;
do $$
declare r jsonb;
begin
  assert to_regprocedure('public.pos_seller_label(uuid,text)') is null, 'before: no pos_seller_label';
  -- a sale with a split line, a sale of the store, a suspended sale with a split line
  r := pos_post_sale(pg_temp.zz_sale('ZZP Tenna', array[null, 'ZZP Uma']), 'ZZP test');
  perform set_config('zz.s0', r->>'ticket_id', true);
  r := pos_post_sale(pg_temp.zz_sale('Shared (store)', array[null]), 'ZZP test');
  perform set_config('zz.s0s', r->>'ticket_id', true);
  r := pos_suspend(pg_temp.zz_sale('ZZP Tenna', array['ZZP Uma', null]) - 'payments', 'ZZP test');
  perform set_config('zz.d0', r->>'draft_id', true);
  -- what the old till stored: the Colibri spellings, no line link
  assert (select seller = 'ZZP TENNA I.' and seller_id = pg_temp.zz_id('ZZP Tenna Ito') from ops_tickets where ticket_id = current_setting('zz.s0')::uuid),
         'before: the old till stores the Colibri spelling (the trigger links it)';
  assert (select extra = '{"seller": "ZZP Uma Vey"}' and seller_id is null from ops_ticket_lines where ticket_id = current_setting('zz.s0')::uuid and line_no = 2),
         'before: a split line has its seller and no link';
  assert (select seller = 'ZZP Uma Vey' and seller_id is null from pos_draft_lines where draft_id = current_setting('zz.d0')::bigint and line_no = 1),
         'before: a suspended line has its seller and no link';
  -- what it showed and printed
  perform set_config('zz.rt_s0', (select receipt_text from ops_tickets where ticket_id = current_setting('zz.s0')::uuid), true);
  perform set_config('zz.rt_s0_ru', pos_receipt_text(current_setting('zz.s0')::uuid, 'ru'), true);
  perform set_config('zz.rt_s0s', (select receipt_text from ops_tickets where ticket_id = current_setting('zz.s0s')::uuid), true);
  perform set_config('zz.drafts', pos_drafts_list('live')::text, true);
  perform set_config('zz.drafts_view', pos_drafts_view('live', true)::text, true);
  assert current_setting('zz.rt_s0') like E'%\nSeller: ZZP Tenna\n%' and current_setting('zz.rt_s0s') like E'%\nSeller: Shared (store)\n%',
         'before: the receipts print the labels: ' || current_setting('zz.rt_s0');
  -- the refusals of the old till
  perform set_config('zz.no_off', pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Olga', array[null]), 'ZZP test')), true);
  perform set_config('zz.no_line', pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Tenna', array['ZZP Olga']), 'ZZP test')), true);
  perform set_config('zz.no_empty', pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale(' ', array[null]), 'ZZP test')), true);
  perform set_config('zz.no_suspend', pg_temp.zz_refusal(format('select pos_suspend(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Olga', array[null]) - 'payments', 'ZZP test')), true);
  perform set_config('zz.no_source', pg_temp.zz_refusal(format('select pos_rep_source(%L)', 'ZZP Olga')), true);
  assert current_setting('zz.no_off') = 'choose a seller: ZZP Olga is not a current sales rep', 'before: ' || current_setting('zz.no_off');
end $$;

-- ======================================================================================================
-- Part 2: the migration (twice)
-- ======================================================================================================
:migration_body
;
:migration_body
;
do $$
declare
  tenna uuid := pg_temp.zz_id('ZZP Tenna Ito'); uma uuid := pg_temp.zz_id('ZZP Uma Vey');
  s0 uuid := current_setting('zz.s0')::uuid; s0s uuid := current_setting('zz.s0s')::uuid; d0 bigint := current_setting('zz.d0')::bigint;
  r jsonb; s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid; d1 bigint; v text; n int;
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_built'), 'migration: the till''s functions are the built database''s';
  -- the line links the old till left empty are filled
  assert (select seller_id from ops_ticket_lines where ticket_id = s0 and line_no = 2) = uma
     and (select seller_id from ops_ticket_lines where ticket_id = s0 and line_no = 1) is null, 'backfill: the split line is linked, the other not';
  assert (select seller_id from pos_draft_lines where draft_id = d0 and line_no = 1) = uma
     and (select seller_id from pos_draft_lines where draft_id = d0 and line_no = 2) is null, 'backfill: the suspended split line is linked';

  -- ---- the same text as before, for the same labels
  assert pos_receipt_text(s0) = current_setting('zz.rt_s0'), format(E'receipt: byte for byte as before:\n%s\nand not\n%s', pos_receipt_text(s0), current_setting('zz.rt_s0'));
  assert pos_receipt_text(s0, 'ru') = current_setting('zz.rt_s0_ru'), 'receipt in Russian: as before';
  assert pos_receipt_text(s0s) = current_setting('zz.rt_s0s'), 'the store''s receipt: as before';
  assert pos_drafts_list('live')::text = current_setting('zz.drafts'), format(E'suspended sales: as before:\n%s\nand not\n%s', pos_drafts_list('live'), current_setting('zz.drafts'));
  assert pos_drafts_view('live', true)::text = current_setting('zz.drafts_view'), 'suspended sales (view): as before';

  -- ---- a sale by label: the link, the person's name; a split line its own link; a store line no link
  r := pos_post_sale(pg_temp.zz_sale('ZZP Tenna', array[null, 'ZZP Uma', 'Shared (store)', 'ZZP Tenna']), 'ZZP test');
  s1 := (r->>'ticket_id')::uuid;
  assert (select seller = 'ZZP Tenna Ito' and seller_id = tenna from ops_tickets where ticket_id = s1), 'sale by label: the person''s name and link';
  assert (select string_agg(line_no || '=' || coalesce(extra->>'seller', '-') || '/' || coalesce(seller_id::text, '-'), ',' order by line_no)
            from ops_ticket_lines where ticket_id = s1)
       = format('1=-/-,2=ZZP Uma Vey/%s,3=Unassigned/-,4=-/-', uma),
         'the lines: the sale''s seller no link; another seller name and link; the store ''Unassigned'' and no link';
  assert (select receipt_text from ops_tickets where ticket_id = s1) like E'%\nSeller: ZZP Tenna\nClient: Walk-in\n%', 'the new sale''s receipt prints the label';
  assert split_part(pos_receipt_text(s1), E'\n', 4) = split_part(current_setting('zz.rt_s0'), E'\n', 4), 'the seller''s line of the receipt as before';

  -- ---- the sales-api of before the step sends the same labels; a Colibri spelling, an old spelling and the name work too
  r := pos_post_sale(pg_temp.zz_sale('ZZP TENNA I.', array[null]), 'ZZP test'); s2 := (r->>'ticket_id')::uuid;
  r := pos_post_sale(pg_temp.zz_sale(' zzp t. ito ', array['zzp uma vey']), 'ZZP test'); s3 := (r->>'ticket_id')::uuid;
  r := pos_post_sale(pg_temp.zz_sale('ZZP Tenna Ito', array[null]), 'ZZP test'); s5 := (r->>'ticket_id')::uuid;
  assert (select count(*) from ops_tickets where ticket_id in (s2, s3, s5) and seller = 'ZZP Tenna Ito' and seller_id = tenna) = 3,
         'a Colibri spelling, an old spelling, the person''s name: the same seller, stored by the person''s name';
  assert (select extra->>'seller' = 'ZZP Uma Vey' and seller_id = uma from ops_ticket_lines where ticket_id = s3 and line_no = 1), 'a line by Colibri spelling';

  -- ---- the store
  r := pos_post_sale(pg_temp.zz_sale('Shared (store)', array[null, 'ZZP Uma']), 'ZZP test'); s4 := (r->>'ticket_id')::uuid;
  assert (select seller = 'Unassigned' and seller_id is null from ops_tickets where ticket_id = s4), 'the store: ''Unassigned'', no link';
  assert (select extra->>'seller' = 'ZZP Uma Vey' and seller_id = uma from ops_ticket_lines where ticket_id = s4 and line_no = 2), 'a seller''s line on a store sale';
  assert (select receipt_text from ops_tickets where ticket_id = s4) like E'%\nSeller: Shared (store)\n%', 'the store''s receipt';
  r := pos_post_sale(pg_temp.zz_sale('unassigned', array[null]), 'ZZP test');
  assert (select seller = 'Unassigned' and seller_id is null from ops_tickets where ticket_id = (r->>'ticket_id')::uuid), 'the store by its Colibri name';

  -- ---- the refusals: the old sentences
  assert pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Olga', array[null]), 'ZZP test')) = current_setting('zz.no_off'),
         'a switched-off seller: the same sentence';
  assert pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Tenna', array['ZZP Olga']), 'ZZP test')) = current_setting('zz.no_line'),
         'a switched-off seller on a line: the same sentence';
  assert pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale(' ', array[null]), 'ZZP test')) = current_setting('zz.no_empty'),
         'no seller: the same sentence';
  assert pg_temp.zz_refusal(format('select pos_suspend(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Olga', array[null]) - 'payments', 'ZZP test')) = current_setting('zz.no_suspend'),
         'suspend with a switched-off seller: the same sentence';
  assert pg_temp.zz_refusal(format('select pos_rep_source(%L)', 'ZZP Olga')) = current_setting('zz.no_source'), 'pos_rep_source: the same sentence';
  assert pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP OLGA', array[null]), 'ZZP test'))
       = 'choose a seller: ZZP OLGA is not a current sales rep', 'a switched-off seller by Colibri spelling';
  assert pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Nora Desk', array[null]), 'ZZP test'))
       = 'choose a seller: ZZP Nora Desk is not a current sales rep', 'a person who does not sell';
  assert pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Nobody', array[null]), 'ZZP test'))
       = 'choose a seller: ZZP Nobody is not a current sales rep', 'a name that is no one';
  update board_users set sells = false where id = uma;
  assert pg_temp.zz_refusal(format('select pos_post_sale(%L::jsonb, %L)', pg_temp.zz_sale('ZZP Uma', array[null]), 'ZZP test'))
       = 'choose a seller: ZZP Uma is not a current sales rep', 'Sells taken off: refused';
  update board_users set sells = true where id = uma;
  assert (select count(*) from ops_pieces where serial like 'ZZP10.%' and state = 'in_stock') > 0
     and not exists (select 1 from ops_tickets t where t.seller in ('ZZP Olga Off', 'ZZP OLGA', 'ZZP Nora Desk')), 'a refused sale stores nothing';

  -- ---- pos_rep_source: the name to store
  assert pos_rep_source('ZZP Tenna') = 'ZZP Tenna Ito' and pos_rep_source('ZZP TENNA I.') = 'ZZP Tenna Ito'
     and pos_rep_source('Shared (store)') = 'Unassigned', 'pos_rep_source: the person''s name; the store ''Unassigned''';

  -- ---- a suspended sale and its lines
  r := pos_suspend(pg_temp.zz_sale('ZZP TENNA I.', array['ZZP Uma', 'Shared (store)', null]) - 'payments', 'ZZP test');
  d1 := (r->>'draft_id')::bigint;
  assert (select seller = 'ZZP Tenna Ito' and seller_id = tenna from pos_drafts where draft_id = d1), 'suspended: the person''s name and link';
  assert (select string_agg(line_no || '=' || coalesce(seller, '-') || '/' || coalesce(seller_id::text, '-'), ',' order by line_no)
            from pos_draft_lines where draft_id = d1) = format('1=ZZP Uma Vey/%s,2=Unassigned/-,3=-/-', uma), 'suspended lines: name and link; the store; none';
  r := (select e from jsonb_array_elements(pos_drafts_list('live')) e where (e->>'draft_id')::bigint = d1);
  assert r->>'seller' = 'ZZP Tenna' and r->'lines'->0->>'seller' = 'ZZP Uma' and r->'lines'->1->>'seller' = 'Shared (store)'
     and r->'lines'->2->'seller' = 'null'::jsonb, 'suspended sales: the labels: ' || r::text;
  -- the labels come from the link, not the stored name
  set local session_replication_role = replica;
  update pos_drafts set seller = 'ZZP not a name' where draft_id = d1;
  update pos_draft_lines set seller = 'ZZP not a name' where draft_id = d1 and line_no = 1;
  set local session_replication_role = origin;
  r := (select e from jsonb_array_elements(pos_drafts_list('live')) e where (e->>'draft_id')::bigint = d1);
  assert r->>'seller' = 'ZZP Tenna' and r->'lines'->0->>'seller' = 'ZZP Uma', 'suspended sales: the labels from the link: ' || r::text;
  r := (select e from jsonb_array_elements(pos_drafts_view('live', false)) e where (e->>'draft_id')::bigint = d1);
  assert r->>'seller' = 'ZZP Tenna' and r->'lines'->0->>'seller' = 'ZZP Uma' and r->'lines'->1->>'seller' = 'Shared (store)', 'pos_drafts_view: the same labels';
  set local session_replication_role = replica;
  update pos_drafts set seller = 'ZZP Tenna Ito' where draft_id = d1;
  update pos_draft_lines set seller = 'ZZP Uma Vey' where draft_id = d1 and line_no = 1;
  set local session_replication_role = origin;
  update board_users set crm_rep_label = 'ZZP Tenna New' where id = tenna;
  assert (select e->>'seller' from jsonb_array_elements(pos_drafts_list('live')) e where (e->>'draft_id')::bigint = d1) = 'ZZP Tenna New',
         'suspended sales: a new label shows at once';
  assert pos_receipt_text(s1) like E'%\nSeller: ZZP Tenna New\n%', 'a receipt printed again: the label of now';
  update board_users set crm_rep_label = 'ZZP Tenna' where id = tenna;

  -- ---- the ticket's detail: the label beside the name, no link
  r := pos_ticket_detail(s1);
  assert not (r->'ticket' ? 'seller_id') and not exists (select 1 from jsonb_array_elements(r->'lines') l where l ? 'seller_id'),
         'ticket detail: no seller_id on the ticket or a line';
  assert r->'ticket'->>'seller' = 'ZZP Tenna Ito' and r->'ticket'->>'seller_label' = 'ZZP Tenna', 'ticket detail: the name and the label';
  assert (select string_agg(coalesce(l->>'seller', '-') || '/' || coalesce(l->>'seller_label', '-'), ',' order by (l->>'line_no')::int)
            from jsonb_array_elements(r->'lines') l) = '-/-,ZZP Uma Vey/ZZP Uma,Unassigned/Shared (store),-/-', 'ticket detail: the lines'' labels';
  assert pos_ticket_detail(s4)->'ticket'->>'seller_label' = 'Shared (store)' and pos_ticket_detail(s0)->'ticket'->>'seller_label' = 'ZZP Tenna',
         'ticket detail: the store, and a ticket of the old till';

  -- ---- the ticket list and search: by label = by Colibri spelling = by name; the store by its names
  v := pos_ticket_list('{"seller":"ZZP Tenna"}')::text;
  assert (pos_ticket_list('{"seller":"ZZP Tenna"}')->>'count')::int = 5, 'list by label: the old till''s ticket and the four new ones: ' || v;
  assert pos_ticket_list('{"seller":"ZZP TENNA I."}')::text = v and pos_ticket_list('{"seller":"zzp tenna ito"}')::text = v
     and pos_ticket_list('{"seller":" zzp t. ito"}')::text = v, 'list by Colibri spelling, by name, by old spelling: the same';
  assert pos_ticket_find('{"seller":"ZZP Tenna"}', true)::text = pos_ticket_find('{"seller":"ZZP TENNA I."}', true)::text
     and (pos_ticket_find('{"seller":"ZZP Tenna"}', false)->>'count')::int = 5, 'search: the same';
  assert (select bool_and(e->>'seller_label' = 'ZZP Tenna') from jsonb_array_elements(pos_ticket_list('{"seller":"ZZP Tenna"}')->'rows') e)
     and (select bool_and(e->>'seller_label' = 'ZZP Tenna') from jsonb_array_elements(pos_ticket_find('{"seller":"ZZP Tenna"}', true)->'rows') e),
         'every row: the label';
  r := pos_ticket_list('{"seller":"Shared (store)"}');
  assert (select count(*) from jsonb_array_elements(r->'rows') e where (e->>'ticket_id')::uuid in (s0s, s4)) = 2
     and not exists (select 1 from jsonb_array_elements(r->'rows') e join ops_tickets t on t.ticket_id = (e->>'ticket_id')::uuid where t.seller_id is not null)
     and (select bool_and(e->>'seller_label' = 'Shared (store)') from jsonb_array_elements(r->'rows') e where (e->>'ticket_id')::uuid in (s0s, s4)),
         'list by the store: the tickets with no seller link: ' || r::text;
  assert pos_ticket_list('{"seller":"Unassigned"}')::text = r::text, 'the store by its Colibri name: the same';
  assert (pos_ticket_list('{"seller":"ZZP Nobody"}')->>'count')::int = 0, 'a name that is no one: no ticket';
  assert (pos_ticket_list('{"seller":"ZZP Uma"}')->>'count')::int = 0, 'by ticket seller, not line seller';
  assert (pos_ticket_list('{}')->>'count')::int >= 8, 'no filter: every ticket';

  -- ---- no old seller list in the till
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'pos\_%' and p.prosrc like '%crm_sales_reps%'),
         'no pos_ function reads crm_sales_reps';
  assert has_function_privilege('service_role', 'public.pos_seller_label(uuid, text)', 'execute')
     and not has_function_privilege('anon', 'public.pos_seller_label(uuid, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.pos_seller_label(uuid, text)', 'execute'), 'pos_seller_label: service_role only';
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open';
end $$;

-- ======================================================================================================
-- Part 3: the rollback (twice), the old till back; the migration (twice), the built till back
-- ======================================================================================================
:rollback_body
;
:rollback_body
;
do $$
begin
  assert to_regprocedure('public.pos_seller_label(uuid,text)') is null, 'rollback: pos_seller_label is gone';
  assert (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%crm_sales_reps%'
           and p.proname in ('pos_rep_source', 'pos_post_sale', 'pos_drafts_list', 'pos_drafts_view', 'pos_receipt_text')) = 5,
         'rollback: the till reads the old seller list again';
  assert pos_receipt_text(current_setting('zz.s0')::uuid) = current_setting('zz.rt_s0'), 'rollback: the old till prints the same receipt';
  assert pos_rep_source('ZZP Tenna') = 'ZZP TENNA I.', 'rollback: the old till stores the Colibri spelling';
  assert (select count(*) from lock_open_objects()) = 0, 'rollback: nothing open';
end $$;
:migration_body
;
:migration_body
;
do $$
begin
  assert pg_temp.zz_objects() = current_setting('zz.objects_built'), 'run again: the till''s functions are the built database''s';
end $$;
\set QUIET off
select 'pos_t10 ok' as result;
rollback;
