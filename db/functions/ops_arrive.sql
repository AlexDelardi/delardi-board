-- public.ops_arrive(p_piece uuid, p_actor text, p_serial text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_arrive(p_piece uuid, p_actor text, p_serial text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  return ops_arrive_piece(p_piece, p_actor, p_serial, null, 'manual');
end $function$;
revoke execute on function public.ops_arrive(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ops_arrive(uuid, text, text) to service_role;
