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

-- Makes a device look unused for p_days: its last_used_at and every try it carried move back.
create function pg_temp.age(p_fp text, p_days int) returns void language sql as $$
  update auth_attempts set created_at = now() - make_interval(days => p_days)
   where device_id = (select id from ses_devices where marker_hash = p_fp);
  update ses_devices set last_used_at = now() - make_interval(days => p_days) where marker_hash = p_fp;
$$;

do $$
declare r jsonb; g jsonb; i int; tid bigint; d1 bigint; d2 bigint; t1 timestamptz;
begin
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  -- People: devices are remembered only for creators who are active in board_users. One manager is kept untouched so
  -- the last-administrator guard is never in play.
  insert into board_users(name, signin_hash, active, can_manage_access) values
    ('Zz Boss', 'zz-hash-dev-0', true, true), ('Zz Anna', 'zz-hash-dev-1', true, false),
    ('Zz Boris', 'zz-hash-dev-2', true, false), ('Zz Cleo', 'zz-hash-dev-3', true, false);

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
    = '5 wrong passcodes on one remembered device (#' || (select id from ses_devices where marker_hash = pg_temp.fp(1)) || '); that device is paused for 15 minutes.', '(d) device notice text (with the device number)';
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
  perform pg_temp.age(pg_temp.fp(3), 91);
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
  perform pg_temp.age(pg_temp.fp(2), 91);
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
  perform pg_temp.age(pg_temp.fp(1), 95);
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

  -- (m) at most 8 live devices per creator: the 9th forgets the least recently used one of that person's.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  for i in 21..28 loop perform pg_temp.right('203.0.113.' || (100 + i), pg_temp.fp(i), 'Zz Anna', 'Zz Phone ' || i); end loop;
  perform pg_temp.right('203.0.113.131', pg_temp.fp(31), 'Zz Boris', 'Zz Tablet');
  for i in 21..28 loop
    assert ses_device_of(pg_temp.fp(i)) is not null, '(m) device ' || i || ' remembered (8 live)';
  end loop;
  perform pg_temp.age(pg_temp.fp(21), 5); perform pg_temp.age(pg_temp.fp(22), 6); perform pg_temp.age(pg_temp.fp(23), 20);
  assert (select created_by from ses_devices where marker_hash = pg_temp.fp(21)) = 'Zz Anna', '(m) created_by is the person of the sign-in';
  r := pg_temp.right('203.0.113.140', pg_temp.fp(29), 'Zz Anna', 'Zz Phone 29');
  assert (r->>'new_device')::boolean, '(m) the 9th device is created';
  assert ses_device_of(pg_temp.fp(23)) is null and (select forgotten_at is not null from ses_devices where marker_hash = pg_temp.fp(23)), '(m) the least recently used one is forgotten';
  for i in 21..22 loop assert ses_device_of(pg_temp.fp(i)) is not null, '(m) device ' || i || ' still remembered'; end loop;
  for i in 24..29 loop assert ses_device_of(pg_temp.fp(i)) is not null, '(m) device ' || i || ' still remembered'; end loop;
  assert ses_device_of(pg_temp.fp(31)) is not null, '(m) another person''s device untouched';
  assert (select count(*) from sec_notices where kind = 'new_device' and body like '%Zz Phone 29%') = 1
     and (select count(*) from sec_notices where kind = 'device_dropped' and person = 'Zz Anna' and body like '%Zz Phone 23.') = 1
     and (select count(*) from sec_notices where body like '%forgot%') = 1, '(m) the new_device notice, and since wave 6 one that names the device that made room';
  -- a null creator is remembered as before.
  perform pg_temp.right('203.0.113.141', pg_temp.fp(32), null, 'Zz Laptop');
  assert (select created_by from ses_devices where marker_hash = pg_temp.fp(32)) is null and ses_device_of(pg_temp.fp(32)) is not null, '(m) null creator: remembered';

  -- (n) a device whose creator is switched off or removed is treated as no device, silently. The real flow: the
  -- gate says device false; the service then offers a FRESH fingerprint, which becomes a new device of the new person.
  delete from sec_notices;
  perform pg_temp.right('203.0.113.142', pg_temp.fp(41), 'Zz Cleo', 'Zz Laptop');
  assert ses_device_of(pg_temp.fp(41)) is not null, '(n) creator active: remembered';
  update board_users set active = false where name = 'Zz Cleo';
  assert ses_device_of(pg_temp.fp(41)) is null, '(n) creator switched off: not remembered';
  delete from sec_notices;
  g := ses_gate('203.0.113.143', pg_temp.fp(41));
  assert (g->>'allowed')::boolean and not (g->>'device')::boolean, '(n) gate: device false, no error';
  r := ses_settle((g->>'try')::bigint, true, 'Zz Boris', 'Zz Phone', pg_temp.fp(42));
  assert (r->>'new_device')::boolean, '(n) a fresh fingerprint creates a new device';
  assert (select created_by from ses_devices where marker_hash = pg_temp.fp(42)) = 'Zz Boris', '(n) the new device belongs to the person who signed in';
  assert (select count(*) from sec_notices where kind = 'new_device') = 1, '(n) one new_device notice';
  assert (select created_by = 'Zz Cleo' and forgotten_at is null from ses_devices where marker_hash = pg_temp.fp(41)), '(n) the old row is untouched';
  assert ses_device_of(pg_temp.fp(41)) is null and ses_device_of(pg_temp.fp(42)) is not null, '(n) old not remembered, new remembered';
  -- Safety property: an already-listed fingerprint offered as new creates nothing.
  g := ses_gate('203.0.113.144');
  r := ses_settle((g->>'try')::bigint, true, 'Zz Boris', 'Zz Phone', pg_temp.fp(41));
  assert not (r->>'new_device')::boolean and (select count(*) from ses_devices where marker_hash = pg_temp.fp(41)) = 1, '(n) listed fingerprint offered as new: nothing';
  update board_users set active = true where name = 'Zz Cleo';
  assert ses_device_of(pg_temp.fp(41)) is not null, '(n) creator switched on again: remembered again';
  delete from board_users where name = 'Zz Cleo';
  assert ses_device_of(pg_temp.fp(41)) is null, '(n) creator removed: not remembered';

  -- (o) a device deleted between the gate and the settle: the right sign-in still works, as a sign-in with no device.
  delete from auth_attempts; delete from sec_notices; delete from ses_devices;
  perform pg_temp.right('203.0.113.150', pg_temp.fp(51), 'Zz Anna', 'Zz Phone');
  g := ses_gate('203.0.113.151', pg_temp.fp(51));
  assert (g->>'device')::boolean, '(o) device remembered at the gate';
  delete from ses_devices where marker_hash = pg_temp.fp(51);
  r := ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', null);
  assert not (r->>'new_device')::boolean and (select ok and device_id is null from auth_attempts where id = (g->>'try')::bigint), '(o) vanished device, no marker: right, no device, no error';
  g := ses_gate('203.0.113.151', pg_temp.fp(51));
  assert not (g->>'device')::boolean, '(o) the device is gone';
  perform pg_temp.right('203.0.113.152', pg_temp.fp(52), 'Zz Anna', 'Zz Phone');
  g := ses_gate('203.0.113.153', pg_temp.fp(52));
  delete from ses_devices where marker_hash = pg_temp.fp(52);
  r := ses_settle((g->>'try')::bigint, true, 'Zz Anna', 'Zz Phone', pg_temp.fp(53));
  assert (r->>'new_device')::boolean and (select device_id = (select id from ses_devices where marker_hash = pg_temp.fp(53)) from auth_attempts where id = (g->>'try')::bigint), '(o) vanished device with a fresh marker: new-device sign-in';
  -- the 90-day delete spares a device that has a try in the last 15 minutes.
  perform pg_temp.right('203.0.113.154', pg_temp.fp(54), 'Zz Boris', 'Zz Tablet');
  g := ses_gate('203.0.113.155', pg_temp.fp(54));
  update ses_devices set last_used_at = now() - interval '91 days' where marker_hash = pg_temp.fp(54);
  perform pg_temp.right('203.0.113.156', pg_temp.fp(55), 'Zz Anna', 'Zz Phone');
  assert exists (select 1 from ses_devices where marker_hash = pg_temp.fp(54)), '(o) a device with a recent try is not deleted by another sender''s right settle';
  r := ses_settle((g->>'try')::bigint, true, 'Zz Boris', 'Zz Tablet', null);
  assert (select count(*) from ses_device_people where person = 'Zz Boris') = 1, '(o) its own settle then works';

  -- (p) the outside limit lowered while the count is already above it: the settled try still writes the notice, once.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses;
  for i in 1..8 loop perform pg_temp.wrong('203.0.113.' || (160 + i)); end loop;
  g := ses_gate('203.0.113.170');
  update ses_settings set outside_limit = 5;
  perform ses_settle((g->>'try')::bigint, false, null, null, null);
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 1, '(p) lowered limit: one outside notice';
  perform ses_settle((g->>'try')::bigint, false, null, null, null);
  assert (select count(*) from sec_notices where kind = 'signin_pause_outside') = 1, '(p) settling again adds none';
  update ses_settings set outside_limit = 20;

  -- (q) a wrong try with a device leaves the device's last_used_at alone and does not make the address known.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  perform pg_temp.right('203.0.113.180', pg_temp.fp(61), 'Zz Anna', 'Zz Phone');
  update ses_devices set last_used_at = now() - interval '10 days';
  perform pg_temp.wrong('203.0.113.181', pg_temp.fp(61));
  assert (select last_used_at < now() - interval '9 days' from ses_devices), '(q) wrong try: last_used_at unchanged';
  assert not exists (select 1 from ses_known_addresses where ip = '203.0.113.181'), '(q) wrong try: address not known';

  -- (r) wrong DEVICE tries sent from a known address must not use up that address's own allowance.
  insert into ses_known_addresses(ip, last_ok_at) values ('203.0.113.182', now());
  for i in 1..5 loop perform pg_temp.wrong('203.0.113.182', pg_temp.fp(61)); end loop;
  assert not (ses_gate('203.0.113.182', pg_temp.fp(61))->>'allowed')::boolean, '(r) the device is paused';
  assert (ses_gate('203.0.113.182')->>'allowed')::boolean, '(r) a plain known address is allowed though its device tries were wrong';
  assert (select count(*) from sec_notices where kind = 'signin_pause_address') = 0, '(r) no address notice';

  -- (s) two devices on one address, each reaching 5 wrong tries: two notices, each naming its own device number.
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  perform pg_temp.right('203.0.113.190', pg_temp.fp(71), 'Zz Anna', 'Zz Phone');
  perform pg_temp.right('203.0.113.190', pg_temp.fp(72), 'Zz Boris', 'Zz Tablet');
  delete from sec_notices;
  for i in 1..5 loop perform pg_temp.wrong('203.0.113.191', pg_temp.fp(71)); perform pg_temp.wrong('203.0.113.191', pg_temp.fp(72)); end loop;
  assert (select count(*) from sec_notices where kind = 'signin_pause_device') = 2, '(s) two devices, two notices';
  assert (select count(distinct body) from sec_notices where kind = 'signin_pause_device') = 2, '(s) the notices differ by device number';
  assert (select count(*) from sec_notices where body like '%' || pg_temp.fp(71) || '%' or body like '%' || pg_temp.fp(72) || '%') = 0, '(s) no fingerprint in notices';

  -- (t) one allowance per creator: 40 wrong tries across all devices a person created in the last 24 hours, forgotten
  -- ones included (dev_t4 covers older and shared devices).
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  for i in 81..88 loop perform pg_temp.right('203.0.113.' || (i + 100), pg_temp.fp(i), 'Zz Anna', 'Zz Phone ' || i); end loop;
  perform pg_temp.right('203.0.113.230', pg_temp.fp(91), 'Zz Boris', 'Zz Tablet');
  perform pg_temp.right('203.0.113.231', pg_temp.fp(92), null, 'Zz Laptop');
  delete from sec_notices;
  for i in 81..88 loop
    for j in 1..5 loop perform pg_temp.wrong('203.0.113.232', pg_temp.fp(i)); end loop;
  end loop;
  assert (select count(*) from sec_notices where kind = 'signin_pause_person' and person = 'Zz Anna') = 1, '(t) one shared-allowance notice at the 40th wrong try';
  assert (select body from sec_notices where person = 'Zz Anna' and kind = 'signin_pause_person')
    = '40 wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.', '(t) shared notice text';
  assert (select count(*) from sec_notices where kind = 'signin_pause_device') = 8, '(t) 8 per-device notices';
  assert (select count(*) from sec_notices where body like '%' || pg_temp.fp(81) || '%') = 0, '(t) no fingerprint in notices';
  -- a 9th device made by the same person (forgets the least recently used of the first 8)
  r := pg_temp.right('203.0.113.233', pg_temp.fp(89), 'Zz Anna', 'Zz Phone 89');
  assert (r->>'new_device')::boolean and (select count(*) from ses_devices where created_by = 'Zz Anna' and forgotten_at is not null) = 1, '(t) the 9th device forgets one';
  g := ses_gate('203.0.113.234', pg_temp.fp(89));
  assert not (g->>'allowed')::boolean and g->>'scope' = 'device', '(t) the 9th device is refused with 0 wrong tries of its own (forgetting did not reset the count)';
  assert (select count(*) from auth_attempts where device_id = (select id from ses_devices where marker_hash = pg_temp.fp(89)) and not ok) = 0, '(t) the refusal wrote nothing';
  assert (ses_gate('203.0.113.234', pg_temp.fp(91))->>'allowed')::boolean, '(t) another person''s device is unaffected';
  assert (ses_gate('203.0.113.234', pg_temp.fp(92))->>'allowed')::boolean, '(t) a null-creator device is unaffected';
  assert (ses_gate('203.0.113.235')->>'allowed')::boolean, '(t) a sender with no device is unaffected';
  update auth_attempts set created_at = now() - interval '16 minutes' where device_id is not null and not ok;
  assert (ses_gate('203.0.113.234', pg_temp.fp(89))->>'allowed')::boolean, '(t) after 15 minutes it is allowed again';
  -- 39 is not enough
  delete from auth_attempts; delete from sec_notices;
  for i in 82..88 loop for j in 1..5 loop perform pg_temp.wrong('203.0.113.236', pg_temp.fp(i)); end loop; end loop;
  for j in 1..4 loop perform pg_temp.wrong('203.0.113.236', pg_temp.fp(89)); end loop;
  assert (ses_gate('203.0.113.237', pg_temp.fp(89))->>'allowed')::boolean, '(t) 39 shared wrong tries: still allowed';
  assert (select count(*) from sec_notices where person = 'Zz Anna') = 0, '(t) no shared notice below 40';

  -- (l) nothing here is open to the public roles.
  for i in 1..8 loop
    declare f text := (array['ses_gate(text)', 'ses_gate(text,text)', 'ses_record(bigint,boolean)',
                              'ses_settle(bigint,boolean,text,text,text)', 'ses_outside_count(bigint)',
                              'ses_device_of(text)', 'ses_is_known(text)', 'ses_young_wrong_count(bigint,bigint)'])[i];
    begin
      assert not has_function_privilege('anon', f, 'execute'), '(l) ' || f || ' closed to anon';
      assert not has_function_privilege('authenticated', f, 'execute'), '(l) ' || f || ' closed to signed-in';
    end;
  end loop;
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
