-- People, wave 5, slice 3b, step 1 (20261230_acc_w5_03b1_foundation.sql): the one list of sellers, picking a seller,
-- the links and names kept in step both ways, the line links, the months saved the old way, and the Sells tick.
-- Part 1 lays invented fixtures on the built database and checks the views, acc_seller_label, acc_seller_pick (by
-- label, by source name, by old spelling, the store, a former seller, Sells off, empty), the triggers both ways on
-- each kind of table (a link the writer sets brings the person's name; a name alone fills the link; the store or no
-- one leaves the name), the perf_seller_months trigger on a month saved the old way, and Access (Sells read, saved,
-- logged; a seller's label that is the store's refused; a sales rep name that is someone else's name, label or
-- seller list spelling refused, selling or not; a seller's own name allowed). Part 2 empties the links the backfill
-- fills, runs the migration twice and checks the backfill (lines and old months linked, no name changed), then runs
-- the rollback (twice) and checks that 5.3a's state is back.
-- Invented fixtures only: people and sellers 'ZZP ...', clients ZZP-*, tickets ZZP-T*, months in 2036. Nothing commits.
\set QUIET on
\set rollback_b1_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b1_foundation_rollback.sql`
-- 5.3b2 (the till) builds on this step and is undone before it, as production would (its rollback)
\set rollback_b2_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b2_till_rollback.sql`
-- and so does 5.3b3 (Performance), undone before 5.3b2
\set rollback_b3_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b3_perf_rollback.sql`
-- and so does 5.3b4 (the CRM), undone before 5.3b3
\set rollback_b4_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b4_crm_rollback.sql`
-- and so does 5.3b5 (Tasks and the seller list as a view), undone first
\set rollback_b5_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w5_03b5_tasks_list_rollback.sql`
\set b1_body `db/dev/make_paste.sh --body "$(ls db/migrations/20261230_acc_w5_03b1_foundation.sql db/migrations/archive/20261230_acc_w5_03b1_foundation.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
-- Follow-up 5.5 (20270101_ops_w5_05_freeze_copy.sql) renamed and froze the CRM's copy of the sales, which the older
-- steps and their rollback files still name (crm_transactions). Its rollback runs before theirs, and its migration
-- again after they are applied again (as production got them: db/dev/make_paste.sh --body), where the test applies them again.
\set rollback_55_body `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/ops_w5_05_freeze_copy_rollback.sql`
\set m55_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270101_ops_w5_05_freeze_copy.sql db/migrations/archive/20270101_ops_w5_05_freeze_copy.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
begin;
set local client_min_messages = warning;

create function pg_temp.zz_id(p text) returns uuid language sql as $$ select id from board_users where name = p $$;
-- a refusal's sentence, or 'no refusal'
create function pg_temp.zz_pick(p_who text, p_msg text) returns text language plpgsql as $$
begin
  return coalesce(acc_seller_pick(p_who, p_msg)::text, 'store');
exception when raise_exception then
  return 'refused: ' || sqlerrm;
end $$;
create function pg_temp.zz_save(p jsonb) returns text language plpgsql as $$
begin
  perform acc_save_person('ZZP Admin', p);
  return 'saved';
exception when raise_exception then
  return sqlerrm;
end $$;

-- ======================================================================================================
-- Part 1: the built database
-- ======================================================================================================
do $$
begin
  delete from crm_rep_aliases;
  delete from crm_sales_reps;
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  insert into board_users(name, signin_hash, active, crm_rep_label, sells, role, can_manage_access) values
    ('ZZP Admin',      'zzp3-hash-ad', true,  null,            false, null, true),
    -- a seller whose label and Colibri spelling differ from the name
    ('ZZP Sel One',    'zzp3-hash-1',  true,  'ZZP One L.',    true,  'Sales executive', false),
    -- a seller with no label: shown by the name
    ('ZZP Sel Two',    'zzp3-hash-2',  true,  null,            true,  'Sales executive', false),
    -- a former seller (switched off)
    ('ZZP Sel Former', 'zzp3-hash-f',  false, 'ZZP Former L.', true,  'Former sales executive', false),
    -- a label and a seller row, but no Sells tick
    ('ZZP NoSell',     'zzp3-hash-n',  true,  'ZZP NoSell L.', false, null, false);
  insert into crm_sales_reps(source_name, label, active) values
    ('ZZP One Colibri', 'ZZP One L.', true), ('ZZP Former Src', 'ZZP Former L.', false), ('ZZP NoSell Src', 'ZZP NoSell L.', true),
    ('Unassigned', 'Shared (store)', true);
  insert into crm_rep_aliases(alias, source_name) values ('zzp one old', 'ZZP One Colibri'), ('ZZP Store Old', 'Unassigned');
end $$;

do $$
declare
  one uuid := pg_temp.zz_id('ZZP Sel One'); two uuid := pg_temp.zz_id('ZZP Sel Two'); fo uuid := pg_temp.zz_id('ZZP Sel Former');
  ns uuid := pg_temp.zz_id('ZZP NoSell'); ad uuid := pg_temp.zz_id('ZZP Admin');
  m constant text := 'ZZP: choose a seller.';
  v_t uuid; v_j jsonb; n int; v_s text;
begin
  assert (select person_id from crm_sales_reps where source_name = 'ZZP One Colibri') = one, 'fixture: the seller row is One''s';

  -- ---- the one list of sellers
  assert (select string_agg(name || '|' || label || '|' || active, ',' order by name) from acc_sellers where name like 'ZZP%')
       = 'ZZP Sel Former|ZZP Former L.|false,ZZP Sel One|ZZP One L.|true,ZZP Sel Two|ZZP Sel Two|true', 'acc_sellers: the people who sell, label or name, active';
  assert (select person_id from acc_sellers where name = 'ZZP Sel One') = one, 'acc_sellers: the person';
  -- ---- every spelling
  assert (select string_agg(spelling || '=' || label, ',' order by spelling) from acc_seller_names where spelling like 'zzp%')
       = 'zzp admin=ZZP Admin,zzp former l.=ZZP Former L.,zzp former src=ZZP Former L.,zzp nosell=ZZP NoSell L.,zzp nosell l.=ZZP NoSell L.,zzp nosell src=ZZP NoSell L.,'
         'zzp one colibri=ZZP One L.,zzp one l.=ZZP One L.,zzp one old=ZZP One L.,zzp sel former=ZZP Former L.,zzp sel one=ZZP One L.,zzp sel two=ZZP Sel Two',
         'acc_seller_names: each spelling (every person''s own name and label, selling or not), lowercased and trimmed, with its label: '
         || (select string_agg(spelling || '=' || label, ',' order by spelling) from acc_seller_names where spelling like 'zzp%');
  assert (select person_id from acc_seller_names where spelling = 'zzp one old') = one
     and (select person_id from acc_seller_names where spelling = 'zzp former src') = fo, 'acc_seller_names: the person';
  assert not exists (select 1 from acc_seller_names where spelling in ('unassigned', 'shared (store)', 'zzp store old')), 'acc_seller_names: the store is no one';
  assert not exists (select 1 from acc_seller_names group by spelling having count(*) > 1), 'acc_seller_names: one row per spelling';
  assert not exists (select 1 from acc_seller_names x where x.person_id is distinct from acc_person_of(x.spelling, 'seller')
                       and not (acc_person_of(x.spelling, 'seller') is null
                                and exists (select 1 from board_users u where u.id = x.person_id and not u.sells and lower(btrim(u.crm_rep_label)) = x.spelling))),
         'acc_seller_names: as acc_person_of reads (and a non-seller''s own sales rep name)';
  -- a spelling two people answer to is no one, in the view as in acc_person_of
  insert into crm_sales_reps(source_name, label, active, person_id) values ('ZZP Twin 1', 'ZZP Twin', false, one), ('ZZP Twin 2', 'ZZP Twin', false, two);
  assert acc_person_of('ZZP Twin', 'seller') is null and not exists (select 1 from acc_seller_names where spelling = 'zzp twin')
     and (select person_id from acc_seller_names where spelling = 'zzp twin 2') = two, 'acc_seller_names: an ambiguous spelling is left out';
  delete from crm_sales_reps where source_name like 'ZZP Twin%';

  -- ---- the label of a link
  assert acc_seller_label(one) = 'ZZP One L.' and acc_seller_label(two) = 'ZZP Sel Two' and acc_seller_label(fo) = 'ZZP Former L.', 'acc_seller_label';
  assert acc_seller_label(null) is null and acc_seller_label(gen_random_uuid()) is null, 'acc_seller_label: no one';

  -- ---- picking a seller
  assert pg_temp.zz_pick('ZZP One L.', m) = one::text, 'pick: by label';
  assert pg_temp.zz_pick(' zzp one colibri ', m) = one::text, 'pick: by source name, any case and spaces';
  assert pg_temp.zz_pick('ZZP ONE OLD', m) = one::text, 'pick: by old spelling';
  assert pg_temp.zz_pick('ZZP Sel One', m) = one::text and pg_temp.zz_pick('ZZP Sel Two', m) = two::text, 'pick: by the person''s name';
  assert acc_seller_pick('ZZP One L.', m) = acc_seller_pick('ZZP One Colibri', m), 'pick: label and source name are one person';
  assert pg_temp.zz_pick('Unassigned', m) = 'store' and pg_temp.zz_pick(' shared (STORE) ', m) = 'store' and pg_temp.zz_pick('zzp store old', m) = 'store'
     and pg_temp.zz_pick('UNASSIGNED', m) = 'store', 'pick: the store is no one';
  assert acc_seller_pick('Shared (store)', m) is null, 'pick: the store, null';
  assert pg_temp.zz_pick('ZZP Former L.', m) = 'refused: ' || m and pg_temp.zz_pick('ZZP Former Src', m) = 'refused: ' || m, 'pick: a former seller is refused';
  assert pg_temp.zz_pick('ZZP NoSell L.', m) = 'refused: ' || m and pg_temp.zz_pick('ZZP NoSell', m) = 'refused: ' || m, 'pick: Sells off is refused';
  assert pg_temp.zz_pick('ZZP Admin', m) = 'refused: ' || m, 'pick: a person who does not sell is refused';
  assert pg_temp.zz_pick('', m) = 'refused: ' || m and pg_temp.zz_pick('   ', m) = 'refused: ' || m and pg_temp.zz_pick(null, m) = 'refused: ' || m, 'pick: empty is refused';
  assert pg_temp.zz_pick('ZZP Nobody', m) = 'refused: ' || m, 'pick: an unknown name is refused';
  assert pg_temp.zz_pick('ZZP Nobody', null) = 'refused: Choose a seller from the list.', 'pick: no sentence given: a plain one';
  begin
    perform acc_seller_pick('ZZP Nobody', m);
    raise exception 'zz: no refusal';
  exception when others then
    assert sqlstate = 'P0001' and sqlerrm = m, 'pick: refused as the other refusals are (P0001, the sentence as it is): ' || sqlstate;
  end;
  update board_users set sells = false where id = two;
  assert pg_temp.zz_pick('ZZP Sel Two', m) = 'refused: ' || m, 'pick: Sells taken off: refused';
  update board_users set sells = true where id = two;

  -- ---- the triggers: a link the writer sets brings the person's name; a name alone fills the link
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, seller_id, status, walk_in)
  values (1, 'delardi', 'ZZP-T1', date '2036-01-05', 'junk', one, 'posted', true) returning ticket_id into v_t;
  assert (select seller || '|' || seller_id from ops_tickets where ticket_id = v_t) = 'ZZP Sel One|' || one, 'ticket: a new row with a link: the name is the person''s';
  update ops_tickets set seller_id = two where ticket_id = v_t;
  assert (select seller || '|' || seller_id from ops_tickets where ticket_id = v_t) = 'ZZP Sel Two|' || two, 'ticket: the link changed: the name follows';
  update ops_tickets set seller = 'ZZP One L.' where ticket_id = v_t;
  assert (select seller || '|' || seller_id from ops_tickets where ticket_id = v_t) = 'ZZP One L.|' || one, 'ticket: the name alone written: the link follows, the name stays';
  update ops_tickets set note = 'zzp' where ticket_id = v_t;
  assert (select seller || '|' || seller_id from ops_tickets where ticket_id = v_t) = 'ZZP One L.|' || one, 'ticket: another change leaves both';
  update ops_tickets set seller_id = null where ticket_id = v_t;
  assert (select seller || '|' || coalesce(seller_id::text, '-') from ops_tickets where ticket_id = v_t) = 'ZZP One L.|-', 'ticket: the link set to no one: the name stays';
  update ops_tickets set seller = 'Shared (store)', seller_id = one where ticket_id = v_t;
  assert (select seller || '|' || seller_id from ops_tickets where ticket_id = v_t) = 'ZZP Sel One|' || one, 'ticket: name and link both written: the link wins';
  update ops_tickets set seller = 'ZZP One Colibri', seller_id = one where ticket_id = v_t;
  assert (select seller from ops_tickets where ticket_id = v_t) = 'ZZP One Colibri', 'ticket: a name that is already the person''s stays as written';
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, status, walk_in) values (1, 'delardi', 'ZZP-T2', date '2036-01-05', 'Unassigned', 'posted', true);
  assert (select seller || '|' || coalesce(seller_id::text, '-') from ops_tickets where ticket_no = 'ZZP-T2') = 'Unassigned|-', 'ticket: the store: no one, the name kept';
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, status, walk_in) values (1, 'delardi', 'ZZP-T3', date '2036-01-05', 'zzp one old', 'posted', true);
  assert (select seller || '|' || seller_id from ops_tickets where ticket_no = 'ZZP-T3') = 'zzp one old|' || one, 'ticket: a name alone on a new row: the link filled, as before';

  insert into pos_drafts(mode, seller, seller_id, created_by) values ('live', 'junk', two, 'ZZP d1');
  assert (select seller from pos_drafts where created_by = 'ZZP d1') = 'ZZP Sel Two', 'suspended sale: the name follows the link';
  insert into perf_seller_rules(pattern, seller, person_id) values ('ZZP-PAT', 'junk', one);
  assert (select seller from perf_seller_rules where pattern = 'ZZP-PAT') = 'ZZP Sel One', 'seller rule: the name follows the link';
  insert into perf_ticket_marks(ticket_id, seller, person_id, updated_by) values (v_t, null, two, 'ZZP test');
  assert (select seller from perf_ticket_marks where ticket_id = v_t) = 'ZZP Sel Two', 'ticket mark: an empty name takes the link''s person';
  insert into crm_clients(client_id, record_type, client_owner, assigned_owner) values ('ZZP-C1', 'client', 'ZZP One Colibri', 'Unassigned');
  assert (select client_owner_id = one and assigned_owner_id is null from crm_clients where client_id = 'ZZP-C1'), 'client: names fill the links';
  update crm_clients set assigned_owner_id = two where client_id = 'ZZP-C1';
  assert (select client_owner || '|' || assigned_owner || '|' || assigned_owner_id from crm_clients where client_id = 'ZZP-C1') = 'ZZP One Colibri|ZZP Sel Two|' || two,
         'client: one link changed: its name follows, the other pair untouched';
  insert into tsk_tasks(scope_id, title, created_by, owner, owner_id) values (1, 'ZZP task 1', 'ZZP test', 'junk', ns);
  assert (select owner from tsk_tasks where title = 'ZZP task 1') = 'ZZP NoSell', 'task: the owner''s name follows the link';
  update tsk_tasks set updated_at = timestamptz '2031-01-01 00:00+00' where title = 'ZZP task 1';
  update tsk_tasks set owner_id = ad where title = 'ZZP task 1';
  assert (select owner = 'ZZP Admin' and updated_at = timestamptz '2031-01-01 00:00+00' from tsk_tasks where title = 'ZZP task 1'), 'task: the trigger writes no "last changed" date';

  -- the month saved the old way (no share): the trigger fires for it now, from the name; the name stays
  insert into perf_seller_months(store_id, month, seller, plan_uzs) values (1, date '2036-01-01', 'ZZP One Colibri', 1000000);
  assert (select person_id from perf_seller_months where month = date '2036-01-01' and seller = 'ZZP One Colibri') = one, 'old month: a new row is linked from its name';
  update perf_seller_months set seller = 'ZZP Sel Two' where month = date '2036-01-01';
  assert (select person_id from perf_seller_months where month = date '2036-01-01') = two, 'old month: a changed name, a changed link';
  insert into perf_seller_months(store_id, month, seller, plan_uzs) values (1, date '2036-01-01', 'ZZP Nobody', 1000000);
  assert (select person_id from perf_seller_months where month = date '2036-01-01' and seller = 'ZZP Nobody') is null, 'old month: a name that is no one stays unlinked';

  -- the lines: no trigger (the till writes the link)
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, net, extra) values (v_t, 1, 'sale', 'Zz', 1, 1000, '{"seller":"ZZP One L."}');
  assert (select seller_id from ops_ticket_lines where ticket_id = v_t and line_no = 1) is null, 'ticket line: no trigger fills its link';
  update ops_ticket_lines set seller_id = two where ticket_id = v_t and line_no = 1;
  assert (select extra->>'seller' from ops_ticket_lines where ticket_id = v_t and line_no = 1) = 'ZZP One L.', 'ticket line: no trigger writes its name';
  -- the ticket's detail leaves both links out
  v_j := pos_ticket_detail(v_t);
  assert not ((v_j->'ticket') ? 'seller_id') and not ((v_j->'lines'->0) ? 'seller_id') and v_j->'lines'->0->>'seller' = 'ZZP One L.', 'ticket detail: the names, not the links: ' || v_j::text;

  -- ---- Access: Sells read, saved and logged
  assert (acc_person_json(one)->>'sells')::boolean and not (acc_person_json(ns)->>'sells')::boolean, 'Access: sells is read';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true));
  assert v_s = 'saved' and (select sells from board_users where id = ns), 'Access: Sells switched on';
  assert (select action || '|' || field || '|' || old_value || '|' || new_value from acc_log where person_id = ns order by log_id desc limit 1) = 'profile|sells|false|true',
         'Access: logged as the field sells';
  n := (select count(*) from acc_log where person_id = ns);
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true, 'role', null));
  assert v_s = 'saved' and (select count(*) from acc_log where person_id = ns) = n,
         'Access: the same value again: nothing logged';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', 'yes'));
  assert v_s = 'saved' and not (select sells from board_users where id = ns)
     and (select field || '|' || old_value || '|' || new_value from acc_log where person_id = ns order by log_id desc limit 1) = 'sells|true|false',
         'Access: only a real true is Sells';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'role', 'ZZP role'));
  assert v_s = 'saved' and not (select sells from board_users where id = ns), 'Access: Sells not sent: kept';
  -- a seller's label: not another seller's (switched on or off), not the store's
  update board_users set crm_rep_label = 'ZZP One L.' where id = ns;
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: a label another seller has: refused';
  assert not (select sells from board_users where id = ns), 'Access: ... and nothing saved';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true, 'rep', ' zzp former l. '));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: a former seller''s label: refused';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true, 'rep', 'ZZP Sel Two'));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: a seller''s name (no label): refused';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true, 'rep', 'shared (STORE)'));
  assert v_s = 'That sales rep name is the store''s. A seller needs a name of their own.', 'Access: the store''s label: refused';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true, 'rep', 'Unassigned'));
  assert v_s = 'That sales rep name is the store''s. A seller needs a name of their own.', 'Access: Unassigned: refused';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', two, 'rep', 'ZZP One L.'));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: a seller given another seller''s label: refused';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', false, 'rep', 'Shared (store)'));
  assert v_s = 'saved', 'Access: not selling, any label is the person''s own business';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ns, 'sells', true, 'rep', 'ZZP NoSell L.'));
  assert v_s = 'saved' and (select sells from board_users where id = ns), 'Access: a label of their own: saved';
  -- (ns has its own label again, so One's seller list row is One's)
  assert (select person_id from crm_sales_reps where source_name = 'ZZP One Colibri') = one, 'fixture: One''s row linked again';
  -- a seller's label is not another seller's Colibri spelling or old spelling (acc_seller_pick would read the other seller)
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', two, 'rep', ' zzp one COLIBRI'));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: another seller''s source name: refused';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', two, 'rep', 'ZZP One Old'));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: another seller''s old spelling: refused';
  -- nor another person's own name, when that person has a different label (their name would read the new one)
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', two, 'rep', 'zzp sel one'));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: another person''s name (they have a label): refused';
  assert (select crm_rep_label from board_users where id = two) is null and acc_person_of('ZZP Sel One', 'seller') = one, '... and nothing saved';
  -- not selling: a seller's label is still someone else's (it would unlink the seller's row of the seller list)
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', ad, 'rep', 'ZZP One L.'));
  assert v_s = 'Someone else already has that sales rep name.', 'Access: a non-seller given a seller''s label: refused';
  assert (select crm_rep_label from board_users where id = ad) is null
     and (select person_id from crm_sales_reps where source_name = 'ZZP One Colibri') = one, '... and the seller''s row stays linked';
  -- the person's own name as their label: theirs, saved
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', two, 'rep', 'ZZP Sel Two'));
  assert v_s = 'saved' and (select crm_rep_label from board_users where id = two) = 'ZZP Sel Two'
     and acc_person_of('ZZP Sel Two', 'seller') = two, 'Access: a seller''s own name as the label: saved';
  -- a person saved unchanged is never refused
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', one, 'sells', true, 'rep', 'ZZP One L.', 'role', 'Sales executive'));
  assert v_s = 'saved', 'Access: a seller saved unchanged: saved';
  -- a new person who sells
  v_j := acc_save_person('ZZP Admin', jsonb_build_object('name', 'ZZP Newcomer', 'sells', true, 'rep', 'ZZP New L.'), 'zzp3-hash-new', 'zzp-enc');
  assert (v_j->>'sells')::boolean and v_j->>'rep' = 'ZZP New L.' and (select string_agg(action || ':' || coalesce(field, '-'), ',' order by log_id) from acc_log where person_id = (v_j->>'person_id')::uuid)
       = 'add:role,profile:rep,profile:sells', 'Access: a new person who sells, logged';
  assert acc_seller_pick('ZZP New L.', m) = (v_j->>'person_id')::uuid and acc_seller_pick('ZZP Newcomer', m) = (v_j->>'person_id')::uuid,
         'Access: and can be picked at once, by label (not on the old seller list) or name';
  assert (select person_id from acc_seller_names where spelling = 'zzp new l.') = (v_j->>'person_id')::uuid, 'acc_seller_names: a label not on the old list';
  insert into ops_tickets(store_id, source, ticket_no, sold_at, seller, status, walk_in) values (1, 'delardi', 'ZZP-T4', date '2036-01-06', 'zzp new l.', 'posted', true);
  assert (select seller_id from ops_tickets where ticket_no = 'ZZP-T4') = (v_j->>'person_id')::uuid, 'and a ticket written with it is linked';
  -- the Sells tick taken away from a seller never on the old seller list: still known by name and label on past sales
  -- (acc_seller_names), but no longer a seller (acc_sellers, acc_seller_pick) and acc_person_of unchanged
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', v_j->>'person_id', 'sells', false));
  assert v_s = 'saved' and not (select sells from board_users where id = (v_j->>'person_id')::uuid), 'Access: Sells taken away';
  assert (select string_agg(spelling || '=' || label || '=' || (person_id = (v_j->>'person_id')::uuid), ',' order by spelling)
            from acc_seller_names where spelling in ('zzp newcomer', 'zzp new l.')) = 'zzp new l.=ZZP New L.=true,zzp newcomer=ZZP New L.=true',
         'acc_seller_names: a former seller with no old seller list row keeps their name and label: '
         || coalesce((select string_agg(spelling || '=' || label, ',' order by spelling) from acc_seller_names where spelling in ('zzp newcomer', 'zzp new l.')), 'none');
  assert not exists (select 1 from acc_sellers where person_id = (v_j->>'person_id')::uuid), 'acc_sellers: no longer a seller';
  assert pg_temp.zz_pick('ZZP New L.', m) = 'refused: ' || m and pg_temp.zz_pick('ZZP Newcomer', m) = 'refused: ' || m, 'acc_seller_pick: a former seller is refused';
  assert acc_person_of('ZZP New L.', 'seller') is null and acc_person_of('ZZP Newcomer', 'seller') = (v_j->>'person_id')::uuid,
         'acc_person_of: unchanged (a sales rep name reads only while the person sells; the name always)';
  assert not exists (select 1 from acc_seller_names group by spelling having count(*) > 1), 'acc_seller_names: one row per spelling';
  v_s := pg_temp.zz_save(jsonb_build_object('person_id', v_j->>'person_id', 'sells', true));
  assert v_s = 'saved' and (select person_id from acc_seller_names where spelling = 'zzp new l.') = (v_j->>'person_id')::uuid, 'Access: Sells given back';
  begin
    perform acc_save_person('ZZP Admin', jsonb_build_object('name', 'ZZP Newcomer 2', 'sells', true, 'rep', 'ZZP New L.'), 'zzp3-hash-new2', 'zzp-enc');
    raise exception 'zz: no refusal';
  exception when raise_exception then
    assert sqlerrm = 'Someone else already has that sales rep name.', sqlerrm;
  end;
  assert pg_temp.zz_id('ZZP Newcomer 2') is null, 'Access: a new person with a taken label: not added';

  -- ---- rights: service_role only
  assert has_function_privilege('service_role', 'public.acc_seller_pick(text,text)', 'execute') and has_function_privilege('service_role', 'public.acc_seller_label(uuid)', 'execute')
     and not has_function_privilege('anon', 'public.acc_seller_pick(text,text)', 'execute') and not has_function_privilege('authenticated', 'public.acc_seller_pick(text,text)', 'execute')
     and not has_function_privilege('public', 'public.acc_seller_pick(text,text)', 'execute') and not has_function_privilege('anon', 'public.acc_seller_label(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.acc_seller_label(uuid)', 'execute') and not has_function_privilege('public', 'public.acc_seller_label(uuid)', 'execute'),
         'the two functions: service_role only';
  assert has_table_privilege('service_role', 'public.acc_sellers', 'select') and has_table_privilege('service_role', 'public.acc_seller_names', 'select')
     and not has_table_privilege('anon', 'public.acc_sellers', 'select') and not has_table_privilege('authenticated', 'public.acc_sellers', 'select')
     and not has_table_privilege('anon', 'public.acc_seller_names', 'select') and not has_table_privilege('authenticated', 'public.acc_seller_names', 'select'),
         'the two views: service_role only';
  assert not exists (select 1 from lock_open_objects() o where o.name like 'acc\_%'), 'nothing of it is open to the outside roles';
end $$;

-- ======================================================================================================
-- Part 2: the backfill (the migration twice on rows it has to fill), then the rollback twice
-- ======================================================================================================
do $$
declare d bigint; pc uuid;
begin
  insert into ops_pieces(store_id, brand, serial, state) values (1, 'ZZP Brand', 'ZZP-S1', 'in_stock') returning piece_id into pc;
  insert into pos_drafts(mode, seller, created_by) values ('live', 'ZZP One Colibri', 'ZZP d2') returning draft_id into d;
  insert into pos_draft_lines(draft_id, line_no, piece_id, seller, mode) values (d, 1, pc, 'zzp one old', 'live');
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, net, extra)
  select ticket_id, 2, 'sale', 'Zz', 1, 1000, '{"seller":"ZZP Sel Two"}' from ops_tickets where ticket_no = 'ZZP-T1';
  insert into ops_ticket_lines(ticket_id, line_no, kind, item_name, qty, net, extra)
  select ticket_id, 3, 'sale', 'Zz', 1, 1000, '{"seller":"Shared (store)"}' from ops_tickets where ticket_no = 'ZZP-T1';
  -- the state 5.3a leaves: lines and old months with no link
  update ops_ticket_lines set seller_id = null where ticket_id = (select ticket_id from ops_tickets where ticket_no = 'ZZP-T1');
  set local session_replication_role = replica;
  update perf_seller_months set person_id = null where month = date '2036-01-01';
  set local session_replication_role = origin;
