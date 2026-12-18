-- public.crm_guess_category(p_item text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_guess_category(p_item text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when t = '' then 'Unassigned'
    when t ~ '^(наручные )?час' then 'Watch'
    when t ~ '^(мини-)?серьг' then 'Earrings'
    when t ~ '^(кольц|обручальн|помолвочн)' then 'Ring'
    when t ~ '^(колье|подвеск|чокер)' then 'Necklace / pendant'
    when t ~ '^(теннисный )?браслет' then 'Bracelet'
    when t ~ '^запонк' then 'Brooch / other'
    when t ~ '(ремеш|ремщок|застежк|boucle)' and t !~ '(час|циферблат|корпус|watch|\d\s?(мм|mm)\M|big bang|fusion)' then 'Jewellery – other'
    when t ~ '(час|watch|циферблат|корпус|хронограф|кварц|автоматич|big bang|classic fusion|laureato|\d\s?(мм|mm)\M)' then 'Watch'
    when t ~ '(серьг|earring|пусет|boucles d.oreilles|\mbo\M)' then 'Earrings'
    when t ~ '(колье|чокер|necklace|лариат|collier|ожерель|\mco\M)' then 'Necklace / pendant'
    when t ~ '(браслет|bracelet|\mbt\M|\mbcl\M)' then 'Bracelet'
    when t ~ '(кольц|перстень|\mring\M|bague|\mbg\M)' then 'Ring'
    when t ~ '(подвес|pendant|кулон)' then 'Necklace / pendant'
    when t ~ '(запонк|брош|cufflink)' then 'Brooch / other'
    else 'Jewellery – other' end
  from (select btrim(lower(translate(coalesce(p_item, ''), 'ё', 'е'))) as t) x
$function$;
revoke execute on function public.crm_guess_category(text) from public, anon, authenticated;
grant execute on function public.crm_guess_category(text) to service_role;
