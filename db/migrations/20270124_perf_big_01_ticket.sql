-- Performance: the big ticket bonus (the owner, 28 Dec 2026). A receipt above the threshold of the month's scheme pays its
-- seller a share of the whole receipt, on top of the commission and the programmes.
--   1. perf_incentive reads the scheme's rule (rules.big_ticket) and adds the part "big_ticket" to each seller and to the
--      total. A scheme with no such rule, or one that is not valid, answers as before.
--   2. perf_my gives a person their own part, with the rule.
-- No row of any scheme: the rule is put in as data, after the page is live. The page and the service from before work
-- with it. Safe to run twice.
-- Undo: db/rollback/perf_big_01_ticket_rollback.sql. Test: db/tests/perf_t10_big_ticket.sql.
set local lock_timeout = '5s';

-- include: db/functions/perf_incentive.sql
-- include: db/functions/perf_my.sql
