-- Local test DB only. db/schema.sql is a schema-only dump: no rows and no
-- GRANT/REVOKE. Restore what the tests rely on, with fake data (never real data).
-- Runs after db/schema.sql and before db/migrations/*.sql (db/dev/local_db.sh).
insert into public.ops_stores(store_id, code, name, address)
values (1, 'BKH26', 'Delardi Boutique', 'Bukhara 26, Tashkent');
insert into public.board_users(name, passcode_hash, can_manage_stock)
values ('Alex', 'not-a-real-hash', true);
-- Sales tool (pos_1): the settings row and Alex's four till rights are rows, so a schema-only snapshot lacks them.
update public.board_users
   set can_view_sales = true, can_post_sales = true, can_void_sales = true, can_manage_till = true
 where name = 'Alex';
insert into public.pos_settings (id) values (1);

-- Supabase default privileges: on Supabase every new table, sequence and function in public is granted to the API
-- roles unless a migration revokes it. Set the same defaults here (for objects the migrations create, as postgres) so
-- a migration that forgets its revoke fails the rights assertions in db/tests/ instead of passing silently.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- Production hardening for the objects already in the snapshot (the defaults above do not touch them): nothing on
-- any public table or sequence for the API roles, and no function in public runs for them or for PUBLIC (production
-- has none open), while the service role holds every table, sequence and function, as on Supabase.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
