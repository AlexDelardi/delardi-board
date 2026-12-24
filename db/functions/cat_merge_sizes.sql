-- public.cat_merge_sizes()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_merge_sizes()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g record; o record; canon text; cv text; n int := 0;
begin
  for g in select left(m.model_id, length(m.model_id)-3) base, array_agg(m.model_id order by m.in_stock desc, m.model_id) ids
           from cat_models m join cat_size_coded_brands b on b.brand = m.brand
           where length(m.model_id) > 6
           group by 1 having count(*) > 1 loop
    -- the established model stays: named in an alias, else the one with photos, else in stock, else the lowest reference
    canon := coalesce((select a.model_id from cat_article_alias a where a.model_id = any(g.ids) limit 1),
                      (select m.model_id from cat_models m where m.model_id = any(g.ids)
                       order by exists (select 1 from cat_photos p where p.model_id = m.model_id) desc, m.in_stock desc, m.model_id limit 1));
    for o in select model_id from cat_models where model_id = any(g.ids) and model_id <> canon loop
      for cv in select v.variant_id from cat_variants v where v.model_id = o.model_id loop
        declare tv text := (select t.variant_id from cat_variants t where t.model_id = canon
                             and t.colour_code is not distinct from (select colour_code from cat_variants where variant_id = cv) limit 1);
        begin
          if tv is null then
            update cat_variants set model_id = canon where variant_id = cv;   -- a colour the canonical model lacks
            update ops_pieces p set model_id = canon, size = coalesce(p.size, cat_size_from_ref(o.model_id)), updated_at = now()
             where p.variant_id = cv and p.state not in ('sold', 'not_received');
            tv := cv;
          else
            update cat_pieces p set variant_id = tv, size = coalesce(p.size, cat_size_from_ref(o.model_id)) where p.variant_id = cv;
            update ops_pieces p set variant_id = tv, model_id = canon, size = coalesce(p.size, cat_size_from_ref(o.model_id)), updated_at = now()
             where p.variant_id = cv and p.state not in ('sold', 'not_received');
            update cat_variants t set
              qty_stock = t.qty_stock + s.qty_stock, qty_in = coalesce(t.qty_in,0) + coalesce(s.qty_in,0),
              qty_sold = coalesce(t.qty_sold,0) + coalesce(s.qty_sold,0), in_stock = t.in_stock or s.in_stock,
              price_uzs = coalesce(s.price_uzs, t.price_uzs),
              to_order = t.to_order or s.to_order,
              order_price_uzs = case when s.to_order then s.order_price_uzs else t.order_price_uzs end,
              order_sizes = case when s.to_order then s.order_sizes else t.order_sizes end,
              to_order_since = case when s.to_order then s.to_order_since else t.to_order_since end,
              to_order_by = case when s.to_order then s.to_order_by else t.to_order_by end,
              arrival_years = coalesce((select array_agg(distinct y order by y) from unnest(coalesce(t.arrival_years,'{}') || coalesce(s.arrival_years,'{}')) y), '{}')   -- two sizes without a year have none
            from cat_variants s where t.variant_id = tv and s.variant_id = cv;
            insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
              select tv, a.key, a.value, a.value_num, a.flag, a.import_run from cat_attributes a
              where a.variant_id = cv and not exists (select 1 from cat_attributes b where b.variant_id = tv and b.key = a.key);
            delete from cat_attributes where variant_id = cv;
            delete from cat_variants where variant_id = cv;
          end if;
          insert into cat_article_alias(article, model_id, variant_id, size, reason)
            values (o.model_id, canon, tv, cat_size_from_ref(o.model_id), 'same design, another size (size-coded reference)')
            on conflict (article) do update set model_id = excluded.model_id, variant_id = excluded.variant_id;
        end;
      end loop;
      update cat_photos set model_id = canon where model_id = o.model_id
        and not exists (select 1 from cat_photos q where q.model_id = canon);
      delete from cat_models where model_id = o.model_id;
      n := n + 1;
    end loop;
    -- the canonical model's totals
    update cat_models m set
      in_stock = exists (select 1 from cat_variants v where v.model_id = m.model_id and v.in_stock),
      qty_stock = (select coalesce(sum(qty_stock),0) from cat_variants v where v.model_id = m.model_id),
      variant_count = (select count(*) from cat_variants v where v.model_id = m.model_id),
      price_min_uzs = coalesce((select min(p.price_uzs) from cat_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id), m.price_min_uzs),
      price_max_uzs = coalesce((select max(p.price_uzs) from cat_pieces p join cat_variants v using (variant_id) where v.model_id = m.model_id), m.price_max_uzs)
    where m.model_id = canon;
  end loop;
  return n;
end $function$;
revoke execute on function public.cat_merge_sizes() from public, anon, authenticated;
grant execute on function public.cat_merge_sizes() to service_role;
