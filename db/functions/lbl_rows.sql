-- public.lbl_rows()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_rows()
 RETURNS TABLE(piece_id uuid, store_id smallint, tag_code text, brand text, article text, serial text, size text, state text, price_uzs bigint, barcode text, name_ru text, category text, retail_category text, metal_keys text[], carat numeric, arrived date, last_at timestamp with time zone, last_by text, last_layout text, last_price bigint, prints bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The pieces a tag is printed for: in store, with a tag code. One row each: what its tag says (the article is the
  -- piece's own, else its design's, as Inventory shows it; the name, the materials and the carats are the Catalogue's),
  -- when it arrived (as stk_piece_arrived: the receipt's arrival date, else its invoice date, else the piece's own),
  -- its newest recorded print and how many there are. The carats are the number on file; an Inventory upload stores the
  -- text only, so without a number a text that is a plain number is read, as cat_fold_row reads it.
  -- It asks for no person: lbl_start, lbl_list and lbl_record read it after they have asked lbl_me.
  select o.piece_id, o.store_id, o.tag_code, o.brand, coalesce(o.article, m.article), o.serial, o.size, o.state,
         o.price_uzs, o.barcode, m.name_ru, m.category, m.retail_category, coalesce(m.metal_keys, '{}'),
         (select coalesce(a.value_num, case when a.value ~ '^\s*[0-9]+([.,][0-9]+)?\s*$'
                                            then replace(substring(a.value from '[0-9]+(?:[.,][0-9]+)?'), ',', '.')::numeric end)
            from cat_attributes a where a.variant_id = o.variant_id and a.key = 'total_stone_carat'),
         coalesce(r.arrival_date, r.invoice_date, o.arrived_on),
         l.printed_at, l.printed_by, l.layout, l.price_uzs,
         (select count(*) from lbl_prints c where c.piece_id = o.piece_id)
    from ops_pieces o
    left join cat_models m on m.model_id = o.model_id
    left join ops_receipts r on r.receipt_id = o.receipt_id
    left join lateral (select p.printed_at, p.printed_by, p.layout, p.price_uzs from lbl_prints p
                        where p.piece_id = o.piece_id order by p.printed_at desc, p.print_id desc limit 1) l on true
   where o.tag_code is not null and o.state in ('in_stock', 'reserved', 'booked_out', 'damaged')
$function$;
revoke execute on function public.lbl_rows() from public, anon, authenticated;
grant execute on function public.lbl_rows() to service_role;
