-- public.stk_train_piece(p_piece uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_piece(p_piece uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t stk_train_pieces%rowtype; v_client text;
begin
  select * into t from stk_train_pieces where piece_id = p_piece;
  if not found then return null; end if;
  select q.display_name into v_client from crm_queue q where q.client_id = t.hold_client_id;
  return jsonb_build_object(
    'piece', jsonb_build_object('piece_id', t.piece_id, 'serial', t.serial, 'barcode', t.barcode, 'brand', t.brand, 'article', t.article,
               'collection', t.collection, 'model_name', t.model_name, 'colour', t.colour, 'size', t.size, 'category', t.category,
               'state', t.state, 'state_since', t.state_since, 'price_uzs', t.price_uzs,
               'hold_client_id', t.hold_client_id, 'hold_until', t.hold_until, 'state_note', t.state_note, 'first_seen_at', t.first_seen_at,
               'store', (select name from stk_train_stores where store_id = t.store_id),
               'store_code', (select code from stk_train_stores where store_id = t.store_id),
               'to_store', (select name from stk_train_stores where store_id = t.to_store_id)),
    'model', jsonb_build_object('metal_keys', to_jsonb(t.metal_keys), 'stone_keys', to_jsonb(t.stone_keys), 'gender', null, 'subcategory', null),
    'client_name', v_client,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.at, 'from_state', e.from_state, 'to_state', e.to_state, 'reason', e.reason,
                'actor', e.actor, 'note', e.note, 'from_store', fs.name, 'to_store', ts.name) order by e.at desc, e.event_id desc)
        from stk_train_events e
        left join stk_train_stores fs on fs.store_id = e.from_store_id
        left join stk_train_stores ts on ts.store_id = e.to_store_id
       where e.piece_id = p_piece), '[]'::jsonb),
    'reviews', '[]'::jsonb,
    'sales', '[]'::jsonb);
end $function$;
revoke execute on function public.stk_train_piece(uuid) from public, anon, authenticated;
grant execute on function public.stk_train_piece(uuid) to service_role;
