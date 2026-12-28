-- Rollback of 20270123_cat_photo_01_shared_file: one design per file again, and cat_photo_remove as it was before.
--
-- FIRST give every photo its own file back (the undo of the repointing). While two photos share a file this stops with
-- nothing changed: the old cat_photo_remove would delete a file that another design still shows.
-- One transaction. Safe to run twice. Then notify pgrst, 'reload schema';
begin;
set local lock_timeout = '5s';
lock table public.cat_photos in share row exclusive mode;
do $$
begin
  if exists (select 1 from public.cat_photos group by path_full having count(*) > 1)
     or exists (select 1 from public.cat_photos group by path_thumb having count(*) > 1) then
    raise exception 'Some photos share a file: give each its own file first.';
  end if;
end $$;
alter table public.cat_photos drop constraint if exists cat_photos_path_full_key;
alter table public.cat_photos add constraint cat_photos_path_full_key unique (path_full);
alter table public.cat_photos drop constraint if exists cat_photos_model_id_path_full_key;
drop index if exists public.cat_photos_path_full;
drop index if exists public.cat_photos_path_thumb;

CREATE OR REPLACE FUNCTION public.cat_photo_remove(p_piece uuid, p_photo bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare g record; r record; v_file text;
begin
  select * into g from edt_photo_guard(p_piece, p_actor);
  select c.variant_id, c.path_full, c.path_thumb into r from cat_photos c where c.id = p_photo and c.model_id = g.o_model;
  if not found then raise exception 'That photo is not of this design.'; end if;
  select c.source_file into v_file from cat_photos c where c.id = p_photo;
  delete from cat_photos where id = p_photo;
  if v_file is not null then
    insert into cat_photos_removed(model_id, source_file, removed_by) values (g.o_model, v_file, p_actor)
      on conflict (model_id, source_file) do update set removed_at = now(), removed_by = excluded.removed_by;
  end if;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'photo', 'removed', null, 'manual', p_actor);
  perform edt_photo_renumber(g.o_model, r.variant_id);
  perform edt_photo_image_key(g.o_model);
  return edt_photo_answer(g.o_model, g.o_variant)
         || jsonb_build_object('removed', jsonb_build_object('path_full', r.path_full, 'path_thumb', r.path_thumb));
end $function$;
revoke execute on function public.cat_photo_remove(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.cat_photo_remove(uuid, bigint, text) to service_role;
commit;
