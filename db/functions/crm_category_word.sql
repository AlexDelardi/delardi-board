-- public.crm_category_word(p_type text, p_crm text, p_broad text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_category_word(p_type text, p_crm text, p_broad text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  -- The category of a purchase line in the CRM's words (the words its pages translate). The Catalogue's type of the
  -- design wins (owner's decision, 18 Dec 2026); else the CRM's own category; else the design's broad category.
  select coalesce(
    case lower(btrim(p_type))
      when '' then null
      when 'ring' then 'Ring' when 'necklace' then 'Necklace / pendant' when 'earrings' then 'Earrings'
      when 'bracelet' then 'Bracelet' when 'watch' then 'Watch' when 'strap' then 'Strap' when 'clasp' then 'Clasp'
      when 'bracelet_element' then 'Bracelet element' when 'cufflinks' then 'Cufflinks'
      else initcap(replace(lower(btrim(p_type)), '_', ' ')) end,
    case lower(btrim(p_crm))
      when '' then null when 'unassigned' then null
      when 'jewellery' then 'Jewellery – other' when 'watch' then 'Watch' when 'accessory' then 'Accessory'
      when 'ring' then 'Ring' when 'necklace / pendant' then 'Necklace / pendant' when 'earrings' then 'Earrings'
      when 'bracelet' then 'Bracelet' when 'brooch / other' then 'Brooch / other'
      when 'jewellery – other' then 'Jewellery – other'
      else btrim(p_crm) end,
    case lower(btrim(p_broad))
      when 'jewellery' then 'Jewellery – other' when 'watch' then 'Watch' when 'accessory' then 'Accessory' end,
    nullif(btrim(p_crm), ''))
$function$;
revoke execute on function public.crm_category_word(text, text, text) from public, anon, authenticated;
grant execute on function public.crm_category_word(text, text, text) to service_role;
