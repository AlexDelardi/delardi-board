-- ord_3c: a Catalogue load that brings no gender keeps the one the design has; one it brings wins.
begin;
do $$
declare d text := pg_get_functiondef('public.cat_load(jsonb,text)'::regprocedure);
begin
  assert position('gender = coalesce(excluded.gender, cat_models.gender),' in d) > 0, 'cat_load keeps the gender';
  assert position('gender = excluded.gender,' in d) = 0, 'the old overwrite is gone';
  -- the same upsert rule, on a design the upload gave a gender
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, gender)
    values ('ZZ-GK-1', 'ZZ-GK-1', 'Zz Genderkept', 'jewellery', 'ring', false, 'Zz GK1', 'men');
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, gender)
    values ('ZZ-GK-1', 'ZZ-GK-1', 'Zz Genderkept', 'jewellery', 'ring', false, 'Zz GK1', null)
    on conflict (model_id) do update set gender = coalesce(excluded.gender, cat_models.gender);
  assert (select gender = 'men' from cat_models where model_id = 'ZZ-GK-1'), 'a load without a gender keeps it';
  insert into cat_models(model_id, article, brand, category, retail_category, in_stock, model_name, gender)
    values ('ZZ-GK-1', 'ZZ-GK-1', 'Zz Genderkept', 'jewellery', 'ring', false, 'Zz GK1', 'women')
    on conflict (model_id) do update set gender = coalesce(excluded.gender, cat_models.gender);
  assert (select gender = 'women' from cat_models where model_id = 'ZZ-GK-1'), 'a gender the load brings wins';
end $$;
select 'ord_t3c_gender_kept ok' as result;
rollback;
