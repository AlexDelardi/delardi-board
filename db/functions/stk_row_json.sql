-- public.stk_row_json(r stk_row)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_row_json(r stk_row)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('piece_id', r.piece_id, 'serial', r.serial, 'barcode', r.barcode, 'brand', r.brand,
           'article', r.article, 'collection', r.collection, 'model_name', r.model_name, 'colour', r.colour,
           'size', r.size, 'category', r.category, 'state', r.state, 'state_since', r.state_since,
           'price_uzs', r.price_uzs,
           'arrived', stk_piece_arrived(r.piece_id), 'arrived_year', stk_piece_arrived_year(r.piece_id),
           'serial_pending', coalesce((select o.serial_pending from ops_pieces o where o.piece_id = r.piece_id), false));
$function$;
revoke execute on function public.stk_row_json(stk_row) from public, anon, authenticated;
grant execute on function public.stk_row_json(stk_row) to service_role;
