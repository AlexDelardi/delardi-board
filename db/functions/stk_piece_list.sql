-- public.stk_piece_list(p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_list(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_page   int := greatest(coalesce(nullif(p->>'page', '')::int, 1), 1);
  v_col    text := split_part(coalesce(p->>'sort', ''), '.', 1);
  v_dir    text := case when split_part(coalesce(p->>'sort', ''), '.', 2) = 'desc' then 'desc' else 'asc' end;
  v_count  int;
  v_rows   jsonb;
  v_totals jsonb;
begin
  if v_col not in ('serial', 'brand', 'article', 'state', 'since', 'price') then v_col := null; end if;
  select count(*) into v_count from stk_rows(p) b;
  select coalesce(jsonb_agg(r.j || jsonb_build_object('thumb', coalesce(ph.path_thumb, m.image_key)) order by r.rn), '[]'::jsonb) into v_rows
    from (select stk_row_json(b) j, row_number() over (order by
                   case when v_dir = 'asc'  then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end desc nulls last,
                   case when v_dir = 'asc'  then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end desc nulls last,
                   b.brand, b.article nulls last, b.serial) rn
            from stk_rows(p) b
           order by rn limit 50 offset (v_page - 1) * 50) r
      left join ops_pieces o on o.piece_id = (r.j->>'piece_id')::uuid
      left join cat_models m on m.model_id = o.model_id
      left join lateral (select c.path_thumb from cat_photos c
                          where c.model_id = o.model_id and c.variant_id = o.variant_id
                          order by c.ord, c.id limit 1) ph on true;
  select coalesce(jsonb_agg(jsonb_build_object('state', t.state, 'pieces', t.pieces, 'value', t.value, 'unpriced', t.unpriced)
                            order by t.state), '[]'::jsonb) into v_totals
    from (select b.state, count(*) pieces, coalesce(sum(b.price_uzs), 0) value,
                 count(*) filter (where b.price_uzs is null) unpriced
            from stk_rows(p, 'state') b group by b.state) t;
  return jsonb_build_object('count', v_count, 'page', v_page, 'page_size', 50, 'rows', v_rows, 'totals', v_totals);
end $function$;
revoke execute on function public.stk_piece_list(jsonb) from public, anon, authenticated;
grant execute on function public.stk_piece_list(jsonb) to service_role;
