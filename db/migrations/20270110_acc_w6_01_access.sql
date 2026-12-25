-- Access Management, wave 6, slice 6.6b (the owner's answers of 25 Dec 2026).
--   1. Two administrators, one person: acc_save_person compares "was" (role, rep, sells as the form saw them) and refuses the
--      whole save when somebody else changed a field meanwhile. Without "was", the page of before, nothing is compared.
--   2. Rights are not copied: "copy_from" is refused. A new person starts with every right off.
--   3. Another administrator's passcode cannot be looked up, only replaced; also when the right was taken away after the passcode
--      was set. A look-up (passcode_shown) and a new passcode for another administrator (passcode_replaced) leave a notice; a
--      look-up by the only active administrator is written as read.
--   4. Notices carry the values of their sentence (sec_notices.data), so that a page can say it in its own language; the
--      sentence in "body" stays. The till's discount notice has none: its function is the one that posts a sale and stays as it is.
--   5. ntc_list and the new acc_history reach the older lines; acc_snapshot says how many lines the history has.
--   6. Logins: the latest sign-ins keep to the period; logins named "QA ..." and "Claude ..." are left out everywhere.
--   7. A browser that is not remembered because the person has 8 already (device_full, one a day per person), and an old one
--      dropped to make room (device_dropped), leave a notice. Sign-in itself is the same.
--   8. Switching a person off: browsers that other active people use stay remembered, under the one who used them last
--      (ses_devices.handed_over: they do not count towards that person's own eight).
--   9. dev_this: which remembered browser is asking.
--  10. The tool table: Access is greyed for those without the right, not hidden; Tasks in Russian without the long dash.
-- No right of anybody changes. The pages and services from before work with it.
-- Safe to run twice. Undo: db/rollback/acc_w6_01_access_rollback.sql.
-- Tests: db/tests/acc_t7_save_passcode.sql, acc_t8_devices_notices.sql, acc_t9_history_logins_tools.sql, acc_t10_w6_way_back.sql.
set local lock_timeout = '5s';

alter table public.sec_notices add column if not exists data jsonb;
alter table public.ses_devices add column if not exists handed_over boolean not null default false;

-- two functions get one more argument at the end, with a default: the one without it goes, or a call with the old arguments
-- would fit both
drop function if exists public.sec_notice(text, text, text, text);
drop function if exists public.ntc_list(text, text, integer);

-- include: db/functions/sec_notice.sql
-- include: db/functions/ntc_list.sql
-- include: db/functions/acc_admin_code.sql
-- include: db/functions/acc_passcode_notice.sql
-- include: db/functions/acc_passcode.sql
-- include: db/functions/acc_set_passcode.sql
-- include: db/functions/acc_save_person.sql
-- include: db/functions/dev_heirs.sql
-- include: db/functions/acc_switch_off.sql
-- include: db/functions/acc_tasks_of.sql
-- include: db/functions/acc_snapshot.sql
-- include: db/functions/acc_history.sql
-- include: db/functions/dev_this.sql
-- include: db/functions/dev_forget.sql
-- include: db/functions/ses_settle.sql
-- include: db/functions/crm_export_record.sql
-- include: db/functions/usage_report.sql

update public.app_tools set no_right = 'grey' where id = 'access' and no_right <> 'grey';
update public.app_tools set desc_ru = 'Кто что делает и к какому сроку, в бутике и в бэк-офисе.'
 where id = 'tasks' and desc_ru <> 'Кто что делает и к какому сроку, в бутике и в бэк-офисе.';
