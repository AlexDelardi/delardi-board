-- Rollback of 20261221_perf_w4_1d_rules: the rules can no longer be read, added or removed through the tool
-- (perf_rules, perf_rule_add and perf_rule_remove are dropped), the list of earlier sellers is gone
-- (perf_earlier_sellers is dropped), and "Correct ticket" takes any text for the seller again (perf_mark_ticket as in
-- 20261212_dev_2_access.sql). One transaction.
-- It drops no column and deletes no rule: the rules added through the screen stay and keep counting (perf_tickets reads
-- the two tables as it always did), with their added_by and added_at, which nothing reads while rolled back. The lines
-- written to perf_input_log stay too. perf_brands was never touched by the migration, so it is not touched here.
-- Order of going back: revert the merge (pages); deploy the previous perf-api; run this file; then
-- notify pgrst, 'reload schema';  The service of this slice calls the dropped functions.
begin;
set local lock_timeout = '5s';

drop function if exists public.perf_rule_remove(text, bigint, text);
drop function if exists public.perf_rule_add(jsonb, text);
drop function if exists public.perf_rules(text);
drop function if exists public.perf_earlier_sellers(smallint);

create or replace function public.perf_mark_ticket(p_ticket uuid, p jsonb, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_basis text := nullif(btrim(coalesce(p->>'basis', '')), '');
  v_seller text := nullif(btrim(coalesce(p->>'seller', '')), '');
  v_client text := nullif(upper(btrim(coalesce(p->>'client_id', ''))), '');
  v_old jsonb;
begin
  if not ops_has_right(p_actor, 'view_performance') then raise exception 'Your account cannot open Performance.'; end if;
  if not exists (select 1 from board_users u where u.name = p_actor and u.active and u.can_edit_performance) then
    raise exception 'This account cannot edit Performance.';
  end if;
  if not exists (select 1 from ops_tickets where ticket_id = p_ticket and source <> 'training') then raise exception 'No ticket with that reference.'; end if;
  if v_basis is not null and v_basis not in ('retail', 'founder', 'trade', 'staff', 'cost_transfer', 'other') then raise exception 'That is not a basis.'; end if;
  if v_client is not null and not exists (select 1 from crm_clients where client_id = v_client) then raise exception 'No client with that reference.'; end if;
  select to_jsonb(k) - 'updated_at' into v_old from perf_ticket_marks k where k.ticket_id = p_ticket;
  if v_basis is null and v_seller is null and v_client is null then
    delete from perf_ticket_marks where ticket_id = p_ticket;
  else
    insert into perf_ticket_marks(ticket_id, basis, seller, client_id, note, updated_by)
    values (p_ticket, v_basis, v_seller, v_client, nullif(btrim(coalesce(p->>'note', '')), ''), p_actor)
    on conflict (ticket_id) do update set basis = excluded.basis, seller = excluded.seller, client_id = excluded.client_id,
      note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into perf_input_log(actor, what, ref, old, new)
  values (p_actor, 'ticket', p_ticket::text, v_old, (select to_jsonb(k) - 'updated_at' from perf_ticket_marks k where k.ticket_id = p_ticket));
end $$;
revoke execute on function public.perf_mark_ticket(uuid, jsonb, text) from public, anon, authenticated;
commit;
