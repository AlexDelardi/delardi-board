-- public.lbl_record(p_actor text, p_batch uuid, p_layout text, p_pieces jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_record(p_actor text, p_batch uuid, p_layout text, p_pieces jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me    jsonb := lbl_me(p_actor);
  v_n   int := case when jsonb_typeof(p_pieces) = 'array' then jsonb_array_length(p_pieces) else 0 end;
  v_new int;
begin
  -- The tags a person says were printed: one row per piece and batch, with the layout and the price that is on the
  -- paper. p_pieces: 1 to 500 of {"piece_id", "tag_code", "price_uzs"}. The batch is made by the page when Print is
  -- pressed, so a batch sent twice (confirmed twice, or the answer lost) writes nothing the second time.
  if p_layout is null or p_layout not in ('tag_58x31', 'dumbbell_56x13') then
    raise exception 'That is not a tag layout.';
  end if;
  if v_n < 1 or v_n > 500 then
    raise exception 'A batch takes 1 to 500 tags.';
  end if;
  -- Every piece must be on file with the very code that was drawn, whatever its state by now (a piece sold since the
  -- list was read was printed all the same). One that is not stops the whole batch: the list on the page is stale.
  if exists (select 1 from jsonb_array_elements(p_pieces) e
              where not exists (select 1 from ops_pieces o
                                 where o.piece_id = case when e->>'piece_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                                         then (e->>'piece_id')::uuid end
                                   and o.tag_code = e->>'tag_code')) then
    raise exception 'A piece in this batch is not on file with that code. Load the list again.';
  end if;
  -- a reprint is a print of a piece that has a row of another batch
  with ins as (
    insert into lbl_prints(batch_id, piece_id, store_id, tag_code, layout, price_uzs, reprint, printed_by)
    select p_batch, o.piece_id, o.store_id, o.tag_code, p_layout, (e->>'price_uzs')::bigint,
           exists (select 1 from lbl_prints x where x.piece_id = o.piece_id and x.batch_id <> p_batch), me->>'name'
      from jsonb_array_elements(p_pieces) e
      join ops_pieces o on o.piece_id = (e->>'piece_id')::uuid
    on conflict (batch_id, piece_id) do nothing
    returning 1)
  select count(*) into v_new from ins;
  -- the pieces as lbl_list gives them, in its order; one that is no longer in store is left out, as the list leaves it out
  return jsonb_build_object('recorded', v_new, 'pieces', coalesce((
    select jsonb_agg(jsonb_build_object(
             'piece_id', r.piece_id, 'tag_code', r.tag_code, 'brand', r.brand, 'article', r.article, 'serial', r.serial,
             'size', r.size, 'state', r.state, 'price_uzs', r.price_uzs, 'barcode', r.barcode, 'name_ru', r.name_ru,
             'category', r.category, 'retail_category', r.retail_category, 'metal_keys', to_jsonb(r.metal_keys),
             'carat', r.carat, 'arrived', r.arrived,
             'tag', case when r.prints = 0 then 'none' when r.last_price is distinct from r.price_uzs then 'price_changed' else 'ok' end,
             'last', case when r.prints > 0 then jsonb_build_object('at', r.last_at, 'by', r.last_by, 'layout', r.last_layout, 'price_uzs', r.last_price) end,
             'prints', r.prints) order by r.brand, r.arrived desc nulls last, r.article, r.serial, r.tag_code)
      from lbl_rows() r
     where r.piece_id in (select (e->>'piece_id')::uuid from jsonb_array_elements(p_pieces) e)), '[]'::jsonb));
end $function$;
revoke execute on function public.lbl_record(text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.lbl_record(text, uuid, text, jsonb) to service_role;
