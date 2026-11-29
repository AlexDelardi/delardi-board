-- Stock upload, release 1, step 6: the final review's fixes. The upload and the Colibri load no longer collide.
--   * ops_pieces.from_upload: the piece was created by a stock upload (stk_import). Backfilled from each piece's first
--     event (no from_state, ref_kind 'manual', reason 'arrived' or 'shipped': only the upload writes that).
--   * ops_pieces.temp_serial: the temporary number (T-000123) a piece uploaded without its serial was created with.
--     Set at creation and never cleared, not even when the piece arrives with its real serial. Backfilled from the
--     pieces still serial_pending, and from the serial changes of those that already arrived.
--   1. ops_sync_pieces (from 20261128_reg_4_colibri_diffs.sql), the sync a Colibri load runs:
--      1a (new, after step 1) a serial Colibri has in stock that no piece of ours has ever carried, of the brand
--         (brand key), colour and size (both empty counts as equal) of a piece the upload left in transit without its
--         serial: that piece takes the serial and arrives (oldest first: created_at, piece_id), with its first price
--         and barcode from the load, instead of step 4 creating a second piece. The answer gains 'serial_completed'
--         when not 0, and these arrivals count in 'arrived'.
--      1c step 1 (a piece in transit with its serial, now in stock): arrived_on is set (Tashkent date) when empty.
--      1b steps 5 (missing_from_export), 6 (dropped_from_incoming) and 7 (overdue_in_transit) leave out a piece the
--         upload created that Colibri has never listed (from_upload and no last_seen_run). Once Colibri has listed
--         it, the piece is reviewed as any other.
--   2. stk_import: the serial-less rows of a group are matched against every piece created with a temporary number
--      for that brand, shipment, colour and size, whatever its state or serial now (not_received aside), so a file
--      loaded again after some of its pieces arrived (by hand, by the sync or by an upload row) creates nothing.
--   3. stk_row_design (from 20261129_reg_5_import_create.sql): a design with one colour that has a colour code, and a
--      row naming another code: reason 'new_colour'. stk_import then creates the colour (stk_new_colour, built as
--      stk_new_design builds one); the preview row says new_colour: true and the summary gains 'new_colours' (only
--      when not 0). A one-colour design without a colour code, or a row without one, behaves as before.
--   4. cat_load (from upl_2): a design the upload created is kept while new_since is set, not only while it is marked
--      new, so "Details complete" no longer lets the next load delete it.
--   5. A temporary number is never a real serial: ops_arrive_piece refuses one ('serial needed'); an upload row
--      carrying a piece's temporary number or anything shaped T-000000 is an error 'temp_serial'; the Stock export
--      leaves the Serial cell empty for a piece still without its serial.
--   6. stk_import's apply takes the advisory lock hashtext('stk_import') before pass 1, so two applies cannot both
--      create the same serial-less pieces. ops_arrive_piece turns a unique violation on the serial into 'serial already
--      on file'. The shipment is compared folded (stk_fold_word: case, outer spaces, inner runs of spaces) in the
--      serial-less grouping, the held count and the arrival claim.
--   stk_import from 20261204_upl_3_arrive.sql, in full; pass 2 also takes a 'create' row's design from pass 1's plan.

-- 0. The two columns.
alter table public.ops_pieces add column from_upload boolean not null default false,
                              add column temp_serial text;
comment on column public.ops_pieces.from_upload is 'Created by a stock upload (stk_import), not by a Colibri load.';
comment on column public.ops_pieces.temp_serial is 'The temporary number (T-…) the piece was created with when uploaded without its serial. Never cleared.';
create index ops_pieces_temp_serial on public.ops_pieces (upper(btrim(temp_serial))) where temp_serial is not null;

update public.ops_pieces o set from_upload = true
 where exists (select 1 from public.ops_piece_events e
                where e.piece_id = o.piece_id and e.from_state is null and e.ref_kind = 'manual' and e.reason in ('arrived', 'shipped')
                  and e.event_id = (select min(e2.event_id) from public.ops_piece_events e2 where e2.piece_id = o.piece_id));
update public.ops_pieces set temp_serial = serial where serial_pending and temp_serial is null;
update public.ops_pieces o set temp_serial = c.old_value
  from (select distinct on (piece_id) piece_id, old_value from public.ops_piece_changes
         where field = 'serial' and old_value ~ '^T-\d{6}$' order by piece_id, at, change_id) c
 where c.piece_id = o.piece_id and o.temp_serial is null;

