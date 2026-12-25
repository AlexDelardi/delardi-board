-- Catalogue, folding, step 3: new references find their card by themselves, at a stock upload and at a Colibri load.
-- stk_import says for each new reference joins, check or new (the preview by doing it and undoing it); a check becomes a
-- question in Inventory's Review (stk_design_list, stk_design_decide). A fault in the sorting never stops a load. Fabio's
-- reference with a ring size at its end is the reference without it, when we have that one.
-- New fields in answers only: the page from before does not read them. Safe to run twice.
-- Undo: db/rollback/cat_fold_03_arrivals_rollback.sql. Test: db/tests/cat_t11_fold_arrivals.sql.
set local lock_timeout = '5s';

-- include: db/functions/cat_fold_row.sql
-- include: db/functions/cat_fold_take.sql
-- include: db/functions/stk_fold_rows.sql
-- include: db/functions/stk_fold_preview.sql
-- include: db/functions/stk_row_design.sql
-- include: db/functions/stk_import.sql
-- include: db/functions/cat_load.sql
-- include: db/functions/stk_design_list.sql
-- include: db/functions/stk_design_decide.sql
