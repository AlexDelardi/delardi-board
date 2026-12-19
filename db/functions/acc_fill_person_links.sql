-- public.acc_fill_person_links()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_fill_person_links()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Keeps a person link and the name beside it in step (wave 5: slice 5.3a, both directions since 5.3b), so that every
-- writer that stores only the name keeps working unchanged, and a writer that sets the link gets the person's name
-- beside it. A BEFORE INSERT OR UPDATE OF <name and link columns> trigger. Its first argument is the kind of name, as
-- acc_person_of takes it ('seller' or 'person'); the others come in pairs: the name column, then its link column (for
-- example 'seller', 'seller', 'seller_id').
--   * the statement sets the link itself (a new row with a link, or a changed link): the name becomes the linked
--     person's name (board_users.name), unless the name in the row already reads as that person (acc_person_of: a
--     label or Colibri spelling of theirs stays as written). A link set to no one (null: the store, or nobody)
--     leaves the name as written;
--   * otherwise a new row whose link is empty, or a changed name, takes the person of its name (acc_person_of).
-- It touches nothing else in the row (no "last changed" date).
declare
  n jsonb := to_jsonb(new);
  o jsonb;
  v_set jsonb := '{}'::jsonb;
  v_link jsonb;
  i integer := 1;
begin
  if tg_op = 'UPDATE' then
    o := to_jsonb(old);
  end if;
  while i + 1 < tg_nargs loop
    v_link := n -> tg_argv[i + 1];
    if v_link = 'null'::jsonb then
      v_link := null;
    end if;
    if (tg_op = 'INSERT' and v_link is not null)
       or (tg_op = 'UPDATE' and v_link is distinct from nullif(o -> tg_argv[i + 1], 'null'::jsonb)) then
      -- the link was given: the name follows it, unless the name written is already a spelling of that person (a
      -- label or a Colibri spelling the writer stores on purpose); a link to no one leaves the name as written
      if v_link is not null and acc_person_of(n ->> tg_argv[i], tg_argv[0]) is distinct from (v_link #>> '{}')::uuid then
        v_set := v_set || jsonb_build_object(tg_argv[i],
          coalesce((select u.name from board_users u where u.id = (v_link #>> '{}')::uuid), n ->> tg_argv[i]));
      end if;
    elsif tg_op = 'INSERT' or n -> tg_argv[i] is distinct from o -> tg_argv[i] then
      -- only the name was written: the link follows the name
      v_set := v_set || jsonb_build_object(tg_argv[i + 1], acc_person_of(n ->> tg_argv[i], tg_argv[0]));
    end if;
    i := i + 2;
  end loop;
  if v_set <> '{}'::jsonb then
    new := jsonb_populate_record(new, v_set);
  end if;
  return new;
end $function$;
revoke execute on function public.acc_fill_person_links() from public, anon, authenticated;
grant execute on function public.acc_fill_person_links() to service_role;
