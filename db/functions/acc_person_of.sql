-- public.acc_person_of(p_name text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_person_of(p_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The person (board_users.id) a name stored as text stands for (wave 5, slice 5.3a). Compared without case and
-- without spaces around it. In this order, and the first step that finds anyone decides:
--   1. a person's own name (board_users.name);
--   2. a seller's name in the old seller list (crm_sales_reps.source_name or its label) -> that row's person;
--   3. an old spelling (crm_rep_aliases.alias) -> its person, or else the person of the seller it names.
-- No person (null): an empty name, 'Unassigned' and 'Shared (store)' (the store as a whole, no single person), and a
-- name that no step finds. It never guesses: when a step finds two different people, the answer is null.
declare
  k text := lower(btrim(coalesce(p_name, '')));
  v uuid[];
begin
  if k in ('', 'unassigned', 'shared (store)') then
    return null;
  end if;
  select array_agg(u.id) into v from board_users u where lower(btrim(u.name)) = k;
  if v is not null then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  select array_agg(distinct r.person_id) into v from crm_sales_reps r
   where r.person_id is not null and (lower(btrim(r.source_name)) = k or lower(btrim(r.label)) = k);
  if v is not null then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  select array_agg(distinct coalesce(a.person_id, r.person_id)) into v
    from crm_rep_aliases a left join crm_sales_reps r on r.source_name = a.source_name
   where lower(btrim(a.alias)) = k and coalesce(a.person_id, r.person_id) is not null;
  if v is not null then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  return null;
end $function$;
revoke execute on function public.acc_person_of(text) from public, anon, authenticated;
grant execute on function public.acc_person_of(text) to service_role;
