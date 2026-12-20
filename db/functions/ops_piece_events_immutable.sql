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
  -- person who did it (actor_id; wave 5, slice 5.3c), and only in two ways: emptied (the person was deleted), or
  -- filled, when empty, with the person whose name is exactly the row's actor. Every other column must stay as it
  -- is, and a link is never moved from one person to another.
  if tg_op = 'UPDATE' and to_jsonb(new) - 'actor_id' = to_jsonb(old) - 'actor_id'
     and (new.actor_id is null
          or (old.actor_id is null and new.actor_id = (select u.id from board_users u where u.name = new.actor))) then
    return new;
  end if;
  raise exception 'ops_piece_events is append-only';
end $function$;
revoke execute on function public.ops_piece_events_immutable() from public, anon, authenticated;
grant execute on function public.ops_piece_events_immutable() to service_role;
