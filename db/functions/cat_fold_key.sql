-- public.cat_fold_key(p_brand text, p_article text, p_retail text, p_name text, p_stones text[], p_colour text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_key(p_brand text, p_article text, p_retail text, p_name text, p_stones text[], p_colour text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- What a brand's reference says about the design: {key, design_no, carat, sure}, or null when nothing of it may fold
-- (a watch, a brand without a rule, a reference the rule cannot read). Two references of one brand and type with one
-- key look like versions of one design. carat: the versions differ in carat, so price and carat say nothing against
-- a fold. sure false: the number alone never settles it.
declare
  b text := ops_brand_key(p_brand); a text := upper(regexp_replace(coalesce(p_article, ''), '\s', '', 'g')); m text[];
  k text; no text; v_carat boolean := false; v_sure boolean := true; v_set text; v_rest text;
begin
  if a = '' or p_retail is null or p_retail = 'watch' then return null; end if;
  v_set := case when p_stones is null then '?' when cardinality(p_stones) = 0 then 'plain' else 'set' end;
  case b
  when 'fabiocollection' then                       -- ZZ901#.25.3OBLU: design # carat, quality, gold, ring size
    m := regexp_match(a, '^([A-Z]+[0-9]+)#(.+)$');
    if m is null then return null; end if;
    v_carat := true; no := m[1]; v_rest := m[2]; k := no;
    m := regexp_match(v_rest, '^(CUO|GOC|NAV|OVA)');       -- heart, pear, marquise, oval stones
    if m is not null then no := no || '#' || m[1]; k := no;
    elsif v_rest ~ 'NO[BRG](RN|LU)' then no := no || ' black'; k := no;           -- black diamonds
    elsif v_rest ~ 'MO[BRG](RN|LU)' then no := no || ' champagne'; k := no;       -- champagne diamonds
    end if;
  when 'stephenwebster' then                        -- WZ9001-WG-WD: design, gold, stones, size
    m := regexp_match(a, '^([A-Z]+[0-9]+)-(.+)$');
    if m is null then return null; end if;
    no := m[1];
    select string_agg(t, '-' order by o) into v_rest from unnest(string_to_array(m[2], '-')) with ordinality u(t, o)
     where t not in ('WG', 'YG', 'RG', 'XX', 'XXX', 'GM');
    no := no || coalesce('-' || v_rest, '');
    k := no || case when (select count(distinct t) from unnest(string_to_array(m[2], '-')) t where t in ('WG', 'YG', 'RG')) > 1 then '|two golds' else '' end;
  when 'palmiero' then                              -- AZ9001R: design, gold (B, R, G; GB and RB two golds), size M
    m := regexp_match(a, '^([A-Z]+[0-9]+)(GB|RB|B|R|G)M?(/[0-9])?$');
    if m is null then return null; end if;
    no := m[1]; k := no;
  when 'leopizzo' then                              -- 99001D1: design, gold (B, C, D; BG two golds), rows; BZ* sapphires
    m := regexp_match(a, '^([0-9]+)(BZ\*|BG|B|C|D)(M|[0-9])?$');
    if m is null then return null; end if;
    no := m[1] || coalesce('/' || m[3], '') || case when m[2] = 'BZ*' then ' sapphire' else '' end;
    k := no || case when m[2] = 'BG' then '|two golds' else '' end;
  when 'chimento' then                              -- 1B99001B12170: design, stones (ZZ plain), gold, length
    m := regexp_match(a, '^(1[A-Z][A-Z0-9]{5})(..)(.)(...)$');
    if m is null then return null; end if;
    no := m[1] || case when m[2] = 'ZZ' then ' plain' else '' end;
    k := no || case when substr(no, 2, 1) in ('G', 'B') then '|' || m[4] else '' end;
  when 'dinhvan' then                               -- the number does not tell the design: the name does, and never alone
    if p_name is null then return null; end if;
    no := a; v_sure := false;
    select string_agg(w, ' ' order by w) into v_rest
      from regexp_split_to_table(btrim(regexp_replace(replace(replace(lower(p_name), 'œ', 'oe'), 'dinh van', ''), '[^a-z0-9à-ÿ]+', ' ', 'g')), ' ') w;
    k := v_rest || '|' || v_set || '|' || case when upper(p_colour) in ('WG', 'YG', 'PG', 'RG') then 'gold' else coalesce(upper(p_colour), '?') end;
  when 'hublot' then                                -- straps only: BR999.100.80…
    if p_retail <> 'strap' or position('.' in a) < 2 then return null; end if;
    no := split_part(a, '.', 1); k := no;
  when 'geraldcharles' then                         -- the rubber straps: STR_RUB-91_STD
    if p_retail <> 'strap' or a !~ '^STR_RUB-' then return null; end if;
    no := 'STR_RUB'; k := no;
  when 'messika' then                               -- its golds are colours of one reference already; straps and buckles
    if p_retail not in ('strap', 'clasp') or position('-' in a) < 2 then return null; end if;
    no := split_part(a, '-', 1); k := no; v_sure := p_retail = 'strap';
  else return null;
  end case;
  return jsonb_build_object('key', p_retail || '|' || k, 'design_no', no, 'carat', v_carat, 'sure', v_sure);
end $function$;
revoke execute on function public.cat_fold_key(text, text, text, text, text[], text) from public, anon, authenticated;
grant execute on function public.cat_fold_key(text, text, text, text, text[], text) to service_role;
