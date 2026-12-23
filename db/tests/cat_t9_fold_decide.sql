-- Catalogue, folding, step 1: joins, check and new; what the rule records; a person's answer and its undo.
-- Invented references in the brands' own patterns, with numbers no brand uses. Rolled back.
begin;
create function pg_temp.mk(id text, b text, t text, c text, price bigint default 1000000, st text[] default '{diamond}', nm text default 'Zz fold', carat text default null, sell boolean default true)
  returns void language plpgsql as $$
begin
  insert into cat_models(model_id, article, brand, category, retail_category, model_name, stone_keys, in_stock, to_order)
    values (id, id, b, 'jewellery', t, nm, st, false, sell);
  insert into cat_variants(variant_id, model_id, colour_code, in_stock, price_uzs, to_order) values (id || '-V', id, c, false, price, sell);
  if carat is not null then insert into cat_attributes(variant_id, key, value, flag) values (id || '-V', 'total_stone_carat', carat, 'confirmed'); end if;
end $$;
create function pg_temp.st(id text) returns text language sql as $$ select state from public.cat_fold_members where model_id = id $$;
create function pg_temp.why(id text) returns text[] language sql as $$ select reasons from public.cat_fold_members where model_id = id $$;
create function pg_temp.fold(id text) returns bigint language sql as $$ select fold_id from public.cat_fold_members where model_id = id $$;
do $$
declare v_t text; v_was jsonb; v_now jsonb; n bigint; v_msg text;
begin
  for v_t in select p.oid::regprocedure::text from pg_proc p where p.proname like 'cat\_fold\_%' and p.pronamespace = 'public'::regnamespace loop
    assert not has_function_privilege('anon', v_t, 'execute') and not has_function_privilege('authenticated', v_t, 'execute') and has_function_privilege('service_role', v_t, 'execute'), v_t;
  end loop;
  assert (select count(*) from lock_open_objects()) = 0, 'nothing open to the outside roles';

  -- ---- joins and new
  perform pg_temp.mk('AZ9001B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9001R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9001G', 'Palmiero', 'ring', 'YG'), pg_temp.mk('AZ9002B', 'Palmiero', 'ring', 'WG');
  assert cat_fold_assign('AZ9001B') = 'alone' and cat_fold_assign('AZ9002B') = 'alone', 'nothing like them yet';
  assert cat_fold_assign('AZ9001R') = 'joined' and cat_fold_assign('AZ9001G') = 'joined', 'two more golds';
  assert pg_temp.fold('AZ9001B') = pg_temp.fold('AZ9001R') and pg_temp.fold('AZ9001B') = pg_temp.fold('AZ9001G') and pg_temp.fold('AZ9002B') is null, 'one card for the three';
  assert (select design_no from cat_folds where fold_id = pg_temp.fold('AZ9001B')) = 'AZ9001', 'its number';
  -- a file's row, not in the Catalogue yet: reads only
  v_now := cat_fold_suggest('{"brand":"Palmiero","article":"AZ9002 R","retail_category":"ring","name":"Zz fold","stone_keys":["diamond"],"colours":["PG"],"price":1000000}');
  assert v_now->>'result' = 'joins' and v_now->'with' = '["AZ9002B"]' and pg_temp.st('AZ9002B') = 'alone', format('a row of a file: %s', v_now);
  -- a brand without a rule, a reference that is not there
  perform pg_temp.mk('ZZ-F-1', 'Zz New Brand', 'ring', 'WG');
  assert cat_fold_assign('ZZ-F-1') is null and pg_temp.st('ZZ-F-1') is null and cat_fold_assign('ZZ-F-NONE') is null, 'no rule: no row, no error';

  -- ---- each reason to ask
  perform pg_temp.mk('AZ9101B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9101R', 'Palmiero', 'ring', 'PG', 1300000);
  perform pg_temp.mk('AZ9102B', 'Palmiero', 'ring', 'WG', carat => '0.50'), pg_temp.mk('AZ9102R', 'Palmiero', 'ring', 'PG', carat => '0,70');
  perform pg_temp.mk('AZ9103B', 'Palmiero', 'ring', 'WG', st => '{diamond,sapphire}'), pg_temp.mk('AZ9103R', 'Palmiero', 'ring', 'PG', st => '{diamond,sapphire}');
  perform pg_temp.mk('AZ9104B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9104R', 'Palmiero', 'ring', 'WG');
  perform pg_temp.mk('AZ9105B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9105R', 'Palmiero', 'ring', null);
  perform pg_temp.mk('AZ9106B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9106R', 'Palmiero', 'ring', 'PG', nm => 'Another name');
  perform pg_temp.mk('AZ9107B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9107R', 'Palmiero', 'ring', 'PG', st => '{}');
  perform pg_temp.mk('AZ9108B', 'Palmiero', 'ring', 'WG', null), pg_temp.mk('AZ9108R', 'Palmiero', 'ring', 'PG');
  perform pg_temp.mk('99000-SG', 'Messika', 'clasp', null, st => '{}'), pg_temp.mk('99000-SP', 'Messika', 'clasp', null, st => '{}');
  perform pg_temp.mk('999102', 'Dinh Van', 'bracelet', 'WG', st => '{}', nm => 'Zz R8 cord'), pg_temp.mk('999105', 'Dinh Van', 'bracelet', 'PG', st => '{}', nm => 'Zz cord R8');
  perform pg_temp.mk('998102', 'Dinh Van', 'bracelet', 'WG', st => '{}', nm => 'Zz R10 cord'), pg_temp.mk('998115', 'Dinh Van', 'bracelet', 'PG', st => '{}', nm => 'Zz R10 cord');
  perform pg_temp.mk('997102', 'Dinh Van', 'bracelet', 'WG', st => '{}', nm => 'Zz R12 cord'), pg_temp.mk('997105', 'Dinh Van', 'bracelet', 'PG', st => '{}', nm => 'Zz R15 cord');
  perform pg_temp.mk('ZZ901#.25.3OBLU', 'Fabio Collection', 'ring', 'WG', 5000000, carat => '0.25'), pg_temp.mk('ZZ901#200.3OBLU', 'Fabio Collection', 'ring', 'WG', 900000000, carat => '2');
  perform cat_fold_fill();
  assert pg_temp.why('AZ9101R') = '{price_gap}', format('30%% apart: %s', pg_temp.why('AZ9101R'));
  assert pg_temp.why('AZ9102R') = '{carat_differs}', format('carat, with a comma: %s', pg_temp.why('AZ9102R'));
  assert pg_temp.why('AZ9103R') = '{coloured_stones}', format('sapphires: %s', pg_temp.why('AZ9103R'));
  assert pg_temp.why('AZ9104R') = '{same_button}' and pg_temp.why('AZ9105R') = '{same_button}', 'the same gold, or none';
  assert pg_temp.why('AZ9106R') = '{name_differs}', 'another name';
  assert pg_temp.why('AZ9107R') = '{stones_differ}', format('stones on file for one only: %s', pg_temp.why('AZ9107R'));
  assert pg_temp.st('AZ9108R') = 'joined', 'no price yet says nothing against it';
  assert 'not_readable' = any(pg_temp.why('99000-SP')), 'a buckle''s letters';
  assert pg_temp.st('999105') = 'joined', 'dinh van: number and name agree';
  assert pg_temp.why('998115') = '{name_or_number}' and pg_temp.why('997105') = '{name_or_number}', 'dinh van: only one of them agrees';
  assert pg_temp.st('ZZ901#200.3OBLU') = 'joined', 'fabio: carat and price differ as they should';
  assert (select suggested from cat_fold_members where model_id = 'AZ9101R') = '{AZ9101B}' and pg_temp.st('AZ9101B') = 'alone', 'the question names the other one, which keeps its card';
  -- a reference nobody can buy is not asked about, and is looked at again when it can be sold
  perform pg_temp.mk('AZ9109B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9109R', 'Palmiero', 'ring', 'PG', 9000000, sell => false);
  assert cat_fold_assign('AZ9109B') = 'alone' and cat_fold_assign('AZ9109R') = 'alone', 'sold out: no question';
  update cat_models set to_order = true where model_id = 'AZ9109R';
  assert cat_fold_assign('AZ9109R') = 'check', 'on sale: the question';

  -- ---- a person's answer
  begin perform cat_fold_decide('AZ9101R', 'AZ9101B', 'join', 'Zz Nobody'); v_msg := null; exception when raise_exception then v_msg := sqlerrm; end;
  assert v_msg = 'Your account cannot change stock.', format('the right: %s', v_msg);
  begin perform cat_fold_decide('AZ9101R', '999102', 'join', 'Alex'); v_msg := null; exception when raise_exception then v_msg := sqlerrm; end;
  assert v_msg like 'Only pieces of one brand%', format('two brands: %s', v_msg);
  begin perform cat_fold_decide('AZ9101R', 'AZ9101R', 'join', 'Alex'); v_msg := null; exception when raise_exception then v_msg := sqlerrm; end;
  assert v_msg like 'Choose the design%', format('itself: %s', v_msg);
  assert (select count(*) from cat_fold_log) = 0, 'a refusal leaves no trace';
  -- 1: joined by a person, then the rule again: the join stays
  perform cat_fold_decide('AZ9101R', 'AZ9101B', 'join', 'Alex');
  assert pg_temp.fold('AZ9101R') = pg_temp.fold('AZ9101B') and (select decided_by from cat_fold_members where model_id = 'AZ9101R') = 'Alex', 'joined';
  assert (select actor_id is not null from cat_fold_log order by id desc limit 1), 'the log knows the person';
  perform cat_fold_fill();
  assert pg_temp.fold('AZ9101R') = pg_temp.fold('AZ9101B'), 'the rule does not undo it';
  -- 3: apart from a pair: the fold goes, the other stands alone, and nobody is asked again
  perform cat_fold_decide('AZ9101R', null, 'apart', 'Alex');
  assert pg_temp.st('AZ9101R') = 'apart' and pg_temp.st('AZ9101B') = 'alone' and not exists (select 1 from cat_folds where design_no = 'AZ9101'), 'the pair is gone';
  perform cat_fold_fill();
  assert pg_temp.st('AZ9101R') = 'apart' and pg_temp.st('AZ9101B') = 'alone', 'and stays gone';
  -- a third gold of that design has not been asked about: it joins the one that stands alone, never the one set apart
  perform pg_temp.mk('AZ9101G', 'Palmiero', 'ring', 'YG');
  assert cat_fold_assign('AZ9101G') = 'joined' and pg_temp.fold('AZ9101G') = pg_temp.fold('AZ9101B') and pg_temp.st('AZ9101R') = 'apart', 'the third gold';
  -- undo: only in order, back to exactly what it was
  perform cat_fold_decide('AZ9102R', null, 'apart', 'Alex');
  assert pg_temp.st('AZ9102R') = 'apart', 'apart from a question';
  perform cat_fold_decide('AZ9102R', null, 'undo', 'Alex');
  assert pg_temp.st('AZ9102R') = 'check' and pg_temp.why('AZ9102R') = '{carat_differs}' and (select decided_by is null from cat_fold_members where model_id = 'AZ9102R'), 'the question is back';
  begin perform cat_fold_decide('AZ9102R', null, 'undo', 'Alex'); v_msg := null; exception when raise_exception then v_msg := sqlerrm; end;
  assert v_msg = 'There is nothing to undo.', format('twice: %s', v_msg);
  -- 5: two cards made one by a person, and taken back
  select jsonb_agg(array(select model_id from cat_fold_members x where x.fold_id = d.fold_id order by 1) order by design_no) into v_was from cat_folds d;
  perform pg_temp.mk('AZ9110B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9110R', 'Palmiero', 'ring', 'PG');
  perform cat_fold_assign('AZ9110B'), cat_fold_assign('AZ9110R');
  perform cat_fold_decide('AZ9110R', 'AZ9001R', 'join', 'Alex');
  assert (select count(*) from cat_fold_members where fold_id = pg_temp.fold('AZ9001R')) = 5 and not exists (select 1 from cat_folds where design_no = 'AZ9110'), 'one card of five';
  perform cat_fold_decide('AZ9110R', null, 'undo', 'Alex');
  assert (select count(*) from cat_fold_members where fold_id = pg_temp.fold('AZ9001R')) = 3 and pg_temp.fold('AZ9110R') = pg_temp.fold('AZ9110B') and pg_temp.fold('AZ9110R') is not null, 'two cards again';
  assert (select design_no from cat_folds where fold_id = pg_temp.fold('AZ9110R')) = 'AZ9110', 'with its own number';
  -- an answer another one stands on is not undone first
  perform cat_fold_decide('AZ9110R', 'AZ9001R', 'join', 'Alex'), cat_fold_decide('AZ9001G', null, 'apart', 'Alex');
  begin perform cat_fold_decide('AZ9110R', null, 'undo', 'Alex'); v_msg := null; exception when raise_exception then v_msg := sqlerrm; end;
  assert v_msg like 'A later answer%', format('out of order: %s', v_msg);
  -- a reference with one key on two cards is a question, never a merge
  perform pg_temp.mk('AZ9111B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9111R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9112B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9112R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9111G', 'Palmiero', 'ring', 'YG');
  perform cat_fold_assign('AZ9111B'), cat_fold_assign('AZ9112B');
  perform cat_fold_decide('AZ9111B', 'AZ9112R', 'join', 'Alex'), cat_fold_decide('AZ9111R', 'AZ9112B', 'join', 'Alex');
  assert cat_fold_assign('AZ9111G') = 'check' and 'two_folds' = any(pg_temp.why('AZ9111G')), 'two cards: a question';

  -- ---- the same again changes nothing
  perform cat_fold_fill();
  select jsonb_agg(to_jsonb(f) - 'decided_at' order by model_id) into v_was from cat_fold_members f; select count(*) into n from cat_folds;
  perform cat_fold_fill();
  select jsonb_agg(to_jsonb(f) - 'decided_at' order by model_id) into v_now from cat_fold_members f;
  assert v_was = v_now and n = (select count(*) from cat_folds), 'a second run is the same';
  -- a reference that leaves the Catalogue takes its row with it; its fold is tidied at the next run
  delete from cat_attributes where variant_id = '999105-V'; delete from cat_variants where model_id = '999105'; delete from cat_models where model_id = '999105';
  perform cat_fold_fill();
  assert pg_temp.st('999105') is null and pg_temp.st('999102') = 'alone', 'the last one stands alone';
