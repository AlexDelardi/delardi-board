-- Tasks and the CRM, wave 6, slice 6.7: tsk_save, crm_cockpit and crm_add_note of 20270121_tsk_w6_02_helper_crm_requests give the
-- answers the ones before gave. The functions of before (their texts in the rollback file) stand beside today's as zz_old_save,
-- zz_old_cockpit and zz_old_note. Every person saves every kind of change to every kind of task, and as a new one; each save is undone again. Compared as text: the
-- answer or the refusal with its code, the task as it is stored, and its history line. Only these may differ:
--   * a save that changed "With" or the mark and left a sensitive task with somebody there who may not see it: refused now. Who may see is
--     written down here by hand ("sees" below), and no other person is told so;
--   * the Cockpit's requests: the key "do_not_contact", as the client's record says it;
--   * a note that the function of before stored on a merged record: refused now, with the number of the record that was kept.
-- Invented people and tasks only ("Zz Sa ..."). Everything is rolled back.
-- When one of the three functions is next changed on purpose, this test has done its work and goes. (It took the place of tsk_t6, which did
-- the same for 20270109_tsk_w6_01_sensitive_owner and went with this change.)
\set QUIET on
\set old_functions `sed -E '/^(begin|commit|notify pgrst.*);[[:space:]]*$/d; s/public\.tsk_save\(/public.zz_old_save(/g; s/public\.crm_cockpit\(/public.zz_old_cockpit(/g; s/public\.crm_add_note\(/public.zz_old_note(/g' db/rollback/tsk_w6_02_helper_crm_requests_rollback.sql`
begin;
set local client_min_messages = warning;
\ir fixtures/frozen_history.sql
:old_functions

create temp table zz_who(name text primary key, sees boolean) on commit drop;
insert into zz_who values ('Zz Sa Boss', true), ('Zz Sa Anna', true), ('Zz Sa Clara', false), ('Zz Sa Boris', false), ('Zz Sa Dina', false), ('Zz Sa Gus', false), ('Zz Sa Emil', false), ('Zz Away', false);
insert into board_users(name, signin_hash, active, can_use_floor_tasks, can_use_backoffice_tasks, can_manage_tasks, can_view_sensitive, can_view_crm) values
  ('Zz Sa Boss',  'zz-sa-1', true,  true,  true,  true,  true,  true),
  ('Zz Sa Anna',  'zz-sa-2', true,  false, true,  false, true,  false),
  ('Zz Sa Clara', 'zz-sa-3', true,  true,  true,  true,  false, true),
  ('Zz Sa Boris', 'zz-sa-4', true,  false, true,  false, false, false),
  ('Zz Sa Dina',  'zz-sa-5', true,  true,  false, true,  true,  false),
  ('Zz Sa Gus',   'zz-sa-6', true,  true,  false, false, false, true),
  ('Zz Sa Emil',  'zz-sa-8', false, true,  true,  false, true,  false);
insert into crm_clients(client_id, record_type, name_confirmed) values ('ZZSA-1', 'client', 'Zz Client One');
-- the tasks as they stand: Backoffice, plain and sensitive, with each kind of owner and each kind of person under "With"; two on the floor; one archived, one done
insert into tsk_tasks(scope_id, title, owner, helper, sensitive, created_by)
  select 14, 'Zz sa ' || coalesce(o, 'nobody') || ' + ' || coalesce(h, 'nobody') || ' ' || s, o, h, s, 'Zz Sa Boss'
    from (values ('Zz Sa Boss'), ('Zz Sa Boris'), (null)) w(o), (values ('Zz Sa Anna'), ('Zz Away'), (null)) q(h), (values (true), (false)) m(s);
