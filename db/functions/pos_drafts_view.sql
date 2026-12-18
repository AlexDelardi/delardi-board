-- public.pos_drafts_view(p_mode text, p_with_clients boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_drafts_view(p_mode text, p_with_clients boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if p_mode is null or p_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;
  return coalesce((
    select jsonb_agg(x.doc || jsonb_build_object(
             'pieces', jsonb_array_length(x.doc->'lines'),
             'total', (select coalesce(sum(coalesce((l->>'net_uzs')::numeric,
                                                    pos_line_net((l->>'price_uzs')::numeric, (l->>'discount_pct')::numeric, null))), 0)
                         from jsonb_array_elements(x.doc->'lines') l where l->>'price_uzs' is not null))
           order by x.created_at desc, x.draft_id desc)
      from (
        select d.draft_id, d.created_at, jsonb_build_object(
                 'draft_id', d.draft_id, 'created_by', d.created_by, 'created_at', d.created_at, 'updated_at', d.updated_at,
                 'client_id', d.client_id, 'walk_in', d.walk_in, 'discount_reason', d.discount_reason,
                 'has_new_client', d.new_client is not null,
                 'client_name', case when p_with_clients and d.client_id is not null
                                     then (select q.display_name from crm_queue q where q.client_id = d.client_id) end,
                 'new_client', case when p_with_clients then d.new_client end,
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
                    where l.draft_id = d.draft_id), '[]'::jsonb)) doc
          from pos_drafts d where d.mode = p_mode) x), '[]'::jsonb);
end $function$;
revoke execute on function public.pos_drafts_view(text, boolean) from public, anon, authenticated;
grant execute on function public.pos_drafts_view(text, boolean) to service_role;
