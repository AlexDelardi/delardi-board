-- Stock upload, release 1, step 2: the upload creates a design the Catalogue does not have, marked new.
--   * A row whose brand and reference match no design (stk_row_design: no_design) creates the design and its colour
--     from the file (stk_new_design): brand, reference, colour code and name, category, model name, collection. The
--     design is marked new (cat_models.is_new, new_since, new_by) until someone with the catalogue right clears it
--     (cat_clear_new).
--   * Category (extra.category, "Категория") is required to create a design. Words, English or Russian, any case:
--     ring/кольцо, necklace/колье/подвеска/pendant, earrings/серьги, bracelet/браслет, cufflinks/запонки, watch/часы,
--     strap/ремешок, clasp/застёжка/застежка. Missing: design_needs_category; another word: bad_category. The cell is
--     still stored as a free-text detail of the piece (stk_import_row), as before; a word not listed here is only a
--     problem when the row has to create a design.
--   * A row without a serial (in transit) cannot wait for Colibri, so these are errors. A row with a serial still
--     waits (pending) when it cannot create the design: without a category with reason no_design, exactly as before,
--     so old files load as they did; otherwise with the code as its reason (bad_category, …).
--   * Brand: the Catalogue's spelling when the brand key matches (ops_brand_key: case, spaces, punctuation); else one
--     this file already brought; else as typed, trimmed, single spaces, and the preview says new_brand.
--   * model_id is the reference as typed; when another design already has that id it is reference~brandkey, so a
--     design of another brand is never overwritten or attached to. variant_id is model_id-COLOURCODE, or model_id
--     when the row has no colour code. Variant sources {upload}, confidence low.
--   * Rows of one file for the same new design (same brand key, same reference letters and digits) are one design:
--     the file's new designs are kept in a temp table for the call, so the preview and the apply agree.
--   * After the apply, when designs were created: search and filter caches are rebuilt and their counts refreshed.
--   stk_import from 20261204_upl_1_status.sql: create rows gain new_design (and new_brand on a new design); pass 2
--   follows the plan of pass 1 (create / new / pending); the summary gains new_designs and new_brands (distinct),
--   present only when not 0.
--   ops_has_right gains 'manage_catalogue' (can_view_catalogue and can_manage_catalogue, as hub-api reads it).

alter table public.cat_models add column is_new boolean not null default false,
                              add column new_since timestamptz,
                              add column new_by text;
comment on column public.cat_models.is_new is 'Created by a stock upload: shown as "New — details incomplete" until someone with the catalogue right clears it.';
comment on column public.cat_models.new_since is 'When the stock upload created the design.';
comment on column public.cat_models.new_by is 'Who uploaded the file that created the design.';

-- cat_load inserts whole records built by jsonb_populate_record, which gives null (not the default) to a column its
-- rows do not carry: a design loaded from Colibri is not new.
create function public.cat_models_is_new_default() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.is_new := coalesce(new.is_new, false);
  return new;
end $$;
revoke execute on function public.cat_models_is_new_default() from public, anon, authenticated;
create trigger cat_models_is_new_default before insert on public.cat_models
  for each row execute function public.cat_models_is_new_default();

create or replace function public.ops_has_right(p_actor text, p_right text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select case p_right when 'manage_stock' then u.can_manage_stock
                        when 'view_stock' then u.can_view_stock
                        when 'view_cost' then u.can_view_cost
                        when 'view_performance' then u.can_view_performance
                        when 'manage_catalogue' then u.can_view_catalogue and u.can_manage_catalogue
                        else false end
      from board_users u
     where u.name = p_actor and u.active
     limit 1), false);
$$;
revoke execute on function public.ops_has_right(text, text) from public, anon, authenticated;

-- A word of the file for matching: trimmed, single spaces, lower case, Cyrillic too. Null when blank or TBD.
-- Cyrillic capitals are lowered letter by letter with replace(), as in stk_row_status: lower() leaves them as they are
-- under the C collation, and in a SQL_ASCII database (the local test one) translate() works on bytes.
create function public.stk_fold_word(p text) returns text
language plpgsql immutable security definer set search_path = public, pg_temp as $$
declare v text := lower(stk_cell(p));
  up constant text[] := '{А,Б,В,Г,Д,Е,Ё,Ж,З,И,Й,К,Л,М,Н,О,П,Р,С,Т,У,Ф,Х,Ц,Ч,Ш,Щ,Ъ,Ы,Ь,Э,Ю,Я}'; lo constant text[] := '{а,б,в,г,д,е,ё,ж,з,и,й,к,л,м,н,о,п,р,с,т,у,ф,х,ц,ч,ш,щ,ъ,ы,ь,э,ю,я}';
