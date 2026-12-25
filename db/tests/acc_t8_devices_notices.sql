-- Access, wave 6 (20270110_acc_w6_01_access.sql), part 2: notices with their values, older notices, a ninth browser, the browsers of
-- a person who is switched off, "this device". Invented fixtures only (people "Zz T8 ..."). Each part is its own transaction, rolled back.
create function pg_temp.zz_err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
create function pg_temp.zz_id(p_name text) returns uuid language sql as $$ select id from board_users where name = p_name $$;
create function pg_temp.fp(p_n int) returns text language sql as $$ select lpad(p_n::text, 64, 'c'); $$;
create function pg_temp.zz_people() returns void language plpgsql as $$
begin
  insert into board_users(name, signin_hash, active, can_manage_access) values
    ('Zz T8 Boss', 'zz-t8-hash-1', true, true), ('Zz T8 Lena', 'zz-t8-hash-2', true, false), ('Zz T8 Rita', 'zz-t8-hash-3', true, false), ('Zz T8 Gone', 'zz-t8-hash-4', false, false);
  delete from sec_notices; delete from auth_attempts; delete from ses_devices; delete from ses_known_addresses;
end $$;
-- a device: number of its marker, who signed in on it first, the others who used it, how long ago
create function pg_temp.dev(p_n int, p_by text, p_others text[] default '{}', p_ago interval default '1 hour', p_name text default null) returns bigint language plpgsql as $$
declare v bigint; i int;
begin
  insert into ses_devices (marker_hash, label, name, created_by, first_seen_at, last_used_at) values (pg_temp.fp(p_n), 'Zz label ' || p_n, p_name, p_by, now() - interval '30 days', now() - p_ago) returning id into v;
  insert into ses_device_people values (v, p_by, now() - p_ago - interval '2 days');
  for i in 1 .. cardinality(p_others) loop insert into ses_device_people values (v, p_others[i], now() - p_ago - make_interval(hours => i)); end loop;
  return v;
end $$;
-- a right sign-in on a browser that is not known, as the home service does it
create function pg_temp.sign_in(p_person text, p_n int) returns jsonb language plpgsql as $$
declare g jsonb;
begin
  g := ses_gate('203.0.113.8', null);
  return ses_settle((g->>'try')::bigint, true, p_person, 'Zz label ' || p_n, pg_temp.fp(p_n));
end $$;

