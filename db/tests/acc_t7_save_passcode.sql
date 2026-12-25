-- Access, wave 6 (20270110_acc_w6_01_access.sql), part 1: two administrators on one person, a new person starts without any right,
-- looking a passcode up. Invented fixtures only (people "Zz T7 ..."). Each part is its own transaction, rolled back.
create function pg_temp.zz_err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
create function pg_temp.zz_id(p_name text) returns uuid language sql as $$ select id from board_users where name = p_name $$;
create function pg_temp.zz_people() returns void language plpgsql as $$
begin
  insert into board_users(name, signin_hash, active, can_manage_access, can_view_logins, can_view_crm, can_export_crm, role, sells, passcode_enc) values
    ('Zz T7 Boss', 'zz-t7-hash-1', true,  true,  true,  true, true,  null,        false, 'zz-t7-enc-1'),
    ('Zz T7 Lena', 'zz-t7-hash-2', true,  true,  false, true, false, null,        false, 'zz-t7-enc-2'),
    ('Zz T7 Rita', 'zz-t7-hash-3', true,  false, false, true, true,  'Sales Rep', true,  'zz-t7-enc-3'),
    ('Zz T7 Gone', 'zz-t7-hash-4', false, true,  true,  true, false, null,        false, 'zz-t7-enc-4');
  -- nobody else in this database is an administrator
  update board_users set can_manage_access = false where can_manage_access and name not like 'Zz T7 %';
  delete from sec_notices; delete from acc_log;
end $$;

-- ---- 1. Two administrators, one person
begin;
do $$
declare
  r uuid; p jsonb; e text;
  moved constant text := 'Somebody else has changed this person. Look at it again.';
begin
  perform pg_temp.zz_people();
  r := pg_temp.zz_id('Zz T7 Rita');
  update board_users set crm_rep_label = 'Zz T7 R.' where id = r;

  -- what the form saw is still so: saved, only what was sent changes
  p := acc_save_person('Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Senior', 'was', '{"role": "Sales Rep"}'::jsonb));
  assert p->>'role' = 'Senior' and p->>'rep' = 'Zz T7 R.' and (p->>'sells')::boolean, 'an ordinary save with "was": ' || p::text;

  -- the other administrator changes the role; the form opened before is refused, whole, and nothing is written or logged
  p := acc_save_person('Zz T7 Lena', jsonb_build_object('person_id', r, 'role', 'Lead', 'sells', false));
  delete from acc_log;
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L)', 'Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Trainee', 'rep', 'Zz T7 Rr.',
         'was', '{"role": "Senior", "rep": "Zz T7 R.", "sells": true}'::jsonb)));
  assert e = moved, 'the role is no longer the one seen: ' || coalesce(e, 'saved');
  assert (select role = 'Lead' and crm_rep_label = 'Zz T7 R.' and not sells from board_users where id = r) and not exists (select 1 from acc_log), 'nothing of a refused save is kept';

  -- the old habit of sending all three fields does not undo the other's change either
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L)', 'Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Lead', 'rep', 'Zz T7 R.', 'sells', true,
         'was', '{"role": "Lead", "rep": "Zz T7 R.", "sells": true}'::jsonb)));
  assert e = moved and not (select sells from board_users where id = r), 'Sells was switched off meanwhile: ' || coalesce(e, 'saved');
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L)', 'Zz T7 Boss', jsonb_build_object('person_id', r, 'rep', null, 'was', '{"rep": "Zz T7 Old"}'::jsonb)));
  assert e = moved and (select crm_rep_label = 'Zz T7 R.' from board_users where id = r), 'the sales rep name was another: ' || coalesce(e, 'saved');

  -- somebody else changed a field this save does not touch: no refusal
  p := acc_save_person('Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Head', 'was', '{"role": "Lead", "sells": true}'::jsonb));
  assert p->>'role' = 'Head' and not (p->>'sells')::boolean, 'a field that is not sent is not compared: ' || p::text;
  -- both want the same: nothing is overwritten (this is also the second try after a lost answer)
  p := acc_save_person('Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Head', 'was', '{"role": "Lead"}'::jsonb));
  assert p->>'role' = 'Head', 'the value asked for is already there';
  -- a field that is changed and that "was" does not name counts as not seen
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L)', 'Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Other', 'was', '{"rep": "Zz T7 R."}'::jsonb)));
  assert e = moved, 'a change without the value seen: ' || coalesce(e, 'saved');
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L)', 'Zz T7 Boss', jsonb_build_object('person_id', r, 'sells', true, 'was', '{}'::jsonb)));
  assert e = moved, 'nor one of Sells: ' || coalesce(e, 'saved');
  -- empty is empty, however it is written
  update board_users set role = null where id = r;
  p := acc_save_person('Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Rep', 'was', '{"role": ""}'::jsonb));
  p := acc_save_person('Zz T7 Boss', jsonb_build_object('person_id', r, 'role', '', 'was', '{"role": " Rep "}'::jsonb));
  p := acc_save_person('Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Rep', 'was', '{"role": null}'::jsonb));
  assert p->>'role' = 'Rep', 'empty, null and spaces: ' || p::text;
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L)', 'Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'X', 'was', '[1]'::jsonb)));
  assert e = moved, '"was" that is no object saw nothing: ' || coalesce(e, 'saved');

  -- the old page sends no "was": as before
  p := acc_save_person('Zz T7 Boss', jsonb_build_object('person_id', r, 'role', 'Old page', 'rep', 'Zz T7 R.', 'sells', true));
  assert p->>'role' = 'Old page' and (p->>'sells')::boolean, 'without "was" as before: ' || p::text;
  raise notice 'part 1 ok';
