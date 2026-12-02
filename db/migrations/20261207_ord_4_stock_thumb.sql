-- ord_4. The Stock list shows a design's photo: each row of stk_piece_list carries `thumb`.
--   thumb = the path_thumb of the first photo of the piece's colour (cat_photos, by ord, then id), else the design's main
--   photo (cat_models.image_key), else null. The page puts it under the list's photo_base (stock-api `list`, v14).
--   The thumb is joined once to the page of 50 rows already cut (after the limit), not per row through stk_row_json, so
--   stk_export and stk_piece_detail (which share stk_row_json) are unchanged and the list does no work for rows it does not
--   return. cat_photos_model (model_id, variant_id, ord) serves the lateral lookup.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_piece_list(jsonb)'::regprocedure);
  n := replace(d,
    'select coalesce(jsonb_agg(r.j order by r.rn), ''[]''::jsonb) into v_rows',
    'select coalesce(jsonb_agg(r.j || jsonb_build_object(''thumb'', coalesce(ph.path_thumb, m.image_key)) order by r.rn), ''[]''::jsonb) into v_rows');
  n := replace(n,
    'order by rn limit 50 offset (v_page - 1) * 50) r;',
    'order by rn limit 50 offset (v_page - 1) * 50) r
      left join ops_pieces o on o.piece_id = (r.j->>''piece_id'')::uuid
      left join cat_models m on m.model_id = o.model_id
      left join lateral (select c.path_thumb from cat_photos c
                          where c.model_id = o.model_id and c.variant_id = o.variant_id
                          order by c.ord, c.id limit 1) ph on true;');
  if n = d or position('jsonb_build_object(''thumb'', coalesce(ph.path_thumb, m.image_key))' in n) = 0
     or position('left join lateral (select c.path_thumb from cat_photos c' in n) = 0 then
    raise exception 'ord_4: stk_piece_list not patched as expected';
  end if;
  execute n;
end $$;

revoke execute on function public.stk_piece_list(jsonb) from public, anon, authenticated;
