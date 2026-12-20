-- public.ops_piece_events_immutable()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ops_piece_events_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- The history of a piece is never changed or deleted. One thing may be written on an existing row: the link to the
  -- person who did it (actor_id; wave 5, slice 5.3c), which the database fills beside the name and empties if that
  -- person is ever deleted. Every other column must stay as it is.
  if tg_op = 'UPDATE' and to_jsonb(new) - 'actor_id' = to_jsonb(old) - 'actor_id' then
    return new;
  end if;
  raise exception 'ops_piece_events is append-only';
end $function$;
revoke execute on function public.ops_piece_events_immutable() from public, anon, authenticated;
grant execute on function public.ops_piece_events_immutable() to service_role;
