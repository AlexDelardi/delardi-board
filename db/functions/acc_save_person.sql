-- public.acc_save_person(p_actor text, p_person jsonb, p_hash text, p_enc text)
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.acc_save_person(p_actor text, p_person jsonb, p_hash text DEFAULT NULL::text, p_enc text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me jsonb := acc_me(p_actor); u board_users%rowtype; v_id uuid; v_name text; v_txt text; v_on boolean; k text; v_new boolean := false;
  v_rep text; v_sells boolean; v_label text; v_check boolean; v_taken boolean; v_was jsonb;
begin
  if p_person is null or jsonb_typeof(p_person) <> 'object' then raise exception 'person must be an object.'; end if;
  -- the owner, 25 Dec 2026: rights are not copied from one person to another
  if coalesce(p_person->>'copy_from', '') <> '' then raise exception 'Rights are given one by one. Add the person without them.'; end if;
  if not (p_person ? 'person_id') or p_person->>'person_id' is null then
    v_name := btrim(coalesce(p_person->>'name', ''));
    if v_name = '' then raise exception 'Give the person a name.'; end if;
    if length(v_name) > 60 then raise exception 'That name is too long.'; end if;
    if exists (select 1 from board_users where lower(name) = lower(v_name)) then raise exception 'There is already a person with that name.'; end if;
    if coalesce(p_hash, '') = '' or coalesce(p_enc, '') = '' then raise exception 'A new person needs a passcode.'; end if;
    if exists (select 1 from board_users where signin_hash = p_hash) then raise exception 'That passcode is already in use. Generate another.'; end if;
    -- every right off, whatever the column defaults are and whatever was sent
    insert into board_users(name, signin_hash, passcode_enc, passcode_set_at, active, role) values (v_name, p_hash, p_enc, now(), true, nullif(btrim(coalesce(p_person->>'role', '')), ''))
      returning id into v_id;
    foreach k in array acc_right_keys() loop execute format('update board_users set %I = false where id = $1', k) using v_id; end loop;
    insert into acc_log(actor, person_id, person, action, field, new_value) values (p_actor, v_id, v_name, 'add', 'role', nullif(btrim(coalesce(p_person->>'role', '')), ''));
    v_new := true;
  else
    v_id := (p_person->>'person_id')::uuid;
  end if;

  -- the fields below are handled the same way for a person just added and for one being changed
  select * into u from board_users where id = v_id for update;
  if not found then raise exception 'That person was not found.'; end if;
  if not v_new and p_person ? 'name' and btrim(coalesce(p_person->>'name', '')) is distinct from u.name then
    raise exception 'A name cannot be changed: it is on this person''s tickets, tasks and notes. Switch the person off and add a new one.';
  end if;
  -- Sells (wave 5 slice 5.3b): a seller is told apart by the name the sales lists show (the sales rep name, else the
  -- person's name). Checked when Sells is switched on or the sales rep name changes, before anything is written (an
  -- unchanged person is never refused):
  --   * while the person sells, that name is not the store's (its source name, label or an old spelling of it);
  --   * a sales rep name (of anyone, selling or not) is no one else's: not another person's name or sales rep name,
  --     switched on or off, selling or not, and not a seller list source name, label or old spelling that is
  --     another person's. (A seller list row that is no one's yet is linked to this person by the seller list
  --     trigger.) The same person's own name and own seller list row are fine. A seller list label is read as stored
  --     on the row (since 5.3b5 crm_rep_names, behind the view crm_sales_reps that shows the person's current label),
  --     so a label a person was known by before a rename stays theirs.
  v_rep := case when p_person ? 'rep' then nullif(btrim(coalesce(p_person->>'rep', '')), '') else u.crm_rep_label end;
  v_sells := case when p_person ? 'sells' then coalesce(p_person->'sells' = 'true'::jsonb, false) else u.sells end;
  -- Two administrators, one person (wave 6): "was" holds role, rep and sells as the form had seen them. A field this save
  -- would change and that is no longer so was changed by somebody else meanwhile: the whole save is refused. A field "was"
  -- does not name counts as not seen. The row is locked, so nothing changes between this look and the write. Without
  -- "was" (the page before wave 6) nothing is compared.
  if not v_new and p_person ? 'was' then
    v_was := case when jsonb_typeof(p_person->'was') = 'object' then p_person->'was' else '{}'::jsonb end;
    v_txt := nullif(btrim(coalesce(u.role, '')), '');
    if (p_person ? 'role' and nullif(btrim(coalesce(p_person->>'role', '')), '') is distinct from v_txt
          and (not v_was ? 'role' or nullif(btrim(coalesce(v_was->>'role', '')), '') is distinct from v_txt))
       or (p_person ? 'rep' and v_rep is distinct from nullif(btrim(coalesce(u.crm_rep_label, '')), '')
          and (not v_was ? 'rep' or nullif(btrim(coalesce(v_was->>'rep', '')), '') is distinct from nullif(btrim(coalesce(u.crm_rep_label, '')), '')))
       or (p_person ? 'sells' and v_sells is distinct from u.sells and v_was->'sells' is distinct from to_jsonb(u.sells)) then
      raise exception 'Somebody else has changed this person. Look at it again.';
    end if;
  end if;
  v_check := (v_sells and v_sells is distinct from u.sells) or (v_rep is distinct from nullif(btrim(u.crm_rep_label), ''));
  if v_check then
    v_label := lower(btrim(coalesce(nullif(btrim(v_rep), ''), case when v_sells then u.name end)));
    if v_sells and (v_label in ('shared (store)', 'unassigned')
                    or exists (select 1 from crm_sales_reps r where lower(btrim(r.source_name)) = 'unassigned'
                                 and v_label in (lower(btrim(r.source_name)), lower(btrim(r.label))))
                    or exists (select 1 from crm_rep_aliases a where lower(btrim(a.source_name)) = 'unassigned'
                                 and lower(btrim(a.alias)) = v_label)) then
      raise exception 'That sales rep name is the store''s. A seller needs a name of their own.';
    end if;
    if to_regclass('public.crm_rep_names') is null then
      v_taken := exists (select 1 from crm_sales_reps r where r.person_id <> u.id
                           and v_label in (lower(btrim(r.source_name)), lower(btrim(r.label))));
    else
      v_taken := exists (select 1 from crm_rep_names r where r.person_id <> u.id
                           and v_label in (lower(btrim(r.source_name)), lower(btrim(r.label))));
    end if;
    if v_label is not null
       and (v_taken
            or exists (select 1 from board_users o where o.id <> u.id
                         and (lower(btrim(o.name)) = v_label or lower(btrim(o.crm_rep_label)) = v_label))
            or exists (select 1 from crm_rep_aliases a left join crm_sales_reps r on r.source_name = a.source_name
                        where coalesce(a.person_id, r.person_id) <> u.id and lower(btrim(a.alias)) = v_label)) then
      raise exception 'Someone else already has that sales rep name.';
    end if;
  end if;
  if p_person ? 'role' then
    v_txt := nullif(btrim(coalesce(p_person->>'role', '')), '');
    if length(v_txt) > 80 then raise exception 'That role is too long.'; end if;
    if v_txt is distinct from u.role then
      update board_users set role = v_txt where id = u.id;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'role', u.role, v_txt);
    end if;
  end if;
  if p_person ? 'rep' then
    v_txt := nullif(btrim(coalesce(p_person->>'rep', '')), '');
    if length(v_txt) > 40 then raise exception 'That sales rep name is too long.'; end if;
    if v_txt is distinct from u.crm_rep_label then
      update board_users set crm_rep_label = v_txt where id = u.id;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'rep', u.crm_rep_label, v_txt);
    end if;
  end if;
  if p_person ? 'sells' and v_sells is distinct from u.sells then
    update board_users set sells = v_sells where id = u.id;
    insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'profile', 'sells', u.sells::text, v_sells::text);
  end if;
  -- after the write: a seller is read back as themselves, by their sales rep name and by their name (else the
  -- refusal, and nothing of the save is kept)
  if v_check and v_sells
     and (acc_person_of(coalesce(nullif(btrim(v_rep), ''), u.name), 'seller') is distinct from u.id
          or acc_person_of(u.name, 'seller') is distinct from u.id) then
    raise exception 'Someone else already has that sales rep name.';
  end if;
  if p_person ? 'active' then
    v_on := coalesce((p_person->>'active')::boolean, false);
    if not v_on and u.id = (me->>'person_id')::uuid then raise exception 'You cannot switch yourself off.'; end if;
    -- a person made without a passcode (a former seller, wave 5 slice 5.3a: sign-in value 'none:...') gets one first
    if v_on and not u.active and u.signin_hash like 'none:%' then raise exception 'Issue a passcode first.'; end if;
    if v_on is distinct from u.active then
      update board_users set active = v_on where id = u.id;
      if not v_on then delete from editor_sessions where display_name = u.name; end if;
      insert into acc_log(actor, person_id, person, action, field, old_value, new_value) values (p_actor, u.id, u.name, 'active', 'active', u.active::text, v_on::text);
    end if;
  end if;
  return acc_person_json(u.id);
end $function$;
revoke execute on function public.acc_save_person(text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.acc_save_person(text, jsonb, text, text) to service_role;
