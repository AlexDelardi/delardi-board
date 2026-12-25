-- public.ntc_list(p_actor text, p_kind text, p_limit integer, p_before bigint)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.ntc_list(p_actor text, p_kind text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_before bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare me jsonb := acc_me(p_actor); lim int := least(greatest(coalesce(p_limit, 50), 1), 200); v_at timestamptz;
begin
  -- p_before: the notices after this one in the list (older). One that is gone meanwhile: those with a lower number.
  select n.created_at into v_at from sec_notices n where n.id = p_before;
  return jsonb_build_object(
    'unread', (select count(*) from sec_notices where read_at is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'created_at', x.created_at, 'kind', x.kind, 'body', x.body, 'data', x.data,
                        'ip', x.ip, 'person', x.person, 'read', x.read_at is not null) order by x.created_at desc, x.id desc)
                      from (select n.* from sec_notices n
                             where (p_kind is null or n.kind = p_kind)
                               and (p_before is null or (v_at is null and n.id < p_before) or (n.created_at, n.id) < (v_at, p_before))
                             order by n.created_at desc, n.id desc limit lim) x), '[]'::jsonb));
end $function$;
revoke execute on function public.ntc_list(text, text, integer, bigint) from public, anon, authenticated;
grant execute on function public.ntc_list(text, text, integer, bigint) to service_role;
