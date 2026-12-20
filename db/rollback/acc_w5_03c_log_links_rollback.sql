-- Rollback of 20261231_acc_w5_03c_log_links: back to after wave 5, slice 5.3b. One transaction. Then
-- notify pgrst, 'reload schema';
--   * DROPPED: the nineteen triggers that fill the "who did it" links, their function acc_fill_actor_links, and the
--     twenty link columns (with their references and indexes). The links were filled from the names, and no name
--     was changed, so nothing is lost: running the migration again fills them the same way.
--   * ops_piece_events_immutable and pos_ticket_detail go back to their texts of before the step (copied below from
--     db/functions/ at commit b1fbd12), with their rights.
--   * crm-api v17 (which leaves crm_events.actor_id out of the client card) can stay: with no such column it
--     changes nothing.
-- Safe to run twice.
begin;
set local lock_timeout = '5s';
lock table public.pos_drafts, public.ops_tickets in access exclusive mode;

do $$
declare r record;
begin
  for r in select c.relname::text as tbl, t.tgname::text as trg
             from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where not t.tgisinternal and to_regprocedure('public.acc_fill_actor_links()') is not null
              and t.tgfoid = to_regprocedure('public.acc_fill_actor_links()') loop
    execute format('drop trigger %I on public.%I', r.trg, r.tbl);
  end loop;
end $$;
drop function if exists public.acc_fill_actor_links();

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

CREATE OR REPLACE FUNCTION public.pos_ticket_detail(p_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t ops_tickets%rowtype;
begin
  select * into t from ops_tickets where ticket_id = p_ticket;
  if not found then return null; end if;
  return jsonb_build_object(
    -- the seller links (ops_tickets.seller_id, ops_ticket_lines.seller_id) stay out; the label the till shows for each
    -- goes beside the stored name as seller_label (wave 5, slice 5.3b; a line's is null when it has no seller of its own)
    'ticket', (to_jsonb(t) - 'seller_raw' - 'card_no' - 'source_file' - 'seller_id')
              || jsonb_build_object('seller_label', pos_seller_label(t.seller_id, t.seller)),
    'lines', coalesce((select jsonb_agg((to_jsonb(l) - 'extra' - 'ticket_id' - 'seller_id')
                                        || jsonb_build_object('seller', l.extra->>'seller',
                                                              'seller_label', pos_seller_label(l.seller_id, l.extra->>'seller'))
                                        order by l.line_no)
                         from ops_ticket_lines l where l.ticket_id = t.ticket_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(y) - 'ticket_id' order by y.payment_id)
                            from ops_ticket_payments y where y.ticket_id = t.ticket_id), '[]'::jsonb),
    'client_name', coalesce((select display_name from crm_queue where client_id = t.client_id), t.client_raw));
end $function$;
revoke execute on function public.pos_ticket_detail(uuid) from public, anon, authenticated;
grant execute on function public.pos_ticket_detail(uuid) to service_role;

alter table public.ops_piece_events drop column if exists actor_id;
alter table public.crm_events drop column if exists actor_id;
alter table public.crm_contacts drop column if exists created_by_id;
alter table public.crm_export_log drop column if exists actor_id;
alter table public.crm_merge_log drop column if exists actor_id;
alter table public.ops_piece_changes drop column if exists actor_id;
alter table public.ops_link_runs drop column if exists actor_id;
alter table public.stk_train_events drop column if exists actor_id;
alter table public.write_log drop column if exists actor_id;
alter table public.usage_logins drop column if exists who_id;
alter table public.acc_log drop column if exists actor_id;
alter table public.tsk_tasks drop column if exists created_by_id;
alter table public.tsk_log drop column if exists actor_id;
alter table public.tsk_comments drop column if exists author_id;
alter table public.tsk_checklist drop column if exists done_by_id;
alter table public.perf_input_log drop column if exists actor_id;
alter table public.pos_settings_log drop column if exists actor_id;
alter table public.pos_drafts drop column if exists created_by_id;
alter table public.ops_tickets drop column if exists entered_by_id;
alter table public.ops_tickets drop column if exists voided_by_id;
commit;
