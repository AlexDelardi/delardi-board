-- Wrong-try limit: 5 per address, 20 together for addresses not known; one notice per crossing.
-- Invented fixtures only (documentation address ranges). Rolled back.
begin;
do $$
declare r jsonb; i int; a text;
begin
  delete from auth_attempts;
  delete from sec_notices;

  -- Per address: 4 wrong still allowed, the 5th pauses the address and writes one notice.
  for i in 1..4 loop perform ses_record('203.0.113.1', false); end loop;
  assert (ses_gate('203.0.113.1')->>'allowed')::boolean, '4 wrong tries: still allowed';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 0, '4 wrong tries: no notice yet';
  perform ses_record('203.0.113.1', false);
  r := ses_gate('203.0.113.1');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'address', '5 wrong tries: paused, scope address';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address' and ip = '203.0.113.1') = 1, 'one address notice';
  assert (select body from sec_notices where kind = 'signin_pause_address')
    = '5 wrong passcodes from one address; that address is paused for 15 minutes.', 'address notice text';
  perform ses_record('203.0.113.1', false);
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 1, 'a 6th try does not write a second notice';

  -- After 15 minutes the pause lifts.
  update auth_attempts set created_at = now() - interval '16 minutes' where ip = '203.0.113.1';
  assert (ses_gate('203.0.113.1')->>'allowed')::boolean, 'tries older than 15 minutes do not count';

  -- A right try is recorded and writes no notice.
  perform ses_record('203.0.113.2', true);
  assert (select count(*) from auth_attempts where ip = '203.0.113.2' and ok) = 1, 'a right try is recorded';

  -- Outside rule: 21 wrong tries from 7 addresses that are not known, one known address.
  delete from auth_attempts; delete from sec_notices;
  insert into auth_attempts(ip, ok, created_at) values ('198.51.100.7', true, now() - interval '3 days');
  for i in 1..21 loop
    perform ses_record('203.0.113.' || (10 + (i % 7)), false);
  end loop;
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 0, 'three tries each: no address notice';
  r := ses_gate('203.0.113.99');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', 'an eighth outside address is paused: scope outside';
  assert (ses_gate('198.51.100.7')->>'allowed')::boolean, 'a known address is still allowed';
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 1, 'one outside notice';
  assert (select body from sec_notices where kind = 'signin_pause_outside')
    = '20 wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.', 'outside notice text';
  assert (select ip from sec_notices where kind = 'signin_pause_outside') is not null, 'outside notice carries the address';

  -- Null, empty and 'unknown' addresses follow the outside rule.
  r := ses_gate(null);
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', 'null address: outside rule';
  r := ses_gate('unknown');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', 'unknown address: outside rule';
  r := ses_gate('');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', 'empty address: outside rule';

  -- An ok row older than 30 days does not make an address known.
  insert into auth_attempts(ip, ok, created_at) values ('203.0.113.50', true, now() - interval '31 days');
  r := ses_gate('203.0.113.50');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', 'ok 31 days ago: not known';
  insert into auth_attempts(ip, ok, created_at) values ('203.0.113.51', true, now() - interval '29 days');
  assert (ses_gate('203.0.113.51')->>'allowed')::boolean, 'ok 29 days ago: known';

  -- Null/unknown tries together do not trip the address rule on their own.
  delete from auth_attempts; delete from sec_notices;
  for i in 1..6 loop perform ses_record('unknown', false); end loop;
  assert (ses_gate('unknown')->>'allowed')::boolean, 'six unknown tries: no address pause';
  assert (select count(*) from sec_notices) = 0, 'six unknown tries: no notice';

  assert not has_function_privilege('anon', 'ses_gate(text)', 'execute'), 'ses_gate closed to anon';
  assert not has_function_privilege('authenticated', 'ses_gate(text)', 'execute'), 'ses_gate closed to signed-in';
  assert not has_function_privilege('anon', 'ses_record(text,boolean)', 'execute'), 'ses_record closed to anon';
  assert not has_function_privilege('authenticated', 'ses_record(text,boolean)', 'execute'), 'ses_record closed to signed-in';
end $$;
select ' ok' as result;
rollback;
