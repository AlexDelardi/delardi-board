-- public.acc_person_of(p_name text, p_kind text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_person_of(p_name text, p_kind text DEFAULT 'person'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The person (board_users.id) a name stored as text stands for (wave 5, slice 5.3a). Compared without case and
-- without spaces around it. p_kind says what kind of column the name comes from:
--   'seller' (a seller or a client owner: ops_tickets, pos_drafts, perf_seller_months, perf_seller_rules,
--   perf_ticket_marks, crm_clients) reads the seller list first, because those names were written from it:
--     1. a seller's source name (crm_sales_reps.source_name) -> that row's person;
--     2. an old spelling (crm_rep_aliases.alias) -> its person, or else the person of the seller it names;
--     3. a seller's label as stored on the row -> that row's person (the table crm_sales_reps; since 5.3b5 the
--        stored rows crm_rep_names, as the view crm_sales_reps shows a linked row by its person's current label: a
--        label once given keeps reading as its person after the person's sales rep name changes in Access);
--     3b. (since 5.3b) the sales rep name of a person who sells (board_users.crm_rep_label where sells), for a seller
--        not on the seller list yet;
--     4. a person's own name (board_users.name).
--   'person' (tsk_tasks.owner, written from the list of people): a person's own name first, then 1, 2, 3 and 3b.
-- The first step that finds the name decides, even when its answer is no one (a seller with no person): a seller's
-- name is never taken for someone else's. No person (null): an empty name, 'Unassigned' and 'Shared (store)' (the
-- store as a whole), a name no step finds, and a step that finds two different people (it never guesses).
declare
  k text := lower(btrim(coalesce(p_name, '')));
  v uuid[];
  hit boolean;
begin
  if p_kind is null or p_kind not in ('seller', 'person') then
    raise exception 'acc_person_of: the kind is seller or person';
  end if;
  if k in ('', 'unassigned', 'shared (store)') then
    return null;
  end if;
  if p_kind = 'person' then
    select array_agg(u.id) into v from board_users u where lower(btrim(u.name)) = k;
    if v is not null then
      return case when cardinality(v) = 1 then v[1] end;
    end if;
  end if;
  select count(*) > 0, array_agg(distinct r.person_id) filter (where r.person_id is not null) into hit, v
    from crm_sales_reps r where lower(btrim(r.source_name)) = k;
  if hit then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  select count(*) > 0, array_agg(distinct coalesce(a.person_id, r.person_id)) filter (where coalesce(a.person_id, r.person_id) is not null)
    into hit, v
    from crm_rep_aliases a left join crm_sales_reps r on r.source_name = a.source_name
   where lower(btrim(a.alias)) = k;
  if hit then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  if to_regclass('public.crm_rep_names') is null then
    select count(*) > 0, array_agg(distinct r.person_id) filter (where r.person_id is not null) into hit, v
      from crm_sales_reps r where lower(btrim(r.label)) = k;
  else
    select count(*) > 0, array_agg(distinct r.person_id) filter (where r.person_id is not null) into hit, v
      from crm_rep_names r where lower(btrim(r.label)) = k;
  end if;
  if hit then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  select array_agg(u.id) into v from board_users u where u.sells and lower(btrim(u.crm_rep_label)) = k;
  if v is not null then
    return case when cardinality(v) = 1 then v[1] end;
  end if;
  if p_kind = 'seller' then
    select array_agg(u.id) into v from board_users u where lower(btrim(u.name)) = k;
    if v is not null then
      return case when cardinality(v) = 1 then v[1] end;
    end if;
  end if;
  return null;
end $function$;
revoke execute on function public.acc_person_of(text, text) from public, anon, authenticated;
grant execute on function public.acc_person_of(text, text) to service_role;
