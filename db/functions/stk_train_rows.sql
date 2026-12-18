-- public.stk_train_rows(p jsonb, p_skip text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_train_rows(p jsonb, p_skip text DEFAULT NULL::text)
 RETURNS TABLE(piece_id uuid, serial text, barcode text, brand text, article text, collection text, model_name text, colour text, size text, category text, state text, state_since timestamp with time zone, price_uzs numeric, store text, store_code text, to_store text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_skip   text := coalesce(p_skip, '');
  v_q      text := btrim(coalesce(p->>'q', ''));
  v_words  text[];
  v_brand  text := nullif(btrim(coalesce(p->>'brand', '')), '');
  v_brands text[] := case when jsonb_typeof(p->'brands') = 'array' and jsonb_array_length(p->'brands') > 0
                          then array(select jsonb_array_elements_text(p->'brands')) end;
  v_cat    text := nullif(btrim(coalesce(p->>'category', '')), '');
  v_store  text := nullif(upper(btrim(coalesce(p->>'store', ''))), '');
  v_stores text[] := case when jsonb_typeof(p->'stores') = 'array' and jsonb_array_length(p->'stores') > 0
                          then array(select upper(x) from jsonb_array_elements_text(p->'stores') x) end;
  v_min    numeric := nullif(btrim(coalesce(p->>'price_min', '')), '')::numeric;
  v_max    numeric := nullif(btrim(coalesce(p->>'price_max', '')), '')::numeric;
  v_states text[] := case when jsonb_typeof(p->'states') = 'array' then array(select jsonb_array_elements_text(p->'states')) end;
begin
  if v_q <> '' then
    select array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%') into v_words
      from regexp_split_to_table(v_q, '\s+') w where w <> '';
  end if;
  return query
  select t.piece_id, t.serial, t.barcode, t.brand, t.article, t.collection, t.model_name, t.colour, t.size, t.category, t.state, t.state_since,
         t.price_uzs::numeric, s.name, s.code, d.name
    from stk_train_pieces t
    join stk_train_stores s on s.store_id = t.store_id
    left join stk_train_stores d on d.store_id = t.to_store_id
   where (v_words is null or not exists (
            select 1 from unnest(v_words) w
             where not (t.serial ilike w escape '\' or coalesce(t.barcode ilike w escape '\', false)
                        or coalesce(t.article ilike w escape '\', false) or t.brand ilike w escape '\'
                        or coalesce(t.collection ilike w escape '\', false) or coalesce(t.model_name ilike w escape '\', false))))
     and (v_skip = 'brand' or ((v_brand is null or t.brand = v_brand) and (v_brands is null or t.brand = any(v_brands))))
     and (v_cat is null or t.category = v_cat)
     and (v_skip = 'store' or ((v_store is null or s.code = v_store) and (v_stores is null or s.code = any(v_stores))))
     and (v_min is null or t.price_uzs >= v_min) and (v_max is null or t.price_uzs <= v_max)
     and (v_skip = 'state' or v_states is null or t.state = any(v_states));
end $function$;
revoke execute on function public.stk_train_rows(jsonb, text) from public, anon, authenticated;
grant execute on function public.stk_train_rows(jsonb, text) to service_role;
