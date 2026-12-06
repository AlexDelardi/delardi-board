-- Sign-in after the Board left the home service: hub-api (home/api/index.ts, the insert into "editor_sessions" in
-- the sign-in action) no longer sends can_view_board. The row must still go in, and the Board flag must come out false.
-- The insert below sends EXACTLY the keys hub-api sends at the time of writing. If that insert's key list changes,
-- mirror it here (the guard just below compares the two and fails until they match).
-- Invented fixtures only (Zz names). Rolled back.

-- The keys hub-api sends, read from the source, one per line, sorted.
\set service_keys `awk '/insert\("editor_sessions", \{/{on=1; next} on && /\}, "return=minimal"\)/{on=0} on' home/api/index.ts | tr ',' '\n' | sed -E 's/^[[:space:]]*//; s/[:[:space:]].*$//' | grep -E '^[a-z_]+$' | sort | tr '\n' ' '`
begin;
select set_config('zz.service_keys', :'service_keys', true);
do $$
declare
  v_mine text[] := array['token', 'display_name', 'expires_at', 'shared', 'ip', 'last_tool', 'last_seen_at',
                         'can_use_sales', 'can_use_stock', 'can_use_perf', 'can_use_tasks', 'can_use_access',
                         'can_view_crm', 'can_edit_crm', 'can_view_catalogue'];
  v_service text[] := string_to_array(trim(current_setting('zz.service_keys')), ' ');
  r editor_sessions%rowtype;
begin
  assert (select array_agg(k order by k) from unnest(v_mine) k) = v_service,
    format('hub-api sends other keys than this test: service %s, test %s', v_service, v_mine);
  assert not 'can_view_board' = any (v_service), 'hub-api sends can_view_board again';

  insert into editor_sessions (token, display_name, expires_at, shared, ip, last_tool, last_seen_at,
                               can_use_sales, can_use_stock, can_use_perf, can_use_tasks, can_use_access,
                               can_view_crm, can_edit_crm, can_view_catalogue)
  values ('zz-board-t2-token', 'Zz Signer', now() + interval '12 hours', true, '203.0.113.42', 'home', now(),
          true, true, true, true, true, true, true, true)
  returning * into r;

  assert r.token = 'zz-board-t2-token', 'the session row did not go in';
  assert r.can_view_board = false, format('can_view_board came out %s', r.can_view_board);
end $$;
select ' ok' as result;
rollback;
