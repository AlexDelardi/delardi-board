-- public.cat_fold_fresh(p_model text DEFAULT NULL::text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_fresh(p_model text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- A reference corrected since it was read (its type, name or stones) is read again, one or all: the rule's own join is
-- taken back, so that it is judged anew. A person's answer stays; only the key is brought up to date.
declare f record; v_any boolean := false;
begin
  for f in select * from (select x.model_id, x.rule_key, cat_fold_key_now(x.model_id) as now_key from cat_fold_members x
                           where p_model is null or x.model_id = p_model) z where z.rule_key is distinct from z.now_key loop
    update cat_fold_members x set rule_key = f.now_key where x.model_id = f.model_id;
    update cat_fold_members x set fold_id = null, state = 'alone', suggested = '{}', reasons = '{}', decided_at = now()
     where x.model_id = f.model_id and x.decided_by is null;
    v_any := true;
  end loop;
  if v_any then perform cat_fold_tidy(); end if;
end
$function$;
revoke execute on function public.cat_fold_fresh(text) from public, anon, authenticated;
grant execute on function public.cat_fold_fresh(text) to service_role;
