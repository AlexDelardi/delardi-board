-- Tasks, the CRM and the tool table, wave 6, slice 6.7 (the owner, 25 Dec 2026: yes to 1 and 2).
--   1. crm_cockpit: each request in "missed" (What clients asked for) has the key "do_not_contact", as each date has. The request of such
--      a client stays in the list; the page says beside the name that the client is not to be contacted. Nothing else in the answer
--      changes: "to_contact" and "follow_ups" leave such clients out already.
--   2. tsk_save: "With" follows the rule of the owner (20270109_tsk_w6_01_sensitive_owner.sql). A save that changes "With" or the mark,
--      and leaves the task sensitive with somebody there who may not see it, is refused: "The person under "With" cannot see sensitive
--      tasks. Choose another person." So is a name that is nobody here or somebody switched off. Nobody there is fine. A task that
--      stands that way already can still be changed in its other fields.
--   3. crm_add_note: a record that was merged into another one takes no note any more: "This record was merged into {id}. Write the note
--      there.", where {id} is the record that was kept, at the end of a chain of merges. Before, the note was stored on the merged record
--      and was missing on the one kept. A deleted record still takes a note.
--   4. The tool table: Inventory's description says "marketing" for a piece lent to marketing, in both languages, as Inventory does since
--      20270120_cat_state_01_labels.sql (the same sentence as ui/registry.json).
-- Three functions and two sentences in the tool table: no table changes, no row of a client or a task, no right. The pages and the services
-- from before work with it: both services pass the answers on as they are, an older Cockpit does not read the new key, and an older
-- Tasks or CRM page shows the refusal's sentence.
-- Safe to run twice. Undo: db/rollback/tsk_w6_02_helper_crm_requests_rollback.sql.
-- Tests: db/tests/crm_t1_cockpit.sql, db/tests/crm_t6_note_merged.sql, db/tests/tool_t1_registry.sql,
-- db/tests/tsk_t7_sensitive_helper.sql, db/tests/tsk_t8_same_answers.sql.
set local lock_timeout = '5s';

-- include: db/functions/crm_add_note.sql
-- include: db/functions/crm_cockpit.sql
-- include: db/functions/tsk_save.sql

update public.app_tools set desc_ru = 'Каждое изделие и где оно: в наличии, в резерве, в маркетинге или в пути.'
 where id = 'inventory' and desc_ru <> 'Каждое изделие и где оно: в наличии, в резерве, в маркетинге или в пути.';
update public.app_tools set desc_en = 'Every piece and where it is: in stock, reserved, with marketing or in transit.'
 where id = 'inventory' and desc_en <> 'Every piece and where it is: in stock, reserved, with marketing or in transit.';