insert into tsk_tasks(scope_id, title, owner, helper, created_by) values (2, 'Zz sa floor Gus', 'Zz Sa Gus', null, 'Zz Sa Boss'), (2, 'Zz sa floor nobody', null, 'Zz Sa Gus', 'Zz Sa Boss');
insert into tsk_tasks(scope_id, title, owner, sensitive, archived, created_by) values (14, 'Zz sa archived', 'Zz Sa Anna', true, true, 'Zz Sa Boss');
insert into tsk_tasks(scope_id, title, owner, helper, sensitive, status, done_at, created_by) values (14, 'Zz sa done', 'Zz Sa Boss', 'Zz Sa Boris', true, 'done', now(), 'Zz Sa Boss');
insert into tsk_checklist(task_id, body, sort_order) select task_id, 'Zz step', 1 from tsk_tasks where title like 'Zz sa %';
insert into tsk_task_clients(task_id, client_id, added_by) select task_id, 'ZZSA-1', 'Zz Sa Boss' from tsk_tasks where title in ('Zz sa Zz Sa Boss + Zz Sa Anna true', 'Zz sa floor Gus');

-- one save by one of the two functions, undone again: what it answered or refused, the task as stored, its history line. Numbers
-- the database gives anew each time (a new task's, a new step's) are left out.
create function pg_temp.zz_call(p_fn text, p_who text, p_id uuid, p_task jsonb) returns jsonb language plpgsql as $$
declare d jsonb; v jsonb; v_id uuid;
begin
  begin
    execute format('select public.%I($1, $2)', p_fn) into d using p_who, p_task || case when p_id is null then '{}'::jsonb else jsonb_build_object('task_id', p_id) end;
    v_id := (d->>'task_id')::uuid;
    v := jsonb_build_object(
      'answer', d - 'task_id' || jsonb_build_object('checklist', (select jsonb_agg(c - 'item_id') from jsonb_array_elements(d->'checklist') c)),
      'row', (select to_jsonb(t) - 'task_id' from tsk_tasks t where t.task_id = v_id),
      'log', coalesce((select jsonb_agg(to_jsonb(l) - 'log_id' - 'task_id' order by l.log_id) from tsk_log l where l.task_id = v_id), '[]'::jsonb));
    raise exception using errcode = 'ZZRAN', message = 'undone';
  exception when sqlstate 'ZZRAN' then return v;
    when others then return jsonb_build_object('refused', sqlerrm, 'code', sqlstate);
  end;
end $$;

---------------------------------------------------------------- 1. the saves
do $$
declare
  w record; k record; h record; o record; m record; e jsonb; p jsonb; a jsonb; b jsonb; v_no constant jsonb := '{"refused": "The person under \"With\" cannot see sensitive tasks. Choose another person.", "code": "P0001"}';
  n_same int := 0; n_saved int := 0; n_no int := 0; v_hit boolean;
begin
  for w in select name from zz_who where name not in ('Zz Away', 'Zz Sa Emil', 'Zz Sa Dina') order by name loop
    for k in select task_id, title from tsk_tasks where title like 'Zz sa %' union all select null, 'a new one' order by 2 loop
      -- "With": not sent, nobody, everybody, a stranger; the owner: not sent, one who may see and one who may not; the mark: not sent, set, taken
      -- off; with nothing else, another change, or a change that is refused
      for h in select '{}'::jsonb j union all select jsonb_build_object('helper', x) from (select '' x union all select name from zz_who) z loop
        for o in select unnest(array['{}', '{"owner": "Zz Sa Anna"}', '{"owner": "Zz Sa Boris"}']::jsonb[]) j loop
          for m in select unnest(array['{}', '{"sensitive": true}', '{"sensitive": false}']::jsonb[]) j loop
            foreach e in array array['{}', '{"title": "Zz sa changed", "status": "done", "checklist": [{"body": "Zz a"}, {"body": "Zz b", "done": true}]}', '{"status": "nope"}']::jsonb[] loop
              continue when e ? 'status' and not e ? 'title' and (o.j || m.j) <> '{}';          -- the change that is refused: once beside each "With"
              p := case when k.task_id is null then '{"scope_id": 14, "title": "Zz sa new"}'::jsonb else '{}'::jsonb end || h.j || o.j || m.j || e;
              a := pg_temp.zz_call('zz_old_save', w.name, k.task_id, p);
              b := pg_temp.zz_call('tsk_save', w.name, k.task_id, p);
              -- what the save of before left behind says whether it is refused now
              v_hit := coalesce((a->'row'->>'sensitive')::boolean and a->'row'->>'helper' is not null and not (select z.sees from zz_who z where z.name = a->'row'->>'helper')
                                and exists (select 1 from jsonb_array_elements(a->'log') l where l->'payload'->'changed' ?| array['helper', 'sensitive']), false);
              if v_hit then
                assert b = v_no, format('%s, "%s", %s: it should be refused: %s', w.name, k.title, p, b);
                assert (select z.sees from zz_who z where z.name = w.name), format('only a person who may see sensitive tasks reads that sentence: %s', w.name);
                n_no := n_no + 1;
              else
                assert a::text = b::text, format('%s, "%s", %s: before %s, now %s', w.name, k.title, p, a, b);
                n_same := n_same + 1; n_saved := n_saved + (a ? 'answer')::int;
              end if;
            end loop;
          end loop;
        end loop;
      end loop;
    end loop;
  end loop;
  assert n_no > 500 and n_saved > 2000 and n_same > 15000, format('enough was tried: %s refused now, %s the same, %s of them saved', n_no, n_same, n_saved);
  raise notice 'tsk_t8: % saves the same (% of them saved), % refused now', n_same, n_saved, n_no;
