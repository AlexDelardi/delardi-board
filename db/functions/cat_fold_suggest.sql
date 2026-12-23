-- public.cat_fold_suggest(p_row jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_suggest(p_row jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Where a reference belongs: {result: joins | check | new, fold_id, with, reasons, key, design_no, waiting}. Reads only.
-- waiting: only sold-out references with a question of their own are like it.
-- p_row: {model_id (when it is in the Catalogue), brand, article, retail_category, name, stone_keys, colours, strap,
-- carat, price}. Any doubt is a check, never a join: what is compared is every reference the card would then hold.
declare
  b text := ops_brand_key(p_row->>'brand'); v_me text := p_row->>'model_id'; v_type text := p_row->>'retail_category'; v_stones text[]; v_colours jsonb := '[]'::jsonb;
  k jsonb; v_five text; v_with text[]; v_folds bigint[]; v_apart text[]; v_why text[] := '{}'; v_lo numeric; v_hi numeric; v_rows jsonb; v_row jsonb;
  v_num jsonb := '{}'::jsonb; v_waiting boolean; x text; t text;
begin
  -- a file's cells as they come: codes in small letters, numbers with spaces or a comma
  if jsonb_typeof(p_row->'stone_keys') = 'array' then
    v_stones := array(select jsonb_array_elements_text(p_row->'stone_keys') order by 1);
  end if;
  if jsonb_typeof(p_row->'colours') = 'array' then
    select coalesce(jsonb_agg(distinct replace(upper(btrim(c)), 'RG', 'PG')), '[]'::jsonb) into v_colours
      from jsonb_array_elements_text(p_row->'colours') c where nullif(btrim(c), '') is not null;
  end if;
  foreach x in array array['price', 'carat'] loop
    t := replace(regexp_replace(coalesce(p_row->>x, ''), '[\s' || chr(160) || chr(8239) || ']', '', 'g'), ',', '.');
    if t ~ '^[0-9]+([.][0-9]+)?$' then v_num := v_num || jsonb_build_object(x, t::numeric);
    elsif t <> '' then v_why := array['not_readable']; end if;
  end loop;
  k := cat_fold_key(p_row->>'brand', p_row->>'article', v_type, p_row->>'name', v_stones, v_colours->>0);
  if k is null then return '{"result":"new","with":[],"reasons":[]}'::jsonb; end if;
  v_row := jsonb_build_object('fold', null, 'colours', v_colours, 'stones', to_jsonb(v_stones), 'strap', nullif(lower(btrim(p_row->>'strap')), ''),
                              'name', nullif(lower(btrim(p_row->>'name')), '')) || v_num;

  -- the references with this key, read as they are now. The ones a person set apart and the ones in question do not speak
  -- for the design; nor does a sold-out one with a question of its own, while another one does
  with same as materialized (
    select f.*, m.hidden from cat_fold_members f join cat_models m using (model_id)
     where f.brand_key = b and f.rule_key = k->>'key' and f.model_id is distinct from v_me and m.retail_category = v_type and not (m.hidden and f.fold_id is null)),
  z as (select * from same where cat_fold_row_key(cat_fold_row(model_id)) = k->>'key')
  select coalesce(array_agg(z.model_id) filter (where z.state = 'joined' or z.state = 'alone' and z.reasons = '{}'), array_agg(z.model_id) filter (where z.state = 'alone')),
         array_agg(z.model_id order by z.model_id) filter (where z.state in ('apart', 'check')),
         coalesce(bool_and(z.reasons <> '{}') filter (where z.state in ('alone', 'joined')), false)
    into v_with, v_apart, v_waiting from z;
  if b = 'dinhvan' then
    -- the first five digits and the name must agree; one of the two is a question
    v_five := left(regexp_replace(upper(p_row->>'article'), '\s', '', 'g'), 5);
    if v_with is not null and exists (select 1 from cat_models m where m.model_id = any(v_with) and left(m.article, 5) <> v_five) then
      v_why := v_why || 'name_or_number'::text;
    elsif v_with is null then
      select array_agg(f.model_id) into v_with
        from cat_fold_members f join cat_models m using (model_id)
       where f.brand_key = b and f.model_id is distinct from v_me and f.state in ('alone', 'joined') and left(m.article, 5) = v_five
         and m.retail_category = v_type and not (m.hidden and f.fold_id is null);
      if v_with is not null then v_why := v_why || 'name_or_number'::text; end if;
    end if;
  elsif not (k->>'sure')::boolean and v_with is not null then
    v_why := v_why || 'not_readable'::text;
  end if;
  if v_with is null and v_apart is not null then
    v_with := v_apart;
    v_why := v_why || case when exists (select 1 from cat_fold_members f where f.model_id = any(v_apart) and f.state = 'apart') then 'asked_before' else 'in_question' end;
  end if;
  if v_with is null then
    return jsonb_build_object('result', 'new', 'with', '[]'::jsonb, 'reasons', '[]'::jsonb, 'key', k->>'key', 'design_no', k->>'design_no');
  end if;
  -- with everything else on their cards
  select array_agg(distinct f.fold_id) into v_folds from cat_fold_members f where f.model_id = any(v_with) and f.fold_id is not null;
  select array_agg(f.model_id order by f.model_id) into v_with from cat_fold_members f
   where f.model_id is distinct from v_me and (f.model_id = any(v_with) or f.fold_id = any(v_folds));
  if cardinality(v_folds) > 1 then v_why := v_why || 'two_folds'::text; end if;

  select v_row || jsonb_agg(jsonb_build_object('fold', f.fold_id, 'colours', r->'colours', 'strap', r->'strap', 'name', nullif(lower(btrim(r->>'name')), ''),
                    'price', r->'price', 'carat', r->'carat',
                    'stones', case when jsonb_typeof(r->'stone_keys') = 'array' then (select coalesce(jsonb_agg(s order by s), '[]'::jsonb) from jsonb_array_elements_text(r->'stone_keys') s) end))
    into v_rows from cat_fold_members f, cat_fold_row(f.model_id) r where f.model_id = any(v_with);

  if v_type not in ('strap', 'clasp') then
    if exists (select 1 from jsonb_array_elements(v_rows) r where jsonb_typeof(r->'stones') is distinct from 'array') then v_why := v_why || 'not_readable'::text; end if;
    -- our stones say "sapphire", not its colour, so coloured stones are always a question; so are plain next to set
    if exists (select 1 from jsonb_array_elements(v_rows) r, jsonb_array_elements_text(case jsonb_typeof(r->'stones') when 'array' then r->'stones' else '[]' end) s
                where s not in ('diamond', 'lab_diamond')) then v_why := v_why || 'coloured_stones'::text; end if;
    if (select count(distinct r->'stones') from jsonb_array_elements(v_rows) r where jsonb_typeof(r->'stones') = 'array') > 1 then v_why := v_why || 'stones_differ'::text; end if;
  end if;
  if not (k->>'carat')::boolean then
    select min(p), max(p) into v_lo, v_hi from (select (r->>'price')::numeric p from jsonb_array_elements(v_rows) r) z where p > 0;
    if v_hi > v_lo * 1.25 then v_why := v_why || 'price_gap'::text; end if;
    select min(c), max(c) into v_lo, v_hi from (select (r->>'carat')::numeric c from jsonb_array_elements(v_rows) r) z where c > 0;
    if v_hi > v_lo * 1.15 and v_hi - v_lo > 0.015 then v_why := v_why || 'carat_differs'::text; end if;
    -- two versions need two different buttons: the gold, or a strap's colour. Two on one card already are settled
    if b || v_type <> 'messikastrap' and exists (
         select 1 from jsonb_array_elements(v_rows) with ordinality p(r, i) join jsonb_array_elements(v_rows) with ordinality q(r, i) on p.i < q.i
          where not coalesce(p.r->>'fold' = q.r->>'fold', false)
            and case when v_type = 'strap' then coalesce(p.r->>'strap' = q.r->>'strap', true)
                     else p.r->'colours' = '[]' or q.r->'colours' = '[]' or exists (select 1 from jsonb_array_elements_text(p.r->'colours') c where q.r->'colours' ? c) end) then
      v_why := v_why || 'same_button'::text;
    end if;
    -- one design has one name; a missing name says nothing
    if b <> 'dinhvan' and v_type <> 'strap' and exists (
         select 1 from jsonb_array_elements(v_rows) with ordinality p(r, i) join jsonb_array_elements(v_rows) with ordinality q(r, i) on p.i < q.i
          where not coalesce(p.r->>'fold' = q.r->>'fold', false) and p.r->>'name' <> q.r->>'name') then
      v_why := v_why || 'name_differs'::text;
    end if;
  end if;
  v_why := array(select distinct u from unnest(v_why) u order by u);
  return jsonb_build_object('result', case when cardinality(v_why) = 0 then 'joins' else 'check' end, 'fold_id', case when cardinality(v_folds) = 1 then v_folds[1] end,
                            'with', to_jsonb(v_with), 'reasons', to_jsonb(v_why), 'key', k->>'key', 'design_no', k->>'design_no', 'waiting', v_waiting);
end $function$;
revoke execute on function public.cat_fold_suggest(jsonb) from public, anon, authenticated;
grant execute on function public.cat_fold_suggest(jsonb) to service_role;