end $$;
select string_agg(month || ':' || seller || ':' || plan_uzs, ',' order by seller) as months_before from perf_seller_months where month = date '2036-01-01' \gset
select set_config('zz.months_before', :'months_before', true) as a \gset zz_
:b1_body
;
:b1_body
;
do $$
declare one uuid := pg_temp.zz_id('ZZP Sel One'); two uuid := pg_temp.zz_id('ZZP Sel Two');
begin
  assert (select string_agg(line_no || '=' || coalesce(seller_id::text, '-'), ',' order by line_no) from ops_ticket_lines
           where ticket_id = (select ticket_id from ops_tickets where ticket_no = 'ZZP-T1'))
       = format('1=%s,2=%s,3=-', one, two), 'backfill: each ticket line linked from its seller (the store: no one)';
  assert (select seller_id from pos_draft_lines where seller = 'zzp one old') = one, 'backfill: a suspended line linked from its seller';
  assert (select string_agg(seller || '=' || coalesce(person_id::text, '-'), ',' order by seller) from perf_seller_months where month = date '2036-01-01')
       = format('ZZP Nobody=-,ZZP Sel Two=%s', two), 'backfill: the months saved the old way linked from their names';
  assert (select string_agg(month || ':' || seller || ':' || plan_uzs, ',' order by seller) from perf_seller_months where month = date '2036-01-01')
       = current_setting('zz.months_before'), 'backfill: no name and no figure changed';
  assert (select count(*) from perf_seller_months where person_id is distinct from acc_person_of(seller, 'seller')) = 0, 'every month row: the person of its name';
