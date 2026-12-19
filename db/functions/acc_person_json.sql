-- public.acc_person_json(p_person uuid)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_person_json(p_person uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('person_id', u.id, 'name', u.name, 'active', u.active, 'role', u.role, 'rep', u.crm_rep_label, 'sells', u.sells,
    'test', u.name ilike 'Claude%' or u.name ilike 'QA %',
    'passcode', case when u.signin_hash like 'none:%' then 'none' when u.passcode_enc is not null then 'viewable' else 'earlier' end, 'passcode_set_at', u.passcode_set_at,
    'last_login', (select max(l.at) from usage_logins l where l.who = u.name),
    'rights', (select jsonb_object_agg(k, coalesce((to_jsonb(u)->>k)::boolean, false)) from unnest(acc_right_keys()) k))
  from board_users u where u.id = p_person
$function$;
revoke execute on function public.acc_person_json(uuid) from public, anon, authenticated;
grant execute on function public.acc_person_json(uuid) to service_role;
