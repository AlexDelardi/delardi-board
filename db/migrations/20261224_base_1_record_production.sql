-- Base, step 1: the repository records three things production already has.
-- THIS FILE CHANGES NOTHING IN PRODUCTION. Production already has exactly these three functions, with exactly this
-- text and these rights. The file exists so that the repository equals production: a database built from the
-- repository (db/dev/local_db.sh) then gives the same answer to db/checks/drift.sql as production does.
-- Needs 20261207_ord_5_upload_speed.sql (the stk_import_row it re-creates) and the login log (usage_logins) and the
-- "can view ..." columns of board_users that perf_usage reads; all are in production.
-- Like every migration here, this file has no "begin" and "commit" of its own. If it is ever run in the Supabase SQL
-- Editor (a new project, for one), run it in one go as:  begin;  <this whole file>  commit;  then
-- notify pgrst, 'reload schema';
set local lock_timeout = '5s';

-- What it records:
--   * perf_usage(p_days): a report of who opened which tool, written for a Performance tab that was never
--     published. It was created in production directly and was never in a migration (20261124_usage_1_logins.sql
--     and 20261125_acc_1_access.sql say so). No tool calls it. Below is production's text, character for character.
--   * stk_import_row(p_piece, r, p_file, p_apply): production's text is the repository's (20261207_ord_5_upload_speed.sql)
--     without six comment lines. Nothing it does differs. Below is production's text; the six comments are kept
--     here, above the function, so the explanation is not lost.
--   * perf_bridge(...): production's text lacks one end-of-line note; see the end of this file.
-- Safe to run twice (all are "create or replace"; the revokes and grants repeat without effect). No table, column
-- or row changes. The functions stay closed to anon, authenticated and PUBLIC; only service_role runs them.

-- ---------------------------------------------------------------- 1. perf_usage
-- Read-only. Returns one JSON document for the last p_days days (at least 7, at most 365, 30 when not given):
-- per person and per tool the number of logins, the days with a login and the last login, next to whether the
-- person is allowed in that tool; the same per tool; a line per day; and the 40 latest logins. Test logins
-- (usage_logins.is_test) and the "Claude..." users are left out. Days are Tashkent days.
CREATE OR REPLACE FUNCTION public.perf_usage(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d int := least(greatest(coalesce(p_days, 30), 7), 365);
  now_t timestamptz := now();
  today date := (now() at time zone 'Asia/Tashkent')::date;
  tool_list text[] := array['crm','catalogue','sales','stock','board','perf'];
  doc jsonb;
begin
  with
  log as (
    select u.*, (u.at at time zone 'Asia/Tashkent')::date as day from usage_logins u
     where not u.is_test and u.at >= (today - d + 1)::timestamp at time zone 'Asia/Tashkent'),
  rights as (
    select b.name, b.active, t.tool,
      case t.tool
        when 'crm' then coalesce(b.can_view_crm, false)
        when 'catalogue' then coalesce(b.can_view_catalogue, false)
        when 'sales' then coalesce(b.can_view_sales, false) or coalesce(b.can_post_sales, false)
        when 'stock' then coalesce(b.can_view_stock, false) or coalesce(b.can_manage_stock, false)
        when 'board' then coalesce(b.can_view_board, false)
        when 'perf' then coalesce(b.can_view_performance, false) end as allowed
      from board_users b cross join unnest(tool_list) as t(tool)
     where b.name not ilike 'Claude%'),
  people as (
    select name, bool_or(active) active from (
      select name, active from board_users where active and name not ilike 'Claude%'
      union all select distinct who, false from log) x
    group by name),
  per_tool as (
    select p.name, t.tool,
      coalesce((select bool_and(r.allowed and r.active) from rights r where r.name = p.name and r.tool = t.tool), false) as allowed,
      (select count(*) from log l where l.who = p.name and l.tool = t.tool) as logins,
      (select count(distinct l.day) from log l where l.who = p.name and l.tool = t.tool) as days,
      (select max(u.at) from usage_logins u where u.who = p.name and u.tool = t.tool and not u.is_test) as last_at
      from people p cross join unnest(tool_list) as t(tool)),
  person as (
    select p.name, p.active,
      (select count(*) from log l where l.who = p.name and l.day > today - 7) as logins_7,
      (select count(*) from log l where l.who = p.name) as logins_n,
      (select count(distinct l.day) from log l where l.who = p.name and l.day > today - 7) as days_7,
      (select count(distinct l.day) from log l where l.who = p.name) as days_n,
      (select max(u.at) from usage_logins u where u.who = p.name and not u.is_test) as last_at,
      (select u.tool from usage_logins u where u.who = p.name and not u.is_test order by u.at desc limit 1) as last_tool,
      (select jsonb_object_agg(pt.tool, jsonb_build_object('allowed', pt.allowed, 'logins', pt.logins, 'days', pt.days, 'last_at', pt.last_at))
         from per_tool pt where pt.name = p.name) as tools
      from people p)
  select jsonb_build_object(
    'as_of', now_t, 'today', today, 'days', d,
    'since', (select min(at) from usage_logins where not is_test),
    'tools', tool_list,
    'people', coalesce((select jsonb_agg(to_jsonb(x) order by x.active desc, x.last_at desc nulls last, x.name) from person x), '[]'),
    'by_tool', (select jsonb_agg(jsonb_build_object(
        'tool', t.tool,
        'allowed', (select count(*) from rights r where r.tool = t.tool and r.allowed and r.active),
        'users', (select count(distinct l.who) from log l where l.tool = t.tool),
        'logins_7', (select count(*) from log l where l.tool = t.tool and l.day > today - 7),
        'logins', (select count(*) from log l where l.tool = t.tool),
        'last_at', (select max(u.at) from usage_logins u where u.tool = t.tool and not u.is_test)) order by t.ord)
      from unnest(tool_list) with ordinality as t(tool, ord)),
    'daily', (select jsonb_agg(jsonb_build_object('day', g.day,
        'logins', (select count(*) from log l where l.day = g.day),
        'people', (select count(distinct l.who) from log l where l.day = g.day)) order by g.day)
      from (select gs::date as day from generate_series((today - d + 1)::timestamp, today::timestamp, interval '1 day') gs) g),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'who', x.who, 'tool', x.tool) order by x.at desc)
      from (select at, who, tool from usage_logins where not is_test order by at desc limit 40) x), '[]')
  ) into doc;
  return doc;
