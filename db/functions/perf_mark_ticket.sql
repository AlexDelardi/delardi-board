-- public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_basis text := nullif(btrim(coalesce(p->>'basis', '')), '');
  v_seller text := nullif(btrim(coalesce(p->>'seller', '')), '');
  v_client text := nullif(upper(btrim(coalesce(p->>'client_id', ''))), '');
  v_old jsonb; v_pid uuid; v_name text;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if not exists (select 1 from ops_tickets where ticket_id = p_ticket and source <> 'training') then raise exception 'No ticket with that reference.'; end if;
  if v_basis is not null and v_basis not in ('retail', 'founder', 'trade', 'staff', 'cost_transfer', 'other') then raise exception 'That is not a basis.'; end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client) then raise exception 'No client with that reference.'; end if;
  -- wave 5, slice 5.3b: the seller sent (a label as the list shows it, or a spelling an older page sends) is a person
  -- who sells, switched on or a former seller: the correction stores the link and the person's name beside it. Else,
  -- with no link: exactly a name some ticket carries that is no one (the store), or the name already on this
  -- ticket's correction
  if v_seller is not null then
    v_pid := acc_person_of(v_seller, 'seller');
    select u.name into v_name from board_users u where u.id = v_pid and u.sells;
    if v_name is not null then
      v_seller := v_name;
    else
      v_pid := null;
      if not (acc_person_of(v_seller, 'seller') is null
              and exists (select 1 from ops_tickets o where btrim(o.seller) = v_seller and o.source <> 'training'))
         and not exists (select 1 from perf_ticket_marks k where k.ticket_id = p_ticket and btrim(k.seller) = v_seller) then
        raise exception 'Choose the seller from the list.';
      end if;
    end if;
  end if;
  select to_jsonb(k) - 'updated_at' into v_old from perf_ticket_marks k where k.ticket_id = p_ticket;
  if v_basis is null and v_seller is null and v_client is null then
    delete from perf_ticket_marks where ticket_id = p_ticket;
  else
    insert into perf_ticket_marks(ticket_id, basis, seller, person_id, client_id, note, updated_by)
    values (p_ticket, v_basis, v_seller, v_pid, v_client, nullif(btrim(coalesce(p->>'note', '')), ''), p_actor)
    on conflict (ticket_id) do update set basis = excluded.basis, seller = excluded.seller, person_id = excluded.person_id,
      client_id = excluded.client_id, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into perf_input_log(actor, what, ref, old, new)
  values (p_actor, 'ticket', p_ticket::text, v_old, (select to_jsonb(k) - 'updated_at' from perf_ticket_marks k where k.ticket_id = p_ticket));
end $function$;
revoke execute on function public.perf_mark_ticket(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.perf_mark_ticket(uuid, jsonb, text) to service_role;
