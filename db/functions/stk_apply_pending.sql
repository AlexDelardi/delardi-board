-- public.stk_apply_pending()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_apply_pending()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u record; v_piece uuid; v_n int; n int := 0; v_have text; v_want text;
begin
  for u in select * from ops_upload_pending loop
    select count(*), (array_agg(o.piece_id))[1], (array_agg(o.article))[1] into v_n, v_piece, v_have from ops_pieces o
     where ops_brand_key(o.brand) = u.brand_key and upper(btrim(o.serial)) = u.serial_key;
    continue when v_n <> 1;
    -- the same rule as a direct import: never onto a piece of another reference; the row keeps waiting
    v_want := stk_cell(u.row->'colibri'->>'Артикул');
    continue when v_want is not null and v_have is not null
      and not stk_same_reference(v_piece, u.brand, v_want, u.row);
    perform stk_import_row(v_piece, u.row, u.file_name, true);
    perform stk_apply_row_price(v_piece, u.row, coalesce(u.actor, 'upload'));
    delete from ops_upload_pending where brand_key = u.brand_key and serial_key = u.serial_key;
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke execute on function public.stk_apply_pending() from public, anon, authenticated;
grant execute on function public.stk_apply_pending() to service_role;
