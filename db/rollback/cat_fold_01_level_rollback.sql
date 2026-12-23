-- Rollback of 20270105_cat_fold_01_level: the level above a reference goes, with every answer given about it.
-- Nothing else is touched: no reference, piece, price or sale ever depended on it.
-- Keep the answers first when there are any:
--   select model_id, answer, actor, at, was from cat_fold_log order by id;
--   select * from cat_fold_members where decided_by is not null;
-- Only while nothing reads the tables (before the Catalogue and Inventory steps, or after going back from them).
-- Then notify pgrst, 'reload schema'; to come back, run the migration again and fill it. Safe to run twice.
begin;
set local lock_timeout = '5s';
drop function if exists public.cat_fold_decide(text, text, text, text);
drop function if exists public.cat_fold_fill(text);
drop function if exists public.cat_fold_assign(text);
drop function if exists public.cat_fold_fresh(text);
drop function if exists public.cat_fold_tidy();
drop function if exists public.cat_fold_suggest(jsonb);
drop function if exists public.cat_fold_row_key(jsonb);
drop function if exists public.cat_fold_row(text);
drop function if exists public.cat_fold_key(text, text, text, text, text[], text);
drop table if exists public.cat_fold_log;
drop table if exists public.cat_fold_members;
drop table if exists public.cat_folds;
drop function if exists public.cat_fold_carry();
commit;
