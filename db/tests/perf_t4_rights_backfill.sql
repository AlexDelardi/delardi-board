-- The first grant of "My performance" and "Managers' KPIs", run as the migration really runs it: the two columns are
-- taken away inside this transaction, invented people are added, and db/migrations/archive/20261221_perf_w4_1b_rights_my.sql is
-- read in whole (\i, from the repository root, where run_sql_tests.sh runs). Then: who got them, that "See Performance"
-- was never given, and that running the file again gives nothing back. Invented fixtures only (Zz names). Rolled back.
begin;
alter table public.board_users drop column can_view_my_performance;
alter table public.board_users drop column can_view_manager_kpis;   -- its table check goes with it
update public.app_tools set open_rights = '{can_view_performance}' where id = 'performance';
insert into board_users(name, signin_hash, active, can_manage_access, can_view_performance, can_edit_performance) values
  ('Zz Mgr View',   'zz-hash-b4-1', true,  true,  true,  true),
  ('Zz Mgr NoView', 'zz-hash-b4-2', true,  true,  false, false),
  ('Zz Mgr Off',    'zz-hash-b4-3', false, true,  true,  true),
  ('Zz Plain Edit', 'zz-hash-b4-4', true,  false, true,  true),
  ('Zz Plain',      'zz-hash-b4-5', true,  false, false, false);
\set QUIET on
\i db/migrations/archive/20261221_perf_w4_1b_rights_my.sql
\set QUIET off
do $$
begin
  assert (select can_view_my_performance and can_view_manager_kpis from board_users where name = 'Zz Mgr View'), 'an active administrator who sees Performance gets both';
  assert (select count(*) from board_users where name like 'Zz %' and (can_view_my_performance or can_view_manager_kpis)) = 1,
    'nobody else: not an administrator without view, not one switched off, not an editor who is not an administrator, not the floor';
  assert not (select can_view_performance from board_users where name = 'Zz Mgr NoView'), 'view is never granted';
  assert exists (select 1 from pg_constraint where conname = 'board_users_manager_kpis_needs_view'), 'the table check is there';
  assert (select open_rights from app_tools where id = 'performance') = '{can_view_performance,can_view_my_performance}', 'the tool opens with either right';
  -- rights switched off later are not given back when the file runs again
  update board_users set can_view_my_performance = false, can_view_manager_kpis = false where name = 'Zz Mgr View';
end $$;
\set QUIET on
\i db/migrations/archive/20261221_perf_w4_1b_rights_my.sql
\set QUIET off
do $$
begin
  assert not (select can_view_my_performance or can_view_manager_kpis from board_users where name = 'Zz Mgr View'), 'running the file again gives back nothing';
  assert (select open_rights from app_tools where id = 'performance') = '{can_view_performance,can_view_my_performance}', 'and the tool row is not doubled';
end $$;
select ' ok' as result;
rollback;