begin
  if v is null then return null; end if;
  for i in 1 .. array_length(up, 1) loop v := replace(v, up[i], lo[i]); end loop;
  return regexp_replace(v, '\s+', ' ', 'g');
end $$;
revoke execute on function public.stk_fold_word(text) from public, anon, authenticated;

-- The design a row creates: {model_id, variant_id, new_brand}, or {errors:[…]}. With p_apply it inserts the design
-- and its colour (each once). Rows of one stk_import call for the same brand and reference get the same design: the
-- call's new designs are in _stk_new_designs / _stk_new_variants (temp, cleared by stk_import at its start).
-- Called by stk_import only for a row whose design stk_row_design cannot find (no_design).
create function public.stk_new_design(p_brand text, p_article text, r jsonb, p_actor text, p_apply boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_bkey text := ops_brand_key(p_brand);
  v_akey text := regexp_replace(upper(btrim(p_article)), '[^0-9A-ZА-Я]', '', 'g');
  v_ref text := btrim(p_article);
  v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
  v_cname text := stk_cell(r->'colibri'->>'Наименование цвета');
  v_word text; v_retail text; v_brand text; v_new_brand boolean; v_model text; v_variant text; d record;
begin
  if p_brand is null or btrim(p_brand) = '' or p_article is null or btrim(p_article) = '' then
    return '{"errors":[{"code":"no_design"}]}'::jsonb;
  end if;
  if to_regclass('pg_temp._stk_new_designs') is null then
    create temp table _stk_new_designs(model_id text primary key, brand_key text not null, article_key text not null, article text not null,
      brand text not null, new_brand boolean not null, category text not null, retail_category text not null, model_name text, collection text,
      unique (brand_key, article_key)) on commit drop;
    create temp table _stk_new_variants(variant_id text primary key, model_id text not null, colour_code text, colour_name_ru text) on commit drop;
  end if;

  select * into d from _stk_new_designs n where n.brand_key = v_bkey and n.article_key = v_akey;
  if not found then
    -- a design of this brand and reference that exists after all is not created twice
    if exists (select 1 from cat_models m where ops_brand_key(m.brand) = v_bkey
                 and regexp_replace(upper(m.article), '[^0-9A-ZА-Я]', '', 'g') = v_akey) then
      return '{"errors":[{"code":"design_exists"}]}'::jsonb;
    end if;
    v_word := stk_fold_word(r->'extra'->>'category');
    if v_word is null then return '{"errors":[{"code":"design_needs_category"}]}'::jsonb; end if;
    v_retail := case
      when v_word in ('ring', 'кольцо') then 'ring'
      when v_word in ('necklace', 'колье', 'подвеска', 'pendant') then 'necklace'
      when v_word in ('earrings', 'серьги') then 'earrings'
      when v_word in ('bracelet', 'браслет') then 'bracelet'
      when v_word in ('cufflinks', 'запонки') then 'cufflinks'
      when v_word in ('watch', 'часы') then 'watch'
      when v_word in ('strap', 'ремешок') then 'strap'
      when v_word in ('clasp', 'застёжка', 'застежка') then 'clasp' end;
    if v_retail is null then return '{"errors":[{"code":"bad_category"}]}'::jsonb; end if;

    -- the brand as the Catalogue spells it; else as this file first spelled it; else as typed
    select m.brand into v_brand from cat_models m where ops_brand_key(m.brand) = v_bkey
     group by m.brand order by count(*) desc, m.brand limit 1;
    v_new_brand := v_brand is null;
    if v_new_brand then
      select n.brand into v_brand from _stk_new_designs n where n.brand_key = v_bkey limit 1;
      v_brand := coalesce(v_brand, regexp_replace(btrim(p_brand), '\s+', ' ', 'g'));
    end if;

    -- the reference is the id, unless another design has it
    v_model := v_ref;
    if exists (select 1 from cat_models where model_id = v_model) or exists (select 1 from _stk_new_designs where model_id = v_model) then
      v_model := v_ref || '~' || v_bkey;
      if exists (select 1 from cat_models where model_id = v_model) or exists (select 1 from _stk_new_designs where model_id = v_model) then
        return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
      end if;
    end if;
    insert into _stk_new_designs(model_id, brand_key, article_key, article, brand, new_brand, category, retail_category, model_name, collection)
      values (v_model, v_bkey, v_akey, v_ref, v_brand, v_new_brand,
              case v_retail when 'watch' then 'watch' when 'strap' then 'accessory' when 'clasp' then 'accessory' else 'jewellery' end,
              v_retail, stk_cell(r->'extra'->>'model_name'), stk_cell(r->'extra'->>'collection'))
    returning * into d;
  end if;

  v_variant := case when v_code is not null then d.model_id || '-' || v_code else d.model_id end;
  if exists (select 1 from cat_variants where variant_id = v_variant and model_id <> d.model_id)
     or exists (select 1 from _stk_new_variants where variant_id = v_variant and model_id <> d.model_id) then
    return '{"errors":[{"code":"design_id_taken"}]}'::jsonb;
  end if;
  insert into _stk_new_variants(variant_id, model_id, colour_code, colour_name_ru) values (v_variant, d.model_id, v_code, v_cname)
    on conflict (variant_id) do nothing;

  if p_apply then
    if not exists (select 1 from cat_models where model_id = d.model_id) then
      insert into cat_models(model_id, article, brand, brand_raw, category, retail_category, collection, model_name,
                             in_stock, variant_count, is_new, new_since, new_by)
        values (d.model_id, d.article, d.brand, array[d.brand], d.category, d.retail_category, d.collection, d.model_name,
                false, 0, true, now(), p_actor);
    elsif not exists (select 1 from cat_models where model_id = d.model_id and ops_brand_key(brand) = v_bkey) then
      raise exception 'stk_new_design: design id % belongs to another brand', d.model_id;
    end if;
    if not exists (select 1 from cat_variants where variant_id = v_variant) then
      insert into cat_variants(variant_id, model_id, colour_code, colour_name_ru, in_stock, sources, confidence, sort_order)
        select v_variant, d.model_id, nv.colour_code, nv.colour_name_ru, false, '{upload}', 'low',
               coalesce((select max(sort_order) from cat_variants where model_id = d.model_id), 0) + 1
          from _stk_new_variants nv where nv.variant_id = v_variant;
      update cat_models set variant_count = (select count(*) from cat_variants where model_id = d.model_id), updated_at = now()
       where model_id = d.model_id;
    end if;
  end if;
  return jsonb_build_object('model_id', d.model_id, 'variant_id', v_variant, 'new_brand', d.new_brand);
end $$;
revoke execute on function public.stk_new_design(text, text, jsonb, text, boolean) from public, anon, authenticated;

-- Clears the "new" mark of a design created by a stock upload. Needs the catalogue right.
create function public.cat_clear_new(p_model text, p_actor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not ops_has_right(p_actor, 'manage_catalogue') then raise exception 'Your account cannot change the catalogue.'; end if;
  update cat_models set is_new = false, updated_at = now() where model_id = p_model and is_new;
end $$;
revoke execute on function public.cat_clear_new(text, text) from public, anon, authenticated;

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
  v_status text; v_shipment text; v_size text; v_key text; v_idx int; v_groups jsonb := '{}'::jsonb; v_plan text[] := '{}'; v_i int;
  n_transit int := 0; v_nd jsonb; v_new_models text[] := '{}'; v_new_brands text[] := '{}'; v_newrow jsonb;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if jsonb_typeof(p->'rows') is distinct from 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'The file has no rows.'; end if;
  if jsonb_array_length(p->'rows') > 2000 then raise exception 'The file has more than 2 000 rows. Split it.'; end if;
  -- the new designs of this call only (stk_new_design keeps them there so rows of one design agree)
  if to_regclass('pg_temp._stk_new_designs') is not null then
    delete from _stk_new_variants where true;
    delete from _stk_new_designs where true;
  end if;

  -- pass 1: check every row (pass 2 applies only when none is in error); v_plan keeps each row's outcome for pass 2
  for r in select * from jsonb_array_elements(p->'rows') loop
    x := coalesce(r->'extra', '{}'::jsonb);
    v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер'); v_article := stk_cell(r->'colibri'->>'Артикул');
    v_shipment := stk_cell(x->>'shipment'); v_size := stk_cell(r->'colibri'->>'Размер');
    v_err := '[]'::jsonb; v_res := null; v_piece := null; v_status := null;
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
    -- a design the Catalogue does not have is created from the row (or the reason it cannot be is the error)
    v_des := null; v_nd := null;
    if v_serial is null and v_status = 'in_transit' and v_shipment is not null and v_brand is not null and v_article is not null then
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then v_err := v_err || (v_nd->'errors'); v_nd := null; else v_des := v_nd; end if;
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
    if v_brand is not null and v_serial is not null then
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

    if jsonb_array_length(v_err) > 0 then
      n_error := n_error + 1;
      v_plan := v_plan || 'error'::text;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'error', 'errors', v_err));
    elsif v_serial is null then
      -- in transit without a serial (its design and colour are clear, or pass 1 made it an error). Rows of one brand,
      -- shipment, colour (the resolved variant) and size: as many as we already hold of that shipment (still without
      -- their serial) are the same pieces; the rest create pieces.
      v_key := concat_ws('|', ops_brand_key(v_brand), v_shipment, v_des->>'variant_id', v_size);
      v_idx := coalesce((v_groups->>v_key)::int, 0) + 1;
      v_groups := v_groups || jsonb_build_object(v_key, v_idx);
      select count(*) into v_n from ops_pieces o
       where o.serial_pending and o.shipment = v_shipment and ops_brand_key(o.brand) = ops_brand_key(v_brand)
         and o.model_id = v_des->>'model_id' and o.variant_id = v_des->>'variant_id' and o.size is not distinct from v_size
         and o.state not in ('sold', 'not_received');
      if v_idx <= v_n then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same',
                                                'shipment', v_shipment));
      else
        n_create := n_create + 1; n_transit := n_transit + 1;
        v_plan := v_plan || case when v_nd is not null then 'new' else 'create' end;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', true, 'shipment', v_shipment) || v_newrow);
      end if;
    elsif v_piece is null then
      -- a serial we do not hold. A design we know, with its colour clear: the row creates the piece. A design the
      -- Catalogue does not have: the row creates it too. Otherwise it waits for the piece to arrive from Colibri, as
      -- before, and says why (no category on a new design: no_design, as before; else the reason it cannot be created).
      v_des := stk_row_design(v_brand, v_article, r); v_nd := null;
      if v_des->>'reason' = 'no_design' then
        v_nd := stk_new_design(v_brand, v_article, r, p_actor, false);
        if v_nd ? 'errors' then
          if v_nd->'errors'->0->>'code' <> 'design_needs_category' then v_des := jsonb_build_object('reason', v_nd->'errors'->0->>'code'); end if;
          v_nd := null;
        else v_des := v_nd;
        end if;
      end if;
      if v_des ? 'variant_id' then
        n_create := n_create + 1;
        if v_status = 'in_transit' then n_transit := n_transit + 1; end if;
        v_plan := v_plan || case when v_nd is not null then 'new' else 'create' end;
        v_newrow := jsonb_build_object('new_design', v_nd is not null) || case when v_nd is not null then jsonb_build_object('new_brand', v_nd->'new_brand') else '{}'::jsonb end;
        if v_nd is not null then
          v_new_models := v_new_models || (v_nd->>'model_id');
          if (v_nd->>'new_brand')::boolean then v_new_brands := v_new_brands || ops_brand_key(v_brand); end if;
        end if;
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
      if v_pc is null and v_res->'changes' = '{"colibri_new":0,"colibri_changed":0,"details":0,"receipt":null,"brand_code":false,"hs_code":false,"ikpu":false}'::jsonb then
        n_same := n_same + 1;
        v_plan := v_plan || 'same'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'same', 'piece_id', v_piece, 'warnings', v_res->'warnings'));
      else
        n_update := n_update + 1;
        v_plan := v_plan || 'update'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'update', 'piece_id', v_piece)
                                              || v_res || case when v_pc is not null then jsonb_build_object('price', v_pc) else '{}'::jsonb end);
      end if;
    end if;
  end loop;

  -- pass 2
  if p_apply then
    if n_error > 0 then raise exception 'The file has % row(s) with errors. Nothing was loaded: fix them and upload again.', n_error; end if;
    for r, v_i in select e.value, e.ord from jsonb_array_elements(p->'rows') with ordinality e(value, ord) loop
      x := coalesce(r->'extra', '{}'::jsonb);
      v_brand := stk_cell(r->'colibri'->>'Бренд'); v_serial := stk_cell(r->'colibri'->>'Серийный номер');
      v_status := stk_row_status(r); v_piece := null;
      if v_serial is not null then
        select (array_agg(o.piece_id))[1] into v_piece from ops_pieces o
         where ops_brand_key(o.brand) = ops_brand_key(v_brand) and upper(btrim(o.serial)) = upper(v_serial);
      end if;
      v_price := stk_row_price(r); v_article := stk_cell(r->'colibri'->>'Артикул');
      -- the plan of pass 1: a new design is created (once for all its rows) before its piece
      v_des := case when v_piece is not null then null
                    when v_plan[v_i] = 'new' then stk_new_design(v_brand, v_article, r, p_actor, true)
                    when v_plan[v_i] = 'create' then stk_row_design(v_brand, v_article, r) end;
      if v_plan[v_i] in ('create', 'new') and v_piece is null and not coalesce(v_des ? 'variant_id', false) then
        raise exception 'Row %: the design the preview found cannot be told now (%). Nothing was loaded: upload again.', r->>'row', v_des;
      end if;
      if v_piece is not null then
        perform stk_import_row(v_piece, r, v_file, true);
        perform stk_apply_row_price(v_piece, r, p_actor);
      elsif v_serial is null and v_plan[v_i] not in ('create', 'new') then
        -- a piece without its serial that we already hold: nothing to do
        null;
      elsif v_plan[v_i] in ('create', 'new') then
        insert into ops_pieces(store_id, brand, serial, serial_pending, article, model_id, variant_id, size, state, barcode, price_uzs, shipment, shipped_on)
        select 1, m.brand, coalesce(v_serial, 'T-' || lpad(nextval('ops_temp_serial_seq')::text, 6, '0')), v_serial is null,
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
    -- new designs: found by search and filters at once, with their counts (as at the end of cat_load)
    if cardinality(v_new_models) > 0 then
      perform pg_advisory_xact_lock(hashtext('cat_refresh_stock'));
      perform cat_refresh_stock(array(select distinct unnest(v_new_models)));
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
                 || case when cardinality(v_new_models) > 0
                         then jsonb_build_object('new_designs', (select count(distinct m) from unnest(v_new_models) m)) else '{}'::jsonb end
                 || case when cardinality(v_new_brands) > 0
                         then jsonb_build_object('new_brands', (select count(distinct b) from unnest(v_new_brands) b)) else '{}'::jsonb end,
    'waiting', (select count(*) from ops_upload_pending));
end $function$;
revoke execute on function public.stk_import(jsonb, text, boolean) from public, anon, authenticated;

-- cat_load keeps what the upload created. It already keeps a model and a variant we hold a live piece of (reg_4);
-- it now also keeps a design marked new, with all its variants, though Colibri does not send it. The load's upsert
-- touches only the models of its payload, so a kept design comes out with its own fields.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_load(jsonb,text)'::regprocedure);
  n := replace(d, '       and model_id not in (select model_id from cat_incoming)
',                '       and not is_new   -- created by a stock upload, not in Colibri yet
       and model_id not in (select model_id from cat_incoming)
');
  n := replace(n, '     and not exists (select 1 from ops_pieces x where x.variant_id = v.variant_id and x.state not in (''sold'', ''not_received''));   -- we hold a piece in it',
                  '     and not exists (select 1 from ops_pieces x where x.variant_id = v.variant_id and x.state not in (''sold'', ''not_received''))   -- we hold a piece in it
     and not exists (select 1 from cat_models x where x.model_id = v.model_id and x.is_new);   -- a colour of a design the upload created');
  if n !~ 'and not is_new' or n !~ 'x\.is_new\)' then raise exception 'upl_2: cat_load not patched as expected'; end if;
  execute n;
end $do$;
