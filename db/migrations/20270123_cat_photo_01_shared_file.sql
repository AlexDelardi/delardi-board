-- Catalogue: several designs may show one picture file (the owner, 28 Dec 2026).
--   1. cat_photos: a file may stand on more than one design, once per design. Until now every carat size of a design
--      needed its own copy of the same picture.
--   2. cat_photo_remove: the answer names a file for deletion only when no other photo uses it (Inventory deletes what
--      is named). The answer keeps its shape; a file that stays is null, which Inventory's service already passes over.
-- No row, no file and no page changes. The services from before work with it. Safe to run twice.
-- Undo: db/rollback/cat_photo_01_shared_file_rollback.sql. Test: db/tests/cat_t14_shared_photo.sql.
set local lock_timeout = '5s';

alter table public.cat_photos drop constraint if exists cat_photos_path_full_key;
alter table public.cat_photos drop constraint if exists cat_photos_model_id_path_full_key;
alter table public.cat_photos add constraint cat_photos_model_id_path_full_key unique (model_id, path_full);
create index if not exists cat_photos_path_full on public.cat_photos (path_full);
create index if not exists cat_photos_path_thumb on public.cat_photos (path_thumb);

-- include: db/functions/cat_photo_remove.sql