end $$;
rollback;

-- ---- 2. Rights are not copied: whatever is sent, a new person starts with every right off
begin;
do $$
declare
  boss uuid; p jsonb; e text; k text; n int := 0;
  byone constant text := 'Rights are given one by one. Add the person without them.';
begin
  perform pg_temp.zz_people();
  boss := pg_temp.zz_id('Zz T7 Boss');
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L, %L, %L)', 'Zz T7 Boss', jsonb_build_object('name', 'Zz T7 New', 'copy_from', boss), 'zz-t7-hash-9', 'zz-t7-enc-9'));
  assert e = byone, 'copy_from is refused: ' || coalesce(e, 'added');
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L, %L, %L)', 'Zz T7 Boss', '{"name": "Zz T7 New", "copy_from": "nobody"}', 'zz-t7-hash-9', 'zz-t7-enc-9'));
  assert e = byone, 'whatever it says: ' || coalesce(e, 'added');
  e := pg_temp.zz_err(format('select acc_save_person(%L, %L)', 'Zz T7 Boss', jsonb_build_object('person_id', pg_temp.zz_id('Zz T7 Rita'), 'copy_from', boss)));
  assert e = byone, 'nor for a person who is there: ' || coalesce(e, 'saved');
  assert not exists (select 1 from board_users where name = 'Zz T7 New') and not exists (select 1 from acc_log), 'nobody was added, nothing logged';

  -- every key somebody could think of, each with a person of their own
  for p in select * from jsonb_array_elements(jsonb_build_array(
      '{}'::jsonb, '{"copy_from": null}'::jsonb, '{"copy_from": ""}'::jsonb,
      jsonb_build_object('rights', (select jsonb_object_agg(x, true) from unnest(acc_right_keys()) x)),
      (select jsonb_object_agg(x, true) from unnest(acc_right_keys()) x),
      '{"can_refund_sales": true, "can_view_board": true, "active": true, "role": "Lead", "sells": true}'::jsonb)) loop
    n := n + 1;
    p := acc_save_person('Zz T7 Boss', p || jsonb_build_object('name', 'Zz T7 New ' || n), 'zz-t7-new-' || n, 'zz-t7-enc-new-' || n);
    assert not exists (select 1 from jsonb_each_text(p->'rights') r where r.value <> 'false'), 'the answer: every right off: ' || p::text;
    for k in select r.key from board_users u, jsonb_each_text(to_jsonb(u)) r where u.name = 'Zz T7 New ' || n and r.key like 'can\_%' and r.value <> 'false' loop
      raise exception 'a new person has the right %', k;
    end loop;
  end loop;
  assert n = 6 and not exists (select 1 from acc_log where action = 'right'), 'and no line about a right';
  raise notice 'part 2 ok';
