-- Catalogue, folding, step 1: what each brand's reference says about its design (cat_fold_key). Invented references in
-- the brands' own patterns. Reads only; rolled back.
begin;
create function pg_temp.k(b text, a text, t text, s text[] default '{diamond}', n text default 'Zz', c text default null) returns text
  language sql as $$ select public.cat_fold_key(b, a, t, n, s, c)->>'key' $$;
do $$
declare v text;
begin
  -- Fabio: carat, quality, gold and ring size fold; black, champagne and the stone shapes do not
  assert pg_temp.k('Fabio Collection', 'ZZ901#.25.3OBLU', 'ring') = 'ring|ZZ901', 'fabio: the design number';
  assert pg_temp.k('Fabio Collection', 'ZZ901#.25.3OBLU', 'ring') = pg_temp.k('Fabio Collection', 'ZZ901#..6.2OGLU14', 'ring'), 'fabio: carat, quality, gold, size';
  assert pg_temp.k('Fabio Collection', 'ZZ901#..2.NOBRN18', 'ring') <> pg_temp.k('Fabio Collection', 'ZZ901#..2.3OBLU', 'ring'), 'fabio: black diamonds apart';
  assert pg_temp.k('Fabio Collection', 'ZZ901#..2.NOBRN18', 'ring') <> pg_temp.k('Fabio Collection', 'ZZ901#..2.MORLU18', 'ring'), 'fabio: black and champagne apart';
  assert pg_temp.k('Fabio Collection', 'ZZ904#CUOOBLU', 'ring') <> pg_temp.k('Fabio Collection', 'ZZ904#NAVOBLU', 'ring'), 'fabio: heart and marquise apart';
  assert pg_temp.k('Fabio Collection', 'ZZ904#NAVOBLU', 'ring') = pg_temp.k('Fabio Collection', 'ZZ904#NAVOBLU13', 'ring'), 'fabio: the ring size at the end';
  assert pg_temp.k('Fabio Collection', 'ZZ901SOBLU', 'ring') is null, 'fabio: a reference without # is not read';
  assert (cat_fold_key('Fabio Collection', 'ZZ901#.25.3OBLU', 'ring', null, null, null)->>'carat')::boolean, 'fabio: carat says nothing against a fold';
  -- Stephen Webster, Palmiero, Leo Pizzo, Chimento: gold folds, stones do not
  assert pg_temp.k('Stephen Webster', 'WZ9001-WG-WD', 'ring') = pg_temp.k('Stephen Webster', 'WZ9001-YG-WD-XXX', 'ring'), 'webster: gold and size';
  assert pg_temp.k('Stephen Webster', 'WZ9001-WG-WD', 'ring') <> pg_temp.k('Stephen Webster', 'WZ9001-WG-KD', 'ring'), 'webster: white and black diamonds apart';
  assert pg_temp.k('Stephen Webster', 'WZ9001-YG-WG-WD', 'ring') <> pg_temp.k('Stephen Webster', 'WZ9001-YG-WD', 'ring'), 'webster: two golds apart from one';
  assert pg_temp.k('Stephen Webster', 'WZ9001-RG-WG-WD', 'ring') <> pg_temp.k('Stephen Webster', 'WZ9001-WG-WD', 'ring'), 'webster: rose and white too';
  assert pg_temp.k('Palmiero', 'AZ9001B', 'ring') = pg_temp.k('Palmiero', 'AZ9001R', 'ring'), 'palmiero: gold';
  assert pg_temp.k('Palmiero', 'AZ9001BR', 'ring') = pg_temp.k('Palmiero', 'AZ9001B', 'ring') and pg_temp.k('Palmiero', '9001BRM', 'ring') = pg_temp.k('Palmiero', '9001R', 'ring'), 'palmiero: two golds; a number without letters';
  assert pg_temp.k('Palmiero', 'AZ9001B/1', 'ring') <> pg_temp.k('Palmiero', 'AZ9001B', 'ring'), 'palmiero: the number after the slash is another stone';
  assert pg_temp.k('Leo Pizzo', '99001B1', 'necklace') = pg_temp.k('Leo Pizzo', '99001D1', 'necklace'), 'pizzo: gold';
  assert pg_temp.k('Leo Pizzo', '99001B1', 'necklace') <> pg_temp.k('Leo Pizzo', '99001BZ*1', 'necklace'), 'pizzo: sapphires apart';
  assert pg_temp.k('Leo Pizzo', '99001B2', 'necklace') <> pg_temp.k('Leo Pizzo', '99001B3', 'necklace'), 'pizzo: two and three rows apart';
  assert pg_temp.k('Chimento', '1A99001B12130', 'ring') = pg_temp.k('Chimento', '1A99001B15140', 'ring'), 'chimento: gold and ring size';
  assert pg_temp.k('Chimento', '1A99001B12130', 'ring') <> pg_temp.k('Chimento', '1A99001ZZ6120', 'ring', '{}'), 'chimento: plain apart';
  assert pg_temp.k('Chimento', '1B99001B12170', 'bracelet') = pg_temp.k('Chimento', '1B99001B15190', 'bracelet') and pg_temp.k('Chimento', '1B99001B12170', 'bracelet') = pg_temp.k('Chimento', '1B99001B15', 'bracelet'), 'chimento: the length, given or not';
  assert pg_temp.k('Chimento', '1A99001BB5', 'ring') <> pg_temp.k('Chimento', '1A99001GG5', 'ring') and pg_temp.k('Chimento', '1A99001B11', 'ring') <> pg_temp.k('Chimento', '1A99001BB1', 'ring'), 'chimento: other stones, another setting';
  -- the type is part of the key
  assert pg_temp.k('Palmiero', 'AZ9001B', 'ring') <> pg_temp.k('Palmiero', 'AZ9001B', 'necklace'), 'a ring and a necklace never share a key';
  -- Dinh Van: the name, never sure
  assert pg_temp.k('dinh van', '999102', 'bracelet', '{}', 'Zz dinh van R8 cord', 'WG') = pg_temp.k('Dinh Van', '999105', 'bracelet', '{}', 'ZZ cord, R8', 'PG'), 'dinh van: the words, in any order';
  assert pg_temp.k('Dinh Van', '999102', 'bracelet', '{}', 'Zz R8 cord', 'WG') <> pg_temp.k('Dinh Van', '999105', 'bracelet', '{}', 'Zz R12 cord', 'PG'), 'dinh van: the motif size apart';
  assert pg_temp.k('Dinh Van', '999102', 'bracelet', '{}', 'Zz R8 cord', 'WG') <> pg_temp.k('Dinh Van', '999108', 'bracelet', '{}', 'Zz R8 cord', 'TI'), 'dinh van: gold and titanium apart';
  assert not (cat_fold_key('Dinh Van', '999102', 'bracelet', 'Zz', '{}', 'WG')->>'sure')::boolean, 'dinh van: never sure';
  -- straps and buckles
  assert pg_temp.k('Hublot', 'BR999.100.80.03.0000', 'strap') = pg_temp.k('Hublot', 'BR999.100.80.03.0000.0355', 'strap'), 'hublot straps: colour';
  assert pg_temp.k('Gerald Charles', 'STR_RUB-91_STD', 'strap') = pg_temp.k('Gerald Charles', 'STR_RUB-92_STD', 'strap'), 'gerald charles rubber straps: colour';
  assert pg_temp.k('Messika', '99018-L', 'strap') = pg_temp.k('Messika', '99018-SM', 'strap'), 'messika strap: size';
  assert not (cat_fold_key('Messika', '99000-SG', 'clasp', null, null, null)->>'sure')::boolean, 'messika buckle: the letters are not known';
  -- nothing to say
  foreach v in array array['Hublot', 'Genius', 'Palmiero'] loop
    assert pg_temp.k(v, 'AZ9001B', 'watch') is null, format('a watch keeps its own card: %s', v);
  end loop;
  assert pg_temp.k('Zz New Brand', 'AZ9001B', 'ring') is null and pg_temp.k(null, 'AZ9001B', 'ring') is null and pg_temp.k('Messika', '99075', 'ring') is null, 'no rule, nothing folds';
  assert pg_temp.k('Palmiero', null, 'ring') is null and pg_temp.k('Palmiero', ' ', 'ring') is null and pg_temp.k('Palmiero', 'AZ9001B', null) is null, 'empty cells';
  assert pg_temp.k('Palmiero', ' az9001 b ', 'ring') = pg_temp.k('Palmiero', 'AZ9001B', 'ring'), 'spaces and small letters';
end $$;
select 'cat_t8 fold key ok';
rollback;
