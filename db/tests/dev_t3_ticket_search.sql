-- Till ticket search: pos_ticket_find with p_match_client. Invented fixtures. Rolled back.
begin;
do $$
declare
  t1 uuid; t2 uuid; t3 uuid; r jsonb; today date := (now() at time zone 'Asia/Tashkent')::date; cn text;
  fp jsonb := jsonb_build_object('source', 'delardi');
begin
  insert into ops_stores(store_id, code, name)
  select 1, 'POS-STORE', 'POS store' where not exists (select 1 from ops_stores where store_id = 1);
  insert into crm_clients(client_id, record_type, name_colibri, name_confirmed)
    values ('DLD-9301', 'client', 'Zzquillon Tarnowski', 'Zzquillon Tarnowski');
  select display_name into cn from crm_queue where client_id = 'DLD-9301';
  assert cn is not null, 'the client has a CRM name';
  -- t1: a client known to the CRM; t2: only Colibri's raw client text; t3: a walk-in
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, client_id, client_raw)
    values (1, 'delardi', 'ZZ-T3-1', today, 'posted', 'DLD-9301', null) returning ticket_id into t1;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, client_raw)
    values (1, 'delardi', 'ZZ-T3-2', today, 'posted', 'Zzvexley Raw Text') returning ticket_id into t2;
  insert into ops_tickets(store_id, source, ticket_no, sold_at, status, walk_in)
    values (1, 'delardi', 'ZZ-T3-3', today, 'posted', true) returning ticket_id into t3;
  insert into ops_ticket_lines(ticket_id, line_no, kind, article, brand_raw, item_name, net)
    values (t3, 1, 'sale', 'ZZ-ART-T3', 'Zzbrand', 'Zz ring', 1000);

  assert not has_function_privilege('anon', 'public.pos_ticket_find(jsonb,boolean)', 'execute')
     and not has_function_privilege('authenticated', 'public.pos_ticket_find(jsonb,boolean)', 'execute'), 'closed to the page';

  -- with the right: the CRM name and the raw text find the tickets, the name comes back
  r := pos_ticket_find(fp || '{"q":"zzquillon"}', true);
  assert (r->>'count')::int = 1 and r->'rows'->0->>'ticket_no' = 'ZZ-T3-1' and r->'rows'->0->>'client_name' = cn, 'CRM name finds it: ' || r::text;
  r := pos_ticket_find(fp || '{"q":"VEXLEY raw"}', true);
  assert (r->>'count')::int = 1 and r->'rows'->0->>'client_name' = 'Zzvexley Raw Text', 'raw text finds it: ' || r::text;
  -- same as the old function
  assert pos_ticket_find(fp || '{"q":"zzquillon"}', true) = pos_ticket_list(fp || '{"q":"zzquillon"}'), 'true equals pos_ticket_list';
  assert pos_ticket_find(fp, true) = pos_ticket_list(fp), 'true equals pos_ticket_list, no text';

  -- without it: a name finds nothing, as a random string does; no name is returned
  r := pos_ticket_find(fp || '{"q":"zzquillon"}', false);
  assert (r->>'count')::int = 0 and r = pos_ticket_find(fp || '{"q":"zzrandomstring"}', false), 'CRM name finds nothing: ' || r::text;
  r := pos_ticket_find(fp || '{"q":"zzvexley"}', false);
  assert (r->>'count')::int = 0 and r = pos_ticket_find(fp || '{"q":"zzrandomstring"}', false), 'raw text finds nothing: ' || r::text;
  assert (select bool_and(x->'client_name' = 'null'::jsonb) from jsonb_array_elements(pos_ticket_find(fp, false)->'rows') x), 'no client_name without the right';
  assert (pos_ticket_find(fp, false)->>'count')::int = 3, 'no text: the same three tickets';
  -- everything else still matches
  r := pos_ticket_find(fp || '{"q":"zz-t3-1"}', false);
  assert (r->>'count')::int = 1 and r->'rows'->0->>'ticket_no' = 'ZZ-T3-1' and r->'rows'->0->>'client_id' = 'DLD-9301', 'ticket number finds it: ' || r::text;
  r := pos_ticket_find(fp || '{"q":"ZZ-ART-T3"}', false);
  assert (r->>'count')::int = 1 and r->'rows'->0->>'ticket_no' = 'ZZ-T3-3', 'article finds the walk-in';
  -- a walk-in behaves the same under both
  assert pos_ticket_find(fp || '{"q":"ZZ-ART-T3"}', false)->'rows' = pos_ticket_find(fp || '{"q":"ZZ-ART-T3"}', true)->'rows', 'walk-in rows equal';
  assert (pos_ticket_find(fp || '{"q":"zz-t3-3"}', false)->'rows'->0->>'walk_in')::boolean, 'walk-in flag kept';
  raise notice 'dev_t3 ok';
end $$;
rollback;
