-- Stock upload, release 1, final fixes (2, 6): a shipment file loaded again after some of its serial-less pieces
-- arrived creates nothing; the shipment is compared folded (case, spaces); an apply takes the upload lock.
-- Invented fixtures (brand "Zz Rl", references ZZ-RL-*, serials ZZ.RL.*, shipments ZZ-SHIP-R*). Rolled back.
begin;
do $$
declare res jsonb; f jsonb; g jsonb; v_q uuid; n int;
  rw constant jsonb := '{"Бренд":"Zz Rl","Артикул":"ZZ-RL-A","Размер":"17","Код цвета":"WG"}'::jsonb;
begin
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-RL-A', 'ZZ-RL-A', 'Zz Rl', 'jewellery', 'ring', false, 'Zz Rl ring');
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, sort_order) values ('ZZ-RL-A-WG', 'ZZ-RL-A', 'WG', false, 1);

  -- two serial-less rows; one arrives by hand; the same file again creates nothing
  f := jsonb_build_object('file_name', 'upl t6b a.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-R1"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-R1"}'::jsonb)));
  res := stk_import(f, 'Alex', true);
  assert (res->'summary'->>'create')::int = 2, format('setup: %s', res->'summary');
  -- an apply holds the upload lock until the end of its transaction
  assert exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 1
                   and objid::bigint = (hashtext('stk_import')::bigint & 4294967295)), 'the apply takes the upload lock';
  select piece_id into v_q from ops_pieces where shipment = 'ZZ-SHIP-R1' order by piece_id limit 1;
  perform ops_arrive(v_q, 'Alex', 'ZZ.RL.0001');
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and (res->'summary'->>'same')::int = 2, format('reload after ops_arrive: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-R1') = 2, 'still two pieces';

  -- the same with the arrival done by an upload row (in stock, with its serial and the shipment)
  f := jsonb_build_object('file_name', 'upl t6b b.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-R2"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-R2"}'::jsonb)));
  res := stk_import(f, 'Alex', true);
  res := stk_import(jsonb_build_object('file_name', 'upl t6b c.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.RL.0002"}'::jsonb, 'extra', '{"shipment":"ZZ-SHIP-R2"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'arrived')::int = 1, format('arrival by upload: %s', res->'summary');
  res := stk_import(f, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0, format('reload after an upload arrival: %s', res->'summary');
  res := stk_import(f, 'Alex', true);
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-R2') = 2, 'still two pieces (R2)';

  -- the mixed file: serial-less rows and an arriving row of the same group in one file; after the apply, the same
  -- file again creates nothing
  g := jsonb_build_object('file_name', 'upl t6b d.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-R2"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-R2"}'::jsonb),
    jsonb_build_object('row', 4, 'colibri', rw || '{"Серийный номер":"ZZ.RL.0003"}'::jsonb, 'extra', '{"shipment":"ZZ-SHIP-R2"}'::jsonb)));
  res := stk_import(g, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and (res->'summary'->>'arrived')::int = 1, format('mixed file preview: %s', res->'summary');
  res := stk_import(g, 'Alex', true);
  n := (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-R2');
  assert n = 2 and (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-R2' and state = 'in_stock') = 2, 'mixed file: both arrived, none created';
  res := stk_import(g, 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and not (res->'summary' ? 'arrived'), format('mixed file again: %s', res->'summary');
  res := stk_import(g, 'Alex', true);
  assert (select count(*) from ops_pieces where shipment = 'ZZ-SHIP-R2') = n, 'mixed file again: nothing created';

  -- 6: the shipment folded: "zz-ship-9" then "ZZ-SHIP-9" (and with inner spaces) creates nothing
  res := stk_import(jsonb_build_object('file_name', 'upl t6b e.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"zz-ship-9"}'::jsonb))), 'Alex', true);
  assert (res->'summary'->>'create')::int = 1, format('setup 9: %s', res->'summary');
  res := stk_import(jsonb_build_object('file_name', 'upl t6b f.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ-SHIP-9"}'::jsonb))), 'Alex', false);
  assert (res->'summary'->>'create')::int = 0 and (res->'summary'->>'same')::int = 1, format('folded shipment: %s', res->'summary');
  res := stk_import(jsonb_build_object('file_name', 'upl t6b g.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ - SHIP-9"}'::jsonb))), 'Alex', false);
  assert (res->'summary'->>'create')::int = 1, format('another shipment is another shipment: %s', res->'summary');
  res := stk_import(jsonb_build_object('file_name', 'upl t6b h.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"zz-ship-9"}'::jsonb),
    jsonb_build_object('row', 3, 'colibri', rw, 'extra', '{"status":"В пути","shipment":" ZZ-SHIP-9 "}'::jsonb))), 'Alex', false);
  assert (res->'summary'->>'create')::int = 1 and (res->'summary'->>'same')::int = 1, format('one group in one file: %s', res->'summary');
  -- the arrival claim folds it too
  res := stk_import(jsonb_build_object('file_name', 'upl t6b i.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw || '{"Серийный номер":"ZZ.RL.0009"}'::jsonb, 'extra', '{"shipment":"Zz-Ship-9"}'::jsonb))), 'Alex', false);
  assert (res->'summary'->>'arrived')::int = 1 and (res->'summary'->>'create')::int = 0, format('folded claim: %s', res->'summary');
  -- inner runs of spaces count as one
  res := stk_import(jsonb_build_object('file_name', 'upl t6b j.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"ZZ SHIP  10"}'::jsonb))), 'Alex', true);
  res := stk_import(jsonb_build_object('file_name', 'upl t6b k.xlsx', 'rows', jsonb_build_array(
    jsonb_build_object('row', 2, 'colibri', rw, 'extra', '{"status":"В пути","shipment":"zz ship 10"}'::jsonb))), 'Alex', false);
  assert (res->'summary'->>'create')::int = 0, format('inner spaces: %s', res->'summary');
end $$;
select 'upl_t6b ok' as result;
rollback;
