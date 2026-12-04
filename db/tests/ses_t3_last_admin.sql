-- The last administrator cannot be lost: no change may leave zero active people with the manage-access right.
-- Invented fixtures only. Rolled back.
begin;
-- Setup only: switch every pre-existing manager off with the guard disabled, so the test controls the count itself.
alter table board_users disable trigger board_users_keep_last_admin;
update board_users set can_manage_access = false where can_manage_access;
alter table board_users enable trigger board_users_keep_last_admin;
do $$
declare
  v_boss uuid; v_rep uuid; v_msg constant text := 'This is the last administrator. Give the right to someone else first.';
  e text; st text; refused boolean;
begin
  insert into board_users(name, signin_hash, active, can_manage_access) values
    ('Zz Boss', 'zz-hash-t3-1', true, true),
    ('Zz Rep',  'zz-hash-t3-2', true, false);
  select id into v_boss from board_users where name = 'Zz Boss';
  select id into v_rep  from board_users where name = 'Zz Rep';

  -- direct changes: refused with the exact message and code
  begin update board_users set active = false where id = v_boss; e := null;
  exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = v_msg and st = 'P0001', 'switching the last administrator off is refused: ' || coalesce(e, 'no error');
  begin update board_users set can_manage_access = false where id = v_boss; e := null;
  exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = v_msg and st = 'P0001', 'taking the right from the last administrator is refused: ' || coalesce(e, 'no error');
  begin delete from board_users where id = v_boss; e := null;
  exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = v_msg and st = 'P0001', 'deleting the last administrator is refused: ' || coalesce(e, 'no error');
  assert (select active and can_manage_access from board_users where id = v_boss), 'the row is unchanged';

  -- one statement over many rows: all managers off at once is refused, even with two managers
  update board_users set can_manage_access = true where id = v_rep;
  begin update board_users set can_manage_access = false where name in ('Zz Boss', 'Zz Rep'); e := null;
  exception when others then e := sqlerrm; end;
  assert e = v_msg, 'switching every manager off in one statement is refused: ' || coalesce(e, 'no error');
  begin update board_users set active = false where name in ('Zz Boss', 'Zz Rep'); e := null;
  exception when others then e := sqlerrm; end;
  assert e = v_msg, 'switching every manager inactive in one statement is refused';
  begin delete from board_users where name in ('Zz Boss', 'Zz Rep'); e := null;
  exception when others then e := sqlerrm; end;
  assert e = v_msg, 'deleting every manager in one statement is refused';
  assert (select count(*) from board_users where name in ('Zz Boss','Zz Rep') and active and can_manage_access) = 2, 'both still managers';

  -- with two managers, one may go
  update board_users set can_manage_access = false where id = v_rep;   -- back to one manager
  update board_users set can_manage_access = true where id = v_rep;
  update board_users set active = false where id = v_boss;
  assert not (select active from board_users where id = v_boss), 'with another manager, one may be switched off';
  update board_users set active = true where id = v_boss;
  update board_users set can_manage_access = false where id = v_rep;

  -- through the Access functions: refused, row unchanged (their own guards may speak first)
  begin perform acc_set_right('Zz Boss', v_boss, 'can_manage_access', false); refused := false; exception when others then refused := true; end;
  assert refused and (select can_manage_access from board_users where id = v_boss), 'acc_set_right cannot take the last right';
  begin perform acc_save_person('Zz Boss', jsonb_build_object('person_id', v_boss, 'active', false), null, null); refused := false; exception when others then refused := true; end;
  assert refused and (select active from board_users where id = v_boss), 'acc_save_person cannot switch the last administrator off';

  -- unrelated edits are fine while sole manager
  update board_users set name = 'Zz Boss Renamed' where id = v_boss;
  assert (select name from board_users where id = v_boss) = 'Zz Boss Renamed', 'renaming the sole manager passes';
  update board_users set role = 'Zz Role' where id = v_boss;

  -- handing the right on first lets the first one go
  update board_users set can_manage_access = true where id = v_rep;
  update board_users set can_manage_access = false where id = v_boss;
  assert not (select can_manage_access from board_users where id = v_boss), 'after giving the right to someone else, switching off passes';

  -- an inactive row that holds the right is not an administrator, and may be changed freely
  update board_users set can_manage_access = true, active = false where id = v_boss;
  update board_users set can_manage_access = false where id = v_boss;
  delete from board_users where id = v_boss;
  assert (select count(*) from board_users where can_manage_access and active) = 1, 'one administrator remains';
end $$;
select ' ok' as result;
rollback;
