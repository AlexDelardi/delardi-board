-- Stock upload, release 1, step 5: the Stock page can tell a temporary serial from a real one.
--   stk_row_json (the list row, the export row and the piece in stk_piece_detail) gains serial_pending: true for a
--   piece uploaded in transit without its serial, which carries a temporary number (T-000123) until it arrives. The
--   page shows "No serial yet" for it; the temporary number is still the piece's serial, so a search finds it.
--   A row that is not an ops_pieces row (none today) reads false.

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_row_json(stk_row)'::regprocedure);
  n := replace(d, '''arrived_year'', stk_piece_arrived_year(r.piece_id));',
                  '''arrived_year'', stk_piece_arrived_year(r.piece_id),
           ''serial_pending'', coalesce((select o.serial_pending from ops_pieces o where o.piece_id = r.piece_id), false));');
  if n = d or position('''serial_pending''' in n) = 0 then
    raise exception 'upl_5: stk_row_json not patched as expected';
  end if;
  execute n;
end $do$;
