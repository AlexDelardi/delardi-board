# Database structure

`schema.sql` is the structure of the live Supabase database (schema `public`):
61 tables, their keys, indexes, views, triggers and 88 functions.
**No data and no keys** — it is a `pg_dump --schema-only` taken on 11 November 2026, after Sprint 2.

- It is a snapshot, not a migration history. The migrations applied so far live in the
  database itself (`supabase_migrations.schema_migrations`); Sprint 2's are also in
  `migrations/`, with their tests in `tests/` and an emergency undo in `rollback/`.
- Refresh it after every migration with the same command used for the backups
  (see `S1_Map_Reality_Report_11Nov2026.md` in the Delardi project, §7),
  adding `--schema-only -f schema.sql`, and commit it with the change.
- Full backups (`*.dump`) hold client data and never go into this repository.

## Sign-in hardening (December 2026)

Three migrations, applied to production in this order, by pasting them and then comparing each new function's definition with the one in the local database (`pg_get_functiondef`). They only add things, so they can stay if the code is rolled back.

1. `20261209_ses_1_session_check.sql` — `ses_check` (a session lives 8 hours and ends after 30 idle minutes), the `sec_notices` inbox and `sec_notice`.
2. `20261209_ses_2_tries.sql` — `ses_gate` reserves each sign-in try, `ses_record` settles it; the wrong-try limits; the `ses_known_addresses` table, seeded from the sign-in history.
3. `20261209_ses_3_last_admin.sql` — a trigger on `board_users` that refuses any change leaving no active administrator.

## Remembered devices, notices and Edit Performance (December 2026)

Three more migrations, applied to production in this order. They only add things, except that `ses_gate(text)`, `ses_record(bigint, boolean)`, `ses_outside_count(bigint)`, `acc_set_right`, `acc_snapshot`, `acc_right_keys`, `perf_save_month` and `perf_mark_ticket` are re-created (the first two as thin wrappers with the same names, arguments and answers, so the live home service keeps working until it is redeployed). There is one change of data: when the column `board_users.can_edit_performance` is added, Edit Performance is given once to active administrators who can see Performance (the one-off function that does it is dropped at the end of the file). From then on the database itself refuses a target change or a ticket mark from a person without Edit Performance ("This account cannot edit Performance."), whichever service calls it. And one table check is added, `board_users_edit_perf_needs_view` (nobody has Edit without See). Each file starts with `set local lock_timeout = '5s'` and is applied as one transaction: if it stops on a lock, nothing is changed; run it again. Apply them first, then reload the REST schema (`notify pgrst, 'reload schema';`), then redeploy the services; the go-live steps are kept with the owner's records, outside this repository.

1. `20261212_dev_1_devices.sql` — remembered devices (`ses_devices`, `ses_device_people`), the device wrong-try allowance (5 per device; 40 shared across the devices one person first signed in on in the last 24 hours, which never pauses an older device such as a shared till browser), at most 8 devices per person (a 9th forgets the least recently used one only that person has used, or is not remembered), `ses_gate(p_ip, p_device)` and `ses_settle`, and the `outside_limit` setting (`ses_settings`).
2. `20261212_dev_2_access.sql` — the Access tool's device list and security notices (`dev_*`, `ntc_*`), and the Edit Performance right (`board_users.can_edit_performance`, which needs See Performance, and is checked by `perf_save_month` and `perf_mark_ticket` too).
3. `20261212_dev_3_ticket_search.sql` — `pos_ticket_find`, the till's ticket search that does not match client names for a person without the CRM right; `pos_ticket_list` stays as it is.

The ten edge functions all have their source here, and are deployed with `deploy/deploy.py` (see `deploy/README.md`). The retired Board's function, `board-api`, has no source here any more: it is deleted by hand in the Supabase dashboard at go-live (`deploy/deploy.py` deploys, it never deletes).

| Function | Source |
|---|---|
| `hub-api` | `home/api/index.ts` |
| `access-api` | `access/src/api/index.ts` |
| `tasks-api` | `tasks/src/api/index.ts` |
| `perf-api` | `performance/src/api/index.ts` |
| `sales-api` | `registry/src/api/index.ts` |
| `stock-api` | `inventory/src/api/index.ts` |
| `catalogue-api` | `catalogue/src/api/index.ts` + `filter-v2.ts` |
| `crm-api` | `crm/src/api/index.ts` |
| `crm-cockpit` | `crm/src/api-cockpit/index.ts` |
| `crm-import` | `crm/src/import-api/index.ts` |

## Registry of tools (December 2026)

Four migrations, applied to production in this order (the fourth on 8 Dec 2026), each pasted as one transaction (`begin; … commit;`) like the earlier ones. Each starts with `set local lock_timeout = '5s'`, is safe to run twice, and creates everything closed to `anon`, `authenticated` and `PUBLIC`. Each has a rollback file in `rollback/`.

1. `20261214_tool_1_registry.sql` — the table `app_tools` (one row per tool, in the order the home page shows them) with its trigger `app_tools_check`, which refuses a malformed row; `tool_id(label)` (an id or an older label to the id); `hub_registry()` (the rows without rights, for the pages); `hub_tools`, `hub_open`, `ses_check`, `usage_tool_of` and `usage_report` re-created to read the table; and a one-time conversion of the old labels `sales`, `stock` and `perf` to `registry`, `inventory` and `performance` in `usage_logins` and in `editor_sessions.last_tool`. The old labels are still accepted wherever a tool is named. Rollback: `rollback/tool_1_registry_rollback.sql`.
2. `20261214_tool_2_news.sql` — announcements: `app_news` (with a check trigger), `app_news_seen` (which person has been shown which announcement), `news_unseen(name)` and `news_seen(name, ids)`. It adds no announcement; the first one is written and approved separately. Rollback: `rollback/tool_2_news_rollback.sql`.
3. `20261215_tool_3_news_recent.sql` — `news_recent(name, limit)`: the newest announcements for a person (for everybody, or about a tool they can open), seen or not, for the "What's new" dialog; limit kept between 1 and 20. Rollback: `rollback/tool_3_news_recent_rollback.sql`. Apply after the news migration; roll back before it.
4. `20261216_tool_4_tools_by_id.sql` — `hub_tools(name)` names each tool once, under its id; the aliases leave the answer (they stay in `app_tools` and `hub_registry()`, and an old label is still accepted wherever a tool is named: `tool_id`, `hub_open`, `ses_check`). Every reader asks by id: `hub_open`, `usage_report`, `news_unseen` and `news_recent` in the database, and the pages (`kitHubAllowed` and the home page read the id first). No service change. Rollback: `rollback/tool_4_tools_by_id_rollback.sql` (restores the function as in the registry migration).

The second depends on the first (`app_news_check` calls `tool_id()` and `news_unseen` uses `hub_tools`): apply the registry migration first, then the news migration, then the recent-list migration; roll back in the reverse order (`rollback/tool_3_news_recent_rollback.sql`, `rollback/tool_2_news_rollback.sql`, then `rollback/tool_1_registry_rollback.sql`). After both, reload the REST schema (`notify pgrst, 'reload schema';`), then run the check below.

The fourth was applied last (8 Dec 2026), also inside `begin; … commit;` (its `set local lock_timeout` only takes effect inside a transaction). It needs no schema reload, because the signature of `hub_tools` is unchanged.

The change goes live in this order: (1) the database (the three migrations, then the read-only check below); (2) the merge (pages); (3) deploy `hub-api` (`py deploy/deploy.py hub-api`), straight after the merge, in the same sitting; (4) the first announcement. Between the merge and the `hub-api` deploy (a few minutes), opening the three renamed tools is not written to the sign-in log, because the old service does not know the new labels; sign-in and every tool work normally. `access-api` is not deployed for this change.

The check (read-only; one row, nothing sensitive). Print the statement with the registry file embedded, from the repository root:

```
python3 ui/inline_registry.py --production-check
```

Print it from a checkout that has this change (before the merge: the branch `wave2-slice1`), because the registry file embedded in it must be the new one. Paste the output into the SQL editor and run it. Expected row: `7 | 0 | 0 | 0 | 0 | 0 | true`. The columns:

- `registry_rows` — the active rows of `app_tools`.
- `old_labels_left` — rows still carrying one of the old labels `sales`, `stock`, `perf`, in both places the migration converts: the sign-in log and the sessions' last tool. A session opened between the migration's two conversion statements could in principle keep an old label for up to 8 hours; in practice the count is 0.
- `news_rows` — announcements; 0 until the first one is added.
- `functions_open`, `relations_open`, `sequences_open` — what `lock_open_objects()` lists as open to the outside roles; all 0.
- `registry_matches` — `true` when `public.hub_registry()` equals `ui/registry.json`, compared as JSON. `false` means the table in production and the file in the repository differ: do not go on, find which of the two is out of date.

Running `python3 ui/inline_registry.py` with no option does what it always did (writes the forwarding pages).

Going back (this change): in this order, (1) revert the merge (pages); (2) deploy the previous `hub-api`; (3) run `rollback/tool_3_news_recent_rollback.sql`; (4) run `rollback/tool_2_news_rollback.sql`; (5) run `rollback/tool_1_registry_rollback.sql`. The order matters: the new `hub-api` reads `hub_registry()` and the new pages send the new labels, so the database rollback comes last; rolled back earlier, the live code would call functions that are gone or send labels the old functions refuse. After the rollbacks, reload the REST schema too (`notify pgrst, 'reload schema';`).

