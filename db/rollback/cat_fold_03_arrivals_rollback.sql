-- Rollback of 20270107_cat_fold_03_arrivals: the four functions as they were, without the new ones. Deploy the stock
-- service and the page from before first. Cards and answers stay. Safe to run twice.
begin;
set local lock_timeout = '5s';
-- public.cat_fold_row(p_model text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_row(p_model text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- One reference of the Catalogue in the form cat_fold_suggest reads (an upload builds the same from a file's row).
  -- read_as: everything the rule reads but the price and the carat; when it changes, the reference is judged anew.
  select r || jsonb_build_object('read_as', concat_ws('|', ops_brand_key(r->>'brand'), r->>'article', r->>'retail_category', lower(btrim(r->>'name')), r->>'stone_keys', r->>'colours', r->>'strap')) from (
  select jsonb_build_object('model_id', m.model_id, 'brand', m.brand, 'article', m.article, 'retail_category', m.retail_category,
      'name', m.model_name, -- no stones on file next to a stone weight: the stones are not known
      'stone_keys', case when m.stone_keys = '{}' and exists (select 1 from cat_variants v join cat_attributes a using (variant_id)
                                 where v.model_id = m.model_id and a.key = 'total_stone_carat' and a.value ~ '[1-9]') then null else to_jsonb(m.stone_keys) end,
      'colours', coalesce((select jsonb_agg(distinct replace(upper(btrim(v.colour_code)), 'RG', 'PG'))   -- rose gold has two codes
                             from cat_variants v
                            where v.model_id = m.model_id and nullif(btrim(v.colour_code), '') is not null), '[]'::jsonb),
      'strap', (select min(lower(btrim(a.value))) from cat_variants v join cat_attributes a using (variant_id)
                 where v.model_id = m.model_id and a.key = 'strap_material_colour'),
      'carat', (select max(replace(a.value, ',', '.')::numeric) from cat_variants v join cat_attributes a using (variant_id)
                 where v.model_id = m.model_id and a.key = 'total_stone_carat' and a.value ~ '^\s*[0-9]+([.,][0-9]+)?\s*$'),
      'price', (select max(coalesce(v.price_uzs, v.order_price_uzs)) from cat_variants v where v.model_id = m.model_id)) r
    from cat_models m where m.model_id = p_model) z
$function$;
revoke execute on function public.cat_fold_row(text) from public, anon, authenticated;
grant execute on function public.cat_fold_row(text) to service_role;
-- public.stk_row_design(p_brand text, p_article text, r jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_row_design(p_brand text, p_article text, r jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_models text[]; v_model text; v_vars text[]; v_code text := stk_cell(r->'colibri'->>'Код цвета'); v_name text := stk_cell(r->'colibri'->>'Наименование цвета');
  norm constant text := '[^0-9A-ZА-Я]'; v_alias text[]; v_bkey text; v_akey text;
begin
  if p_brand is null or p_article is null then return jsonb_build_object('reason', 'no_design'); end if;
  v_bkey := ops_brand_key(p_brand); v_akey := regexp_replace(upper(p_article), norm, '', 'g');
  -- the designs Colibri still sends, if any has this reference; else the gone ones (a gone twin of a live design is
  -- never the match, and never makes the match unclear)
  select coalesce(array_agg(distinct x.model_id) filter (where x.gone_since is null), array_agg(distinct x.model_id)) into v_models from (
    select m.model_id, m.gone_since from cat_models m
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey
    union
    select a.model_id, m.gone_since from cat_article_alias a join cat_models m on m.model_id = a.model_id
     where ops_brand_key(m.brand) = v_bkey and regexp_replace(upper(a.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey) x;
  if v_models is null then return jsonb_build_object('reason', 'no_design'); end if;
  if array_length(v_models, 1) > 1 then return jsonb_build_object('reason', 'design_unclear'); end if;
  v_model := v_models[1];
  select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model;
  if v_vars is null then return jsonb_build_object('reason', 'colour_unclear'); end if;
  -- one colour with a colour code, and the row names another code: a new colour of the design (stk_new_colour)
  if array_length(v_vars, 1) = 1 and v_code is not null
     and exists (select 1 from cat_variants x where x.variant_id = v_vars[1] and nullif(btrim(x.colour_code), '') is not null
                   and upper(btrim(x.colour_code)) <> upper(btrim(v_code))) then
    return jsonb_build_object('reason', 'new_colour', 'model_id', v_model);
  end if;
  if array_length(v_vars, 1) > 1 and v_code is not null then
    select array_agg(variant_id) into v_vars from cat_variants where model_id = v_model and upper(btrim(colour_code)) = upper(v_code);
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 and v_name is not null then
    select array_agg(variant_id) into v_vars from cat_variants
     where model_id = v_model and lower(v_name) in (lower(btrim(colour_name_ru)), lower(btrim(colour_name_en)));
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then
    -- a reference that is itself the alias of one colour
    select array_agg(distinct a.variant_id) into v_alias from cat_article_alias a
     where a.model_id = v_model and a.variant_id is not null and regexp_replace(upper(a.article), norm, '', 'g') = v_akey;
    if coalesce(array_length(v_alias, 1), 0) = 1 then v_vars := v_alias; end if;
  end if;
  if coalesce(array_length(v_vars, 1), 0) <> 1 then return jsonb_build_object('reason', 'colour_unclear', 'model_id', v_model); end if;
  return jsonb_build_object('model_id', v_model, 'variant_id', v_vars[1]);
end $function$;
revoke execute on function public.stk_row_design(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.stk_row_design(text, text, jsonb) to service_role;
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
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
      elsif v_des->>'reason' = 'new_colour' then
        v_nc := stk_new_colour(v_des->>'model_id', r, false);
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
          v_nc := stk_new_colour(v_des->>'model_id', r, false);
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
      v_des := stk_row_design(v_brand, v_article, r);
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
        v_nc := stk_new_colour(v_des->>'model_id', r, false);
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
               m.article, m.model_id, v_des->>'variant_id', stk_cell(r->'colibri'->>'Размер'), v_status,
               stk_cell(r->'colibri'->>'Штрих Код'), v_price, stk_cell(x->>'shipment'), stk_cell(x->>'shipped_on')::date
          from cat_models m where m.model_id = v_des->>'model_id'
        returning piece_id into v_piece;
        insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
          values (v_piece, null, v_status, case when v_status = 'in_transit' then 'shipped' else 'arrived' end, 'manual', v_file, p_actor);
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
  end if;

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
                         then jsonb_build_object('new_colours', (select count(distinct c) from unnest(v_new_colours) c)) else '{}'::jsonb end,
    'waiting', (select count(*) from ops_upload_pending));
end $function$;
revoke execute on function public.stk_import(jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.stk_import(jsonb, text, boolean) to service_role;
-- public.cat_load(p jsonb, p_source text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_load(p jsonb, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '120s'
AS $function$
declare run_id bigint; c jsonb; v_variants_removed int; v_variants_kept int; v_ops jsonb;
begin
  -- A load and a sale must not wait on each other: the load takes the piece register first and for itself
  -- (reads go on), so anything changing a piece either finishes before the load starts or waits for it to end.
  lock table ops_pieces in exclusive mode;
  -- then the catalogue writers' lock (see cat_refresh_stock), so a cache rebuild started by a read finishes first
  -- and none starts while the load runs. This order matters: the register first, this second.
  perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
  perform set_config('cat.skip_v2', 'on', true);  -- one v2 rebuild at load end, not inside the mid-load overlay
  insert into cat_import_runs(source_file, source_built, notes)
    values (p_source, p->>'built', 'full load') returning id into run_id;

  create temp table _load_variant_ids on commit drop as
    select distinct e->>'variant_id' variant_id from jsonb_array_elements(p->'variants') e;

  delete from cat_links where true;
  delete from cat_attributes a where a.variant_id in (select variant_id from _load_variant_ids);
  delete from cat_pieces where true;
  delete from cat_expected_keys where true;

  -- the designs that were gone before this load, for the two counts at the end (newly hidden, back)
  create temp table _load_gone_before on commit drop as
    select model_id from cat_models where gone_since is not null;

  -- The designs Colibri no longer sends. The guards are the ones the load has always had: a design still shipping
  -- (cat_incoming), one a stock upload created or marked to order, and one we hold a piece of are never on this list.
  create temp table _load_models_gone on commit drop as
    select model_id from cat_models
     where model_id not in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
       and new_since is null   -- created by a stock upload (marked new or not), not in Colibri yet
       and not to_order        -- marked to order by a stock upload
       and model_id not in (select model_id from cat_incoming)
       and model_id not in (select x.model_id from ops_pieces x where x.model_id is not null and x.state not in ('sold', 'not_received'));   -- we hold a piece of it
  -- Hidden, never deleted: the row stays, and with it the colours, photos, error reports and brand-catalogue values
  -- that hang on it. The first load that misses the design dates it; later loads leave the date alone. Its stock
  -- figures go to zero here, as its colours' do further down; cat_refresh_stock() at the end counts the piece
  -- register and finds the same zero (a design with a held piece is never on the list).
  update cat_models m set gone_since = coalesce(m.gone_since, now()), in_stock = false, qty_stock = 0
   where m.model_id in (select model_id from _load_models_gone)
     and (m.gone_since is null or m.in_stock or m.qty_stock <> 0);
  -- A design that was gone and is not on the list now is back: Colibri sends it again (the insert below says so too),
  -- or one of the guards keeps it (marked to order, shipping, a piece held).
  update cat_models m set gone_since = null
   where m.gone_since is not null and m.model_id not in (select model_id from _load_models_gone);

  insert into cat_models
    select (r).* from (select jsonb_populate_record(null::cat_models,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now(), 'search_text', '', 'gone_since', null)) r   -- a design in the load is never gone, whatever the payload carries
      from jsonb_array_elements(p->'models') e) s
  on conflict (model_id) do update set
    article = excluded.article, brand = excluded.brand, brand_raw = excluded.brand_raw, category = excluded.category,
    retail_category = excluded.retail_category, subcategory = excluded.subcategory, collection = excluded.collection,
    model_name = excluded.model_name, gender = coalesce(excluded.gender, cat_models.gender), material = excluded.material,
    name_en = excluded.name_en, name_ru = excluded.name_ru, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, price_min_uzs = excluded.price_min_uzs, price_max_uzs = excluded.price_max_uzs,
    latest_arrival_year = excluded.latest_arrival_year, arrival_years = excluded.arrival_years,
    variant_count = excluded.variant_count, completeness = excluded.completeness,
    missing_crucial = excluded.missing_crucial, has_unconfirmed = excluded.has_unconfirmed,
    import_run = excluded.import_run, updated_at = excluded.updated_at,
    gone_since = null;   -- sent again: back in the Catalogue

  insert into cat_variants
    select (r).* from (select jsonb_populate_record(null::cat_variants,
      e || jsonb_build_object('import_run', run_id, 'updated_at', now())) r
      from jsonb_array_elements(p->'variants') e) s
  on conflict (variant_id) do update set
    model_id = excluded.model_id, colour_code = excluded.colour_code, colour_name_en = excluded.colour_name_en,
    colour_name_ru = excluded.colour_name_ru, material = excluded.material, in_stock = excluded.in_stock,
    qty_stock = excluded.qty_stock, qty_in = excluded.qty_in, qty_sold = excluded.qty_sold,
    price_uzs = excluded.price_uzs, arrival_years = excluded.arrival_years,
    description_ru = excluded.description_ru, description_en = excluded.description_en,
    found_online = excluded.found_online, confidence = excluded.confidence, sources = excluded.sources,
    conflicts = excluded.conflicts, notes = excluded.notes, sort_order = excluded.sort_order,
    import_run = excluded.import_run, updated_at = excluded.updated_at, qty_transit = excluded.qty_transit;

  insert into cat_pieces(serial, variant_id, size, price_uzs, import_run, barcode)
    select x.serial, x.variant_id, x.size, x.price_uzs, run_id, nullif(btrim(x.barcode), '')
    from jsonb_to_recordset(p->'pieces') as x(serial text, variant_id text, size text, price_uzs bigint, barcode text);

  -- variants Colibri no longer sends: removed if nothing points at them, else kept and out of stock.
  -- The colours of a gone design are always kept (last line), so what hangs on a colour stays with it.
  delete from cat_variants v
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_pieces x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_reports x where x.variant_id = v.variant_id)
     and not exists (select 1 from cat_overlay x where x.variant_id = v.variant_id)
     and not exists (select 1 from ops_pieces x where x.variant_id = v.variant_id and x.state not in ('sold', 'not_received'))   -- we hold a piece in it
     and not v.to_order   -- a colour marked to order
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.new_since is not null)   -- a colour of a design the upload created
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null);   -- a colour of a gone design: hidden with it, not removed
  get diagnostics v_variants_removed = row_count;
  update cat_variants v set in_stock = false, qty_stock = 0
   where v.variant_id not in (select variant_id from _load_variant_ids)
     and not exists (select 1 from cat_incoming x where x.variant_id = v.variant_id)
     and (v.in_stock or v.qty_stock <> 0);
  -- colours of designs still in the Catalogue that the load did not bring (a gone design's colours are not counted)
  v_variants_kept := (select count(*) from cat_variants v where v.variant_id not in (select variant_id from _load_variant_ids)
                        and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null));

  insert into cat_attributes(variant_id, key, value, value_num, flag, import_run)
    select x.variant_id, x.key, x.value, x.value_num, x.flag, run_id
    from jsonb_to_recordset(p->'attributes') as x(variant_id text, key text, value text, value_num numeric, flag text);
  insert into cat_links select * from jsonb_populate_recordset(null::cat_links, p->'links');
  insert into cat_expected_keys select * from jsonb_populate_recordset(null::cat_expected_keys, p->'expected');
  perform cat_merge_sizes();       -- one model per design: size-coded references fold into it
  -- The fold can choose a gone design as the one that stays (it is the one named in an alias, or the one with photos)
  -- and fold into it a reference this load brought. Colibri then does send that design, under another size: not gone.
  update cat_models m set gone_since = null
   where m.gone_since is not null
     and exists (select 1 from cat_article_alias a
                  where a.model_id = m.model_id
                    and a.article in (select e->>'model_id' from jsonb_array_elements(p->'models') e)
                    and not exists (select 1 from cat_models x where x.model_id = a.article));
  perform cat_apply_incoming();    -- pieces shipped but not in Colibri yet: "in transit"
  perform cat_apply_overlay();     -- brand-catalogue values (brand wins) survive every reload
  perform cat_link_purchase_history();   -- the purchase history's Catalogue link follows the new catalogue (its two link columns only)
  v_ops := ops_sync_pieces(run_id);  -- the piece register takes in what this load brings
  -- Both refreshes below end with cat_refresh_hidden for every design, so "hidden" follows gone_since before the
  -- search text, the facets, the v2 filter cache and cat_reference() are rebuilt: a gone design is out of all of
  -- them in this same load, and one that came back is in.
  perform cat_refresh_to_order(null);   -- the designs' to-order columns from their colours (a size fold moves marks)
  perform cat_refresh_stock();       -- counts, prices and sizes are the register's, never the load's own
  perform cat_rebuild_search();
  perform cat_rebuild_facets();
  perform cat_rebuild_facets_v2_safe();   -- keep the v2 filter cache in step with this load
  update cat_facet_revision set dirty = false where singleton;
  -- 'models' and 'variants' count what is in the Catalogue as the load leaves it, as they always did: a gone design
  -- and its colours used to be deleted before the count, now they are left out of it. 'models_gone' is how many
  -- designs are gone in all; 'models_hidden' the ones this load hid, 'models_back' the ones it brought back.
  -- 'models_removed' and 'photos_unlinked' keep their places for whoever reads them: a load removes no design and
  -- no photo any more, so both are 0.
  c := jsonb_build_object(
    'models', (select count(*) from cat_models where gone_since is null),
    'variants', (select count(*) from cat_variants v
                  where not exists (select 1 from cat_models x where x.model_id = v.model_id and x.gone_since is not null)),
    'pieces', (select count(*) from cat_pieces), 'attributes', (select count(*) from cat_attributes),
    'links', (select count(*) from cat_links), 'expected', (select count(*) from cat_expected_keys),
    'overlay', (select count(*) from cat_overlay),
    'in_transit', (select coalesce(sum(qty_transit),0) from cat_variants),
    'models_removed', 0, 'photos_unlinked', 0,
    'models_hidden', (select count(*) from cat_models where gone_since is not null
                       and model_id not in (select model_id from _load_gone_before)),
    'models_back', (select count(*) from cat_models where gone_since is null
                     and model_id in (select model_id from _load_gone_before)),
    'models_gone', (select count(*) from cat_models where gone_since is not null),
    'variants_removed', v_variants_removed, 'variants_kept_not_in_load', v_variants_kept,
    'ops', v_ops);
  update cat_import_runs set counts = c where id = run_id;
  drop table _load_variant_ids;
  drop table _load_models_gone;
  drop table _load_gone_before;
  return c || jsonb_build_object('run', run_id);
end $function$;
revoke execute on function public.cat_load(jsonb, text) from public, anon, authenticated;
grant execute on function public.cat_load(jsonb, text) to service_role;
drop function if exists public.cat_fold_take(text[]);
drop function if exists public.stk_fold_rows(jsonb[], jsonb, jsonb);
drop function if exists public.stk_fold_preview(jsonb, text[], jsonb[], text);
drop function if exists public.stk_design_list();
drop function if exists public.stk_design_decide(text, text, text, bigint, text);
commit;
notify pgrst, 'reload schema';
