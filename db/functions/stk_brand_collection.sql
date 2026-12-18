-- public.stk_brand_collection(p_bkey text, p_coll text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_brand_collection(p_bkey text, p_coll text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_c text := stk_cell(p_coll); v_fold text; v text;
begin
  if v_c is null or p_bkey is null then return v_c; end if;
  if to_regclass('pg_temp._stk_pass1_memo') is not null then
    select m.val into v from _stk_pass1_memo m where m.kind = 'collection' and m.k1 = p_bkey and m.k2 = v_c;
    if not found then
      v := stk_collection_in_catalogue(p_bkey, v_c);
      insert into _stk_pass1_memo(kind, k1, k2, val) values ('collection', p_bkey, v_c, v);
    end if;
  else
    v := stk_collection_in_catalogue(p_bkey, v_c);
  end if;
  if v is null and to_regclass('pg_temp._stk_new_designs') is not null then
    v_fold := stk_fold_word(v_c);
    select n.collection into v from _stk_new_designs n where n.brand_key = p_bkey and n.collection_fold = v_fold order by n.model_id limit 1;
  end if;
  return coalesce(v, v_c);
end $function$;
revoke execute on function public.stk_brand_collection(text, text) from public, anon, authenticated;
grant execute on function public.stk_brand_collection(text, text) to service_role;
