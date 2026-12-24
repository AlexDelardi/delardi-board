-- Performance, wave 6, slice 6.5b: the figures' step. Three changes the owner asked for on 24 and 25 Dec 2026, and speed.
--   1. One new client is one bonus, from January 2027 on: a second receipt on a new client's first day no longer counts in
--      the programme "new client". The same for a client who is back after a long time ("recaptured"): a second receipt on
--      the day of return no longer counts. The months before, and the figures of the Month screen, stay as they were.
--   2. My performance shows dollars at 12 000, as the other tabs do. The line of a large ticket keeps the month's rate.
--   3. A year is complete only when its last day has passed in Tashkent. The period compared stays by whole months.
--   4. The tickets are read in one pass, and once for every period of a screen. Same answers.
-- Functions only: no table, no data, no right changes. The page and the service from before work with it.
-- Safe to run twice. Undo: db/rollback/perf_w6_01_figures_rollback.sql.
-- Tests: db/tests/perf_t8_figures.sql, db/tests/perf_t9_same_answers.sql.
set local lock_timeout = '5s';

-- include: db/functions/perf_tickets.sql
-- include: db/functions/perf_periods.sql
-- include: db/functions/perf_period.sql
-- include: db/functions/perf_incentive.sql
-- include: db/functions/perf_month.sql
-- include: db/functions/perf_year.sql
-- include: db/functions/perf_brands.sql
-- include: db/functions/perf_my.sql