## Housekeeping (December 2026)

Two migrations, applied to production in this order, each pasted as one transaction (`begin; … commit;`). Each starts with `set local lock_timeout = '5s'`: if it stops on a lock, nothing is changed; run it again.

1. `20261213_lock_1_defaults.sql` — the lock (below): closes to the outside roles whatever in `public` is still open, makes "closed" the default for what `postgres` creates, and stops with an error, changing nothing, if anything of its own is still open at the end, or if `service_role` would lose any right on something `postgres` owns in `public`.
2. `20261213_board_1_right.sql` — the retired Board's right leaves the Access tool (`acc_right_keys` has 24 keys; `acc_set_right` refuses it with "That right is not in use."), and `board_users.can_view_board` defaults to false for new people; existing values and the Board's tables stay.

The two do not depend on each other (the second revokes on its own functions explicitly), so either order ends in the same state; the local test database applies them in file-name order, the second one first. In production the lock goes first, so that its end check judges the database as it is before anything else changes.

## The lock (December 2026)

The outside roles (`anon`, `authenticated`, and `PUBLIC`, which every role belongs to) can run, read and use nothing in schema `public`, because every tool reaches the database through `service_role` from its own edge function. Since `20261213_lock_1_defaults.sql` this is also the default for whatever the migration role (`postgres`) creates, so a new table, sequence or function starts closed to them while `service_role` keeps its access. The migration ends with a check of its own: if anything `postgres` owns is still open, or `service_role` lacks a right it needs on something `postgres` owns in `public` (all four on a table, select on a view, usage/select/update on a sequence, execute on a function; a right that reached it only through `PUBLIC` would otherwise be lost by the revokes), it stops with an error and changes nothing; an object owned by another role is named in a warning, and the check below shows it.

The check (read-only; the same text is in `tests/lock_t1_outsiders.sql`; `lock_open_objects()` lists each open object with its owner, and is what the migration's own end check uses):

```sql
select
  (select count(*) from public.lock_open_objects() o where o.kind = 'function') as functions_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'relation') as relations_open,
  (select count(*) from public.lock_open_objects() o where o.kind = 'sequence') as sequences_open,
  (select count(*) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) as tables_without_rls,
  (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace) as policies,
  (select count(*) from storage.buckets b where b.public) as public_buckets;
```

Expected row: `0 | 0 | 0 | 0 | 0 | 1` (the one public bucket is `catalogue-photos`, for the photos on the website).

Supabase's storage area (schema `storage`) keeps its own default privileges, set by Supabase, and is outside this rule: the migration leaves them as they are and only names them in a warning.

What stays open by default: an object created by a role other than `postgres` (for example `supabase_admin`) follows that role's defaults, which this migration cannot change (on Supabase, `postgres` may not alter `supabase_admin`'s defaults). The check query catches it: it counts every object in `public` whoever made it, so such a table, sequence or function shows up as `relations_open`, `sequences_open` or `functions_open` above 0 (part (h) of the test makes some and sees the counts move). If that happens, revoke from `anon, authenticated` (and `public` for a function) and run the check again.

One more effect: the default that stops new functions running for `PUBLIC` is global (Postgres cannot take that built-in default away for one schema only), so a function made as `postgres` in another schema from now on runs only for its owner and whoever it is granted to.

## A load hides, never deletes (December 2026)

One migration, **not applied to production yet** (so it is not in `qa/applied-migrations.txt`). Paste it as one transaction (`begin; … commit;`); it starts with `set local lock_timeout = '5s'` and is safe to run twice.

`20261217_cat_w3_1_hide_not_delete.sql` — a Catalogue load no longer deletes a design Colibri has stopped sending. It adds `cat_models.gone_since` (when a load first missed the design; null while Colibri sends it) and re-creates five functions, with their rights as they were (`service_role` only):

- `cat_refresh_hidden(models)` — `hidden` is true for a gone design too, next to the to-order rule it already had, but only while none of the load's guards holds for it: not marked to order, no shipment in `cat_incoming`, no piece held (a piece in `ops_pieces` that is not sold and not "not received"). Every reader already leaves hidden designs out, so no page and no service changes.
- `cat_load(payload, source)` — a design missing from the load is dated and hidden instead of deleted, under the same guards as before (a design a stock upload created, one marked to order, one still shipping and one with a held piece are never gone). Its colours (out of stock), attributes, photos, error reports, brand-catalogue values and matched CRM purchases stay. Sent again, or kept by a guard, it comes back in that load. `cat_links`, `cat_pieces` and `cat_expected_keys` are emptied and reloaded by every load, as before. The answer keeps its keys: `models_removed` and `photos_unlinked` are always 0 now; `models_hidden` (hidden by this load), `models_back` (back in this load) and `models_gone` (gone in all) are new; `models` and `variants` leave out what is gone.
- `stk_row_design(brand, article, row)` — a stock upload row finds its design among the designs Colibri still sends first, and among the gone ones only when no live design has that reference. Colibri sometimes sends a design again under a re-keyed reference (`ZZ-RV-1` becomes `ZZRV1`); the gone twin used to make every upload row of that design "design unclear".
- `cat_match_article(reference)` — a colour of a live design comes before the same colour of a gone design, so a CRM purchase line, a photo or a ticket line is matched to the live twin.
- `cat_apply_incoming()` — a design copied from a template for a shipment does not copy the template's `gone_since` and `hidden`.

`stk_new_design` is not changed: its "design exists" check is a yes or no, and a gone design with the same brand and reference must still stop a second design being made (the upload matches the gone one instead, and the rule below shows it).

Between loads, `gone_since` is written by nobody (only `cat_load` sets and clears it), but a gone design that gets a piece through a stock upload, a to-order mark or a shipment is shown at once, and hidden again when the last of them goes (the piece is sold or not received, the mark is taken off). The next load clears its date while a guard holds it. The piece register's trigger (`cat_stock_changed_trg`), `cat_refresh_stock` and `cat_refresh_to_order` all end in `cat_refresh_hidden`, so pieces and marks need nothing more. A shipment row has no such trigger: whatever writes `cat_incoming` outside a load is seen at the next load (as its "in transit" count always was).

The size fold (`cat_merge_sizes`) is not changed. When Colibri sends a ring under another size only, the fold may keep the older reference; the load then sees that the design is still sent and does not hide it. **One known exception to "never deleted":** for a size-coded brand, when a gone design and a live design are two sizes of one ring and the fold keeps the live one, the gone reference is deleted as every folded size is: its colours and held pieces move to the design that stays and the reference becomes an alias of it, its photos move only when that design has none, and what else hangs on the deleted row goes with it.

It changes no data by itself: nothing is hidden or shown until the next load runs. A design deleted by an earlier load does not come back.

These read designs without asking whether they are hidden, so they read gone designs too; harmless or accepted, and not changed:

- `stk_base` — the Inventory list joins a piece to its design for the name and category; a piece of a gone design is still a piece.
- `stk_facets` — the Inventory category filter is built from the designs of the pieces in the register.
- `stk_review_list` — the review queue shows a piece's design name.
- `pos_search_pieces` — the till finds pieces, and a piece on the shelf must be sellable whatever its design's state.
- `perf_incentive` — reads the design of a line already sold, for its brand and category.
- `perf_brands` — the brand list is spelled from every design, gone ones included.
- `stk_edit_options` — the piece editor offers the brand's designs and colours, gone ones included; moving a piece to one shows it (the guard above).
- the Catalogue API's reports list (`catalogue-api`, `cat_reports`) — an open report on a gone design is still listed; its page answers "gone".

The check after applying (read-only). Run the first statement before and after; the count must be the same. Run the second **before applying too**: the five `md5` values and lengths must then equal the "before" column below (the migration re-creates each function from that text; a difference means production has a version the local database does not). After applying they must equal the "after" column, which is also what the local database gives (`db/dev/local_db.sh start`, then the second statement there):

```sql
select count(*) from public.cat_models;
select p.oid::regprocedure, md5(p.prosrc), length(p.prosrc)
  from pg_proc p
 where p.oid in ('public.cat_load(jsonb,text)'::regprocedure, 'public.cat_refresh_hidden(text[])'::regprocedure,
                 'public.stk_row_design(text,text,jsonb)'::regprocedure, 'public.cat_match_article(text)'::regprocedure,
                 'public.cat_apply_incoming()'::regprocedure)
 order by 1;
```

| Function | Before: `md5`, length | After: `md5`, length |
|---|---|---|
| `cat_apply_incoming()` | `ac54f4a44946655b1efd69b254285300`, 3882 | `c205d9fc09fe6e91414190e1e1d6b67a`, 3998 |
| `cat_load(jsonb,text)` | `e9532c7e4158735565634c8892221e9e`, 8297 | `fb6e8ee26a7231edd22f25389979328d`, 11981 |
| `cat_match_article(text)` | `2a3cb9d0c12379e7cca2d0f296e667fe`, 600 | `32de70726ed44c02de4814b9ca21afff`, 812 |
| `cat_refresh_hidden(text[])` | `c989bb0016a235e8588112cdbaea3dba`, 519 | `5e8018a2b8ee830bcc68c1d41e7ef0ed`, 1173 |
| `stk_row_design(text,text,jsonb)` | `902ab02592a08cfa9b1ab0108c4605ce`, 2862 | `e81f34c2be9c5efba42d150ae2e99500`, 3142 |

Then the lock check above: still `0 | 0 | 0 | 0 | 0 | 1`.

