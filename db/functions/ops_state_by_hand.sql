-- public.ops_state_by_hand(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_state_by_hand(p_piece uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((select e.reason = 'manual_correction'
                     from ops_piece_events e
                    where e.piece_id = p_piece
                    order by e.at desc, e.event_id desc
                    limit 1), false);
$function$;
revoke execute on function public.ops_state_by_hand(uuid) from public, anon, authenticated;
grant execute on function public.ops_state_by_hand(uuid) to service_role;
