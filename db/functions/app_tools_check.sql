-- public.app_tools_check()
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.app_tools_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v text; v_old text := case when tg_op = 'UPDATE' then old.id else new.id end;
begin
  foreach v in array new.open_rights loop
    if not exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = 'board_users' and c.column_name = v and c.data_type = 'boolean') then
      raise exception 'Tool %: "%" is not a true/false right of a person.', new.id, v;
    end if;
  end loop;
  if new.id in ('home', 'crm_edit', 'catalogue_manage') then
    raise exception 'Tool %: that name is taken and cannot be a tool.', new.id;
  end if;
  if exists (select 1 from public.app_tools t where t.id <> v_old and new.id = any (t.aliases)) then
    raise exception 'Tool %: that id is already an alias of another tool.', new.id;
  end if;
  if (select count(distinct a) from unnest(new.aliases) a) <> coalesce(cardinality(new.aliases), 0) then
    raise exception 'Tool %: an alias is listed twice.', new.id;
  end if;
  foreach v in array new.aliases loop
    if v is null or v !~ '^[a-z]{2,20}$' then
      raise exception 'Tool %: alias "%" must be 2 to 20 lower-case letters.', new.id, coalesce(v, '');
    end if;
    if v in ('home', 'crm_edit', 'catalogue_manage') then
      raise exception 'Tool %: alias "%" is taken and cannot be used.', new.id, v;
    end if;
    if v = new.id or exists (select 1 from public.app_tools t where t.id <> v_old and (t.id = v or v = any (t.aliases))) then
      raise exception 'Tool %: alias "%" is already the id or alias of a tool.', new.id, v;
    end if;
  end loop;
  return new;
end $function$;
revoke execute on function public.app_tools_check() from public, anon, authenticated;
grant execute on function public.app_tools_check() to service_role;
