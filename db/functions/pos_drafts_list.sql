-- public.pos_drafts_list(p_mode text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_drafts_list(p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if p_mode is null or p_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'draft_id', d.draft_id, 'created_by', d.created_by, 'created_at', d.created_at,
             'client_id', d.client_id, 'walk_in', d.walk_in, 'discount_reason', d.discount_reason,
             'seller', (select r.label from crm_sales_reps r where r.source_name = d.seller),
             'lines', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'piece_id', l.piece_id, 'serial', o.serial, 'brand', o.brand, 'model_name', m.model_name,
                        'price_uzs', o.price_uzs, 'discount_pct', trim_scale(l.discount_pct),
                        'net_uzs', case when l.price_uzs is not distinct from o.price_uzs then l.net_uzs end, 'image', m.image_key,
                        'seller', (select r.label from crm_sales_reps r where r.source_name = l.seller))
                      order by l.line_no)
                 from pos_draft_lines l
                 join ops_pieces o on o.piece_id = l.piece_id
                 left join cat_models m on m.model_id = o.model_id
                where l.draft_id = d.draft_id), '[]'::jsonb))
           order by d.created_at desc, d.draft_id desc)
      from pos_drafts d where d.mode = p_mode), '[]'::jsonb);
end $function$;
revoke execute on function public.pos_drafts_list(text) from public, anon, authenticated;
grant execute on function public.pos_drafts_list(text) to service_role;
