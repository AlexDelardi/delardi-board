-- Remembered devices: a browser that signed in before is known by the SHA-256 of a random marker and has its own
-- wrong-try allowance (5 in 15 minutes), apart from the address and outside rules.
-- Invented fixtures only (documentation address ranges, Zz names). Rolled back.
begin;

-- Fingerprints for the tests: 64 hex characters.
create function pg_temp.fp(p_n int) returns text language sql as $$ select lpad(p_n::text, 64, 'a'); $$;

-- A wrong try settled as wrong, from an address, optionally with a device fingerprint (→ gate result).
create function pg_temp.wrong(p_ip text, p_fp text default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := ses_gate(p_ip, p_fp);
  if (r->>'allowed')::boolean then perform ses_settle((r->>'try')::bigint, false, null, null, null); end if;
  return r;
end $$;

-- A right sign-in: gate (with the fingerprint it presents), then settle right offering the same fingerprint as new.
create function pg_temp.right(p_ip text, p_fp text, p_person text, p_label text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := ses_gate(p_ip, p_fp);
  return ses_settle((r->>'try')::bigint, true, p_person, p_label, p_fp);
end $$;

do $$
declare r jsonb; g jsonb; i int; tid bigint; d1 bigint; d2 bigint; t1 timestamptz;
begin
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;

  -- (a) the two calls the live service makes still resolve by argument names and answer with today's keys only.
  r := ses_gate(p_ip => '203.0.113.5');
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['allowed', 'try'], '(a) old gate: allowed and try only';
  perform ses_record(p_try => (r->>'try')::bigint, p_ok => true);
  assert (select ok from auth_attempts where id = (r->>'try')::bigint), '(a) old record settles right';
  assert (select count(*) from ses_devices) = 0, '(a) old calls create no device';
  assert (select count(*) from ses_known_addresses where ip = '203.0.113.5') = 1, '(a) old record: address known';
  r := ses_gate(p_ip => '203.0.113.5');
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['allowed', 'try'], '(a) old gate again: same keys';
  for i in 1..5 loop perform ses_gate(p_ip => '203.0.113.6'); end loop;
  r := ses_gate(p_ip => '203.0.113.6');
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['allowed', 'scope'], '(a) old refusal: allowed and scope only';
  assert r->>'scope' = 'address', '(a) old refusal: scope address';

  -- (b) a new sender signs in right with a new fingerprint: a device with label and person, one notice, no fingerprint.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  r := pg_temp.right('203.0.113.10', upper(pg_temp.fp(1)), 'Zz Anna', 'Zz Phone');
  assert (r->>'new_device')::boolean, '(b) new_device true';
  assert (select count(*) from ses_devices) = 1, '(b) one device';
  assert (select label from ses_devices) = 'Zz Phone', '(b) label stored';
  assert (select marker_hash from ses_devices) = pg_temp.fp(1), '(b) fingerprint normalised to lower case';
  assert (select count(*) from ses_device_people where person = 'Zz Anna') = 1, '(b) person attached';
  assert (select device_id from auth_attempts where ok) = (select id from ses_devices), '(b) the try carries the device id';
  assert (select count(*) from sec_notices where kind = 'new_device') = 1, '(b) one new_device notice';
  assert (select body from sec_notices where kind = 'new_device') = 'Signed in on a new device: Zz Phone.', '(b) notice text';
  assert (select person from sec_notices where kind = 'new_device') = 'Zz Anna', '(b) notice carries the person';
  assert (select count(*) from sec_notices where body like '%' || pg_temp.fp(1) || '%' or body ilike '%aaaaaaaa%') = 0, '(b) no fingerprint in notices';

  -- (c) the same fingerprint again: device true, no new device, no second notice, last_used_at moved.
  update ses_devices set last_used_at = now() - interval '10 days';
  g := ses_gate('203.0.113.10', pg_temp.fp(1));
  assert (g->>'device')::boolean and (g->>'allowed')::boolean, '(c) gate: device true';
  r := ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', pg_temp.fp(1));
  assert not (r->>'new_device')::boolean, '(c) new_device false';
  assert (select count(*) from ses_devices) = 1 and (select count(*) from sec_notices where kind = 'new_device') = 1, '(c) nothing new';
  assert (select last_used_at > now() - interval '5 seconds' from ses_devices), '(c) last_used_at moved';
  -- a second person on the same device is attached.
  perform pg_temp.right('203.0.113.10', pg_temp.fp(1), 'Zz Boris', 'Zz Phone');
  assert (select count(*) from ses_device_people) = 2, '(c) second person attached';
  perform pg_temp.right('203.0.113.10', pg_temp.fp(1), 'Zz Boris', 'Zz Phone');
  assert (select count(*) from ses_device_people) = 2, '(c) same person again: upsert, not a duplicate';

  -- (d) a remembered device: 5 wrong tries, the 6th is refused scope device, one notice; others are unaffected.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  perform pg_temp.right('203.0.113.20', pg_temp.fp(1), 'Zz Anna', 'Zz Phone');
  perform pg_temp.right('203.0.113.21', pg_temp.fp(2), 'Zz Boris', 'Zz Tablet');
  delete from sec_notices;
  for i in 1..4 loop perform pg_temp.wrong('203.0.113.22', pg_temp.fp(1)); end loop;
  assert (select count(*) from sec_notices) = 0, '(d) four wrong: no notice';
  g := ses_gate('203.0.113.22', pg_temp.fp(1));
  assert (g->>'allowed')::boolean, '(d) four wrong: still allowed';
  perform ses_settle((g->>'try')::bigint, false, null, null, null);
  r := ses_gate('203.0.113.22', pg_temp.fp(1));
  assert not (r->>'allowed')::boolean and r->>'scope' = 'device', '(d) 6th refused, scope device';
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['allowed', 'scope'], '(d) refusal keys';
  assert (select count(*) from sec_notices where kind = 'signin_pause_device') = 1, '(d) one device notice';
  assert (select body from sec_notices where kind = 'signin_pause_device')
    = '5 wrong passcodes on one remembered device; that device is paused for 15 minutes.', '(d) device notice text';
  perform ses_settle((g->>'try')::bigint, false, null, null, null);
  assert (select count(*) from sec_notices where kind = 'signin_pause_device') = 1, '(d) settling again adds no notice';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 0, '(d) no address notice for device tries';
  assert (ses_gate('203.0.113.23', pg_temp.fp(2))->>'allowed')::boolean, '(d) a different remembered device is allowed';
  assert (ses_gate('203.0.113.20')->>'allowed')::boolean, '(d) a plain known address is allowed';
  assert (ses_gate('203.0.113.22')->>'allowed')::boolean, '(d) the same address without the device is allowed';
  update auth_attempts set created_at = now() - interval '16 minutes' where device_id is not null;
  assert (ses_gate('203.0.113.22', pg_temp.fp(1))->>'allowed')::boolean, '(d) the device pause lifts after 15 minutes';

  -- Address count: a remembered device's wrong tries are its own; they do not use the allowance of a newcomer on the
  -- same address, and the newcomer's tries do not use the device's.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  for i in 1..4 loop perform pg_temp.wrong('203.0.113.30', pg_temp.fp(1)); end loop;
  for i in 1..4 loop perform pg_temp.wrong('203.0.113.30'); end loop;
  assert (ses_gate('203.0.113.30')->>'allowed')::boolean, 'address: newcomer with 4 own wrong tries is still allowed (device tries not counted)';
  perform ses_settle((select max(id) from auth_attempts), false, null, null, null);
  assert not (ses_gate('203.0.113.30')->>'allowed')::boolean, 'address: newcomer paused by its own 5 tries';
  assert (ses_gate('203.0.113.30', pg_temp.fp(1))->>'allowed')::boolean, 'address: the remembered device is judged by its own count only';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address' and ip = '203.0.113.30') = 1, 'address: newcomer notice written once';

  -- (e) 25 wrong tries from unknown addresses: outside pause active; a remembered device on an unknown address is allowed.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  for i in 1..25 loop perform pg_temp.wrong('203.0.113.' || (100 + i)); end loop;
  assert not (ses_gate('203.0.113.200')->>'allowed')::boolean, '(e) outside pause is active';
  g := ses_gate('203.0.113.200', pg_temp.fp(1));
  assert (g->>'allowed')::boolean and (g->>'device')::boolean, '(e) remembered device on an unknown address is allowed';

  -- (f) wrong tries with a device do not raise the outside count.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  for i in 1..4 loop perform pg_temp.wrong('203.0.113.40', pg_temp.fp(1)); end loop;
  for i in 1..4 loop perform pg_temp.wrong('203.0.113.41', pg_temp.fp(2)); end loop;
  assert ses_outside_count(null) = 0, '(f) device tries are not in the outside count';
  assert ses_outside_count(1000000) = 0, '(f) nor in the outside count up to an id';
  for i in 1..19 loop perform pg_temp.wrong('203.0.113.' || (50 + i)); end loop;
  assert ses_outside_count(null) = 19 and (ses_gate('203.0.113.99')->>'allowed')::boolean, '(f) 19 plain outside tries: allowed';
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 0, '(f) no outside notice from device tries';

  -- (g) unknown, malformed, forgotten and old fingerprints are treated as no device, silently.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  perform pg_temp.right('203.0.113.60', pg_temp.fp(1), 'Zz Anna', 'Zz Phone');
  perform pg_temp.right('203.0.113.61', pg_temp.fp(2), 'Zz Boris', 'Zz Tablet');
  perform pg_temp.right('203.0.113.62', pg_temp.fp(3), 'Zz Cleo', 'Zz Laptop');
  update ses_devices set forgotten_at = now() where marker_hash = pg_temp.fp(2);
  update ses_devices set last_used_at = now() - interval '91 days' where marker_hash = pg_temp.fp(3);
  assert ses_device_of(pg_temp.fp(1)) is not null and ses_device_of(upper(pg_temp.fp(1))) is not null, '(g) listed device found, either case';
  assert ses_device_of(null) is null and ses_device_of('') is null and ses_device_of('abc') is null
     and ses_device_of(repeat('a', 63)) is null and ses_device_of(repeat('a', 65)) is null
     and ses_device_of(repeat('g', 64)) is null and ses_device_of(pg_temp.fp(2)) is null
     and ses_device_of(pg_temp.fp(3)) is null and ses_device_of(pg_temp.fp(9)) is null, '(g) bad fingerprints give null';
  delete from auth_attempts;
  for i in 1..5 loop
    g := ses_gate('203.0.113.70', (array[null, 'abc', repeat('a', 63), repeat('z', 64), pg_temp.fp(9)])[i]);
    assert (g->>'allowed')::boolean and not (g->>'device')::boolean, '(g) malformed/unknown fingerprint ' || i || ': device false';
  end loop;
  assert (select count(*) from auth_attempts where device_id is not null) = 0, '(g) none of them carries a device id';
  assert not (ses_gate('203.0.113.70', 'abc')->>'allowed')::boolean, '(g) address rule applies to a sender with a bad fingerprint';
  delete from auth_attempts;
  assert not (ses_gate('203.0.113.71', pg_temp.fp(2))->>'device')::boolean, '(g) forgotten: device false';
  assert not (ses_gate('203.0.113.72', pg_temp.fp(3))->>'device')::boolean, '(g) 91 days old: device false';
  for i in 1..5 loop perform pg_temp.wrong('203.0.113.73', pg_temp.fp(2)); end loop;
  assert not (ses_gate('203.0.113.73', pg_temp.fp(2))->>'allowed')::boolean, '(g) forgotten device: address rule applies';
  assert (select count(*) from auth_attempts where ip = '203.0.113.73' and device_id is null) = 5, '(g) its tries carry no device';

  -- (h) (the 91-day device from (g) is deleted by the first right settle here, leaving 2.) a right sign-in presenting an already-listed fingerprint as new creates nothing.
  delete from auth_attempts; delete from sec_notices;
  g := ses_gate('203.0.113.80');
  r := ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', pg_temp.fp(1));
  assert not (r->>'new_device')::boolean, '(h) listed fingerprint: new_device false';
  assert (select count(*) from ses_devices) = 2 and (select count(*) from sec_notices) = 0, '(h) nothing created, no notice';
  assert (select device_id from auth_attempts where id = (g->>'try')::bigint) is null, '(h) the try is not tied to it';
  -- a forgotten fingerprint offered again is not revived either.
  g := ses_gate('203.0.113.80');
  r := ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', pg_temp.fp(2));
  assert not (r->>'new_device')::boolean and (select forgotten_at is not null from ses_devices where marker_hash = pg_temp.fp(2)), '(h) forgotten stays forgotten';
  -- malformed offered markers create nothing.
  foreach i in array array[1, 2, 3] loop
    g := ses_gate('203.0.113.81');
    r := ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', (array['abc', repeat('a', 63), repeat('x', 64)])[i]);
    assert not (r->>'new_device')::boolean, '(h) malformed offered marker ' || i || ': nothing';
  end loop;
  g := ses_gate('203.0.113.81');
  r := ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', null);
  assert not (r->>'new_device')::boolean and (select count(*) from ses_devices) = 2, '(h) null marker: nothing';

  -- (i) the outside limit is a setting.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  assert (select outside_limit from ses_settings) = 20 and (select count(*) from ses_settings) = 1, '(i) default limit 20, one row';
  update ses_settings set outside_limit = 5;
  for i in 1..5 loop perform pg_temp.wrong('203.0.113.' || (110 + i)); end loop;
  r := ses_gate('203.0.113.120');
  assert not (r->>'allowed')::boolean and r->>'scope' = 'outside', '(i) limit 5: 6th wrong try refused, scope outside';
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 1, '(i) outside notice at the limit';
  assert (select body from sec_notices where kind = 'signin_pause_outside') like '5 wrong passcodes from unknown addresses;%', '(i) notice names the limit';
  update ses_settings set outside_limit = 20;
  assert (ses_gate('203.0.113.120')->>'allowed')::boolean, '(i) limit 20: the same try is allowed';
  assert (select count(*) from ses_settings) = 1, '(i) still one settings row';
  begin insert into ses_settings (one) values (false); assert false, '(i) second settings row accepted';
  exception when check_violation then null; end;

  -- (j) a wrong try never creates a device.
  delete from auth_attempts; delete from sec_notices; delete from ses_devices;
  g := ses_gate('203.0.113.130', pg_temp.fp(7));
  r := ses_settle((g->>'try')::bigint, false, 'Zz Anna', 'Zz Phone', pg_temp.fp(7));
  assert not (r->>'new_device')::boolean and (select count(*) from ses_devices) = 0, '(j) wrong try creates no device';
  assert (select count(*) from sec_notices where kind = 'new_device') = 0, '(j) no new_device notice';

  -- (k) a device unused for 91 days is deleted by the next right settle; the device in use never is.
  perform pg_temp.right('203.0.113.140', pg_temp.fp(1), 'Zz Anna', 'Zz Phone');
  perform pg_temp.right('203.0.113.141', pg_temp.fp(2), 'Zz Boris', 'Zz Tablet');
  update ses_devices set last_used_at = now() - interval '91 days' where marker_hash = pg_temp.fp(2);
  g := ses_gate('203.0.113.142', pg_temp.fp(1));
  perform ses_settle((g->>'try')::bigint, false, null, null, null);
  assert (select count(*) from ses_devices) = 2, '(k) a wrong settle deletes nothing';
  g := ses_gate('203.0.113.142', pg_temp.fp(1));
  perform ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', null);
  assert (select array_agg(marker_hash) from ses_devices) = array[pg_temp.fp(1)], '(k) the 91-day device is deleted by a right settle';
  assert (select count(*) from ses_device_people where person = 'Zz Boris') = 0, '(k) its people go with it';
  -- the device being used in the same call survives even if its own last_used_at is old (gate let it in a moment ago).
  g := ses_gate('203.0.113.143', pg_temp.fp(1));
  update ses_devices set last_used_at = now() - interval '95 days';
  perform ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', null);
  assert (select count(*) from ses_devices) = 1 and (select last_used_at > now() - interval '5 seconds' from ses_devices), '(k) the device in use is kept and refreshed';
  -- an expired fingerprint can be registered again as a new device.
  update ses_devices set last_used_at = now() - interval '95 days';
  r := pg_temp.right('203.0.113.144', pg_temp.fp(1), 'Zz Anna', 'Zz Phone 2');
  assert (r->>'new_device')::boolean and (select label from ses_devices) = 'Zz Phone 2', '(k) expired fingerprint is registered anew';

  -- Labels: at most 60 characters; null label never crashes.
  delete from auth_attempts; delete from sec_notices; delete from ses_devices;
  perform pg_temp.right('203.0.113.150', pg_temp.fp(4), 'Zz Anna', repeat('L', 80));
  assert (select length(label) from ses_devices) = 60, 'label cut to 60 characters';
  perform pg_temp.right('203.0.113.151', pg_temp.fp(5), 'Zz Anna', null);
  perform pg_temp.right('203.0.113.152', pg_temp.fp(6), null, null);
  assert (select count(*) from ses_devices) = 3, 'null label and null person do not crash';
  assert (select count(*) from ses_device_people) = 2, 'a null person is not attached';

  -- Old calls and new calls share one story: ses_record settles like ses_settle without person, label, marker.
  delete from auth_attempts; delete from sec_notices; delete from ses_devices; delete from ses_known_addresses;
  g := ses_gate('203.0.113.160', pg_temp.fp(4));
  perform ses_record((g->>'try')::bigint, true);
  assert (select ok from auth_attempts where id = (g->>'try')::bigint) and (select count(*) from ses_devices) = 0, 'record: settles right, creates nothing';

  -- (l) nothing here is open to the public roles.
  assert not has_function_privilege('anon', 'ses_gate(text,text)', 'execute'), '(l) gate (2) closed to anon';
  assert not has_function_privilege('authenticated', 'ses_gate(text,text)', 'execute'), '(l) gate (2) closed to signed-in';
  assert not has_function_privilege('anon', 'ses_settle(bigint,boolean,text,text,text)', 'execute'), '(l) settle closed to anon';
  assert not has_function_privilege('authenticated', 'ses_settle(bigint,boolean,text,text,text)', 'execute'), '(l) settle closed to signed-in';
  assert not has_function_privilege('anon', 'ses_device_of(text)', 'execute'), '(l) device_of closed to anon';
  assert not has_function_privilege('authenticated', 'ses_device_of(text)', 'execute'), '(l) device_of closed to signed-in';
  assert not has_function_privilege('anon', 'ses_gate(text)', 'execute'), '(l) gate (1) closed to anon';
  assert not has_function_privilege('anon', 'ses_outside_count(bigint)', 'execute'), '(l) outside_count closed to anon';
  assert not has_table_privilege('anon', 'ses_devices', 'select'), '(l) devices closed to anon';
  assert not has_table_privilege('authenticated', 'ses_devices', 'select'), '(l) devices closed to signed-in';
  assert not has_table_privilege('anon', 'ses_device_people', 'select'), '(l) device people closed to anon';
  assert not has_table_privilege('authenticated', 'ses_device_people', 'select'), '(l) device people closed to signed-in';
  assert not has_table_privilege('anon', 'ses_settings', 'select'), '(l) settings closed to anon';
  assert not has_table_privilege('authenticated', 'ses_settings', 'select'), '(l) settings closed to signed-in';
  assert (select relrowsecurity from pg_class where oid = 'public.ses_devices'::regclass)
     and (select relrowsecurity from pg_class where oid = 'public.ses_device_people'::regclass)
     and (select relrowsecurity from pg_class where oid = 'public.ses_settings'::regclass), '(l) row security on';
end $$;
select ' ok' as result;
rollback;
