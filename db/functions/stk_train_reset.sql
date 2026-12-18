-- public.stk_train_reset(p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_reset(p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  return jsonb_build_object('pieces', stk_train_seed());
end $function$;
revoke execute on function public.stk_train_reset(text) from public, anon, authenticated;
grant execute on function public.stk_train_reset(text) to service_role;
