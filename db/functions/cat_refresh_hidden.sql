-- public.cat_refresh_hidden(p_models text[])
-- Generated from the database by db/dev/export_functions.sh. Change the function here, then make the migration
-- with db/dev/make_paste.sh — see db/functions/README.md
CREATE OR REPLACE FUNCTION public.cat_refresh_hidden(p_models text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  update cat_models m set hidden = x.h
    from (select m2.model_id,
                 ((not m2.to_order and m2.new_since is not null and m2.import_run is null
                   and not exists (select 1 from ops_pieces o where o.model_id = m2.model_id))
                  -- gone: Colibri no longer sends it (gone_since is set and cleared by cat_load only), and none of the
                  -- load's guards holds now: not marked to order, not shipping, no piece of it held. A gone design a
                  -- stock upload puts a piece on is shown at once; the next load then clears its date.
                  or (m2.gone_since is not null and not m2.to_order
                      and not exists (select 1 from cat_incoming i where i.model_id = m2.model_id)
                      and not exists (select 1 from ops_pieces o where o.model_id = m2.model_id and o.state not in ('sold', 'not_received')))) h
            from cat_models m2 where p_models is null or m2.model_id = any(p_models)) x
   where m.model_id = x.model_id and m.hidden is distinct from x.h;
  if found then update cat_facet_revision set dirty = true where singleton and not dirty; end if;
end $function$;
revoke execute on function public.cat_refresh_hidden(text[]) from public, anon, authenticated;
grant execute on function public.cat_refresh_hidden(text[]) to service_role;
