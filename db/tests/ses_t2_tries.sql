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
  insert into ses_known_addresses(ip, last_ok_at) values ('198.51.100.7', now() - interval '3 days')
    on conflict (ip) do update set last_ok_at = excluded.last_ok_at;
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
  -- Known-ness comes from ses_known_addresses, not from auth_attempts (which is pruned after 7 days).
  delete from ses_known_addresses where ip like '203.0.113.5_';
  insert into ses_known_addresses(ip, last_ok_at) values
    ('203.0.113.50', now() - interval '31 days'), ('203.0.113.51', now() - interval '29 days');
  r := ses_gate('203.0.113.50');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', 'last ok 31 days ago: not known';
  assert (ses_gate('203.0.113.51')->>'allowed')::boolean, 'last ok 29 days ago, no auth_attempts rows: known';

  -- Null/unknown tries together do not trip the address rule on their own.
  delete from auth_attempts; delete from sec_notices;
  for i in 1..6 loop perform ses_record('unknown', false); end loop;
  assert (ses_gate('unknown')->>'allowed')::boolean, 'six unknown tries: no address pause';
  assert (select count(*) from sec_notices) = 0, 'six unknown tries: no notice';

  -- (a) outside count at 19, a known address makes 4 wrong tries: no outside trip, no outside notice.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  insert into ses_known_addresses(ip, last_ok_at) values ('198.51.100.7', now() - interval '2 days');
  for i in 1..19 loop perform ses_record('203.0.113.' || (10 + (i % 7)), false); end loop;
  for i in 1..4 loop perform ses_record('198.51.100.7', false); end loop;
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 0, '(a) known address tries do not reach the outside count';
  assert (ses_gate('203.0.113.99')->>'allowed')::boolean, '(a) outside rule not tripped at 19';

  -- (b) the known address makes a 5th wrong try: address pause, one address notice, no outside notice.
  perform ses_record('198.51.100.7', false);
  r := ses_gate('198.51.100.7');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'address', '(b) known address: scope address';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 1, '(b) one address notice';
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 0, '(b) no outside notice';

  -- (c) a known address with 3 wrong tries stays allowed while the outside pause is active.
  perform ses_record('203.0.113.16', false);  -- outside count reaches 20
  assert not (ses_gate('203.0.113.99')->>'allowed')::boolean, '(c) outside pause is active';
  insert into ses_known_addresses(ip, last_ok_at) values ('198.51.100.8', now()) on conflict do nothing;
  for i in 1..3 loop perform ses_record('198.51.100.8', false); end loop;
  assert (ses_gate('198.51.100.8')->>'allowed')::boolean, '(c) known address with 3 wrong tries allowed during outside pause';

  -- (d) an address that becomes known stops being counted in the outside rule.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  for i in 1..20 loop perform ses_record('203.0.113.' || (20 + (i % 7)), false); end loop;
  assert not (ses_gate('203.0.113.99')->>'allowed')::boolean, '(d) 20 outside: paused';
  perform ses_record('203.0.113.21', true);
  assert (ses_gate('203.0.113.99')->>'allowed')::boolean, '(d) one address became known: its tries leave the outside count (17 left)';
  assert (select last_ok_at > now() - interval '5 seconds' from ses_known_addresses where ip = '203.0.113.21'), '(d) right try stored in ses_known_addresses';

  -- (e) edge of the 15-minute window.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  insert into auth_attempts(ip, ok, created_at) select '203.0.113.60', false, now() - interval '14 minutes 59 seconds' from generate_series(1,5);
  assert not (ses_gate('203.0.113.60')->>'allowed')::boolean, '(e) 14:59 old counts';
  update auth_attempts set created_at = now() - interval '15 minutes 1 second';
  assert (ses_gate('203.0.113.60')->>'allowed')::boolean, '(e) 15:01 old does not count';

  -- (f) known-ness needs no auth_attempts rows (covered above with .50 / .51); a right try never records null/unknown.
  delete from ses_known_addresses;
  perform ses_record(null, true); perform ses_record('unknown', true); perform ses_record('', true);
  assert (select count(*) from ses_known_addresses) = 0, '(f) null/empty/unknown right tries never become known';

  -- null address wrong try is stored as 'unknown' (ip is not null in auth_attempts)
  delete from auth_attempts;
  perform ses_record(null, false); perform ses_record('', false);
  assert (select count(*) from auth_attempts where ip = 'unknown' and not ok) = 2, 'null/empty stored as unknown';

  -- (g) the seed: ses_seed_known() copies each address's latest ok row; it is the same call the migration runs.
  delete from auth_attempts; delete from ses_known_addresses;
  insert into auth_attempts(ip, ok, created_at) values
    ('203.0.113.70', true, now() - interval '2 days'), ('203.0.113.70', true, now() - interval '5 days'),
    ('203.0.113.71', false, now() - interval '1 day'), ('unknown', true, now() - interval '1 day'),
    ('', true, now() - interval '1 day');
  perform ses_seed_known();
  assert (select count(*) from ses_known_addresses) = 1, '(g) seed: only the real address with an ok row';
  assert (select abs(extract(epoch from (now() - interval '2 days' - last_ok_at))) < 2 from ses_known_addresses where ip = '203.0.113.70'), '(g) seed: latest ok time';
  perform ses_seed_known();
  assert (select count(*) from ses_known_addresses) = 1, '(g) seed is safe to repeat';

  assert not has_function_privilege('anon', 'ses_gate(text)', 'execute'), 'ses_gate closed to anon';
  assert not has_function_privilege('authenticated', 'ses_gate(text)', 'execute'), 'ses_gate closed to signed-in';
  assert not has_function_privilege('anon', 'ses_record(text,boolean)', 'execute'), 'ses_record closed to anon';
  assert not has_function_privilege('authenticated', 'ses_record(text,boolean)', 'execute'), 'ses_record closed to signed-in';
  assert not has_table_privilege('anon', 'ses_known_addresses', 'select'), 'known addresses closed to anon';
  assert not has_table_privilege('authenticated', 'ses_known_addresses', 'select'), 'known addresses closed to signed-in';
end $$;
select ' ok' as result;
rollback;
