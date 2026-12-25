-- Catalogue, folding, step 2: what the page needs to show one card per design with buttons for its versions.
-- One switch, off after this migration: cat_facet_revision.folded. Off, every answer is as before (cat_reference says
-- `folds: false` besides). On, by
--   update cat_facet_revision set folded = true where singleton;
-- the tiles count designs and the page asks the list for designs. The same line with false goes back. No data changes.
-- Also: cat_merge_sizes no longer stops when two sizes of a reference both have no arrival year.
-- Order: this, the page, catalogue-api, the switch. Safe to run twice.
-- Undo: db/rollback/cat_fold_02_page_rollback.sql. Test: db/tests/cat_t10_fold_page.sql.
set local lock_timeout = '5s';

alter table public.cat_facet_revision add column if not exists folded boolean not null default false;
comment on column public.cat_facet_revision.folded is 'The Catalogue shows one card per design (cat_folds). Read by cat_reference; the service and the page follow it.';

-- include: db/functions/cat_fold_label.sql
-- include: db/functions/cat_fold_versions.sql
-- include: db/functions/cat_buyers_of.sql
-- include: db/functions/cat_model_buyers.sql
-- include: db/functions/cat_filter_v2.sql
-- include: db/functions/cat_reference.sql
-- include: db/functions/cat_merge_sizes.sql
