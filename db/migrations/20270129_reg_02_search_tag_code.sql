-- Till scanning, part 2: the till's search finds a piece by the 12-digit code on its tag (the owner approved the design,
-- 29 Dec 2026). One function changes, pos_search_pieces; no table, right or service does.
--   1. A text that is a valid tag code (lbl_tag_code_ok), white space and no-break spaces left out, is looked up in
--      ops_pieces.tag_code and nowhere else: the piece that holds it, or nothing. Never as a barcode, a serial or words.
--   2. The tag's piece is given in any state, also not received or in transit, with its state: a tag in the hand is
--      never answered with nothing. Only a piece in stock that no suspended sale holds is sellable, as before.
--   3. Any other text is answered as before.
-- Needs 20270127_lbl_01_tag_code (the column and lbl_tag_code_ok). Safe to run twice: it replaces the function's text.
-- Undo: db/rollback/reg_02_search_tag_code_rollback.sql. Test: db/tests/pos_t12_search_tag_code.sql.
set local lock_timeout = '5s';

-- include: db/functions/pos_search_pieces.sql
