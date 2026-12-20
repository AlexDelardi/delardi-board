-- People, wave 5, slice 3b, step 4 (20261230_acc_w5_03b4_crm.sql): the CRM reads and writes the person links.
-- The owner in crm_queue (owner_id, owner_kind, historic_owner_label, owner_label from the person); the owner writers
-- (crm_assign_owner, crm_client_add) by label and by Colibri spelling; the cockpit, the insights, the attention list,
-- the merge and the export; the seller of a sale as a person (crm_sale_facts.advisor_id) and the count of sales people
-- seen. Invented fixtures only: people 'ZZP ...', labels 'Zz ...', clients ZZQ-*, tickets ZZQ-T*, days in 2037.
-- Everything is rolled back.
\set QUIET on
set client_min_messages = warning;
begin;
\ir fixtures/frozen_history.sql

-- the owner label as it was read before this step (the seller list's label of the effective owner's name), for the
-- comparison at the end
create function pg_temp.zz_old_label(p_client text) returns text language sql as $$
  select (select r.label from crm_sales_reps r where r.source_name = coalesce(c.assigned_owner, c.client_owner) limit 1)
    from crm_clients c where c.client_id = p_client
$$;
create function pg_temp.zz_id(p_name text) returns uuid language sql as $$
  select id from board_users where name = p_name
$$;

do $$
declare
  ann uuid; bob uuid; cat uuid; d jsonb; x jsonb; v_t uuid; v_id text; v_err text; n int;
