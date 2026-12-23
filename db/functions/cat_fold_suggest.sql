-- public.cat_fold_suggest(p_row jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_suggest(p_row jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Where a reference belongs: {result: joins | check | new, fold_id, with, reasons, key, design_no}. Reads only.
-- p_row: {model_id (when it is in the Catalogue), brand, article, retail_category, name, stone_keys, colours, strap,
-- carat, price}. Any doubt is a check, never a join.
declare
  b text := ops_brand_key(p_row->>'brand'); v_me text := p_row->>'model_id'; v_stones text[]; k jsonb; v_five text;
  v_with text[]; v_folds bigint[]; v_apart text[]; v_why text[] := '{}'; v_lo numeric; v_hi numeric; v_row jsonb; v_rows jsonb := '[]'::jsonb;
  v_name text;
begin
  if jsonb_typeof(p_row->'stone_keys') = 'array' then
    v_stones := array(select jsonb_array_elements_text(p_row->'stone_keys'));
  end if;
  k := cat_fold_key(p_row->>'brand', p_row->>'article', p_row->>'retail_category', p_row->>'name', v_stones, p_row->'colours'->>0);
  if k is null then return '{"result":"new","with":[],"reasons":[]}'::jsonb; end if;

  -- the references with this key; the ones a person set apart, and the ones still in question, do not speak for the design
  select array_agg(f.model_id order by f.model_id) filter (where f.state in ('alone', 'joined')),
         array_agg(distinct f.fold_id) filter (where f.fold_id is not null),
         array_agg(f.model_id order by f.model_id) filter (where f.state in ('apart', 'check'))
    into v_with, v_folds, v_apart
    from cat_fold_members f join cat_models m using (model_id)
   where f.brand_key = b and f.rule_key = k->>'key' and f.model_id is distinct from v_me;
  if b = 'dinhvan' then
    -- the first five digits and the name must agree; one of the two is a question
    v_five := left(regexp_replace(upper(p_row->>'article'), '\s', '', 'g'), 5);
    if v_with is not null and exists (select 1 from cat_models m where m.model_id = any(v_with) and left(m.article, 5) <> v_five) then
      v_why := v_why || 'name_or_number'::text;
    elsif v_with is null then
      select array_agg(f.model_id order by f.model_id) into v_with
        from cat_fold_members f join cat_models m using (model_id)
       where f.brand_key = b and f.model_id is distinct from v_me and f.state in ('alone', 'joined') and left(m.article, 5) = v_five
         and m.retail_category = p_row->>'retail_category';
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
  if cardinality(v_folds) > 1 then v_why := v_why || 'two_folds'::text; end if;

  -- our stones say "sapphire", not its colour, so coloured stones are always a question
  if exists (select 1 from unnest(v_stones) s where s not in ('diamond', 'lab_diamond')) then v_why := v_why || 'coloured_stones'::text; end if;
  if not (k->>'carat')::boolean then
    select jsonb_agg(cat_fold_row(x)) into v_rows from unnest(v_with) x;
    select min(p), max(p) into v_lo, v_hi from (select (p_row->>'price')::numeric p union all select (r->>'price')::numeric from jsonb_array_elements(v_rows) r) z where p > 0;
    if v_hi > v_lo * 1.25 then v_why := v_why || 'price_gap'::text; end if;
    select min(c), max(c) into v_lo, v_hi from (select (p_row->>'carat')::numeric c union all select (r->>'carat')::numeric from jsonb_array_elements(v_rows) r) z where c > 0;
    if v_hi > v_lo * 1.15 and v_hi - v_lo > 0.015 then v_why := v_why || 'carat_differs'::text; end if;
    -- other stones, or stones on file for one only
    if p_row->>'retail_category' not in ('strap', 'clasp') and exists (select 1 from jsonb_array_elements(v_rows) r
         where array(select jsonb_array_elements_text(r->'stone_keys') order by 1) is distinct from array(select x from unnest(v_stones) x order by 1)) then
      v_why := v_why || 'stones_differ'::text;
    end if;
    -- two versions need two different buttons: the gold, or a strap's colour
    if p_row->>'retail_category' = 'strap' then
      if b <> 'messika' and (p_row->>'strap' is null or exists (select 1 from jsonb_array_elements(v_rows) r where r->>'strap' is null or r->>'strap' = p_row->>'strap')) then
        v_why := v_why || 'same_button'::text;
      end if;
    elsif jsonb_array_length(coalesce(p_row->'colours', '[]'::jsonb)) = 0
          or exists (select 1 from jsonb_array_elements(v_rows) r where jsonb_array_length(r->'colours') = 0
                       or exists (select 1 from jsonb_array_elements_text(r->'colours') c where p_row->'colours' ? c)) then
      v_why := v_why || 'same_button'::text;
    end if;
    -- one design has one name; a missing name says nothing
    if b <> 'dinhvan' and p_row->>'retail_category' <> 'strap' then
      v_name := lower(btrim(p_row->>'name'));
      if exists (select 1 from jsonb_array_elements(v_rows) r where lower(btrim(r->>'name')) <> v_name) then v_why := v_why || 'name_differs'::text; end if;
    end if;
  end if;
  return jsonb_build_object('result', case when cardinality(v_why) = 0 then 'joins' else 'check' end, 'fold_id', case when cardinality(v_folds) = 1 then v_folds[1] end,
                            'with', to_jsonb(v_with), 'reasons', to_jsonb(v_why), 'key', k->>'key', 'design_no', k->>'design_no');
end $function$;
revoke execute on function public.cat_fold_suggest(jsonb) from public, anon, authenticated;
grant execute on function public.cat_fold_suggest(jsonb) to service_role;
