-- Access tool, security notices and the Edit Performance right.
-- Invented fixtures only. Rolled back.
begin;
do $$
declare
  d jsonb; p jsonb; ok boolean; n int; i1 bigint; i2 bigint; i3 bigint; v_rep uuid; v_boss uuid; v_nv uuid; e text; st text;
begin
  insert into board_users(name, signin_hash, active, can_manage_access, can_view_performance) values
    ('Zz Boss', 'zz-hash-n1-1', true,  true,  false),
    ('Zz Rep',  'zz-hash-n1-2', true,  false, false),
    ('Zz Gone', 'zz-hash-n1-3', false, true,  false);
  select id into v_boss from board_users where name = 'Zz Boss';
  select id into v_rep  from board_users where name = 'Zz Rep';
  delete from sec_notices;
  i1 := sec_notice('new_device',  'Signed in on a new device: Zz one.', '203.0.113.1', 'Zz Rep');
  i2 := sec_notice('signin_pause_address', 'Zz two.', '198.51.100.2', null);
  i3 := sec_notice('new_device',  'Signed in on a new device: Zz three.', '203.0.113.3', null);
  update sec_notices set created_at = now() - interval '3 hours' where id = i1;
  update sec_notices set created_at = now() - interval '2 hours' where id = i2;
  update sec_notices set created_at = now() - interval '1 hour' where id = i3;

  -- closed
  assert not has_function_privilege('anon', 'public.ntc_list(text,text,integer)', 'execute')
     and not has_function_privilege('authenticated', 'public.ntc_read(text,bigint[])', 'execute')
     and not has_function_privilege('authenticated', 'public.ntc_unread(text)', 'execute'), 'closed to the page';
  for d in select * from jsonb_array_elements('["Zz Rep", "Zz Gone", "Nobody"]'::jsonb) loop
    begin perform ntc_list(d #>> '{}', null, 50); ok := false; exception when others then ok := sqlerrm like '%does not have access%'; end;
    assert ok, 'ntc_list refuses ' || (d #>> '{}');
    begin perform ntc_read(d #>> '{}', null); ok := false; exception when others then ok := sqlerrm like '%does not have access%'; end;
    assert ok, 'ntc_read refuses ' || (d #>> '{}');
  end loop;
  assert (select count(*) from sec_notices where read_at is null) = 3, 'a refused read marks nothing';

  -- ntc_unread: cheap, never raises, 0 unless an active manager
  assert ntc_unread('Zz Boss') = 3, 'a manager sees the count';
  assert ntc_unread('Zz Rep') = 0 and ntc_unread('Zz Gone') = 0 and ntc_unread('Nobody') = 0 and ntc_unread(null) = 0 and ntc_unread('') = 0, 'everyone else 0, no error';

  -- the list
  d := ntc_list('Zz Boss', null, 50);
  assert (d->>'unread')::int = 3 and jsonb_array_length(d->'rows') = 3, 'all three: ' || d::text;
  assert (d->'rows'->0->>'id')::bigint = i3 and (d->'rows'->2->>'id')::bigint = i1, 'newest first';
  assert (select array_agg(k order by k) from jsonb_object_keys(d->'rows'->0) k) = array['body', 'created_at', 'id', 'ip', 'kind', 'person', 'read'], 'row keys';
  assert d->'rows'->2->>'person' = 'Zz Rep' and d->'rows'->2->>'ip' = '203.0.113.1' and d->'rows'->2->>'kind' = 'new_device' and not (d->'rows'->2->>'read')::boolean, 'row content';
  assert ntc_list('Zz Boss')->>'unread' = '3', 'the limit has a default';
  d := ntc_list('Zz Boss', 'new_device', 50);
  assert jsonb_array_length(d->'rows') = 2 and (d->>'unread')::int = 3, 'kind filter keeps the overall unread count';
  assert jsonb_array_length(ntc_list('Zz Boss', 'nothing', 50)->'rows') = 0, 'unknown kind: no rows';
  assert jsonb_array_length(ntc_list('Zz Boss', null, 2)->'rows') = 2, 'limit 2';
  assert jsonb_array_length(ntc_list('Zz Boss', null, 0)->'rows') = 1, 'limit 0 is 1';
  assert jsonb_array_length(ntc_list('Zz Boss', null, -5)->'rows') = 1, 'negative is 1';
  assert jsonb_array_length(ntc_list('Zz Boss', null, null)->'rows') = 3, 'null limit is the default';
  insert into sec_notices (kind, body) select 'bulk', 'Zz bulk ' || g from generate_series(1, 250) g;
  assert jsonb_array_length(ntc_list('Zz Boss', null, 1000)->'rows') = 200, 'limit 1000 is 200';
  assert jsonb_array_length(ntc_list('Zz Boss', 'bulk', 199)->'rows') = 199, 'limit 199 stays';
  delete from sec_notices where kind = 'bulk';

  -- read
  assert ntc_read('Zz Boss', array[i1, 999999999::bigint]) = 1, 'one changed; an unknown id counts for nothing';
  assert ntc_read('Zz Boss', array[i1]) = 0, 'already read: nothing changed';
  assert ntc_read('Zz Boss', array[]::bigint[]) = 0, 'an empty list marks nothing';
  assert ntc_unread('Zz Boss') = 2 and (ntc_list('Zz Boss', null, 50)->>'unread')::int = 2, 'unread went down';
  assert (select (r->>'read')::boolean from jsonb_array_elements(ntc_list('Zz Boss', null, 50)->'rows') r where (r->>'id')::bigint = i1), 'and the row says read';
  assert ntc_read('Zz Boss', null) = 2, 'null marks every unread one';
  assert ntc_read('Zz Boss', null) = 0, 'a second time: nothing';
  assert ntc_unread('Zz Boss') = 0, 'none unread';

  -- the Edit Performance right
  assert exists (select 1 from information_schema.columns where table_name = 'board_users' and column_name = 'can_edit_performance' and is_nullable = 'NO'), 'the column';
  assert not (select can_edit_performance from board_users where name = 'Zz Rep'), 'default off';
  -- the migration's backfill function: active managers who already see Performance, nobody else; view is never granted
  insert into board_users(name, signin_hash, active, can_manage_access, can_view_performance) values
    ('Zz Mgr View',   'zz-hash-n1-4', true,  true,  true),
    ('Zz Mgr NoView', 'zz-hash-n1-5', true,  true,  false),
    ('Zz Mgr Off',    'zz-hash-n1-6', false, true,  true),
    ('Zz Plain View', 'zz-hash-n1-7', true,  false, true);
  assert not has_function_privilege('anon', 'public.acc_backfill_edit_performance()', 'execute')
     and not has_function_privilege('authenticated', 'public.acc_backfill_edit_performance()', 'execute'), 'backfill closed to the page';
  update board_users set can_edit_performance = false;
  perform acc_backfill_edit_performance();
  assert (select can_edit_performance from board_users where name = 'Zz Mgr View'), 'backfill: a manager with view gets edit';
  assert not (select can_edit_performance from board_users where name = 'Zz Mgr NoView'), 'a manager without view does not';
  assert not (select can_edit_performance from board_users where name = 'Zz Mgr Off'), 'an inactive manager does not';
  assert not (select can_edit_performance from board_users where name = 'Zz Plain View'), 'a non-manager with view does not';
  assert not (select can_view_performance from board_users where name = 'Zz Mgr NoView'), 'view is never granted';
  update board_users set can_edit_performance = false;

  -- the table check: edit without view cannot be stored by any path
  begin update board_users set can_edit_performance = true where name = 'Zz Rep'; e := null; exception when check_violation then e := 'check'; end;
  assert e = 'check', 'a direct update to edit without view is refused';
  begin insert into board_users(name, signin_hash, can_edit_performance) values ('Zz Bad', 'zz-hash-n1-8', true); e := null; exception when check_violation then e := 'check'; end;
  assert e = 'check', 'and so is an insert';
  -- adding a person who copies rights from someone with edit and view works (view comes before edit)
  perform acc_set_right('Zz Boss', v_rep, 'can_view_performance', true);
  perform acc_set_right('Zz Boss', v_rep, 'can_edit_performance', true);
  p := acc_save_person('Zz Boss', jsonb_build_object('name', 'Zz Copy', 'copy_from', v_rep), 'zz-hash-copy', 'zz-enc-copy');
  assert (p->'rights'->>'can_view_performance')::boolean and (p->'rights'->>'can_edit_performance')::boolean, 'copy_from carries both: ' || p::text;
  p := acc_save_person('Zz Boss', jsonb_build_object('name', 'Zz Copy2'), 'zz-hash-copy2', 'zz-enc-copy2');
  assert not (p->'rights'->>'can_edit_performance')::boolean, 'a plain new person has neither';
  perform acc_set_right('Zz Boss', v_rep, 'can_edit_performance', false);
  perform acc_set_right('Zz Boss', v_rep, 'can_view_performance', false);
  delete from acc_log where person = 'Zz Rep';

  -- privileges of the re-created functions
  assert not has_function_privilege('anon', 'public.acc_set_right(text,uuid,text,boolean)', 'execute') and not has_function_privilege('authenticated', 'public.acc_set_right(text,uuid,text,boolean)', 'execute')
     and not has_function_privilege('anon', 'public.acc_snapshot(text)', 'execute') and not has_function_privilege('authenticated', 'public.acc_snapshot(text)', 'execute')
     and not has_function_privilege('anon', 'public.acc_right_keys()', 'execute') and not has_function_privilege('authenticated', 'public.acc_right_keys()', 'execute'), 'closed to the page';

  begin perform acc_set_right('Zz Boss', v_rep, 'can_edit_performance', true); e := null; exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = 'Give the right to see Performance first.' and st = 'P0001', 'edit needs view: ' || coalesce(e, 'no error');
  assert not (select can_edit_performance from board_users where id = v_rep) and (select count(*) from acc_log where person_id = v_rep) = 0, 'nothing changed or logged';
  perform acc_set_right('Zz Boss', v_rep, 'can_view_performance', true);
  p := acc_set_right('Zz Boss', v_rep, 'can_edit_performance', true);
  assert (p->'rights'->>'can_edit_performance')::boolean and (select can_edit_performance from board_users where id = v_rep), 'edit on once view is on';
  assert (select count(*) from acc_log where person_id = v_rep and field = 'can_edit_performance' and old_value = 'false' and new_value = 'true') = 1, 'logged';
  p := acc_set_right('Zz Boss', v_rep, 'can_view_performance', false);
  assert not (select can_edit_performance from board_users where id = v_rep) and not (p->'rights'->>'can_edit_performance')::boolean, 'taking view takes edit';
  assert (select count(*) from acc_log where person_id = v_rep and field = 'can_edit_performance' and old_value = 'true' and new_value = 'false') = 1, 'and logs it';
  perform acc_set_right('Zz Boss', v_rep, 'can_view_performance', true);
  perform acc_set_right('Zz Boss', v_rep, 'can_view_performance', false);
  assert (select count(*) from acc_log where person_id = v_rep and field = 'can_edit_performance') = 2, 'no extra edit line when edit was already off';

  -- can_refund_sales: refused, column and values stay
  update board_users set can_refund_sales = true where id = v_rep;
  begin perform acc_set_right('Zz Boss', v_rep, 'can_refund_sales', false); e := null; exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = 'That right is not in use.' and st = 'P0001', 'refund refused: ' || coalesce(e, 'no error');
  assert (select can_refund_sales from board_users where id = v_rep), 'the value stays';
  begin perform acc_set_right('Zz Boss', v_rep, 'can_fly', true); e := null; exception when others then e := sqlerrm; end;
  assert e like '%not a right%', 'other unknown rights keep their message';

  -- the snapshot
  d := acc_snapshot('Zz Boss');
  assert jsonb_array_length(d->'rights') = 25 and d->'rights' ? 'can_edit_performance' and not d->'rights' ? 'can_refund_sales', 'rights list: ' || (d->'rights')::text;
  select z into p from jsonb_array_elements(d->'people') z where z->>'name' = 'Zz Rep';
  assert p->'rights' ? 'can_edit_performance' and not p->'rights' ? 'can_refund_sales' and (select count(*) from jsonb_object_keys(p->'rights')) = 25, 'person keys: ' || (p->'rights')::text;
  assert (select jsonb_agg(r) from jsonb_array_elements_text(d->'rights') r where r like 'can_%performance') = '["can_view_performance", "can_edit_performance"]'::jsonb, 'edit follows view';

  raise notice 'ntc_t1 ok';
end $$;
rollback;
