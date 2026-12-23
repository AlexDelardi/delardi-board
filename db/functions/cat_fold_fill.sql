-- public.cat_fold_fill(p_brand text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_fill(p_brand text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The rule over every reference the Catalogue shows (of one brand, or all): the first fill, and safe to run again.
-- What can be sold goes first, so a sold-out reference never speaks before one in stock. Answers how many of each state.
declare m record;
begin
  perform pg_advisory_xact_lock(hashtext('cat_fold'));
  perform cat_fold_fresh();
  -- an open question is asked anew: what it was about may have been answered or corrected
  delete from cat_fold_members f where f.state = 'check' and f.decided_by is null and (p_brand is null or f.brand_key = ops_brand_key(p_brand));
  for m in select x.model_id from cat_models x
            where not x.hidden and not exists (select 1 from cat_fold_members f where f.model_id = x.model_id and (f.state = 'joined' or f.decided_by is not null)) and (p_brand is null or ops_brand_key(x.brand) = ops_brand_key(p_brand))
            order by (x.in_stock or x.to_order or coalesce(x.qty_transit, 0) > 0) desc, x.model_id loop
    perform cat_fold_assign(m.model_id);
  end loop;
  perform cat_fold_tidy();
  return (select coalesce(jsonb_object_agg(z.state, z.n), '{}'::jsonb) || jsonb_build_object('folds', (select count(*) from cat_folds))
            from (select f.state, count(*) n from cat_fold_members f group by f.state) z);
end $function$;
revoke execute on function public.cat_fold_fill(text) from public, anon, authenticated;
grant execute on function public.cat_fold_fill(text) to service_role;
