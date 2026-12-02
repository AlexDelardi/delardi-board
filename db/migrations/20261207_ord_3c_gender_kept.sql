-- ord_3c. A Catalogue load keeps a design's gender when the load brings none.
--   The upload fills cat_models.gender for a design that had none (ord_3b, F4). cat_load's upsert wrote
--   gender = excluded.gender, so the next load from Colibri (which has no gender for the design) emptied it again
--   and the design dropped out of the gender filter. A gender the load does bring still wins.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.cat_load(jsonb,text)'::regprocedure);
  n := replace(d, 'gender = excluded.gender,', 'gender = coalesce(excluded.gender, cat_models.gender),');
  if n = d or position('gender = coalesce(excluded.gender, cat_models.gender),' in n) = 0
     or (length(n) - length(replace(n, 'coalesce(excluded.gender, cat_models.gender)', ''))) / length('coalesce(excluded.gender, cat_models.gender)') <> 1 then
    raise exception 'ord_3c: cat_load not patched as expected';
  end if;
  execute n;
end $$;
