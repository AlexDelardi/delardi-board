-- People, wave 5, slice 3b, step 3 (20261230_acc_w5_03b3_perf.sql): Performance reads and writes the person links.
-- Part 1 lays invented fixtures on the built database: sellers whose name, label and Colibri spelling differ, a former
-- seller, a split, an old-style month. Part 2 reads the incentive of a month written the way production is (each
-- seller's name is their Colibri spelling, pre-check P4) with the new functions, then with the functions of before the
-- step (its rollback), then with the step applied again: the figures are the same, only the names shown are labels.
-- Part 3 checks the person links: one person with tickets under two spellings (the Colibri spelling, and the person's
-- name the till stores since 5.3b2) is one line of the estimate; an old-style month is the person's in My performance;
-- a payout saved by label lands on the person's row; a ticket correction by label stores the person; the earlier
-- sellers list a former seller once, by label; a seller rule shows the label and is on the list while the person sells
-- and is switched on; a split saved again for a person whose row was saved under another name keeps one row; a person
-- known only by their sales rep name who lost the Sells tick keeps their correction (saved again by label) and payout.
-- Invented fixtures only: people and sellers 'ZZP ...', clients none, tickets ZZP7-*, months in 2037 and 2038.
-- Nothing commits.
\set QUIET on
\set rollback_b3_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b3_perf_rollback.sql`
\set b3_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b3_perf.sql db/migrations/archive/20261230_acc_w5_03b3_perf.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

create function pg_temp.zz_id(p text) returns uuid language sql as $$ select id from board_users where name = p $$;
-- one ticket with one sale line
create function pg_temp.zz_ticket(p_no text, p_day date, p_seller text, p_net numeric, p_units int default 1, p_note text default null)
returns uuid language plpgsql as $$
declare t uuid;
begin
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, seller, note) values (1, 'colibri', p_no, p_day, 'posted', p_seller, p_note)
    returning ticket_id into t;
  for i in 1..p_units loop
    insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, price_current, net, brand_raw)
    values (t, i, 'sale', 'Zz', 1, p_net / p_units, p_net / p_units, 'Zz Brand');
  end loop;
  return t;
end $$;
-- the figures of a month's estimate, one line per seller as "seller: net tickets plan commission programmes total paid"
create function pg_temp.zz_figures(p_month date, p_key text) returns text language sql as $$
  select string_agg(format('%s: %s %s %s %s %s %s %s', case p_key when 'person' then coalesce(x->>'person_id', x->>'seller') else x->>'seller' end,
                           x->>'net', x->>'tickets', coalesce(x->>'plan', '-'), x->>'commission', x->>'programmes_total', x->>'total', coalesce(x->>'paid', '-')),
                    ' | ' order by x->>'net', x->>'seller')
    from jsonb_array_elements(perf_incentive(p_month)->'sellers') x
$$;

-- ======================================================================================================
-- Part 1: fixtures
-- ======================================================================================================
do $$
declare ed uuid; ann uuid; bee uuid; cee uuid; dee uuid;
begin
  insert into board_users(name, signin_hash, active, can_view_performance, can_edit_performance, can_view_my_performance) values
    ('ZZP Editor', 'zzp7-hash-ed', true, true, true, true) returning id into ed;
  -- Ann and Bee: named by their Colibri spelling, as every switched-on seller is in production; shown by label
  insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_view_my_performance) values
    ('ZZP Ann', 'zzp7-hash-a', true, true, 'ZZP Ann L.', true) returning id into ann;
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP Bee', 'zzp7-hash-b', true, true, 'ZZP Bee L.') returning id into bee;
  -- Cee: a name, a label and a Colibri spelling that all differ
  insert into board_users(name, signin_hash, active, sells, crm_rep_label, can_view_my_performance) values
    ('ZZP Cee Person', 'zzp7-hash-c', true, true, 'ZZP Cee', true) returning id into cee;
  -- Dee: a former seller (Sells, switched off)
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP Dee Person', 'zzp7-hash-d', false, true, 'ZZP Dee') returning id into dee;
  insert into crm_sales_reps(source_name, label, active) values
    ('ZZP Ann', 'ZZP Ann L.', true), ('ZZP Bee', 'ZZP Bee L.', true), ('ZZP Cee Colibri', 'ZZP Cee', true), ('ZZP Dee Colibri', 'ZZP Dee', false);
  assert (select count(*) from crm_sales_reps where source_name like 'ZZP %' and person_id is not null) = 4, 'the seller list rows are linked';
  insert into perf_schemes(valid_from, name, rules) values ('2037-01-01', 'ZZP scheme', '{"bands":[{"from":0.5,"rate":0.01},{"from":1,"rate":0.02}],
    "guardrail":[{"from":0,"factor":1}], "person_cap":5000000,
    "programmes":[{"key":"two_piece","label":"Two-piece ticket","pays":100000,"max":5,"rule":{"kind":"multi_item"}}]}');
end $$;

-- ======================================================================================================
-- Part 2: the incentive of a production-like month, with the new functions, the old ones, and the new ones again
-- ======================================================================================================
do $$
declare d jsonb;
begin
  -- March 2037: Ann and Bee, tickets under their Colibri spelling (= their name), a store sale, a split and a payout
  perform pg_temp.zz_ticket('ZZP7-M1', '2037-03-03', 'ZZP Ann', 30000000, 2);
  perform pg_temp.zz_ticket('ZZP7-M2', '2037-03-04', 'ZZP Ann', 20000000);
  perform pg_temp.zz_ticket('ZZP7-M3', '2037-03-05', 'ZZP Bee', 45000000, 2);
  perform pg_temp.zz_ticket('ZZP7-M4', '2037-03-06', 'Unassigned', 5000000);
  d := perf_save_month(jsonb_build_object('month', '2037-03-01', 'plan_uzs', 100000000, 'sellers', jsonb_build_array(
         jsonb_build_object('person_id', pg_temp.zz_id('ZZP Ann'), 'share_pct', 60), jsonb_build_object('person_id', pg_temp.zz_id('ZZP Bee'), 'share_pct', 40))), 'ZZP Editor');
  d := perf_save_payout('{"month":"2037-03-01","seller":"ZZP Bee L.","paid_uzs":300000}', 'ZZP Editor');
  assert (select string_agg(seller, ',' order by pos) from perf_seller_months where month = '2037-03-01') = 'ZZP Ann,ZZP Bee', 'the split rows carry the person''s name';
end $$;
select pg_temp.zz_figures('2037-03-01', 'person') as fig_new, perf_incentive('2037-03-01')->'total' as total_new,
       perf_incentive('2037-03-01')->'store' as store_new, pg_temp.zz_figures('2037-03-01', 'seller') as names_new \gset
:rollback_b3_body
;
-- the functions of before the step: a line per name the tickets carry (here, the person's name); the person link as
-- it stood (only the split rows carry one)
select replace(replace(pg_temp.zz_figures('2037-03-01', 'seller'), 'ZZP Ann:', pg_temp.zz_id('ZZP Ann')::text || ':'), 'ZZP Bee:', pg_temp.zz_id('ZZP Bee')::text || ':') as fig_old,
       perf_incentive('2037-03-01')->'total' as total_old, perf_incentive('2037-03-01')->'store' as store_old \gset
:b3_body
;
select pg_temp.zz_figures('2037-03-01', 'person') as fig_again \gset
select set_config('zz.fig_new', :'fig_new', true) as a, set_config('zz.fig_old', :'fig_old', true) as b, set_config('zz.fig_again', :'fig_again', true) as c,
       set_config('zz.total_new', :'total_new', true) as d, set_config('zz.total_old', :'total_old', true) as e,
       set_config('zz.store_new', :'store_new', true) as f, set_config('zz.store_old', :'store_old', true) as g,
       set_config('zz.names_new', :'names_new', true) as h \gset zz_
do $$
begin
  assert current_setting('zz.fig_new') = current_setting('zz.fig_old'),
         format(E'every seller''s figures are the same before and after the step:\n%s\nand before\n%s', current_setting('zz.fig_new'), current_setting('zz.fig_old'));
  assert current_setting('zz.total_new')::jsonb = current_setting('zz.total_old')::jsonb
     and current_setting('zz.store_new')::jsonb = current_setting('zz.store_old')::jsonb,
         format('the totals and the store are the same: %s %s and before %s %s', current_setting('zz.total_new'), current_setting('zz.store_new'),
                current_setting('zz.total_old'), current_setting('zz.store_old'));
  assert current_setting('zz.fig_again') = current_setting('zz.fig_new'), 'the step applied again gives the same figures';
  assert current_setting('zz.names_new') like '%ZZP Ann L.:%' and current_setting('zz.names_new') like '%ZZP Bee L.:%'
     and current_setting('zz.names_new') like '%Unassigned:%' and current_setting('zz.names_new') not like '%ZZP Ann:%',
         'the sellers are shown by label, the store by its stored name: ' || current_setting('zz.names_new');
  assert (current_setting('zz.total_new')::jsonb->>'paid')::numeric = 300000, 'the payout saved by label is in the totals';
end $$;

-- ======================================================================================================
-- Part 3: the person links
-- ======================================================================================================
do $$
declare
  ann uuid := pg_temp.zz_id('ZZP Ann'); cee uuid := pg_temp.zz_id('ZZP Cee Person'); dee uuid := pg_temp.zz_id('ZZP Dee Person');
  d jsonb; x jsonb; t uuid; n int; e text;
begin
  -- ---- one person, two spellings, one line
  -- April 2037: Cee's tickets carry the Colibri spelling (loaded from Colibri) and the person's name (the till since
  -- 5.3b2); both are linked to Cee
  perform pg_temp.zz_ticket('ZZP7-C1', '2037-04-02', 'ZZP Cee Colibri', 10000000, 2);
  t := pg_temp.zz_ticket('ZZP7-C2', '2037-04-03', 'ZZP Cee Person', 15000000);
  perform pg_temp.zz_ticket('ZZP7-C3', '2037-04-04', 'ZZP Ann', 8000000);
  assert (select count(*) from ops_tickets where ticket_no like 'ZZP7-C%' and seller like 'ZZP Cee%' and seller_id = cee) = 2, 'both spellings are linked to the person';
  d := perf_incentive('2037-04-01');
  assert (select count(*) from jsonb_array_elements(d->'sellers') v where (v->>'person_id')::uuid = cee) = 1, 'one line for the person: ' || (d->'sellers')::text;
  select v into x from jsonb_array_elements(d->'sellers') v where (v->>'person_id')::uuid = cee;
  assert x->>'seller' = 'ZZP Cee' and (x->>'net')::numeric = 25000000 and (x->>'tickets')::int = 2 and not (x->>'in_split')::boolean
     and (x->'programmes'->0->>'auto')::int = 1, 'the line holds both tickets, under the label: ' || x::text;
  assert (select count(*) from jsonb_array_elements(d->'sellers') v where v->>'seller' like 'ZZP Cee%') = 1, 'no line under either spelling';
  -- the Month ticket list shows the label for both
  assert (select count(*) from jsonb_array_elements(perf_month('2037-04-01')->'tickets') v where v->>'seller' = 'ZZP Cee') = 2, 'the ticket list shows the label';
  assert (select count(*) from perf_tickets('2037-04-01', '2037-05-01') where seller_id = cee) = 2, 'perf_tickets answers the link';

  -- ---- an old-style month (typed plan, no share), saved under the Colibri spelling, is the person's in My performance
  insert into perf_months(store_id, month, plan_uzs, updated_by) values (1, '2037-04-01', 50000000, 'ZZP Editor');
  insert into perf_seller_months(store_id, month, seller, plan_uzs) values (1, '2037-04-01', 'ZZP Cee Colibri', 40000000), (1, '2037-04-01', 'ZZP Ann', 10000000);
  assert (select person_id from perf_seller_months where month = '2037-04-01' and seller = 'ZZP Cee Colibri') = cee, 'the old-style row is linked';
  d := perf_my('ZZP Cee Person', '2037-04-01');
  assert d->>'state' = 'ok' and d->>'name' = 'ZZP Cee' and (d->>'target_uzs')::numeric = 40000000 and (d->>'sold_uzs')::numeric = 25000000
     and d->'months' @> '["2037-04-01"]'::jsonb, 'My performance reads the old month by the person, with both spellings sold: ' || d::text;
  assert position('10000000' in d::text) = 0, 'and nothing of anybody else';
  x := (select v from jsonb_array_elements(perf_month('2037-04-01')->'inputs'->'sellers') v where (v->>'person_id')::uuid = cee);
  assert x->>'name' = 'ZZP Cee' and x->>'seller' = 'ZZP Cee Colibri' and (x->>'share_derived')::boolean, 'the split shows the old row under the label: ' || x::text;

  -- ---- a payout saved by label lands on the person's row, whatever name it was saved under
  perform perf_save_payout('{"month":"2037-04-01","seller":"ZZP Cee","paid_uzs":123000,"programme_counts":{"two_piece":2}}', 'ZZP Editor');
  assert (select paid_uzs = 123000 and programme_counts = '{"two_piece":2}'::jsonb from perf_seller_months where month = '2037-04-01' and person_id = cee),
         'the payout is on the person''s row';
  assert (select paid_uzs from perf_seller_months where month = '2037-04-01' and seller = 'ZZP Ann') is null, 'no other row took it';
  assert (select ref from perf_input_log where what = 'payout' and actor = 'ZZP Editor' order by log_id desc limit 1) = '2037-04-01 ZZP Cee Colibri', 'logged under the row';
  -- the Colibri spelling an older page would send finds the same row
  perform perf_save_payout('{"month":"2037-04-01","seller":"ZZP Cee Colibri","paid_uzs":124000}', 'ZZP Editor');
  assert (select paid_uzs from perf_seller_months where month = '2037-04-01' and person_id = cee) = 124000, 'by the Colibri spelling too';
  begin perform perf_save_payout('{"month":"2037-04-01","seller":"ZZP Bee L.","paid_uzs":1}', 'ZZP Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'That person is not in this month''s target split. Add them on the Inputs screen first.', 'a seller with no row this month: ' || coalesce(e, 'no error');

  -- ---- a split saved for the person keeps their one row (keyed by person, not by name)
  d := perf_save_month(jsonb_build_object('month', '2037-04-01', 'plan_uzs', 50000000, 'sellers', jsonb_build_array(
         jsonb_build_object('person_id', cee, 'share_pct', 80), jsonb_build_object('person_id', ann, 'share_pct', 20))), 'ZZP Editor');
  assert (select count(*) from perf_seller_months where month = '2037-04-01') = 2 and (select count(*) from perf_seller_months where month = '2037-04-01' and person_id = cee) = 1,
         'one row for the person after the split: ' || (select string_agg(seller || '/' || coalesce(person_id::text, '-'), ',') from perf_seller_months where month = '2037-04-01');
  assert (select seller = 'ZZP Cee Colibri' and share_pct = 80 and plan_uzs = 40000000 and paid_uzs = 124000 and programme_counts = '{"two_piece":2}'::jsonb
            from perf_seller_months where month = '2037-04-01' and person_id = cee), 'the row keeps its name, counts and "Paid", and takes the share';
  d := perf_save_month(jsonb_build_object('month', '2037-04-01', 'plan_uzs', 60000000, 'sellers', jsonb_build_array(
         jsonb_build_object('person_id', cee, 'share_pct', 70), jsonb_build_object('person_id', ann, 'share_pct', 30))), 'ZZP Editor');
  assert (select count(*) from perf_seller_months where month = '2037-04-01') = 2 and (select plan_uzs from perf_seller_months where month = '2037-04-01' and person_id = cee) = 42000000,
         'saved again: still one row each';
  begin
    perform perf_save_month(jsonb_build_object('month', '2037-04-01', 'plan_uzs', 60000000, 'sellers', jsonb_build_array(
              jsonb_build_object('person_id', cee, 'share_pct', 50), jsonb_build_object('person_id', cee, 'share_pct', 50))), 'ZZP Editor');
    e := null;
  exception when raise_exception then e := sqlerrm; end;
  assert e = 'A person can be in the split only once.', 'the same person twice: ' || coalesce(e, 'no error');
  -- a new row is made under the person's name
  d := perf_save_month(jsonb_build_object('month', '2037-05-01', 'plan_uzs', 10000000, 'sellers', jsonb_build_array(jsonb_build_object('person_id', cee, 'share_pct', 100))), 'ZZP Editor');
  assert (select string_agg(seller, ',') from perf_seller_months where month = '2037-05-01' and person_id = cee) = 'ZZP Cee Person', 'a new row carries the person''s name';
  -- a former seller is not on the list for a new row
  begin
    perform perf_save_month(jsonb_build_object('month', '2037-06-01', 'plan_uzs', 10000000, 'sellers', jsonb_build_array(jsonb_build_object('person_id', dee, 'share_pct', 100))), 'ZZP Editor');
    e := null;
  exception when raise_exception then e := sqlerrm; end;
  assert e = 'That person is not on the list of salespeople.', 'a former seller gets no new row: ' || coalesce(e, 'no error');

  -- ---- a correction by label stores the person (link and name)
  perform perf_mark_ticket(t, '{"seller":"ZZP Ann L."}', 'ZZP Editor');
  assert (select person_id = ann and seller = 'ZZP Ann' from perf_ticket_marks where ticket_id = t), 'the correction stores the person';
  assert (select seller from perf_tickets('2037-04-01', '2037-05-01') where ticket_id = t) = 'ZZP Ann L.', 'the ticket shows the label';
  assert (select v->'mark'->>'seller' from jsonb_array_elements(perf_month('2037-04-01')->'tickets') v where (v->>'ticket_id')::uuid = t) = 'ZZP Ann L.',
         'the correction is shown by label, as the seller list offers it';
  -- a former seller by label too
  perform perf_mark_ticket(t, '{"seller":"ZZP Dee"}', 'ZZP Editor');
  assert (select person_id = dee and seller = 'ZZP Dee Person' from perf_ticket_marks where ticket_id = t), 'a former seller, stored as the person';
  perform perf_mark_ticket(t, '{}', 'ZZP Editor');

  -- ---- the earlier sellers: a former seller once, by label, whatever spelling the tickets carry
  perform pg_temp.zz_ticket('ZZP7-D1', ((now() at time zone 'Asia/Tashkent')::date - 30), 'ZZP Dee Colibri', 1000000);
  perform pg_temp.zz_ticket('ZZP7-D2', ((now() at time zone 'Asia/Tashkent')::date - 40), 'ZZP Dee Person', 1000000);
  d := perf_earlier_sellers();
  assert (select jsonb_agg(v) from jsonb_array_elements(d) v where v->>'seller' like 'ZZP%') = '[{"seller":"ZZP Dee","name":"ZZP Dee"}]'::jsonb,
         'the former seller once, by label: ' || d::text;
  assert not exists (select 1 from jsonb_array_elements(d) v where v->>'seller' in ('ZZP Ann L.', 'ZZP Cee', 'ZZP Dee Colibri', 'ZZP Dee Person')),
         'no switched-on seller, no spelling';

  -- ---- a seller rule: shown by label; on the list while the person sells and is switched on
  d := perf_rule_add(jsonb_build_object('kind', 'seller', 'pattern', 'zzp7 rule words', 'person_id', cee), 'ZZP Editor');
  assert (select person_id = cee and seller = 'ZZP Cee Person' from perf_seller_rules where pattern = 'zzp7 rule words'), 'the rule stores the person';
  x := (select v from jsonb_array_elements(d->'seller') v where v->>'pattern' = 'zzp7 rule words');
  assert x->>'seller_name' = 'ZZP Cee' and (x->>'on_list')::boolean, 'the rule shows the label, on the list: ' || x::text;
  t := pg_temp.zz_ticket('ZZP7-R1', '2037-04-20', 'ZZP Ann', 2000000, 1, 'gift: ZZP7 RULE WORDS');
  assert (select seller = 'ZZP Cee' and seller_id = cee from perf_tickets('2037-04-01', '2037-05-01') where ticket_id = t), 'the rule gives the sale to the person';
  begin perform perf_rule_add(jsonb_build_object('kind', 'seller', 'pattern', 'zzp7 more words', 'person_id', dee), 'ZZP Editor'); e := null;
  exception when raise_exception then e := sqlerrm; end;
  assert e = 'Choose the person from the list.', 'a former seller cannot be named in a new rule: ' || coalesce(e, 'no error');
  update board_users set sells = false where id = cee;
  x := (select v from jsonb_array_elements(perf_rules('ZZP Editor')->'seller') v where v->>'pattern' = 'zzp7 rule words');
  assert x->>'seller_name' = 'ZZP Cee' and not (x->>'on_list')::boolean, 'Sells off: off the list, still by label: ' || x::text;
  update board_users set sells = true, active = false where id = cee;
  x := (select v from jsonb_array_elements(perf_rules('ZZP Editor')->'seller') v where v->>'pattern' = 'zzp7 rule words');
  assert not (x->>'on_list')::boolean, 'switched off: off the list';
  update board_users set active = true where id = cee;
  x := (select v from jsonb_array_elements(perf_rules('ZZP Editor')->'seller') v where v->>'pattern' = 'zzp7 rule words');
  assert (x->>'on_list')::boolean, 'back on: on the list';

  -- ---- the list of sellers: by label, the switched-on sellers only
  d := perf_sellers();
  assert (select jsonb_agg(v->>'seller' order by v->>'seller') from jsonb_array_elements(d) v where v->>'seller' like 'ZZP%') = '["ZZP Ann L.","ZZP Bee L.","ZZP Cee"]'::jsonb
     and (select v->>'name' from jsonb_array_elements(d) v where (v->>'person_id')::uuid = cee) = 'ZZP Cee Person', 'the list: label as seller, name kept: ' || d::text;
  assert not exists (select 1 from jsonb_array_elements(d) v where v->>'name' = 'ZZP Editor'), 'a person who does not sell is not on it';

  -- ---- a person known only by their sales rep name (not on the old seller list) who then loses the Sells tick: the
  -- correction linked to them can be saved again as the page sends it back (by label), and a payout by label finds
  -- their row
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP Fay Person', 'zzp7-hash-f', true, true, 'ZZP Fay');
  d := perf_save_month(jsonb_build_object('month', '2037-07-01', 'plan_uzs', 10000000, 'sellers', jsonb_build_array(
         jsonb_build_object('person_id', pg_temp.zz_id('ZZP Fay Person'), 'share_pct', 100))), 'ZZP Editor');
  t := pg_temp.zz_ticket('ZZP7-F1', '2037-07-02', 'ZZP Ann', 3000000);
  perform perf_mark_ticket(t, '{"seller":"ZZP Fay","basis":"retail"}', 'ZZP Editor');
  assert (select person_id = pg_temp.zz_id('ZZP Fay Person') and seller = 'ZZP Fay Person' from perf_ticket_marks where ticket_id = t), 'linked by label';
  update board_users set sells = false where name = 'ZZP Fay Person';
  assert acc_person_of('ZZP Fay', 'seller') is null, 'the label no longer reads as anyone';
  x := (select v->'mark' from jsonb_array_elements(perf_month('2037-07-01')->'tickets') v where (v->>'ticket_id')::uuid = t);
  assert x->>'seller' = 'ZZP Fay', 'the page shows the correction by label: ' || x::text;
  perform perf_mark_ticket(t, jsonb_build_object('seller', x->>'seller', 'basis', 'retail', 'note', 'zzp7 note only'), 'ZZP Editor');
  assert (select person_id = pg_temp.zz_id('ZZP Fay Person') and seller = 'ZZP Fay Person' and note = 'zzp7 note only' from perf_ticket_marks where ticket_id = t),
         'a note-only save keeps the link and the stored name';
  perform perf_mark_ticket(t, '{"seller":"  zzp fay ","basis":"retail","note":"zzp7 note again"}', 'ZZP Editor');
  assert (select person_id = pg_temp.zz_id('ZZP Fay Person') and seller = 'ZZP Fay Person' and note = 'zzp7 note again' from perf_ticket_marks where ticket_id = t),
         'the label in another case, with spaces';
  begin perform perf_mark_ticket(t, '{"seller":"ZZP Nobody At All"}', 'ZZP Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Choose the seller from the list.', 'any other name is still refused: ' || coalesce(e, 'no error');
  t := pg_temp.zz_ticket('ZZP7-F2', '2037-07-03', 'ZZP Ann', 3000000);
  begin perform perf_mark_ticket(t, '{"seller":"ZZP Fay"}', 'ZZP Editor'); e := null; exception when raise_exception then e := sqlerrm; end;
  assert e = 'Choose the seller from the list.', 'nor can the label be put on another ticket: ' || coalesce(e, 'no error');
  perform perf_save_payout('{"month":"2037-07-01","seller":"ZZP Fay","paid_uzs":55000}', 'ZZP Editor');
  assert (select paid_uzs from perf_seller_months where month = '2037-07-01' and person_id = pg_temp.zz_id('ZZP Fay Person')) = 55000,
         'a payout by label lands on the row of the person who lost the Sells tick';
  perform perf_save_payout('{"month":"2037-07-01","seller":" zzp FAY","paid_uzs":56000}', 'ZZP Editor');
  assert (select paid_uzs from perf_seller_months where month = '2037-07-01' and person_id = pg_temp.zz_id('ZZP Fay Person')) = 56000, 'in another case too';

  -- ---- no Performance function reads the old seller list
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'perf\_%'
     and (p.prosrc like '%crm_sales_reps%' or p.prosrc like '%crm_rep_aliases%');
  assert n = 0, n || ' Performance function(s) read the old seller list';
end $$;
\set QUIET off
select 'perf_t7 ok' as result;
rollback;
