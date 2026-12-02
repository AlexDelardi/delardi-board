-- Editor follow-ups, decisions 3 and 4.
--   3. "Edit stock records" (can_edit_stock) needs "Manage stock" (can_manage_stock): acc_set_right refuses to switch it
--      on without it, and switching "Manage stock" off switches it off too (both logged). People who have it without
--      "Manage stock" today lose it here.
--   4. A piece with an arrival document (a receipt with an arrival or invoice date, the two dates stk_piece_arrived
--      reads) has its arrival date from the document: ops_edit_piece refuses to change it by hand, and a hand status
--      change to In stock no longer sets it. stk_piece_detail tells the editor (piece.arrival_doc).

update public.board_users set can_edit_stock = false where can_edit_stock and not can_manage_stock;

create function public.stk_piece_has_arrival_doc(p_piece uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from ops_pieces o join ops_receipts r on r.receipt_id = o.receipt_id
                  where o.piece_id = p_piece and (r.arrival_date is not null or r.invoice_date is not null));
$$;
revoke execute on function public.stk_piece_has_arrival_doc(uuid) from public, anon, authenticated;

do $do$
declare d text; n text;
begin
  -- acc_set_right
  d := pg_get_functiondef('public.acc_set_right(text,uuid,text,boolean)'::regprocedure);
  n := replace(d, '  was := coalesce((to_jsonb(u)->>p_right)::boolean, false);
',
'  was := coalesce((to_jsonb(u)->>p_right)::boolean, false);
  if p_right = ''can_edit_stock'' and v_on and not u.can_manage_stock then
    raise exception ''"Edit stock records" needs "Manage stock".'';
  end if;
');
  if n = d then raise exception 'fol_2: acc_set_right check not patched'; end if;
  d := n;
  n := replace(d, '  return acc_person_json(p_person);',
'  -- "Edit stock records" needs "Manage stock": switching the latter off switches the former off, logged too
  if p_right = ''can_manage_stock'' and not v_on and u.can_edit_stock then
    update board_users set can_edit_stock = false where id = p_person;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, ''right'', ''can_edit_stock'', ''true'', ''false'');
  end if;
  return acc_person_json(p_person);');
  if n = d then raise exception 'fol_2: acc_set_right cascade not patched'; end if;
  execute n;

  -- ops_edit_piece
  d := pg_get_functiondef('public.ops_edit_piece(uuid,jsonb,text)'::regprocedure);
  n := replace(d, '  n_serial := o.serial; n_barcode := o.barcode;',
'  if p ? ''arrived_on'' and stk_piece_has_arrival_doc(p_piece) then
    raise exception ''The arrival date comes from the arrival document.'';
  end if;

  n_serial := o.serial; n_barcode := o.barcode;');
  if n = d then raise exception 'fol_2: ops_edit_piece not patched'; end if;
  execute n;

  -- ops_edit_state (as left by fol_1)
  d := pg_get_functiondef('public.ops_edit_state(uuid,text,text,text,text,date)'::regprocedure);
  n := replace(d, 'and o.state in (''in_transit'', ''not_received'') and o.arrived_on is null
',
'and o.state in (''in_transit'', ''not_received'') and o.arrived_on is null
                             and not stk_piece_has_arrival_doc(p_piece)
');
  if n = d then raise exception 'fol_2: ops_edit_state not patched'; end if;
  execute n;

  -- stk_piece_detail
  d := pg_get_functiondef('public.stk_piece_detail(uuid)'::regprocedure);
  n := replace(d, '''arrived_on'', o.arrived_on,', '''arrived_on'', o.arrived_on, ''arrival_doc'', stk_piece_has_arrival_doc(p_piece),');
  if n = d then raise exception 'fol_2: stk_piece_detail not patched'; end if;
  execute n;
end $do$;
