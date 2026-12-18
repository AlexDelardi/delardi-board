-- public.crm_set_personal(p_id text, p_group text, p jsonb, p_actor text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.crm_set_personal(p_id text, p_group text, p jsonb, p_actor text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o crm_personal%rowtype; v_changed text[] := '{}';
  v_rings numeric[]; v_wrist numeric; v_neck int; v_note text;
  v_metals text[]; v_stones text[]; v_styles text[]; v_fav text; v_dis text; v_text text;
begin
  perform crm_open_record(p_id);
  if p_group not in ('sizes','prefs','address','about') then perform crm_fail('Unknown group.'); end if;
  insert into crm_personal (client_id) values (p_id) on conflict do nothing;
  select * into o from crm_personal where client_id = p_id for update;

  if p_group = 'sizes' then
    begin
      v_rings := coalesce((select array_agg(distinct x::numeric order by x::numeric) from jsonb_array_elements_text(coalesce(p->'ring_sizes', '[]')) x), '{}');
      v_wrist := nullif(p->>'wrist_cm', '')::numeric;
      v_neck := nullif(p->>'necklace_cm', '')::int;
    exception when others then perform crm_fail('Sizes must be numbers.'); end;
    if exists (select 1 from unnest(v_rings) r where r < 12 or r > 25 or (r * 2) <> trunc(r * 2)) then perform crm_fail('Ring sizes run from 12 to 25, in halves.'); end if;
    if cardinality(v_rings) > 6 then perform crm_fail('Keep it to six ring sizes.'); end if;
    if v_wrist is not null and (v_wrist < 12 or v_wrist > 25) then perform crm_fail('A wrist is 12 to 25 cm.'); end if;
    if v_neck is not null and (v_neck < 35 or v_neck > 100) then perform crm_fail('A necklace length is 35 to 100 cm.'); end if;
    v_note := crm_blank(p->>'note');
    if v_note is not null and char_length(v_note) > 200 then perform crm_fail('Keep the note under 200 characters.'); end if;
    if v_rings is distinct from o.ring_sizes then v_changed := v_changed || text 'ring_sizes'; end if;
    if v_wrist is distinct from o.wrist_cm then v_changed := v_changed || text 'wrist_cm'; end if;
    if v_neck is distinct from o.necklace_cm then v_changed := v_changed || text 'necklace_cm'; end if;
    if v_note is distinct from o.sizes_note then v_changed := v_changed || text 'sizes_note'; end if;
    if cardinality(v_changed) = 0 then return; end if;
    update crm_personal set ring_sizes = v_rings, wrist_cm = v_wrist, necklace_cm = v_neck, sizes_note = v_note,
      sizes_by = p_actor, sizes_at = now() where client_id = p_id;

  elsif p_group = 'prefs' then
    v_metals := coalesce((select array_agg(distinct x order by x) from jsonb_array_elements_text(coalesce(p->'metals', '[]')) x), '{}');
    v_stones := coalesce((select array_agg(distinct x order by x) from jsonb_array_elements_text(coalesce(p->'stones', '[]')) x), '{}');
    v_styles := coalesce((select array_agg(distinct x order by x) from jsonb_array_elements_text(coalesce(p->'styles', '[]')) x), '{}');
    if not v_metals <@ array['yellow_gold','white_gold','rose_gold','platinum','steel'] then perform crm_fail('Unknown metal.'); end if;
    if not v_stones <@ array['diamonds','coloured_stones','pearls','no_stones'] then perform crm_fail('Unknown stone choice.'); end if;
    if not v_styles <@ array['classic','modern','statement'] then perform crm_fail('Unknown style.'); end if;
    v_fav := crm_blank(p->>'fav_brands'); v_dis := crm_blank(p->>'dislikes'); v_note := crm_blank(p->>'note');
    if coalesce(char_length(v_fav), 0) > 300 or coalesce(char_length(v_dis), 0) > 300 or coalesce(char_length(v_note), 0) > 300 then
      perform crm_fail('Keep each line under 300 characters.'); end if;
    if v_metals is distinct from o.metals then v_changed := v_changed || text 'metals'; end if;
    if v_stones is distinct from o.stones then v_changed := v_changed || text 'stones'; end if;
    if v_styles is distinct from o.styles then v_changed := v_changed || text 'styles'; end if;
    if v_fav is distinct from o.fav_brands then v_changed := v_changed || text 'fav_brands'; end if;
    if v_dis is distinct from o.dislikes then v_changed := v_changed || text 'dislikes'; end if;
    if v_note is distinct from o.prefs_note then v_changed := v_changed || text 'prefs_note'; end if;
    if cardinality(v_changed) = 0 then return; end if;
    update crm_personal set metals = v_metals, stones = v_stones, styles = v_styles, fav_brands = v_fav, dislikes = v_dis,
      prefs_note = v_note, prefs_by = p_actor, prefs_at = now() where client_id = p_id;

  elsif p_group = 'address' then
    v_text := crm_blank(p->>'address');
    if v_text is not null and char_length(v_text) > 500 then perform crm_fail('Keep the address under 500 characters.'); end if;
    if v_text is not distinct from o.address then return; end if;
    v_changed := array['address'];
    update crm_personal set address = v_text, address_by = p_actor, address_at = now() where client_id = p_id;

  else
    v_text := crm_blank(p->>'about');
    if v_text is not null and char_length(v_text) > 2000 then perform crm_fail('Keep it under 2,000 characters.'); end if;
    if v_text is not distinct from o.about then return; end if;
    v_changed := array['about'];
    update crm_personal set about = v_text, about_by = p_actor, about_at = now() where client_id = p_id;
  end if;

  insert into crm_events (client_id, actor, action, field, note)
  values (p_id, p_actor, 'personal_set', p_group, array_to_string(v_changed, ','));
end $function$;
revoke execute on function public.crm_set_personal(text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.crm_set_personal(text, text, jsonb, text) to service_role;
