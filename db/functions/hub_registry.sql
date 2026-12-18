-- public.hub_registry()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.hub_registry()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'aliases', to_jsonb(t.aliases),
    'name', jsonb_build_object('en', t.name_en, 'ru', t.name_ru),
    'short', jsonb_build_object('en', t.short_en, 'ru', t.short_ru),
    'desc', jsonb_build_object('en', t.desc_en, 'ru', t.desc_ru),
    'art', t.art, 'no_right', t.no_right) order by t.position), '[]'::jsonb)
  from public.app_tools t where t.active
$function$;
revoke execute on function public.hub_registry() from public, anon, authenticated;
grant execute on function public.hub_registry() to service_role;
