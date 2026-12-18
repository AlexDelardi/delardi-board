-- public.ops_set_state(p_piece uuid, p_state text, p_actor text, p_note text, p_client text, p_until date)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_set_state(p_piece uuid, p_state text, p_actor text, p_note text DEFAULT NULL::text, p_client text DEFAULT NULL::text, p_until date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not ops_has_right(p_actor, 'manage_stock') then
    raise exception 'not allowed: % lacks manage stock', p_actor;
  end if;
  perform ops_move_state(p_piece, p_state, p_actor, p_note, p_client, p_until, null, 'manual', null);
end $function$;
revoke execute on function public.ops_set_state(uuid, text, text, text, text, date) from public, anon, authenticated;
grant execute on function public.ops_set_state(uuid, text, text, text, text, date) to service_role;
