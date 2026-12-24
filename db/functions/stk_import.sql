-- public.stk_import(p jsonb, p_actor text, p_apply boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_import(p jsonb, p_actor text, p_apply boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  r jsonb; x jsonb; v_brand text; v_serial text; v_article text; v_n int; v_piece uuid; v_have text; v_err jsonb; v_res jsonb;
  v_rows jsonb := '[]'::jsonb; n_update int := 0; n_pending int := 0; n_error int := 0; n_same int := 0; v_file text := left(coalesce(p->>'file_name', 'upload'), 200);
  v_applied boolean := false; v_from_pending int := 0; k text; v_d date;
  v_price bigint; v_old bigint; v_state text; v_pc jsonb; v_des jsonb; n_create int := 0; n_reprice int := 0;
  v_status text; v_shipment text; v_shipf text; v_size text; v_key text; v_idx int; v_groups jsonb := '{}'::jsonb; v_plan text[] := '{}'; v_i int;
  n_transit int := 0; v_nd jsonb; v_new_models text[] := '{}'; v_new_brands text[] := '{}'; v_newrow jsonb;
  n_arrived int := 0; v_arrive boolean; v_claims jsonb := '{}'::jsonb;
  v_nc jsonb; v_new_colours text[] := '{}'; v_colour_models text[] := '{}'; v_pdes jsonb[] := '{}'; v_rowdes jsonb; v_kind text; v_tmp text;
  v_ocount jsonb := '{}'::jsonb; v_ord boolean; n_order int := 0; n_off int := 0; v_order_models text[] := '{}'; v_order_new text[] := '{}'; v_piece_new text[] := '{}';
  n_fill int := 0;
  v_odes jsonb[] := '{}'; v_j int; n_ordrows int := 0;
  -- ord_5: each row's answer (made one array at the end), status and order key (found once, in the pre-pass); the
  -- colours to mark and the designs whose card the rows filled (applied once, after pass 2)
  v_rowsa jsonb[] := '{}'; v_stat text[] := '{}'; v_rkeys text[] := '{}'; v_mark_var text[] := '{}'; v_mark_price bigint[] := '{}';
  v_mark_size text[] := '{}'; v_fill_models text[] := '{}'; v_f int;
  -- folding: what the rule says about the file's designs, their states before, the designs the load gave something
  v_take jsonb; v_before jsonb; v_fold_models text[] := '{}'; v_fold_failed boolean := false;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if jsonb_typeof(p->'rows') is distinct from 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'The file has no rows.'; end if;
  if jsonb_array_length(p->'rows') > 2000 then raise exception 'The file has more than 2 000 rows. Split it.'; end if;
  -- one apply at a time: a second waits here, then its pass 1 sees what the first created
  if p_apply then perform pg_advisory_xact_lock(hashtext('stk_import')); end if;
  -- the new designs of this call only (stk_new_design keeps them there so rows of one design agree)
  if to_regclass('pg_temp._stk_new_designs') is not null then
    delete from _stk_new_variants where true;
    delete from _stk_new_designs where true;
  end if;
  -- ord_5: what pass 1 looks up in the Catalogue (a brand's spelling, a collection's), once per call: pass 1 changes
  -- nothing there. The table exists only during pass 1 (stk_new_design and stk_brand_collection use it then).
  if to_regclass('pg_temp._stk_pass1_memo') is null then
    create temp table _stk_pass1_memo(kind text, k1 text, k2 text, val text, primary key (kind, k1, k2)) on commit drop;
  else
    delete from _stk_pass1_memo where true;
  end if;

  -- the to-order and off-order rows: at most 500 a file; each one's design and colour is found once, here (v_odes,
  -- by row), and pass 1 uses it; the colours they name: two rows naming one colour are both errors (order_repeated)
  for r in select * from jsonb_array_elements(p->'rows') loop
    v_tmp := null;
    begin v_status := stk_row_status(r);
    exception when raise_exception then v_status := null; v_tmp := '!' || sqlerrm;
    end;
    v_stat := v_stat || coalesce(v_tmp, v_status);   -- pass 1 and pass 2 read it (an error: '!' and its code)
    v_des := null; v_key := null;
    if v_status in ('to_order', 'off_order') then
      n_ordrows := n_ordrows + 1;
      if n_ordrows > 500 then raise exception 'The file has more than 500 to-order rows. Split it.'; end if;
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_article := stk_cell(r->'colibri'->>'Артикул');
      v_des := stk_row_design(v_brand, v_article, r);
      v_key := stk_order_key(v_brand, v_article, r, v_des);
    end if;
    v_odes := array_append(v_odes, v_des);
    v_rkeys := v_rkeys || v_key;
  end loop;
  -- how many rows name each colour
  select coalesce(jsonb_object_agg(g.k, g.n), '{}'::jsonb) into v_ocount
    from (select u.ok k, count(*) n from unnest(v_rkeys) u(ok) where u.ok is not null group by u.ok) g;
  v_status := null; v_key := null; v_des := null; v_brand := null; v_article := null; v_j := 0;

  -- pass 1: check every row (pass 2 applies only when none is in error); v_plan keeps each row's outcome for pass 2,
  -- v_pdes the design a row that creates a piece was found to have
  for r in select * from jsonb_array_elements(p->'rows') loop
    v_j := v_j + 1;
    x := coalesce(r->'extra', '{}'::jsonb);
    v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер'); v_article := stk_cell(r->'colibri'->>'Артикул');
    v_shipment := stk_cell(x->>'shipment'); v_shipf := stk_fold_word(v_shipment); v_size := stk_cell(r->'colibri'->>'Размер');
    v_err := '[]'::jsonb; v_res := null; v_piece := null; v_status := null; v_arrive := false; v_rowdes := null;
    if v_brand is null then v_err := v_err || '[{"code":"no_brand"}]'::jsonb; end if;
    v_status := v_stat[v_j];
    if v_status like '!%' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', substr(v_status, 2))); v_status := null; end if;
    v_ord := coalesce(v_status in ('to_order', 'off_order'), false);
    if v_ord then
      -- a to-order (or off-order) row is a design, not a piece: no serial, no shipment
      if v_serial is not null then v_err := v_err || '[{"code":"order_has_serial"}]'::jsonb; end if;
      if v_shipment is not null then v_err := v_err || '[{"code":"order_has_shipment"}]'::jsonb; end if;
    elsif v_serial is null then
      -- a piece in transit may come without its serial, but then it needs its shipment
      if v_status = 'in_stock' then v_err := v_err || '[{"code":"no_serial"}]'::jsonb;
      elsif v_status = 'in_transit' and v_shipment is null then v_err := v_err || '[{"code":"no_shipment"}]'::jsonb;
      end if;
    end if;
    if v_article is null then v_err := v_err || '[{"code":"no_article"}]'::jsonb; end if;
    -- without a serial the row cannot wait for Colibri: a design or colour that cannot be told is an error;
    -- a design the Catalogue does not have, or a new colour of a one-colour design, is created from the row
    -- (or the reason it cannot be is the error)
    v_des := null; v_nd := null; v_nc := null;
    if v_serial is null and v_status = 'in_transit' and v_shipment is not null and v_brand is not null and v_article is not null then
      v_des := stk_row_design(v_brand, v_article, r); v_size := coalesce(v_size, v_des->>'size');
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
      elsif v_des->>'reason' = 'new_colour' then
        v_nc := stk_new_colour(v_des->>'model_id', r, false) || jsonb_strip_nulls(jsonb_build_object('size', v_des->'size'));
        if v_nc ? 'errors' then v_err := v_err || (v_nc->'errors'); v_nc := null; else v_des := v_nc; end if;
      elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
      end if;
    end if;
    -- a to-order row finds its design and colour as a serial-less row in transit does (and creates them the same way);
    -- an off-order row only finds them: a design or colour the Catalogue does not have is order_not_found
    if v_ord and v_serial is null and v_shipment is null and v_brand is not null and v_article is not null then
      v_des := v_odes[v_j];   -- found once, before pass 1
      if v_status = 'to_order' then
        if v_des->>'reason' = 'no_design' then
          v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
          if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
        elsif v_des->>'reason' = 'new_colour' then
          v_nc := stk_new_colour(v_des->>'model_id', r, false) || jsonb_strip_nulls(jsonb_build_object('size', v_des->'size'));
          if v_nc ? 'errors' then v_err := v_err || (v_nc->'errors'); v_nc := null; else v_des := v_nc; end if;
        elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
        end if;
      elsif v_des->>'reason' in ('no_design', 'new_colour')
            or (v_des->>'reason' = 'colour_unclear'
                and (v_des->>'model_id' is null
                     or (stk_cell(r->'colibri'->>'Код цвета') is not null
                         and not exists (select 1 from cat_variants cv where cv.model_id = v_des->>'model_id'
                                           and upper(btrim(cv.colour_code)) = upper(stk_cell(r->'colibri'->>'Код цвета')))))) then
        v_err := v_err || '[{"code":"order_not_found"}]'::jsonb;
      elsif not v_des ? 'variant_id' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', v_des->>'reason'));
      end if;
      if coalesce((v_ocount->>v_rkeys[v_j])::int, 0) > 1 then
        v_err := v_err || '[{"code":"order_repeated"}]'::jsonb;   -- another row of the file names this colour too
      end if;
    end if;
    if stk_cell(x->>'hs_code') is not null and stk_cell(x->>'hs_code') !~ '^\d{10}$' then v_err := v_err || '[{"code":"bad_hs"}]'::jsonb; end if;
    if stk_cell(x->>'ikpu') is not null and stk_cell(x->>'ikpu') !~ '^\d{17}$' then v_err := v_err || '[{"code":"bad_ikpu"}]'::jsonb; end if;
    foreach k in array array['invoice_date', 'arrival_date', 'shipped_on'] loop
      if stk_cell(x->>k) is not null then
        begin
          if stk_cell(x->>k) !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'x'; end if;
          v_d := stk_cell(x->>k)::date;
        exception when others then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'bad_date', 'field', k));
        end;
      end if;
    end loop;
    v_price := null;
    begin v_price := stk_row_price(r);
    exception when others then v_err := v_err || '[{"code":"bad_price"}]'::jsonb;
    end;
    if v_ord then
      null;   -- no piece: the serial checks below are a piece's (a serial on this row is order_has_serial already)
    elsif v_serial is not null and (upper(v_serial) ~ '^T-\d{6}$'
         or exists (select 1 from ops_pieces t where t.temp_serial is not null and upper(btrim(t.temp_serial)) = upper(v_serial))) then
      -- a temporary number (a piece's own, or shaped like one) is not a serial: the row would find or create the wrong piece
      v_err := v_err || '[{"code":"temp_serial"}]'::jsonb;
    elsif v_brand is not null and v_serial is not null then
      if (select count(*) from jsonb_array_elements(p->'rows') y
           where ops_brand_key(stk_cell(y->'colibri'->>'Бренд')) = ops_brand_key(v_brand)
             and upper(stk_cell(y->'colibri'->>'Серийный номер')) = upper(v_serial)) > 1 then
        v_err := v_err || '[{"code":"serial_repeated"}]'::jsonb;
      end if;
      select count(*), (array_agg(o.piece_id))[1], (array_agg(o.article))[1] into v_n, v_piece, v_have from ops_pieces o
       where ops_brand_key(o.brand) = ops_brand_key(v_brand) and upper(btrim(o.serial)) = upper(v_serial);
      if v_n > 1 then v_err := v_err || '[{"code":"serial_ambiguous"}]'::jsonb; v_piece := null;
      elsif v_n = 1 and v_article is not null and v_have is not null
            and not stk_same_reference(v_piece, v_brand, v_article, r) then
        -- the serial is already on a piece of another reference: almost always a typing error in the file
        v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'serial_other_reference', 'on_file', v_have));
      end if;
    end if;

    -- a row in stock with a serial we do not hold and its shipment: a piece of that shipment, brand, colour and size
    -- still in transit without its serial is this one. It takes the serial and arrives (the oldest first; one piece
    -- per row of the file); with no such piece left, the row creates a piece as before.
    if jsonb_array_length(v_err) = 0 and v_serial is not null and v_piece is null and v_status = 'in_stock' and v_shipment is not null then
      v_des := stk_row_design(v_brand, v_article, r); v_size := coalesce(v_size, v_des->>'size');
      if v_des ? 'variant_id' then
        v_key := concat_ws('|', ops_brand_key(v_brand), v_shipf, v_des->>'variant_id', v_size);
        v_idx := coalesce((v_claims->>v_key)::int, 0) + 1;
        select o.piece_id into v_piece from ops_pieces o
         where o.serial_pending and o.state = 'in_transit' and stk_fold_word(o.shipment) = v_shipf and ops_brand_key(o.brand) = ops_brand_key(v_brand)
           and o.model_id = v_des->>'model_id' and o.variant_id = v_des->>'variant_id' and o.size is not distinct from v_size
         order by o.created_at, o.piece_id offset v_idx - 1 limit 1;
        if v_piece is not null then v_claims := v_claims || jsonb_build_object(v_key, v_idx); end if;
      end if;
    end if;

    if jsonb_array_length(v_err) > 0 then
      n_error := n_error + 1;
      v_plan := v_plan || 'error'::text;
      v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'error', 'errors', v_err));
    elsif v_status = 'to_order' then
      -- the mark on the colour: 'same' when the colour is marked with this price and these sizes already
      v_rowdes := v_des;
      if v_nd is null and v_nc is null
         and exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order
                       and cv.order_price_uzs is not distinct from v_price and cv.order_sizes is not distinct from v_size) then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      else
        n_order := n_order + 1;
        v_kind := case when v_nd is not null then 'order_new' when v_nc is not null then 'order_colour' else 'order' end;
        v_plan := v_plan || v_kind;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_order_new := v_order_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id',
                                                'order_price_uzs', v_price, 'order_sizes', v_size) || v_newrow);
      end if;
    elsif v_status = 'off_order' then
      -- the mark comes off: 'same' when the colour is not marked
      v_rowdes := v_des;
      if exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.to_order) then
        n_off := n_off + 1;
        v_plan := v_plan || 'order_off'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'order_off',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      else
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id'));
      end if;
    elsif v_serial is null then
      -- in transit without a serial (its design and colour are clear, or pass 1 made it an error). Rows of one brand,
      -- shipment, colour (the resolved variant) and size: as many as we created with a temporary number for that
      -- shipment (whatever became of them since, unless never received) are the same pieces; the rest create pieces.
      v_key := concat_ws('|', ops_brand_key(v_brand), v_shipf, v_des->>'variant_id', v_size);
      v_idx := coalesce((v_groups->>v_key)::int, 0) + 1;
      v_groups := v_groups || jsonb_build_object(v_key, v_idx);
      select count(*) into v_n from ops_pieces o
       where o.temp_serial is not null and stk_fold_word(o.shipment) = v_shipf and ops_brand_key(o.brand) = ops_brand_key(v_brand)
         and o.model_id = v_des->>'model_id' and o.variant_id = v_des->>'variant_id' and o.size is not distinct from v_size
         and o.state <> 'not_received';
      if v_idx <= v_n then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'shipment', v_shipment));
      else
        n_create := n_create + 1; n_transit := n_transit + 1;
        v_kind := case when v_nd is not null then 'new' when v_nc is not null then 'colour' else 'create' end;
        v_plan := v_plan || v_kind; v_rowdes := v_des;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_piece_new := v_piece_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', true, 'shipment', v_shipment) || v_newrow);
      end if;
    elsif v_piece is null then
      -- a serial we do not hold. A design we know, with its colour clear: the row creates the piece. A design the
      -- Catalogue does not have, or a new colour of a one-colour design: the row creates it too. Otherwise it waits for
      -- the piece to arrive from Colibri, as before, and says why (no category on a new design: no_design, as before;
      -- else the reason it cannot be created).
      v_des := stk_row_design(v_brand, v_article, r); v_nd := null; v_nc := null;
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then
          if v_nd->'errors'->0->>'code' <> 'design_needs_category' then v_des := jsonb_build_object('reason', v_nd->'errors'->0->>'code'); end if;
          v_nd := null;
        else v_des := v_nd;
        end if;
      elsif v_des->>'reason' = 'new_colour' then
        v_nc := stk_new_colour(v_des->>'model_id', r, false) || jsonb_strip_nulls(jsonb_build_object('size', v_des->'size'));
        if v_nc ? 'errors' then v_des := jsonb_build_object('reason', v_nc->'errors'->0->>'code'); v_nc := null; else v_des := v_nc; end if;
      end if;
      if v_des ? 'variant_id' then
        n_create := n_create + 1;
        if v_status = 'in_transit' then n_transit := n_transit + 1; end if;
        v_kind := case when v_nd is not null then 'new' when v_nc is not null then 'colour' else 'create' end;
        v_plan := v_plan || v_kind; v_rowdes := v_des;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id'); v_piece_new := v_piece_new || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', false) || v_newrow);
      else
        n_pending := n_pending + 1;
        v_plan := v_plan || 'pending'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'pending', 'reason', v_des->>'reason'));
      end if;
    else
      v_res := stk_import_row(v_piece, r, v_file, false);
      -- a retail price in the file that differs from the piece's: the piece is repriced (never one that has left stock)
      select o.price_uzs, o.state into v_old, v_state from ops_pieces o where o.piece_id = v_piece;
      v_pc := case when v_price is not null and v_state not in ('sold', 'not_received') and v_price is distinct from v_old
                   then jsonb_build_object('old', v_old, 'new', v_price) end;
      if v_pc is not null then n_reprice := n_reprice + 1; end if;
      -- a row in stock for a piece in transit: the piece arrives (a row in transit never takes a piece back to transit)
      v_arrive := v_status = 'in_stock' and v_state = 'in_transit';
      if v_arrive then n_arrived := n_arrived + 1; end if;
      if not v_arrive and v_pc is null and v_res->'changes' = '{"colibri_new":0,"colibri_changed":0,"details":0,"receipt":null,"brand_code":false,"hs_code":false,"ikpu":false}'::jsonb then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same', 'piece_id', v_piece, 'warnings', v_res->'warnings'));
      else
        n_update := n_update + 1;
        -- an arrival names its piece: pass 2 finds a piece without its serial by this, not by the row's serial
        v_plan := v_plan || case when v_arrive then 'arrive:' || v_piece::text else 'update' end;
        v_rowsa := v_rowsa || (jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'update', 'piece_id', v_piece)
                                              || v_res || case when v_pc is not null then jsonb_build_object('price', v_pc) else '{}'::jsonb end
                                              || case when v_arrive then '{"arrives":true}'::jsonb else '{}'::jsonb end);
      end if;
    end if;
    v_pdes := array_append(v_pdes, v_rowdes);
  end loop;

  -- pass 2
  if p_apply then
    if n_error > 0 then raise exception 'The file has % row(s) with errors. Nothing was loaded: fix them and upload again.', n_error; end if;
    drop table pg_temp._stk_pass1_memo;   -- pass 2 writes the Catalogue: no more pass-1 lookups
    for r, v_i in select e.value, e.ord from jsonb_array_elements(p->'rows') with ordinality e(value, ord) loop
      x := coalesce(r->'extra', '{}'::jsonb);
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер');
      v_status := v_stat[v_i]; v_piece := null;
      if v_plan[v_i] in ('order', 'order_new', 'order_colour') then
        -- a to-order row: the design or colour is created as pass 1 planned (once for all its rows), then the colour is
        -- marked; no piece
        v_article := stk_cell(r->'colibri'->>'Артикул');
        v_des := case v_plan[v_i] when 'order_new' then stk_new_design(v_brand, v_article, r, p_actor, true)
                                  when 'order_colour' then stk_new_colour(v_pdes[v_i]->>'model_id', r, true)
                                  else v_pdes[v_i] end;
        if not coalesce(v_des ? 'variant_id', false)
           or not exists (select 1 from cat_variants cv where cv.variant_id = v_des->>'variant_id' and cv.model_id = v_des->>'model_id') then
          raise exception 'Row %: the design the preview found cannot be told now (%). Nothing was loaded: upload again.', r->>'row', v_des;
        end if;
        -- the mark: set for all the file's colours at once after this loop (nothing in the loop reads it)
        v_mark_var := v_mark_var || (v_des->>'variant_id'); v_mark_price := v_mark_price || stk_row_price(r);
        v_mark_size := v_mark_size || stk_cell(r->'colibri'->>'Размер');
        v_order_models := v_order_models || (v_des->>'model_id');
        v_f := stk_fill_card(v_des->>'variant_id', r);   -- the row's details fill the card's empty fields
        n_fill := n_fill + v_f;
        if v_f > 0 then v_fill_models := v_fill_models || (v_des->>'model_id'); end if;
        continue;
      elsif v_plan[v_i] = 'order_off' then
        update cat_variants cv set to_order = false, order_price_uzs = null, order_sizes = null, to_order_since = null, to_order_by = null,
               updated_at = now()
         where cv.variant_id = v_pdes[v_i]->>'variant_id';
        v_order_models := v_order_models || (v_pdes[v_i]->>'model_id');
        continue;
      elsif v_status in ('to_order', 'off_order') then
        continue;   -- 'same': nothing to do
      end if;
      if v_plan[v_i] like 'arrive:%' then
        -- the piece the preview named arrives (taking the row's serial when it had none yet)
        v_piece := substr(v_plan[v_i], 8)::uuid;
        perform ops_arrive_piece(v_piece, p_actor, v_serial, v_file, 'upload');
      elsif v_serial is not null then
        select (array_agg(o.piece_id))[1] into v_piece from ops_pieces o
         where ops_brand_key(o.brand) = ops_brand_key(v_brand) and upper(btrim(o.serial)) = upper(v_serial);
      end if;
      v_price := stk_row_price(r); v_article := stk_cell(r->'colibri'->>'Артикул');
      -- the plan of pass 1: a new design or colour is created (once for all its rows) before its piece; a known one
      -- is the design pass 1 found, so a colour this file creates does not change what another row of it means
      v_des := case when v_piece is not null then null
                    when v_plan[v_i] = 'new' then stk_new_design(v_brand, v_article, r, p_actor, true)
                    when v_plan[v_i] = 'colour' then stk_new_colour(v_pdes[v_i]->>'model_id', r, true)
                    when v_plan[v_i] = 'create' then v_pdes[v_i] end;
      if v_plan[v_i] = 'create' and v_piece is null
         and not exists (select 1 from cat_variants v where v.variant_id = v_des->>'variant_id' and v.model_id = v_des->>'model_id') then
        v_des := jsonb_build_object('reason', 'design_gone', 'model_id', v_des->>'model_id');
      end if;
      if v_plan[v_i] in ('create', 'new', 'colour') and v_piece is null and not coalesce(v_des ? 'variant_id', false) then
        raise exception 'Row %: the design the preview found cannot be told now (%). Nothing was loaded: upload again.', r->>'row', v_des;
      end if;
      if v_piece is not null then
        perform stk_import_row(v_piece, r, v_file, true);
        perform stk_apply_row_price(v_piece, r, p_actor);
      elsif v_serial is null and v_plan[v_i] not in ('create', 'new', 'colour') then
        -- a piece without its serial that we already hold: nothing to do
        null;
      elsif v_plan[v_i] in ('create', 'new', 'colour') then
        if v_plan[v_i] in ('create', 'colour') then
          -- F9: the first piece ever of a design the to-order rows created (made by the upload, never loaded from
          -- Colibri, not new, no piece yet) marks it new from now, so its card gets checked
          update cat_models m set is_new = true, new_since = now(), new_by = p_actor, updated_at = now()
           where m.model_id = v_des->>'model_id' and not m.is_new and m.new_since is not null and m.import_run is null
             and not exists (select 1 from ops_pieces o where o.model_id = m.model_id);
        end if;
        v_tmp := case when v_serial is null then 'T-' || lpad(nextval('ops_temp_serial_seq')::text, 6, '0') end;
        insert into ops_pieces(store_id, brand, serial, serial_pending, temp_serial, from_upload, article, model_id, variant_id, size, state, barcode,
                               price_uzs, shipment, shipped_on)
        select 1, m.brand, coalesce(v_serial, v_tmp), v_serial is null, v_tmp, true,
               m.article, m.model_id, v_des->>'variant_id', coalesce(stk_cell(r->'colibri'->>'Размер'), v_pdes[v_i]->>'size'), v_status,
               stk_cell(r->'colibri'->>'Штрих Код'), v_price, stk_cell(x->>'shipment'), stk_cell(x->>'shipped_on')::date
          from cat_models m where m.model_id = v_des->>'model_id'
        returning piece_id into v_piece;
        insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
          values (v_piece, null, v_status, case when v_status = 'in_transit' then 'shipped' else 'arrived' end, 'manual', v_file, p_actor);
        v_fold_models := v_fold_models || (v_des->>'model_id');
        if v_price is not null then
          insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor) values (v_piece, 'price', null, v_price::text, 'upload', p_actor);
        end if;
        perform stk_import_row(v_piece, r, v_file, true);
        if v_plan[v_i] in ('new', 'colour') then
          v_f := stk_fill_card(v_des->>'variant_id', r);   -- a design or colour the row created: its details fill the card
          n_fill := n_fill + v_f;
          if v_f > 0 then v_fill_models := v_fill_models || (v_des->>'model_id'); end if;
        end if;
      else
        insert into ops_upload_pending(brand_key, serial_key, brand, serial, row, file_name, actor)
          values (ops_brand_key(v_brand), upper(v_serial), v_brand, v_serial, r, v_file, p_actor)
        on conflict (brand_key, serial_key) do update set row = excluded.row, file_name = excluded.file_name, actor = excluded.actor, created_at = now(),
          brand = excluded.brand, serial = excluded.serial;
      end if;
    end loop;
    -- the to-order marks, as row by row (a colour two rows name: the later row's price and sizes)
    if cardinality(v_mark_var) > 0 then
      update cat_variants cv set to_order = true, order_price_uzs = u.p, order_sizes = u.s,
             to_order_since = case when cv.to_order then cv.to_order_since else now() end, to_order_by = p_actor, updated_at = now()
        from (select distinct on (m.v) m.v, m.p, m.s from unnest(v_mark_var, v_mark_price, v_mark_size) with ordinality m(v, p, s, o)
               order by m.v, m.o desc) u
       where cv.variant_id = u.v;
    end if;
    v_applied := true;
    v_from_pending := stk_apply_pending();
    -- a design created only by to-order rows of this file is not marked new (its new_since stays, so Catalogue loads
    -- keep it); one a piece row of the file also created stays new
    if cardinality(v_order_new) > 0 then
      update cat_models set is_new = false
       where model_id = any(v_order_new) and not (model_id = any(v_piece_new)) and is_new;
    end if;
    -- new designs and colours, and changed marks: found by search and filters at once, with their counts and their
    -- to-order prices (as at the end of cat_load)
    if cardinality(v_new_models) + cardinality(v_colour_models) + cardinality(v_order_models) > 0 or n_fill > 0 then
      perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
      -- ord_5: the marks first, then the counts (each sets the design's rank and hidden flag from the other's columns, so
      -- the end is the same either way; in this order a new design is not hidden by the first and shown again by the
      -- second)
      perform cat_refresh_to_order(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      if cardinality(v_new_models) + cardinality(v_colour_models) > 0 then
        perform cat_refresh_stock(array(select distinct unnest(v_new_models || v_colour_models)));
      end if;
      -- the rebuilds drop their scratch tables "if exists": keep their notices out of the upload's answer
      k := current_setting('client_min_messages');
      perform set_config('client_min_messages', 'warning', true);
      -- the details the rows wrote reach the card (cat_attributes, and the names on the design) before the rebuilds;
      -- its scratch table lives to the end of the transaction, and its own facet rebuild is the one just below
      if n_fill > 0 then
        drop table if exists pg_temp._ov_new;
        v_tmp := coalesce(current_setting('cat.skip_v2', true), 'off');
        perform set_config('cat.skip_v2', 'on', true);
        perform cat_apply_overlay(array(select distinct unnest(v_fill_models)));   -- ord_5: the designs the rows filled
        perform set_config('cat.skip_v2', v_tmp, true);
      end if;
      -- the search text and v1 facets of the designs this apply changed (F2: not the whole catalogue)
      perform cat_rebuild_search(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets(array(select distinct unnest(v_order_models || v_new_models || v_colour_models)));
      perform cat_rebuild_facets_v2_safe();
      perform set_config('client_min_messages', k, true);
    end if;
    -- the designs of this file find their cards. Never a reason for a load to fail: what is left is taken by the next one
    v_fold_models := array(select distinct unnest(v_fold_models || v_order_models || v_new_models));
    if cardinality(v_fold_models) > 0 then
      begin
        select jsonb_object_agg(f.model_id, f.state) into v_before from cat_fold_members f where f.model_id = any(v_fold_models);
        v_take := cat_fold_take(v_fold_models);
      exception when others then v_fold_failed := true;
      end;
    end if;
  elsif n_create + n_order > 0 then
    select jsonb_object_agg(f.model_id, f.state) into v_before from cat_fold_members f;
    v_take := stk_fold_preview(p->'rows', v_plan, v_pdes, p_actor);
    v_fold_failed := v_take is null;
  end if;
  if v_take is not null then v_rowsa := stk_fold_rows(v_rowsa, v_take, v_before); end if;

  if not p_apply then drop table pg_temp._stk_pass1_memo; end if;
  return jsonb_build_object('applied', v_applied, 'file_name', v_file, 'rows', to_jsonb(v_rowsa),
    'summary', jsonb_build_object('rows', jsonb_array_length(p->'rows'), 'update', n_update, 'same', n_same, 'pending', n_pending, 'error', n_error,
                                   'create', n_create, 'repriced', n_reprice)
                 -- only when there is one, so the summary of a file without pieces in transit is the same as before
                 || case when n_transit > 0 then jsonb_build_object('in_transit', n_transit) else '{}'::jsonb end
                 || case when n_arrived > 0 then jsonb_build_object('arrived', n_arrived) else '{}'::jsonb end
                 || case when n_order > 0 then jsonb_build_object('to_order', n_order) else '{}'::jsonb end
                 || case when n_off > 0 then jsonb_build_object('off_order', n_off) else '{}'::jsonb end
                 || case when cardinality(v_new_models) > 0
                         then jsonb_build_object('new_designs', (select count(distinct m) from unnest(v_new_models) m)) else '{}'::jsonb end
                 || case when cardinality(v_new_brands) > 0
                         then jsonb_build_object('new_brands', (select count(distinct b) from unnest(v_new_brands) b)) else '{}'::jsonb end
                 || case when cardinality(v_new_colours) > 0
                         then jsonb_build_object('new_colours', (select count(distinct c) from unnest(v_new_colours) c)) else '{}'::jsonb end
                 -- designs that found a card, and those a person is asked about
                 || (select case when count(distinct z->>'model_id') filter (where z->'design'->>'result' = 'joins') > 0
                                 then jsonb_build_object('joins', count(distinct z->>'model_id') filter (where z->'design'->>'result' = 'joins')) else '{}'::jsonb end
                            || case when count(distinct z->>'model_id') filter (where z->'design'->>'result' = 'check') > 0
                                 then jsonb_build_object('to_check', count(distinct z->>'model_id') filter (where z->'design'->>'result' = 'check')) else '{}'::jsonb end
                            || case when v_fold_failed then '{"design_failed":true}'::jsonb else '{}'::jsonb end from unnest(v_rowsa) z),
    'waiting', (select count(*) from ops_upload_pending));
end $function$;
revoke execute on function public.stk_import(jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.stk_import(jsonb, text, boolean) to service_role;