end $function$;
revoke execute on function public.perf_usage(integer) from public, anon, authenticated;
grant execute on function public.perf_usage(integer) to service_role;

-- ---------------------------------------------------------------- 2. stk_import_row
-- The six comments production's text does not have, in the order of the parts they describe:
--   * the Colibri columns: merged, blanks never erase
--   * our own descriptive columns
--   * brand barcode
--   * the arrival document: fill the piece's own one, or find / open one by supplier and invoice number
--   * a value on file stays; the file fills what is empty, and a different value is reported
--   * HS code and ИКПУ sit on the model
CREATE OR REPLACE FUNCTION public.stk_import_row(p_piece uuid, r jsonb, p_file text, p_apply boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o ops_pieces%rowtype; x jsonb := coalesce(r->'extra', '{}'::jsonb); v_old jsonb; v_in jsonb; v_new int := 0; v_chg int := 0;
  v_details jsonb; v_det_n int := 0; v_rc text; v_code boolean := false; v_hs boolean := false; v_ikpu boolean := false;
  v_warn jsonb := '[]'::jsonb; rc ops_receipts%rowtype; m cat_models%rowtype; v_key text; v_rid bigint; k text;
  v_fields jsonb; v_fill boolean := false;
begin
  select * into o from ops_pieces where piece_id = p_piece;

  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_in
    from jsonb_each(coalesce(r->'colibri', '{}'::jsonb)) e
   where e.value <> 'null'::jsonb and stk_cell(e.value #>> '{}') is not null;
  select c.data into v_old from ops_piece_colibri c where c.piece_id = p_piece;
  select count(*) filter (where v_old is null or not v_old ? e.key), count(*) filter (where v_old ? e.key and v_old->e.key is distinct from e.value)
    into v_new, v_chg from jsonb_each(v_in) e;
  if p_apply and v_new + v_chg > 0 then
    insert into ops_piece_colibri(piece_id, data, source_file) values (p_piece, v_in, p_file)
    on conflict (piece_id) do update set data = ops_piece_colibri.data || excluded.data, source_file = excluded.source_file, loaded_at = now();
  end if;

  select coalesce(jsonb_object_agg(e.key, stk_cell(e.value #>> '{}')), '{}'::jsonb) into v_details
    from jsonb_each(x) e
   where e.key in ('category', 'subcategory', 'metal', 'metal_purity', 'metal_weight_g', 'stones', 'certificate_no', 'name_uz', 'store')
     and stk_cell(e.value #>> '{}') is not null;
  select data into v_old from ops_piece_extra where piece_id = p_piece;
  select count(*) into v_det_n from jsonb_each(v_details) e where v_old is null or v_old->e.key is distinct from e.value;
  if p_apply and v_det_n > 0 then
    insert into ops_piece_extra(piece_id, data, source_file) values (p_piece, v_details, p_file)
    on conflict (piece_id) do update set data = ops_piece_extra.data || excluded.data, source_file = excluded.source_file, loaded_at = now();
  end if;

  if stk_cell(x->>'brand_barcode') is not null
     and not exists (select 1 from ops_piece_codes c where c.piece_id = p_piece and c.kind = 'brand' and c.code = stk_cell(x->>'brand_barcode')) then
    v_code := true;
    if p_apply then insert into ops_piece_codes(piece_id, code, kind) values (p_piece, stk_cell(x->>'brand_barcode'), 'brand'); end if;
  end if;

  v_fields := jsonb_strip_nulls(jsonb_build_object('supplier', stk_cell(x->>'supplier'), 'contract', stk_cell(x->>'contract'),
    'invoice_no', stk_cell(x->>'invoice_no'), 'invoice_date', stk_cell(x->>'invoice_date'), 'currency', stk_cell(x->>'currency'),
    'arrival_date', stk_cell(x->>'arrival_date'), 'customs_decl', stk_cell(x->>'customs_decl')));
  if v_fields <> '{}'::jsonb then
    v_rid := o.receipt_id;
    if v_rid is null and v_fields ? 'supplier' and v_fields ? 'invoice_no' then
      v_key := lower(v_fields->>'supplier') || '|' || lower(v_fields->>'invoice_no');
      select receipt_id into v_rid from ops_receipts where invoice_key = v_key;
    end if;
    if v_rid is null then
      v_rc := 'new';
      if p_apply then
        insert into ops_receipts(supplier, contract, invoice_no, invoice_date, currency, arrival_date, customs_decl, source_file, invoice_key)
          values (v_fields->>'supplier', v_fields->>'contract', v_fields->>'invoice_no', (v_fields->>'invoice_date')::date, v_fields->>'currency',
                  (v_fields->>'arrival_date')::date, v_fields->>'customs_decl', p_file, v_key)
          returning receipt_id into v_rid;
      end if;
    else
      select * into rc from ops_receipts where receipt_id = v_rid;
      -- the piece is not on this document yet: attaching it is a change even when the document needs no edit
      if o.receipt_id is null then v_rc := 'link'; end if;
      for k in select jsonb_object_keys(v_fields) loop
        if (to_jsonb(rc)->>k) is null then v_fill := true; if v_rc is null then v_rc := 'fill'; end if;
        elsif (to_jsonb(rc)->>k) <> (v_fields->>k) then
          v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'receipt_differs', 'field', k, 'on_file', to_jsonb(rc)->>k));
        end if;
      end loop;
      if p_apply and v_fill then
        update ops_receipts set supplier = coalesce(supplier, v_fields->>'supplier'), contract = coalesce(contract, v_fields->>'contract'),
          invoice_no = coalesce(invoice_no, v_fields->>'invoice_no'), invoice_date = coalesce(invoice_date, (v_fields->>'invoice_date')::date),
          currency = coalesce(currency, v_fields->>'currency'), arrival_date = coalesce(arrival_date, (v_fields->>'arrival_date')::date),
          customs_decl = coalesce(customs_decl, v_fields->>'customs_decl')
         where receipt_id = v_rid;
      end if;
    end if;
    if p_apply and o.receipt_id is null and v_rid is not null then update ops_pieces set receipt_id = v_rid where piece_id = p_piece; end if;
  end if;

  if o.model_id is not null then
    select * into m from cat_models where model_id = o.model_id;
    if stk_cell(x->>'hs_code') is not null then
      if m.hs_code is null then v_hs := true;
      elsif m.hs_code <> stk_cell(x->>'hs_code') then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'hs_differs', 'on_file', m.hs_code)); end if;
    end if;
    if stk_cell(x->>'ikpu') is not null then
      if m.ikpu is null then v_ikpu := true;
      elsif m.ikpu <> stk_cell(x->>'ikpu') then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'ikpu_differs', 'on_file', m.ikpu)); end if;
    end if;
    if p_apply and (v_hs or v_ikpu) then
      update cat_models set hs_code = coalesce(hs_code, stk_cell(x->>'hs_code')), ikpu = coalesce(ikpu, stk_cell(x->>'ikpu')) where model_id = o.model_id;
    end if;
  elsif stk_cell(x->>'hs_code') is not null or stk_cell(x->>'ikpu') is not null then
    v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'no_model'));
  end if;

  return jsonb_build_object('changes', jsonb_build_object('colibri_new', v_new, 'colibri_changed', v_chg, 'details', v_det_n,
           'receipt', v_rc, 'brand_code', v_code, 'hs_code', v_hs, 'ikpu', v_ikpu), 'warnings', v_warn);