end $$;

---------------------------------------------------------------- 2. the Cockpit
do $$
declare t date := date '2031-06-15'; a jsonb; b jsonb; r text;
begin
  insert into board_users(name, signin_hash, active, sells, crm_rep_label) values ('ZZP Ann', 'zzp-hash-sa-1', true, true, 'Zz Ann'), ('ZZP Bob', 'zzp-hash-sa-2', true, true, 'Zz Bob');
  insert into crm_sales_reps(id, source_name, label, active) values (9901, 'ZZ ANN SRC', 'Zz Ann', true), (9902, 'ZZ BOB SRC', 'Zz Bob', true);
  insert into crm_clients(client_id, record_type, name_confirmed, client_owner, lifetime_spend_uzs, dob_confirmed, do_not_contact, last_purchase_at) values
    ('ZZSA-2', 'client', 'Zz Two', 'ZZ ANN SRC', 50000000, date '1990-06-20', false, t - 3), ('ZZSA-3', 'client', 'Zz Three', 'ZZ ANN SRC', 90000000, date '1985-06-21', true, t - 20);
  insert into crm_missed_demand(telegram_id, client_id, asked_at, kind, brand, excerpt, status, source) values
    ('zz1', 'ZZSA-2', t - 5, 'not_in_stock', 'Zz', 'asked for a ring', 'open', 'zz'), ('zz2', 'ZZSA-3', t - 6, 'awaiting', null, null, 'open', 'zz'), ('zz3', 'ZZSA-3', t - 7, 'not_carried', 'Zz', 'closed', 'closed', 'zz');
  perform pg_temp.zz_history_open();
  insert into crm_purchase_history(client_id, sold_at, brand, item, qty, net_uzs) values ('ZZSA-2', t - 3, 'Zz', 'Ring', 1, 30000000), ('ZZSA-3', t - 20, 'Zz', 'Ring', 1, 40000000);
  perform pg_temp.zz_history_close();
  foreach r in array array['Zz Ann', 'Zz Bob', 'Shared (store)'] loop
    a := zz_old_cockpit(r, t); b := crm_cockpit(r, t);
    assert (select coalesce(bool_and((z->>'do_not_contact')::boolean = c.do_not_contact), true) from jsonb_array_elements(b->'missed') z join crm_clients c on c.client_id = z->>'client_id'), format('%s: as the record says: %s', r, b->'missed');
    assert not jsonb_path_exists(a, '$.missed[*].do_not_contact'), 'the function of before does not send it';
    b := jsonb_set(b, '{missed}', coalesce((select jsonb_agg(z - 'do_not_contact' order by i) from jsonb_array_elements(b->'missed') with ordinality q(z, i)), '[]'::jsonb));
    -- 26 Dec 2026: the pieces reserved for the clients came to it since (cat_t13); nothing is reserved here
    assert b->'reservations' = '[]' and b->'summary'->'reservations' = '0', format('%s: nothing is reserved: %s', r, b->'reservations');
    b := (b - 'reservations') #- '{summary,reservations}';
    assert a::text = b::text, format('%s: the answer differs beyond the new key', r);
  end loop;
  a := crm_cockpit('Zz Ann', t);
  assert jsonb_array_length(a->'missed') = 2 and jsonb_array_length(a->'dates') = 2 and jsonb_array_length(a->'to_contact') = 1 and jsonb_array_length(a->'follow_ups') = 1, format('there was something to compare: %s', a);
