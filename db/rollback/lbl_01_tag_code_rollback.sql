-- Rollback of 20270127_lbl_01_tag_code: the column ops_pieces.tag_code goes, with its check and its index, and so do the
-- trigger ops_pieces_tag_code, the three functions lbl_tag_code_make, lbl_tag_code_ok and lbl_tag_code_trg, and the
-- sequence lbl_tag_code_seq. The pieces themselves are not touched, and no other function changes.
-- EVERY CODE IS LOST. Applying the step again gives new numbers, from 1, to whatever is in store that day: a piece does
-- not get its old code back, and a code that was on one piece's tag can be given to another piece. So this must not be
-- used once tags have been printed. It is for the time before that only.
-- Whatever reads tag_code by then (the till's search, the Labels page) has to go back first: it would fail without the column.
-- A lock not free within 5 seconds stops it with nothing changed: run it again. Safe to run twice.
-- ONCE TAGS ARE PRINTED this file is not run. What to do instead:
--   To stop new codes for a while and lose none: "alter table public.ops_pieces disable trigger ops_pieces_tag_code;"
--   keeps every code. After "enable trigger", run the migration again: the pieces that came into store meanwhile get theirs.
--   A piece row put back from a backup is put back with the trigger disabled, so that it keeps its old code: with the
--   trigger on, a row carrying a code is refused, and a row without one gets a new number that no longer matches its tag.
--   The sequence is never set back: if lbl_tag_code_seq is behind the highest running number on a piece, a write that
--   needs a new code fails on the unique index ops_pieces_tag_code_key (and a caller such as ops_edit_state may report
--   that as a duplicate serial).
begin;
set local lock_timeout = '5s';

drop trigger if exists ops_pieces_tag_code on public.ops_pieces;
drop function if exists public.lbl_tag_code_trg();
-- the check ops_pieces_tag_code_check and the index ops_pieces_tag_code_key go with the column
alter table public.ops_pieces drop column if exists tag_code;
drop function if exists public.lbl_tag_code_ok(text);
drop function if exists public.lbl_tag_code_make(bigint);
drop sequence if exists public.lbl_tag_code_seq;
commit;
notify pgrst, 'reload schema';
