-- public.perf_managers(p_actor text, p_month date)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_managers(p_actor text, p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_this  date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  v_month date := coalesce(date_trunc('month', p_month)::date, v_this);
begin
  perform perf_manager_gate(p_actor);
  return jsonb_build_object('month', v_month, 'this_month', v_this, 'month_over', v_today >= (v_month + interval '1 month')::date,
    'people', coalesce((select jsonb_agg(jsonb_build_object('person_id', u.id, 'name', u.name) order by lower(u.name), u.id)
                          from board_users u where u.active), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('store_id', s.store_id, 'name', s.name) order by s.store_id)
                          from ops_stores s where s.active), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(perf_manager_card_json(c.card_id, p_actor) order by lower(u.name), c.card_id)
                         from perf_manager_cards c join board_users u on u.id = c.person_id where c.month = v_month), '[]'::jsonb));
end $function$;
revoke execute on function public.perf_managers(text, date) from public, anon, authenticated;
grant execute on function public.perf_managers(text, date) to service_role;
