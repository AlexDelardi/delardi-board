-- Tasks and the CRM's Cockpit, wave 6, slice 6.7 (the owner, 25 Dec 2026: yes to both).
--   1. crm_cockpit: each request in "missed" (What clients asked for) has the key "do_not_contact", as each date has. The request of such
--      a client stays in the list; the page says beside the name that the client is not to be contacted. Nothing else in the answer
--      changes: "to_contact" and "follow_ups" leave such clients out already.
--   2. tsk_save: "With" follows the rule of the owner (20270109_tsk_w6_01_sensitive_owner.sql). A save that changes "With" or the mark,
--      and leaves the task sensitive with somebody there who may not see it, is refused: "The person under "With" cannot see sensitive
--      tasks. Choose another person." So is a name that is nobody here or somebody switched off. Nobody there is fine. A task that
--      stands that way already can still be changed in its other fields.
-- Functions only: no table, no data, no right changes. The pages and the services from before work with it: both services pass the
-- answers on as they are, an older Cockpit does not read the new key, and an older Tasks page shows the refusal's sentence.
-- Safe to run twice. Undo: db/rollback/tsk_w6_02_helper_crm_requests_rollback.sql.
-- Tests: db/tests/crm_t1_cockpit.sql, db/tests/tsk_t7_sensitive_helper.sql, db/tests/tsk_t8_same_answers.sql.
set local lock_timeout = '5s';

-- include: db/functions/crm_cockpit.sql
-- include: db/functions/tsk_save.sql
