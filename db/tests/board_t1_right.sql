-- The Board is retired: its right leaves the Access tool's list, its column and its values stay.
-- Invented fixtures only (Zz names). Rolled back.
begin;
do $$
declare
  d jsonb; p jsonb; e text; st text; v_old uuid; v_boss uuid;
begin
  insert into board_users(name, signin_hash, active, can_manage_access, can_view_logins) values
    ('Zz Boss', 'zz-hash-b1-1', true, true, true) returning id into v_boss;
  -- someone who still holds the old right, as in production
  insert into board_users(name, signin_hash, active, can_view_board) values ('Zz Old', 'zz-hash-b1-2', true, true) returning id into v_old;
  delete from acc_log;

  -- the list the tool manages: 29 keys (two more since wave 4.1, one since cat_state_01, one since ast_02, one since lbl_02), none of them the Board's
  assert cardinality(acc_right_keys()) = 29 and not 'can_view_board' = any (acc_right_keys()), 'keys: ' || array_to_string(acc_right_keys(), ',');

  -- switching it is refused with the same sentence as the unused refund right, and nothing changes
  begin perform acc_set_right('Zz Boss', v_old, 'can_view_board', false); e := null; exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = 'That right is not in use.' and st = 'P0001', 'refused on: ' || coalesce(e, 'nothing');
  begin perform acc_set_right('Zz Boss', v_old, 'can_view_board', true); e := null; exception when others then e := sqlerrm; end;
  assert e = 'That right is not in use.', 'refused on: ' || coalesce(e, 'nothing');
  assert (select can_view_board from board_users where id = v_old), 'the value stays';
  assert not exists (select 1 from acc_log where field = 'can_view_board'), 'nothing is logged';

  -- an unknown right still gets its own sentence
  begin perform acc_set_right('Zz Boss', v_old, 'can_nothing', true); e := null; exception when others then e := sqlerrm; end;
  assert e = 'That is not a right this tool manages.', 'unknown right: ' || coalesce(e, 'nothing');

  -- the snapshot lists the holder without error, and shows no Board right
  d := acc_snapshot('Zz Boss');
  assert jsonb_array_length(d->'rights') = 29 and not d->'rights' ? 'can_view_board', 'snapshot rights: ' || (d->'rights')::text;
  select z into p from jsonb_array_elements(d->'people') z where z->>'name' = 'Zz Old';
  assert p is not null and not p->'rights' ? 'can_view_board' and (select count(*) from jsonb_object_keys(p->'rights')) = 29, 'the holder is listed: ' || coalesce(p::text, 'missing');

  -- the old login log: rows filed under the Board (and any tool name nobody knows) are kept and listed without error
  insert into usage_logins(at, who, tool) values (now() - interval '1 hour', 'Zz Old', 'board'), (now() - interval '2 hours', 'Zz Old', 'zz-gone');
  d := acc_logins('Zz Boss', 30);
  assert (select count(*) from jsonb_array_elements(d->'recent') z where z->>'who' = 'Zz Old' and z->>'tool' in ('board', 'zz-gone')) = 2, 'old rows listed: ' || (d->'recent')::text;
  assert not d->'tools' ? 'board', 'no Board column: ' || (d->'tools')::text;

  -- the column stays, and a new person no longer starts with the old right
  insert into board_users(name, signin_hash) values ('Zz Fresh', 'zz-hash-b1-3');
  assert not (select can_view_board from board_users where name = 'Zz Fresh') and (select can_view_board from board_users where id = v_old), 'default is off for new people, old values stay';

  -- the new functions are closed to the page
  assert not has_function_privilege('anon', 'public.acc_right_keys()', 'execute') and not has_function_privilege('authenticated', 'public.acc_right_keys()', 'execute')
     and not has_function_privilege('anon', 'public.acc_set_right(text,uuid,text,boolean)', 'execute') and not has_function_privilege('authenticated', 'public.acc_set_right(text,uuid,text,boolean)', 'execute'), 'closed to the page';

  raise notice 'board_t1 ok';
end $$;
rollback;