end $$;

---------------------------------------------------------------- 3. the notes
-- one note by one of the two functions, undone again: the refusal, or what was stored (without the line's own number)
create function pg_temp.zz_note(p_fn text, p_id text, p_note text, p_who text) returns jsonb language plpgsql as $$
declare v jsonb; n bigint := (select coalesce(max(id), 0) from crm_events);
begin
  begin
    execute format('select public.%I($1, $2, $3)', p_fn) using p_id, p_note, p_who;
    v := jsonb_build_object('stored', (select jsonb_agg(to_jsonb(e) - 'id' order by e.id) from crm_events e where e.id > n));
    raise exception using errcode = 'ZZRAN', message = 'undone';
  exception when sqlstate 'ZZRAN' then return v;
    when others then return jsonb_build_object('refused', sqlerrm, 'code', sqlstate);
  end;
end $$;
do $$
declare c record; t text; w text; a jsonb; b jsonb; n_same int := 0; n_stored int := 0; n_no int := 0;
begin
  insert into crm_clients(client_id, record_type, record_state, merged_into, name_confirmed) values
    ('ZZSN-open', 'client', 'open', null, 'Zz N1'), ('ZZSN-confirmed', 'client', 'confirmed', null, 'Zz N2'), ('ZZSN-parked', 'prospect', 'parked', null, 'Zz N3'),
    ('ZZSN-to_delete', 'prospect', 'to_delete', null, 'Zz N4'), ('ZZSN-deleted', 'prospect', 'deleted', null, 'Zz N5'),
    ('ZZSN-merged', 'client', 'merged', 'ZZSN-open', 'Zz N6'), ('ZZSN-merged-twice', 'client', 'merged', 'ZZSN-merged', 'Zz N7'),
    ('ZZSN-merged-deleted', 'client', 'merged', 'ZZSN-deleted', 'Zz N8');
  for c in select x.id, k.record_state, case x.id when 'ZZSN-merged' then 'ZZSN-open' when 'ZZSN-merged-twice' then 'ZZSN-open' when 'ZZSN-merged-deleted' then 'ZZSN-deleted' end kept
             from (select client_id id from crm_clients where client_id like 'ZZSN-%' union all select unnest(array['ZZSN-nobody', '', null])) x left join crm_clients k on k.client_id = x.id loop
    foreach t in array array[null, '', '   ', 'z', ' z ', 'zz', '  Zz likes sapphires ', E'Zz one\nZz two', 'Любит сапфиры', repeat('z', 1000), ' ' || repeat('я', 1000) || ' ', repeat('z', 1001)] loop
      foreach w in array array['Zz Sa Boss', 'Zz nobody', null] loop
        a := pg_temp.zz_note('zz_old_note', c.id, t, w);
        b := pg_temp.zz_note('crm_add_note', c.id, t, w);
        if a ? 'stored' and c.record_state = 'merged' then
          assert b = jsonb_build_object('refused', 'This record was merged into ' || c.kept || '. Write the note there.', 'code', 'P0001'), format('%s, "%s": it should be refused: %s', c.id, left(t, 30), b);
          n_no := n_no + 1;
        else
          -- (a merged record and nobody's name, which no service sends: the table refused it, the sentence comes first now)
          continue when c.record_state = 'merged' and w is null and a->>'code' = '23502';
          assert a::text = b::text, format('%s, "%s" by %s: before %s, now %s', c.id, left(t, 30), w, a, b);
          n_same := n_same + 1; n_stored := n_stored + (a ? 'stored')::int;
        end if;
      end loop;
    end loop;
  end loop;
  assert n_no = 3 * 6 * 2 and n_stored = 5 * 6 * 2 and n_same > 300, format('enough was tried: %s refused now, %s the same, %s of them stored', n_no, n_same, n_stored);
  raise notice 'tsk_t8: % notes the same (% of them stored), % refused now', n_same, n_stored, n_no;
end $$;
rollback;
\set QUIET off
select 'tsk_t8 ok' as result;
