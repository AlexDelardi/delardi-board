-- Editor follow-ups, fix wave.
--   1. ops_sync_pieces step 1a: a serial-less piece whose In transit status was set by hand (ops_state_by_hand) takes
--      the serial, first price and barcode from the load as before, but when the load row is in stock it keeps its
--      status: no state change, no arrival date, no 'arrived' event, not counted in arrived; counted in kept_by_hand.
--   2. acc_save_person, copy-rights path: "Edit stock records" is copied only when the person also gets
--      "Manage stock" (that is, when the source has it), whatever the source's own rights are.

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ops_sync_pieces(bigint)'::regprocedure);
  n := replace(d, '  select w.piece_id, w.old_serial, w.old_price, l.serial, l.price_uzs, l.barcode, l.src
    from w join l',
'  select w.piece_id, w.old_serial, w.old_price, l.serial, l.price_uzs, l.barcode, l.src,
         (l.src = ''in_stock'' and not ops_state_by_hand(w.piece_id)) arrives,
         (l.src = ''in_stock'' and ops_state_by_hand(w.piece_id)) kept
    from w join l');
  if n = d then raise exception 'fol_4: step 1a select not patched'; end if;
  d := n;
  n := replace(d, '         state = case when c.src = ''in_stock'' then ''in_stock'' else o.state end,
         state_since = case when c.src = ''in_stock'' then now() else o.state_since end,
         arrived_on = case when c.src = ''in_stock'' then coalesce',
'         state = case when c.arrives then ''in_stock'' else o.state end,
         state_since = case when c.arrives then now() else o.state_since end,
         arrived_on = case when c.arrives then coalesce');
  if n = d then raise exception 'fol_4: step 1a update not patched'; end if;
  d := n;
  n := replace(d, 'from ops_sync_complete where src = ''in_stock'';
  v_arrived := v_arrived + (select count(*) from ops_sync_complete where src = ''in_stock'');',
'from ops_sync_complete where arrives;
  v_arrived := v_arrived + (select count(*) from ops_sync_complete where arrives);
  v_by_hand := v_by_hand + (select count(*) from ops_sync_complete where kept);');
  if n = d then raise exception 'fol_4: step 1a events and counts not patched'; end if;
  execute n;

  d := pg_get_functiondef('public.acc_save_person(text,jsonb,text,text)'::regprocedure);
  n := replace(d, 'if k <> ''can_manage_access'' and coalesce((to_jsonb(src)->>k)::boolean, false) then',
'if k <> ''can_manage_access'' and coalesce((to_jsonb(src)->>k)::boolean, false)
           and not (k = ''can_edit_stock'' and not coalesce(src.can_manage_stock, false)) then');
  if n = d then raise exception 'fol_4: acc_save_person copy not patched'; end if;
  execute n;
end $do$;
