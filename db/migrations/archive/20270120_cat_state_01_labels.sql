-- Catalogue: Reserved and Marketing, set and filtered there (the owner, 25 Dec 2026).
--   1. A right of its own, board_users.can_reserve_pieces ("Reserve and lend pieces" in Access), off for everyone. Who may
--      "Manage stock" may do it without it; both need "See the Catalogue".
--   2. cat_set_piece_state: in stock to Reserved or Marketing and back, nothing else. Marketing is the state "booked_out"
--      under its new word; no state is added and no piece changes.
--   3. The filter's tags "reserved", "marketing" and "damaged": every design with such a piece, whatever else of it can be
--      had. Told only to a caller that asks with piece_states. "held" stays for the page and the service of before.
-- The page and the services from before work with it. Safe to run twice. Undo: db/rollback/cat_state_01_labels_rollback.sql.
-- Test: db/tests/cat_t12_piece_states.sql.
set local lock_timeout = '5s';

alter table public.board_users add column if not exists can_reserve_pieces boolean not null default false;
comment on column public.board_users.can_reserve_pieces is 'Sets Reserved and Marketing on a piece in the Catalogue, and takes them off. Needs can_view_catalogue.';

-- include: db/functions/acc_right_keys.sql
-- include: db/functions/ops_has_right.sql
-- include: db/functions/cat_set_piece_state.sql
-- include: db/functions/cat_rebuild_facets_v2.sql
-- include: db/functions/cat_filter_v2.sql

-- the next read of a list builds the tags
update public.cat_facet_revision set dirty = true where singleton and not dirty;
