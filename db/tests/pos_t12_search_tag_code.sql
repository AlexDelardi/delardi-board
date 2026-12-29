-- Till scanning, part 2 (20270129_reg_02_search_tag_code.sql): the till's search finds a piece by the 12-digit code on
-- its tag, first and alone. A text that is a valid tag code gives the piece that holds it, in any state, or nothing;
-- it is never tried as a barcode, a serial or words. Any other text is answered as before.
-- The pieces get their codes from the register's trigger (in stock first, then moved to the state under test), and the
-- test reads each code back from the row. Invented fixtures (brand "Zz Tag", reference ZZ-TAG-T, serials ZZ.TAG.*, and
-- the texts 299900000047 and near it, far above any number the register gives here). Rolled back.
begin;
do $$
declare
  res jsonb; r record; v_code text; v_a text; v_b text; v_p uuid; v_sold uuid; v_new uuid; v_draft bigint; v_mode text; v_q text;
  v_free constant text := '299900000047';
begin
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  update pos_settings set mode = 'training';
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name)
    values ('ZZ-TAG-T', 'ZZ-TAG-T', 'Zz Tag', 'jewellery', 'ring', true, 'Zz Tag ring');
  insert into ops_pieces(store_id, brand, serial, model_id, state, price_uzs)
  select 1, 'Zz Tag', s, 'ZZ-TAG-T', 'in_stock', 10000000
    from unnest(array['ZZ.TAG.STOCK', 'ZZ.TAG.SOLD', 'ZZ.TAG.RESERVED', 'ZZ.TAG.BOOKED', 'ZZ.TAG.DAMAGED', 'ZZ.TAG.HELD',
                      'ZZ.TAG.NOTREC', 'ZZ.TAG.TRANSIT']) s;
  update ops_pieces set state = 'sold' where serial = 'ZZ.TAG.SOLD';
  update ops_pieces set state = 'reserved' where serial = 'ZZ.TAG.RESERVED';
  update ops_pieces set state = 'booked_out' where serial = 'ZZ.TAG.BOOKED';
  update ops_pieces set state = 'damaged' where serial = 'ZZ.TAG.DAMAGED';
  update ops_pieces set state = 'not_received' where serial = 'ZZ.TAG.NOTREC';
  update ops_pieces set state = 'in_transit' where serial = 'ZZ.TAG.TRANSIT';
  assert (select count(*) = 8 and count(distinct tag_code) = 8 and bool_and(lbl_tag_code_ok(tag_code)) from ops_pieces where serial like 'ZZ.TAG.%'),
         'setup: eight pieces, a code each';

  -- 1. a piece in stock by its code: that piece alone, sellable, in both modes, and the row a search by serial gives
  select piece_id, tag_code into v_p, v_code from ops_pieces where serial = 'ZZ.TAG.STOCK';
  foreach v_mode in array array['training', 'live'] loop
    res := pos_search_pieces(v_code, v_mode);
    assert jsonb_array_length(res) = 1 and res->0->>'piece_id' = v_p::text, format('1. in stock by its code, %s: %s', v_mode, res);
    assert (res->0->>'sellable')::boolean and res->0->>'state' = 'in_stock', format('1. sellable, %s: %s', v_mode, res);
    assert res = pos_search_pieces('ZZ.TAG.STOCK', v_mode), format('1. the same row as by the serial, %s', v_mode);
  end loop;

  -- 2. the same code with white space around it and in it: spaces, a tab, a line end, the no-break spaces of a sheet
  foreach v_q in array array[
      format(' %s %s %s ', substr(v_code, 1, 4), substr(v_code, 5, 4), substr(v_code, 9)),
      substr(v_code, 1, 6) || E'\t' || substr(v_code, 7),
      E'\t' || v_code || E'\r\n',
      substr(v_code, 1, 3) || U&'\00A0' || substr(v_code, 4, 3) || U&'\00A0' || substr(v_code, 7),
      substr(v_code, 1, 3) || U&'\202F' || substr(v_code, 4),
      U&'\00A0' || v_code || U&'\00A0'] loop
    assert pos_search_pieces(v_q, 'training') = pos_search_pieces('ZZ.TAG.STOCK', 'training'), format('2. white space in the code: %L gives %s', v_q, pos_search_pieces(v_q, 'training'));
  end loop;

  -- 3. a valid code on no piece's tag, while other pieces have that text as serial, as barcode and in the article: nothing
  assert lbl_tag_code_ok(v_free) and not exists (select 1 from ops_pieces where tag_code = v_free), '3. setup: a valid code, on no piece';
  insert into ops_pieces(store_id, brand, serial, barcode, article, model_id, state, price_uzs) values
    (1, 'Zz Tag', v_free, null, null, 'ZZ-TAG-T', 'in_stock', 10000000),
    (1, 'Zz Tag', 'ZZ.TAG.ART', null, 'ZZ-' || v_free, 'ZZ-TAG-T', 'in_stock', 10000000),
    (1, 'Zz Tag', 'ZZ.TAG.BAR', v_free, null, 'ZZ-TAG-T', 'in_stock', 10000000);
  assert pos_search_pieces(v_free, 'training') = '[]'::jsonb, format('3. a code on no tag: %s', pos_search_pieces(v_free, 'training'));
  assert pos_search_pieces(' 2999 0000 0047 ', 'live') = '[]'::jsonb, '3. a code on no tag, with spaces';
  -- and a code that is on a tag, while another piece has the same text as serial and barcode: the tag's piece alone
  insert into ops_pieces(store_id, brand, serial, barcode, model_id, state, price_uzs) values (1, 'Zz Tag', v_code, v_code, 'ZZ-TAG-T', 'in_stock', 10000000);
  res := pos_search_pieces(v_code, 'training');
  assert jsonb_array_length(res) = 1 and res->0->>'piece_id' = v_p::text, format('3. the tag before the serial and the barcode: %s', res);

  -- 4, 5 and 6. a piece that may not be sold: one row with its state, never sellable, in both modes. That holds for a
  -- piece not received or in transit too: a tag in the hand is never answered with nothing
  for r in select * from (values ('ZZ.TAG.SOLD', 'sold'), ('ZZ.TAG.RESERVED', 'reserved'), ('ZZ.TAG.BOOKED', 'booked_out'),
                                 ('ZZ.TAG.DAMAGED', 'damaged'), ('ZZ.TAG.NOTREC', 'not_received'), ('ZZ.TAG.TRANSIT', 'in_transit')) t(serial, state) loop
    select piece_id, tag_code into v_p, v_code from ops_pieces where serial = r.serial;
    foreach v_mode in array array['training', 'live'] loop
      res := pos_search_pieces(v_code, v_mode);
      assert jsonb_array_length(res) = 1 and res->0->>'piece_id' = v_p::text and res->0->>'state' = r.state and not (res->0->>'sellable')::boolean,
             format('4 to 6. %s by its code, %s: %s', r.state, v_mode, res);
    end loop;
  end loop;
  -- by their serials the last two are left out, as before
  assert pos_search_pieces('ZZ.TAG.NOTREC', 'training') = '[]'::jsonb and pos_search_pieces('ZZ.TAG.TRANSIT', 'training') = '[]'::jsonb,
         '6. not received and in transit by serial: nothing, as before';

  -- 5. a piece in stock that a suspended sale of this mode holds; in the other mode it is free
  select piece_id, tag_code into v_p, v_code from ops_pieces where serial = 'ZZ.TAG.HELD';
  insert into pos_drafts(mode, walk_in, created_by) values ('training', true, 'pos t12') returning draft_id into v_draft;
  insert into pos_draft_lines(draft_id, line_no, piece_id, price_uzs, mode) values (v_draft, 1, v_p, 10000000, 'training');
  res := pos_search_pieces(v_code, 'training');
  assert jsonb_array_length(res) = 1 and res->0->>'piece_id' = v_p::text and res->0->'held' = jsonb_build_object('draft_id', v_draft)
     and not (res->0->>'sellable')::boolean, format('5. held by a suspended sale: %s', res);
  res := pos_search_pieces(v_code, 'live');
  assert jsonb_array_length(res) = 1 and res->0->'held' = 'null'::jsonb and (res->0->>'sellable')::boolean, format('5. free in the other mode: %s', res);

  -- 7. digits that are not a tag code are searched as before: a wrong check digit, another first digit and 11 digits by
  -- the serial, with spaces too; 13 digits by the barcode
  insert into ops_pieces(store_id, brand, serial, barcode, model_id, state, price_uzs) values
    (1, 'Zz Tag', '299900000048', null, 'ZZ-TAG-T', 'in_stock', 10000000),
    (1, 'Zz Tag', '199900000047', null, 'ZZ-TAG-T', 'in_stock', 10000000),
    (1, 'Zz Tag', '29990000004', null, 'ZZ-TAG-T', 'in_stock', 10000000),
    (1, 'Zz Tag', 'ZZ.TAG.EAN', '2999000000479', 'ZZ-TAG-T', 'in_stock', 10000000);
  for r in select * from (values ('299900000048', '299900000048'), (' 2999 0000 0048 ', '299900000048'), ('199900000047', '199900000047'),
                                 ('29990000004', '29990000004'), ('2999000000479', 'ZZ.TAG.EAN')) t(q, serial) loop
    assert not lbl_tag_code_ok(regexp_replace(r.q, '\s', '', 'g')), format('7. setup: %L is not a tag code', r.q);
    res := pos_search_pieces(r.q, 'training');
    assert jsonb_array_length(res) = 1 and res->0->>'serial' = r.serial, format('7. not a tag code, found as before: %L gives %s', r.q, res);
  end loop;

  -- 8. a serial on two rows, a sold one and one in stock (Colibri listed it again): each code gives its own row
  insert into ops_pieces(store_id, brand, serial, model_id, state, price_uzs) values (1, 'Zz Tag', 'ZZ.TAG.TWICE', 'ZZ-TAG-T', 'in_stock', 10000000)
    returning piece_id, tag_code into v_sold, v_a;
  update ops_pieces set state = 'sold' where piece_id = v_sold;
  insert into ops_pieces(store_id, brand, serial, model_id, state, price_uzs) values (1, 'Zz Tag', 'ZZ.TAG.TWICE', 'ZZ-TAG-T', 'in_stock', 10000000)
    returning piece_id, tag_code into v_new, v_b;
  assert v_a <> v_b and jsonb_array_length(pos_search_pieces('ZZ.TAG.TWICE', 'training')) = 2, '8. setup: two rows, two codes';
  res := pos_search_pieces(v_a, 'training');
  assert jsonb_array_length(res) = 1 and res->0->>'piece_id' = v_sold::text and res->0->>'state' = 'sold' and not (res->0->>'sellable')::boolean,
         format('8. the old tag: the sold row alone: %s', res);
  res := pos_search_pieces(v_b, 'training');
  assert jsonb_array_length(res) = 1 and res->0->>'piece_id' = v_new::text and (res->0->>'sellable')::boolean, format('8. the new tag: the row in stock alone: %s', res);
end $$;

-- 9. the rights as before: the service runs it, nobody else; and it runs for the service with a tag code
do $$
declare f constant text := 'public.pos_search_pieces(text,text)';
begin
  assert has_function_privilege('service_role', f, 'execute'), '9. service_role may run it';
  assert not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'), '9. anon and authenticated may not';
end $$;
select tag_code as zz_code from ops_pieces where serial = 'ZZ.TAG.STOCK' \gset
select set_config('zz.code', :'zz_code', true) as a \gset zz_
set local role service_role;
do $$
begin
  assert public.pos_search_pieces(current_setting('zz.code'), 'training')->0->>'serial' = 'ZZ.TAG.STOCK', '9. service_role finds a piece by its code';
end $$;
reset role;
select 'pos_t12 ok' as result;
rollback;
