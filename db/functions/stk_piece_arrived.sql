-- public.stk_piece_arrived(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_arrived(p_piece uuid)
 RETURNS date
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(r.arrival_date, r.invoice_date, o.arrived_on)
    from ops_pieces o left join ops_receipts r on r.receipt_id = o.receipt_id where o.piece_id = p_piece;
$function$;
revoke execute on function public.stk_piece_arrived(uuid) from public, anon, authenticated;
grant execute on function public.stk_piece_arrived(uuid) to service_role;
