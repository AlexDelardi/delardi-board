-- public.perf_bridge(p_t0 numeric, p_l0 numeric, p_net0 numeric, p_lnet0 numeric, p_t1 numeric, p_l1 numeric, p_net1 numeric, p_lnet1 numeric)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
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
end $function$;
revoke execute on function public.perf_bridge(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.perf_bridge(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) to service_role;