-- ---- 5. Every notice carries the values of its sentence; the sentence stays as it was
begin;
do $$
declare g jsonb; i int; d1 bigint; v_data jsonb; v_body text; r jsonb;
begin
  perform pg_temp.zz_people();
  perform pg_temp.sign_in('Zz T8 Rita', 1);
  select id into d1 from ses_devices;
  select to_jsonb(n)->'data', body into v_data, v_body from sec_notices n where kind = 'new_device';
  assert v_data = jsonb_build_object('device', d1, 'label', 'Zz label 1') and v_body = 'Signed in on a new device: Zz label 1.', 'new_device: ' || coalesce(v_data::text, 'null');
  -- five wrong tries on it
  for i in 1 .. 5 loop g := ses_gate('203.0.113.8', pg_temp.fp(1)); perform ses_settle((g->>'try')::bigint, false, null, null, null); end loop;
  select to_jsonb(n)->'data', body into v_data, v_body from sec_notices n where kind = 'signin_pause_device';
  assert v_data = jsonb_build_object('device', d1, 'count', 5) and v_body = '5 wrong passcodes on one remembered device (#' || d1 || '); that device is paused for 15 minutes.', 'signin_pause_device: ' || coalesce(v_data::text, 'null');
  -- five wrong tries from an address, without a device
  for i in 1 .. 5 loop g := ses_gate('203.0.113.9', null); perform ses_settle((g->>'try')::bigint, false, null, null, null); end loop;
  select to_jsonb(n)->'data' into v_data from sec_notices n where kind = 'signin_pause_address';
  assert v_data = '{"count": 5}', 'signin_pause_address: ' || coalesce(v_data::text, 'null');
  -- from unknown addresses, up to the limit
  delete from auth_attempts; update ses_settings set outside_limit = 3;
  for i in 1 .. 3 loop g := ses_gate('198.51.100.' || i, null); perform ses_settle((g->>'try')::bigint, false, null, null, null); end loop;
  select to_jsonb(n)->'data' into v_data from sec_notices n where kind = 'signin_pause_outside';
  assert v_data = '{"count": 3}', 'signin_pause_outside: ' || coalesce(v_data::text, 'null');
  -- 40 wrong tries on the new devices of one person
  delete from auth_attempts; delete from sec_notices;
  insert into auth_attempts (ip, ok, device_id) select '203.0.113.8', false, d1 from generate_series(1, 39);
  insert into auth_attempts (ip, ok, device_id) values ('203.0.113.8', false, d1) returning id into i;
  perform ses_settle(i, false, null, null, null);
  select to_jsonb(n)->'data' into v_data from sec_notices n where kind = 'signin_pause_person';
  assert v_data = '{"count": 40}', 'signin_pause_person: ' || coalesce(v_data::text, 'null');
  -- a device forgotten: its number, its name and the browser
  update ses_devices set name = 'Zz Desk' where id = d1;
  perform dev_forget('Zz T8 Boss', d1);
  select to_jsonb(n)->'data', body into v_data, v_body from sec_notices n where kind = 'device_forgotten';
  assert v_data = jsonb_build_object('device', d1, 'name', 'Zz Desk', 'label', 'Zz label 1') and v_body = 'Device forgotten: Zz Desk.', 'device_forgotten: ' || coalesce(v_data::text, 'null');
  -- the CRM's export
  perform crm_export_record('Zz T8 Rita', 'birthdays', '{}', 7, true);
  select to_jsonb(n)->'data', body into v_data, v_body from sec_notices n where kind = 'crm_export';
  assert v_data = '{"who": "Zz T8 Rita", "list": "birthdays", "rows": 7, "phones": true}' and v_body = 'CRM export by Zz T8 Rita: birthday list, 7 rows, with phone numbers.', 'crm_export: ' || coalesce(v_data::text, 'null');
  -- the list gives them, and an old row or a writer without them gives null
  perform sec_notice('zz_plain', 'Zz plain.', null, null);
  r := ntc_list('Zz T8 Boss', null, 50)->'rows';
  assert (select count(*) from jsonb_array_elements(r) x where not x ? 'data') = 0 and (select x->'data' from jsonb_array_elements(r) x where x->>'kind' = 'zz_plain') = 'null'::jsonb
     and (select x->'data'->>'rows' from jsonb_array_elements(r) x where x->>'kind' = 'crm_export') = '7', 'the list: ' || r::text;
  assert (select count(*) from sec_notices n where to_jsonb(n)::text ~ 'cccccc') = 0, 'no marker in a notice';
  raise notice 'part 5 ok';
end $$;
rollback;