end $$;
-- the rollback (twice), 5.3b5's, 5.3b4's, 5.3b3's and 5.3b2's first: 5.3a's state
-- follow-up 5.5 is undone first (see the top of this file)
:rollback_55_body
;
:rollback_b5_body
;
:rollback_b4_body
;
:rollback_b3_body
;
:rollback_b2_body
;
:rollback_b1_body
;
:rollback_b1_body
;
do $$
begin
  assert to_regclass('public.acc_sellers') is null and to_regclass('public.acc_seller_names') is null
     and to_regprocedure('public.acc_seller_pick(text,text)') is null and to_regprocedure('public.acc_seller_label(uuid)') is null, 'rollback: the views and functions are gone';
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and column_name = 'seller_id'
                      and table_name in ('ops_ticket_lines', 'pos_draft_lines')), 'rollback: the line links are gone';
  assert (select person_id from perf_seller_months where month = date '2036-01-01' and seller = 'ZZP Sel Two') is null, 'rollback: the old months unlinked again';
  assert not (acc_person_json(pg_temp.zz_id('ZZP Sel One')) ? 'sells'), 'rollback: Access as in 5.3a';
  assert exists (select 1 from pg_trigger where tgname = 'perf_seller_months_person_links' and tgqual is not null), 'rollback: the split''s trigger as in 5.3a';
  -- 5.3a's triggers: the name only (a link written alone brings no name)
  update ops_tickets set seller_id = pg_temp.zz_id('ZZP Sel Two') where ticket_no = 'ZZP-T2';
  assert (select seller from ops_tickets where ticket_no = 'ZZP-T2') = 'Unassigned', 'rollback: a link written alone leaves the name';
end $$;
\set QUIET off
select 'acc_t3 ok' as result;
rollback;
