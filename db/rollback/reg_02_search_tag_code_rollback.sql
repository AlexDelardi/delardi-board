-- Rollback of 20270129_reg_02_search_tag_code: pos_search_pieces gets its text of before back, byte for byte, and no
-- longer knows the tag code: a scanned tag then finds nothing. No data changes, and no page or service has to go back.
-- It goes before db/rollback/lbl_01_tag_code_rollback.sql, which drops the column the newer text reads.
-- A lock not free within 5 seconds stops it with nothing changed: run it again. Safe to run twice.
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.pos_search_pieces(p_q text, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_q    text := btrim(coalesce(p_q, ''));
  v_mode text := coalesce(p_mode, (select mode from pos_settings where id = 1));
  v_ids  uuid[];
  v_words text[];
begin
  if v_q = '' then return '[]'::jsonb; end if;
  if v_mode not in ('training', 'live') then raise exception 'mode must be training or live'; end if;

  select array_agg(piece_id) into v_ids from ops_pieces where barcode = v_q;
  if v_ids is null then
    select array_agg(piece_id) into v_ids from ops_pieces
     where upper(regexp_replace(serial, '\s', '', 'g')) = upper(regexp_replace(v_q, '\s', '', 'g'));
  end if;
  if v_ids is null then
    -- each word with \ % _ escaped, so it matches literally; every word must be found in one of the fields
    select array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%') into v_words
      from regexp_split_to_table(v_q, '\s+') w where w <> '';
    select array_agg(o.piece_id) into v_ids
      from ops_pieces o
      left join cat_models m on m.model_id = o.model_id
     where not exists (select 1 from unnest(v_words) w
                        where not (coalesce(o.serial, '') ilike w escape '\'
                                   or coalesce(o.article, m.article, '') ilike w escape '\'
                                   or coalesce(o.brand, '') ilike w escape '\'
                                   or coalesce(m.collection, '') ilike w escape '\'
                                   or coalesce(m.model_name, '') ilike w escape '\'
                                   or coalesce(m.name_en, '') ilike w escape '\'
                                   or coalesce(m.name_ru, '') ilike w escape '\'));
  end if;
  if v_ids is null then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(x.j order by x.sellable desc, x.brand, x.article nulls last, x.serial)
      from (select r.*, jsonb_build_object(
                     'piece_id', r.piece_id, 'serial', r.serial, 'barcode', r.barcode, 'brand', r.brand,
                     'article', r.article, 'collection', r.collection, 'model_name', r.model_name,
                     'colour', r.colour, 'size', r.size, 'metal_keys', to_jsonb(r.metal_keys),
                     'stone_keys', to_jsonb(r.stone_keys), 'price_uzs', r.price_uzs, 'state', r.state,
                     'held', case when r.held_by is not null then jsonb_build_object('draft_id', r.held_by) end,
                     'sellable', r.sellable, 'image', r.image_key) j
              from (select o.piece_id, o.serial, o.barcode, o.brand, coalesce(o.article, m.article) article,
                           m.collection, m.model_name, m.image_key, v.colour_code colour, o.size,
                           coalesce(m.metal_keys, '{}') metal_keys, coalesce(m.stone_keys, '{}') stone_keys,
                           o.price_uzs price_uzs,
                           o.state, h.draft_id held_by,
                           (o.state = 'in_stock' and h.draft_id is null) sellable
                      from ops_pieces o
                      left join cat_models m on m.model_id = o.model_id
                      left join cat_variants v on v.variant_id = o.variant_id
                      left join pos_draft_lines h on h.piece_id = o.piece_id and h.mode = v_mode
                     where o.piece_id = any(v_ids) and o.state not in ('in_transit', 'not_received')
                     order by (o.state = 'in_stock' and h.draft_id is null) desc, o.brand,
                              coalesce(o.article, m.article) nulls last, o.serial
                     limit 20) r) x), '[]'::jsonb);
end $function$;
revoke execute on function public.pos_search_pieces(text, text) from public, anon, authenticated;
grant execute on function public.pos_search_pieces(text, text) to service_role;
commit;
