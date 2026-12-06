-- Access tool, devices: the list, rename and forget; closed to everyone who may not manage access.
-- Invented fixtures only (documentation address ranges, Zz names). Rolled back.
begin;
create function pg_temp.fp(p_n int) returns text language sql as $$ select lpad(p_n::text, 64, 'b'); $$;
do $$
declare
  d jsonb; x jsonb; ok boolean; e text; st text; v1 bigint; v2 bigint; v3 bigint; v4 bigint; v5 bigint; g jsonb; n int;
begin
  insert into board_users(name, signin_hash, active, can_manage_access) values
    ('Zz Boss', 'zz-hash-d2-1', true, true), ('Zz Rep', 'zz-hash-d2-2', true, false), ('Zz Off', 'zz-hash-d2-3', false, true), ('Zz Left', 'zz-hash-d2-4', true, false);
  delete from sec_notices; delete from auth_attempts; delete from ses_devices;

  insert into ses_devices (marker_hash, label, name, first_seen_at, last_used_at) values
    (pg_temp.fp(1), 'Chrome on Windows', null,        now() - interval '10 days', now() - interval '1 hour') returning id into v1;
  insert into ses_devices (marker_hash, label, name, first_seen_at, last_used_at) values
    (pg_temp.fp(2), 'Safari on iPhone',  'Front desk', now() - interval '20 days', now() - interval '2 days') returning id into v2;
  insert into ses_devices (marker_hash, label, last_used_at) values
    (pg_temp.fp(3), 'Old laptop', now() - interval '91 days') returning id into v3;
  insert into ses_devices (marker_hash, label, last_used_at, forgotten_at) values
    (pg_temp.fp(4), 'Forgotten one', now() - interval '1 day', now()) returning id into v4;
  insert into ses_device_people values (v1, 'Zz Boss', now() - interval '1 hour'), (v1, 'Zz Rep', now() - interval '3 hours'), (v2, 'Zz Rep', now() - interval '2 days');

  -- closed to the page, and to anyone who may not manage access
  assert not has_function_privilege('anon', 'public.dev_list(text)', 'execute')
     and not has_function_privilege('authenticated', 'public.dev_rename(text,bigint,text)', 'execute')
     and not has_function_privilege('authenticated', 'public.dev_forget(text,bigint)', 'execute'), 'closed to the page';
  for x in select * from jsonb_array_elements('["Zz Rep", "Nobody", "Zz Off"]'::jsonb) loop
    begin perform dev_list(x #>> '{}'); ok := false; exception when others then ok := sqlerrm like '%does not have access%'; end;
    assert ok, 'dev_list refuses ' || (x #>> '{}');
    begin perform dev_rename(x #>> '{}', v1, 'x'); ok := false; exception when others then ok := sqlerrm like '%does not have access%'; end;
    assert ok, 'dev_rename refuses ' || (x #>> '{}');
    begin perform dev_forget(x #>> '{}', v1); ok := false; exception when others then ok := sqlerrm like '%does not have access%'; end;
    assert ok, 'dev_forget refuses ' || (x #>> '{}');
  end loop;
  begin perform dev_list(null); ok := false; exception when others then ok := true; end;
  assert ok, 'a null actor is refused';
  assert (select name from ses_devices where id = v1) is null and (select forgotten_at from ses_devices where id = v1) is null, 'a refused call changes nothing';

  -- the list: not forgotten, used within 90 days, newest use first, no fingerprint
  d := dev_list('Zz Boss');
  assert jsonb_typeof(d) = 'array' and jsonb_array_length(d) = 2, 'two devices: ' || d::text;
  assert (d->0->>'id')::bigint = v1 and (d->1->>'id')::bigint = v2, 'newest use first';
  assert d->0->>'label' = 'Chrome on Windows' and d->0->>'name' is null and d->1->>'name' = 'Front desk', 'label and name';
  assert d->0->'people' = '["Zz Boss", "Zz Rep"]'::jsonb, 'people, latest first: ' || (d->0->'people')::text;
  assert d->1->'people' = '["Zz Rep"]'::jsonb, 'people of the second';
  assert (select array_agg(k order by k) from jsonb_object_keys(d->0) k) = array['created_by', 'first_seen_at', 'id', 'label', 'last_used_at', 'name', 'people'], 'exact keys';
  assert d::text !~* 'hash|marker' and d::text not like '%bbbbbbbb%', 'no fingerprint anywhere';
  insert into ses_devices (marker_hash, label, last_used_at) values (pg_temp.fp(5), 'No people', now()) returning id into v5;
  assert (dev_list('Zz Boss')->0->>'id')::bigint = v5 and dev_list('Zz Boss')->0->'people' = '[]'::jsonb, 'a device with nobody has an empty list';
  delete from ses_devices where id = v5;
  assert dev_list('Zz Boss') = d, 'same again';
  update ses_devices set last_used_at = now() - interval '89 days' where id = v3;
  assert jsonb_array_length(dev_list('Zz Boss')) = 3, '89 days unused is still listed';
  update ses_devices set last_used_at = now() - interval '91 days' where id = v3;

  -- creator rule, as the gate has it: a device made by a person who is switched off is not remembered, so not listed
  update ses_devices set created_by = 'Zz Boss' where id = v1;
  assert dev_list('Zz Boss')->0->>'created_by' = 'Zz Boss', 'created_by shown';
  insert into ses_devices (marker_hash, label, created_by, last_used_at) values (pg_temp.fp(6), 'Left', 'Zz Left', now() + interval '1 second') returning id into v5;
  assert (dev_list('Zz Boss')->0->>'id')::bigint = v5, 'active creator: listed';
  update board_users set active = false where name = 'Zz Left';
  assert jsonb_array_length(dev_list('Zz Boss')) = 2 and not dev_list('Zz Boss')::text like '%Left%', 'creator switched off: not listed';
  assert ses_device_of(pg_temp.fp(6)) is null, 'and the gate agrees';
  begin perform dev_rename('Zz Boss', v5, 'x'); e := null; exception when others then e := sqlerrm; end;
  assert e = 'That device is not on the list.', 'rename: not on the list either';
  begin perform dev_forget('Zz Boss', v5); e := null; exception when others then e := sqlerrm; end;
  assert e = 'That device is not on the list.', 'forget: not on the list either';
  delete from ses_devices where id = v5;
  update ses_devices set created_by = null where id = v1;
  -- a device whose creator is an active person (not a manager): renamed and forgotten like any other
  insert into ses_devices (marker_hash, label, created_by, last_used_at) values (pg_temp.fp(7), 'Rep phone', 'Zz Rep', now() - interval '1 minute') returning id into v5;
  perform dev_rename('Zz Boss', v5, 'Zz Rep phone');
  assert (select name from ses_devices where id = v5) = 'Zz Rep phone', 'active creator: renamed';
  perform dev_forget('Zz Boss', v5);
  assert (select forgotten_at is not null from ses_devices where id = v5), 'active creator: forgotten';
  assert (select count(*) from sec_notices where kind = 'device_forgotten' and body = 'Device forgotten: Zz Rep phone.') = 1, 'active creator: one notice';
  delete from ses_devices where id = v5; delete from sec_notices;

  -- a device last used 91 days ago is not on the list: rename and forget behave like an unknown id
  for n in 1..2 loop
    begin
      if n = 1 then perform dev_rename('Zz Boss', v3, 'x'); else perform dev_forget('Zz Boss', v3); end if;
      e := null;
    exception when others then e := sqlerrm; st := sqlstate; end;
    assert e = 'That device is not on the list.' and st = 'P0001', '91 days unused (' || n || '): ' || coalesce(e, 'no error');
  end loop;
  assert (select forgotten_at is null and name is null from ses_devices where id = v3), 'and nothing changed';

  -- rename: trimmed, cut at 40, empty clears
  perform dev_rename('Zz Boss', v1, '   Shop laptop  ');
  assert (select name from ses_devices where id = v1) = 'Shop laptop', 'trimmed';
  perform dev_rename('Zz Boss', v1, repeat('x', 60));
  assert (select name from ses_devices where id = v1) = repeat('x', 40), 'cut at 40';
  perform dev_rename('Zz Boss', v1, repeat('y', 39) || ' more text');
  assert (select name from ses_devices where id = v1) = repeat('y', 39), 'cut at 40 and trimmed again: no trailing space';
  perform dev_rename('Zz Boss', v1, E'  Front\tdesk\n  two  ');
  assert (select name from ses_devices where id = v1) = 'Front desk two', 'tabs, newlines and runs become one space: ' || (select name from ses_devices where id = v1);
  perform dev_rename('Zz Boss', v1, E' \t\n ');
  assert (select name from ses_devices where id = v1) is null, 'all white space clears';
  perform dev_rename('Zz Boss', v1, '   ');
  assert (select name from ses_devices where id = v1) is null, 'empty clears';
  perform dev_rename('Zz Boss', v1, 'Shop laptop');
  perform dev_rename('Zz Boss', v1, null);
  assert (select name from ses_devices where id = v1) is null, 'null clears';
  for n in 1..2 loop
    begin
      if n = 1 then perform dev_rename('Zz Boss', -1, 'x'); else perform dev_rename('Zz Boss', v4, 'x'); end if;
      e := null;
    exception when others then e := sqlerrm; st := sqlstate; end;
    assert e = 'That device is not on the list.' and st = 'P0001', 'rename: unknown or forgotten id (' || n || '): ' || coalesce(e, 'no error');
  end loop;

  -- forget: hidden from the list, one notice, and the fingerprint is no device any more
  assert ses_device_of(pg_temp.fp(2)) = v2, 'before: a remembered device';
  perform dev_forget('Zz Boss', v2);
  assert (select forgotten_at is not null from ses_devices where id = v2), 'forgotten_at set';
  assert (select count(*) from sec_notices where kind = 'device_forgotten') = 1, 'one notice';
  assert (select body like '%Front desk%' and person = 'Zz Boss' and body !~* 'bbbbbbbb' from sec_notices where kind = 'device_forgotten'), 'it names the device and the actor';
  assert jsonb_array_length(dev_list('Zz Boss')) = 1 and (dev_list('Zz Boss')->0->>'id')::bigint = v1, 'gone from the list';
  assert ses_device_of(pg_temp.fp(2)) is null, 'the fingerprint is no device';
  g := ses_gate('203.0.113.9', pg_temp.fp(2));
  assert (g->>'device')::boolean is false, 'ses_gate treats it as no device';
  perform dev_forget('Zz Boss', v1);   -- unnamed: the label is used
  assert (select count(*) from sec_notices where kind = 'device_forgotten' and body like '%Chrome on Windows%') = 1, 'label used when no name';
  begin perform dev_forget('Zz Boss', v1); e := null; exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = 'That device is not on the list.' and st = 'P0001', 'forgetting twice: not on the list';
  begin perform dev_forget('Zz Boss', 999999999); e := null; exception when others then e := sqlerrm; st := sqlstate; end;
  assert e = 'That device is not on the list.' and st = 'P0001', 'unknown id';
  assert (select count(*) from sec_notices where kind = 'device_forgotten') = 2, 'no notice for a failed forget';

  raise notice 'dev_t2 ok';
end $$;
rollback;
