-- public.stk_piece_has_arrival_doc(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_has_arrival_doc(p_piece uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (select 1 from ops_pieces o join ops_receipts r on r.receipt_id = o.receipt_id
                  where o.piece_id = p_piece and (r.arrival_date is not null or r.invoice_date is not null));
$function$;
revoke execute on function public.stk_piece_has_arrival_doc(uuid) from public, anon, authenticated;
grant execute on function public.stk_piece_has_arrival_doc(uuid) to service_role;
