-- public.stk_diff_decide(p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_diff_decide(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d record; o ops_pieces%rowtype; v_take boolean; v_ids bigint[]; v_pieces uuid[]; v_kept int := 0; v_taken int := 0; v_skipped int := 0;
  has_ids boolean := coalesce(jsonb_typeof(p->'ids') = 'array', false); has_f boolean := coalesce(jsonb_typeof(p->'filters') = 'object', false);
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if jsonb_typeof(p->'take') is distinct from 'boolean' or has_ids = has_f or (has_ids and jsonb_array_length(p->'ids') = 0) then
    raise exception 'Say which differences to decide.';
  end if;
  v_take := (p->>'take')::boolean;
  -- which lines, read without locking
  select coalesce(array_agg(x.diff_id), '{}'), coalesce(array_agg(distinct x.piece_id), '{}') into v_ids, v_pieces
    from ops_colibri_diffs x join ops_pieces pc on pc.piece_id = x.piece_id
   where x.status = 'open'
     and (not has_ids or x.diff_id in (select (e #>> '{}')::bigint from jsonb_array_elements(p->'ids') e))
     and (not has_f or ((nullif(btrim(p->'filters'->>'brand'), '') is null or pc.brand = btrim(p->'filters'->>'brand'))
                    and (nullif(btrim(p->'filters'->>'field'), '') is null or x.field = btrim(p->'filters'->>'field'))));
  -- the pieces first, then their lines: the order a Colibri load takes them in, so the two never wait on each other
  perform 1 from ops_pieces where piece_id = any(v_pieces) order by piece_id for update;
  for d in
    select x.* from ops_colibri_diffs x
     where x.diff_id = any(v_ids) and x.status = 'open'      -- a line a load closed while we waited is left alone
     order by x.diff_id
     for update of x
  loop
    select * into o from ops_pieces where piece_id = d.piece_id;
    if not v_take then
      update ops_colibri_diffs set status = 'kept', decided_by = p_actor, decided_at = now() where diff_id = d.diff_id;
      v_kept := v_kept + 1;
      continue;
    end if;
    -- a piece that left since the line was raised, or a colour no longer in the catalogue: nothing to change
    if o.state in ('sold', 'not_received')
       or (d.field = 'design' and not exists (select 1 from cat_variants v where v.variant_id = d.colibri_data->>'variant_id')) then
      update ops_colibri_diffs set status = 'superseded', decided_by = p_actor, decided_at = now() where diff_id = d.diff_id;
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if d.field = 'price' then
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'price', o.price_uzs::text, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set price_uzs = d.colibri::bigint, updated_at = now() where piece_id = o.piece_id;
    elsif d.field = 'size' then
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'size', o.size, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set size = d.colibri, updated_at = now() where piece_id = o.piece_id;
    elsif d.field = 'barcode' then
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'barcode', o.barcode, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set barcode = d.colibri, updated_at = now() where piece_id = o.piece_id;
    else
      insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (o.piece_id, 'design', o.variant_id, d.colibri, 'colibri_review', p_actor);
      update ops_pieces set article = coalesce(d.colibri_data->>'article', article), model_id = d.colibri_data->>'model_id',
                            variant_id = d.colibri_data->>'variant_id', updated_at = now() where piece_id = o.piece_id;
    end if;
    update ops_colibri_diffs set status = 'taken', decided_by = p_actor, decided_at = now() where diff_id = d.diff_id;
    v_taken := v_taken + 1;
  end loop;
  return jsonb_build_object('kept', v_kept, 'taken', v_taken, 'skipped', v_skipped);
end $function$;
revoke execute on function public.stk_diff_decide(jsonb, text) from public, anon, authenticated;
grant execute on function public.stk_diff_decide(jsonb, text) to service_role;
