-- public.cat_clear_new(p_model text, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_clear_new(p_model text, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not ops_has_right(p_actor, 'manage_catalogue') then raise exception 'Your account cannot change the catalogue.'; end if;
  update cat_models set is_new = false, updated_at = now() where model_id = p_model and is_new;
end $function$;
revoke execute on function public.cat_clear_new(text, text) from public, anon, authenticated;
grant execute on function public.cat_clear_new(text, text) to service_role;
