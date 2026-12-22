-- public.cat_apply_incoming()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_apply_incoming()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer; r record;
begin
  -- 1. a shipped reference that is another size of a design we have: attach to that model, size on the piece
  update cat_incoming i set model_id = x.model_id, variant_id = x.variant_id, size = coalesce(i.size, x.size)
  from (select i2.serial, coalesce(al.model_id, sib.model_id) model_id, coalesce(al.variant_id, sib.variant_id) variant_id,
               cat_size_from_ref(i2.article) size
        from cat_incoming i2
        left join cat_article_alias al on upper(al.article) = upper(i2.article)
        left join lateral (select v.model_id, v.variant_id from cat_variants v join cat_models m using (model_id)
                           join cat_size_coded_brands b on b.brand = m.brand
                           where left(m.model_id, length(m.model_id)-3) = left(i2.article, length(i2.article)-3)
                             and m.model_id <> i2.article
                             and split_part(v.variant_id, '-', 2) = split_part(i2.variant_id, '-', 2)
                           order by m.in_stock desc, m.model_id limit 1) sib on true
        where not exists (select 1 from cat_variants v where v.variant_id = i2.variant_id)
          and coalesce(al.model_id, sib.model_id) is not null) x
  where x.serial = i.serial;
  -- 2. a reference not in the catalogue at all: copy the model from clone_from (kept for brands without size codes)
  for r in select distinct i.model_id, i.variant_id, i.clone_from, tv.model_id as tmodel
           from cat_incoming i join cat_variants tv on tv.variant_id = i.clone_from
           where i.clone_from is not null and not exists (select 1 from cat_variants v where v.variant_id = i.variant_id) loop
    if not exists (select 1 from cat_models where model_id = r.model_id) then
      insert into cat_models select (jsonb_populate_record(null::cat_models, to_jsonb(m) || jsonb_build_object(
          'model_id', r.model_id, 'article', r.model_id, 'in_stock', false, 'qty_stock', 0,
          'price_min_uzs', null, 'price_max_uzs', null, 'variant_count', 1, 'arrival_years', '{}'::int[],
          'latest_arrival_year', null, 'updated_at', now(),
          'to_order', false, 'order_price_min_uzs', null, 'order_price_max_uzs', null, 'avail_rank', 3,
          'qty_damaged', 0, 'qty_reserved', 0, 'qty_booked_out', 0,   -- the template's held pieces are not the copy's
          'gone_since', null, 'hidden', false))).*   -- the copy is a design that is shipping, whatever the template is
        from cat_models m where m.model_id = r.tmodel;
    end if;
    insert into cat_variants select (jsonb_populate_record(null::cat_variants, to_jsonb(v) || jsonb_build_object(
        'variant_id', r.variant_id, 'model_id', r.model_id, 'in_stock', false, 'qty_stock', 0, 'qty_in', 0, 'qty_sold', 0,
        'price_uzs', null, 'arrival_years', '{}'::int[], 'updated_at', now(),
        'qty_damaged', 0, 'qty_reserved', 0, 'qty_booked_out', 0,
        'to_order', false, 'order_price_uzs', null, 'order_sizes', null, 'to_order_since', null, 'to_order_by', null))).*
      from cat_variants v where v.variant_id = r.clone_from;
    insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
      select r.variant_id, a.key, a.value, a.value_num, a.flag, a.import_run from cat_attributes a
      where a.variant_id = r.clone_from and a.key not in ('receipt_name', 'ring_size');
  end loop;
  -- 3. counts: shipped pieces whose serial is not in stock yet
  update cat_variants v set qty_transit = coalesce((select count(*) from cat_incoming i
      where i.variant_id = v.variant_id and not exists (select 1 from cat_pieces p where p.serial = i.serial)), 0)
    where v.qty_transit <> coalesce((select count(*) from cat_incoming i
      where i.variant_id = v.variant_id and not exists (select 1 from cat_pieces p where p.serial = i.serial)), 0);
  update cat_models m set qty_transit = coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m.model_id), 0)
    where m.qty_transit <> coalesce((select sum(v.qty_transit) from cat_variants v where v.model_id = m.model_id), 0);
  select count(*) into n from cat_variants where qty_transit > 0;
  return n;
end $function$;
revoke execute on function public.cat_apply_incoming() from public, anon, authenticated;
grant execute on function public.cat_apply_incoming() to service_role;
