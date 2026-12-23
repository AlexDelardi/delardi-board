-- public.cat_fold_fresh(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_fresh(p_model text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- A reference corrected since it was read (type, name, stones, gold), one or all: what the rule said about it is
-- forgotten, so that it is judged anew. A person's answer stays; only what was read is brought up to date.
declare f record; v_any boolean := false;
begin
  for f in select x.model_id, x.decided_by, r.r from cat_fold_members x, cat_fold_row(x.model_id) r(r)
            where (p_model is null or x.model_id = p_model) and x.read_as is distinct from r.r->>'read_as' loop
    if f.decided_by is null then delete from cat_fold_members x where x.model_id = f.model_id;
    else update cat_fold_members x set brand_key = ops_brand_key(f.r->>'brand'), rule_key = cat_fold_row_key(f.r), read_as = f.r->>'read_as' where x.model_id = f.model_id;
    end if;
    v_any := true;
  end loop;
  if v_any then perform cat_fold_tidy(); end if;
end
$function$;
revoke execute on function public.cat_fold_fresh(text) from public, anon, authenticated;
grant execute on function public.cat_fold_fresh(text) to service_role;
