-- public.ops_piece_events_immutable()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_piece_events_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  raise exception 'ops_piece_events is append-only';
end $function$;
revoke execute on function public.ops_piece_events_immutable() from public, anon, authenticated;
grant execute on function public.ops_piece_events_immutable() to service_role;