begin
  insert into ops_stores(store_id, code, name) select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  -- three sellers, each named by their Colibri spelling (as every seller is in production, pre-check P4) and shown by
  -- a label; the store's row; one old spelling of Ann
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values
    ('ZZP Ann Src', 'zzp-hash-q-1', true, true, 'Zz Ann'), ('ZZP Bob Src', 'zzp-hash-q-2', true, true, 'Zz Bob'),
    ('ZZP Cat Src', 'zzp-hash-q-3', true, true, 'Zz Cat');
  ann := pg_temp.zz_id('ZZP Ann Src'); bob := pg_temp.zz_id('ZZP Bob Src'); cat := pg_temp.zz_id('ZZP Cat Src');
  insert into crm_sales_reps(source_name, label, active) values
    ('ZZP Ann Src', 'Zz Ann', true), ('ZZP Bob Src', 'Zz Bob', true), ('ZZP Cat Src', 'Zz Cat', true), ('Unassigned', 'Shared (store)', true);
  insert into crm_rep_aliases(alias, source_name) values ('ZZP Ann Old', 'ZZP Ann Src');
  assert (select count(*) from crm_sales_reps where source_name like 'ZZP%' and person_id is not null) = 3, 'fixtures: the three sellers are linked';

  insert into crm_clients(client_id, record_type, name_confirmed, client_owner, purchase_occasions, lifetime_spend_uzs, lifecycle_status) values
    ('ZZQ-1', 'client', 'Zz Qone',   'ZZP Ann Src',    1, 1000, 'Active'),
    ('ZZQ-2', 'client', 'Zz Qtwo',   'ZZP Cat Src',    1, 2000, 'Active'),
    ('ZZQ-3', 'client', 'Zz Qthree', 'ZZP Bob Src',    1, 3000, 'Active'),
    ('ZZQ-4', 'client', 'Zz Qfour',  null,             1, 4000, 'Active'),
    ('ZZQ-5', 'client', 'Zz Qfive',  'ZZP Bob Src',    1, 5000, 'At risk'),
    ('ZZQ-6', 'client', 'Zz Qsix',   'ZZP Ann Src',    1, 6000, 'Lapsed'),
    ('ZZQ-7', 'client', 'Zz Qseven', 'Zz Nobody Src',  1, 7000, 'Active'),
    ('ZZQ-8', 'client', 'Zz Qeight', 'Unassigned',     1, 8000, 'Active');

  -- ---- crm_queue: the owner from the person
  assert (select owner_id = ann and owner_kind = 'named' and owner_label = 'Zz Ann' and historic_owner_label = 'Zz Ann' from crm_queue where client_id = 'ZZQ-1'),
         'a named owner: the person, named, by label';
  assert (select owner_id is null and owner_kind = 'store' and owner_label = 'Shared (store)' from crm_queue where client_id = 'ZZQ-8'), 'the store: no one, store, "Shared (store)"';
  assert (select owner_id is null and owner_kind = 'store' and owner_label is null from crm_queue where client_id = 'ZZQ-4'), 'no owner: the store, no label';
  assert (select owner_id is null and owner_kind = 'left' and owner_label is null from crm_queue where client_id = 'ZZQ-7'), 'a name that is no one: left, no label';

  -- ---- an owner assigned to the store over a named Colibri owner: no one, the store (not the Colibri owner's link)
  perform crm_assign_owner('ZZQ-1', 'Shared (store)', 'to the shared list', 'Zz Tester');
  assert (select assigned_owner = 'Unassigned' and assigned_owner_id is null and client_owner_id = ann from crm_clients where client_id = 'ZZQ-1'),
         'the store is stored as Unassigned with no link; the Colibri owner keeps hers';
  assert (select owner_id is null and owner_kind = 'store' and owner_label = 'Shared (store)' and historic_owner_label = 'Zz Ann' and client_owner = 'Unassigned'
            from crm_queue where client_id = 'ZZQ-1'), 'queue: assigned to the store, owner_id null and kind store, the Colibri owner''s label kept';
  assert (select old_value = 'Zz Ann' and new_value = 'Shared (store)' from crm_events where client_id = 'ZZQ-1' and action = 'owner_assigned' order by id desc limit 1),
         'the history line reads in labels';
  begin perform crm_assign_owner('ZZQ-1', 'Unassigned', null, 'Zz Tester'); v_err := 'went through';
  exception when raise_exception then v_err := sqlerrm; end;
  assert v_err = 'That is already the owner.', 'the store again, under its other spelling: already the owner: ' || v_err;

  -- ---- by label (the new crm-api) and by the Colibri spelling (the crm-api of before this step)
  perform crm_assign_owner('ZZQ-1', 'zz bob', null, 'Zz Tester');
  assert (select assigned_owner = 'ZZP Bob Src' and assigned_owner_id = bob from crm_clients where client_id = 'ZZQ-1'), 'by label: the person''s name and link';
  assert (select owner_id = bob and owner_kind = 'named' and owner_label = 'Zz Bob' from crm_queue where client_id = 'ZZQ-1'), 'queue: Bob';
  assert (select old_value = 'Shared (store)' and new_value = 'Zz Bob' from crm_events where client_id = 'ZZQ-1' and action = 'owner_assigned' order by id desc limit 1),
         'the history: from the store to Bob';
  perform crm_assign_owner('ZZQ-1', 'ZZP Ann Src', null, 'Zz Tester');
  assert (select assigned_owner = 'ZZP Ann Src' and assigned_owner_id = ann from crm_clients where client_id = 'ZZQ-1'), 'by the source name: the same person';
  begin perform crm_assign_owner('ZZQ-1', 'ZZP Ann Old', null, 'Zz Tester'); v_err := 'went through';
  exception when raise_exception then v_err := sqlerrm; end;
  assert v_err = 'That is already the owner.', 'an old spelling of the owner is the owner: ' || v_err;
  begin perform crm_assign_owner('ZZQ-1', 'Zz Nobody', null, 'Zz Tester'); v_err := 'went through';
  exception when raise_exception then v_err := sqlerrm; end;
  assert v_err = 'Choose a current sales rep or the shared list.', 'no such seller: today''s sentence: ' || v_err;

  -- ---- a switched-off seller: the owner has left; she can no longer be picked
  update board_users set active = false where id = cat;
  assert (select owner_id = cat and owner_kind = 'left' and owner_label = 'Zz Cat' from crm_queue where client_id = 'ZZQ-2'), 'a switched-off owner: left, still by label';
  begin perform crm_assign_owner('ZZQ-3', 'Zz Cat', null, 'Zz Tester'); v_err := 'went through';
  exception when raise_exception then v_err := sqlerrm; end;
  assert v_err = 'Choose a current sales rep or the shared list.', 'a seller who has left is not picked: ' || v_err;
  update board_users set active = true, sells = false where id = cat;
  assert (select owner_kind from crm_queue where client_id = 'ZZQ-2') = 'left', 'switched on but no longer selling: left';
  update board_users set sells = true where id = cat;
  assert (select owner_kind from crm_queue where client_id = 'ZZQ-2') = 'named', 'selling again: named';
  update board_users set active = false where id = cat;

  -- ---- a client added by hand: by label, by the source name, or for the store
  v_id := crm_client_add('{"name": "Zz Qadd One", "owner": "Zz Bob"}'::jsonb, 'Zz Tester');
  assert (select client_owner = 'ZZP Bob Src' and client_owner_id = bob and assigned_owner = 'ZZP Bob Src' and assigned_owner_id = bob from crm_clients where client_id = v_id),
         'added by label: the person''s name and link';
  assert (select new_value from crm_events where client_id = v_id and action = 'created_by_hand') = 'Zz Bob', 'its history line: the label';
  v_id := crm_client_add('{"name": "Zz Qadd Two", "owner": "ZZP Ann Src"}'::jsonb, 'Zz Tester');
  assert (select owner_id = ann and owner_kind = 'named' from crm_queue where client_id = v_id), 'added by the source name: the same person';
  v_id := crm_client_add('{"name": "Zz Qadd Three"}'::jsonb, 'Zz Tester');
  assert (select c.client_owner = 'Unassigned' and c.client_owner_id is null and q.owner_kind = 'store' from crm_queue q join crm_clients c using (client_id) where client_id = v_id),
         'added with no owner: the store';
  assert (select new_value from crm_events where client_id = v_id and action = 'created_by_hand') = 'Shared (store)', 'its history line: the store''s label';
  begin perform crm_client_add('{"name": "Zz Qadd Four", "owner": "Zz Cat"}'::jsonb, 'Zz Tester'); v_err := 'went through';
  exception when raise_exception then v_err := sqlerrm; end;
  assert v_err = 'Choose a current sales rep or the shared list.', 'added for a seller who has left: refused: ' || v_err;
  delete from crm_events where client_id in (select client_id from crm_clients where name_marketing like 'Zz Qadd%');
  delete from crm_clients where name_marketing like 'Zz Qadd%';

  -- ---- the cockpit: by label (Ann holds ZZQ-1 by assignment and ZZQ-6), the store, an old spelling, nobody
  d := crm_cockpit('zz ann', date '2037-06-01');
  assert d->>'rep' = 'Zz Ann' and (d->'summary'->>'clients')::int = 2 and (d->'summary'->>'spend')::numeric = 7000, 'Ann''s cockpit by label: ' || (d->'summary')::text;
  assert (crm_cockpit('ZZP Ann Old', date '2037-06-01')->'summary'->>'clients')::int = 2, 'by an old spelling: the same person';
  d := crm_cockpit('Shared (store)', date '2037-06-01');
  assert d->>'rep' = 'Shared (store)' and (select count(*) from jsonb_array_elements(d->'to_contact') z where z->>'client_id' in ('ZZQ-4', 'ZZQ-8')) = 2
     and (select count(*) from jsonb_array_elements(d->'to_contact') z where z->>'client_id' like 'ZZQ-%') = 2, 'the store''s cockpit: the clients with no owner or the store';
  d := crm_cockpit('Zz Cat', date '2037-06-01');
  assert d->>'rep' = 'Zz Cat' and (d->'summary'->>'clients')::int = 1, 'a former seller''s cockpit by label';
  begin perform crm_cockpit('Zz Nobody', date '2037-06-01'); v_err := 'went through';
  exception when raise_exception then v_err := sqlerrm; end;
  assert v_err = 'No sales rep with that name.', 'nobody: ' || v_err;

  -- ---- the insights: owners by label, the store as "shared", a former seller as "left"
  d := crm_insights(false);
  assert (select (o->>'clients')::int from jsonb_array_elements(d->'owners') o where o->>'owner' = 'Zz Ann' and o->>'kind' = 'named') = 2, 'insights: Ann named, two clients: ' || (d->'owners')::text;
  assert (select (o->>'clients')::int from jsonb_array_elements(d->'owners') o where o->>'owner' = 'Zz Bob' and o->>'kind' = 'named') = 2, 'insights: Bob named';
  assert exists (select 1 from jsonb_array_elements(d->'owners') o where o->>'owner' = 'Shared (store)' and o->>'kind' = 'shared'), 'insights: the store is shared';
  assert exists (select 1 from jsonb_array_elements(d->'owners') o where o->>'owner' = 'Owner has left' and o->>'kind' = 'left'), 'insights: a former seller has left';

  -- ---- the attention list: active clients not held by a switched-on seller
  assert (select array_agg(a.id order by a.id) from unnest(crm_attention_ids('shared_active')) a(id) where a.id like 'ZZQ-%') = array['ZZQ-2', 'ZZQ-4', 'ZZQ-7', 'ZZQ-8'],
         'shared, active: the left, no owner, unknown and store clients; not Ann''s or Bob''s: ' || (crm_attention_ids('shared_active'))::text;

  -- ---- the merge carries the links: ZZQ-4 (no owner) keeps ZZQ-5's owner, Bob, assigned to the store
  perform crm_assign_owner('ZZQ-5', 'Shared (store)', null, 'Zz Tester');
  perform crm_merge('ZZQ-4', 'ZZQ-5', 'same person', 'Zz Tester');
  assert (select client_owner = 'ZZP Bob Src' and client_owner_id = bob and assigned_owner = 'Unassigned' and assigned_owner_id is null from crm_clients where client_id = 'ZZQ-4'),
         'merge: the survivor takes both names and both links';
  assert (select owner_id is null and owner_kind = 'store' and historic_owner_label = 'Zz Bob' from crm_queue where client_id = 'ZZQ-4'), 'merge: the store over Bob, as on the merged record';
  -- a survivor with an owner keeps its own
  perform crm_merge('ZZQ-3', 'ZZQ-7', 'same person', 'Zz Tester');
  assert (select c.client_owner_id = bob and q.owner_id = bob and q.owner_kind = 'named' from crm_clients c join crm_queue q using (client_id) where client_id = 'ZZQ-3'),
         'merge: a survivor with an owner keeps it';

  -- ---- the seller of a sale, as a person
  -- ZZQ-6: Ann under three spellings (her source name on a ticket, her old spelling on another, her label on a line
  -- of history) is one person seen
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, client_id, seller) values
    (1, 'colibri', 'ZZQ-T1', '2037-03-01', 'posted', 'ZZQ-6', 'ZZP Ann Src'),
    (1, 'colibri', 'ZZQ-T2', '2037-03-02', 'posted', 'ZZQ-6', 'ZZP Ann Old');
  insert into ops_ticket_lines(ticket_id, line_no, article, qty, net)
  select ticket_id, 1, 'ZZQ-A', 1, 100 from ops_tickets where ticket_no in ('ZZQ-T1', 'ZZQ-T2');
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, item, qty, net_uzs, advisor) values ('ZZQ-6', '2020-05-05', 'Zz Qold', 1, 50, 'Zz Ann');
  perform pg_temp.zz_history_close();
  assert (select count(*) from crm_sale_facts where client_id = 'ZZQ-6' and advisor_id = ann) = 3, 'three lines, each Ann''s: '
         || (select string_agg(coalesce(advisor, '-') || ':' || coalesce(advisor_id::text, '-'), ', ') from crm_sale_facts where client_id = 'ZZQ-6');
  assert (select count(distinct advisor) from crm_sale_facts where client_id = 'ZZQ-6') = 3, 'under three spellings';
  assert (select advisors_seen from crm_client_totals_next where client_id = 'ZZQ-6') = 1, 'one person seen';
  perform crm_recompute_purchases(array['ZZQ-6']);
  assert (select advisors_seen from crm_clients where client_id = 'ZZQ-6') = 1, 'stored: one person seen';
  -- ZZQ-8: Bob's ticket with a line of his, a line sold for the store and a line of Ann's
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, client_id, seller) values
    (1, 'delardi', 'ZZQ-T3', '2037-03-03', 'posted', 'ZZQ-8', 'ZZP Bob Src') returning ticket_id into v_t;
  insert into ops_ticket_lines(ticket_id, line_no, article, item_name, qty, net, extra, seller_id) values
    (v_t, 1, 'ZZQ-A', 'Zz Qbob', 1, 100, null, null),
    (v_t, 2, 'ZZQ-A', 'Zz Qstore', 1, 100, '{"seller": "Unassigned"}', null),
    (v_t, 3, 'ZZQ-A', 'Zz Qann', 1, 100, '{"seller": "ZZP Ann Src"}', ann);
  assert (select string_agg(f.item || ':' || f.advisor || ':' || coalesce(case f.advisor_id when bob then 'bob' when ann then 'ann' end, '-'), ', ' order by f.item)
            from crm_sale_facts f where f.client_id = 'ZZQ-8') = 'Zz Qann:ZZP Ann Src:ann, Zz Qbob:ZZP Bob Src:bob, Zz Qstore:Unassigned:-',
         'a store line on Bob''s ticket is not Bob''s; a line of Ann''s is hers: '
         || (select string_agg(f.item || ':' || f.advisor || ':' || coalesce(f.advisor_id::text, '-'), ', ' order by f.item) from crm_sale_facts f where f.client_id = 'ZZQ-8');
  assert (select advisors_seen from crm_client_totals_next where client_id = 'ZZQ-8') = 3, 'Bob, Ann and the store';

  -- ---- the export: the owner's stored name as before this step (crm-api v15 labels it from the old list, v16 from
  --      crm_queue.owner_label), and crm_queue's label for the same rows is what v16 puts in its place
  assert (select string_agg(r.client_id || ':' || coalesce(r.client_owner, '-') || '>' || coalesce(q.owner_label, '-'), ', ' order by r.sort_ord)
            from crm_export_rows(array['ZZQ-1', 'ZZQ-2', 'ZZQ-4', 'ZZQ-8'], false) r join crm_queue q using (client_id))
       = 'ZZQ-1:ZZP Ann Src>Zz Ann, ZZQ-2:ZZP Cat Src>Zz Cat, ZZQ-4:Unassigned>Shared (store), ZZQ-8:Unassigned>Shared (store)',
         'the export gives the owner names, crm_queue their labels: '
         || (select string_agg(r.client_id || ':' || coalesce(r.client_owner, '-') || '>' || coalesce(q.owner_label, '-'), ', ' order by r.sort_ord)
               from crm_export_rows(array['ZZQ-1', 'ZZQ-2', 'ZZQ-4', 'ZZQ-8'], false) r join crm_queue q using (client_id));
  assert (select string_agg(r.client_id, ',') from crm_export_rows(array['ZZQ-1', 'ZZQ-2'], false) r join crm_queue q using (client_id)
           where r.client_owner is distinct from q.client_owner) is null, 'the export''s owner is crm_queue''s client_owner';
  insert into crm_clients(client_id, record_type, name_confirmed, client_owner) values ('ZZQ-9', 'client', 'Zz Qnine', 'Zz Nobody Src');
  assert (select r.client_owner = 'Zz Nobody Src' and q.owner_label is null from crm_export_rows(array['ZZQ-9'], false) r join crm_queue q using (client_id)),
         'a name that is no seller: the name, no label (v16 writes Unassigned, as v15 did)';
  assert (select prosrc not like '%owner_label%' from pg_proc where oid = 'public.crm_export_rows(text[],boolean)'::regprocedure),
         'crm_export_rows is as before 5.3b (names; crm-api labels them)';
  assert (select array_to_string(proargnames, ',') from pg_proc where oid = 'public.crm_export_rows(text[],boolean)'::regprocedure)
       = 'p_ids,p_phones,sort_ord,client_id,display_name,phone_main,phones_other,birth_day,birth_month,birth_year,birth_confirmed,client_owner,record_type,'
      || 'review_status,abc_class,rfm_segment,lifecycle_status,lifetime_spend_uzs,purchase_occasions,first_purchase_at,last_purchase_at,last_contact_on,'
      || 'last_contact_by,last_contact_channel,do_not_contact,in_telegram,added_by_hand,how_met,related_party', 'the export keeps its columns';

  -- ---- where every seller is linked, owner_label is what the seller list gave before; one row per client
  update board_users set active = true where id = cat;
  select count(*) into n from crm_queue q where q.owner_label is distinct from pg_temp.zz_old_label(q.client_id);
  assert n = 0, format('owner_label as before: %s row(s) differ: %s', n,
         (select string_agg(q.client_id || ':' || coalesce(q.owner_label, '-') || '/' || coalesce(pg_temp.zz_old_label(q.client_id), '-'), ', ')
            from crm_queue q where q.owner_label is distinct from pg_temp.zz_old_label(q.client_id)));
  assert (select count(*) from crm_queue) = (select count(*) from crm_clients), 'one queue row per client';
  -- the view's columns: the old ones in their places, the three new ones at the end; crm_sale_facts: advisor_id last
  assert (select string_agg(attname, ',' order by attnum) from pg_attribute where attrelid = 'public.crm_queue'::regclass and attnum > 43 and not attisdropped)
       = 'owner_id,owner_kind,historic_owner_label', 'crm_queue: three columns at the end';
  assert (select attname from pg_attribute where attrelid = 'public.crm_sale_facts'::regclass and attnum > 0 and not attisdropped order by attnum desc limit 1) = 'advisor_id',
         'crm_sale_facts: advisor_id last';
end $$;
select 'crm_t4 ok' as result;
rollback;
