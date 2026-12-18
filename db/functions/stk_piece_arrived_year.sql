-- public.stk_piece_arrived_year(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_arrived_year(p_piece uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select m.latest_arrival_year from ops_pieces o join cat_models m on m.model_id = o.model_id where o.piece_id = p_piece;
$function$;
revoke execute on function public.stk_piece_arrived_year(uuid) from public, anon, authenticated;
grant execute on function public.stk_piece_arrived_year(uuid) to service_role;
