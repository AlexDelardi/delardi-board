-- public.cat_fold_carry()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_fold_carry()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- When two sizes of one reference become one (cat_merge_sizes), a person's answer about the one that goes moves to the
-- one that stays, unless that one has an answer of its own. The merge has written the alias before it deletes.
declare v_to text;
begin
  select a.model_id into v_to from cat_article_alias a where a.article = old.model_id and a.model_id <> old.model_id;
  if v_to is not null and old.decided_by is not null and exists (select 1 from cat_models m where m.model_id = v_to) then
    insert into cat_fold_members(model_id, brand_key, rule_key, fold_id, state, decided_by, decided_at)
      values (v_to, old.brand_key, old.rule_key, old.fold_id, old.state, old.decided_by, old.decided_at)
    on conflict (model_id) do update set fold_id = excluded.fold_id, state = excluded.state, suggested = '{}', reasons = '{}',
      decided_by = excluded.decided_by, decided_at = excluded.decided_at where cat_fold_members.decided_by is null;
  end if;
  return null;
end
$function$;
revoke execute on function public.cat_fold_carry() from public, anon, authenticated;
grant execute on function public.cat_fold_carry() to service_role;
