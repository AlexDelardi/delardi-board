-- Session check in the database: 8-hour life, 30 idle minutes, a notice table for the security desk.
-- Invented fixtures only. Rolled back.
begin;
do $$
declare r jsonb; t0 timestamptz; t1 timestamptz; nid bigint; x0 xid; x1 xid;
begin
  -- people: one active, one switched off (none can manage access); a third name has no person row at all
  insert into board_users(name, signin_hash, active) values ('Zz Rep', 'zz-h1', true), ('Zz Off', 'zz-h2', false);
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
  assert (select last_tool from editor_sessions where token = 'zz-ses-fresh-00000000000005') = 'inventory', 'last_tool is recorded (stock is stored as inventory)';

  perform ses_check('zz-ses-stale-00000000000006', 'sales');
  select last_seen_at into t1 from editor_sessions where token = 'zz-ses-stale-00000000000006';
  assert abs(extract(epoch from (now() - t1))) < 2, 'seen over a minute ago: last_seen_at moves to now';

  -- a person switched off, or missing: the session ends
  insert into editor_sessions(token, display_name, expires_at, shared, last_seen_at) values
    ('zz-ses-off-0000000000000007', 'Zz Off', now() + interval '5 hours', true, now()),
    ('zz-ses-noone-00000000000008', 'Zz Nobody', now() + interval '5 hours', true, now());
  r := ses_check('zz-ses-off-0000000000000007', 'sales');
  assert not (r->>'ok')::boolean and r->>'reason' = 'unknown', 'switched-off person: unknown';
  assert (select count(*) from editor_sessions where token = 'zz-ses-off-0000000000000007') = 0, 'switched-off person: row gone';
  r := ses_check('zz-ses-noone-00000000000008', 'sales');
  assert not (r->>'ok')::boolean and r->>'reason' = 'unknown', 'missing person: unknown';
  assert (select count(*) from editor_sessions where token = 'zz-ses-noone-00000000000008') = 0, 'missing person: row gone';

  -- a session from before the rule has no last_seen_at: not idle, gets stamped
  insert into editor_sessions(token, display_name, expires_at, shared, last_seen_at) values
    ('zz-ses-null-000000000000009', 'Zz Rep', now() + interval '5 hours', true, null);
  r := ses_check('zz-ses-null-000000000000009', 'sales');
  assert (r->>'ok')::boolean, 'empty last_seen_at: ok';
  select last_seen_at into t1 from editor_sessions where token = 'zz-ses-null-000000000000009';
  assert t1 is not null and abs(extract(epoch from (now() - t1))) < 2, 'empty last_seen_at: now set';

  -- exact edges: the idle rule is strictly older than 30 minutes (exactly 30 is fine); exactly at expires_at is expired
  insert into editor_sessions(token, display_name, expires_at, shared, last_seen_at) values
    ('zz-ses-edge30-0000000000010', 'Zz Rep', now() + interval '5 hours', true, now() - interval '30 minutes'),
    ('zz-ses-edgeexp-000000000011', 'Zz Rep', now(), true, now());
  r := ses_check('zz-ses-edge30-0000000000010', 'sales');
  assert (r->>'ok')::boolean, 'idle exactly 30 minutes (now() is fixed in a transaction): not yet idle';
  r := ses_check('zz-ses-edgeexp-000000000011', 'sales');
  assert r->>'reason' = 'expired', 'exactly at expires_at: expired';

  -- no write when nothing changed (same tool, seen under a minute ago): the row version (xmin) stays
  insert into editor_sessions(token, display_name, expires_at, shared, last_seen_at, last_tool) values
    ('zz-ses-nowrite-000000000012', 'Zz Rep', now() + interval '5 hours', true, now() - interval '10 seconds', 'inventory');
  select xmin into x0 from editor_sessions where token = 'zz-ses-nowrite-000000000012';
  perform ses_check('zz-ses-nowrite-000000000012', 'stock');
  select xmin into x1 from editor_sessions where token = 'zz-ses-nowrite-000000000012';
  assert x0 = x1, 'same tool within a minute: no new row version';
  -- an empty tool never overwrites a known one, and writes nothing either
  perform ses_check('zz-ses-nowrite-000000000012', null);
  perform ses_check('zz-ses-nowrite-000000000012', '');
  select xmin into x1 from editor_sessions where token = 'zz-ses-nowrite-000000000012';
  assert x0 = x1 and (select last_tool from editor_sessions where token = 'zz-ses-nowrite-000000000012') = 'inventory', 'null or empty tool keeps last_tool';
  -- a different tool is written
  perform ses_check('zz-ses-nowrite-000000000012', 'crm');
  assert (select last_tool from editor_sessions where token = 'zz-ses-nowrite-000000000012') = 'crm', 'a new tool is recorded';

  nid := sec_notice('test', 'Zz body', '203.0.113.5', null);
  assert nid is not null, 'a notice returns its id';
  assert (select read_at is null from sec_notices where id = nid), 'a new notice is unread';

  assert not has_function_privilege('anon', 'ses_check(text,text)', 'execute'), 'ses_check closed to anon';
  assert not has_function_privilege('authenticated', 'ses_check(text,text)', 'execute'), 'ses_check closed to signed-in';
  assert not has_function_privilege('anon', 'sec_notice(text,text,text,text,jsonb)', 'execute'), 'sec_notice closed to anon';
  assert not has_function_privilege('authenticated', 'sec_notice(text,text,text,text,jsonb)', 'execute'), 'sec_notice closed to signed-in';
  assert not has_table_privilege('anon', 'sec_notices', 'select'), 'notices closed to anon';
  assert not has_table_privilege('authenticated', 'sec_notices', 'select'), 'notices closed to signed-in';
end $$;
select ' ok' as result;
rollback;
