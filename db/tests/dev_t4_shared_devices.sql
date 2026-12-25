-- Shared browsers (the till PC): one person's passcode must not pause or un-remember a device that others use.
--   * the 40-per-15-minutes allowance counts only the creator's devices first seen in the last 24 hours, and pauses only
--     such a device; an older device has only its own 5-per-15-minutes rule;
--   * the 8-device cap forgets only a device nobody but its creator has signed in on; with none such, the new browser
--     is simply not remembered.
-- Invented fixtures only (documentation address ranges, Zz names). Rolled back.
begin;

create function pg_temp.fp(p_n int) returns text language sql as $$ select lpad(p_n::text, 64, 'b'); $$;
create function pg_temp.dev(p_n int) returns bigint language sql as $$ select id from ses_devices where marker_hash = pg_temp.fp(p_n); $$;

create function pg_temp.wrong(p_ip text, p_fp text default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := ses_gate(p_ip, p_fp);
  if (r->>'allowed')::boolean then perform ses_settle((r->>'try')::bigint, false, null, null, null); end if;
  return r;
end $$;

create function pg_temp.right(p_ip text, p_fp text, p_person text, p_label text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := ses_gate(p_ip, p_fp);
  return ses_settle((r->>'try')::bigint, true, p_person, p_label, p_fp);
end $$;

-- p_n wrong tries stored directly on a device (as the gate would store them), now.
create function pg_temp.tries(p_dev bigint, p_n int) returns void language sql as $$
  insert into auth_attempts (ip, ok, device_id) select '198.51.100.9', false, p_dev from generate_series(1, p_n);
$$;

do $$
declare r jsonb; g jsonb; i int; tid bigint; n_dev int;
begin
  delete from auth_attempts; delete from sec_notices; delete from ses_known_addresses; delete from ses_devices;
  insert into board_users(name, signin_hash, active, can_manage_access) values
    ('Zz Keeper', 'zz-hash-shr-0', true, true), ('Zz Dana', 'zz-hash-shr-1', true, false),
    ('Zz Emil', 'zz-hash-shr-2', true, false);

  -- (a) the 40 allowance: an old shared device (the till) and an old device of the creator alone are not paused by
  -- wrong tries on the creator's fresh devices; a fresh device is.
  perform pg_temp.right('198.51.100.10', pg_temp.fp(1), 'Zz Dana', 'Zz Till');      -- created by Dana ...
  perform pg_temp.right('198.51.100.10', pg_temp.fp(1), 'Zz Emil', 'Zz Till');      -- ... and Emil signs in on it too
  perform pg_temp.right('198.51.100.11', pg_temp.fp(2), 'Zz Dana', 'Zz Old Phone');
  update ses_devices set first_seen_at = now() - interval '2 days' where id in (pg_temp.dev(1), pg_temp.dev(2));
  perform pg_temp.right('198.51.100.12', pg_temp.fp(3), 'Zz Dana', 'Zz Fresh 3');
  perform pg_temp.right('198.51.100.12', pg_temp.fp(4), 'Zz Dana', 'Zz Fresh 4');
  perform pg_temp.right('198.51.100.12', pg_temp.fp(5), 'Zz Dana', 'Zz Fresh 5');
  delete from sec_notices;
  -- 4 on each old device (their own allowance is untouched) and 36 on fresh ones: only 36 count.
  perform pg_temp.tries(pg_temp.dev(1), 4); perform pg_temp.tries(pg_temp.dev(2), 4);
  perform pg_temp.tries(pg_temp.dev(3), 18); perform pg_temp.tries(pg_temp.dev(4), 18);
  g := ses_gate('198.51.100.13', pg_temp.fp(5));
  assert (g->>'allowed')::boolean, '(a) 36 wrong tries on fresh devices (plus 8 on old ones): a fresh device is still allowed';
  delete from auth_attempts where id = (g->>'try')::bigint;
  perform pg_temp.tries(pg_temp.dev(3), 4);
  r := ses_gate('198.51.100.13', pg_temp.fp(5));
  assert not (r->>'allowed')::boolean and r->>'scope' = 'device', '(a) 40 on fresh devices: a fresh device with no tries of its own is paused';
  g := ses_gate('198.51.100.13', pg_temp.fp(1));
  assert (g->>'allowed')::boolean and (g->>'device')::boolean, '(a) the old shared device is NOT paused';
  delete from auth_attempts where id = (g->>'try')::bigint;
  g := ses_gate('198.51.100.13', pg_temp.fp(2));
  assert (g->>'allowed')::boolean and (g->>'device')::boolean, '(a) an old device of the creator alone is not paused either';
  delete from auth_attempts where id = (g->>'try')::bigint;
  -- the old device still has its own rule: a 5th wrong try pauses it.
  perform pg_temp.wrong('198.51.100.14', pg_temp.fp(1));
  assert not (ses_gate('198.51.100.14', pg_temp.fp(1))->>'allowed')::boolean, '(a) the old device is paused by its own 5';
  -- a device just past 24 hours is old: tries on it do not count, and it is not paused.
  delete from auth_attempts;
  update ses_devices set first_seen_at = now() - interval '24 hours 1 minute' where id = pg_temp.dev(3);
  perform pg_temp.tries(pg_temp.dev(3), 30); perform pg_temp.tries(pg_temp.dev(4), 9);
  g := ses_gate('198.51.100.15', pg_temp.fp(5));
  assert (g->>'allowed')::boolean, '(a) tries on a device first seen 24 h 1 min ago do not count (9 on fresh ones)';
  delete from auth_attempts where id = (g->>'try')::bigint;
  -- forgotten fresh devices still count.
  delete from auth_attempts;
  update ses_devices set forgotten_at = now() where id = pg_temp.dev(4);
  perform pg_temp.tries(pg_temp.dev(4), 40);
  assert not (ses_gate('198.51.100.15', pg_temp.fp(5))->>'allowed')::boolean, '(a) wrong tries on a forgotten fresh device count';
  assert (ses_gate('198.51.100.15', pg_temp.fp(1))->>'allowed')::boolean, '(a) the old shared device is still allowed';

  -- (b) the notice: its own kind, written when a fresh device's try reaches 40 fresh tries; never for an old device.
  delete from auth_attempts; delete from sec_notices;
  update ses_devices set forgotten_at = null, first_seen_at = now() where id in (pg_temp.dev(3), pg_temp.dev(4));
  perform pg_temp.tries(pg_temp.dev(3), 39);
  perform pg_temp.wrong('198.51.100.16', pg_temp.fp(1));             -- old device: its try is not one of the 40
  assert (select count(*) from sec_notices where kind = 'signin_pause_person') = 0, '(b) a try on the old device writes no person notice';
  g := pg_temp.wrong('198.51.100.16', pg_temp.fp(5));                -- the 40th fresh try
  assert (select count(*) from sec_notices where kind = 'signin_pause_person') = 1, '(b) the 40th fresh try writes one person notice';
  assert (select person from sec_notices where kind = 'signin_pause_person') = 'Zz Dana', '(b) it names the creator';
  assert (select body from sec_notices where kind = 'signin_pause_person')
    = '40 wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.', '(b) notice text';
  assert (select count(*) from sec_notices where kind = 'signin_pause_device') = 0, '(b) no device notice for it';
  perform ses_settle((g->>'try')::bigint, false, null, null, null);
  assert (select count(*) from sec_notices where kind = 'signin_pause_person') = 1, '(b) once per 15 minutes';

  -- (c) the cap: a shared device is never the one forgotten, even when it is the least recently used.
  delete from auth_attempts; delete from sec_notices; delete from ses_devices;
  perform pg_temp.right('198.51.100.20', pg_temp.fp(11), 'Zz Dana', 'Zz Till');
  perform pg_temp.right('198.51.100.20', pg_temp.fp(11), 'Zz Emil', 'Zz Till');
  for i in 12..18 loop perform pg_temp.right('198.51.100.21', pg_temp.fp(i), 'Zz Dana', 'Zz Phone ' || i); end loop;
  update ses_devices set last_used_at = now() - interval '30 days' where id = pg_temp.dev(11);
  update ses_devices set last_used_at = now() - interval '10 days' where id = pg_temp.dev(14);
  r := pg_temp.right('198.51.100.22', pg_temp.fp(19), 'Zz Dana', 'Zz Phone 19');
  assert (r->>'new_device')::boolean, '(c) the 9th device is created';
  assert ses_device_of(pg_temp.fp(11)) is not null, '(c) the shared device (least recently used) is kept';
  assert ses_device_of(pg_temp.fp(14)) is null, '(c) the least recently used device only its creator used is forgotten';
  assert (select count(*) from ses_devices where created_by = 'Zz Dana' and forgotten_at is null) = 8, '(c) 8 live';

  -- (d) 8 shared devices: the 9th browser is not remembered, nothing is forgotten, the sign-in itself is right.
  delete from auth_attempts; delete from sec_notices; delete from ses_devices;
  for i in 21..28 loop
    perform pg_temp.right('198.51.100.30', pg_temp.fp(i), 'Zz Dana', 'Zz Shared ' || i);
    perform pg_temp.right('198.51.100.30', pg_temp.fp(i), 'Zz Emil', 'Zz Shared ' || i);
  end loop;
  delete from sec_notices;
  g := ses_gate('198.51.100.31', pg_temp.fp(29));
  r := ses_settle((g->>'try')::bigint, true, 'Zz Dana', 'Zz Phone 29', pg_temp.fp(29));
  assert not (r->>'new_device')::boolean, '(d) new_device false';
  assert (select ok and device_id is null from auth_attempts where id = (g->>'try')::bigint), '(d) the try is right, with no device';
  assert not exists (select 1 from ses_devices where marker_hash = pg_temp.fp(29)), '(d) no device row for the 9th browser';
  assert (select count(*) from ses_devices where forgotten_at is not null) = 0, '(d) nothing forgotten';
  assert (select count(*) from sec_notices) = 1 and (select kind || ' ' || person from sec_notices) = 'device_full Zz Dana', '(d) since wave 6 one notice says that it is not remembered, and no other';
  for i in 21..28 loop assert ses_device_of(pg_temp.fp(i)) is not null, '(d) shared device ' || i || ' still remembered'; end loop;
  -- another person (fewer than 8 devices of their own) still gets a new device.
  r := pg_temp.right('198.51.100.31', pg_temp.fp(30), 'Zz Emil', 'Zz Phone 30');
  assert (r->>'new_device')::boolean, '(d) another person''s first own device is remembered';
  -- one of Dana's devices becomes hers alone again (the other person's link removed): it can be forgotten now.
  delete from ses_device_people where device_id = pg_temp.dev(25) and person = 'Zz Emil';
  r := pg_temp.right('198.51.100.32', pg_temp.fp(31), 'Zz Dana', 'Zz Phone 31');
  assert (r->>'new_device')::boolean and ses_device_of(pg_temp.fp(25)) is null, '(d) with one device of hers alone, it is the one forgotten';
end $$;
select ' ok' as result;
rollback;
