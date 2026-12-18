-- public.stk_order_key(p_brand text, p_article text, r jsonb, d jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_order_key(p_brand text, p_article text, r jsonb, d jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_code text := upper(stk_cell(r->'colibri'->>'Код цвета'));
begin
  if d ? 'variant_id' then return 'V|' || (d->>'variant_id'); end if;
  if d->>'reason' = 'new_colour' then return 'C|' || (d->>'model_id') || '|' || coalesce(v_code, ''); end if;
  if d->>'reason' = 'no_design' and p_brand is not null and p_article is not null then
    return 'N|' || ops_brand_key(p_brand) || '|' || regexp_replace(upper(btrim(p_article)), '[^0-9A-ZА-Я]', '', 'g') || '|' || coalesce(v_code, '');
  end if;
  return null;
end $function$;
revoke execute on function public.stk_order_key(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.stk_order_key(text, text, jsonb, jsonb) to service_role;
