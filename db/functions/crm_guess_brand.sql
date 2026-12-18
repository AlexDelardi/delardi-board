-- public.crm_guess_brand(p_item text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_guess_brand(p_item text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when t ~ 'messika|\mmy move\M|glam.?azone' then 'Messika'
    when t ~ 'bvlgari|bulgari|serpenti|\mocto\M|lucea|\mdiva\M|b\.zero' then 'Bulgari'
    when t ~ 'hublot|big bang|classic fusion' then 'Hublot'
    when t ~ 'girard|perregaux|laureato|cat eye|gp 1966|free bridge' then 'Girard-Perregaux'
    when t ~ 'stephen webster|thorn embrace' then 'Stephen Webster'
    when t ~ 'palmiero' then 'Palmiero'
    when t ~ 'leo pizzo' then 'Leo Pizzo'
    when t ~ 'dinh van|menottes' then 'Dinh Van'
    when t ~ 'chronoswiss' then 'Chronoswiss'
    when t ~ 'gerald charles|maestro' then 'Gerald Charles'
    when t ~ 'cyrus|klepcys' then 'Cyrus'
    else null end
  from (select lower(translate(coalesce(p_item, ''), 'ё', 'е')) as t) x
$function$;
revoke execute on function public.crm_guess_brand(text) from public, anon, authenticated;
grant execute on function public.crm_guess_brand(text) to service_role;
