-- public.perf_rule_remove(p_kind text, p_id bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_rule_remove(p_kind text, p_id bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_old jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if p_kind is null or p_kind not in ('basis', 'seller') then raise exception 'Choose what kind of rule it is.'; end if;
  perform pg_advisory_xact_lock(hashtext('perf_rules'));
  if p_kind = 'basis' then
    delete from perf_basis_rules r where r.rule_id = p_id returning to_jsonb(r) into v_old;
  else
    delete from perf_seller_rules r where r.rule_id = p_id returning to_jsonb(r) into v_old;
  end if;
  if v_old is null then raise exception 'That rule was not found. Open the list again.'; end if;
  insert into perf_input_log(actor, what, ref, old, new) values (p_actor, 'rule_remove', p_kind || ':' || p_id, v_old, null);
  return perf_rules(p_actor);
end $function$;
revoke execute on function public.perf_rule_remove(text, bigint, text) from public, anon, authenticated;
grant execute on function public.perf_rule_remove(text, bigint, text) to service_role;
