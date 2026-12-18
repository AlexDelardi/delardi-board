-- public.pos_check_colibri(p_ticket uuid, p_colibri jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_check_colibri(p_ticket uuid, p_colibri jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_ours text[]; v_theirs text[]; v_net numeric; v_cnet numeric; v_note text[] := '{}';
begin
  select coalesce(array_agg(s order by s), '{}') into v_ours
    from (select upper(btrim(coalesce(o.serial, l.serial_raw))) s
            from ops_ticket_lines l left join ops_pieces o on o.piece_id = l.piece_id
           where l.ticket_id = p_ticket and l.kind = 'sale') x where s is not null and s <> '';
  select coalesce(array_agg(s order by s), '{}') into v_theirs
    from (select upper(btrim(x->>'serial_raw')) s from jsonb_array_elements(coalesce(p_colibri->'lines', '[]'::jsonb)) x
           where coalesce(x->>'kind', 'sale') = 'sale') y where s is not null and s <> '';
  select coalesce(sum(case kind when 'refund' then -net else net end), 0) into v_net from ops_ticket_lines where ticket_id = p_ticket;
  select coalesce(sum(case when x->>'kind' = 'refund' then -(x->>'net')::numeric else (x->>'net')::numeric end), 0) into v_cnet
    from jsonb_array_elements(coalesce(p_colibri->'lines', '[]'::jsonb)) x;
  if v_ours <> v_theirs then
    v_note := v_note || format('pieces: till %s, Colibri %s', coalesce(nullif(array_to_string(v_ours, ', '), ''), 'none'),
                               coalesce(nullif(array_to_string(v_theirs, ', '), ''), 'none'));
  end if;
  if v_net <> v_cnet then v_note := v_note || format('total: till %s, Colibri %s', pos_fmt_uzs(v_net), pos_fmt_uzs(v_cnet)); end if;
  update ops_tickets
     set colibri_check = case when cardinality(v_note) = 0 then 'matched' else 'differs' end,
         colibri_note = nullif(array_to_string(v_note, '; '), ''), colibri_seen_at = now()
   where ticket_id = p_ticket;
  return cardinality(v_note) = 0;
end $function$;
revoke execute on function public.pos_check_colibri(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.pos_check_colibri(uuid, jsonb) to service_role;
