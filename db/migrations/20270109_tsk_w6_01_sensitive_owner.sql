-- Tasks, wave 6, slice 6.6: a sensitive task is not given to somebody who cannot see sensitive tasks (the owner, 25 Dec 2026).
-- Before, it was saved, left that person's list, and nobody was told.
--   1. tsk_snapshot: each person in "people" has the key "sensitive" (may see sensitive tasks, by the rule of tsk_me), so that
--      the page can say so before saving. Only a person who may see sensitive tasks gets the key; for everybody else it is absent.
--   2. tsk_save: a save that changes the owner or the mark, and leaves the task sensitive with an owner who may not see it, is
--      refused: "That person cannot see sensitive tasks. Choose another person." So is an owner who is switched off or who is a name
--      from the old Board. Nobody as owner is fine. A task that stands that way already can still be changed in its other fields.
-- Functions only: no table, no data, no right changes. The page and the service from before work with it: the service passes both
-- answers on as they are, and an older page shows the refusal's sentence.
-- Safe to run twice. Undo: db/rollback/tsk_w6_01_sensitive_owner_rollback.sql.
-- Tests: db/tests/tsk_t5_sensitive_owner.sql, db/tests/tsk_t6_same_answers.sql.
set local lock_timeout = '5s';

-- include: db/functions/tsk_snapshot.sql
-- include: db/functions/tsk_save.sql
