-- Stock editor mode, task 2: field corrections by hand.
--   ops_edit_piece(piece, {fields}, actor): a login with the edit-stock right corrects serial, barcode, size, price,
--     shipment, shipped_on, arrived_on, colour (variant_id) and design (model_id) of one piece. One update for all
--     fields (the Catalogue counts follow by the statement triggers); one ops_piece_changes row per field that differs
--     (source 'manual'). A key with null or empty text clears a field (not serial, colour, design).
--   stk_piece_detail gains "changes": the piece's change history, newest first (at most 100).
--   stk_edit_options(piece, q): the colours of the piece's design and the designs of its brand matching q.
--   The change history has no check on `field`, so nothing to extend there.

-- a date arrives as 'YYYY-MM-DD' text only; null or empty text clears
create or replace function edt_parse_date(p jsonb) returns date
language plpgsql immutable security definer set search_path = public, pg_temp as $$
declare v text; d date;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'string' then raise exception 'That is not a real date.'; end if;
  v := btrim(p #>> '{}');
  if v = '' then return null; end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'That is not a real date.'; end if;
  begin d := v::date; exception when others then d := null; end;
  if d is null or to_char(d, 'YYYY-MM-DD') <> v then raise exception 'That is not a real date.'; end if;
  return d;
end $$;
revoke execute on function edt_parse_date(jsonb) from public, anon, authenticated;

create or replace function ops_edit_piece(p_piece uuid, p jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o ops_pieces%rowtype; k text; m cat_models%rowtype; v text; n numeric; c int;
  n_serial text; n_barcode text; n_size text; n_price bigint; n_ship text; n_shipped date; n_arrived date;
  n_model text; n_variant text; n_article text;
  v_changed text[] := '{}';
begin
  if not ops_has_right(p_actor, 'edit_stock') then raise exception 'Your account cannot edit stock records.'; end if;
  select * into o from ops_pieces where piece_id = p_piece for update;
  if not found then raise exception 'The piece was not found.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Nothing to change.'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('serial', 'barcode', 'size', 'price_uzs', 'shipment', 'shipped_on', 'arrived_on', 'variant_id', 'model_id') then
      raise exception 'Unknown field: %.', k;
    end if;
  end loop;
  if o.state = 'sold' and (p ? 'serial' or p ? 'price_uzs' or p ? 'model_id' or p ? 'shipment' or p ? 'shipped_on' or p ? 'arrived_on') then
    raise exception 'A sold piece: only barcode, size and colour can be corrected.';
  end if;

  n_serial := o.serial; n_barcode := o.barcode; n_size := o.size; n_price := o.price_uzs; n_ship := o.shipment;
  n_shipped := o.shipped_on; n_arrived := o.arrived_on; n_model := o.model_id; n_variant := o.variant_id; n_article := o.article;

  if p ? 'serial' then
    v := btrim(coalesce(p->>'serial', ''));
    if v = '' or upper(v) ~ '^T-\d{6}$' or upper(v) = upper(btrim(coalesce(o.temp_serial, ''))) then raise exception 'serial needed'; end if;
    if exists (select 1 from ops_pieces x where x.piece_id <> p_piece and ops_brand_key(x.brand) = ops_brand_key(o.brand)
                 and upper(btrim(x.serial)) = upper(v) and x.state not in ('sold', 'not_received')) then
      raise exception 'serial already on file';
    end if;
    n_serial := v;
  end if;
  foreach k in array array['barcode', 'size', 'shipment'] loop
    continue when not p ? k;
    if jsonb_typeof(p->k) not in ('string', 'number', 'null') then raise exception 'Invalid value for %.', k; end if;
    v := nullif(btrim(coalesce(p->>k, '')), '');
    if k = 'barcode' then n_barcode := v; elsif k = 'size' then n_size := v; else n_ship := v; end if;
  end loop;
  if p ? 'price_uzs' then
    case jsonb_typeof(p->'price_uzs')
      when 'null' then n_price := null;
      when 'number' then
        n := (p->'price_uzs')::text::numeric;
        if n < 0 or n <> trunc(n) or n >= 1e18 then raise exception 'The price must be a whole number of soums.'; end if;
        n_price := n::bigint;
      when 'string' then
        v := btrim(p->>'price_uzs');
        if v = '' then n_price := null;
        elsif v ~ '^\d{1,17}$' then n_price := v::bigint;
        else raise exception 'The price must be a whole number of soums.'; end if;
      else raise exception 'The price must be a whole number of soums.';
    end case;
  end if;
  if p ? 'shipped_on' then n_shipped := edt_parse_date(p->'shipped_on'); end if;
  if p ? 'arrived_on' then n_arrived := edt_parse_date(p->'arrived_on'); end if;

  if p ? 'model_id' then
    v := btrim(coalesce(p->>'model_id', ''));
    if v = '' then raise exception 'Choose the design.'; end if;
    select * into m from cat_models where model_id = v;
    if not found then raise exception 'That design was not found.'; end if;
    if ops_brand_key(m.brand) <> ops_brand_key(o.brand) then raise exception 'That design belongs to another brand.'; end if;
    n_model := m.model_id; n_article := m.article;
  end if;
  if p ? 'variant_id' then
    v := btrim(coalesce(p->>'variant_id', ''));
    if v = '' then raise exception 'Choose the colour.'; end if;
    if not exists (select 1 from cat_variants where variant_id = v and model_id = n_model) then
      raise exception 'That colour is not a colour of this design.';
    end if;
    n_variant := v;
  elsif n_model is distinct from o.model_id then
    select count(*), min(variant_id) into c, v from cat_variants where model_id = n_model;
    if c <> 1 then raise exception 'Choose the colour.'; end if;
    n_variant := v;
  end if;

  if n_serial is not distinct from o.serial and n_barcode is not distinct from o.barcode and n_size is not distinct from o.size
     and n_price is not distinct from o.price_uzs and n_ship is not distinct from o.shipment and n_shipped is not distinct from o.shipped_on
     and n_arrived is not distinct from o.arrived_on and n_variant is not distinct from o.variant_id and n_model is not distinct from o.model_id then
    raise exception 'Nothing to change.';
  end if;

  begin
    update ops_pieces set serial = n_serial, barcode = n_barcode, size = n_size, price_uzs = n_price, shipment = n_ship,
           shipped_on = n_shipped, arrived_on = n_arrived, variant_id = n_variant, model_id = n_model, article = n_article,
           serial_pending = o.serial_pending and n_serial is not distinct from o.serial, updated_at = now()
     where piece_id = p_piece;
  exception when unique_violation then raise exception 'serial already on file';
  end;

  if n_serial is distinct from o.serial then
    v_changed := array_append(v_changed, 'serial'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'serial', o.serial, n_serial, 'manual', p_actor);
  end if;
  if n_barcode is distinct from o.barcode then
    v_changed := array_append(v_changed, 'barcode'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'barcode', o.barcode, n_barcode, 'manual', p_actor);
  end if;
  if n_size is distinct from o.size then
    v_changed := array_append(v_changed, 'size'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'size', o.size, n_size, 'manual', p_actor);
  end if;
  if n_price is distinct from o.price_uzs then
    v_changed := array_append(v_changed, 'price_uzs'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'price', o.price_uzs::text, n_price::text, 'manual', p_actor);
  end if;
  if n_ship is distinct from o.shipment then
    v_changed := array_append(v_changed, 'shipment'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'shipment', o.shipment, n_ship, 'manual', p_actor);
  end if;
  if n_shipped is distinct from o.shipped_on then
    v_changed := array_append(v_changed, 'shipped_on'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'shipped_on', o.shipped_on::text, n_shipped::text, 'manual', p_actor);
  end if;
  if n_arrived is distinct from o.arrived_on then
    v_changed := array_append(v_changed, 'arrived_on'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'arrived_on', o.arrived_on::text, n_arrived::text, 'manual', p_actor);
  end if;
  if n_variant is distinct from o.variant_id then
    v_changed := array_append(v_changed, 'variant_id'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'colour', o.variant_id, n_variant, 'manual', p_actor);
  end if;
  if n_model is distinct from o.model_id then
    v_changed := array_append(v_changed, 'model_id'::text);
    insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (p_piece, 'design', o.model_id, n_model, 'manual', p_actor);
  end if;

  -- a row of an upload that waited for this serial lands now
  if n_serial is distinct from o.serial then perform stk_apply_pending(); end if;
  return jsonb_build_object('changed', to_jsonb(v_changed));
end $$;
revoke execute on function ops_edit_piece(uuid, jsonb, text) from public, anon, authenticated;

-- options for the editor: the colours of the piece's design, and the designs of its brand matching the text
create or replace function stk_edit_options(p_piece uuid, p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o ops_pieces%rowtype; v_q text := lower(btrim(coalesce(p_q, '')));
begin
  select * into o from ops_pieces where piece_id = p_piece;
  if not found then return jsonb_build_object('colours', '[]'::jsonb, 'designs', '[]'::jsonb); end if;
  return jsonb_build_object(
    'colours', coalesce((select jsonb_agg(jsonb_build_object('variant_id', v.variant_id, 'colour_code', v.colour_code,
                  'colour_name_en', v.colour_name_en) order by v.sort_order, v.variant_id)
                from cat_variants v where v.model_id = o.model_id), '[]'::jsonb),
    'designs', case when length(v_q) < 2 then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('model_id', d.model_id, 'article', d.article, 'model_name', d.model_name,
                  'collection', d.collection) order by d.article, d.model_id)
        from (select * from cat_models m where ops_brand_key(m.brand) = ops_brand_key(o.brand)
                 and (position(v_q in lower(m.article)) > 0 or position(v_q in lower(coalesce(m.model_name, ''))) > 0)
               order by m.article, m.model_id limit 20) d), '[]'::jsonb) end);
end $$;
revoke execute on function stk_edit_options(uuid, text) from public, anon, authenticated;

-- the change history in the piece sheet
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_piece_detail(uuid)'::regprocedure);
  n := replace(d, '''client_name'', v_client,',
                  '''client_name'', v_client,
    ''changes'', coalesce((
      select jsonb_agg(jsonb_build_object(''at'', c.at, ''field'', c.field, ''old_value'', c.old_value, ''new_value'', c.new_value,
                ''source'', c.source, ''actor'', c.actor) order by c.at desc, c.change_id desc)
        from (select * from ops_piece_changes x where x.piece_id = p_piece order by x.at desc, x.change_id desc limit 100) c), ''[]''::jsonb),');
  if n = d or position('''changes''' in n) = 0 then
    raise exception 'edt_2: stk_piece_detail not patched as expected';
  end if;
  execute n;
end $do$;
