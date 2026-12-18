-- public.ops_initial_fill(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_initial_fill(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_run bigint; v_stock int; v_transit int;
begin
  if not ops_has_right(p_actor, 'manage_stock') then
    raise exception 'not allowed: % lacks manage stock', p_actor;
  end if;
  if exists (select 1 from ops_pieces) then raise exception 'initial fill already done'; end if;

  select max(id) into v_run from cat_import_runs;

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state, last_seen_run, last_seen_at, price_uzs)
  select 1, m.brand, btrim(p.serial), m.article, m.model_id, p.variant_id, p.size, 'in_stock', p.import_run, now(), p.price_uzs
    from cat_pieces p
    join cat_variants v on v.variant_id = p.variant_id
    join cat_models   m on m.model_id   = v.model_id;
  get diagnostics v_stock = row_count;

  insert into ops_pieces(store_id, brand, serial, article, model_id, variant_id, size, state)
  select 1, m.brand, btrim(i.serial), coalesce(i.article, m.article), m.model_id, i.variant_id, i.size, 'in_transit'
    from cat_incoming i
    left join cat_variants v on v.variant_id = i.variant_id
    join cat_models m on m.model_id = coalesce(i.model_id, v.model_id)
   where not exists (select 1 from cat_pieces s where upper(btrim(s.serial)) = upper(btrim(i.serial)));
  get diagnostics v_transit = row_count;

  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
  select piece_id, null, state, 'initial_load', 'cat_run', v_run::text, p_actor from ops_pieces;

  return jsonb_build_object('in_stock', v_stock, 'in_transit', v_transit);
end $function$;
revoke execute on function public.ops_initial_fill(text) from public, anon, authenticated;
grant execute on function public.ops_initial_fill(text) to service_role;
