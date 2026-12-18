-- public.cat_match_article(a text, OUT model_id text, OUT variant_id text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_match_article(a text, OUT model_id text, OUT variant_id text)
 RETURNS record
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with k as (select upper(regexp_replace(coalesce(a, ''), '[\s\-]+', '', 'g')) k)
  select coalesce(v.model_id, m.model_id, al.model_id), coalesce(v.variant_id, al.variant_id)
  from k
  -- (a colour of a design Colibri still sends comes before the same colour of a gone design)
  left join lateral (select cv.variant_id, cv.model_id from cat_variants cv left join cat_models cm on cm.model_id = cv.model_id
                     where upper(regexp_replace(cv.variant_id, '[\s\-]+', '', 'g')) = k.k
                     order by (cm.gone_since is not null), cv.sort_order limit 1) v on true
  left join lateral (select model_id from cat_models where model_id = k.k limit 1) m on true
  left join lateral (select x.model_id, x.variant_id from cat_article_alias x where upper(x.article) = k.k limit 1) al on true;
$function$;
revoke execute on function public.cat_match_article(text) from public, anon, authenticated;
grant execute on function public.cat_match_article(text) to service_role;
