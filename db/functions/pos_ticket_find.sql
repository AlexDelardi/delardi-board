-- public.pos_ticket_find(p jsonb, p_match_client boolean)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.pos_ticket_find(p jsonb, p_match_client boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_p      jsonb := case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end;
  v_q      text := nullif(btrim(coalesce(v_p->>'q', '')), '');
  v_like   text;
  v_from   date := nullif(btrim(v_p->>'from'), '')::date;
  v_to     date := nullif(btrim(v_p->>'to'), '')::date;
  v_seller text := nullif(btrim(v_p->>'seller'), '');
  -- wave 5, slice 5.3b: the seller filter by the link. A label (or a Colibri spelling, from a service of before 5.3b)
  -- names a person; the store's names ('Shared (store)', 'Unassigned') find the tickets with no seller link
  v_store  boolean := lower(v_seller) in ('unassigned', 'shared (store)');
  v_sid    uuid := case when v_seller is not null then acc_person_of(v_seller, 'seller') end;
  v_source text := nullif(btrim(v_p->>'source'), '');
  v_status text := nullif(btrim(v_p->>'status'), '');
  v_train  boolean := coalesce((v_p->>'training')::boolean, false);
  v_page   int := greatest(coalesce(nullif(btrim(v_p->>'page'), '')::int, 1), 1);
  v_res    jsonb;
begin
  if v_source is not null and v_source not in ('colibri', 'delardi') then
    raise exception 'source must be colibri or delardi';
  end if;
  if v_status is not null and v_status not in ('posted', 'void') then
    raise exception 'status must be posted or void';
  end if;
  if v_from is null and v_to is null then
    v_from := (now() at time zone 'Asia/Tashkent')::date - 29;
  end if;
  -- \ % _ escaped, so the text matches literally
  if v_q is not null then v_like := '%' || regexp_replace(v_q, '([\\%_])', '\\\1', 'g') || '%'; end if;

  with f as (
    select t.ticket_id, t.ticket_no, t.colibri_no, t.display_no, t.colibri_check, t.source, t.sold_at, t.status, t.seller, t.seller_id, t.client_id, t.walk_in, t.loaded_at,
           case when p_match_client then coalesce(cq.display_name, t.client_raw) end client_name,
           (select coalesce(sum(case l.kind when 'refund' then -l.net else l.net end), 0)
              from ops_ticket_lines l where l.ticket_id = t.ticket_id) net,
           (select count(*) from ops_ticket_lines l where l.ticket_id = t.ticket_id) n_lines,
           (select nullif(concat_ws(' ', l.brand_raw, l.item_name), '')
              from ops_ticket_lines l where l.ticket_id = t.ticket_id order by l.line_no limit 1) first_item
      from ops_tickets t
      left join crm_queue cq on cq.client_id = t.client_id
     where (case when v_train then t.source = 'training' else t.source <> 'training' end)
       and (v_from is null or t.sold_at >= v_from)
       and (v_to is null or t.sold_at <= v_to)
       and (v_seller is null or (case when v_store then t.seller_id is null else t.seller_id = v_sid end))
       and (v_source is null or t.source = v_source)
       and (v_status is null or t.status = v_status)
       and (v_q is null
            or upper(t.ticket_no) = upper(v_q) or upper(t.colibri_no) = upper(v_q)
            or (p_match_client and (t.client_raw ilike v_like escape '\'
                                   or cq.display_name ilike v_like escape '\'))
            or exists (select 1 from ops_ticket_lines l
                        where l.ticket_id = t.ticket_id
                          and (l.serial_raw ilike v_like escape '\' or l.article ilike v_like escape '\'
                               or l.brand_raw ilike v_like escape '\')))
  )
  select jsonb_build_object(
           'count', (select count(*) from f),
           'void_count', (select count(*) from f where status = 'void'),
           'net_total', (select coalesce(sum(net), 0) from f where status = 'posted'),
           'page', v_page,
           'rows', coalesce((select jsonb_agg(jsonb_build_object(
                       'ticket_id', x.ticket_id, 'ticket_no', x.ticket_no, 'display_no', coalesce(x.display_no, x.ticket_no), 'colibri_no', x.colibri_no, 'colibri_check', x.colibri_check, 'source', x.source, 'sold_at', x.sold_at,
                       'status', x.status, 'seller', x.seller, 'seller_label', pos_seller_label(x.seller_id, x.seller), 'client_id', x.client_id, 'client_name', x.client_name,
                       'walk_in', x.walk_in,
                       'items', x.first_item || case when x.n_lines > 1 then ' ×' || x.n_lines else '' end,
                       'lines', x.n_lines, 'net', x.net) order by x.sold_at desc, x.ticket_no desc)
                      from (select * from f order by sold_at desc, ticket_no desc
                             limit 50 offset (v_page - 1) * 50) x), '[]'::jsonb))
    into v_res;
  return v_res;
end $function$;
revoke execute on function public.pos_ticket_find(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.pos_ticket_find(jsonb, boolean) to service_role;