-- 3. A new colour of a one-colour design.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_row_design(text,text,jsonb)'::regprocedure);
  n := replace(d, '  if v_vars is null then return jsonb_build_object(''reason'', ''colour_unclear''); end if;
', '  if v_vars is null then return jsonb_build_object(''reason'', ''colour_unclear''); end if;
  -- one colour with a colour code, and the row names another code: a new colour of the design (stk_new_colour)
  if array_length(v_vars, 1) = 1 and v_code is not null
     and exists (select 1 from cat_variants x where x.variant_id = v_vars[1] and nullif(btrim(x.colour_code), '''') is not null
                   and upper(btrim(x.colour_code)) <> upper(btrim(v_code))) then
    return jsonb_build_object(''reason'', ''new_colour'', ''model_id'', v_model);
  end if;
');
  if n = d or position('''new_colour''' in n) = 0 then raise exception 'upl_6: stk_row_design not patched as expected'; end if;
  execute n;
end $do$;

-- The colour a row creates on a design we have: {model_id, variant_id, new_colour: true}, or {errors:[…]}. With p_apply
-- it inserts the colour (once). Built as stk_new_design builds one: variant id model_id-CODE, colour code and name from
-- the row, sources {upload}, confidence low. Called by stk_import for a row stk_row_design says is a new colour.
create function public.stk_new_colour(p_model text, r jsonb, p_apply boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
  v_cname text := stk_cell(r->'colibri'->>'Наименование цвета');
  v_variant text; v record;
begin
  if p_model is null or v_code is null or not exists (select 1 from cat_models where model_id = p_model) then
    return '{"errors":[{"code":"colour_unclear"}]}'::jsonb;
  end if;
  v_variant := p_model || '-' || stk_id_safe(v_code);
  select * into v from cat_variants where variant_id = v_variant;
  if found then
    -- this file's earlier row created it; any other variant with that id is not ours to attach to
    if v.model_id <> p_model or upper(btrim(coalesce(v.colour_code, ''))) <> v_code then
      return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
    end if;
  elsif p_apply then
    insert into cat_variants(variant_id, model_id, colour_code, colour_name_ru, in_stock, sources, confidence, sort_order)
      values (v_variant, p_model, v_code, v_cname, false, '{upload}', 'low',
              coalesce((select max(sort_order) from cat_variants where model_id = p_model), 0) + 1);
    update cat_models set variant_count = (select count(*) from cat_variants where model_id = p_model), updated_at = now()
     where model_id = p_model;
  end if;
  return jsonb_build_object('model_id', p_model, 'variant_id', v_variant, 'new_colour', true);
end $$;
revoke execute on function public.stk_new_colour(text, jsonb, boolean) from public, anon, authenticated;

-- 2, 3, 5, 6: the upload.
CREATE OR REPLACE FUNCTION public.stk_import(p jsonb, p_actor text, p_apply boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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

  -- pass 1: check every row (pass 2 applies only when none is in error); v_plan keeps each row's outcome for pass 2,
  -- v_pdes the design a row that creates a piece was found to have
  for r in select * from jsonb_array_elements(p->'rows') loop
    x := coalesce(r->'extra', '{}'::jsonb);
    v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер'); v_article := stk_cell(r->'colibri'->>'Артикул');
    v_shipment := stk_cell(x->>'shipment'); v_shipf := stk_fold_word(v_shipment); v_size := stk_cell(r->'colibri'->>'Размер');
    v_err := '[]'::jsonb; v_res := null; v_piece := null; v_status := null; v_arrive := false; v_rowdes := null;
    if v_brand is null then v_err := v_err || '[{"code":"no_brand"}]'::jsonb; end if;
    begin v_status := stk_row_status(r);
    exception when raise_exception then v_err := v_err || jsonb_build_array(jsonb_build_object('code', sqlerrm));
    end;
    if v_serial is null then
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
    if v_serial is not null and (upper(v_serial) ~ '^T-\d{6}$'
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
      v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'error', 'errors', v_err));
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
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'shipment', v_shipment));
      else
        n_create := n_create + 1; n_transit := n_transit + 1;
        v_kind := case when v_nd is not null then 'new' when v_nc is not null then 'colour' else 'create' end;
        v_plan := v_plan || v_kind; v_rowdes := v_des;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end
                    || case when v_nc is not null then '{"new_colour":true}'::jsonb else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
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
          v_new_models := v_new_models || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        if v_nc is not null then v_new_colours := v_new_colours || (v_nc->>'variant_id'); v_colour_models := v_colour_models || (v_nc->>'model_id'); end if;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', false) || v_newrow);
      else
        n_pending := n_pending + 1;
        v_plan := v_plan || 'pending'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'pending', 'reason', v_des->>'reason'));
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
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same', 'piece_id', v_piece, 'warnings', v_res->'warnings'));
      else
        n_update := n_update + 1;
        -- an arrival names its piece: pass 2 finds a piece without its serial by this, not by the row's serial
        v_plan := v_plan || case when v_arrive then 'arrive:' || v_piece::text else 'update' end;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'update', 'piece_id', v_piece)
                                              || v_res || case when v_pc is not null then jsonb_build_object('price', v_pc) else '{}'::jsonb end
                                              || case when v_arrive then '{"arrives":true}'::jsonb else '{}'::jsonb end);
      end if;
    end if;
    v_pdes := array_append(v_pdes, v_rowdes);
  end loop;

  -- pass 2
  if p_apply then
    if n_error > 0 then raise exception 'The file has % row(s) with errors. Nothing was loaded: fix them and upload again.', n_error; end if;
    for r, v_i in select e.value, e.ord from jsonb_array_elements(p->'rows') with ordinality e(value, ord) loop
      x := coalesce(r->'extra', '{}'::jsonb);
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер');
      v_status := stk_row_status(r); v_piece := null;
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
      else
        insert into ops_upload_pending(brand_key, serial_key, brand, serial, row, file_name, actor)
          values (ops_brand_key(v_brand), upper(v_serial), v_brand, v_serial, r, v_file, p_actor)
        on conflict (brand_key, serial_key) do update set row = excluded.row, file_name = excluded.file_name, actor = excluded.actor, created_at = now(),
          brand = excluded.brand, serial = excluded.serial;
      end if;
    end loop;
    v_applied := true;
    v_from_pending := stk_apply_pending();
    -- new designs and colours: found by search and filters at once, with their counts (as at the end of cat_load)
    if cardinality(v_new_models) + cardinality(v_colour_models) > 0 then
      perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
      perform cat_refresh_stock(array(select distinct unnest(v_new_models || v_colour_models)));
      -- the rebuilds drop their scratch tables "if exists": keep their notices out of the upload's answer
      k := current_setting('client_min_messages');
      perform set_config('client_min_messages', 'warning', true);
      perform cat_rebuild_search();
      perform cat_rebuild_facets();
      perform cat_rebuild_facets_v2_safe();
      perform set_config('client_min_messages', k, true);
    end if;
  end if;

  return jsonb_build_object('applied', v_applied, 'file_name', v_file, 'rows', v_rows,
    'summary', jsonb_build_object('rows', jsonb_array_length(p->'rows'), 'update', n_update, 'same', n_same, 'pending', n_pending, 'error', n_error,
                                   'create', n_create, 'repriced', n_reprice)
                 -- only when there is one, so the summary of a file without pieces in transit is the same as before
                 || case when n_transit > 0 then jsonb_build_object('in_transit', n_transit) else '{}'::jsonb end
                 || case when n_arrived > 0 then jsonb_build_object('arrived', n_arrived) else '{}'::jsonb end
                 || case when cardinality(v_new_models) > 0
                         then jsonb_build_object('new_designs', (select count(distinct m) from unnest(v_new_models) m)) else '{}'::jsonb end
                 || case when cardinality(v_new_brands) > 0
                         then jsonb_build_object('new_brands', (select count(distinct b) from unnest(v_new_brands) b)) else '{}'::jsonb end
                 || case when cardinality(v_new_colours) > 0
                         then jsonb_build_object('new_colours', (select count(distinct c) from unnest(v_new_colours) c)) else '{}'::jsonb end,
    'waiting', (select count(*) from ops_upload_pending));
end $function$;
revoke execute on function public.stk_import(jsonb, text, boolean) from public, anon, authenticated;

-- 5, 6: the arrival refuses a temporary number, and says plainly when the serial was taken under its feet.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ops_arrive_piece(uuid,text,text,text,text)'::regprocedure);
  n := replace(d, '  if o.state <> ''in_transit'' then raise exception ''The piece is not in transit.''; end if;
', '  if o.state <> ''in_transit'' then raise exception ''The piece is not in transit.''; end if;
  -- a temporary number (the piece''s own, or shaped like one) is not the serial the piece needs
  if v_serial is not null and (upper(v_serial) ~ ''^T-\d{6}$'' or upper(v_serial) = upper(btrim(coalesce(o.temp_serial, '''')))) then
    raise exception ''serial needed'';
  end if;
');
  n := replace(n, '    update ops_pieces set serial = v_serial, serial_pending = false, updated_at = now() where piece_id = p_piece;
', '    begin
      update ops_pieces set serial = v_serial, serial_pending = false, updated_at = now() where piece_id = p_piece;
    exception when unique_violation then raise exception ''serial already on file'';
    end;
');
  if position('''^T-\d{6}$''' in n) = 0 or position('when unique_violation' in n) = 0 then
    raise exception 'upl_6: ops_arrive_piece not patched as expected';
  end if;
  execute n;
end $do$;

-- 1: the Colibri sync and the upload's pieces.
do $do$
declare d text; n text; c text;
begin
  d := pg_get_functiondef('public.ops_sync_pieces(bigint)'::regprocedure);
  n := d;
  -- the count of 1a
  c := n; n := replace(n, '  v_ours int := 0; v_diffs int := 0;', '  v_ours int := 0; v_diffs int := 0; v_completed int := 0;');
  if n = c then raise exception 'upl_6: ops_sync_pieces declare not patched'; end if;
  -- 1c. step 1 dates the arrival
  c := n; n := replace(n, '    update ops_pieces o set state = ''in_stock'', state_since = now(), updated_at = now(),
', '    update ops_pieces o set state = ''in_stock'', state_since = now(), updated_at = now(),
                            arrived_on = coalesce(o.arrived_on, (now() at time zone ''Asia/Tashkent'')::date),
');
  if n = c then raise exception 'upl_6: ops_sync_pieces step 1 not patched'; end if;
  -- 1a. a serial Colibri brings in stock completes a piece the upload left without its serial
  c := n; n := replace(n, '  -- 2. every live piece in this load is marked as seen.', '  -- 1a. a serial Colibri has in stock that no piece of ours has ever carried, of the brand, colour and size of a piece
  --     the stock upload left in transit without its serial: that piece takes the serial and arrives (the oldest
  --     first), with its first price and barcode from the load, instead of step 4 creating a second piece. A serial
  --     that comes through the in-transit list completes the piece the same way but leaves it in transit
  create temp table ops_sync_complete on commit drop as
  with l as (
    select l.serial, l.price_uzs, l.barcode, l.src, ops_brand_key(l.brand) bk, l.variant_id, nullif(btrim(l.size), '''') sz,
           row_number() over (partition by ops_brand_key(l.brand), l.variant_id, nullif(btrim(l.size), '''') order by (l.src <> ''in_stock''), l.k) rn
      from ops_sync_load l
     where not exists (select 1 from ops_pieces x where upper(btrim(x.serial)) = l.k and ops_brand_key(x.brand) = ops_brand_key(l.brand))
  ), w as (
    select o.piece_id, o.serial old_serial, o.price_uzs old_price, ops_brand_key(o.brand) bk, o.variant_id, nullif(btrim(o.size), '''') sz,
           row_number() over (partition by ops_brand_key(o.brand), o.variant_id, nullif(btrim(o.size), '''') order by o.created_at, o.piece_id) rn
      from ops_pieces o
     where o.serial_pending and o.state = ''in_transit''
  )
  select w.piece_id, w.old_serial, w.old_price, l.serial, l.price_uzs, l.barcode, l.src
    from w join l on l.bk = w.bk and l.variant_id = w.variant_id and l.sz is not distinct from w.sz and l.rn = w.rn;
  update ops_pieces o set serial = c.serial, serial_pending = false,
         state = case when c.src = ''in_stock'' then ''in_stock'' else o.state end,
         state_since = case when c.src = ''in_stock'' then now() else o.state_since end,
         arrived_on = case when c.src = ''in_stock'' then coalesce(o.arrived_on, (now() at time zone ''Asia/Tashkent'')::date) else o.arrived_on end,
         price_uzs = coalesce(o.price_uzs, c.price_uzs), barcode = coalesce(o.barcode, c.barcode), updated_at = now()
    from ops_sync_complete c
   where o.piece_id = c.piece_id;
  get diagnostics v_completed = row_count;
  insert into ops_piece_changes(piece_id, field, old_value, new_value, source, actor)
  select piece_id, ''serial'', old_serial, serial, ''colibri_first_load'', ''catalogue load'' from ops_sync_complete
  union all
  select piece_id, ''price'', null, price_uzs::text, ''colibri_first_load'', ''catalogue load'' from ops_sync_complete
   where old_price is null and price_uzs is not null;
  insert into ops_piece_events(piece_id, from_state, to_state, reason, ref_kind, ref_id, actor)
  select piece_id, ''in_transit'', ''in_stock'', ''arrived'', ''cat_run'', p_run::text, ''catalogue load'' from ops_sync_complete where src = ''in_stock'';
  v_arrived := v_arrived + (select count(*) from ops_sync_complete where src = ''in_stock'');
  drop table ops_sync_complete;

  -- 2. every live piece in this load is marked as seen.');
  if n = c then raise exception 'upl_6: ops_sync_pieces step 1a not added'; end if;
  -- 1b. a piece the upload created that Colibri has never listed is not reviewed for being absent from its lists
  c := n; n := replace(n, '   where o.state in (''in_stock'', ''reserved'', ''booked_out'', ''damaged'')
', '   where o.state in (''in_stock'', ''reserved'', ''booked_out'', ''damaged'')
     and not (o.from_upload and o.last_seen_run is null)
');
  if n = c then raise exception 'upl_6: ops_sync_pieces step 5 not patched'; end if;
  c := n; n := replace(n, '  select o.piece_id, ''dropped_from_incoming'', p_run
    from ops_pieces o
   where o.state = ''in_transit''
', '  select o.piece_id, ''dropped_from_incoming'', p_run
    from ops_pieces o
   where o.state = ''in_transit''
     and not (o.from_upload and o.last_seen_run is null)
');
  if n = c then raise exception 'upl_6: ops_sync_pieces step 6 not patched'; end if;
  c := n; n := replace(n, '     and coalesce(o.shipped_on, o.first_seen_at::date) < current_date - 60
', '     and coalesce(o.shipped_on, o.first_seen_at::date) < current_date - 60
     and not (o.from_upload and o.last_seen_run is null)
');
  if n = c then raise exception 'upl_6: ops_sync_pieces step 7 not patched'; end if;
  c := n; n := replace(n, '''sold_by_us_in_load'', v_ours, ''differences'', v_diffs);',
                          '''sold_by_us_in_load'', v_ours, ''differences'', v_diffs)
         || case when v_completed > 0 then jsonb_build_object(''serial_completed'', v_completed) else ''{}''::jsonb end;');
  if n = c then raise exception 'upl_6: ops_sync_pieces answer not patched'; end if;
  execute n;
end $do$;

-- 4: the Catalogue load keeps an upload's design after "Details complete".
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_load(jsonb,text)'::regprocedure);
  n := replace(d, '       and not is_new   -- created by a stock upload, not in Colibri yet',
                  '       and new_since is null   -- created by a stock upload (marked new or not), not in Colibri yet');
  n := replace(n, 'and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.is_new);',
                  'and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.new_since is not null);');
  if n ~ 'not is_new' or n ~ 'x\.is_new\)' or position('and new_since is null' in n) = 0 or position('x.new_since is not null)' in n) = 0 then
    raise exception 'upl_6: cat_load not patched as expected';
  end if;
  execute n;
end $do$;

-- 5: the Stock export leaves the Serial cell empty for a piece still without its serial.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_export(jsonb)'::regprocedure);
  n := replace(d, 'from (select stk_row_json(b) j, row_number() over (order by',
                  'from (select (select case when coalesce((s.j->>''serial_pending'')::boolean, false) then s.j || ''{"serial":null}''::jsonb else s.j end
                                  from (select stk_row_json(b) j) s) j, row_number() over (order by');
  if n = d or position('''{"serial":null}''' in n) = 0 then raise exception 'upl_6: stk_export not patched as expected'; end if;
  execute n;
end $do$;

-- 7: ids the Catalogue can open. The Catalogue's API refuses a design id with a space, a quote or a backslash, so a
--    reference typed as "ZZ SP 1" would give a design that lists but cannot be opened. The id (not the reference,
--    which is kept as typed) gets a hyphen for each run of spaces and loses quotes and backslashes; the colour part
--    of a colour's id likewise.
create or replace function public.stk_id_safe(p text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select nullif(regexp_replace(regexp_replace(btrim(coalesce(p, '')), '\s+', '-', 'g'), '["''\\]', '', 'g'), '')
$$;
revoke all on function public.stk_id_safe(text) from public, anon, authenticated;

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stk_new_design(text,text,jsonb,text,boolean)'::regprocedure);
  n := replace(d, 'v_model := v_ref;', 'v_model := coalesce(stk_id_safe(v_ref), v_ref);');
  n := replace(n, 'v_model := v_ref || ''~'' || v_bkey;', 'v_model := coalesce(stk_id_safe(v_ref), v_ref) || ''~'' || v_bkey;');
  n := replace(n, 'then d.model_id || ''-'' || v_code else d.model_id end', 'then d.model_id || ''-'' || stk_id_safe(v_code) else d.model_id end');
  if (length(n) - length(replace(n, 'stk_id_safe(', ''))) / length('stk_id_safe(') <> 3 then
    raise exception 'upl_6: stk_new_design ids not patched as expected';
  end if;
  execute n;
end $do$;