**Applied to production on 9 Dec 2026** (about 16:36 Tashkent), by hand in the Supabase SQL Editor, so `supabase_migrations` has no row for it. The paste from Windows stored the five function texts with CRLF line ends: `md5(p.prosrc)` in production differs from the "after" column, and `md5(replace(p.prosrc, E'\r', ''))` equals it for all five (checked 9 Dec). The functions behave the same. A later migration that compares these functions' `md5` in production must strip `\r` first, or re-create them.

Rollback: `rollback/cat_w3_1_hide_not_delete_rollback.sql` restores the five functions exactly as they were (the test `tests/cat_t4_hide_not_delete.sql` compares their `md5`) and **changes data in one place**: it sets `gone_since` back to null wherever it is set and works out `hidden` again for those designs. So after a rollback every design that was hidden as gone is shown again (out of stock), and the next load deletes every design Colibri does not send, those included, as loads did before. The dates are cleared because the restored load never clears them: left behind, they would hide live designs on the day the migration is applied again, until the load after. The column stays, empty.

## Tasks: the archive, hand-over on switch-off, the inbox removed (December 2026)

One migration, **not applied to production yet** (so it is not in `qa/applied-migrations.txt`). Like every migration here, the file has no `begin` and `commit` of its own, so in the Supabase SQL Editor run it in one go as three parts: a first line `begin;`, then the whole file, then a last line `commit;`. Without the `begin;` its first statement, `set local lock_timeout = '5s'`, does nothing, and a failure half-way would leave the statements before it applied. Inside the transaction a failure (a lock not had within 5 seconds, for one) changes nothing: run it again. It is safe to run twice. After it, reload the REST schema (`notify pgrst, 'reload schema';`), because three functions are new and three are gone.

`20261218_tsk_w3_2_archive_handover.sql` — changes no data and no table. Everything is for `service_role` only, as before.

Three new functions:

- `tsk_archived(user)` — the archive, for a manager (`can_manage_tasks`; anyone else gets "Only a manager can see the archive."). It answers `{"tasks": […], "total": n}`: the archived tasks this person may see (their ribbons, and sensitive tasks only with the sensitive right, through `tsk_can_see` as in the lists), the newest archive first. Each task is as `tsk_task_json` gives it, plus `archived_by` and `archived_at` from the latest "archived" line in the task's history (`tsk_log`); both are null for a task with no such line, and such tasks come last. At most 200 tasks are given; `total` counts them all.
- `acc_tasks_of(actor, person, take default null)` — counts only, for the confirm box in Access: `{"owns": n, "helps": n}`, the open tasks (not archived, not done) where the person is the owner, and where they are the helper. Sensitive tasks are counted like any other: the actor gets a number, never a title, whatever they may see in the tracker. With `take` (the person who would take the tasks, checked as `acc_switch_off` checks them, with the same four refusals) the answer adds `"cannot_see": n`: how many of the owned tasks that person cannot see, which the switch-off would leave with no owner. So the confirm box can say it first. The actor needs the Access tool (`acc_me`), as for every `acc_` function. It answers for a person who is already off too.
- `acc_switch_off(actor, person, take default null)` — switches a person off and hands their open tasks over, all or nothing. The checks are those of switching off through `acc_save_person` (the Access tool; "That person was not found."; "You cannot switch yourself off."). `take` is the person who takes the tasks: active ("That person is switched off and cannot take tasks. Choose someone else."), not the person themself ("A person cannot take their own tasks. Choose someone else."), known ("The person to take the tasks was not found."), with a Tasks right on either ribbon, `can_use_floor_tasks` or `can_use_backoffice_tasks` ("That person does not use the task tracker. Choose someone else."); null leaves the tasks with no owner. On each open task the person owns, the owner becomes the taker **when the taker can see the task** (`tsk_can_see` with the taker's rights as `tsk_me` gives them, the task's ribbon and its sensitive flag); a task the taker cannot see (the other ribbon, or sensitive without the right) is left with no owner instead, so nobody owns a task they cannot open. On each open task where the person helps, the helper is cleared; if the taker was the helper of a task they now own, the helper is cleared there too. Each changed task gets `updated_at = now()` and one line in `tsk_log`: action `changed`, in the actor's name, payload `{"changed": ["owner"]}`, `["helper"]` or `["owner", "helper"]`, the shape `tsk_save` writes. The person is then switched off by `acc_save_person(actor, {"person_id", "active": false})`, so their sessions end and `acc_log` gets its "active" line exactly as before. If that step is refused (the last-administrator guard, for one), no task has moved. It answers `{"person": <as acc_save_person answers>, "moved": n, "unassigned": n, "helper_cleared": n}`: `moved` is the tasks given to the taker, `unassigned` the tasks left with no owner (all the owned ones when `take` is null, otherwise the ones the taker cannot see), `helper_cleared` the tasks they helped on. Done and archived tasks keep the person's name. Switching a person back on moves nothing back. Called for a person who is already off, it hands over whatever open tasks are still in their name and writes no Access line.

Whose task it is: `owner` and `helper` are free text on a task. A task is a person's when the field, with the spaces around it trimmed and capitals ignored, equals the person's name (`lower(btrim(owner)) = lower(btrim(name))`). Nothing else is matched: a field holding several names or other words ("A, B", a name with something after it, "the team") belongs to no person, is not counted by `acc_tasks_of` and is not changed by a hand-over; such a task is edited by hand in the tracker. In production today 7 of the 19 open tasks have a free-text helper that matches no person (counts only, checked read-only on 10 Dec 2026), so a hand-over leaves those helpers as they are.

A known race, documented and not closed: a save in the tracker that was already in flight when the person is switched off (`tsk_save` had checked that the owner was active before the switch-off was committed) can still leave a task in the person's name. Nothing is lost; the task is in the lists under that name. Running the hand-over again for the person, who is then already off, moves it, which is why both functions work for a switched-off person.

The inbox is removed. Two functions are re-created and three are dropped:

