-- public.stk_diff_list(p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_diff_list(p jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with open_all as (
    select d.diff_id, d.piece_id, o.brand, o.serial, o.article, d.field, d.ours, d.colibri, d.raised_at
      from ops_colibri_diffs d join ops_pieces o on o.piece_id = d.piece_id
     where d.status = 'open'),
  f as (
    select * from open_all a
     where (nullif(btrim(p->>'brand'), '') is null or a.brand = btrim(p->>'brand'))
       and (nullif(btrim(p->>'field'), '') is null or a.field = btrim(p->>'field'))),
  pg as (select greatest(coalesce(nullif(p->>'page', '')::int, 1), 1) n)
  select jsonb_build_object(
    'total', (select count(*) from f),
    'open_all', (select count(*) from open_all),
    'open_by_field', coalesce((select jsonb_object_agg(x.field, x.n) from (select field, count(*) n from open_all group by field) x), '{}'::jsonb),
    'brands', coalesce((select jsonb_agg(b order by b) from (select distinct brand b from open_all) x), '[]'::jsonb),
    'page', (select n from pg), 'per_page', 100,
    'rows', coalesce((select jsonb_agg(to_jsonb(r)) from (
               select * from f order by brand, serial, field, diff_id limit 100 offset ((select n from pg) - 1) * 100) r), '[]'::jsonb));
$function$;
revoke execute on function public.stk_diff_list(jsonb) from public, anon, authenticated;
grant execute on function public.stk_diff_list(jsonb) to service_role;