end $$;
-- ---- what the independent review found: each case once
do $$
declare v_was jsonb; v_now jsonb; v jsonb;
begin
  -- a newcomer never brings together two that do not belong together: two white golds, two names
  perform pg_temp.mk('AZ9201B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9201BM', 'Palmiero', 'ring', 'WG', sell => false), pg_temp.mk('AZ9201R', 'Palmiero', 'ring', 'PG', sell => false);
  perform cat_fold_fill('Palmiero');
  assert pg_temp.fold('AZ9201B') = pg_temp.fold('AZ9201R') and pg_temp.st('AZ9201BM') = 'alone' and pg_temp.why('AZ9201BM') = '{same_button}', 'two white golds never share a card, and the sold-out one keeps its question';
  update cat_models set to_order = true where model_id = 'AZ9201BM';
  assert cat_fold_assign('AZ9201BM') = 'check', 'which is asked once it can be sold';
  perform pg_temp.mk('AZ9202B', 'Palmiero', 'ring', 'WG', nm => 'Name one'), pg_temp.mk('AZ9202R', 'Palmiero', 'ring', 'PG', nm => 'Name two'), pg_temp.mk('AZ9202G', 'Palmiero', 'ring', 'YG', nm => null);
  insert into cat_fold_members(model_id, brand_key, rule_key, read_as, state) select x, 'palmiero', cat_fold_row_key(cat_fold_row(x)), cat_fold_row(x)->>'read_as', 'alone' from unnest(array['AZ9202B', 'AZ9202R']) x;
  assert cat_fold_assign('AZ9202G') = 'check' and pg_temp.why('AZ9202G') = '{name_differs}', 'two names, joined by one without';
  -- stones are looked at on both sides, for every brand
  perform pg_temp.mk('ZZ902#.25.3OBLU', 'Fabio Collection', 'ring', 'WG', st => '{diamond,sapphire}'), pg_temp.mk('ZZ902#.50.3OBLU', 'Fabio Collection', 'ring', 'WG');
  perform pg_temp.mk('ZZ903#.25.3OBLU', 'Fabio Collection', 'ring', 'WG', st => '{}'), pg_temp.mk('ZZ903#.50.3OBLU', 'Fabio Collection', 'ring', 'WG');
  assert cat_fold_assign('ZZ902#.25.3OBLU') = 'alone' and cat_fold_assign('ZZ902#.50.3OBLU') = 'check', 'fabio: sapphires that were there first';
  assert cat_fold_assign('ZZ903#.25.3OBLU') = 'alone' and cat_fold_assign('ZZ903#.50.3OBLU') = 'check', 'fabio: plain and set';
  perform pg_temp.mk('AZ9203B', 'Palmiero', 'ring', 'WG', st => '{}', carat => '0.3'), pg_temp.mk('AZ9203R', 'Palmiero', 'ring', 'PG', st => '{}', carat => '0.3');
  assert cat_fold_assign('AZ9203B') = 'alone' and cat_fold_assign('AZ9203R') = 'check' and pg_temp.why('AZ9203R') = '{not_readable}', 'a stone weight without stones: not known';
  -- the whole card is compared, also what a person put on it
  perform pg_temp.mk('AZ9204B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9205G', 'Palmiero', 'ring', 'YG', 9000000), pg_temp.mk('AZ9204G', 'Palmiero', 'ring', 'YG');
  perform cat_fold_assign('AZ9204B'), cat_fold_assign('AZ9205G'), cat_fold_decide('AZ9205G', 'AZ9204B', 'join', 'Alex');
  assert cat_fold_assign('AZ9204G') = 'check' and pg_temp.why('AZ9204G') = '{price_gap,same_button}', format('the whole card: %s', pg_temp.why('AZ9204G'));

  -- undo gives every row back as it was, except the number of a card that had gone; what the rule added since is judged again
  perform pg_temp.mk('AZ9206B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9206R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9207B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9207R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9206G', 'Palmiero', 'ring', 'YG');
  perform cat_fold_assign('AZ9206B'), cat_fold_assign('AZ9206R'), cat_fold_assign('AZ9207B'), cat_fold_assign('AZ9207R');
  update cat_fold_members set decided_at = '2026-01-01' where model_id like 'AZ920%';
  select jsonb_agg(to_jsonb(f) - 'fold_id' order by model_id) into v_was from cat_fold_members f where model_id like 'AZ9206%' or model_id like 'AZ9207%';
  perform cat_fold_decide('AZ9206B', 'AZ9207B', 'join', 'Alex');
  assert cat_fold_assign('AZ9206G') = 'joined' and pg_temp.fold('AZ9206G') = pg_temp.fold('AZ9207B'), 'the rule adds a third gold';
  perform cat_fold_decide('AZ9206B', null, 'undo', 'Alex');
  select jsonb_agg(to_jsonb(f) - 'fold_id' order by model_id) into v_now from cat_fold_members f where model_id in ('AZ9206B', 'AZ9206R') or model_id like 'AZ9207%';
  assert v_was = v_now, format('undo: %s and not %s', v_now, v_was);
  assert pg_temp.fold('AZ9206G') = pg_temp.fold('AZ9206B') and pg_temp.fold('AZ9206R') = pg_temp.fold('AZ9206B') and pg_temp.fold('AZ9206B') <> pg_temp.fold('AZ9207B') and pg_temp.fold('AZ9207R') = pg_temp.fold('AZ9207B'), 'the third gold goes with its own design';
  -- a question answered and taken back keeps what it asked
  perform cat_fold_decide('AZ9204G', null, 'apart', 'Alex');
  perform cat_fold_decide('AZ9204G', null, 'undo', 'Alex');
  assert (select state = 'check' and suggested = '{AZ9204B,AZ9205G}' and reasons = '{price_gap,same_button}' and decided_by is null from cat_fold_members where model_id = 'AZ9204G'), 'the question is whole';

  -- a corrected type or name is read again; a person's join stays
  perform pg_temp.mk('996102', 'Dinh Van', 'bracelet', 'WG', st => '{}', nm => 'Zz R20 cord'), pg_temp.mk('996105', 'Dinh Van', 'bracelet', 'PG', st => '{}', nm => 'Zz R20 cord'), pg_temp.mk('996108', 'Dinh Van', 'bracelet', 'YG', st => '{}', nm => 'Zz R20 cord');
  perform cat_fold_assign('996102'), cat_fold_assign('996105');
  assert pg_temp.fold('996102') = pg_temp.fold('996105'), 'two bracelets';
  update cat_models set retail_category = 'necklace' where model_id = '996102';
  perform cat_fold_fill('Dinh Van');
  assert pg_temp.fold('996102') is null and pg_temp.fold('996105') = pg_temp.fold('996108'), 'the necklace left, the bracelets are one card';
  update cat_models set retail_category = 'necklace' where model_id = 'AZ9205G';
  perform cat_fold_fill('Palmiero');
  assert pg_temp.fold('AZ9205G') = pg_temp.fold('AZ9204B') and (select rule_key = 'necklace|AZ9205' from cat_fold_members where model_id = 'AZ9205G'), 'a person''s join stays, with its key up to date';
  -- a hidden reference that is on no card says nothing
  perform pg_temp.mk('AZ9208B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9208R', 'Palmiero', 'ring', 'PG');
  perform cat_fold_assign('AZ9208B'); update cat_models set hidden = true where model_id = 'AZ9208B';
  assert cat_fold_assign('AZ9208R') = 'alone', 'hidden';

  -- a file's cells as people type them
  perform pg_temp.mk('AZ9209B', 'Palmiero', 'ring', 'WG', carat => '0.70'); perform cat_fold_assign('AZ9209B');
  v := '{"brand":"Palmiero","article":"AZ9209R","retail_category":"ring","stone_keys":["diamond"],"colours":["pg"],"price":"1 000 000","carat":"0,70"}';
  assert cat_fold_suggest(v)->>'result' = 'joins', format('spaces and a comma: %s', cat_fold_suggest(v));
  assert cat_fold_suggest(v || '{"price":"","carat":null}')->>'result' = 'joins', 'empty numbers';
  assert cat_fold_suggest(v || '{"price":"1.000.000"}')->'reasons' = '["not_readable"]', 'a number that is none';
  assert cat_fold_suggest(v || '{"colours":[" wg "]}')->'reasons' = '["same_button"]' and cat_fold_suggest(v || '{"colours":null}')->'reasons' = '["same_button"]', 'small letters, no colour';
  assert cat_fold_suggest(v || '{"stone_keys":null}')->'reasons' = '["not_readable"]' and cat_fold_suggest(v - 'stone_keys')->'reasons' = '["not_readable"]', 'stones not given';
  assert cat_fold_suggest('{}')->>'result' = 'new', 'an empty row';
  update cat_variants set colour_code = 'RG' where model_id = 'AZ9209B';
  assert cat_fold_suggest(v)->'reasons' = '["same_button"]', 'rose gold under its two codes is one button';

  -- two sizes of one reference become one: a person's answer goes along
  insert into cat_size_coded_brands(brand) values ('Chimento') on conflict do nothing;
  perform pg_temp.mk('1A99001B12130', 'Chimento', 'ring', 'WG'), pg_temp.mk('1A99001B12140', 'Chimento', 'ring', 'WG');
  update cat_models set in_stock = true where model_id = '1A99001B12130'; update cat_variants set arrival_years = '{2026}' where model_id like '1A99001B12%';
  perform cat_fold_decide('1A99001B12140', null, 'apart', 'Alex');
  perform cat_merge_sizes();
  assert (select reasons from cat_fold_members where model_id = '1A99001B12130') = '{}', 'clean';
  assert not exists (select 1 from cat_models where model_id = '1A99001B12140') and (select state = 'apart' and decided_by = 'Alex' from cat_fold_members where model_id = '1A99001B12130'), 'the answer moved to the one that stays';
  perform cat_fold_decide('1A99001B12130', null, 'undo', 'Alex');
  assert (select state = 'alone' and decided_by is null from cat_fold_members where model_id = '1A99001B12130'), 'and is undone there';

  -- ---- the second review
  -- undo after a correction: the corrected one does not go back to a card of another type
  perform pg_temp.mk('AZ9301B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9301R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9301G', 'Palmiero', 'ring', 'YG');
  perform cat_fold_assign('AZ9301B'), cat_fold_assign('AZ9301R'), cat_fold_assign('AZ9301G'), cat_fold_decide('AZ9301B', null, 'apart', 'Alex');
  update cat_models set retail_category = 'necklace' where model_id = 'AZ9301R';
  perform cat_fold_fill('Palmiero'); perform cat_fold_decide('AZ9301B', null, 'undo', 'Alex');
  assert pg_temp.st('AZ9301R') = 'alone' and pg_temp.fold('AZ9301B') = pg_temp.fold('AZ9301G') and pg_temp.fold('AZ9301B') is not null, 'undo after a corrected type';
  -- undo leaves another person's answer alone
  perform pg_temp.mk('AZ9302B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9302R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9302G', 'Palmiero', 'ring', 'YG'), pg_temp.mk('AZ9303D', 'Palmiero', 'ring', 'TG');
  perform cat_fold_assign('AZ9302B'), cat_fold_assign('AZ9302R'), cat_fold_decide('AZ9302B', null, 'apart', 'Alex'), cat_fold_decide('AZ9302G', 'AZ9303D', 'join', 'Alex');
  perform cat_fold_fill('Palmiero');
  assert pg_temp.fold('AZ9302R') = pg_temp.fold('AZ9302G'), 'the rule adds one to a person''s card';
  perform cat_fold_decide('AZ9302B', null, 'undo', 'Alex');
  assert pg_temp.fold('AZ9302G') = pg_temp.fold('AZ9303D') and pg_temp.fold('AZ9302G') is not null and pg_temp.fold('AZ9302B') = pg_temp.fold('AZ9302R') and pg_temp.fold('AZ9302B') <> pg_temp.fold('AZ9302G'), 'the person''s card stands';
  -- an answer about a corrected reference: it leaves its old card first
  perform pg_temp.mk('AZ9304B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9304R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9305B', 'Palmiero', 'necklace', 'WG');
  perform cat_fold_assign('AZ9304B'), cat_fold_assign('AZ9304R');
  update cat_models set retail_category = 'necklace' where model_id = 'AZ9304R';
  perform cat_fold_decide('AZ9305B', 'AZ9304R', 'join', 'Alex');
  assert pg_temp.fold('AZ9305B') = pg_temp.fold('AZ9304R') and pg_temp.fold('AZ9304B') is null, 'the ring stays behind';
  -- corrected stones and names are judged anew
  perform pg_temp.mk('AZ9306B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9306R', 'Palmiero', 'ring', 'PG');
  perform cat_fold_assign('AZ9306B'), cat_fold_assign('AZ9306R');
  update cat_models set stone_keys = '{diamond,sapphire}' where model_id = 'AZ9306R';
  perform cat_fold_fill('Palmiero');
  assert pg_temp.st('AZ9306R') = 'check' and pg_temp.st('AZ9306B') = 'alone', 'corrected stones: a question';
  -- a sold-out one with a doubt never makes a question of the one in stock, however often the rule runs
  perform pg_temp.mk('AZ9307B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9307R', 'Palmiero', 'ring', 'PG', 9000000, sell => false);
  perform cat_fold_fill('Palmiero'); perform cat_fold_fill('Palmiero'); perform cat_fold_fill('Palmiero');
  assert pg_temp.st('AZ9307B') = 'alone' and pg_temp.st('AZ9307R') = 'alone', 'nobody is asked';

  -- ---- the third review
  -- a question whose reason was corrected away settles by itself
  perform pg_temp.mk('AZ9401B', 'Palmiero', 'ring', 'WG', nm => 'Wrong'), pg_temp.mk('AZ9401R', 'Palmiero', 'ring', 'PG', nm => 'Right');
  assert cat_fold_assign('AZ9401B') = 'alone' and cat_fold_assign('AZ9401R') = 'check', 'two names';
  update cat_models set model_name = 'Right' where model_id = 'AZ9401B';
  perform cat_fold_fill('Palmiero');
  assert pg_temp.st('AZ9401B') = 'joined' and pg_temp.fold('AZ9401B') = pg_temp.fold('AZ9401R'), 'corrected: one card';
  -- undo after the rule went on: one design, one card
  perform pg_temp.mk('AZ9402B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9402R', 'Palmiero', 'ring', 'PG');
  perform cat_fold_assign('AZ9402B'), cat_fold_assign('AZ9402R'), cat_fold_decide('AZ9402B', null, 'apart', 'Alex');
  perform pg_temp.mk('AZ9402G', 'Palmiero', 'ring', 'YG'), pg_temp.mk('AZ9402GB', 'Palmiero', 'ring', 'TG');
  perform cat_fold_fill('Palmiero'), cat_fold_decide('AZ9402B', null, 'undo', 'Alex');
  assert (select count(*) = 4 and count(distinct fold_id) = 1 and count(fold_id) = 4 from cat_fold_members where model_id like 'AZ9402%'), 'all four on one card';
  -- two cards made one, and the two that a person named set apart: the rest is the rule's again
  perform pg_temp.mk('AZ9403B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9403R', 'Palmiero', 'ring', 'PG'), pg_temp.mk('AZ9404B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9404R', 'Palmiero', 'ring', 'PG');
  perform cat_fold_fill('Palmiero'), cat_fold_decide('AZ9403B', 'AZ9404B', 'join', 'Alex'), cat_fold_decide('AZ9403B', null, 'apart', 'Alex'), cat_fold_decide('AZ9404B', null, 'apart', 'Alex');
  assert pg_temp.st('AZ9403R') = 'alone' and pg_temp.st('AZ9404R') = 'alone', 'two rose golds of two designs do not stay together';
  perform cat_fold_decide('AZ9404B', null, 'undo', 'Alex');
  assert pg_temp.fold('AZ9404B') = pg_temp.fold('AZ9403R') and pg_temp.fold('AZ9404B') = pg_temp.fold('AZ9404R') and pg_temp.fold('AZ9404B') is not null, 'and undo puts them back';

  -- ---- the review of the pull request
  -- one that is on a card already is not compared with itself
  perform pg_temp.mk('AZ9501B', 'Palmiero', 'ring', 'WG'), pg_temp.mk('AZ9501R', 'Palmiero', 'ring', 'PG');
  perform cat_fold_assign('AZ9501B'), cat_fold_assign('AZ9501R');
  v := cat_fold_suggest(cat_fold_row('AZ9501B'));
  assert v->>'result' = 'joins' and v->'with' = '["AZ9501R"]' and (v->>'fold_id')::bigint = pg_temp.fold('AZ9501B'), format('itself: %s', v);
  -- an answer carried by a merge takes the one that stays off its card; undone, the card is back
  perform pg_temp.mk('1A99002B15130', 'Chimento', 'ring', 'WG'), pg_temp.mk('1A99002B11130', 'Chimento', 'ring', 'YG');
  perform cat_fold_assign('1A99002B15130'), cat_fold_assign('1A99002B11130');
  assert pg_temp.fold('1A99002B15130') = pg_temp.fold('1A99002B11130'), 'two golds';
  perform pg_temp.mk('1A99002B15140', 'Chimento', 'ring', 'WG');
  update cat_models set in_stock = true where model_id = '1A99002B15130'; update cat_variants set arrival_years = '{2026}' where model_id like '1A99002B1%';
  perform cat_fold_decide('1A99002B15140', null, 'apart', 'Alex');
  perform cat_merge_sizes(); perform cat_fold_fill('Chimento');
  assert pg_temp.st('1A99002B15130') = 'apart' and pg_temp.st('1A99002B11130') = 'alone', 'the answer came along';
  perform cat_fold_decide('1A99002B15130', null, 'undo', 'Alex');
  assert pg_temp.fold('1A99002B15130') = pg_temp.fold('1A99002B11130') and pg_temp.fold('1A99002B15130') is not null, 'the card is back';
end $$;
select 'cat_t9 fold decide ok';
rollback;
