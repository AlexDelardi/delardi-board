-- public.acc_history(p_actor text, p_person uuid, p_before bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_history(p_actor text, p_person uuid DEFAULT NULL::uuid, p_before bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The history of changes, 100 lines at a time, newest first: of everybody, or of one person. p_before is the number
-- (log_id) of the last line already shown. "total" counts all the lines of that choice.
declare me jsonb := acc_me(p_actor); v_at timestamptz;
begin
  if p_person is not null and not exists (select 1 from board_users where id = p_person) then raise exception 'That person was not found.'; end if;
  select l.at into v_at from acc_log l where l.log_id = p_before;
  return jsonb_build_object(
    'total', (select count(*) from acc_log l where p_person is null or l.person_id = p_person),
    'rows', coalesce((select jsonb_agg(to_jsonb(h) order by h.at desc, h.log_id desc) from (
        select l.log_id, l.at, l.actor, l.person_id, l.person, l.action, l.field, l.old_value, l.new_value from acc_log l
         where (p_person is null or l.person_id = p_person)
           and (p_before is null or (v_at is null and l.log_id < p_before) or (l.at, l.log_id) < (v_at, p_before))
         order by l.at desc, l.log_id desc limit 100) h), '[]'::jsonb));
end $function$;
revoke execute on function public.acc_history(text, uuid, bigint) from public, anon, authenticated;
grant execute on function public.acc_history(text, uuid, bigint) to service_role;
