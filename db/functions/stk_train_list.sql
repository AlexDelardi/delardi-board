-- public.stk_train_list(p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_list(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_page   int := greatest(coalesce(nullif(p->>'page', '')::int, 1), 1);
  v_col    text := split_part(coalesce(p->>'sort', ''), '.', 1);
  v_dir    text := case when split_part(coalesce(p->>'sort', ''), '.', 2) = 'desc' then 'desc' else 'asc' end;
  v_count  int; v_rows jsonb; v_totals jsonb;
begin
  if v_col not in ('serial', 'brand', 'article', 'state', 'since', 'price', 'store') then v_col := null; end if;
  select count(*) into v_count from stk_train_rows(p) b;
  select coalesce(jsonb_agg(r.j order by r.rn), '[]'::jsonb) into v_rows
    from (select jsonb_build_object('piece_id', b.piece_id, 'serial', b.serial, 'barcode', b.barcode, 'brand', b.brand,
                   'article', b.article, 'collection', b.collection, 'model_name', b.model_name, 'colour', b.colour, 'size', b.size,
                   'category', b.category, 'state', b.state, 'state_since', b.state_since, 'price_uzs', b.price_uzs,
                   'store', b.store, 'store_code', b.store_code, 'to_store', b.to_store) j,
                 row_number() over (order by
                   case when v_dir = 'asc'  then stk_sort_text(v_col, b.serial, b.brand, b.article, b.store_code) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_text(v_col, b.serial, b.brand, b.article, b.store_code) end desc nulls last,
                   case when v_dir = 'asc'  then stk_sort_num(v_col, b.state, b.price_uzs, b.state_since) end asc nulls last,
                   case when v_dir = 'desc' then stk_sort_num(v_col, b.state, b.price_uzs, b.state_since) end desc nulls last,
                   b.brand, b.article nulls last, b.serial) rn
            from stk_train_rows(p) b
           order by rn limit 50 offset (v_page - 1) * 50) r;
  select coalesce(jsonb_agg(jsonb_build_object('state', t.state, 'pieces', t.pieces, 'value', t.value, 'unpriced', t.unpriced)
                            order by t.state), '[]'::jsonb) into v_totals
    from (select b.state, count(*) pieces, coalesce(sum(b.price_uzs), 0) value, count(*) filter (where b.price_uzs is null) unpriced
            from stk_train_rows(p, 'state') b group by b.state) t;
  return jsonb_build_object('count', v_count, 'page', v_page, 'page_size', 50, 'rows', v_rows, 'totals', v_totals);
end $function$;
revoke execute on function public.stk_train_list(jsonb) from public, anon, authenticated;
grant execute on function public.stk_train_list(jsonb) to service_role;
