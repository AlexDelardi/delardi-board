-- public.cat_txn_display(p_model text, p_variant text, p_item text, OUT variant_id text, OUT name_ru text, OUT name_en text, OUT thumb_url text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_txn_display(p_model text, p_variant text, p_item text, OUT variant_id text, OUT name_ru text, OUT name_en text, OUT thumb_url text)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m record; code text; cnt int; enr_ru text; enr_en text; sib_ru text; sib_en text;
  col_ru text; col_en text; type_ru text; type_en text; label text;
  base constant text := 'https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/';
begin
  variant_id := p_variant;
  if p_model is null then return; end if;
  select * into m from cat_models where model_id = p_model;
  if not found then return; end if;
  select count(*) into cnt from cat_variants v where v.model_id = p_model;
  -- The colour sold, read from Colibri's own words when the article does not say it.
  if variant_id is null and cnt > 1 then
    code := case when p_item ~* 'бел' then 'WG' when p_item ~* '(розов|красн)' then 'PG'
                 when p_item ~* '(жёлт|желт)' then 'YG' end;
    if code is not null then
      select v.variant_id into variant_id from cat_variants v
        where v.model_id = p_model and (upper(v.variant_id) like '%' || code or (code = 'PG' and upper(v.variant_id) like '%RG'))
        order by v.sort_order limit 1;
    end if;
  elsif variant_id is null then
    select v.variant_id into variant_id from cat_variants v where v.model_id = p_model limit 1;
  end if;
  if variant_id is not null then
    code := upper(substring(variant_id from '(WG|YG|PG|RG)$'));
    col_ru := case code when 'WG' then 'белое золото' when 'YG' then 'жёлтое золото' when 'PG' then 'розовое золото' when 'RG' then 'розовое золото' end;
    col_en := case code when 'WG' then 'white gold' when 'YG' then 'yellow gold' when 'PG' then 'rose gold' when 'RG' then 'rose gold' end;
    -- 1. the researched name of the colour sold
    select max(a.value) filter (where a.key = 'name_ru'), max(a.value) filter (where a.key = 'name_en')
      into enr_ru, enr_en from cat_attributes a where a.variant_id = cat_txn_display.variant_id and a.key in ('name_ru','name_en') and a.flag <> 'colibri_only';
  end if;
  -- 2. a sibling colour's researched name, its metal swapped for the colour sold (or dropped)
  if enr_ru is null or enr_en is null then
    select max(a.value) filter (where a.key = 'name_ru'), max(a.value) filter (where a.key = 'name_en')
      into sib_ru, sib_en from cat_attributes a join cat_variants v using (variant_id)
      where v.model_id = p_model and a.key in ('name_ru','name_en') and a.flag <> 'colibri_only';
    if sib_ru is not null and enr_ru is null then
      enr_ru := case when cnt > 1 and sib_ru ~ ',[^,]*золот[^,]*$' then regexp_replace(sib_ru, ',[^,]*$', '') || coalesce(', ' || col_ru, '') else sib_ru end;
    end if;
    if sib_en is not null and enr_en is null then
      enr_en := case when cnt > 1 and sib_en ~* ',[^,]*gold[^,]*$' then regexp_replace(sib_en, ',[^,]*$', '') || coalesce(', ' || col_en, '') else sib_en end;
    end if;
  end if;
  -- 3. type, brand and model or collection
  if enr_ru is null or enr_en is null then
    label := coalesce(m.model_name, m.collection);
    if label is not null then
      type_ru := case m.retail_category when 'ring' then 'Кольцо' when 'earrings' then 'Серьги' when 'necklace' then 'Колье'
        when 'bracelet' then 'Браслет' when 'cufflinks' then 'Запонки' when 'watch' then 'Часы' when 'strap' then 'Ремешок'
        when 'clasp' then 'Застёжка' when 'bracelet_element' then 'Элемент браслета' end;
      type_en := case m.retail_category when 'ring' then 'ring' when 'earrings' then 'earrings' when 'necklace' then 'necklace'
        when 'bracelet' then 'bracelet' when 'cufflinks' then 'cufflinks' when 'watch' then 'watch' when 'strap' then 'strap'
        when 'clasp' then 'clasp' when 'bracelet_element' then 'bracelet element' end;
      enr_ru := coalesce(enr_ru, concat_ws(' ', type_ru, m.brand, label) || coalesce(', ' || col_ru, ''));
      enr_en := coalesce(enr_en, concat_ws(' ', m.brand, label, type_en) || coalesce(', ' || col_en, ''));
    end if;
  end if;
  name_ru := enr_ru; name_en := enr_en;
  -- the colour's first photo, else the model's
  select base || p.path_thumb into thumb_url from cat_photos p
    where p.model_id = p_model and (p.variant_id = cat_txn_display.variant_id or p.variant_id is null)
    order by (p.variant_id is null), p.ord limit 1;
  if thumb_url is null and m.image_key is not null then thumb_url := base || m.image_key; end if;
end $function$;
revoke execute on function public.cat_txn_display(text, text, text) from public, anon, authenticated;
grant execute on function public.cat_txn_display(text, text, text) to service_role;
