-- Tasks, wave 6, slice 6.6: tsk_snapshot and tsk_save of 20270109_tsk_w6_01_sensitive_owner give the answers the ones before gave.
-- The functions of before (their texts in the rollback file) stand beside today's as zz_old_snapshot and zz_old_save. Every person
-- asks for the list, and every person saves every kind of change to every kind of task, and as a new one; each save is undone again.
-- Compared as text: the answer or the refusal with its code, the task as it is stored, and its history line. Only these may differ:
--   * the list of people: the key "sensitive", for a reader who may see sensitive tasks;
--   * a save that changed the owner or the mark and left a sensitive task with an owner who may not see it: refused now. Who may
--     see is written down here by hand ("sees" below), and no other person is told so.
-- Invented people and tasks only ("Zz Sa ..."). Everything is rolled back.
-- When one of the two functions is next changed on purpose, this test has done its work and goes.
\set QUIET on
\set old_functions `sed -E '/^(begin|commit|notify pgrst.*);[[:space:]]*$/d; s/public\.tsk_(snapshot|save)\(/public.zz_old_\1(/g' db/rollback/tsk_w6_01_sensitive_owner_rollback.sql`
begin;
set local client_min_messages = warning;
:old_functions

create temp table zz_who(name text primary key, sees boolean) on commit drop;
insert into zz_who values ('Zz Sa Boss', true), ('Zz Sa Anna', true), ('Zz Sa Clara', false), ('Zz Sa Boris', false), ('Zz Sa Dina', false), ('Zz Sa Gus', false), ('Zz Sa Fay', false), ('Zz Sa Emil', false), ('Zz Away', false);
insert into board_users(name, signin_hash, active, can_use_floor_tasks, can_use_backoffice_tasks, can_manage_tasks, can_view_sensitive, can_view_crm) values
  ('Zz Sa Boss',  'zz-sa-1', true,  true,  true,  true,  true,  true),
  ('Zz Sa Anna',  'zz-sa-2', true,  false, true,  false, true,  false),
  ('Zz Sa Clara', 'zz-sa-3', true,  true,  true,  true,  false, true),
  ('Zz Sa Boris', 'zz-sa-4', true,  false, true,  false, false, false),
  ('Zz Sa Dina',  'zz-sa-5', true,  true,  false, true,  true,  false),
  ('Zz Sa Gus',   'zz-sa-6', true,  true,  false, false, false, true),
  ('Zz Sa Fay',   'zz-sa-7', true,  false, false, false, true,  false),
  ('Zz Sa Emil',  'zz-sa-8', false, true,  true,  false, true,  false);
insert into crm_clients(client_id, record_type, name_confirmed) values ('ZZSA-1', 'client', 'Zz Client One');
-- the tasks as they stand: Backoffice, plain and sensitive, of everybody and of nobody; two on the floor; one archived, one done
insert into tsk_tasks(scope_id, title, owner, sensitive, created_by)
  select 14, 'Zz sa ' || coalesce(o, 'nobody') || ' ' || s, o, s, 'Zz Sa Boss'
    from (select name from zz_who union all select null) w(o), (values (true), (false)) m(s);
insert into tsk_tasks(scope_id, title, owner, created_by) values (2, 'Zz sa floor Gus', 'Zz Sa Gus', 'Zz Sa Boss'), (2, 'Zz sa floor nobody', null, 'Zz Sa Boss');
insert into tsk_tasks(scope_id, title, owner, sensitive, archived, created_by) values (14, 'Zz sa archived', 'Zz Sa Anna', true, true, 'Zz Sa Boss');
insert into tsk_tasks(scope_id, title, owner, sensitive, status, done_at, created_by) values (14, 'Zz sa done', 'Zz Sa Boris', true, 'done', now(), 'Zz Sa Boss');
insert into tsk_checklist(task_id, body, sort_order) select task_id, 'Zz step', 1 from tsk_tasks where title like 'Zz sa %';
insert into tsk_task_clients(task_id, client_id, added_by) select task_id, 'ZZSA-1', 'Zz Sa Boss' from tsk_tasks where title in ('Zz sa Zz Sa Anna true', 'Zz sa floor Gus');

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