- `tsk_me(user)` — `inbox` is always `false`. The key stays, so the page that is live between this step and the merge simply shows no inbox. A tasks page that was left open from before this step still shows its Inbox tab until it is reloaded; tapping the tab then shows an error with "Try again", and a reload takes the tab away.
- `tsk_snapshot(user)` — `inbox` is always `0` and the suggestions are no longer counted. The key stays for the same reason.
- `tsk_inbox(text)`, `tsk_inbox_decide(text, uuid, boolean, smallint)` and `tsk_suggestion_visible(uuid, jsonb)` are dropped. Nothing else in the database calls them (the test looks through every function's text). The `inbox` and `inbox_decide` actions of the `tasks-api` service still name them until the service of this slice is deployed; the old page cannot reach those actions once `inbox` is false.

The tables `suggestions` and `topics` are not touched: the pending suggestions stay where they are, unread. The right `can_view_email_suggestions` stays on `board_users` and in `acc_right_keys()`; it no longer does anything in Tasks.

The check (read-only). Run both statements before and after applying. The first row must be the same both times: the migration changes no data. For the second, **before applying** the five rows must equal the "before" column below (the rollback restores each function from that text; a difference means production has a version the local database does not). After applying, the rows must equal the "after" column, which is also what the local database gives (`db/dev/local_db.sh start`, then the second statement there). The `replace` strips the CRLF line ends a paste from Windows stores, so the values compare whichever way the functions were put in:

```sql
select (select count(*) from public.tsk_tasks) as tasks, (select count(*) from public.tsk_tasks where archived) as archived,
       (select count(*) from public.tsk_log) as history, (select count(*) from public.suggestions) as suggestions,
       (select count(*) from public.suggestions where state = 'pending') as pending,
       (select count(*) from public.board_users where active) as active_people;
select p.oid::regprocedure, md5(replace(p.prosrc, E'\r', '')), length(replace(p.prosrc, E'\r', ''))
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('tsk_me', 'tsk_snapshot', 'tsk_inbox', 'tsk_inbox_decide', 'tsk_suggestion_visible',
                     'tsk_archived', 'acc_tasks_of', 'acc_switch_off')
 order by 1;
```

| Function | Before: `md5`, length | After: `md5`, length |
|---|---|---|
| `tsk_me(text)` | `3db2784c96b6516f566928dc73d00fea`, 699 | `d8bb28fe3a4ed8d56fa73bec52b49038`, 638 |
| `tsk_snapshot(text)` | `0a5724de9025e13817e215f62e730cb7`, 1259 | `d9367b673305d592a87cef1d1f8dc48b`, 1192 |
| `tsk_inbox(text)` | `41ed3af98235db814e7e6185eb8172b2`, 878 | no row (dropped) |
| `tsk_inbox_decide(text,uuid,boolean,smallint)` | `936121e9107aea0e367fb1d18d8eea5e`, 2862 | no row (dropped) |
| `tsk_suggestion_visible(uuid,jsonb)` | `c871f39c3f864e6ba236d90a198dee0a`, 256 | no row (dropped) |
| `tsk_archived(text)` | no row (new) | `b62f13d61cdaeef6907dbd063abac888`, 1020 |
| `acc_tasks_of(text,uuid,uuid)` | no row (new) | `17ea4ce3276fe39c7b9657ea2539f0a3`, 1452 |
| `acc_switch_off(text,uuid,uuid)` | no row (new) | `063ce7bc90f2efe5c47e20b895e5d984`, 2863 |

**Applied to production on 10 Dec 2026** (about 12:35 Tashkent), by hand in the Supabase SQL Editor as `begin;` + file + `commit;` + schema reload. Checked read-only straight after: the five functions equal the "after" column (CR stripped), the three inbox functions are gone, none of the five can be run by `anon` or `authenticated`. `supabase_migrations` has no row for it.

Then the lock check above: still `0 | 0 | 0 | 0 | 0 | 1`.

Tests: `tests/tsk_t2_archive.sql` (the archive, the inbox keys, the migration run twice, the rollback) and `tests/tsk_t3_handover.sql` (the counts, with and without a taker; the switch-off; tasks the taker cannot see; how names are matched; the last-administrator guard undoing the whole hand-over; a person already off). `tests/tsk_t1_tasks.sql` lost its inbox part.

Rollback: `rollback/tsk_w3_2_archive_handover_rollback.sql` restores `tsk_me` and `tsk_snapshot` and creates the three inbox functions again, all exactly as they were (the test compares their `md5` with the "before" column), and drops the three new functions. It changes no data: tasks that were handed over stay with their new owner, and a person who was switched off stays off. Go back in this order: revert the merge (pages), deploy the previous `tasks-api` and `access-api`, then run the file, and reload the REST schema.

## CRM: no delete with purchases, numbers from sequences, a notice per export, the Catalogue's brand (December 2026)

One migration, **not applied to production yet** (so it is not in `qa/applied-migrations.txt`). As for every migration here, in the Supabase SQL Editor run it in one go as `begin;`, the whole file, `commit;`, then reload the REST schema (`notify pgrst, 'reload schema';`), because a function and a view are new. A copy ready to paste that way is kept with the owner's records. It starts with `set local lock_timeout = '5s'` and is safe to run twice.

`20261220_crm_w3_4_guard_numbers_notice.sql` — two new sequences, one new function and one new view; eight functions and one view re-created from `schema.sql` (no later migration had changed them), with their rights as they were (`service_role` only). No data changes.

- `crm_set_state(id, state, reason, actor)` — `deleted` is refused for a record with any purchase line in `crm_transactions` (a client or a prospect): "This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside." (SQLSTATE P0001, so `crm-api` answers 409 with that sentence). Set aside, checked, restore, merge, and deleting a record without purchases are unchanged. It is the only function that writes `record_state = 'deleted'` (the test looks through every function's text). The row lock it already takes and the purchase lines' foreign key stop a purchase arriving between the check and the update. In production on 12 Dec 2026 the 2 deleted clients have no purchases, so nothing existing is affected.
- `crm_client_dld_seq`, `crm_client_prs_seq` — set by the migration from the highest number in `crm_clients` (computed there, not written in; production on 12 Dec: DLD-0324 and PRS-343, so the next are DLD-0325 and PRS-344). Run again, the migration never lowers them.
- `crm_next_client_id(prefix)` — the next free number: `DLD-` with at least four digits, `PRS-` with at least three, as before; a longer number is written in full (the old `PRS` format, `'FM000'`, would have written `PRS-###` from 1000 on). A number already on file is passed over, whatever its zeros, so it never collides. A number drawn in a transaction that is rolled back (or removed by a refresh undo) is not given again: numbers can have gaps.
- `crm_client_add(p, actor)` — a prospect added by hand takes its `PRS` number from `crm_next_client_id('PRS')` instead of "highest + 1".
- `crm_import_apply(batch, actor)` — a new client from a Colibri refresh takes its `DLD` number from `crm_next_client_id('DLD')`.
- `crm_telegram_load(p, actor, source)` — a lead from a Telegram load (a chat with no client behind it) takes its `PRS` number from `crm_next_client_id('PRS')` instead of its own "highest + 1", so a lead and a prospect added by hand draw from the same sequence, and from `PRS-1000` on the number is written in full (its old `lpad(…, 3, '0')` cut it to `PRS-100`). Nothing else in it changes.
- `crm_export_record(actor, kind, filters, rows, phones)` — after its line in `crm_export_log` (unchanged), `sec_notice('crm_export', …)` leaves one notice in Access, with the person who exported as `person`, no address, and a body such as "CRM export by Ann: client list, 12 rows, with phone numbers." (or "birthday list", "1 row", "without phone numbers"). No client data and not the filters (a search can hold a name or a phone). It is now `plpgsql` (was `sql`); same arguments and answer.
- `crm_lines` (new view, `security_invoker`, `service_role` only) — every purchase line as the CRM reads it: the columns of `crm_transactions`, with `brand` the Catalogue's brand (`cat_models.brand`, spelled by `crm_brand_canon` as the import spells a stored label) where the line has a `cat_model_id` whose design is on file with a brand that is not blank or "Unassigned" (any case, spaces trimmed), otherwise the stored label; `crm_brand_canon` is called only when the Catalogue's label differs from the stored one (it is a function call per line, and the queue, the insights and the health page read every line); then `brand_stored` (the stored label), `ticket_id` and `ticket_no` (the Cash Registry ticket of `ticket_line_id`, null without one). The stored label is never written: a correction in the Catalogue shows at the next read. In production on 12 Dec 2026, 69 of the 885 lines show a different brand this way (32 Palmiero → Fabio Collection, 36 Unassigned → the brand, 1 Cyrus → Girard-Perregaux); 731 lines have a ticket, the 154 without are all 2022 sales.
- `crm_queue` — `brands_bought` counts the brands as `crm_lines` gives them; the rest of the view is as before.
- `crm_insights(include_related)`, `crm_health()`, `crm_attention_ids(key)` — read `crm_lines` instead of `crm_transactions`, so the insights' brands, brand years, brands per client and pairs, the health page's "no brand" lines and its "brand not identified" list count the brand the CRM shows. `crm_health()` and `crm_attention_ids(key)` also read from `crm_queue` only the columns they use, so the queue's per-client brand count is not worked out for them (their answers are the same; locally, with 667 invented clients and 885 lines, `crm_health()` takes about 0.17 s, against 1.2–1.4 s without these two changes). Nothing else in them changes.
- `crm-api` (deployed after the merge) reads the card's lines and the "bought brand X" filter from `crm_lines`, so the card's lines, brand totals and chips, and the filter agree with the queue and the insights; the card's ticket button uses `ticket_id`. Until it is deployed, the old service keeps reading `crm_transactions` (the stored labels) and works as before. The CRM import keeps reading and writing `crm_transactions`.

The check (read-only). Run the first statement before and after; the counts must be the same. Run the second **before applying**: the eight rows must equal the "before" column (a difference means production has a version the local database does not). After applying, the nine rows must equal the "after" column, which is also what the local database gives. The `replace` strips the CRLF line ends a paste from Windows stores.

```sql
select (select count(*) from public.crm_clients) as clients, (select count(*) from public.crm_transactions) as lines,
       (select count(*) from public.crm_export_log) as exports, (select count(*) from public.sec_notices) as notices;
select p.oid::regprocedure, md5(replace(p.prosrc, E'\r', '')), length(replace(p.prosrc, E'\r', ''))
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('crm_set_state', 'crm_client_add', 'crm_import_apply', 'crm_export_record', 'crm_next_client_id',
                     'crm_insights', 'crm_health', 'crm_attention_ids', 'crm_telegram_load')
 order by 1;
select last_value, is_called from public.crm_client_dld_seq;   -- after: 324 | t
select last_value, is_called from public.crm_client_prs_seq;   -- after: 343 | t
-- crm_queue: before, reads crm_transactions; after, crm_lines (and crm_lines exists)
select pg_get_viewdef('public.crm_queue'::regclass) like '%crm_transactions t%' as queue_reads_stored,
       pg_get_viewdef('public.crm_queue'::regclass) like '%crm_lines t%' as queue_reads_lines,
       to_regclass('public.crm_lines') is not null as lines_view;   -- before: t | f | f; after: f | t | t
select count(*) filter (where l.brand is distinct from l.brand_stored) as brand_differs,
       count(*) filter (where l.ticket_id is not null) as with_ticket
  from public.crm_lines l;                                       -- after (12 Dec counts): 69 | 731
```

| Function | Before: `md5`, length | After: `md5`, length |
|---|---|---|
| `crm_client_add(jsonb,text)` | `2c9cddb094370e821a063068abf2c90e`, 3282 | `4023e6c9e89b378e8bcbd8d258ad2ac6`, 3273 |
| `crm_export_record(text,text,jsonb,integer,boolean)` | `fc7df145f45fecff3ad975476a155820`, 330 | `54d9c2ee5e9fff4d0f5c1103881a0a94`, 1060 |
| `crm_import_apply(bigint,text)` | `2b18bd4d2db567d8284975e5b43777bb`, 11447 | `74ae688c599ae0828abbd06a3467a2d7`, 11373 |
| `crm_set_state(text,text,text,text)` | `b33dc372bc6c7ce138d6e72559ff7cb9`, 2028 | `4ef76fa22b112d8ba32306088621f327`, 2569 |
| `crm_next_client_id(text)` | no row (new) | `eb9c1a7fc70bfa74a0a85ca58911d6e8`, 720 |
| `crm_attention_ids(text)` | `eafafc815aa85f67ca77db6f27d23da4`, 2906 | `4b4c74b9bc63906062f7fecca88f56b8`, 3167 |
| `crm_health()` | `89c2f4c4ff80a73b335d1a97af271066`, 4953 | `5e77645c90d66fc400f552d10043fe8f`, 5131 |
| `crm_insights(boolean)` | `2528a66dd8b243449a240c33cea107b8`, 10107 | `e2aea662d09eb30dcd49a1a53e84cfe3`, 10184 |
| `crm_telegram_load(jsonb,text,text)` | `a9f47b53b6d94ab618f19fb8a0bd310d`, 4004 | `43fbf7cc99e89b7d04d4e1ef1a30092e`, 3917 |

`crm_queue` is re-created from its definition as the local database (loaded from `schema.sql`) prints it, with only the `brands_bought` subquery reading `crm_lines`. If production's `crm_queue` had been changed outside the repository, that change would be lost: compare `pg_get_viewdef('public.crm_queue'::regclass)` in production with the view in the rollback file before applying (the local value, PostgreSQL 16: `md5` `73908e3542b2fa16c7c69dfb20934e36`, length 7647; production runs 17, whose text may differ in spacing only).

Then the lock check above: still `0 | 0 | 0 | 0 | 0 | 1`.

Go-live order for this slice:

1. Paste the copy kept with the owner's records into the SQL Editor and run it: `begin;`, the whole file, `commit;`, then `notify pgrst, 'reload schema';`. The `notify` is the paste's last line, part of the same run, so the REST schema is reloaded with it.
2. Before deploying `crm-api`, a read-only check in the SQL Editor that the view is there:
   ```sql
   select count(*) from public.crm_lines;   -- a number (the purchase lines, as many as in crm_transactions), not "relation does not exist"
   ```
   If it answers "does not exist", the migration did not apply: stop, do not deploy `crm-api`, and run the paste again.
3. Deploy `crm-api` (it reads the card's lines from `crm_lines` through the REST API). Open one client card. If cards error (the REST API has not seen the view yet, e.g. "Could not find the table 'public.crm_lines' in the schema cache"), run `notify pgrst, 'reload schema';` again and reopen the card.

Access shows the new kind `crm_export` under its raw name until the page gets a label for it (and it is not in the kind filter's list yet); the notice itself is listed and counted as unread like any other.

Tests: `tests/crm_t3_brand_ticket.sql` (a line stored as Palmiero, Cyrus or Unassigned shows the Catalogue's brand in `crm_lines`, the queue's `brands_bought`, the "bought brand X" filter, the insights and the health page, the stored labels stay; an unmatched line, a design not on file and a blank or "Unassigned" Catalogue brand keep the stored label; a Catalogue correction shows at once; `ticket_id` and `ticket_no`; rights; the rollback restores the view and the three functions and drops `crm_lines`; applied again) and `tests/crm_t2_guard_numbers_notice.sql` (delete refused with purchases and allowed without; set aside and merge unaffected; two adds by hand get PRS-344 and PRS-345 after PRS-343; a taken number skipped; a Telegram lead and a hand add get distinct consecutive PRS numbers; after PRS-999 a Telegram lead is PRS-1000, not cut; a refresh's new client numbered DLD-0326; numbers past the padding; the sequences never lowered; one notice per export, as `service_role`, with no client data; Access lists it; the rollback; the migration applied again).

Rollback: `rollback/crm_w3_4_guard_numbers_notice_rollback.sql` restores the eight functions and `crm_queue` exactly as they were (the tests compare their `md5` with the "before" column) and drops `crm_lines`, `crm_next_client_id` and the two sequences. Deploy the previous `crm-api` before it (the new one reads `crm_lines`). It changes no data: notices already written stay, numbers already given stay, and "highest + 1" carries on above them. Reload the REST schema after it.

## Performance, wave 4 slice 1: the go-live in one place (December 2026)

Four migrations, in this order. Each needs the one before it. The four sections under this one say what each does, its tests and its rollback.

1. `20261221_perf_w4_1a_target_split.sql`
2. `20261221_perf_w4_1b_rights_my.sql`
3. `20261221_perf_w4_1c_managers.sql`
4. `20261221_perf_w4_1d_rules.sql`

The steps, in one sitting, each on the owner's yes:

1. **The database.** The four files, in order, as one transaction (`begin;` the four files `commit;`), then `notify pgrst, 'reload schema';`. Each file is safe to run twice, and so is the whole paste. Then the read-only check (columns, functions, the tool's row, who holds the two new rights, nothing open to `anon` or `authenticated`).
2. **The merge** (the pages).
3. **`perf-api`**, straight after the merge: `py deploy/deploy.py perf-api` (it deploys what is merged, so it cannot go before step 2). It is the only service to deploy: `access-api` and `hub-api` are unchanged. The new `perf-api` reads the two new columns and calls the new functions, so it never goes before step 1.
4. Open pages are reloaded (see the last window below), and the four file names are added to `qa/applied-migrations.txt`.

What is degraded in each window. Nothing is lost in any of them.

| Window | Live | Degraded |
|---|---|---|
| After 1, before 2 | old page, old service | Inputs cannot save a month that has seller rows: the database answers "Choose each person from the list." and nothing is changed (a month without seller rows saves as before). "Correct ticket": the seller typed must be a name the tool knows (see the rules section below). Access: the old page does not show the two new rights yet. Every screen reads as before. |
| After 2, before 3 | new page, old service | The page sees the old service (its `ping` has no `tabs`): Inputs sends nothing on Save and says "The tool is being updated. Nothing was saved. Try again in a few minutes." (the old service would pass on an empty list of people, which the database reads as "empty the split"). Incentive cannot save counts or "Paid" and "Whose sale it is" does not open (the old service does not know the actions; Try again works after the deploy). No "My performance" and no Managers tab; no "Earlier sellers" group in "Correct ticket". Every other screen reads as before. Access shows the two new rights and can already switch them. |
| After 3 | new page, new service | Nothing. A Performance page left open from before the merge must be reloaded before anything is saved on it: on a month it shows without people, its Save sends an empty list, and the new service would empty a split saved since (refused if a count or "Paid" is on file; logged in `perf_input_log`). |

Rollback, newest first, each after reverting the pages and deploying the previous `perf-api`: `rollback/perf_w4_1d_rules_rollback.sql`, `rollback/perf_w4_1c_managers_rollback.sql`, `rollback/perf_w4_1b_rights_my_rollback.sql`, `rollback/perf_w4_1a_target_split_rollback.sql`; then reload the REST schema. The columns and the two tables stay.

## Performance: the target split, eligibility, a separate save for counts and "Paid" (December 2026)

One migration, `20261221_perf_w4_1a_target_split.sql`, pasted as one transaction (`begin; … commit;`), then `notify pgrst, 'reload schema';` (two functions are new). It starts with `set local lock_timeout = '5s'`, is safe to run twice, changes no data, and leaves everything closed to `anon`, `authenticated` and `PUBLIC`.

- `perf_seller_months` gains `share_pct`, `eligible`, `person_id` and `pos`. Rows saved before the split keep their typed plan and have no share and no person; they read and compute as before, and the month document shows them a share worked out from the plan (`share_derived`).
- `perf_sellers()`: the people who can be given a target (an active person whose sales-rep name in Access is the label of an active `crm_sales_reps` row). The key a row is stored and joined to the tickets under is that rep's `source_name`, the name the tickets carry.
- `perf_save_month(p, p_actor)` (same name, arguments and rights): the split is `sellers: [{person_id, share_pct, commission, eligible}]`. Shares must total exactly 100.00; a person appears once and must be on the list (or already in that month's split); the personal target is store plan × share, the last row taking the rounding. It no longer writes programme counts or "Paid". `sellers` left out leaves the split untouched. The old row shape is refused.
- `perf_save_payout(p, p_actor)`: one person's programme counts typed over the tickets and "Paid". Needs Edit Performance; logged.
- `perf_incentive` pays nothing on the programmes to a person who is not eligible (the counts stay in the answer); `perf_month` carries the split's new fields, the people list and last month's split.

Order and what is degraded in between: see "the go-live in one place" above.

Tests: `tests/perf_t2_target_split.sql` (the list of people; every refusal of a split; rounding to the exact store plan; the split left out; counts and "Paid" kept by a plan save and refused to vanish; eligibility; caps per person; months saved the old way; "Copy last month"; rights; the rollback and applying again) and `tests/perf_t1_performance.sql`.

Rollback: `rollback/perf_w4_1a_target_split_rollback.sql` restores `perf_save_month`, `perf_incentive` and `perf_month` exactly as they were and drops `perf_save_payout` and `perf_sellers`. The four columns stay (the old functions do not read them). Revert the pages and deploy the previous `perf-api` before it. Reload the REST schema after it.

## Performance: two new rights and "My performance" (December 2026)

One migration, `20261221_perf_w4_1b_rights_my.sql`, after `20261221_perf_w4_1a_target_split.sql`, pasted as one transaction (`begin; … commit;`), then `notify pgrst, 'reload schema';` (one function is new). It starts with `set local lock_timeout = '5s'`, is safe to run twice, and leaves everything closed to `anon`, `authenticated` and `PUBLIC`.

- `board_users` gains `can_view_my_performance` ("My performance") and `can_view_manager_kpis` ("Managers' KPIs"), both off by default. The managers' right needs `can_view_performance` (table check `board_users_manager_kpis_needs_view`); "My performance" stands alone.
- The one data change: when a column is first added, an active person who manages access and already sees Performance gets that right (the rule of the first Edit Performance grant). Nobody else; running the file again gives nothing back.
- Access: `acc_right_keys` lists both after Edit Performance (26 keys), so `acc_snapshot` and each person carry them. `acc_set_right` refuses "Managers' KPIs" without "See Performance" and switches it off, logged, when "See Performance" goes. `acc_save_person`, "start with the rights of": "Managers' KPIs" is never copied (like access to the Access tool); "My performance" is.
- The tool table: the Performance row opens with either `can_view_performance` or `can_view_my_performance`, so `hub_tools`, `hub_open`, the sign-in log and the usage report treat a holder of "My performance" alone as someone who may open the tool. No function changed for this; `hub-api` and `access-api` are not redeployed. What the person then sees is decided by `perf-api`, action by action.
- `perf_my(p_actor, p_month, p_as, p_store)`: one person's own month, for the "My performance" tab. Refused without `can_view_my_performance`. Whose figures: the signed-in person (their sales-rep name in Access → the name the tickets carry, as `perf_sellers()` does), or the person in `p_as` ("View as") for a holder of Edit Performance only; anyone else who sends `p_as` is refused. A row saved before the split (tied to nobody) is read by the seller name, and only while one active person carries that sales-rep name: two people sharing a name read no old month. It picks one row of `perf_incentive()` and answers: the month, the months the person has a row for (read from `perf_seller_months` only, no pass over the tickets) and the current one, their name, target, sold, to go (so'm and USD), attainment, the commission band and the next step (if commission applies), the store as a ratio and the guardrail factor, the eligibility mark, the programmes (counted, cap, pays, earned), their total and the per-person cap, days left (Tashkent time), and that it is an estimate. Never: another person's row, tickets, clients, "Paid", the commission amount, the share of the store target, the store's plan or sales, the scheme's cost. A person with no target that month gets `state: 'no_target'` and no figures.

Order and what is degraded in between: see "the go-live in one place" above.

Tests: `tests/perf_t3_rights_my.sql` (the two columns and the table check; the Access list, switching, the cascade and its log lines, copying; the tool opening and being logged for a holder of "My performance" alone; `perf_my` refused without the right; a seller's answer holding exactly the listed keys and nothing of anybody else, the store, the clients or "Paid"; not eligible; "View as" refused for every non-editor and working for an editor; a person who sells nothing; no target; a month saved the old way; a row tied to somebody else; the months to choose from; two people with one sales-rep name; days left; the top band and no commission tick; rights) and `tests/perf_t4_rights_backfill.sql` (who gets the two rights when the columns are first added, and that a second run gives nothing back).

Rollback: `rollback/perf_w4_1b_rights_my_rollback.sql` restores `acc_right_keys`, `acc_set_right` and `acc_save_person` as they were, takes "My performance" off the tool's row and drops `perf_my`. The two columns and the table check stay, with everybody's values. Revert the pages and deploy the previous `perf-api` before it. Reload the REST schema after it.

## Performance: the managers' scorecards (December 2026)

One migration, `20261221_perf_w4_1c_managers.sql`, after `20261221_perf_w4_1b_rights_my.sql`, pasted as one transaction (`begin; … commit;`), then `notify pgrst, 'reload schema';` (the functions are new). It starts with `set local lock_timeout = '5s'`, is safe to run twice, changes no existing function or row, and leaves everything closed to `anon`, `authenticated` and `PUBLIC`.

- Two tables: `perf_manager_cards` (one card per manager and month: currency, the first and last day counted, the stores it is measured on, a note, "Paid") and `perf_manager_lines` (the card's lines, in order). Nothing of any real scheme is in the repository: every amount, threshold, name and date is typed on the card by the administrator.
- Three kinds of line. `sellout`: net retail sales against the stores' plan for the whole month (sum of sales ÷ sum of plans over the card's stores that have a plan, so each store weighs by its plan); it pays the highest band reached. `discount`: the Month screen's discount figure; it pays the amount at or under the ceiling. `kpi`: yes or no against a target, counted as distinct clients the tool marks recaptured or new between two dates of the month, or typed by hand.
- Part month: total = sum of the lines × days counted ÷ days in the month, rounded to a whole amount. Sell-out and discount are still measured on the whole month.
- A card with no lines is allowed: a manager whose KPIs are not agreed yet ("KPIs not yet confirmed").
- `perf_managers(p_actor, p_month)`, `perf_save_manager_card(p, p_actor)`, `perf_delete_manager_card(p_card, p_actor)`, and the helpers they use. Each checks inside the database that the actor is active and holds `can_view_performance` and `can_view_manager_kpis`; Edit Performance alone is refused. A save replaces the card and its lines whole and is logged in `perf_input_log` (`manager_card`, with the card before and after); a delete is logged too (`manager_card_delete`).

Order and what is degraded in between: see "the go-live in one place" above.

Tests: `tests/perf_t5_managers.sql` (refused without the right, also for an Edit Performance holder; a placeholder card; each kind's payout with the band edges, the discount exactly on the ceiling, the KPI by clients, by dates and by hand; part-month arithmetic and rounding; two stores; every refusal of a save; the log; delete; rights; the rollback and applying again).

Rollback: `rollback/perf_w4_1c_managers_rollback.sql` drops the eight functions. The two tables stay with their rows, closed, so the cards come back with the migration. Revert the pages and deploy the previous `perf-api` before it. Reload the REST schema after it.

## Performance: the "Whose sale it is" rules, and a seller list for "Correct ticket" (December 2026)

One migration, `20261221_perf_w4_1d_rules.sql`, after `20261221_perf_w4_1c_managers.sql`, pasted as one transaction (`begin; … commit;`), then `notify pgrst, 'reload schema';` (four functions are new). It starts with `set local lock_timeout = '5s'`, is safe to run twice, and leaves everything closed to `anon`, `authenticated` and `PUBLIC`.

- The rules: `perf_rules(p_actor)` (See Performance) lists both rule tables, each rule with how many posted tickets it decides today (as `perf_tickets` applies the rules: a ticket corrected by hand on that point is not the rule's; a client rule goes before a note rule, then the oldest; for sellers the oldest matching rule), counted over the last 12 months (`tickets`) and over all time (`tickets_all`), and in how many months of those tickets a payout is already typed as paid (`paid_months`); also the number of tickets corrected by hand and the people a seller rule can name. `perf_rule_add(p, p_actor)` and `perf_rule_remove(p_kind, p_id, p_actor)` need Edit Performance, checked inside the database. A rule's words are 3 to 80 characters with none of `%`, `_`, `\`; a client rule needs a client on file; the basis is one of founder, trade, staff, cost_transfer, other; a seller rule names a person of `perf_sellers()` and stores the name the tickets carry; the same rule twice (any case) is refused. `perf_basis_rules` and `perf_seller_rules` gain `added_by` and `added_at` (`add column if not exists`; empty on the rules already there). Both changes are logged in `perf_input_log` (`rule_add`, `rule_remove`). `perf_tickets` is not changed: a rule added or removed changes how every ticket is counted from the next read, past months and months already paid included. Nothing is frozen.
- `perf_mark_ticket` ("Correct ticket"): the seller must be a name the tool knows. Accepted: (1) exactly, after trimming, the name a person of `perf_sellers()` carries on tickets, or a name any non-training ticket carries (every store, any date): stored as sent; (2) else a person of `perf_sellers()` by sales-rep name (label) or by ticket name, capital and small letters alike: stored as that person's ticket name; (3) else exactly the name already saved on this ticket's correction. Anything else is refused with `Choose the seller from the list.` (409 through `perf-api`). Nothing stored is rewritten.
- `perf_earlier_sellers(p_store)`: the names the store's posted tickets of the last 24 months carry that are not the ticket name of a person of `perf_sellers()` today, once each, as the tickets store them. `perf-api` adds them to the month document (`earlier_sellers`) for the "Earlier sellers" group of the seller list. Each of them is accepted by `perf_mark_ticket` (rule 1).
- `perf_brands` is not touched: Brands keeps reading arrivals from `perf_arrivals` (the arrivals load), as before. The Inventory register lacks the pieces sold before it existed, so it cannot replace the load yet.

The go-live window. Between this migration and the merge the old page (a free-text seller in "Correct ticket") and the old `perf-api` are live. What was typed there keeps working when it is a person's sales-rep name or ticket name (any case), or exactly a name some ticket carries, or the name already on that ticket. Refused in that window, with `Choose the seller from the list.` under the field: a name no ticket carries and no person of the list has (a typo, a nickname, a person's Access account name, the sales-rep name of a closed sales rep); a former seller's ticket name typed in other capital or small letters (only a person of the list is matched in any case); a name that matches, in any case, two people of the list with different ticket names. Type the name exactly as the tickets carry it, or wait for the new page. Between the merge and the `perf-api` deploy the new page meets the old service: the rules screen says the service does not know the action (Try again works after the deploy), and the seller list has no "Earlier sellers" group yet.

Order and what is degraded in between: see "the go-live in one place" above.

Tests: `tests/perf_t6_rules.sql` (rights of the functions; every refusal of an add; what each rule decides, with two rules on one ticket, hand corrections, a ticket older than twelve months, a training ticket and months already paid; the effect of adding and removing on `perf_tickets`; the log; the seller check of "Correct ticket", what the old free-text page would send included; the earlier sellers; `perf_brands` untouched; closed to the outside roles; the rollback and applying again).

Rollback: `rollback/perf_w4_1d_rules_rollback.sql` drops the four functions and puts `perf_mark_ticket` back as it was (any text for the seller). The rules added through the screen stay and keep counting; the two new columns stay. Revert the pages and deploy the previous `perf-api` before it. Reload the REST schema after it.

## Performance: the managers' cards from a fixed list of KPI rules (December 2026, slice 4.1b)

One migration, `20261222_perf_w4_1e_manager_rules.sql`, after `20261221_perf_w4_1d_rules.sql`, pasted as one transaction (`begin; … commit;`), then `notify pgrst, 'reload schema';` (no function is new; a precaution). It starts with `set local lock_timeout = '5s'`, is safe to run twice, and leaves everything closed to `anon`, `authenticated` and `PUBLIC`. It stops with an error, changing nothing, if a card still has a line of the 1c kinds (none in production on 14 Dec 2026).

- `perf_manager_cards.bonus` (whole, zero or more; required on a card with lines) and `perf_manager_lines.weight_pct` (above 0, up to 100, two decimals; the weights of a card's lines add up to exactly 100). The kinds become `store_target | discount | recaptured | new_clients | manual`; `sellout` and `kpi` are gone.
- `store_target`: 1 to 3 steps `{from_pct, pays_pct}` on the whole month's net retail sales ÷ the stores' plans (as 1c's sell-out); the highest step reached pays its `pays_pct` of the line's share. `discount` (`max_pct`), `recaptured` and `new_clients` (distinct clients, a `target`, optional dates) and `manual` (a named KPI, `target`, the result typed) pay the whole share when met.
- Money: share = bonus × weight ÷ 100; each line's payout rounded to whole units; total = round(sum × days counted ÷ days in the month); `max_total` = round(bonus × days counted ÷ days in the month).
- `perf_save_manager_card`, `perf_manager_card_json` and `perf_manager_card_stored` are rewritten with the same arguments, gate, lock, log and grants. `perf-api` passes `bonus` and each line's `weight_pct` and rule settings; no new action.

Order: database, then the merge (pages), then `perf-api`. Between the database and the `perf-api` deploy a card with lines cannot be saved: the old page sends the 1c kinds (the database refuses them) and the old service refuses the new rules (400) and does not pass the bonus. A card with no lines can be saved, and reading works throughout (the old page shows no bonus or weights). Do the three steps close together.

Tests: `tests/perf_t5_managers.sql`, rewritten (the right; a placeholder with and without a bonus; each rule, a step reached exactly at its threshold and one unit under it, three steps, no plan; the discount ceiling; counts by clients and dates; the manual result; rounding per line; the weights refused off 100; part-month arithmetic; two stores; every refusal; the log; delete; rights; the rollback, the migration stopping on a 1c line, and applying again).

Rollback: `rollback/perf_w4_1e_manager_rules_rollback.sql` writes each card that has lines to `perf_input_log` (`manager_card_rollback`, the card as stored), DELETES all lines (a 1e line cannot be read the 1c way), drops the two columns and puts back the 1c kinds and functions. The cards stay, as "KPIs not yet confirmed". Revert the pages and deploy the previous `perf-api` before it. Reload the REST schema after it.

## Cash Registry, wave 4 slice 2, part A: the till's guardrails (December 2026)

One migration, `20261223_reg_w4_2a_guardrails.sql`, after `20261222_perf_w4_1e_manager_rules.sql`, **not applied to production yet** (so it is not in `qa/applied-migrations.txt`). Paste it as one transaction (`begin;` the file `commit;`), then `notify pgrst, 'reload schema';` (no function is new; a precaution). It starts with `set local lock_timeout = '5s'`, is safe to run twice, and leaves everything closed to `anon`, `authenticated` and `PUBLIC`.

- `ops_tickets.discount_reason` and `pos_drafts.discount_reason` (new, text): the one reason a sale gives for a discount above 10%. On a ticket it is kept only when a line is above 10%. It is not on the receipt text.
- `pos_post_sale(p, actor)` (latest body, changes marked "wave 4.2a"):
  - **price lock**: each line's `price_uzs` must equal the piece's `ops_pieces.price_uzs`, the column the till's search (`pos_search_pieces`) shows and the ticket line's `price_list` takes, read under the piece lock. Otherwise "The price of piece ZZ.00.30001 is 31 500 000 so'm in Inventory. Remove the piece and add it again."; a piece with no price: "Piece … has no price in Inventory. It cannot be sold until it has one."
  - **above 10%** (any line, strictly above) without `p.discount_reason`: "A discount above 10% needs a reason. Write why on the sale."; a reason above 500 characters is refused.
  - **above 40%** (strictly above) from a person without the "Manage the till" right (`ops_has_right(actor, 'manage_till')`, new, reads `board_users.can_manage_till` of an active person): "Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount."
  - training follows the same three rules.
  - **the notice**: a LIVE sale with a line above 10% writes one row in `sec_notices` (kind `discount`, person = who posted, no address), e.g. "Discount above 10% by Ann on ticket D-000123: highest 25.5%. Reason: birthday of a regular client. Lines: ZZ.00.30001 15%, ZZ.00.30002 25.5%." The ticket is the number the sale goes by (its Colibri number while Colibri numbers are the main ones). Training writes none. Access lists it under "Discount above 10%".
- `pos_suspend(p, actor)`: a price, when given, must be the Inventory price (same sentences); an empty price is still allowed; the reason is kept with the suspended sale. The 10% and 40% rules are NOT checked here: anyone with the post right may suspend, resume and edit such a sale.
- `pos_drafts_list(mode)`: carries `discount_reason`; each line's `price_uzs` is now the piece's Inventory price, and its "Set total" amount (`net_uzs`) only while that price is the one the sale was suspended with (a repriced piece comes back at the new price).
- `ops_has_right(actor, right)`: one new right name, `manage_till`. Nothing else changes.
- `sales-api` (deployed after the merge) passes `discount_reason` on, refuses above 40% without `manage` (403, the same sentence) and above 10% without a reason (400), and returns `ticket.discount_reason`.

The check (read-only). Before applying the four rows must equal the "before" column; after, the "after" column (the local database gives both).

```sql
select p.oid::regprocedure, md5(replace(p.prosrc, E'\r', '')), length(replace(p.prosrc, E'\r', ''))
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('pos_post_sale', 'pos_suspend', 'pos_drafts_list', 'ops_has_right')
 order by 1;
select count(*) from information_schema.columns
 where table_schema = 'public' and column_name = 'discount_reason' and table_name in ('ops_tickets', 'pos_drafts');   -- before 0, after 2
```

| Function | Before: `md5`, length | After: `md5`, length |
|---|---|---|
| `ops_has_right(text,text)` | `35b43b259d7f0f3d87bd955902ca3868`, 608 | `724993ed1e1ae2152d7156fc6e3c3769`, 729 |
| `pos_drafts_list(text)` | `e9bc5c355362a758f1189edd6238ced5`, 1273 | `d83ee67f7abc93794b4f1608eba529bc`, 1399 |
| `pos_post_sale(jsonb,text)` | `a5d02c716c9f9cfcc21e6852f0caabda`, 12821 | `c86c58ad79ec67c9f8d3b123e7d1f69a`, 15388 |
| `pos_suspend(jsonb,text)` | `35629b33429763021882f3ad7f244d44`, 5783 | `0c2175f4a470cf4cef6ed659f490e9ea`, 6579 |

Go-live order: the database, then the merge (the till page and Access), then `sales-api` (`py deploy/deploy.py sales-api`), close together. Nothing is lost in any window; the till never posts a wrong price or an unexplained discount, it refuses with a sentence.

| Window | Live | Degraded |
|---|---|---|
| After the database, before the merge | old page, old service | The old page still has the price box: a typed price that differs from Inventory is refused ("The price of piece … in Inventory …"); the Inventory price as shown posts as before. The old page has no reason box, so **any sale with a line above 10% cannot be posted** ("A discount above 10% needs a reason …"): post it at 10% or less, or suspend it (suspending works) until the new page is out. Above 40% only a person with "Manage the till" posts (refused for others). No review screen yet. Access shows the new notices under the raw kind name `discount`. |
| After the merge, before `sales-api` | new page, old service | The old service drops `discount_reason`, so **a sale above 10% is still refused** by the database with the same sentence (the page shows it on the review; nothing is posted). Up to 10% everything works, with the review. The ticket view shows no reason yet (the old service does not return it). The 40% rule is checked by the database only. |
| After `sales-api` | new page, new service | Nothing. A till page left open from before the merge must be reloaded (it still has the price box and no reason box). |

Tests: `tests/reg_t7_guardrails.sql` (the search's price is the one posted; a lower, a higher, an outdated price and no price refused; exactly 10% needs no reason and keeps none; 10.0001% without a reason, with a blank one and with 501 characters refused; one line of several above 10% needs it; the reason trimmed, on the ticket and its detail, not on the receipt; a reason under 10% not kept; 40.0001% refused for a seller and for a switched-off administrator, 40% exactly allowed, the administrator posts above 40%; a seller suspends, lists and edits a 45% sale, a refused post keeps it, the administrator posts it; a repriced suspended piece is listed at the new price without its old "Set total" amount; no notice in training or at 10%; one notice for a live sale with two lines above 10%, its exact text and person; the Colibri number in the notice; rights unchanged). `tests/pos_t3_post.sql` and `tests/pos_t4_drafts_void.sql` were changed where they posted or suspended a price other than the piece's (the rounding case now uses a priced piece at 10%).

Rollback: `rollback/reg_w4_2a_guardrails_rollback.sql` (after part B's rollback; it stops, changing nothing, while part B is still applied) puts back the four functions as they were (the "before" column) and DROPS the two `discount_reason` columns (the reasons typed are lost; the `discount` notices stay in `sec_notices`). Revert the pages and deploy the previous `sales-api` before it. Reload the REST schema after it.

## Cash Registry, wave 4 slice 2, part B: five suspended sales, the new client saved on post (December 2026)

One migration, `20261223_reg_w4_2b_drafts_clients.sql`, after `20261223_reg_w4_2a_guardrails.sql` (part A, which it needs), **not applied to production yet** (so it is not in `qa/applied-migrations.txt`). Paste it as one transaction (`begin;` the file `commit;`), then `notify pgrst, 'reload schema';` (**needed**: `pos_drafts_view` is new and the new `sales-api` calls it). It starts with `set local lock_timeout = '5s'`, is safe to run twice, and leaves everything closed to `anon`, `authenticated` and `PUBLIC`.

- **Up to five suspended sales per mode.** The unique index `pos_drafts_one_per_mode` is dropped. `pos_suspend` takes `pg_advisory_xact_lock(hashtext('pos_drafts:<mode>'))` before it counts the mode's suspended sales, the last lock it takes (after the pieces and the draft row, the order `pos_post_sale` uses), so two iPads suspending at the same moment are counted one after the other; the sixth: "Five sales are already suspended. Resume or cancel one of them first." Re-suspending a resumed sale is not counted. A piece still sits in one suspended sale only (`pos_draft_lines` unique `(mode, piece_id)` and the checks, as before).
- `pos_post_sale` no longer refuses "another sale is suspended": another suspended sale waiting does not block a post; a piece held by one does ("piece … is in suspended sale …"). Posting a resumed sale deletes only that one (`draft_id`, with the same checks: gone, other mode).
- **A new client is made only by the post.** `p.new_client` (`name`, `phone`, `gender`, `dob`, `owner`, `how_met`, `note`, `force`; cleaned by `pos_new_client_in`, new) is one of the three ways to name the sale's client (with `client_id` and `walk_in`). It needs the CRM edit right (`board_users.can_view_crm` and `can_edit_crm` of an active person): "Your account cannot add clients. Choose a client on file, or Walk-in." After every other check of the sale and before the ticket number is drawn, `pos_post_sale` calls the CRM's own `crm_client_add` (the same checks and sentences: name, date of birth, phone, owner, duplicates by phone and by name). A record on file: "Already on file: PRS-012. Choose that client for this sale, or say it is a different person." (`force` = a different person, as in the CRM). Live: the record is the sale's client (a prospect becomes a client with this first purchase, as before), with one more CRM event `created_at_till` ("Added at the till with ticket D-000123."); the answer carries `new_client_id`. **Training never makes a record**: `crm_client_add` runs and is undone at once (same refusals), the ticket is a Walk-in with the typed name in `client_raw`; a PRS number drawn for it is not reused (numbers may have gaps, as `crm_next_client_id` says).
- `pos_drafts.new_client` (jsonb, new): the form held with a suspended sale. `pos_suspend` keeps it (not with a client on file or Walk-in); no record is made by suspending. Storing a new or changed form needs the CRM edit right too (`pos_can_add_client`, new, the same check `pos_post_sale` now calls): "Your account cannot add clients. Choose a client on file, or Walk-in." Re-suspending a resumed sale (`draft_id`) with no client on file, not Walk-in and **no `new_client` key** keeps the stored form unchanged, with no right needed (a till person without the right sees "New client held: saved when the sale is posted by someone who can add clients." and the page sends no form); a client on file, Walk-in or `new_client: null` clears it.
- `pos_drafts_view(mode, with_clients)` (new): the till's list: as `pos_drafts_list` plus `updated_at`, `pieces`, `total`, `has_new_client`, and only when `with_clients` (the person's CRM view right, decided by `sales-api` on every call) `client_name` and `new_client`. `pos_drafts_list(mode)` is unchanged (the `sales-api` before this slice calls it).
- `sales-api`: `drafts` calls `pos_drafts_view`; `post` / `suspend` pass `new_client` on (`403` only when the body carries a form and the person lacks `crm_edit`; a `suspend` body with no `new_client` key goes on without it, so the stored form is kept); `ticket` and `ticket_by_line` open with the post right alone (backlog 17: the CRM's "Ticket" button); a ticket's `note` only with the CRM view right; `rights.crm_edit`.
- How a till-made prospect is recognised: before this slice, not on the record (the till's "+ New client" and the CRM's "+ Add client" both called `crm_client_add`: `added_by_hand`, a `created_by_hand` event). The read-only count by month (`wave4-slice2/prospects_added_at_till.sql`, kept outside the repository) infers it from the login log (`usage_logins`: the last tool the person opened before the event). From this slice on, a till-made client has the `created_at_till` event and always has a sale.

The check (read-only). Before applying, the two rows must equal the "before" column and the three new functions must be missing; after, the "after" column.

```sql
select p.oid::regprocedure, md5(replace(p.prosrc, E'\r', '')), length(replace(p.prosrc, E'\r', ''))
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname in ('pos_post_sale', 'pos_suspend', 'pos_drafts_view', 'pos_new_client_in', 'pos_can_add_client')
 order by 1;
select count(*) from pg_indexes where schemaname = 'public' and indexname = 'pos_drafts_one_per_mode';   -- before 1, after 0
select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pos_drafts' and column_name = 'new_client';   -- before 0, after 1
```

| Function | Before: `md5`, length | After: `md5`, length |
|---|---|---|
| `pos_post_sale(jsonb,text)` | `c86c58ad79ec67c9f8d3b123e7d1f69a`, 15388 | `9363031e1243491802766ab3f48201dd`, 17775 |
| `pos_suspend(jsonb,text)` | `0c2175f4a470cf4cef6ed659f490e9ea`, 6579 | `9e139fd5124dca2b82e8ee1b80bc6ea1`, 7677 |
| `pos_new_client_in(jsonb)` | missing | `9ad9734cac98866bfd53ebb1569abd73`, 777 |
| `pos_can_add_client(text)` | missing | `b147fe74e3e9d3eb4a7eb7a579dfbfbc`, 121 |
| `pos_drafts_view(text,boolean)` | missing | `ed27e1993af421034ee97150e1ee1939`, 2300 |

Go-live order: part A's database file, then this one (both before the merge), then the merge (the till page), then `sales-api` (`py deploy/deploy.py sales-api`), close together. Nothing is posted wrongly in any window; what cannot be done is refused with a sentence.

| Window | Live | Degraded |
|---|---|---|
| After the database, before the merge | old page, old service | Mostly better: up to five sales can be suspended and the old page lists them all (its list already shows several); a post is no longer blocked by another suspended sale. The sixth suspend is refused with the new sentence as a plain message (the old page's "another sale is suspended" pop-up no longer appears). The old page's "+ New client" still makes the CRM record at once (as today) through crm-api. A person with the post right alone still cannot open a ticket, and ticket notes still reach till people without the Clients right (both need the new `sales-api`). |
| After the merge, before `sales-api` | new page, old service | **A new client cannot be added at the till**: the page offers "+ New client" only when `sales-api` says `rights.crm_edit`, which the old service does not, so the button is not there (the old service would drop the held form). Use Walk-in, or add the client in the CRM first and find them. (Were a form sent anyway, the database refuses the post, "choose a client or walk-in"; nothing is posted.) The list of suspended sales shows client references, not names (the old service calls `pos_drafts_list`). The post-right-alone ticket stays refused ("Your account cannot look up sales."). Ticket notes are hidden on the page for people without the Clients right but still in the old service's answer. No form is held in this window, and any held from before stays: the old service sends no `new_client` key, so re-suspending keeps it. |
| After `sales-api` | new page, new service | Nothing. A till page left open from before the merge must be reloaded (its "+ New client" would still save the client at once). |

Tests: `tests/reg_t8_drafts_clients.sql` (five suspended sales; the sixth refused and leaving nothing; re-suspending one is not a sixth; the other mode apart; a piece of one refused in another and in a post; a post beside five; posting a resumed one deletes only it; room again after a post and a cancel; the draft_id checks kept; the mode's advisory lock held by a suspend so another session cannot take it (dblink); a new client in training: no record, no event, a Walk-in ticket with the name, the duplicate refused all the same; in live: one of client / Walk-in / new client; the CRM edit right; the CRM's own refusals (name, phone, owner, date of birth); duplicates by phone and by name refused with nothing left and no ticket number drawn; the record made by the post with its events, purchase and ticket; `force`; a suspended sale keeps only the form's fields and makes no record; the held form kept on re-suspend without the `new_client` key, by the CRM viewer and the post-only person and with the right; an unchanged form kept without the right, a changed one and a new sale's form refused without it; cleared by Walk-in and by `new_client` null; `pos_drafts_view` with and without clients; posting the resumed one makes the record; `pos_drafts_list` unchanged; rights). `tests/pos_t3_post.sql`, `tests/pos_t4_drafts_void.sql` and `tests/pos_t7_search_receipt.sql` were changed where they expected "another sale is suspended" or the one-per-mode index.

Rollback: `rollback/reg_w4_2b_drafts_clients_rollback.sql` STOPS while a mode has more than one suspended sale (resume and post, or cancel, until each has at most one). Otherwise it puts back `pos_post_sale` and `pos_suspend` as part A left them (the "before" column), drops `pos_drafts_view`, `pos_new_client_in`, `pos_can_add_client` and the column `pos_drafts.new_client` (a form held with a suspended sale is lost) and recreates `pos_drafts_one_per_mode`. Clients already made by posted sales stay. Revert the page and deploy the previous `sales-api` before it. Reload the REST schema after it.
