-- Access, wave 6 (20270110_acc_w6_01_access.sql): there and back. The migration a second time changes nothing; its rollback gives the
-- twelve functions of before by their fingerprint, takes the new ones and the column away and keeps every notice with its sentence;
-- twice too; and the migration after it gives the built database again. Rolled back at the end: nothing here commits.
\set QUIET on
\set accw_rollback `sed -E '/^(begin|commit);[[:space:]]*$/d' db/rollback/acc_w6_01_access_rollback.sql`
\set accw_body `db/dev/make_paste.sh --body "$(ls db/migrations/20270110_acc_w6_01_access.sql db/migrations/archive/20270110_acc_w6_01_access.sql 2>/dev/null | head -1)" | sed -E '/^(begin|commit);[[:space:]]*$/d'`
\set drift_q `sed -E '$ s/;[[:space:]]*$//' db/checks/drift.sql`
begin;
set local client_min_messages = warning;
select set_config('zz.drift_q', :'drift_q', true) as a \gset zz_
create function pg_temp.zz_drift() returns text language plpgsql as $$
declare v text;
begin
  execute 'select string_agg(e.key || ''='' || e.value, '' '' order by e.key) from (select to_jsonb(d) j from (' || current_setting('zz.drift_q') || ') d) x, jsonb_each_text(x.j) e' into v;
  return v;
end $$;
create function pg_temp.zz_check_old(p_when text) returns void language plpgsql as $$
declare r record;
begin
  for r in select * from (values
    ('acc_passcode(text,uuid)', '077342ccb09b744f9f4e12da3b4c139d'),
    ('acc_save_person(text,jsonb,text,text)', '37d864d78d8f5da0c67db006877f8ada'),
    ('acc_set_passcode(text,uuid,text,text)', 'bc47e87ec23dc8e8ad5be32224a92801'),
    ('acc_snapshot(text)', '6fd5be080dd5541f37feb156e04b6a89'),
    ('acc_switch_off(text,uuid,uuid)', 'a02327d190fc11b91fda98003d3aa7fc'),
    ('acc_tasks_of(text,uuid,uuid)', 'e0860f3ea99ca0ac67d31f5aa58b928b'),
    ('crm_export_record(text,text,jsonb,integer,boolean)', '54d9c2ee5e9fff4d0f5c1103881a0a94'),
    ('dev_forget(text,bigint)', '87aac6d232276d076c50a00204f53e83'),
    ('ntc_list(text,text,integer)', 'b7728c2427846e7d19379cc24ab89140'),
    ('sec_notice(text,text,text,text)', '7134b40a2aa07ab1d3bd215bf8e36269'),
    ('ses_settle(bigint,boolean,text,text,text)', 'fbdde7dea2f4c52f8db98fac268ed273'),
    ('usage_report(integer)', '8757ae8ed4bf12e22cbc0091953df9f0')) v(fn, md) loop
    assert (select md5(prosrc) from pg_proc where oid = to_regprocedure('public.' || r.fn)) = r.md, format('%s: %s is not the text of before', p_when, r.fn);
    assert not has_function_privilege('anon', 'public.' || r.fn, 'execute') and has_function_privilege('service_role', 'public.' || r.fn, 'execute'), format('%s: who may run %s', p_when, r.fn);
  end loop;
  assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('acc_history', 'acc_admin_code', 'acc_passcode_notice', 'dev_heirs', 'dev_this')), p_when || ': the new functions are gone';
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('sec_notice', 'ntc_list')) = 2, p_when || ': one of each';
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sec_notices' and column_name = 'data'), p_when || ': the column is gone';
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ses_devices' and column_name = 'handed_over'), p_when || ': the mark of a browser taken over is gone';
  assert (select no_right from app_tools where id = 'access') = 'hide', p_when || ': the tool table';
  assert (select body from sec_notices where kind = 'zz_back') = 'Zz way back.', p_when || ': a notice keeps its sentence';
end $$;
select set_config('zz.built', pg_temp.zz_drift(), true) as a \gset zz_
do $$ begin perform sec_notice('zz_back', 'Zz way back.', null, null, '{"who": "Zz"}'); end $$;

:accw_body
;
do $$ begin
  assert pg_temp.zz_drift() = current_setting('zz.built') and (select data->>'who' from sec_notices where kind = 'zz_back') = 'Zz', 'the migration a second time changes nothing';
end $$;
:accw_rollback
;
do $$ begin perform pg_temp.zz_check_old('rollback'); end $$;
:accw_rollback
;
do $$ begin perform pg_temp.zz_check_old('rollback, twice'); end $$;
:accw_body
;
do $$ begin
  assert pg_temp.zz_drift() = current_setting('zz.built'), 'and the migration after it gives the built database';
  assert (select no_right from app_tools where id = 'access') = 'grey', 'with the tool table';
end $$;
rollback;
\set QUIET off
select 'acc_t10_w6_way_back ok' as result;
