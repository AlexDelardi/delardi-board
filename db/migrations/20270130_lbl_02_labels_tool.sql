-- Labels, part 2: what the Labels page stands on (the owner approved the design, 29 Dec 2026). The page picks pieces in
-- store, prints their tags and keeps a record of every print; its service asks the three functions lbl_start, lbl_list
-- and lbl_record, and nothing else.
--   1. board_users.can_print_tags ("Print tags" in Access), false by default. The step gives it to nobody: it is
--      switched on in Access, person by person.
--   2. acc_right_keys: Access gives and takes it; it stands directly before "Manage access".
--   3. lbl_prints: the record, one row per piece and batch, with the layout and the price that was on the paper.
--   4. lbl_me (who may), lbl_rows (the pieces in store with their newest print), lbl_start (what the page gets when it
--      opens), lbl_list (the list and its filters) and lbl_record (the tags a person confirms were printed).
--   5. The tool's entry "labels" in the list of tools, seventh; Access moves to the eighth place.
-- Nothing that exists changes its answer, except the list of tools (one entry more) and the list of rights (one more).
-- Safe to run twice: a second run leaves the right with whoever has it, and the record, the entry and the order of the
-- tools as they are. It ends with a check of its own and stops, with nothing changed, if the entry, the right's column
-- or the record is not there.
-- Undo: db/rollback/lbl_02_labels_tool_rollback.sql. Test: db/tests/lbl_t2_labels_tool.sql.
set local lock_timeout = '5s';

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_print_tags') then
    alter table public.board_users add column can_print_tags boolean not null default false;
  end if;
end $$;
comment on column public.board_users.can_print_tags is 'May open Labels and print tags.';

-- include: db/functions/acc_right_keys.sql

create table if not exists public.lbl_prints (
  print_id   bigint generated always as identity primary key,
  batch_id   uuid not null,
  piece_id   uuid not null references public.ops_pieces(piece_id),
  store_id   smallint not null,
  tag_code   text not null,
  layout     text not null check (layout in ('tag_58x31', 'dumbbell_56x13')),
  -- what was on the paper: the price sent with the confirmation, which a later change of the piece's price does not touch
  price_uzs  bigint,
  reprint    boolean not null,
  printed_by text not null,
  printed_at timestamptz not null default now(),
  unique (batch_id, piece_id)
);
alter table public.lbl_prints enable row level security;
revoke all on table public.lbl_prints from public, anon, authenticated;
revoke all on sequence public.lbl_prints_print_id_seq from public, anon, authenticated;
create index if not exists lbl_prints_piece_at on public.lbl_prints (piece_id, printed_at desc);
comment on table public.lbl_prints is 'Labels: one row per tag a person confirmed as printed. A batch is one press of Print; a piece is in a batch once.';

-- include: db/functions/lbl_me.sql
-- include: db/functions/lbl_rows.sql
-- include: db/functions/lbl_start.sql
-- include: db/functions/lbl_list.sql
-- include: db/functions/lbl_record.sql

-- The entry: Labels takes the seventh place, before Access, which moves to the eighth first (a place is used once).
-- (on conflict do nothing: a name or text corrected later needs its own update statement.)
update public.app_tools set "position" = 8 where id = 'access' and "position" = 7;
insert into public.app_tools (id, aliases, "position", name_en, short_en, name_ru, short_ru, desc_en, desc_ru, art, open_rights, no_right) values
  ('labels', '{}', 7, 'Label Printing', 'Labels', 'Печать бирок', 'Бирки',
   'Print the tag with its QR code for any piece, one by one or a whole arrival.',
   'Напечатать бирку с QR-кодом: по одной или на всю поставку.',
   'labels.webp', '{can_print_tags}', 'grey')
on conflict (id) do nothing;

-- The end check: anything missing stops the step with nothing changed.
do $$
begin
  if not exists (select 1 from public.app_tools where id = 'labels') then
    raise exception 'lbl_02: the list of tools has no entry "labels" (nothing was changed)';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'board_users' and column_name = 'can_print_tags') then
    raise exception 'lbl_02: board_users has no column can_print_tags (nothing was changed)';
  end if;
  if to_regclass('public.lbl_prints') is null then
    raise exception 'lbl_02: the table lbl_prints is not there (nothing was changed)';
  end if;
end $$;