end $function$;
revoke execute on function public.stk_import_row(uuid, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.stk_import_row(uuid, jsonb, text, boolean) to service_role;

-- perf_bridge: production's text lacks the note the repository had at the end of the v_size line:
--   = t1 x [(1 - s1)(ab1 - ab0) + s1(al1 - al0)], taken as the rest so the three add up exactly
-- Same behaviour. The repository takes production's text; the note lives here.
CREATE OR REPLACE FUNCTION public.perf_bridge(p_t0 numeric, p_l0 numeric, p_net0 numeric, p_lnet0 numeric, p_t1 numeric, p_l1 numeric, p_net1 numeric, p_lnet1 numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare ab0 numeric; al0 numeric; ab1 numeric; al1 numeric; s0 numeric; s1 numeric; v_tickets numeric; v_mix numeric; v_size numeric;
begin
  if coalesce(p_t0, 0) <= 0 or p_net0 is null then return null; end if;
  if coalesce(p_t1, 0) <= 0 then
    return jsonb_build_object('from', p_net0, 'to', coalesce(p_net1, 0), 'tickets', coalesce(p_net1, 0) - p_net0, 'mix', 0, 'size', 0);
  end if;
  s0 := p_l0 / p_t0; s1 := p_l1 / p_t1;
  ab1 := case when p_t1 - p_l1 > 0 then (p_net1 - p_lnet1) / (p_t1 - p_l1) end;
  al1 := case when p_l1 > 0 then p_lnet1 / p_l1 end;
  ab0 := case when p_t0 - p_l0 > 0 then (p_net0 - p_lnet0) / (p_t0 - p_l0) end;
  al0 := case when p_l0 > 0 then p_lnet0 / p_l0 end;
  -- a layer the reference does not have takes the actual's average (and the other way round): its size part is then zero
  ab0 := coalesce(ab0, ab1, 0); al0 := coalesce(al0, al1, ab0);
  ab1 := coalesce(ab1, ab0);    al1 := coalesce(al1, al0);
  v_tickets := (p_t1 - p_t0) * (p_net0 / p_t0);
  v_mix := p_t1 * (s1 - s0) * (al0 - ab0);
  v_size := (p_net1 - p_net0) - v_tickets - v_mix;
  return jsonb_build_object('from', p_net0, 'to', p_net1, 'tickets', round(v_tickets), 'mix', round(v_mix), 'size', (p_net1 - p_net0) - round(v_tickets) - round(v_mix));
end $function$
;
revoke execute on function public.perf_bridge(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.perf_bridge(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) to service_role;