---------------------------------------------------------------- 1. the list
do $$
declare w record; a jsonb; b jsonb; n int := 0;
begin
  for w in select z.name, z.sees from zz_who z join board_users u on u.name = z.name where u.active and (u.can_use_floor_tasks or u.can_use_backoffice_tasks) loop
    a := zz_old_snapshot(w.name); b := tsk_snapshot(w.name);
    if w.sees then
      assert (select bool_and((z->>'sensitive')::boolean = coalesce((select x.sees from zz_who x where x.name = z->>'name'), (tsk_me(z->>'name')->>'sensitive')::boolean)) from jsonb_array_elements(b->'people') z), format('%s: who may see: %s', w.name, b->'people');
      b := jsonb_set(b, '{people}', (select jsonb_agg(z - 'sensitive' order by i) from jsonb_array_elements(b->'people') with ordinality q(z, i)));
    end if;
    assert a::text = b::text, format('%s: the list differs beyond the new key', w.name);
    n := n + 1;
  end loop;
  assert n = 6 and jsonb_array_length(a->'tasks') > 0, format('six people asked: %s', n);
  foreach a in array array['"Zz Sa Fay"', '"Zz Sa Emil"', '"Zz Sa Nobody"']::jsonb[] loop
    begin perform tsk_snapshot(a #>> '{}'); assert false, 'let in'; exception when raise_exception then
      assert sqlerrm = 'This account does not have access to the task tracker.', 'the sentence of before: ' || sqlerrm; end;
  end loop;
end $$;

---------------------------------------------------------------- 2. the saves
do $$
declare
  w record; k record; o record; m record; e jsonb; p jsonb; a jsonb; b jsonb; v_no constant jsonb := '{"refused": "That person cannot see sensitive tasks. Choose another person.", "code": "P0001"}';
  n_same int := 0; n_saved int := 0; n_no int := 0; v_hit boolean;
begin
  for w in select name from zz_who where name not in ('Zz Away', 'Zz Sa Emil') order by name loop
    for k in select task_id, title from tsk_tasks where title like 'Zz sa %' union all select null, 'a new one' order by 2 loop
      -- the owner: not sent, nobody, everybody, a stranger; the mark: not sent, set, taken off; with nothing else, another change, or a change that is refused
      for o in select '{}'::jsonb j union all select jsonb_build_object('owner', x) from (select '' x union all select name from zz_who union all select 'Zz Sa Nobody') z loop
        for m in select unnest(array['{}', '{"sensitive": true}', '{"sensitive": false}']::jsonb[]) j loop
          foreach e in array array['{}', '{"title": "Zz sa changed", "status": "done", "helper": "Zz Sa Gus", "checklist": [{"body": "Zz a"}, {"body": "Zz b", "done": true}]}', '{"status": "nope"}']::jsonb[] loop
            p := case when k.task_id is null then '{"scope_id": 14, "title": "Zz sa new"}'::jsonb else '{}'::jsonb end || o.j || m.j || e;
            a := pg_temp.zz_call('zz_old_save', w.name, k.task_id, p);
            b := pg_temp.zz_call('tsk_save', w.name, k.task_id, p);
            -- what the save of before left behind says whether it is refused now
            v_hit := coalesce((a->'row'->>'sensitive')::boolean and a->'row'->>'owner' is not null and not (select z.sees from zz_who z where z.name = a->'row'->>'owner')
                              and exists (select 1 from jsonb_array_elements(a->'log') l where l->'payload'->'changed' ?| array['owner', 'sensitive']), false);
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
  assert n_no > 150 and n_saved > 1500 and n_same > 15000, format('enough was tried: %s refused now, %s the same, %s of them saved', n_no, n_same, n_saved);
  raise notice 'tsk_t6: % saves the same (% of them saved), % refused now', n_same, n_saved, n_no;
end $$;
rollback;
\set QUIET off
select 'tsk_t6 ok' as result;
