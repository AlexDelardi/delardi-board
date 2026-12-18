-- public.perf_manager_card_stored(p_card bigint, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.perf_manager_card_stored(p_card bigint, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare j jsonb;
begin
  perform perf_manager_gate(p_actor);
  select jsonb_build_object('card_id', c.card_id, 'person_id', c.person_id, 'month', c.month, 'currency', c.currency,
           'start_date', c.start_date, 'end_date', c.end_date, 'stores', to_jsonb(c.stores), 'note', c.note, 'bonus', c.bonus, 'paid', c.paid,
           'lines', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'label', l.label, 'label_ru', l.label_ru,
                                                'weight_pct', l.weight_pct, 'config', l.config) order by l.pos)
                                from perf_manager_lines l where l.card_id = c.card_id), '[]'::jsonb))
    into j from perf_manager_cards c where c.card_id = p_card;
  return j;
end $function$;
revoke execute on function public.perf_manager_card_stored(bigint, text) from public, anon, authenticated;
grant execute on function public.perf_manager_card_stored(bigint, text) to service_role;
