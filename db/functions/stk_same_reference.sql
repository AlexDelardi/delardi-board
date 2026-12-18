-- public.stk_same_reference(p_piece uuid, p_brand text, p_article text, r jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_same_reference(p_piece uuid, p_brand text, p_article text, r jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(regexp_replace(upper(o.article), '[^0-9A-ZА-Я]', '', 'g') = regexp_replace(upper(p_article), '[^0-9A-ZА-Я]', '', 'g'), false)
      or coalesce(o.model_id = stk_row_design(p_brand, p_article, r)->>'model_id', false)
    from ops_pieces o where o.piece_id = p_piece;
$function$;
revoke execute on function public.stk_same_reference(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.stk_same_reference(uuid, text, text, jsonb) to service_role;
