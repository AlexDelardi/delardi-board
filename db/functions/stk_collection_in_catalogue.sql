-- public.stk_collection_in_catalogue(p_bkey text, p_coll text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_collection_in_catalogue(p_bkey text, p_coll text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_fold text; v text;
begin
  if p_coll is null or p_bkey is null then return null; end if;
  -- written as the Catalogue has it already (the usual case): nothing to fold
  if exists (select 1 from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection = p_coll) then return p_coll; end if;
  v_fold := stk_fold_word(p_coll);
  -- the brand's collections once each (folding is slow: a loop over the Cyrillic letters)
  select g.c into v
    from (select m.collection c, count(*) n from cat_models m where ops_brand_key(m.brand) = p_bkey and m.collection is not null group by m.collection) g
   where stk_fold_word(g.c) = v_fold order by g.n desc, g.c limit 1;
  return v;
end $function$;
revoke execute on function public.stk_collection_in_catalogue(text, text) from public, anon, authenticated;
grant execute on function public.stk_collection_in_catalogue(text, text) to service_role;
