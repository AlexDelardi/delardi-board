-- public.cat_fold_key_now(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_key_now(p_model text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- The key of one reference as the Catalogue has it now (cat_fold_members.rule_key is what it was when it was read).
  select cat_fold_key(r->>'brand', r->>'article', r->>'retail_category', r->>'name',
                      case when jsonb_typeof(r->'stone_keys') = 'array' then array(select jsonb_array_elements_text(r->'stone_keys')) end,
                      r->'colours'->>0)->>'key'
    from cat_fold_row(p_model) r
$function$;
revoke execute on function public.cat_fold_key_now(text) from public, anon, authenticated;
grant execute on function public.cat_fold_key_now(text) to service_role;
