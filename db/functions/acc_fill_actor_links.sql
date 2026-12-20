-- public.acc_fill_actor_links()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_fill_actor_links()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Fills the link to the person beside a "who did it" name (wave 5, slice 5.3c): the logs, and the stamps of who
-- entered or voided a ticket, made a task or a suspended sale, wrote a comment or ticked a checklist line. A BEFORE
-- INSERT OR UPDATE OF <name columns> trigger; its arguments come in pairs: the name column, then its link column
-- (for example 'actor', 'actor_id').
--   * a new row whose link is empty, or a row whose name changes while the statement leaves the link alone, takes
--     the person whose name (board_users.name, which is unique) is exactly the name written: the tools write the
--     signed-in person's name. A name that is no one's ('system', an import's label, an empty name) gets no link;
--   * a link the statement sets itself is kept as written.
-- It never changes a name, never refuses a row, and touches nothing else in the row.
declare
  n jsonb := to_jsonb(new);
  o jsonb;
  v_set jsonb := '{}'::jsonb;
  i integer := 0;
begin
  if tg_op = 'UPDATE' then
    o := to_jsonb(old);
  end if;
  while i + 1 < tg_nargs loop
    if (tg_op = 'INSERT' and coalesce(n -> tg_argv[i + 1], 'null'::jsonb) = 'null'::jsonb)
       or (tg_op = 'UPDATE' and (n ->> tg_argv[i]) is distinct from (o ->> tg_argv[i])
           and (n -> tg_argv[i + 1]) is not distinct from (o -> tg_argv[i + 1])) then
      v_set := v_set || jsonb_build_object(tg_argv[i + 1],
                 (select u.id from board_users u where u.name = (n ->> tg_argv[i])));
    end if;
    i := i + 2;
  end loop;
  if v_set <> '{}'::jsonb then
    new := jsonb_populate_record(new, v_set);
  end if;
  return new;
end $function$;
revoke execute on function public.acc_fill_actor_links() from public, anon, authenticated;
grant execute on function public.acc_fill_actor_links() to service_role;
