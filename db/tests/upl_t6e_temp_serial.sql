-- Stock upload, release 1, final fixes (5, 6): a temporary number is never used as a real serial.
--   ops_arrive refuses it ('serial needed'); an upload row carrying it is an error (temp_serial); the Stock export
--   leaves the Serial cell empty for a piece still without its serial; a serial taken under our feet on arrival is
--   'serial already on file'.
-- Invented fixtures (brand "Zz Tp", reference ZZ-TP-A, serials ZZ.TP.*, shipment ZZ-SHIP-T1). Rolled back.
begin;
do $$
declare res jsonb; v_p uuid; v_q uuid; v_t text; v_t2 text; r jsonb;
  rw constant jsonb := '{"Бренд":"Zz Tp","Артикул":"ZZ-TP-A","Размер":"17","Код цвета":"WG"}'::jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-TP-A', 'ZZ-TP-A', 'Zz Tp', 'jewellery', 'ring', false, 'Zz Tp ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-TP-A-WG', 'ZZ-TP-A', 'WG', false, 1);
  res := stk_import(jsonb_build_object('file_name', 'upl t6e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-T1"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-T1"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Серийный номер":"ZZ.TP.0001"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-T1"}'::jsonb))), 'Alex', true);
  select piece_id, serial into v_q, v_t from ops_pieces where shipment = 'ZZ-SHIP-T1' and serial_pending order by piece_id limit 1;
  select serial into v_t2 from ops_pieces where shipment = 'ZZ-SHIP-T1' and serial_pending and piece_id <> v_q;
  select piece_id into v_p from ops_pieces where serial = 'ZZ.TP.0001';

  -- ops_arrive: its own temporary number, another one, or anything shaped like one: 'serial needed'
  begin perform ops_arrive(v_q, 'Alex', v_t); assert false, 'arrived with its own temporary number';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  begin perform ops_arrive(v_q, 'Alex', ' ' || lower(v_t2) || ' '); assert false, 'arrived with another temporary number';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  begin perform ops_arrive(v_q, 'Alex', 'T-999999'); assert false, 'arrived with a temporary-looking number';
  exception when raise_exception then assert sqlerrm = 'serial needed', sqlerrm; end;
  assert (select serial_pending and state = 'in_transit' and serial = v_t from ops_pieces where piece_id = v_q), 'untouched';

  -- stk_import: a row whose serial is a temporary number (a piece's, or shaped like one) is an error
  res := stk_import(jsonb_build_object('file_name', 'upl t6e b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || jsonb_build_object('Серийный номер', v_t), 'extra', '{}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw || '{"Серийный номер":"t-123456"}'::jsonb, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-T1"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Серийный номер":"ZZ.TP.0002"}'::jsonb, 'extra', '{}'::jsonb))), 'Alex', false);
  assert res->'rows'->0->>'status' = 'error' and res->'rows'->0->'errors' = '[{"code":"temp_serial"}]'::jsonb, format('row 2: %s', res->'rows'->0);
  assert res->'rows'->1->>'status' = 'error' and res->'rows'->1->'errors' = '[{"code":"temp_serial"}]'::jsonb, format('row 3: %s', res->'rows'->1);
  assert res->'rows'->2->>'status' = 'create', format('row 4: %s', res->'rows'->2);
  -- after the piece takes its real serial, its old temporary number is still refused
  perform ops_arrive(v_q, 'Alex', 'ZZ.TP.0003');
  res := stk_import(jsonb_build_object('file_name', 'upl t6e c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || jsonb_build_object('Серийный номер', v_t), 'extra', '{}'::jsonb))), 'Alex', false);
  assert res->'rows'->0->'errors' = '[{"code":"temp_serial"}]'::jsonb, format('an old temporary number: %s', res->'rows'->0);

  -- the Stock export: the Serial cell is empty for a piece still without its serial
  res := stk_export(jsonb_build_object('q', 'Zz Tp'));
  assert jsonb_array_length(res) = 3, format('export rows: %s', jsonb_array_length(res));
  select e into r from jsonb_array_elements(res) e where e->>'serial_pending' = 'true';
  assert r is not null and coalesce(r->>'serial', '') = '', format('export, temporary: %s', r);
  select e into r from jsonb_array_elements(res) e where e->>'piece_id' = v_q::text;
  assert r->>'serial' = 'ZZ.TP.0003', format('export, arrived: %s', r);
  select e into r from jsonb_array_elements(res) e where e->>'piece_id' = v_p::text;
  assert r->>'serial' = 'ZZ.TP.0001', format('export, real serial: %s', r);
  -- the list still shows the temporary number (the page says "No serial yet" over it)
  assert (select count(*) from jsonb_array_elements(stk_piece_list(jsonb_build_object('q', v_t2))->'rows') e where e->>'serial' = v_t2) = 1, 'list unchanged';
end $$;

-- 6: a serial another arrival took after our check is 'serial already on file', not a bare unique violation.
-- A test-only trigger stands in for the other arrival.
create function pg_temp.t6e_taken() returns trigger language plpgsql as $$
begin
  if new.serial is distinct from old.serial then raise unique_violation using message = 'duplicate key value violates unique constraint "ops_pieces_live_serial"'; end if;
  return new;
end $$;
create trigger t6e_taken before update on ops_pieces for each row execute function pg_temp.t6e_taken();
do $$
declare v_q uuid;
begin
  select piece_id into v_q from ops_pieces where shipment = 'ZZ-SHIP-T1' and serial_pending;
  begin perform ops_arrive(v_q, 'Alex', 'ZZ.TP.0004'); assert false, 'arrived on a taken serial';
  exception when raise_exception then assert sqlerrm = 'serial already on file', sqlerrm; end;
end $$;
drop trigger t6e_taken on ops_pieces;
select 'upl_t6e ok' as result;
rollback;
