-- The Edit Performance backfill, run as the migration really runs it: the column is taken away inside this transaction,
-- invented people are added, and db/migrations/archive/20261212_dev_2_access.sql is read in whole (\i, from the repository root,
-- where run_sql_tests.sh runs). Then: who got Edit, that View was never given, that the backfill function is gone, and
-- that running the file again gives back nothing. Invented fixtures only (Zz names). Rolled back.
begin;
alter table public.board_users drop column can_edit_performance;   -- its table check goes with it
insert into board_users(name, signin_hash, active, can_manage_access, can_view_performance) values
  ('Zz Mgr View',   'zz-hash-bf-1', true,  true,  true),
  ('Zz Mgr NoView', 'zz-hash-bf-2', true,  true,  false),
  ('Zz Mgr Off',    'zz-hash-bf-3', false, true,  true),
  ('Zz Plain View', 'zz-hash-bf-4', true,  false, true);
\set QUIET on
\i db/migrations/archive/20261212_dev_2_access.sql
\set QUIET off
do $$
begin
  assert (select can_edit_performance from board_users where name = 'Zz Mgr View'), 'backfill: an active manager with view gets edit';
  assert not (select can_edit_performance from board_users where name = 'Zz Mgr NoView'), 'a manager without view does not';
  assert not (select can_edit_performance from board_users where name = 'Zz Mgr Off'), 'an inactive manager does not';
  assert not (select can_edit_performance from board_users where name = 'Zz Plain View'), 'a non-manager with view does not';
  assert not (select can_view_performance from board_users where name = 'Zz Mgr NoView'), 'view is never granted';
  assert exists (select 1 from pg_constraint where conname = 'board_users_edit_perf_needs_view'), 'the table check is there';
  assert to_regprocedure('public.acc_backfill_edit_performance()') is null, 'the backfill function is dropped after it ran';
  -- the right switched off later is not given back when the file runs again
  update board_users set can_edit_performance = false where name = 'Zz Mgr View';
end $$;
\set QUIET on
\i db/migrations/archive/20261212_dev_2_access.sql
\set QUIET off
do $$
begin
  assert not (select can_edit_performance from board_users where name = 'Zz Mgr View'), 'running the file again gives back nothing';
  assert to_regprocedure('public.acc_backfill_edit_performance()') is null, 'and leaves no backfill function';
end $$;
select ' ok' as result;
rollback;
