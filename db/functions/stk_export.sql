-- public.stk_export(p jsonb)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.stk_export(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_col    text := split_part(coalesce(p->>'sort', ''), '.', 1);
  v_dir    text := case when split_part(coalesce(p->>'sort', ''), '.', 2) = 'desc' then 'desc' else 'asc' end;
  v_count  int;
begin
  if v_col not in ('serial', 'brand', 'article', 'state', 'since', 'price') then v_col := null; end if;
  select count(*) into v_count from stk_rows(p) b;
  if v_count > 5000 then
    raise exception 'too many rows to export (%); narrow the filters', v_count;
  end if;
  return coalesce((select jsonb_agg(r.j order by r.rn)
                     from (select (select case when coalesce((s.j->>'serial_pending')::boolean, false) then s.j || '{"serial":null}'::jsonb else s.j end
                                  from (select stk_row_json(b) j) s) j, row_number() over (order by
                                    case when v_dir = 'asc'  then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end asc nulls last,
                                    case when v_dir = 'desc' then stk_sort_text(v_col, b.serial, b.brand, b.article, null) end desc nulls last,
                                    case when v_dir = 'asc'  then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end asc nulls last,
                                    case when v_dir = 'desc' then stk_sort_num(v_col, b.state, b.price_uzs, stk_arrived_sort(b.piece_id)) end desc nulls last,
                                    b.brand, b.article nulls last, b.serial) rn
                             from stk_rows(p) b) r),
                  '[]'::jsonb);
end $function$;
revoke execute on function public.stk_export(jsonb) from public, anon, authenticated;
grant execute on function public.stk_export(jsonb) to service_role;
