-- public.stk_piece_cost(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_piece_cost(p_piece uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o ops_pieces%rowtype; c ops_piece_costs%rowtype; v_shelf numeric; v_vat numeric; v_net numeric; v_margin numeric;
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return null; end if;
  select * into c from ops_piece_costs where piece_id = p_piece;
  v_shelf := o.price_uzs::numeric;
  select s.shelf_vat_pct into v_vat from pos_settings s where s.id = 1;
  v_vat := coalesce(v_vat, 12);
  v_net := round(v_shelf / (1 + v_vat / 100));
  v_margin := v_net - c.landed_uzs;
  return jsonb_build_object(
    'match_quality', coalesce(c.match_quality, 'tbd'), 'source_file', c.source_file,
    'invoice_price', c.invoice_price, 'currency', c.currency, 'fx_rate', c.fx_rate, 'invoice_uzs', c.invoice_uzs,
    'customs_vat_uzs', c.customs_vat_uzs, 'clearance_uzs', c.clearance_uzs, 'assay_uzs', c.assay_uzs,
    'customs_fee_uzs', c.customs_fee_uzs, 'other_uzs', c.other_uzs, 'landed_uzs', c.landed_uzs,
    'shelf_price_uzs', v_shelf, 'vat_pct', v_vat, 'net_price_uzs', v_net,
    'margin_uzs', v_margin, 'margin_pct', case when v_net > 0 then round(v_margin / v_net * 100, 1) end);
end $function$;
revoke execute on function public.stk_piece_cost(uuid) from public, anon, authenticated;
grant execute on function public.stk_piece_cost(uuid) to service_role;
