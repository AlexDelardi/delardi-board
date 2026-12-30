-- public.lbl_list(p_actor text, p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.lbl_list(p_actor text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me        jsonb := lbl_me(p_actor);
  v_which   text := coalesce(p->>'which', '');
  v_brand   text := nullif(p->>'brand', '');
  v_arrival text := nullif(p->>'arrival', '');
  v_q       text := btrim(coalesce(p->>'q', ''));
  v_code    text := regexp_replace(v_q, '\s', '', 'g');
  v_like    text;
  v_ids     uuid[];
begin
  -- The pieces in store for the Labels page, at most 500 of them, and how many there are in all.
  -- "which": no_tag (no print on record; the start, also for a word that is none of the three), price_changed (the
  -- newest print has another price than today's) or all. "brand" and "arrival" are taken as lbl_start gives them.
  if v_which not in ('price_changed', 'all') then v_which := 'no_tag'; end if;
  -- "pieces": an array of piece ids. When the key is there, the answer is those of them that are in store now, whatever
  -- their tag, and the other keys are not looked at. An element that is no uuid is passed over; an empty array, or
  -- anything that is no array, names no piece.
  if p->'pieces' is not null then
    v_ids := case when jsonb_typeof(p->'pieces') = 'array' then array(
      select case when e #>> '{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (e #>> '{}')::uuid end
        from jsonb_array_elements(p->'pieces') e) else '{}' end;
    v_which := 'all'; v_brand := null; v_arrival := null; v_q := ''; v_code := '';
  end if;
  -- "q": twelve digits, however they are spaced, are a tag code and must be a piece's whole code. Anything else is a
  -- part of the serial or of the article, in any case, or the whole barcode; "\", "%" and "_" stand for themselves.
  if v_code ~ '^[0-9]{12}$' then
    v_q := null;
  else
    v_code := null;
    if v_q = '' then v_q := null; else v_like := '%' || regexp_replace(v_q, '([\\%_])', '\\\1', 'g') || '%'; end if;
  end if;
  return (
    with f as materialized (
      select x.*, case when x.prints = 0 then 'none' when x.last_price is distinct from x.price_uzs then 'price_changed' else 'ok' end as tag
        from lbl_rows() x
       where (v_ids is null or x.piece_id = any(v_ids))
         and (v_brand is null or x.brand = v_brand)
         and (v_arrival is null or x.brand || '|' || coalesce(to_char(x.arrived, 'YYYY-MM-DD'), '') = v_arrival)
         and (v_code is null or x.tag_code = v_code)
         and (v_q is null or x.serial ilike v_like escape '\' or x.article ilike v_like escape '\' or x.barcode = v_q)
    ), w as (
      select f.*, row_number() over (order by f.brand, f.arrived desc nulls last, f.article, f.serial, f.tag_code) as rn
        from f
       where v_which = 'all' or (v_which = 'price_changed' and f.tag = 'price_changed') or (v_which = 'no_tag' and f.tag = 'none')
    )
    select jsonb_build_object(
      'total', (select count(*) from w),
      -- a piece is written the same way in lbl_record
      'pieces', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'piece_id', w.piece_id, 'tag_code', w.tag_code, 'brand', w.brand, 'article', w.article, 'serial', w.serial,
                 'size', w.size, 'state', w.state, 'price_uzs', w.price_uzs, 'barcode', w.barcode, 'name_ru', w.name_ru,
                 'category', w.category, 'retail_category', w.retail_category, 'metal_keys', to_jsonb(w.metal_keys),
                 'carat', w.carat, 'arrived', w.arrived, 'tag', w.tag,
                 'last', case when w.prints > 0 then jsonb_build_object('at', w.last_at, 'by', w.last_by, 'layout', w.last_layout, 'price_uzs', w.last_price) end,
                 'prints', w.prints) order by w.rn)
          from w where w.rn <= 500), '[]'::jsonb)));
end $function$;
revoke execute on function public.lbl_list(text, jsonb) from public, anon, authenticated;
grant execute on function public.lbl_list(text, jsonb) to service_role;
