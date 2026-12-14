-- Rollback of 20261221_perf_w4_1c_managers: the managers' scorecards can no longer be read or changed: the eight
-- functions are dropped. One transaction.
-- It drops no table and deletes no card: perf_manager_cards and perf_manager_lines stay with their rows, closed to
-- anon, authenticated and PUBLIC, so the cards typed before the rollback come back with the migration. While rolled
-- back nothing reads them. The lines written to perf_input_log stay too.
-- Order of going back: revert the merge (pages); deploy the previous perf-api; run this file; then
-- notify pgrst, 'reload schema';  The service of this slice calls the three dropped functions.
begin;
set local lock_timeout = '5s';

drop function if exists public.perf_delete_manager_card(bigint, text);
drop function if exists public.perf_save_manager_card(jsonb, text);
drop function if exists public.perf_managers(text, date);
drop function if exists public.perf_manager_card_json(bigint, text);
drop function if exists public.perf_manager_card_stored(bigint, text);
drop function if exists public.perf_manager_date(jsonb, text);
drop function if exists public.perf_manager_num(jsonb, text, int, numeric);
drop function if exists public.perf_manager_gate(text);
commit;
