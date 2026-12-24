-- public.cat_fold_label(p_brand text, p_article text, p_retail text, p_colour text, p_carat text, p_strap text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_label(p_brand text, p_article text, p_retail text, p_colour text, p_carat text, p_strap text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- What tells a version from its sisters on a Catalogue card: {gold, by_carat, carat, grade, size, strap}, only what applies.
-- by_carat: the brand's versions differ in carat, whether or not the carat is on file.
declare
  b text := ops_brand_key(p_brand); a text := upper(regexp_replace(coalesce(p_article, ''), '\s', '', 'g'));
  c text := replace(upper(btrim(coalesce(p_colour, ''))), 'RG', 'PG'); m text[]; ct numeric; r jsonb := '{}'::jsonb;
begin
  if p_retail in ('strap', 'clasp') then
    -- Messika writes a strap's size (SM, L) or a buckle's letters where the gold stands
    if b = 'messika' then return jsonb_strip_nulls(jsonb_build_object('size', nullif(c, ''))); end if;
    return jsonb_strip_nulls(jsonb_build_object('strap', nullif(btrim(p_strap), '')));
  end if;
  if c in ('WG', 'YG', 'PG') then r := jsonb_build_object('gold', c); end if;
  if b <> 'fabiocollection' then return r; end if;
  if p_carat ~ '^\s*[0-9]+([.,][0-9]+)?\s*$' then ct := replace(p_carat, ',', '.')::numeric; end if;
  -- the halo designs: our field holds the side stones, the reference the centre stone (#.50. half a carat, #100. one); a pair of earrings holds two
  m := regexp_match(a, '^(AC088|AS008|CI079|OR082)#([0-9]{3}|[.][0-9]{1,2})[.]');
  if m is not null then
    ct := case when m[2] like '.%' then ('0' || m[2])::numeric else m[2]::numeric / 100 end * case when m[1] = 'OR082' then 2 else 1 end;
  end if;
  -- .2 before the gold: the better of the brand's two grades. Digits after the finish: the ring size or the length
  return jsonb_strip_nulls(r || jsonb_build_object('by_carat', true, 'carat', trim_scale(nullif(ct, 0)), 'grade', case when a ~ '[.]2(O|MO|NO)[BRG]' then 'VS' end,
                                                   'size', (regexp_match(a, '(?:LU|RN)([0-9]{2})$'))[1]));
end $function$;
revoke execute on function public.cat_fold_label(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.cat_fold_label(text, text, text, text, text, text) to service_role;
