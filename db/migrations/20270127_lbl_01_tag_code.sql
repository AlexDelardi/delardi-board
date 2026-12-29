-- Labels, part 1: every piece in store gets a 12-digit code of its own, to be printed as a QR on its tag (the owner
-- approved the design, 29 Dec 2026). The database gives the code; nobody writes it, it never changes and is never reused.
--   1. lbl_tag_code_make(n) and lbl_tag_code_ok(code): the code of a running number, and whether a text is a code. A 2,
--      the running number in ten digits, and the check digit of a 12-digit product code: 200000000011, 200000000028, ...
--   2. lbl_tag_code_seq: the one running number, for all stores.
--   3. ops_pieces.tag_code: empty or a code, and no code twice.
--   4. The trigger ops_pieces_tag_code (lbl_tag_code_trg): a piece gets its code the moment it is in store (in stock,
--      reserved, booked out or damaged), whichever function wrote the row, and keeps it in every later state. A piece
--      in transit, sold or not received gets none. Any other write to the column is refused.
--   5. The pieces in store today get theirs, in one statement.
-- Nothing that exists changes its answer: no function, view, page or service reads the column yet. Safe to run twice: a
-- second run changes no code and makes none. It ends with a check of its own and stops, with nothing changed, if a
-- piece in store has no code, a code is not valid, or a piece out of store was given one.
-- Undo: db/rollback/lbl_01_tag_code_rollback.sql (not once tags have been printed). Test: db/tests/lbl_t1_tag_code.sql.
set local lock_timeout = '5s';

-- include: db/functions/lbl_tag_code_make.sql
-- include: db/functions/lbl_tag_code_ok.sql

create sequence if not exists public.lbl_tag_code_seq as bigint minvalue 1 start 1 maxvalue 9999999999 no cycle;
revoke all on sequence public.lbl_tag_code_seq from public, anon, authenticated;

alter table public.ops_pieces add column if not exists tag_code text;
comment on column public.ops_pieces.tag_code is 'The piece''s own 12-digit code, printed as a QR on its tag. Given by the database when the piece is first in store; never changed, never reused.';
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.ops_pieces'::regclass and conname = 'ops_pieces_tag_code_check') then
    alter table public.ops_pieces add constraint ops_pieces_tag_code_check check (tag_code is null or public.lbl_tag_code_ok(tag_code));
  end if;
end $$;
create unique index if not exists ops_pieces_tag_code_key on public.ops_pieces (tag_code);

-- include: db/functions/lbl_tag_code_trg.sql
drop trigger if exists ops_pieces_tag_code on public.ops_pieces;
create trigger ops_pieces_tag_code before insert or update on public.ops_pieces
  for each row execute function public.lbl_tag_code_trg();

-- The pieces in store today. The statement writes nothing itself: the trigger gives each row its code. The table is
-- locked by the statements above until the end, so nothing else changes a piece meanwhile; the count taken here is of
-- the pieces out of store that hold a code already (none on the first run), for the check at the end. The Catalogue
-- is not counted again: its stock trigger passes over a change of tag_code alone.
do $$
begin
  perform set_config('lbl.codes_out_of_store', (select count(*) from public.ops_pieces
    where tag_code is not null and state not in ('in_stock', 'reserved', 'booked_out', 'damaged'))::text, true);
end $$;
update public.ops_pieces set tag_code = null
 where tag_code is null and state in ('in_stock', 'reserved', 'booked_out', 'damaged');

-- The end check: anything wrong stops the step with nothing changed.
do $$
declare n bigint;
begin
  select count(*) into n from public.ops_pieces where tag_code is null and state in ('in_stock', 'reserved', 'booked_out', 'damaged');
  if n > 0 then raise exception 'lbl_01: % piece(s) in store have no tag code (nothing was changed)', n; end if;
  select count(*) into n from public.ops_pieces where tag_code is not null and not public.lbl_tag_code_ok(tag_code);
  if n > 0 then raise exception 'lbl_01: % tag code(s) are not valid (nothing was changed)', n; end if;
  select count(*) into n from public.ops_pieces where tag_code is not null and state not in ('in_stock', 'reserved', 'booked_out', 'damaged');
  if n <> current_setting('lbl.codes_out_of_store')::bigint then
    raise exception 'lbl_01: a piece out of store was given a tag code (% hold one, % before; nothing was changed)', n, current_setting('lbl.codes_out_of_store');
  end if;
end $$;
