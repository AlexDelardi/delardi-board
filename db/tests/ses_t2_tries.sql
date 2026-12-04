-- Wrong-try limit: 5 per address, 20 together for addresses not known; one notice per crossing.
-- ses_gate reserves the try (counted as wrong at once); ses_record settles it as right or wrong.
-- Invented fixtures only (documentation address ranges). Rolled back.
begin;

-- Helper for the tests: a try that is let in and then settled as a wrong passcode (→ gate result).
create function pg_temp.wrong(p_ip text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := ses_gate(p_ip);
  if (r->>'allowed')::boolean then perform ses_record((r->>'try')::bigint, false); end if;
  return r;
end $$;

do $$
declare r jsonb; i int; ids bigint[] := '{}'; tid bigint;
begin
  delete from auth_attempts;
  delete from sec_notices;
  delete from ses_known_addresses;

  -- Per address: 4 wrong still allowed, the 5th pauses the address and writes one notice.
  for i in 1..4 loop perform pg_temp.wrong('203.0.113.1'); end loop;
  assert (ses_gate('203.0.113.1')->>'allowed')::boolean, '4 wrong tries: still allowed';
  -- (the gate call above reserved a 5th try; settle it as wrong)
  select max(id) into tid from auth_attempts where ip = '203.0.113.1';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 0, 'reserved 5th try: no notice before it is settled';
  perform ses_record(tid, false);
  r := ses_gate('203.0.113.1');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'address', '5 wrong tries: paused, scope address';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address' and ip = '203.0.113.1') = 1, 'one address notice';
  assert (select body from sec_notices where kind = 'signin_pause_address')
    = '5 wrong passcodes from one address; that address is paused for 15 minutes.', 'address notice text';
  assert (select count(*) from auth_attempts where ip = '203.0.113.1') = 5, 'a refused gate writes no row';
  perform ses_record(tid, false);
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 1, 'settling the same try again adds no notice';

  -- After 15 minutes the pause lifts.
  update auth_attempts set created_at = now() - interval '16 minutes' where ip = '203.0.113.1';
  assert (ses_gate('203.0.113.1')->>'allowed')::boolean, 'tries older than 15 minutes do not count';

  -- Gate reserves a try: returns its id, one wrong row exists for it.
  delete from auth_attempts; delete from sec_notices;
  r := ses_gate('203.0.113.2');
  assert (r->>'allowed')::boolean and (r->>'try') is not null, 'allowed gate returns a try id';
  assert (select count(*) from auth_attempts where id = (r->>'try')::bigint and ip = '203.0.113.2' and not ok) = 1, 'one wrong row exists for the reserved try';
  -- Settle right: row becomes ok, address becomes known, no notice.
  perform ses_record((r->>'try')::bigint, true);
  assert (select ok from auth_attempts where id = (r->>'try')::bigint), 'settled right: row is ok';
  assert (select last_ok_at > now() - interval '5 seconds' from ses_known_addresses where ip = '203.0.113.2'), 'settled right: address is known';
  assert (select count(*) from sec_notices) = 0, 'settled right: no notice';
  -- A later wrong settle does not change a right row and writes nothing.
  perform ses_record((r->>'try')::bigint, false);
  assert (select ok from auth_attempts where id = (r->>'try')::bigint), 'ok row is not changed by a later call';
  -- Unknown id does nothing.
  perform ses_record(-1, true); perform ses_record(-1, false);
  assert (select count(*) from auth_attempts) = 1 and (select count(*) from ses_known_addresses) = 1, 'unknown try id does nothing';

  -- Parallel guesses: 5 gate calls in a row with no settle, the 6th is refused.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  for i in 1..5 loop
    assert (ses_gate('203.0.113.3')->>'allowed')::boolean, 'reserved try ' || i || ' allowed';
  end loop;
  r := ses_gate('203.0.113.3');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'address', 'parallel: 6th gate call refused, scope address';

  -- 4 wrong settled + 5th reserved and settled right: no notice, allowed again.
  delete from auth_attempts; delete from sec_notices;
  for i in 1..4 loop perform pg_temp.wrong('203.0.113.4'); end loop;
  r := ses_gate('203.0.113.4');
  perform ses_record((r->>'try')::bigint, true);
  assert (select count(*) from sec_notices) = 0, '5th reserved try settled right: no notice';
  assert (ses_gate('203.0.113.4')->>'allowed')::boolean, '5th reserved try settled right: allowed again';

  -- 4 wrong + 5th reserved settled wrong: exactly one notice. With all 5 reserved first, still one.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  ids := '{}';
  for i in 1..5 loop ids := ids || ((ses_gate('203.0.113.5')->>'try')::bigint); end loop;
  foreach tid in array ids loop perform ses_record(tid, false); end loop;
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 1, 'five reserved then settled wrong: exactly one notice';

  -- Outside rule: 20 tries from 7 addresses that are not known (3 each), one known address.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  insert into ses_known_addresses(ip, last_ok_at) values ('198.51.100.7', now() - interval '3 days');
  for i in 1..20 loop
    perform pg_temp.wrong('203.0.113.' || (10 + (i % 7)));
  end loop;
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 0, 'three tries each: no address notice';
  r := ses_gate('203.0.113.99');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', 'an eighth outside address is paused: scope outside';
  assert (select count(*) from auth_attempts where ip = '203.0.113.99') = 0, 'refused outside try writes no row';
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

  -- Known-ness comes from ses_known_addresses, not from auth_attempts (which is pruned after 7 days).
  delete from ses_known_addresses where ip like '203.0.113.5_';
  insert into ses_known_addresses(ip, last_ok_at) values
    ('203.0.113.50', now() - interval '31 days'), ('203.0.113.51', now() - interval '29 days');
  r := ses_gate('203.0.113.50');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', '(f) last ok 31 days ago: not known';
  assert (ses_gate('203.0.113.51')->>'allowed')::boolean, '(f) last ok 29 days ago, no auth_attempts rows: known';

  -- 20 reserved (unsettled) outside tries: a further outside address is refused, a known one is allowed.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  insert into ses_known_addresses(ip, last_ok_at) values ('198.51.100.7', now() - interval '2 days');
  ids := '{}';
  for i in 1..20 loop ids := ids || ((ses_gate('203.0.113.' || (20 + (i % 7)))->>'try')::bigint); end loop;
  assert not (ses_gate('203.0.113.99')->>'allowed')::boolean, '20 reserved outside tries: outside refused';
  assert (ses_gate('198.51.100.7')->>'allowed')::boolean, '20 reserved outside tries: known allowed';

  -- (d) an address that becomes known stops being counted in the outside rule.
  tid := (select id from auth_attempts where ip = '203.0.113.21' order by id limit 1);
  perform ses_record(tid, true);
  assert (ses_gate('203.0.113.99')->>'allowed')::boolean, '(d) address became known: its tries leave the outside count';

  -- (a) outside count at 19, a known address makes 4 wrong tries: no outside trip, no outside notice.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  insert into ses_known_addresses(ip, last_ok_at) values ('198.51.100.7', now() - interval '2 days');
  for i in 1..19 loop perform pg_temp.wrong('203.0.113.' || (10 + (i % 7))); end loop;
  for i in 1..4 loop perform pg_temp.wrong('198.51.100.7'); end loop;
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 0, '(a) known address tries do not reach the outside count';
  assert (ses_gate('203.0.113.99')->>'allowed')::boolean, '(a) outside rule not tripped at 19';
  -- (b) the known address makes a 5th wrong try: address pause, one address notice, no outside notice.
  perform pg_temp.wrong('198.51.100.7');
  r := ses_gate('198.51.100.7');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'address', '(b) known address: scope address';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 1, '(b) one address notice';
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 0, '(b) no outside notice';
  -- (c) a known address with 3 wrong tries stays allowed while the outside pause is active.
  delete from auth_attempts where ip = '198.51.100.7';
  perform pg_temp.wrong('203.0.113.16');  -- the (a) gate call above reserved one try too: outside count is now 21
  assert not (ses_gate('203.0.113.99')->>'allowed')::boolean, '(c) outside pause is active';
  insert into ses_known_addresses(ip, last_ok_at) values ('198.51.100.8', now());
  for i in 1..3 loop perform pg_temp.wrong('198.51.100.8'); end loop;
  assert (ses_gate('198.51.100.8')->>'allowed')::boolean, '(c) known address with 3 wrong tries allowed during outside pause';

  -- (e) edge of the 15-minute window.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  insert into auth_attempts(ip, ok, created_at) select '203.0.113.60', false, now() - interval '14 minutes 59 seconds' from generate_series(1,5);
  assert not (ses_gate('203.0.113.60')->>'allowed')::boolean, '(e) 14:59 old counts';
  update auth_attempts set created_at = now() - interval '15 minutes 1 second';
  assert (ses_gate('203.0.113.60')->>'allowed')::boolean, '(e) 15:01 old does not count';

  -- A right try from null/empty/unknown never becomes known; null/empty is stored as 'unknown'.
  delete from auth_attempts; delete from ses_known_addresses;
  perform ses_record((ses_gate(null)->>'try')::bigint, true);
  perform ses_record((ses_gate('unknown')->>'try')::bigint, true);
  perform ses_record((ses_gate('')->>'try')::bigint, true);
  assert (select count(*) from ses_known_addresses) = 0, 'null/empty/unknown right tries never become known';
  assert (select count(*) from auth_attempts where ip = 'unknown') = 3, 'null/empty stored as unknown';

  -- Six unknown wrong tries do not trip the address rule on their own.
  delete from auth_attempts; delete from sec_notices;
  for i in 1..6 loop perform pg_temp.wrong('unknown'); end loop;
  assert (ses_gate('unknown')->>'allowed')::boolean, 'six unknown tries: no address pause';
  assert (select count(*) from sec_notices) = 0, 'six unknown tries: no notice';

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
  assert not has_function_privilege('anon', 'ses_record(bigint,boolean)', 'execute'), 'ses_record closed to anon';
  assert not has_function_privilege('authenticated', 'ses_record(bigint,boolean)', 'execute'), 'ses_record closed to signed-in';
  assert not has_table_privilege('anon', 'ses_known_addresses', 'select'), 'known addresses closed to anon';
  assert not has_table_privilege('authenticated', 'ses_known_addresses', 'select'), 'known addresses closed to signed-in';
end $$;
select ' ok' as result;
rollback;
