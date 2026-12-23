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
-- It is written in the log as an answer about the one that stays, so it can be undone there.
declare v_to text; v_row jsonb; v cat_fold_members;
begin
  if old.decided_by is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('cat_fold'));
  select a.model_id into v_to from cat_article_alias a where a.article = old.model_id and a.model_id <> old.model_id;
  v_row := cat_fold_row(v_to);
  if v_row is null then return null; end if;
  insert into cat_fold_members(model_id, brand_key, rule_key, read_as, state)
    values (v_to, ops_brand_key(v_row->>'brand'), cat_fold_row_key(v_row), v_row->>'read_as', 'alone') on conflict (model_id) do nothing;
  select * into v from cat_fold_members f where f.model_id = v_to;
  if v.decided_by is not null or old.state not in ('joined', 'apart') then return null; end if;
  insert into cat_fold_log(actor, model_id, answer, was) values (old.decided_by, v_to, case old.state when 'apart' then 'apart' else 'join' end,
    jsonb_build_object('rows', (select jsonb_agg(to_jsonb(f)) from cat_fold_members f where f.model_id = v_to or f.fold_id = v.fold_id), 'folds', coalesce((select jsonb_agg(to_jsonb(d)) from cat_folds d where d.fold_id = v.fold_id), '[]'::jsonb), 'carried_from', old.model_id));
  update cat_fold_members f set fold_id = old.fold_id, state = old.state, suggested = '{}', reasons = '{}', decided_by = old.decided_by, decided_at = old.decided_at
   where f.model_id = v_to;
  return null;
end
$function$;
revoke execute on function public.cat_fold_carry() from public, anon, authenticated;
grant execute on function public.cat_fold_carry() to service_role;
