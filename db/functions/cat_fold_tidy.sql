-- public.cat_fold_tidy()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_tidy()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- A fold with fewer than two references is no fold: its last reference stands alone again, and the empty fold goes.
begin
  update cat_fold_members f set fold_id = null, state = 'alone', suggested = '{}', reasons = '{}', decided_by = null
   where f.fold_id in (select x.fold_id from cat_fold_members x where x.fold_id is not null group by x.fold_id having count(*) < 2);
  delete from cat_folds d where not exists (select 1 from cat_fold_members f where f.fold_id = d.fold_id);
end $function$;
revoke execute on function public.cat_fold_tidy() from public, anon, authenticated;
grant execute on function public.cat_fold_tidy() to service_role;
