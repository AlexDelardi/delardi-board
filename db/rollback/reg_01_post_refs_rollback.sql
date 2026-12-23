-- Rollback of 20270104_reg_01_post_refs: the two functions of the one-time posting reference are dropped.
--
-- THE TABLE pos_post_refs STAYS, on purpose. It is the only record of which attempts were posted. If it were dropped
-- and the step run again later, a till that still holds such an attempt would hear "not posted" about a real sale, and
-- the sale could be posted a second time. Nothing reads or writes it once the functions are gone, and it is closed to
-- the outside roles. Do not drop it by hand either.
--
-- Order of going back, each step only after the one before:
--   1. the service: deploy the previous sales-api. The page then posts the way it did before (its fallback);
--   2. the page: revert the merge, if it is to go back too;
--   3. this file. Run while the new service is still there, every post would end in a server error.
-- Then notify pgrst, 'reload schema';
-- To come back: run the migration again. It keeps the table's rows and makes the functions again. Safe to run twice.
begin;
set local lock_timeout = '5s';
drop function if exists public.pos_post_once(jsonb, uuid, text);
drop function if exists public.pos_post_check(uuid, text, boolean);
commit;
