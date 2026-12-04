-- Session check in the database: 8-hour life, 30 idle minutes, a notice table for the security desk.
-- Invented fixtures only. Rolled back.
begin;
do $$
declare r jsonb; t0 timestamptz; t1 timestamptz; nid bigint;
begin
  insert into editor_sessions(token, display_name, expires_at, shared, last_seen_at) values
    ('zz-ses-active-0000000000001', 'Zz Rep', now() + interval '5 hours', true, now() - interval '29 minutes'),
    ('zz-ses-idle-000000000000002', 'Zz Rep', now() + interval '5 hours', true, now() - interval '31 minutes'),
    ('zz-ses-expired-000000000003', 'Zz Rep', now() - interval '1 minute', true, now()),
    ('zz-ses-notshared-0000000004', 'Zz Rep', now() + interval '5 hours', false, now()),
    ('zz-ses-fresh-00000000000005', 'Zz Rep', now() + interval '5 hours', true, now() - interval '30 seconds'),
    ('zz-ses-stale-00000000000006', 'Zz Rep', now() + interval '5 hours', true, now() - interval '5 minutes');

  r := ses_check('zz-ses-active-0000000000001', 'sales');
  assert (r->>'ok')::boolean and r->>'name' = 'Zz Rep' and r->>'expires_at' is not null, 'inside the idle window: ok, with the name';

  r := ses_check('zz-ses-idle-000000000000002', 'sales');
  assert not (r->>'ok')::boolean and r->>'reason' = 'idle', 'idle too long: idle';
  assert (select count(*) from editor_sessions where token = 'zz-ses-idle-000000000000002') = 0, 'idle: the row is deleted';

  r := ses_check('zz-ses-expired-000000000003', 'sales');
  assert not (r->>'ok')::boolean and r->>'reason' = 'expired', 'past its life: expired';
  assert (select count(*) from editor_sessions where token = 'zz-ses-expired-000000000003') = 0, 'expired: the row is deleted';

  r := ses_check('zz-ses-notshared-0000000004', 'sales');
  assert not (r->>'ok')::boolean and r->>'reason' = 'unknown', 'not a shared session: unknown';
  assert (select count(*) from editor_sessions where token = 'zz-ses-notshared-0000000004') = 1, 'not shared: the row stays';

  r := ses_check('short', 'sales');
  assert not (r->>'ok')::boolean and r->>'reason' = 'unknown', 'short token: unknown';
  r := ses_check('zz-ses-nothing-like-this-0', 'sales');
  assert r->>'reason' = 'unknown', 'no such row: unknown';

  select last_seen_at into t0 from editor_sessions where token = 'zz-ses-fresh-00000000000005';
  perform ses_check('zz-ses-fresh-00000000000005', 'stock');
  select last_seen_at into t1 from editor_sessions where token = 'zz-ses-fresh-00000000000005';
  assert t0 = t1, 'seen less than a minute ago: last_seen_at unchanged';
  assert (select last_tool from editor_sessions where token = 'zz-ses-fresh-00000000000005') = 'stock', 'last_tool is recorded';

  perform ses_check('zz-ses-stale-00000000000006', 'sales');
  select last_seen_at into t1 from editor_sessions where token = 'zz-ses-stale-00000000000006';
  assert abs(extract(epoch from (now() - t1))) < 2, 'seen over a minute ago: last_seen_at moves to now';

  nid := sec_notice('test', 'Zz body', '203.0.113.5', null);
  assert nid is not null, 'a notice returns its id';
  assert (select read_at is null from sec_notices where id = nid), 'a new notice is unread';

  assert not has_function_privilege('anon', 'ses_check(text,text)', 'execute'), 'ses_check closed to anon';
  assert not has_function_privilege('authenticated', 'ses_check(text,text)', 'execute'), 'ses_check closed to signed-in';
  assert not has_function_privilege('anon', 'sec_notice(text,text,text,text)', 'execute'), 'sec_notice closed to anon';
  assert not has_table_privilege('anon', 'sec_notices', 'select'), 'notices closed to anon';
  assert not has_table_privilege('authenticated', 'sec_notices', 'select'), 'notices closed to signed-in';
end $$;
select ' ok' as result;
rollback;
