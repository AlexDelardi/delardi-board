-- public.perf_rule_add(p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_rule_add(p jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_kind text := btrim(coalesce(p->>'kind', ''));
  v_pattern text := btrim(coalesce(p->>'pattern', ''));
  v_basis text := btrim(coalesce(p->>'basis', ''));
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_person text := lower(btrim(coalesce(p->>'person_id', '')));
  v_seller text; v_pid uuid; v_id bigint;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or v_kind not in ('client', 'note', 'seller') then raise exception 'Choose what kind of rule it is.'; end if;
  if length(v_note) > 200 then raise exception 'The reason can be at most 200 characters.'; end if;
  -- one rule change at a time, so the same rule cannot be added twice at the same moment
  perform pg_advisory_xact_lock(hashtext('perf_rules'));

  if v_kind = 'client' then
    v_pattern := upper(v_pattern);
    if v_pattern = '' then raise exception 'Type the client''s reference.'; end if;
    if not exists (select 1 from crm_clients c where c.client_id = v_pattern) then raise exception 'No client with that reference.'; end if;
  else
    if length(v_pattern) < 3 then raise exception 'The words must be at least 3 characters long.'; end if;
    if length(v_pattern) > 80 then raise exception 'The words can be at most 80 characters.'; end if;
    if v_pattern ~ '[%_\\]' then raise exception 'The words cannot contain %%, _ or \.'; end if;
  end if;

  if v_kind in ('client', 'note') then
    if v_basis not in ('founder', 'trade', 'staff', 'cost_transfer', 'other') then raise exception 'Choose why the sale is left out of retail.'; end if;
    if exists (select 1 from perf_basis_rules r where r.kind = v_kind and lower(btrim(r.pattern)) = lower(v_pattern)) then
      raise exception 'There is already a rule for that.';
    end if;
    insert into perf_basis_rules(kind, pattern, basis, note, added_by, added_at) values (v_kind, v_pattern, v_basis, v_note, p_actor, now())
      returning rule_id into v_id;
    insert into perf_input_log(actor, what, ref, old, new)
      values (p_actor, 'rule_add', 'basis:' || v_id, null, (select to_jsonb(r) from perf_basis_rules r where r.rule_id = v_id));
  else
    -- wave 5, slice 5.3b: a switched-on seller of the list; the rule stores the link and the person's name beside it
    select u.name, u.id into v_seller, v_pid from board_users u
     where exists (select 1 from jsonb_array_elements(perf_sellers()) x where lower(x->>'person_id') = v_person and (x->>'person_id')::uuid = u.id);
    if v_seller is null then raise exception 'Choose the person from the list.'; end if;
    if exists (select 1 from perf_seller_rules r where lower(btrim(r.pattern)) = lower(v_pattern)) then
      raise exception 'There is already a rule for that.';
    end if;
    insert into perf_seller_rules(pattern, seller, person_id, added_by, added_at) values (v_pattern, v_seller, v_pid, p_actor, now())
      returning rule_id into v_id;
    insert into perf_input_log(actor, what, ref, old, new)
      values (p_actor, 'rule_add', 'seller:' || v_id, null, (select to_jsonb(r) from perf_seller_rules r where r.rule_id = v_id));
  end if;
  return perf_rules(p_actor);
end $function$;
revoke execute on function public.perf_rule_add(jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_rule_add(jsonb, text) to service_role;