-- ---- 5b. Older notices
begin;
do $$
declare seen bigint[] := '{}'; page bigint[]; b bigint; i int; n int; odd bigint;
begin
  perform pg_temp.zz_people();
  insert into sec_notices (kind, body, created_at) select case when g % 5 = 0 then 'zz_five' else 'zz_any' end, 'Zz ' || g, now() - make_interval(mins => 300 - g) from generate_series(1, 250) g;
  -- one with a late number and an early time: it keeps its place in the order
  insert into sec_notices (kind, body, created_at) values ('zz_any', 'Zz late number', now() - interval '10 hours') returning id into odd;
  for i in 1 .. 4 loop
    execute 'select array_agg((x->>''id'')::bigint order by o) from jsonb_array_elements(ntc_list($1, null, 100, $2)->''rows'') with ordinality t(x, o)' into page using 'Zz T8 Boss', b;
    exit when page is null;
    seen := seen || page; b := page[cardinality(page)];
  end loop;
  assert seen = (select array_agg(id order by created_at desc, id desc) from sec_notices) and seen[251] = odd, 'three answers, one after the other, hold every notice once, in order: ' || cardinality(seen);
  execute 'select jsonb_array_length(ntc_list($1, ''zz_five'', 100, $2)->''rows'')' into n using 'Zz T8 Boss', (select id from sec_notices where body = 'Zz 200');
  assert n = 39, 'with a kind too: ' || n;
  execute 'select (ntc_list($1, null, 1, $2)->>''unread'')::int' into n using 'Zz T8 Boss', b;
  assert n = 251, 'the count of unread ones is of all';
  delete from sec_notices where body = 'Zz 100' returning id into b;
  execute 'select jsonb_array_length(ntc_list($1, null, 200, $2)->''rows'')' into n using 'Zz T8 Boss', b;
  assert n = 99, 'after one that is gone: those with a lower number: ' || n;
  assert pg_temp.zz_err('select ntc_list(''Zz T8 Rita'', null, 100, 5::bigint)') like '%does not have access%', 'only for administrators';
  assert not has_function_privilege('anon', 'public.ntc_list(text,text,integer,bigint)', 'execute') and not has_function_privilege('authenticated', 'public.ntc_list(text,text,integer,bigint)', 'execute')
     and not has_function_privilege('anon', 'public.sec_notice(text,text,text,text,jsonb)', 'execute'), 'closed to the page';
  -- the names the old service sends
  assert jsonb_array_length(ntc_list(p_actor => 'Zz T8 Boss', p_kind => null, p_limit => 3)->'rows') = 3, 'the call of before works';
  raise notice 'part 5b ok';
end $$;
rollback;

-- ---- 8. A ninth browser
begin;
do $$
declare i int; a jsonb; d bigint; v jsonb; old_id bigint;
begin
  perform pg_temp.zz_people();
  -- eight, all used by others too: the ninth is not remembered, the sign-in is right all the same, one notice a day
  for i in 1 .. 8 loop perform pg_temp.dev(i, 'Zz T8 Rita', array['Zz T8 Lena']); end loop;
  a := pg_temp.sign_in('Zz T8 Rita', 21);
  assert a = '{"new_device": false}' and (select ok from auth_attempts order by id desc limit 1) and (select count(*) from ses_devices where forgotten_at is null) = 8, 'the sign-in is as before: ' || a::text;
  select to_jsonb(n) into v from sec_notices n;
  assert v->>'kind' = 'device_full' and v->>'person' = 'Zz T8 Rita' and v->'data' = '{"count": 8, "label": "Zz label 21"}' and v->>'ip' = '203.0.113.8' and v->>'read_at' is null, 'the notice: ' || coalesce(v::text, 'none');
  a := pg_temp.sign_in('Zz T8 Rita', 22);
  assert (select count(*) from sec_notices) = 1, 'at most one a day';
  update sec_notices set created_at = now() - interval '25 hours';
  a := pg_temp.sign_in('Zz T8 Rita', 23);
  assert (select count(*) from sec_notices where kind = 'device_full') = 2, 'the next day again';
  for i in 31 .. 38 loop perform pg_temp.dev(i, 'Zz T8 Lena', array['Zz T8 Rita']); end loop;
  a := pg_temp.sign_in('Zz T8 Lena', 24);
  assert (select count(*) from sec_notices where kind = 'device_full' and person = 'Zz T8 Lena') = 1, 'each person has their own';

  -- browsers taken over from a colleague (part 9) do not count towards one's own eight, and are not dropped to make room
  delete from sec_notices;
  update ses_devices set handed_over = true where marker_hash in (pg_temp.fp(37), pg_temp.fp(38));
  delete from ses_device_people where person = 'Zz T8 Rita' and device_id = (select id from ses_devices where marker_hash = pg_temp.fp(37));
  a := pg_temp.sign_in('Zz T8 Lena', 26);
  assert a = '{"new_device": true}' and ses_device_of(pg_temp.fp(26)) is not null, 'six of her own and two taken over: there is room: ' || a::text;
  a := pg_temp.sign_in('Zz T8 Lena', 27);
  assert a = '{"new_device": true}' and (select count(*) from ses_devices where created_by = 'Zz T8 Lena' and forgotten_at is null) = 10, 'and for one more';
  a := pg_temp.sign_in('Zz T8 Lena', 28);
  assert (select forgotten_at is not null from ses_devices where marker_hash = pg_temp.fp(26)) and ses_device_of(pg_temp.fp(37)) is not null, 'then one of her own goes, not the one taken over';

  -- one of the eight used by nobody else: it is dropped to make room, and that is said, beside the notice of the new one
  delete from sec_notices;
  delete from ses_device_people where person = 'Zz T8 Lena' and device_id = (select id from ses_devices where marker_hash = pg_temp.fp(5));
  update ses_devices set name = 'Zz Old phone' where marker_hash = pg_temp.fp(5) returning id into old_id;
  a := pg_temp.sign_in('Zz T8 Rita', 25);
  assert a = '{"new_device": true}' and (select forgotten_at is not null from ses_devices where id = old_id), 'the new one is remembered, the old one dropped: ' || a::text;
  select to_jsonb(n) into v from sec_notices n where kind = 'device_dropped';
  assert v->>'person' = 'Zz T8 Rita' and v->'data' = jsonb_build_object('device', old_id, 'name', 'Zz Old phone', 'label', 'Zz label 5') and v->>'body' like '%Zz Old phone%', 'the notice: ' || coalesce(v::text, 'none');
  assert (select string_agg(kind, ',' order by kind) from sec_notices) = 'device_dropped,new_device', 'and nothing else';
  assert not exists (select 1 from sec_notices n where to_jsonb(n)::text ~ 'cccccc'), 'no marker in a notice';
  raise notice 'part 8 ok';
