-- public.pos_key_label_ru(p text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_key_label_ru(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case lower(btrim(coalesce(p, '')))
    when '' then null
    when 'ring' then 'Кольцо'
    when 'watch' then 'Часы'
    when 'necklace' then 'Колье'
    when 'earrings' then 'Серьги'
    when 'bracelet' then 'Браслет'
    when 'strap' then 'Ремешок'
    when 'clasp' then 'Застёжка'
    when 'bracelet_element' then 'Элемент браслета'
    when 'cufflinks' then 'Запонки'
    when 'pendant' then 'Подвеска'
    when 'brooch' then 'Брошь'
    when 'white_gold' then 'Белое золото'
    when 'rose_gold' then 'Розовое золото'
    when 'yellow_gold' then 'Жёлтое золото'
    when 'gold' then 'Золото'
    when 'steel' then 'Сталь'
    when 'rubber' then 'Каучук'
    when 'leather' then 'Кожа'
    when 'titanium' then 'Титан'
    when 'ceramic' then 'Керамика'
    when 'silver' then 'Серебро'
    when 'aluminium' then 'Алюминий'
    when 'carbon' then 'Карбон'
    when 'platinum' then 'Платина'
    else pos_key_label(p) end
$function$;
revoke execute on function public.pos_key_label_ru(text) from public, anon, authenticated;
grant execute on function public.pos_key_label_ru(text) to service_role;
