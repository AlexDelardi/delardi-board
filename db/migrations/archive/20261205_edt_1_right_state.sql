-- Stock editor mode, task 1: the right to edit stock records, and a status changed by hand.
--   board_users.can_edit_stock: a new switch (Access tool). ops_has_right(actor, 'edit_stock') is true only with
--   can_manage_stock AND can_edit_stock. ops_edit_state moves a piece to any status except sold, with a reason; it does
--   its own update (ops_move_state allows only a few moves) and writes one history row, reason 'manual_correction'.

alter table public.board_users add column can_edit_stock boolean not null default false;

-- the Access tool lists the new switch right after can_manage_stock
create or replace function public.acc_right_keys() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array[
    'can_view_crm', 'can_edit_crm', 'can_view_all_cockpits', 'can_export_crm', 'can_import_crm',
    'can_view_catalogue', 'can_manage_catalogue',
    'can_view_sales', 'can_post_sales', 'can_void_sales', 'can_refund_sales', 'can_manage_till',
    'can_view_stock', 'can_manage_stock', 'can_edit_stock', 'can_view_cost',
    'can_view_performance',
    'can_use_floor_tasks', 'can_use_backoffice_tasks', 'can_manage_tasks', 'can_view_sensitive', 'can_view_email_suggestions',
    'can_manage_access', 'can_view_logins', 'can_view_board']
$$;

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ops_has_right(text,text)'::regprocedure);
  n := replace(d, 'when ''view_stock'' then u.can_view_stock',
                  'when ''edit_stock'' then u.can_manage_stock and u.can_edit_stock
                         when ''view_stock'' then u.can_view_stock');
  if n = d or position('''edit_stock''' in n) = 0 then
    raise exception 'edt_1: ops_has_right not patched as expected';
  end if;
  execute n;
end $do$;

-- the history may say a status was corrected by hand
alter table public.ops_piece_events drop constraint ops_piece_events_reason_check;
alter table public.ops_piece_events add constraint ops_piece_events_reason_check check (
  reason = any (array['initial_load', 'arrived', 'sold', 'refunded', 'reserved', 'released', 'booked_out', 'returned_from_loan',
                      'damaged', 'repaired', 'review_resolved', 'serial_reused', 'shipped', 'manual_correction'])
  or reason like 'void: %');

create function public.ops_edit_state(p_piece uuid, p_state text, p_actor text, p_note text,
                                      p_client text default null, p_until date default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare o record; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_hold boolean;
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if p_state is null or p_state not in ('in_transit', 'in_stock', 'reserved', 'booked_out', 'damaged', 'not_received', 'sold') then
    raise exception 'Unknown status.';
  end if;
  if p_state = 'sold' then raise exception 'A sale is made at the till.'; end if;
  if o.state = 'sold' then raise exception 'A sold piece changes only through its ticket.'; end if;
  if o.state = p_state then raise exception 'The piece already has this status.'; end if;
  if v_note is null then raise exception 'Write why the status is changed.'; end if;
  if o.serial_pending and p_state = 'in_stock' then raise exception 'serial needed'; end if;

  v_hold := p_state in ('reserved', 'booked_out');
  update ops_pieces set state = p_state, state_since = now(),
         state_note = case when p_state = 'in_stock' then null else v_note end,
         hold_client_id = case when v_hold then nullif(btrim(coalesce(p_client, '')), '') end,
         hold_until = case when v_hold then p_until end,
         arrived_on = case when p_state = 'in_stock' and o.state = 'in_transit' and o.arrived_on is null
                           then (now() at time zone 'Asia/Tashkent')::date else o.arrived_on end,
         updated_at = now()
   where piece_id = p_piece;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, actor, note)
    values (p_piece, o.state, p_state, 'manual_correction', 'manual', p_actor, v_note);
end $$;
revoke execute on function public.ops_edit_state(uuid, text, text, text, text, date) from public, anon, authenticated;