end $$;
rollback;

-- ---- 9. Switching a person off: the browsers others use stay remembered
begin;
do $$
declare d_two bigint; d_own bigint; d_gone bigint; d_boss bigint; d_old bigint; d_forg bigint; a jsonb; t jsonb; r uuid;
begin
  perform pg_temp.zz_people();
  r := pg_temp.zz_id('Zz T8 Rita');
  d_two  := pg_temp.dev(1, 'Zz T8 Rita', array['Zz T8 Boss', 'Zz T8 Lena']);   -- Boss used it later than Lena
  d_own  := pg_temp.dev(2, 'Zz T8 Rita');
  d_gone := pg_temp.dev(3, 'Zz T8 Rita', array['Zz T8 Gone']);                 -- the other user is switched off
  d_boss := pg_temp.dev(4, 'Zz T8 Boss', array['Zz T8 Rita']);
  d_old  := pg_temp.dev(5, 'Zz T8 Rita', array['Zz T8 Lena'], interval '95 days');
  d_forg := pg_temp.dev(6, 'Zz T8 Rita', array['Zz T8 Lena']); update ses_devices set forgotten_at = now() where id = d_forg;
  t := acc_tasks_of('Zz T8 Boss', r);
  assert (t->>'devices_kept')::int = 1 and (t->>'devices_gone')::int = 2 and t->>'owns' = '0', 'the question before it: ' || t::text;
  assert (select count(*) from ses_devices where created_by = 'Zz T8 Rita') = 5, 'asking changes nothing';
  a := acc_switch_off('Zz T8 Boss', r);
  assert (a->>'devices_kept')::int = 1 and (a->>'devices_gone')::int = 2 and a->>'moved' = '0', 'the answer: ' || a::text;
  assert (select created_by from ses_devices where id = d_two) = 'Zz T8 Boss' and ses_device_of(pg_temp.fp(1)) = d_two, 'it goes to the one who used it last, and stays remembered';
  assert (select string_agg(id::text, ',') from ses_devices where handed_over) = d_two::text, 'and is marked as taken over, it alone';
  assert ses_device_of(pg_temp.fp(2)) is null and ses_device_of(pg_temp.fp(3)) is null, 'those nobody else uses go';
  assert ses_device_of(pg_temp.fp(4)) = d_boss, 'another person''s stays theirs';
  assert ses_device_of(pg_temp.fp(5)) is null and ses_device_of(pg_temp.fp(6)) is null
     and (select count(*) from ses_devices where id in (d_old, d_forg) and created_by = 'Zz T8 Rita') = 2, 'one forgotten or unused for 90 days does not come back';
  assert (select count(*) from jsonb_array_elements(dev_list('Zz T8 Boss'))) = 2, 'the list agrees';
  -- a second time (what is still in a switched-off person's name): nothing about browsers
  a := acc_switch_off('Zz T8 Boss', r);
  assert (a->>'devices_kept')::int = 0 and (a->>'devices_gone')::int = 0, 'already off: ' || a::text;
  t := acc_tasks_of('Zz T8 Boss', r);
  assert (t->>'devices_kept')::int = 0 and (t->>'devices_gone')::int = 0, 'already off, the question: ' || t::text;
  -- switched on again: the ones that went come back, as before; the one handed over stays with the other
  perform acc_save_person('Zz T8 Boss', jsonb_build_object('person_id', r, 'active', true));
  assert ses_device_of(pg_temp.fp(2)) = d_own and (select created_by from ses_devices where id = d_two) = 'Zz T8 Boss', 'switched on again';
  -- its new holder is switched off too: on to the next one, still taken over
  update board_users set can_manage_access = true where name = 'Zz T8 Lena';
  update ses_device_people set last_at = now() - interval '3 days' where person = 'Zz T8 Rita';
  perform acc_switch_off('Zz T8 Lena', pg_temp.zz_id('Zz T8 Boss'));
  assert (select created_by || handed_over::text from ses_devices where id = d_two) = 'Zz T8 Lenatrue' and ses_device_of(pg_temp.fp(1)) = d_two, 'handed on: ' || (select created_by from ses_devices where id = d_two);
  raise notice 'part 9 ok';
end $$;
rollback;

-- ---- 10. "This device"
begin;
do $$
declare d bigint; a jsonb;
begin
  perform pg_temp.zz_people();
  d := pg_temp.dev(1, 'Zz T8 Boss');
  assert dev_this('Zz T8 Boss', pg_temp.fp(1)) = jsonb_build_object('id', d), 'known';
  assert dev_this('Zz T8 Boss', upper(pg_temp.fp(1))) = jsonb_build_object('id', d), 'capitals are the same marker';
  assert dev_this('Zz T8 Boss', pg_temp.fp(2)) = '{"id": null}' and dev_this('Zz T8 Boss', 'x') = '{"id": null}' and dev_this('Zz T8 Boss', null) = '{"id": null}', 'not known: null';
  update ses_devices set forgotten_at = now();
  assert dev_this('Zz T8 Boss', pg_temp.fp(1)) = '{"id": null}', 'forgotten: null';
  assert (select last_used_at < now() from ses_devices) and not exists (select 1 from sec_notices) and not exists (select 1 from auth_attempts), 'asking leaves no trace';
  assert pg_temp.zz_err(format('select dev_this(%L, %L)', 'Zz T8 Rita', pg_temp.fp(1))) like '%does not have access%'
     and pg_temp.zz_err(format('select dev_this(%L, %L)', 'Nobody', pg_temp.fp(1))) like '%does not have access%', 'only for administrators';
  assert not has_function_privilege('anon', 'public.dev_this(text,text)', 'execute') and not has_function_privilege('authenticated', 'public.dev_this(text,text)', 'execute'), 'closed to the page';
  raise notice 'part 10 ok';
end $$;
rollback;
select 'acc_t8_devices_notices ok' as result;
