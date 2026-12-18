-- public.stk_piece_origin(p_piece uuid, p_with_cost boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_origin(p_piece uuid, p_with_cost boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o ops_pieces%rowtype;
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return null; end if;
  return jsonb_build_object(
    'colibri', (select jsonb_build_object('data', case when p_with_cost then c.data else c.data - stk_colibri_cost_columns() end, 'source_file', c.source_file, 'loaded_at', c.loaded_at)
                  from ops_piece_colibri c where c.piece_id = p_piece),
    'receipt', (select jsonb_build_object('supplier', r.supplier, 'contract', r.contract, 'invoice_no', r.invoice_no,
                         'invoice_date', r.invoice_date, 'currency', r.currency, 'arrival_date', r.arrival_date,
                         'customs_decl', r.customs_decl, 'source_file', r.source_file)
                  from ops_receipts r where r.receipt_id = o.receipt_id),
    'codes', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'kind', c.kind, 'active', c.active,
                         'added_at', c.added_at, 'retired_at', c.retired_at) order by c.active desc, c.kind, c.code)
                  from ops_piece_codes c where c.piece_id = p_piece), '[]'::jsonb),
    'details', (select e.data from ops_piece_extra e where e.piece_id = p_piece),
    'hs_code', (select m.hs_code from cat_models m where m.model_id = o.model_id),
    'ikpu', (select m.ikpu from cat_models m where m.model_id = o.model_id));
end $function$;
revoke execute on function public.stk_piece_origin(uuid, boolean) from public, anon, authenticated;
grant execute on function public.stk_piece_origin(uuid, boolean) to service_role;
