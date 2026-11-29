-- Stock upload, release 1, step 1: a status per row; pieces in transit, with or without a serial.
--   * The file gains a Status column (extra.status). Empty, "В наличии" or "In stock": in stock, as before, so files
--     made before this change load exactly as they did. "В пути" or "In transit": the piece is created in transit,
--     with its shipment (extra.shipment) and shipping date (extra.shipped_on). "Под заказ" / "To order" is not in this
--     release: the row is an error (status_later). Anything else: bad_status.
--   * A piece in transit may have no serial yet. It needs a shipment, and it gets a temporary serial T-000001…
--     (ops_temp_serial_seq) marked serial_pending. Such rows are matched by brand, shipment, reference, colour code
--     and size: with n rows in the file and m such pieces already held (same design, colour and size), the first m
--     rows are "same" and the rest create pieces, so loading the same file twice creates nothing new.
--   * A serial-less row whose design or colour cannot be told is shown as pending with its reason, but cannot wait
--     for Colibri (there is no serial to match it by): nothing is stored for it. Task 2 creates unknown designs.
--   * A new piece's history starts with "shipped" (in transit) or "arrived" (in stock).
--   * ops_pieces.arrived_on is added here for the "Arrived" step of a later task; nothing sets it yet.
--   stk_import from 20261129_reg_5_import_create.sql: preview "create" rows gain "state" and "serial_pending";
--   the summary gains "in_transit" (rows that create a piece in transit), present only when not 0 so that the summary
--   of a file without pieces in transit is exactly what it was.

alter table public.ops_pieces add column serial_pending boolean not null default false,
                              add column shipment text,
                              add column arrived_on date;
comment on column public.ops_pieces.serial_pending is 'The serial is a temporary number (T-…) given to a piece uploaded in transit without its serial.';
comment on column public.ops_pieces.shipment is 'The shipment a piece in transit travels in, as the upload file names it.';
comment on column public.ops_pieces.arrived_on is 'The day the piece arrived in the boutique.';
create sequence public.ops_temp_serial_seq;
revoke all on sequence public.ops_temp_serial_seq from public, anon, authenticated;

alter table public.ops_piece_events drop constraint ops_piece_events_reason_check;
alter table public.ops_piece_events add constraint ops_piece_events_reason_check
  check (reason in ('initial_load', 'arrived', 'sold', 'refunded', 'reserved', 'released', 'booked_out', 'returned_from_loan',
                    'damaged', 'repaired', 'review_resolved', 'serial_reused', 'shipped') or reason like 'void: %');

-- The row's status: 'in_stock' (also when blank) or 'in_transit'. Raises 'status_later' for "to order", 'bad_status' otherwise.
-- Cyrillic capitals are lowered letter by letter with replace(): lower() leaves them as they are under the C collation,
-- and in a SQL_ASCII database (the local test one) translate() works on bytes.
create function public.stk_row_status(r jsonb) returns text
language plpgsql immutable security definer set search_path = public, pg_temp as $$
declare v text := lower(stk_cell(r->'extra'->>'status'));
  up constant text[] := '{А,Б,В,Г,Д,Е,Ё,Ж,З,И,Й,К,Л,М,Н,О,П,Р,С,Т,У,Ф,Х,Ц,Ч,Ш,Щ,Ъ,Ы,Ь,Э,Ю,Я}'; lo constant text[] := '{а,б,в,г,д,е,ё,ж,з,и,й,к,л,м,н,о,п,р,с,т,у,ф,х,ц,ч,ш,щ,ъ,ы,ь,э,ю,я}';
begin
  for i in 1 .. array_length(up, 1) loop v := replace(v, up[i], lo[i]); end loop;
  v := regexp_replace(v, '\s+', ' ', 'g');
  if v is null or v in ('в наличии', 'in stock') then return 'in_stock'; end if;
  if v in ('в пути', 'in transit') then return 'in_transit'; end if;
  if v in ('под заказ', 'to order') then raise exception 'status_later'; end if;
  raise exception 'bad_status';
end $$;
revoke execute on function public.stk_row_status(jsonb) from public, anon, authenticated;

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
  n_transit int := 0;
begin
  if not ops_has_right(p_actor, 'manage_stock') then raise exception 'Your account cannot change stock.'; end if;
  if jsonb_typeof(p->'rows') is distinct from 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'The file has no rows.'; end if;
  if jsonb_array_length(p->'rows') > 2000 then raise exception 'The file has more than 2 000 rows. Split it.'; end if;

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
      -- in transit without a serial. Rows of one brand, shipment, reference, colour and size: as many as we already
      -- hold of that shipment (still without their serial) are the same pieces; the rest create pieces.
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des ? 'variant_id' then
        v_key := concat_ws('|', ops_brand_key(v_brand), v_shipment, regexp_replace(upper(v_article), '[^0-9A-ZА-Я]', '', 'g'),
                           upper(stk_cell(r->'colibri'->>'Код цвета')), v_size);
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
          v_plan := v_plan || 'create'::text;
          v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                  'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                  'state', v_status, 'serial_pending', true, 'shipment', v_shipment));
        end if;
      else
        -- no serial to wait for Colibri with: shown with its reason, nothing is stored
        n_pending := n_pending + 1;
        v_plan := v_plan || 'pending'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'pending', 'reason', v_des->>'reason'));
      end if;
    elsif v_piece is null then
      -- a serial we do not hold. A design we know, with its colour clear: the row creates the piece.
      -- Otherwise it waits for the piece to arrive from Colibri, as before, and says why.
      v_des := stk_row_design(v_brand, v_article, r);
      if v_des ? 'variant_id' then
        n_create := n_create + 1;
        if v_status = 'in_transit' then n_transit := n_transit + 1; end if;
        v_plan := v_plan || 'create'::text;
        v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', r->'row', 'brand', v_brand, 'serial', v_serial, 'article', v_article, 'status', 'create',
                                                'model_id', v_des->>'model_id', 'variant_id', v_des->>'variant_id', 'price_uzs', v_price,
                                                'state', v_status, 'serial_pending', false));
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
      v_price := stk_row_price(r);
      v_des := case when v_piece is null then stk_row_design(v_brand, stk_cell(r->'colibri'->>'Артикул'), r) end;
      if v_piece is not null then
        perform stk_import_row(v_piece, r, v_file, true);
        perform stk_apply_row_price(v_piece, r, p_actor);
      elsif v_serial is null and v_plan[v_i] <> 'create' then
        -- a piece without its serial that we already hold, or one whose design cannot be told: nothing to do
        null;
      elsif v_des ? 'variant_id' then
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
  end if;

  return jsonb_build_object('applied', v_applied, 'file_name', v_file, 'rows', v_rows,
    'summary', jsonb_build_object('rows', jsonb_array_length(p->'rows'), 'update', n_update, 'same', n_same, 'pending', n_pending, 'error', n_error,
                                   'create', n_create, 'repriced', n_reprice)
                 -- only when there is one, so the summary of a file without pieces in transit is the same as before
                 || case when n_transit > 0 then jsonb_build_object('in_transit', n_transit) else '{}'::jsonb end,
    'waiting', (select count(*) from ops_upload_pending));
end $function$;
revoke execute on function public.stk_import(jsonb, text, boolean) from public, anon, authenticated;