end $$;
rollback;

-- ---- 4. A passcode looked up
begin;
do $$
declare
  boss uuid; lena uuid; rita uuid; gone uuid; e text; x record;
  adm constant text := 'An administrator''s passcode cannot be shown. Issue a new one.';
begin
  perform pg_temp.zz_people();
  boss := pg_temp.zz_id('Zz T7 Boss'); lena := pg_temp.zz_id('Zz T7 Lena'); rita := pg_temp.zz_id('Zz T7 Rita'); gone := pg_temp.zz_id('Zz T7 Gone');

  -- two administrators: neither reads the other's, also not one who is switched off; the refusal leaves no line and no notice
  e := pg_temp.zz_err(format('select acc_passcode(%L, %L)', 'Zz T7 Boss', lena));
  assert e = adm, 'another administrator''s passcode: ' || coalesce(e, 'shown');
  e := pg_temp.zz_err(format('select acc_passcode(%L, %L)', 'Zz T7 Boss', gone));
  assert e = adm, 'nor one who is switched off: ' || coalesce(e, 'shown');
  assert not exists (select 1 from sec_notices) and not exists (select 1 from acc_log), 'a refusal writes nothing';
  e := pg_temp.zz_err(format('select acc_passcode(%L, %L)', 'Zz T7 Rita', rita));
  assert e like '%does not have access%', 'without the right not even one''s own: ' || coalesce(e, 'shown');

  -- a seller's: shown, with a line in History and an unread notice for the other administrator
  assert acc_passcode('Zz T7 Boss', rita) = 'zz-t7-enc-3', 'a seller''s passcode is shown';
  select kind, body, person, read_at, ip, to_jsonb(n)->'data' as data into x from sec_notices n;
  assert x.kind = 'passcode_shown' and x.person = 'Zz T7 Boss' and x.data = '{"who": "Zz T7 Boss", "whose": "Zz T7 Rita"}' and x.read_at is null and x.ip is null, 'the notice: ' || to_jsonb(x)::text;
  assert x.body = 'Passcode looked up: Zz T7 Rita, by Zz T7 Boss.', 'in words: ' || x.body;
  assert (select count(*) from acc_log where action = 'passcode_view') = 1, 'the line in History stays';
  -- one's own
  delete from sec_notices;
  assert acc_passcode('Zz T7 Lena', lena) = 'zz-t7-enc-2', 'one''s own passcode is shown to an administrator';
  assert (select count(*) from sec_notices n where kind = 'passcode_shown' and to_jsonb(n)->'data'->>'whose' = 'Zz T7 Lena' and read_at is null) = 1, 'every look writes one';

  -- a new passcode for another administrator: a notice; for a seller or for oneself: none
  delete from sec_notices;
  perform acc_set_passcode('Zz T7 Boss', rita, 'zz-t7-hash-31', 'zz-t7-enc-31');
  perform acc_set_passcode('Zz T7 Boss', boss, 'zz-t7-hash-11', 'zz-t7-enc-11');
  assert not exists (select 1 from sec_notices), 'not for a seller, not for oneself';
  perform acc_set_passcode('Zz T7 Boss', lena, 'zz-t7-hash-21', 'zz-t7-enc-21');
  select kind, body, person, read_at, to_jsonb(n)->'data' as data into x from sec_notices n;
  assert x.kind = 'passcode_replaced' and x.person = 'Zz T7 Boss' and x.data = '{"who": "Zz T7 Boss", "whose": "Zz T7 Lena"}' and x.read_at is null
     and x.body = 'New passcode for an administrator: Zz T7 Lena, issued by Zz T7 Boss.', 'the notice: ' || to_jsonb(x)::text;

  -- the only active administrator: a look-up is written as already read, nobody else could read it. A new passcode for somebody
  -- who may be an administrator again (here: switched off, with the right) stays unread: that person can read it then
  update board_users set can_manage_access = false where id = lena;
  delete from sec_notices;
  perform acc_passcode('Zz T7 Boss', rita);
  assert (select count(*) from sec_notices where read_at is not null) = 1 and ntc_unread('Zz T7 Boss') = 0, 'the only administrator is not told of a look of his own';
  perform acc_set_passcode('Zz T7 Boss', gone, 'zz-t7-hash-41', 'zz-t7-enc-41');
  assert ntc_unread('Zz T7 Boss') = 1 and (select kind from sec_notices where read_at is null) = 'passcode_replaced', 'a new passcode for an administrator who is switched off stays unread';
  update board_users set can_manage_access = true where id = lena;

  -- the right taken away, the passcode looked at, the right given back: the passcode is still an administrator's
  delete from sec_notices; delete from acc_log;
  update board_users set passcode_set_at = now() - interval '40 days' where id in (lena, rita);
  perform acc_set_right('Zz T7 Boss', lena, 'can_manage_access', false);
  e := pg_temp.zz_err(format('select acc_passcode(%L, %L)', 'Zz T7 Boss', lena));
  assert e = adm, 'a passcode from the time as an administrator is not shown: ' || coalesce(e, 'shown');
  assert not exists (select 1 from sec_notices) and (select count(*) from acc_log) = 1, 'that refusal writes nothing either';
  perform acc_set_passcode('Zz T7 Boss', lena, 'zz-t7-hash-22', 'zz-t7-enc-22');
  perform acc_set_right('Zz T7 Boss', lena, 'can_manage_access', true);
  assert ntc_unread('Zz T7 Lena') = 1 and (select n.kind || n.body from sec_notices n) = 'passcode_replacedNew passcode for an administrator: Zz T7 Lena, issued by Zz T7 Boss.', 'replaced meanwhile: she finds the notice unread';
  -- once a new one was issued without the right, it is anybody's passcode again
  perform acc_set_right('Zz T7 Boss', lena, 'can_manage_access', false);
  perform acc_set_passcode('Zz T7 Boss', lena, 'zz-t7-hash-23', 'zz-t7-enc-23');
  assert acc_passcode('Zz T7 Boss', lena) = 'zz-t7-enc-23', 'issued after the right was taken away: shown';
  -- two at once: the change that takes the right away began before the new passcode and waited for it. Its time is the older one, its
  -- line in the log is the later one, and that counts
  perform acc_set_right('Zz T7 Boss', lena, 'can_manage_access', true);
  perform acc_set_passcode('Zz T7 Boss', lena, 'zz-t7-hash-24', 'zz-t7-enc-24');
  perform acc_set_right('Zz T7 Boss', lena, 'can_manage_access', false);
  update acc_log set at = at - interval '1 minute' where log_id = (select max(log_id) from acc_log where field = 'can_manage_access');
  e := pg_temp.zz_err(format('select acc_passcode(%L, %L)', 'Zz T7 Boss', lena));
  assert e = adm, 'the order of the lines counts, not their times: ' || coalesce(e, 'shown');
  -- another right that changed hands makes nobody an administrator
  perform acc_set_right('Zz T7 Boss', rita, 'can_view_cost', true);
  assert acc_passcode('Zz T7 Boss', rita) is not null, 'a seller''s stays as it was';

  -- no passcode in any form
  assert not exists (select 1 from sec_notices n where to_jsonb(n)::text ~ 'zz-t7-(enc|hash)') and not exists (select 1 from acc_log l where to_jsonb(l)::text ~ 'zz-t7-(enc|hash)'), 'no notice and no line holds a passcode';
  raise notice 'part 4 ok';
end $$;
rollback;
select 'acc_t7_save_passcode ok' as result;
