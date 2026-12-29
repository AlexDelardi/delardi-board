# Migrations

This folder holds the migrations that are newer than the baseline (`db/schema.sql`): the changes being prepared,
and the ones gone live since the baseline was last refreshed. One waits for its go-live today:
`20270130_lbl_02_labels_tool.sql` (Labels: the tool, the last section). The others are live; the last of them, `20270129_reg_02_search_tag_code.sql`
(the till finds a piece by its tag code, the section before it), since 29 Dec 2026. A live migration stays in this folder, named in `qa/applied-migrations.txt`, until the baseline is
refreshed, and only then moves to `archive/`: `20270122_cat_reserve_01_client.sql`, `20270123_cat_photo_01_shared_file.sql`
and `20270124_perf_big_01_ticket.sql` ("Performance: the big ticket bonus", live since 28 Dec 2026; its scheme's rule is
a data row put in after the merge), `20270125_ast_01_assistant.sql` (the Catalogue assistant, live since 28 Dec 2026,
switched off), `20270126_ast_02_right.sql` (the assistant's own right, live since 28 Dec 2026),
`20270127_lbl_01_tag_code.sql` (Labels: the tag code, live since 29 Dec 2026) and `20270129_reg_02_search_tag_code.sql` are such ones today, the others are in `archive/`.

- A new migration is a file here named `<date>_<tool>_<n>_<what>.sql`, the date as `YYYYMMDD` and `<n>` with two
  digits: `20270105_crm_01_add_note_kind.sql`. `db/dev/local_db.sh start` applies every file here in name order
  on top of the baseline.
- No `begin;`, `commit;` or other transaction statement in the file. A function is not written out in it: one
  line `-- include: db/functions/<file>.sql` stands for the function's file (`db/functions/README.md`).
- `start` runs a migration as production will get it: the transaction `db/dev/make_paste.sh` makes for the
  paste, in one go, with function bodies checked.
- When a migration has gone live, production's answer to `db/checks/drift.sql` is saved in
  `db/checks/drift.production` and the file name is added to `qa/applied-migrations.txt`; then the baseline is
  refreshed, which moves the file to `archive/`. Do this after every go-live: an applied migration that stays
  here is run again at each local build, with today's function files in place of its include lines.
- `archive/` holds the migrations the baseline already contains. `db/dev/refresh_baseline.sh` moves a migration
  there, and only one that `qa/applied-migrations.txt` names. `archive/MANIFEST` records the sha256 of every
  file there; only that script writes it, and `qa/test_public_check.py` fails when a file in `archive/` is not
  listed, has another checksum, or sorts after `db/schema.version`. So nothing is added to the archive by hand
  and nothing in it is edited.

## The name decides the order

Names are compared byte by byte, as plain text, not as dates or numbers.

- A new name must sort after the one in `db/schema.version` (the last migration the baseline contains), and
  after every other file here. `start` refuses a name that does not, says which name it must sort after, and
  gives an example that does. The date of the baseline's last migration can be later than today; then a file
  dated today is refused, and the new one takes a later date.
- Digits are compared one character at a time, so `_10` sorts before `_9`: `20270105_crm_10_x.sql` would run
  before `20270105_crm_9_x.sql`. Write the number with two digits (`_09`, `_10`), and the order is the one you
  mean.
- Two migrations of the same day for different tools run in the order of the tool's name, not in the order they
  were written. When one depends on the other, give the later one a later date or the same tool and a higher
  number.

The steps from writing a migration to its go-live are in `db/README.md`.

## Incoming shipments (slice 5.1a)

`archive/20261225_cat_w5_01a_incoming_shipment.sql`, live since 18 Dec 2026. It rewrites one view, `cat_live_incoming` (the
Catalogue's pieces in transit): the shipment and the date shipped come from the Inventory register (`ops_pieces`)
first, and from the older list `cat_incoming` only when the register has none. Before, the shipment came from the
older list alone, so the service answered without a shipment for a piece uploaded through Inventory. The Catalogue page
does not print the shipment (only the count, sizes and date shipped), so nobody sees a difference today. No data, no function
and no right changes; the view keeps its columns, its option and its rights. Test: `db/tests/cat_t6_incoming_shipment.sql`.
Undo: `db/rollback/cat_w5_01a_incoming_shipment_rollback.sql`.

Went live with the next section's migration: the database, the drift check and its record, then the merge. No
service was deployed and no page changed.

## Sales side by side (slice 5.2a)

`archive/20261226_ops_w5_02a_sales_side_by_side.sql`, live since 18 Dec 2026. Today a sale is written twice: on the ticket
(`ops_tickets`, `ops_ticket_lines`) and, when the ticket has a client, as a copy in the CRM's purchase list
(`crm_transactions`, read through the view `crm_lines`). The migration adds a second way to read the same sales, from
the tickets, and a comparison of the two. It adds five objects and changes nothing that exists:

- `ops_sale_lines` (view): one row per ticket line with its ticket's facts; a refund line is negative; `counts` says
  whether the ticket is posted and not a training ticket; `client_now` is the client the ticket names, or the record
  that one was merged into (up to two steps).
- `crm_lines_next` (view): the client's purchase list. Its first 22 columns are the columns of `crm_lines`, same
  names, types and order; six more follow. The sale's facts (client, date, quantity, price, discount, net, seller,
  design) come from the ticket. What only the copy holds (category, the item's and the article's wording, the
  colour, its names and picture, the import batch) is kept from the copy as it is, with the ticket's or the
  Catalogue's value beside it. A line of the copy with no ticket line is kept as it is: `history` when sold before
  2023, `unlinked` otherwise.
- `crm_client_totals_next` (view): per client the six figures a client record stores, counted from `crm_lines_next`
  the way `crm_recompute_purchases` counts them, and how much of it is history.
- `ops_sales_compare()` and `ops_sales_compare_detail()` (functions, read-only): the number of differences of each
  kind between `crm_lines` and `crm_lines_next`, and the lines and clients behind them (ids and the field; no name,
  no amount). `db/checks/sales_compare.sql` is the query to run on production.

**Nothing reads the new objects yet**: no page, no service and no other function. Every writer of
`crm_transactions` keeps writing it, and nothing is stored anew. So nobody sees a difference. The readers are
switched in a later slice (5.2b), once the comparison on production is clean or every difference has the owner's
decision. The three views read with the caller's rights and, like the two functions, are open to `service_role`
only. Test: `db/tests/ops_t1_sales_side_by_side.sql`. Undo:
`db/rollback/ops_w5_02a_sales_side_by_side_rollback.sql` (drops the five objects).
Step 1 of 5.2b (the last section) changes what `crm_lines_next` reads and the kinds the comparison names; the
test follows the views as they are now, and the undo of that step leads back to what is described here.

Went live 18 Dec 2026: the database, the drift check and its record (`db/checks/drift.production` equals
`db/checks/drift.expected`), then the merge. No service was deployed and no page changed.

## Sales: the new reading finished (slice 5.2b, step 1)

`archive/20261227_ops_w5_02b1_finish_reading.sql`, live since 18 Dec 2026. Nothing switches: every screen still reads the CRM's copy
(`crm_lines`) and the till still writes it. What changes under them:

- **One number for a purchase.** `ops_ticket_lines.purchase_no` is the number the CRM knows a purchase by, on the
  ticket line itself: unique, never empty. A line that has a line in the copy took that line's id; every other
  line, and every new line, takes the next number of the copy's own sequence (`crm_transactions_id_seq`), so a
  number is never used twice between the two. The copy's number is no longer its own: the till (`pos_post_sale`)
  writes the copy's line under the number of its ticket line, and the Colibri link step (`ops_link_crm_tickets`)
  gives a line it links the number of its line in the copy. A voided sale's numbers are not used again.
- **The seller Colibri recorded per line** on its tickets 500 and 580, which it split between two sellers: the
  line whose seller in the copy is not the ticket's gets it as the line's own seller (`extra.seller`). The
  Colibri loader (`ops_load_tickets`) keeps a line's own seller when it loads the ticket again.
- `ops_sale_lines` gains `purchase_no` as its last column; `ops_tickets` gains an index on the client.
- `crm_lines_next` reads more from the tickets and the Catalogue and less from the copy (same 28 columns): the
  `id` is the ticket line's purchase number; the `category` is the Catalogue's type of the design
  (`cat_models.retail_category`), else the copy's, else the design's broad category; the colour, the two names and
  the picture are worked out when read (`cat_match_article`, `cat_txn_display`), so they follow the Catalogue. A
  line of history takes its design from what its article names today. Still from the copy until it is frozen:
  the item's and the article's wording, the stored brand, the import batch.
- `ops_sales_compare_detail()` compares what the screens will show: the kinds `line.category`, `line.colour`,
  `line.name_ru`, `line.name_en` and `line.picture` set the copy's stored value against the Catalogue's. The
  kind `category_broad` stays (expected: the copy holds the till's broad word where the new reading shows the
  type); `colour_kept_only` of 5.2a is gone. `line.only_in_tickets` is a counted ticket line
  with a client whose number no line of the copy has, and names that number.

Tests: `db/tests/ops_t1_sales_side_by_side.sql` (the views and the comparison as they are now) and
`db/tests/ops_t2_finish_reading.sql` (the number, the till, the link step, the loader, the seller on tickets 500
and 580, the rollback file and the migration run again). Undo:
`db/rollback/ops_w5_02b1_finish_reading_rollback.sql` (back to 5.2a: the three views, the four functions, the
seller off the lines of Colibri's tickets 500 and 580, the index and the column dropped; the numbers taken from
the sequence stay used).

## Sales: the screens read the tickets (slice 5.2b, step 2)

`archive/20261228_ops_w5_02b2_switch_readers.sql`, live (the baseline holds it). The CRM's purchase lists, totals, filters,
follow-ups and "who bought this" are read from the till's tickets, and, for the lines that have no ticket (the
history), from the CRM's copy. The till still writes the copy (`crm_transactions`), so going back is one paste. No
service and no page change is needed: crm-api reads `crm_lines` with the same 22 columns. The CRM page has Russian
words for the new category words.

- `crm_lines_copy` (view): the copy's reading under its own name, the text `crm_lines` had. The comparison
  (`ops_sales_compare`, `ops_sales_compare_detail`, `db/checks/sales_compare.sql`) reads it.
- `crm_category_word(type, crm, broad)`: the category in the CRM's words. The Catalogue's type of the design wins
  (ring → 'Ring', necklace → 'Necklace / pendant', strap → 'Strap', bracelet_element → 'Bracelet element' ...);
  else the copy's own word (the till's broad 'jewellery' → 'Jewellery – other'); else the design's broad category;
  'Unassigned' stays.
- `crm_client_now` (view): each client record and the record its purchases belong to now (one or two merges on).
  Three parts, so that a filter on one client reaches an index in each (with the new index on
  `crm_clients.merged_into`).
- `crm_sale_facts` (view): one row per purchase line, the sale's facts only, no Catalogue name or picture: the lines
  of posted, non-training tickets with a client, and the copy's lines with no ticket line (the history keeps the
  design and colour the copy stored). A ticket line takes the copy's colour only when the copy's design is the
  line's. Lists, totals and filters read this.
- `crm_lines_next` = the facts with the colour, names and picture worked out from the Catalogue (same 28 columns);
  `crm_lines` = its first 22 columns; `crm_client_totals_next` counts the facts.
- Readers moved to the facts: `crm_queue` (brands_bought), `crm_cockpit` (follow-ups), `crm_set_state` (no delete
  with purchases), `crm_insights`, `crm_health`, `crm_attention_ids`; `crm_recompute_purchases` stores what
  `crm_client_totals_next` counts; `crm_merge` counts both records after the merge; `cat_model_buyers` reads
  `crm_lines_next`; `crm_brand_canon` also looks a brand up in the ticket lines.
- Five indexes (the Catalogue's article match, the brand helper, the merged records) and every client's six stored
  figures counted again. The migration stops, changing nothing, while `crm_lines` and `crm_lines_copy` do not hold
  the same number of lines (a counted ticket line with a client and no line in the copy, or the other way round):
  run `db/checks/sales_compare.sql` first.

What staff see: a sale shows as the ticket holds it (the price before discount, the line's seller, the ticket's
design); the category in the Catalogue's words; a merged record's sales under the record it was merged into, and
the merged record with empty figures; "who bought this" by the ticket's design, the history by the design the copy
stored. Speed, on synthetic volume (`db/tests/ops_t4_switch_speed.sql`, 2,000 clients, 8,000 tickets, 1,000 lines
of history): one client's list under 10 ms, the brand count of every client about 0.2 s, every client's figures
about 20 ms.

Tests: `db/tests/ops_t3_switch_readers.sql` (the readers, the merge, the guard, the words, the rights, the rollback
file and the migration twice), `db/tests/ops_t4_switch_speed.sql`; `ops_t1` compares `crm_lines_copy` with the new
reading; `ops_t2`, `crm_t2` and `crm_t3` run this step's rollback before the older ones (and `crm_t2`, `crm_t3`
this migration again after them). Undo: `db/rollback/ops_w5_02b2_switch_readers_rollback.sql` (back to step 1:
`crm_lines` reads the copy again, the views and eleven functions as they were, the new views, function and indexes
dropped, the figures counted from the copy again).

## People: one list, and a link beside every seller and owner (slice 5.3a)

`archive/20261229_acc_w5_03a_people_links.sql`, live since 19 Dec 2026. Nobody sees a difference: every screen, service and
function keeps reading and writing the names as today. Only Access lists the former sellers, under "Switched off",
each marked "No passcode" (approved 19 Dec 2026). Names and labels are compared without case and outer spaces
throughout. The step locks the ten tables it changes up front, in the till's order (`crm_clients`, `ops_tickets`,
`pos_drafts`, the three `perf_` tables, `tsk_tasks`, `board_users`, `crm_sales_reps`, `crm_rep_aliases`).

- `board_users.sells` ("Sells"): set, when the column is made, for every person with a seller label
  (`crm_rep_label`) other than the store's own 'Shared (store)'. A run again does not set it again.
- The former sellers become people, made from the seller list (`crm_sales_reps`), never typed: each switched-off
  row that is not 'Unassigned' (nor labelled 'Shared (store)'), that no person's label points at, **and whose source
  name is on at least one ticket (`ops_tickets.seller`) or client (`client_owner` or `assigned_owner`)** becomes a
  switched-off person named by its label, with the role 'Former sales executive', "Sells", no right, no passcode,
  and a sign-in value (`none:` and a random uuid) that no passcode can match (sign-in compares the passcode's sha256
  in hex, and asks for a switched-on person). A row nothing names (the import's empty 'Sales rep N' rows) never
  becomes a person and keeps no person. The step counts the rows first and stops if it adds another number; it also
  stops, adding no one, when such a label is empty or already someone's name, when two share a label, or when a
  switched-on seller has no person.
- Access (`acc_person_json`) says `passcode: 'none'` for a person whose sign-in value is `none:...`; the page shows
  "No passcode" / "Нет кода" on the card and says in the panel that one is issued before switching on.
  `acc_save_person` refuses to switch such a person on: "Issue a passcode first." (the page has the Russian).
- `crm_sales_reps.person_id` and `crm_rep_aliases.person_id`: the person each seller and each old spelling is
  (`acc_rep_person(source_name, label)`: the person whose label is the row's label, a switched-on one before a
  switched-off one; no one when none or two). 'Unassigned' ("Shared (store)") has none: the store as a whole.
- `acc_person_of(name, kind)`: the person a stored name stands for. For a seller or client owner name
  (`kind = 'seller'`): the seller list first (source name, then old spelling, then label), and a person's own name
  last, so that a seller's name is never read as another person who happens to be called so. For a task owner
  (`kind = 'person'`, the default): a person's own name first, then the same three. The first step that finds the
  name decides (a seller with no person is no one); '', 'Unassigned' and 'Shared (store)' are no one; when a step
  finds two people, no one.
- Link columns beside the names: `ops_tickets.seller_id`, `pos_drafts.seller_id`, `perf_seller_rules.person_id`,
  `perf_ticket_marks.person_id`, `crm_clients.client_owner_id` and `assigned_owner_id`, `tsk_tasks.owner_id`, each a
  reference to `board_users` (emptied if the person were deleted), indexed where a later reader will look a person
  up; `perf_seller_months.person_id` existed and its empty rows of the split are filled. A month saved the old way
  (no share: `share_pct` is null) stays unlinked, also for rows written later: Performance reads a linked row as a
  split row (the person's label as its name, the person picked in the form, the months a person sees), so linking
  them would change what it shows; 5.3b moves those readers first. Every other row is filled from its name, and no
  "last changed" date moves (the client records are written as a system recount, set for the transaction only).
- `tsk_tasks.helper` is out of this step: it is free text that often lists several people ("X, Y", "X; Y") or holds
  other words, so it stays plain text with no link (a list of helpers needs its own design later).
- `acc_fill_person_links(kind, name, link, ...)`: one trigger per table (`*_person_links`, before insert or an update
  of the name) keeps the link filled from the name for every row written afterwards; a link the writer sets itself
  stays. `acc_fill_seller_list_links()`: four triggers keep the seller list's links current: a seller row added or
  given another source name or label (`crm_sales_reps_person_link`), its old spellings following a change of its
  person (`crm_sales_reps_alias_links`), an old spelling added or moved (`crm_rep_aliases_person_link`), and a person
  added, deleted, switched on or off, or given another label (`board_users_seller_list_links`).
- The new links stay out of what the screens are sent: `pos_ticket_detail` leaves `ticket.seller_id` out, and
  crm-api v15 (`crm/src/api/index.ts`) leaves `client_owner_id` and `assigned_owner_id` out of the client card.
  **crm-api needs a deploy** (`py deploy/deploy.py crm-api`), best before this migration goes live: until it is
  deployed after the migration, the card's answer carries the two ids (no screen shows them).
- The end check stops the migration while any name that stands for a person is not linked to that person (names of
  the store, its label and its old spellings, are no one and rightly so), a row of a month saved the old way has a
  link, a seller's source name or label or an old
  spelling reads as anyone but its own person, a seller that is switched on or named on a ticket or client is no
  person, the store's label marks someone as selling, or a former seller could sign in or holds a right.

The readers and writers move to the links in 5.3b. Test: `db/tests/acc_t2_people_links.sql`. Read-only check at any
time: `db/checks/people_links.sql` (every count 0). Undo: `db/rollback/acc_w5_03a_people_links_rollback.sql` (drops
the eleven triggers, the link columns, the four functions and "Sells"; deletes the former sellers the step added,
unless something points at them; puts `acc_person_json`, `acc_save_person` and `pos_ticket_detail` back as they were;
the split's other links stay; crm-api v15 can stay).

## People: the tools read and write the person links (slice 5.3b)

Five migrations, waiting for their go-live: `20261230_acc_w5_03b1_foundation.sql`, `_03b2_till.sql`,
`_03b3_perf.sql`, `_03b4_crm.sql` and `_03b5_tasks_list.sql`. The one list of sellers is now the people with the
**Sells** tick in Access; the till, Performance, the CRM and Tasks read and write the person link beside each name, and
show a seller by label (the sales rep name, else the person's name). Names stay beside the links as a snapshot; the
link is the truth. The store has no person: its name is stored as 'Unassigned' with no link and shown as
"Shared (store)". In production every seller is linked and every label is the old list's (pre-checks P1-P8, 19 Dec
2026), so the lists, owners, receipts and figures read the same.

1. **Foundation** (`_03b1`): the Sells tick in Access (read, saved, written to Access's history; a seller's sales rep
   name may not be the store's or anyone else's); the views `acc_sellers` (the sellers, by label, switched on or not)
   and `acc_seller_names` (every spelling of a seller, with the person and label; a person's own name and sales rep
   name whether or not they sell now, so a seller whose Sells tick is taken away keeps their past sales); `acc_seller_label`,
   `acc_seller_pick` (the link a writer stores: no one for the store, else a switched-on seller, else the writer's own
   refusal); the link triggers both ways (a link the writer sets brings the person's name); the line links
   `ops_ticket_lines.seller_id` and `pos_draft_lines.seller_id`, filled; the months saved the old way linked.
2. **The till** (`_03b2`): `pos_post_sale` and `pos_suspend` store the seller's link (and a line's own); the labels the
   till shows, the receipt's "Seller:" line and the ticket list and search go by the link. The line links are filled
   again.
3. **Performance** (`_03b3`): the eleven `perf_*` readers and writers go by the person: the seller lists, the tickets'
   seller (correction, rule, ticket), Incentive one line per person, the month's split keyed by person.
4. **The CRM** (`_03b4`): `crm_queue` gains `owner_id`, `owner_kind` (named, store, left) and `historic_owner_label`
   at the end and reads `owner_label` from the person; `crm_sale_facts` gains `advisor_id`; "Sales people seen"
   counts people; the owner writers pick with `acc_seller_pick`; the cockpit, insights, attention list, merge and
   "who bought this" read the links. `crm_export_rows` still gives the owner's stored name, which crm-api labels.
   A record with no owner name now counts as the store (production 19 Dec: none).
5. **Tasks and the old list** (`_03b5`): `tsk_save` stores the owner's link with the name; Access's count of a
   person's tasks (`acc_tasks_of`) and the hand-over on switch-off (`acc_switch_off`) go by `tsk_tasks.owner_id` and
   store the taker's name and link (the helper stays free text, by name). The table `crm_sales_reps` is renamed
   `crm_rep_names` and a view `crm_sales_reps` takes its place: the same five columns, the label and "active" of the
   linked person (a row with no person, the store or an import's 'Sales rep N', keeps its own), service_role only,
   with an INSTEAD OF trigger (`acc_seller_list_write`) that sends writes to the table, so the Colibri import and its
   undo keep working. The seller list's link trigger now only fills empty links: a sales rep name changed in Access
   renames the seller and never relinks or unlinks a row. The line links are filled once more. Nothing new may read
   the old list: `qa/test_seller_list_readers.py` fails when a function file or a service names `crm_sales_reps`,
   `crm_rep_names` or `crm_rep_aliases` outside its allow-list (the resolver and its helpers, the link triggers, the
   Colibri loaders and `crm/src/import-api`).

What staff see: Access's Sells tick ("Продаёт"). Performance shows a seller's label where it printed the ticket's
spelling (only for the six former sellers, whose label equals today's), and says a person "needs the Sells tick in
Access". The CRM's "Sales people seen" counts one person once under two spellings (no client changes today); its
owner filter leaves out empty "Sales rep N (left)" entries. In the minutes between the database steps and the deploys
an old service may show "Shared (store)" or a raw name for a new ticket: deploy straight after the merge.

**Go-live**, in one sitting, each step on the owner's yes: the five pastes in order (`_03b1` to `_03b5`, each made by
`db/dev/make_paste.sh` from the same commit; `_03b1` and `_03b5` both lock `board_users`, so run each of them in a quiet
minute), then the drift check and its record, the merge, and the deploys: sales-api, crm-api (v16), crm-cockpit,
access-api. perf-api and tasks-api did not change and are not deployed. Then `db/checks/people_links.sql` (every count
0). A step does not take its locks in the till's order (a post picks its seller, reading the seller list and the
people, before it locks the suspended sale), so a sale posted at that moment can meet the step: a deadlock or
lock-timeout error aborts only that step: run the same step again. Each paste is one transaction and safe to run
twice, so nothing of the aborted run is kept. The database works after each step on its own, with the services of
before the deploys (`db/tests/acc_t5_step_by_step.sql`): no step includes a function file whose text needs a later
step (so `pos_ticket_detail` changes in `_03b2`, not `_03b1`; until then a ticket's lines carry `seller_id`, which
the sales-api of before 5.3b leaves out, `LINE_KEYS`).

**Undo**, in reverse order: `db/rollback/acc_w5_03b5_tasks_list_rollback.sql`, `_03b4_crm_rollback.sql`,
`_03b3_perf_rollback.sql`, `_03b2_till_rollback.sql`, `_03b1_foundation_rollback.sql` (and only then, if 5.3a is to go
too, `acc_w5_03a_people_links_rollback.sql`). After the 03b4 undo deploy crm-api v15 and the crm-cockpit of before
it; after the 03b2 undo, the sales-api of before it. After the 03b1 undo, Access works but loses the Sells tick: the
new access-api and page send `sells`, which 5.3a's `acc_save_person` ignores, and 5.3a's `acc_person_json` sends no
`sells`, so the tick shows unticked and a click on it saves nothing. Either redeploy the access-api and the Access page
of before 5.3b (`access/` at commit `382b54c`), or accept the unticked box until 5.3b goes live again.
`db/checks/people_links.sql` names `crm_rep_names`, so it runs only while 03b5 is live (after the 03b5 undo, use its
text from before 5.3b5 in git history).

The view `crm_sales_reps` shows a linked row with its person's label and "active". An UPDATE of `label` or `active`
through the view on a linked row is stored in `crm_rep_names` but not shown (the view keeps showing the person's).

Tests: `db/tests/acc_t3_sells_foundation.sql`, `pos_t10_people.sql`, `perf_t7_people.sql`, `crm_t4_owner_links.sql`,
`tsk_t4_owner_link.sql`, `acc_t4_seller_list_view.sql`, `acc_t5_step_by_step.sql` (each step alone, with the services of before); `acc_t2`, `acc_t3`, `crm_t2`, `crm_t3`, `ops_t2`, `ops_t3` and
`tsk_t2` undo the later steps first and apply them again. Read-only check at any time after the go-live:
`db/checks/people_links.sql` (every count 0).

## Sales: the purchase history is frozen (follow-up 5.5)

`20270101_ops_w5_05_freeze_copy.sql`, not live yet. It is step 3 of slice 5.2b, moved out of wave 5 into its own
follow-up: it goes live once the next sale has been posted and `db/checks/sales_compare.sql` has been read again, not
on a fixed date. Since step 2 the screens read a sale from its ticket; the CRM's copy of the sales was still written
by the till, and read only for the lines that have no ticket (the history). This step ends the second writing:

- **The till writes a sale once.** `pos_post_sale` and `pos_void_ticket` no longer write the copy; both still count
  the client's six stored figures again. A line's purchase number (`ops_ticket_lines.purchase_no`) keeps coming from
  the same sequence (`crm_transactions_id_seq`), so the numbers of tickets and history never collide.
- **`crm_merge`** no longer moves lines of the copy to the surviving record: `crm_client_now` already reads a merged
  record's purchases under the survivor. `crm_merge_log.moved_tx` (read by nothing) now stores the purchase numbers
  that read under the merged record at the merge, tickets and history alike.
- **The refreshers are gone, but for one thing**: `cat_link_transactions`, `edt_photo_crm_refresh`, the triggers
  `cat_photos_relink` (on `cat_photos`) and `crm_transactions_cat_link` (on the copy) with their functions are
  dropped, and the four `cat_photo_*` functions lose their calls. They wrote the copy's stored design, colour, names
  and picture. The names and the picture are worked out from the Catalogue at read time (`crm_lines_next`): the
  three stored columns `cat_name_ru`, `cat_name_en`, `cat_thumb_url` are read by nothing live (only by the
  quarantined view `crm_lines_copy`) and stay as they are. The design and colour are different: `crm_sale_facts`
  still reads `cat_model_id` and `cat_variant_id` from the table, for the lines with no ticket and for the older
  ticket lines that name no design themselves. So the Catalogue load keeps matching them: the new function
  **`cat_link_purchase_history()`** (definer, `service_role` only) matches every line again from its article, as the
  old one did, and writes those two columns and nothing else, only where they differ; `cat_load` calls it where it
  called `cat_link_transactions`. An old purchase therefore still follows a design that is loaded later or comes
  under another reference. The migration itself does not run the match.
- **The table is renamed** `crm_transactions` → `crm_purchase_history`: same rows, columns, sequence, indexes and
  constraint names. The views follow the rename by themselves; the function texts that named the table are changed.
- **Frozen**: every row, and in it every column except the two Catalogue link columns (`cat_model_id`,
  `cat_variant_id`), which only the Catalogue load refreshes. A row trigger (insert, update, delete) and a statement
  trigger (truncate) refuse every insert, delete and truncate, and every update in which any other column differs
  (the whole row is compared, the two columns left out), with "crm_purchase_history is frozen", for every role and
  with no switch. Both triggers are `ENABLE ALWAYS`: they also fire in a session with
  `session_replication_role = replica`. `service_role` keeps `select` only; the match runs with its owner's rights. The link
  `ticket_line_id` → `ops_ticket_lines` changes from ON DELETE SET NULL to ON DELETE RESTRICT (same name): a ticket
  line that a line of history points at cannot be deleted, so nothing can turn a ticket's sale into "history" behind
  the freeze. Training tickets, the only tickets a live function deletes (`pos_clear_training`), never had a line
  in the copy. The sequence `crm_transactions_id_seq` is still owned by the table's `id` column: the table must not
  be dropped before the sequence is given another owner (the table's comment says so).
- **Switched off, kept for review in slice 5.4** (closed to `service_role`, each with a comment that starts
  "QUARANTINED by follow-up 5.5"): the Colibri refresh `crm_import_prepare`, `_decide`, `_apply`, `_undo`, `_summary`,
  `_detail`; the Colibri ticket loader `ops_load_tickets`; the linker `ops_link_crm_tickets`; the comparison
  `ops_sales_compare`, `ops_sales_compare_detail` and the view `crm_lines_copy`. The owner can still run the
  comparison in the SQL Editor (`db/checks/sales_compare.sql`). `crm_import_stage`, `_list`, `_discard` and
  `_card_changes` do not touch the purchase history and stay as they are; no service calls any of them.

What staff see: nothing. No page changes. One service changes, **crm-import** (`crm/src/import-api`): a request that
carries `tickets` is refused with 410 "The ticket load is switched off: sales are posted through the Cash Registry."
before its key is claimed; chats, missed requests and stock enrichment load as before.

The migration stops, changing nothing, unless exactly one of the two table names exists, and at its end unless the
table's rows are the ones it found (the count and two fingerprints: the frozen columns, and the whole row, since the
step does not run the match), the triggers (`ENABLE ALWAYS`), rights and link are in place, no function text names the
old table or a dropped function, the match writes the two link columns only and `cat_load` runs it, and the
switched-off functions are closed and marked.

**Go-live**, on the owner's yes, after a sale has been posted since step 2, in this order:

1. `db/checks/sales_compare.sql` (no unexpected kind) and the verify query kept with the paste.
2. **Deploy crm-import first.** Its 410 comes before the request's one-time key is claimed, so from then on a ticket
   load is refused whole and its key stays unused. With the database step live under the older crm-import, a ticket
   load would claim its key and only then meet the database's refusal (`ops_load_tickets` is closed to
   `service_role`): the request fails with its key spent.
3. The database step: the paste made by `db/dev/make_paste.sh`, the verify query again, the drift check and its record.
4. The merge.

The step takes all its locks up front, in the order the till takes them when it posts a sale: `ops_ticket_lines`,
the table, `cat_photos` (all three ACCESS EXCLUSIVE, the strongest it needs, so that none is raised later: changing
the link drops it, which locks `ops_ticket_lines` that way) and `crm_merge_log` (a comment; it stops nobody). A sale
in flight is waited for and cannot deadlock with it. A photo being saved in the Catalogue at that very moment, and a
Catalogue load, take `cat_photos` and the table the other way round and could: run the step in a quiet minute, with
no Catalogue load running. A lock-timeout or a deadlock aborts the whole step, changing nothing; run it again.

**Undo**: `db/rollback/ops_w5_05_freeze_copy_rollback.sql` (the table's old name, the triggers, rights and link as
before, the four refreshers and the nineteen function texts of before; `cat_link_purchase_history` is dropped, the
load calls `cat_link_transactions` again; the same locks in the same order; its end check looks only at the
functions it restores). It does not write the copy for sales posted,
voided or merged while the step was live: those sales read from their tickets and have no line in the copy, which the
comparison then reports as `line.only_in_tickets`. To load Colibri tickets again also deploy the crm-import of before.

Tests: `db/tests/ops_t5_freeze_copy.sql` (a sale, a void, a void of an older sale and a merge as `service_role` leave
the table byte for byte as it was while the lists and figures are right; a Catalogue load that adds a design, and one
that moves a colour under another reference, give a line of history and an older ticket line their design and colour
in `crm_lines_next` while every other column stays byte for byte; `service_role` cannot write the two link columns
itself, and an update that changes any other column with them is refused for the owner too; every other kind of
write is refused, in replica mode as well; the link refuses; the switched-off functions are closed; the migration twice, the rollback back to the previous drift line,
twice, and the migration again). The older tests seed the history through `db/tests/fixtures/frozen_history.sql`
(the triggers off only around the seeding); the tests that run older rollbacks run this one first.

## Catalogue: held pieces

`archive/20270102_cat_held_01_counts.sql`, live since 22 Dec 2026. A design whose only piece is damaged, reserved or booked
out read "Sold out" in the Catalogue, the same as a design that is gone, because the Catalogue counted a piece in
stock and a piece in transit and nothing else. The migration gives each colour (`cat_variants`) and each design
(`cat_models`) three more counts, `qty_damaged`, `qty_reserved` and `qty_booked_out`, and the list filter one more
availability, `held`: nothing in the boutique, on its way or to order, but such a piece. `out` (Sold out) is from
then on a design with no held piece either. Such a piece is still not offered: stock counts, prices, sizes, the order
of the lists and hidden designs are as before.

- `cat_refresh_stock` keeps the counts, from the trigger that already runs on every change of a piece. The two
  before-insert triggers start them at 0 for a Catalogue load; `cat_apply_incoming` does not copy them with a design.
- `cat_rebuild_facets_v2` gives the tag `held` to the colours that hold the piece. The step does not run it: it marks
  the caches as due, and the next read of a Catalogue list rebuilds them once.
- `cat_filter_v2` takes `held` as an availability, and offers it among the options only to a caller that says
  `held_reasons: true` or has chosen it. The service and the page of before never say so and see the five options they
  know.

The step takes the register (`ops_pieces`) in EXCLUSIVE mode, then the Catalogue writers' advisory lock, then the two
Catalogue tables, in the order of a Catalogue load; a lock that is not free in 5 seconds aborts it whole. No row is
rewritten: only the colours and designs that hold such a piece are written, in the three new columns (`updated_at`
stays). It can be run twice.

**Go-live**, each step on the owner's yes: the database step, its verify query, the drift check and its record; the
merge; **then deploy catalogue-api** (v23 selects the new columns, so it must not go before the database step). In
between, everything works and says today's words, with one difference: a held design is no longer listed under the
Sold out filter.

**Undo**: first deploy the catalogue-api of before (v23 cannot read without the columns), then
`db/rollback/cat_held_01_counts_rollback.sql`. The page may stay: with the older service it says today's words.

Tests: `db/tests/cat_t7_held.sql` (counts, tags, lists and options through every state, a move, a delete, a hidden
design, Training, a Catalogue load, the step twice, the rollback twice), `qa/catalogue-held.cjs` (the service),
`catalogue/src/qa/test.js` (the words).

## Clients: a name of two letters (wave 6, slice 6.4)

`20270103_crm_01_two_letter_names.sql`, live since 23 Dec 2026. `crm_client_add` (the CRM's "Add a client", and a new client of a
till sale when it is posted) wanted three characters: it refused «Ян» and "Li" and took "123". Now a name needs two
letters of any script; figures and signs are not letters. One function changes, by one condition. Its sentence stays
"Write the client's name.", word for word, because the till knows a refusal by its sentence. No row is touched: records
on file keep their names, and a suspended sale keeps the form it holds and posts as before; only one that holds figures
for a name (three characters without two letters) is refused at Post, with that sentence, until the name is put right.

The step first checks that the database tells letters of any script from signs, and stops with nothing changed if not.
Test: `db/tests/crm_t5_two_letter_names.sql`. Undo: `db/rollback/crm_two_letter_names_rollback.sql`, after the pages of
before are back. Go-live: this step, the drift check and its record, then the merge (the other way round, «Ян» would be
refused at Post). The older pages work with the new function. No service is deployed.

## Cash Registry: one reference per posting attempt (wave 6, slice 6.4, part C)

`20270104_reg_01_post_refs.sql`, live since 23 Dec 2026. When the connection drops while a sale is being posted, the till
cannot know whether the sale exists. From this step it sends a one-time number with each press of Post and can ask
about it. New objects only; nothing that exists changes, and nobody uses them until sales-api is deployed.

- `pos_post_refs` (table): one row per attempt, posted or closed, who, a fingerprint of the sale, the ticket and the
  answer the till was given (references, mode, total). No client's name or phone. Closed to the outside roles like
  `pos_drafts`; the person link is filled as in the other logs, and `db/checks/people_links.sql` counts it (the check
  reads the new table, so on production it is run after this step).
- `pos_post_once(sale, reference, person)`: posts through `pos_post_sale`, which is unchanged. The same reference again
  gives the first ticket back; with another sale or another person it is refused.
- `pos_post_check(reference, person, may manage the till)`: posted, not posted, or still running (it waits 3 seconds
  at most). "Not posted" closes the reference, so a late request with it is refused.
- **A refused sale closes its reference too.** It was planned to leave no trace. But one request can reach the
  service twice: if the copy that is answered was refused and the cause then went away, the other copy, arriving late,
  would post a sale the till had already called not posted (a second ticket in training). So `pos_post_once` answers
  a refusal instead of raising it, and the service turns it into the usual `409`.
- **The rows are kept for good.** A row deleted would turn a real sale into "not posted".

Test: `db/tests/pos_t11_post_refs.sql` (with second sessions, in a scratch copy of the test database). Undo:
`db/rollback/reg_01_post_refs_rollback.sql`: drops the two functions, keeps the table, and only after the previous
sales-api is back. Go-live: this step when nobody is selling (the links hold `ops_tickets` against writing for a
moment), the drift check and its record, the merge, then `deploy/deploy.py sales-api`. Each state in between works: the
old page and service never use the new objects, and the new page falls back to `post` while the service is the old one.

## Catalogue: one card per design, step 1 (folding)

`20270105_cat_fold_01_level.sql`. The Catalogue will show one card per design with buttons for its versions (gold, carat,
strap colour). A "design" in this database is one reference (`cat_models`), so the level above it is called a fold. This
step makes the level and the rule. New objects only: nothing that exists changes, and nothing reads them yet.

- `cat_folds`: one row per folded design. `cat_fold_members`: one row per reference the rule can read, with its state:
  `alone`, `joined`, `check` (a person is asked) or `apart` (a person said so). `cat_fold_log`: every answer, with the
  rows as they were. Closed to the outside roles.
- `cat_fold_key`: what a brand's reference says about its design. A brand without a rule, and every watch, gives null and
  never folds. A new brand is a new branch here, with its lines in `cat_t8_fold_key.sql`.
- `cat_fold_suggest`: joins, check or new, for a reference on file (`cat_fold_row`) or a row of an upload. Any doubt is a
  check: a price gap over 25%, another carat, other or coloured stones, another name, two versions with one button, a
  number that does not tell (Dinh Van: the first five digits and the name must both agree), two cards. Price and carat are
  not looked at where the carat is the version (Fabio).
  Every reference the card would then hold is compared, on both sides. A reference without stones on file reads as plain
  (the column has no "not known"), unless it has a stone weight; a file's row without the stones is a check.
- `cat_fold_assign` records it for one reference, `cat_fold_fill` for all. **A person's answer (`cat_fold_decide`: join,
  apart, undo) is never overwritten by them.** A sold-out reference is
  never a question: it stands alone with its reasons and is asked about when it can be sold again. `cat_fold_fresh` (run by
  both) reads a reference again whose type, name, stones or gold were corrected (`read_as`). `undo` gives the rows back as they were and
  judges again what the rule had added since. When two sizes of one reference are merged (`cat_merge_sizes`), a person's
  answer moves to the one that stays (`cat_fold_carry`, a trigger) and is in the log there.

Tests: `db/tests/cat_t8_fold_key.sql`, `db/tests/cat_t9_fold_decide.sql`. Undo:
`db/rollback/cat_fold_01_level_rollback.sql`. Go-live: this step, the drift check and its record, then
`select cat_fold_fill();` and the owner's first answers (kept with the owner's records, not here), then the merge. No
service is deployed.

## Catalogue: one card per design, step 2

`20270106_cat_fold_02_page.sql`. The Catalogue's lists and counts can be of designs, a reference's sisters come with it, and
one switch turns it on. The migration changes nothing a person sees: the switch, `cat_facet_revision.folded`, is off after it.

- `cat_filter_v2` takes `folds` (one row per fold, the row being the reference to open, with `matched_models`: those the
  filters let through; every count is of folds) and `offered` (without what is sold out, for the client's view). Without
  them its answers are the ones from before.
- `cat_reference` says `folds` and counts folds while the switch is on.
- New, for the service only: `cat_fold_label` (what tells a version from its sisters), `cat_fold_versions` (a design's
  versions with stock and price; nothing while the switch is off), `cat_buyers_of` (who bought these references; `cat_model_buyers` now calls it).
- `cat_merge_sizes`: a reference that never arrived gets an empty list of years, not null.

Order: this migration, the merge, the `catalogue-api` service, then the switch:
`update cat_facet_revision set folded = true where singleton;`. Back, at any moment and without a deploy: the same with
`false`; a page that is open keeps asking and gets references from then on. Before the older service is deployed again the
switch goes off and open pages are loaded again (it refuses the word `folds`). The whole way back is `db/rollback/cat_fold_02_page_rollback.sql`, after the older service is deployed again.
Test: `db/tests/cat_t10_fold_page.sql`.

## Catalogue: one card per design, step 3

`20270107_cat_fold_03_arrivals.sql`. New references find their card by themselves.

- `stk_import`: each row of a new reference says `design: {result: joins | check | new, with, reasons}`, the summary `joins`
  and `to_check`. The load runs the rule (`cat_fold_take`) over the file's designs; the preview (`stk_fold_preview`) makes
  the new ones, runs the same rule and undoes it all; it writes no row that is there already, so no sale waits for it, and
  it compares with today's prices, not with those the same file brings. A fault in either is caught: `design_failed`, and the load goes on.
- `cat_load` ends with `cat_fold_fill()`, caught in the same way. Answers of people stay.
- `stk_row_design`: Fabio's reference with a ring size at its end is the reference without it, when that one is on
  file (also beside the long one); the size goes to the piece (a size in its own cell wins).
- `cat_fold_row`: a reference whose price is only on its pieces (an upload's) gives that price to the rule.
- `stk_design_list`, `stk_design_decide`: Inventory's "Same design?".

Order: this migration, the merge, the `stock-api` service. The old page ignores the new fields; the new page leaves the
section out while the service is the old one. Undo: `db/rollback/cat_fold_03_arrivals_rollback.sql`, after the older service.
Test: `db/tests/cat_t11_fold_arrivals.sql`.

## Performance: the figures' step (slice 6.5b)

`20270108_perf_w6_01_figures.sql`. Functions only: seven changed, one new (`perf_periods`). No table, no data, no right.

- **One new client, one bonus** (the owner, 24 Dec 2026), from January 2027 on: the programme with the lifecycle `new` counts
  a client's first receipt only, for the seller of that receipt. A second receipt on that day earns neither a second "new
  client" nor a "repeat client" bonus. Earlier months, and the Month screen's receipts by lifecycle, stay. A sale has a day and
  no hour, so the first of two is: at the till the one posted earlier (`ops_tickets.loaded_at`), from Colibri the lower number.
- **The same for a client who is back** after more than 250 days (the owner, 25 Dec 2026): the programme with the lifecycle
  `recaptured` counts the first receipt of the day of return only, and the second is no "new" and no "repeat" one either. The
  programme `returning` counts receipts, as before.
- Managers counts each new client, and each client who is back, once, as before. From January 2027 the sellers' lines add up to
  that count, but for three cases: a first receipt with no seller (it is in no seller's line until the ticket is corrected), a
  card over two stores (it counts the clients of both, the sellers' lines are those of one store) and a line of a card with
  its own dates (it counts those days only, the sellers' lines the whole month).
- **`perf_my` shows dollars at 12 000**, as the other tabs do. The line of a large ticket keeps the month's rate (`perf_fx`).
- **`perf_my` cuts the store's share of its target** to two decimals of a percent and no longer rounds it up: 84.996% was sent
  as 85%, the step of the factor beside it. The page has only the share, not the store's sums, so it cannot do this itself.
  `perf_manager_card_json` cuts the same way; `perf_incentive` stays, and so does the person's own share, which the page works
  out from the two sums.
- **`perf_year.complete`** is true only when the year's last day has passed in Tashkent. From then on the year is compared whole,
  also when its last months have no ticket: `through`, `in_period`, `ly`, `plan.to_date`, `attainment` and the bridge then stand
  for all twelve months, as the page's words "The whole year" say. Before, they ended with the last month that had a ticket. A
  year that is not over still does (whole months).
- **`perf_brands` follows the same rule**: a period that is over is set against the whole of the same period last year, so Brands of
  a finished year has the same last year as Year (`total.ly_net` = `ly_full.net`), and a brand sold only in last year's last months
  has its line. A month, a running year and a year with a ticket in December answer as before.
- **Speed.** `perf_tickets` looked up each ticket's previous purchase over all tickets, and a screen asked for it 20 to 70
  times. It is one pass now, and `perf_periods` gives all the periods of a screen from one reading (`perf_period` is that
  function for one period). The answers are the same to the last figure, but for the points above:
  `db/tests/perf_t9_same_answers.sql` puts the old functions beside the new ones. Times: `db/dev/bench_perf.sql`.

Order: this migration, the drift check and its record, then the merge. The page and the service from before work with it.
Undo: `db/rollback/perf_w6_01_figures_rollback.sql`. Test: `db/tests/perf_t8_figures.sql`.

## Tasks: a sensitive task and who may see it (slice 6.6)

`20270109_tsk_w6_01_sensitive_owner.sql`. Functions only: `tsk_snapshot` and `tsk_save`. No table, no data, no right.

- **A sensitive task is not given to somebody who cannot see sensitive tasks** (the owner, 25 Dec 2026). `tsk_save` refuses it
  with "That person cannot see sensitive tasks. Choose another person." It asks when the save changes the owner or the mark, of
  the row as it is under the lock: giving, marking, both at once, a new task. Before, the task was saved and left that person's
  list, and nobody was told.
- Who may see them is the rule of `tsk_me`: switched on, with the sensitive right and with Backoffice. So a task whose owner is
  switched off, or is a name from the old Board, cannot be marked sensitive either. A task with no owner can.
- A task that stands that way already (its owner lost the right since) can still be changed in every other field.
- `tsk_snapshot`: each person in `people` has the key `sensitive`, so that the page can say it before saving. Only a person who may
  see sensitive tasks themselves gets the key; for everybody else it is absent.

Order: this migration, the drift check and its record, then the merge. The page and the service from before work with it, and the
service needs no deploy: it passes both answers on as they are.
Undo: `db/rollback/tsk_w6_01_sensitive_owner_rollback.sql`. Test: `db/tests/tsk_t5_sensitive_owner.sql` (`tsk_t6_same_answers.sql`,
the functions of before beside today's, went when slice 6.7 changed `tsk_save` again); `tsk_t2_archive.sql` undoes this step first and
applies it again.

## Access: two administrators, no copied rights, notices with values (slice 6.6b)

`20270110_acc_w6_01_access.sql`. Two new columns (`sec_notices.data`, `ses_devices.handed_over`), five new functions, twelve changed, two texts of the tool table. No
right of anybody changes.

- **Two administrators, one person.** `acc_save_person` takes `was`: role, rep and sells as the form had seen them. A field that the
  save would change and that is no longer so refuses the whole save. The page from before sends no `was`; nothing is compared then.
- **Rights are given one by one** (the owner, 25 Dec 2026): `copy_from` is refused, a new person starts with every right off.
- **Another administrator's passcode** cannot be looked up, only replaced. It is one while the person holds "manage access", and also when
  the right was taken away after the passcode was issued (`acc_admin_code`). Looking one up and replacing an administrator's leave a notice
  (`acc_passcode_notice`): `passcode_shown` as already read when the one who acts is the only active administrator, `passcode_replaced`
  always unread.
- **Notices carry the values of their sentence** in `data`, so that a page can say it in Russian too. `body` stays. `sec_notice` and
  `ntc_list` got one argument more, with a default; the functions without it are dropped. `pos_post_sale` posts sales and was left as it
  is, so the notice `discount` has no `data`. `ntc_list` takes `p_before` for older notices.
- **History**: `acc_snapshot` says `log_total`, `acc_history` gives 100 lines at a time, of everybody or of one person.
- **Logins** (`usage_report`): the latest sign-ins keep to the period; logins named "QA ..." and "Claude ..." are left out of every figure.
- **A ninth browser** (`ses_settle`): not remembered leaves the notice `device_full`, at most one a day per person; an old one forgotten to
  make room leaves `device_dropped`. Sign-in answers, counts and refuses as before.
- **Switching a person off** (`acc_switch_off`, with `dev_heirs`): a browser that other active people use goes over to the one who used it
  last and stays remembered. Both `acc_switch_off` and the question before it (`acc_tasks_of`) count them.
- **`dev_this`**: which remembered browser is asking, by the fingerprint of its marker; only for an administrator.
- **The tool table**: Access is greyed in the menu for a person without the right, no longer hidden; Tasks in Russian without the long dash.

Order: this migration, the drift check and its record, then the merge, then `access-api`. The page and the service from before work with
the database after it, except that they can no longer copy rights or show another administrator's passcode: they show the refusal.
Undo: `db/rollback/acc_w6_01_access_rollback.sql`, after the older page and service. Tests: `db/tests/acc_t7_save_passcode.sql`,
`acc_t8_devices_notices.sql`, `acc_t9_history_logins_tools.sql`, `acc_t10_w6_way_back.sql`. `ops_t5_freeze_copy.sql`, `crm_t2_...` and
`crm_t3_...` undo this step first and run it again last.

## Catalogue: Reserved and Marketing

`20270120_cat_state_01_labels.sql` (Alex, 25 Dec 2026). Staff reserve a piece or lend it to marketing in the Catalogue, without
Inventory's rights.

- **A right of its own**, `board_users.can_reserve_pieces` ("Reserve and lend pieces" in Access), false for everybody at first.
  `ops_has_right(…, 'reserve_pieces')`: that right or `can_manage_stock`, and in both cases `can_view_catalogue`.
- **`cat_set_piece_state`** does four changes only: in stock to reserved or booked out, and back. It writes through
  `ops_move_state`, as Inventory's buttons do. The caller says what it saw (`p_from`, and `p_since`, the
  piece's `state_since`); if the piece has changed since, or is reserved anew for somebody else, it refuses.
- **"Marketing" is the word for `booked_out`.** The state keeps its name in the database.
- **Three filters**, `reserved`, `marketing`, `damaged`, find every design with such a piece, whatever else of it is in stock;
  a size or a price asked for with them is that piece's own (candidates of origin `label`, which no other list sees). `cat_filter_v2` offers them to a request with `piece_states: true`; without it every answer is as before (`held` too).

Order: this migration, the merge, then catalogue-api v25. The page and the service from before work with it.
Undo: `db/rollback/cat_state_01_labels_rollback.sql`. Test: `db/tests/cat_t12_piece_states.sql`.

## Tasks and the CRM: "With" on a sensitive task, "do not contact" beside a request, no note on a merged record (slice 6.7)

`20270121_tsk_w6_02_helper_crm_requests.sql`. Three functions, `tsk_save`, `crm_cockpit` and `crm_add_note`, and Inventory's description
in the tool table, in both languages. No table changes, no row of a client or a task, no right.

- **"With" follows the rule of the owner** (the owner, 25 Dec 2026). `tsk_save` refuses a sensitive task with somebody under "With" who
  cannot see sensitive tasks: "The person under "With" cannot see sensitive tasks. Choose another person." It asks when the save changes
  "With" or the mark, of the row as it is under the lock. The owner is asked about first, with the sentence of before; a save that changes
  only one of the two is asked about that one.
- "With" is text and no link. Whom it means is asked as `acc_switch_off` asks it: the name without spaces at its ends, capitals or not. A name
  that is nobody here (a workshop, two names in one box) cannot see the task either and is refused. On a plain task any name is fine.
- A task that stands that way already stays as it is and can be changed in every other field, as with the owner. So does one that
  `tsk_carry_over` brings from the Weekly Board, or one that comes back from the Archive.
- **`crm_cockpit`**: each request in `missed` ("What clients asked for") has the key `do_not_contact`, as each date has. The request stays in
  the list. `to_contact` and `follow_ups` leave such clients out, as before.
- **`crm_add_note` refuses a merged record**: "This record was merged into {id}. Write the note there." `{id}` is the record that was kept, at
  the end of a chain of merges. Before, a note written while somebody else merged the client was stored on the merged record and was missing
  on the one kept. The function takes a lock on the client's row, so a note sent while the merge is still running waits for its end. A deleted
  record takes a note, as before, and the refusals about the text come first, as before.
- **The tool table**: Inventory's description says "with marketing" where it said "out", and in Russian «в маркетинге» where it said «выдано»: the
  word of `20270120_cat_state_01_labels.sql`. `ui/registry.json` has the same two sentences (`qa/registry-parity.sh`).

Order: this migration, the drift check and its record, then the merge. The pages from before work with it (an older Tasks or CRM page shows the
refusal's sentence, in English), and the pages of this slice work with the database from before. No service to deploy: both pass the answers
on as they are.
Undo: `db/rollback/tsk_w6_02_helper_crm_requests_rollback.sql`. Tests: `db/tests/tsk_t7_sensitive_helper.sql`, `db/tests/crm_t1_cockpit.sql`,
`db/tests/crm_t6_note_merged.sql`, `db/tests/tool_t1_registry.sql`, `db/tests/tsk_t8_same_answers.sql` (the functions of before beside
today's); `ops_t5_freeze_copy.sql` undoes this step first and applies it again.

## Catalogue and CRM: a piece reserved for a client

`20270122_cat_reserve_01_client.sql` (Alex, 26 Dec 2026). A reservation points to a client of the CRM, or to nobody, and shows on
the client's page.

- **`ops_piece_events.client_id`**: for whom a piece was reserved or lent, kept in its history (the history is append-only). It is
  empty on every line from before: no piece was reserved that day, and the history did not say. The client named then stays;
  a record merged since is read under the one that was kept.
- **Change**: `cat_set_piece_state` also takes reserved to reserved (another day, client or note) and writes the reason
  `reservation_changed`. `state_since` moves with it, so a page that saw the piece before is refused. A day gone by may stay
  when it is not the thing that changes. When nothing differs, nothing is written. A deleted client is refused; a merged one
  stands for the one that was kept (`ops_move_state`, `ops_edit_state`).
- **`crm_client_reservations(client)`** answers `{now, before}` for the client's page. A reservation is an unbroken run of the
  history in which the piece stands reserved for that client. How it ended: `bought` (the piece is sold to this client, also when it was
  put back in stock first, because the till sells what is in stock), `sold`, `released`, `changed` (now for somebody else or nobody), `other`.
- **Merge and delete**: `crm_merge` moves the pieces held for the duplicate; `crm_set_state` refuses to delete a client with a
  piece reserved.
- **The Cockpit** (`crm_cockpit`) gets `reservations`: the rep's clients' pieces whose day is today or gone by.

Order: this migration, the merge, then crm-api and catalogue-api v27. The pages and the services from before work with it.
Undo: `db/rollback/cat_reserve_01_client_rollback.sql` (the history keeps its clients). Test: `db/tests/cat_t13_reserve_client.sql`;
`ops_t5_freeze_copy.sql` undoes this step first and applies it again.

## Catalogue: several designs show one picture file

`20270123_cat_photo_01_shared_file.sql` (Alex, 28 Dec 2026). A brand gives one picture for every carat size of a design; until now each
size kept its own copy of the file.

- **`cat_photos`**: a file may stand on more than one design, once per design (`unique (model_id, path_full)` in place of `unique (path_full)`).
- **`cat_photo_remove`** names a file for deletion only when no other photo uses it. Inventory's service deletes what is named and
  passes over an empty name, so it needs no new version. `cat_photo_add` still refuses a file name that is taken.
- The migration moves nothing. Pointing the copies at one file, and later deleting the spare files, are separate data steps.

Order: this migration, the drift check and its record, the merge, then the data step. No service to deploy.
Undo: `db/rollback/cat_photo_01_shared_file_rollback.sql`; it refuses while two photos share a file. Test: `db/tests/cat_t14_shared_photo.sql`;
`ops_t5_freeze_copy.sql` undoes this step first and applies it again.

## Performance: the big ticket bonus

`20270124_perf_big_01_ticket.sql` (Alex, 28 Dec 2026). A receipt above a threshold pays its seller a share of the whole receipt, on
top of the commission and the programmes. Two functions, `perf_incentive` and `perf_my`; no table, no right, no row of any scheme.

- **The rule is the scheme's**: `perf_schemes.rules.big_ticket`, `{"over_usd": <above 0>, "rate": <above 0, at most 1>}`, both numbers. A
  scheme with no such rule, or one that is not valid, answers as before, with no new key.
- **Which receipts**: a retail receipt with a sale and a seller, whose own net (sales less refunds on it) is above the threshold.
  Exactly the threshold does not count, and two receipts are never added together. The threshold is counted at 12 000 so'm a dollar, whatever
  rate the month has typed. A return posted as a receipt of its own does not take the bonus back; only a refund on the same receipt lowers
  its net. A receipt can be taken out of the retail figures by hand, and then pays no bonus: Correct on the Month screen, "Counted as"
  anything but Retail.
- **What it pays**: the net times the rate, in whole so'm. The most a person can earn on programmes (`person_cap`) and the store's factor
  (`guardrail`) do not touch it. A person without commission and one outside the split get it; one who is not eligible for programmes does not.
- **The answers**: `big_ticket` in each seller and in the total of `perf_incentive` (and so in `perf_month`), and the person's own in
  `perf_my` (`performance/src/api/README.md`).

Order: this migration, the merge, then the scheme's row as data. No service. The page from before works with it.
To undo, first take the rule out of the scheme (the data row), then run the undo file: in the other order the page shows a column of zeros
and the Inputs frame until the rule is gone (no wrong sum).
Undo: `db/rollback/perf_big_01_ticket_rollback.sql`. Test: `db/tests/perf_t10_big_ticket.sql`; `ops_t5_freeze_copy.sql` undoes this
step first and applies it again.

## Catalogue: the assistant ("Ask")

`20270125_ast_01_assistant.sql` (design approved by Alex, 28 Dec 2026). Staff will ask about pieces in the Catalogue and get a read-only
answer. This step is what the service stands on; nothing that exists changes, and the assistant starts switched off.

- **`ast_settings`**, one row: `enabled` (false), `model` (`claude-sonnet-5-6` or `claude-haiku-5-5`), `daily_limit` (40 questions a
  person, Tashkent day), `monthly_usd` (20, everybody together, Tashkent month).
- **`ast_notes`**: short how-to notes, read only when `approved`. The migration adds none: they are loaded as data, never into the repository.
- **`ast_log`**: one line per accepted question, with the answer, what it cost and the person's feedback. Kept 90 days: `ast_status`, which
  the page asks when it opens, deletes older lines.
- **Four functions for the service**: `ast_status` (whether there is a button, how many questions are left), `ast_begin` (accepts a
  question or says why not: `off`, `right`, `limit`, `budget`; gives the last 6 answered turns of the conversation from the last 8 hours),
  `ast_finish`, `ast_feedback` (one's own answer only). An accepted question counts towards the day's limit, answered or not.
  `ast_begin` locks the settings row, so two quick questions cannot both pass the limit. The month's budget counts a question that
  `ast_finish` has not finished yet as 0.10 USD (`ast_log.spent`), then as what it cost.
- **The right**, for the trial: an active person who sees and manages the Catalogue (`can_view_catalogue` and `can_manage_catalogue`).
  The next section gives the assistant a right of its own.
- **A question run** (`ast_begin` with `p_run_model`) does not ask the switch, the right or the daily limit; the month's money it does.

Switch on and off, at once: `update public.ast_settings set enabled = true;` (or `false`).

Order: this migration, the drift check and its record, the merge (the pages show no button), then the service `assistant-api`.
Undo: `enabled = false` hides it; `db/rollback/ast_01_assistant_rollback.sql` removes it, with the log and the notes. Test:
`db/tests/ast_t1_assistant.sql`; `ops_t5_freeze_copy.sql` undoes this step first and applies it again.

## Catalogue: the assistant's own right

`20270126_ast_02_right.sql` (asked by Alex, 28 Dec 2026). Live since 28 Dec 2026 (the database step; the Access page follows with the merge). The assistant can be given to people who do
not edit the Catalogue.

- **A right of its own**, `board_users.can_ask_assistant` ("Ask the assistant" in Access, in the Catalogue's group).
- **Who may ask**: an active person with "See the Catalogue" and this right (`ast_status`, `ast_begin`). "Manage the
  Catalogue" no longer opens the assistant by itself.
- **Whoever had it keeps it**: the run that makes the column gives the right to everyone who sees and manages the Catalogue.
  A later run gives nothing, so a right taken away stays away.

No service changes and no deploy: the services ask the database. Order:
this migration, the drift check and its record, then the merge (the Access page has the right's words; until then it does
not show the new right). Undo: `db/rollback/ast_02_right_rollback.sql` (the old rule comes back; the Access page stays, it shows only the rights the
database names). Test: `db/tests/ast_t2_right.sql`.

## Labels: the tag code

`20270127_lbl_01_tag_code.sql` (design approved by Alex, 29 Dec 2026). Live since 29 Dec 2026. Every piece in the boutique gets a
12-digit code of its own, to be printed as a QR on its tag and scanned at the till. This step is the database only: no page and
no service reads the code yet, and nothing that exists changes its answer.

- **The code**: a 2, a running number in ten digits, and the check digit of a 12-digit product code (GS1): `200000000011`,
  `200000000028`, `200000000035`. One numbering for all stores (`lbl_tag_code_seq`). `lbl_tag_code_make(n)` gives the code of a
  running number; `lbl_tag_code_ok(text)` says whether a text is a code.
- **`ops_pieces.tag_code`**: empty or a code (`ops_pieces_tag_code_check`), and no code twice (`ops_pieces_tag_code_key`).
- **Who gets one**: a piece in store (`in_stock`, `reserved`, `booked_out`, `damaged`), the moment it is written so or becomes
  so, whichever function wrote the row: the trigger `ops_pieces_tag_code` (`lbl_tag_code_trg`) gives it. A piece in transit,
  sold or not received gets none. A piece keeps its code in every later state, sold too; a sold piece that never had one gets
  one when its sale is voided.
- **Nobody writes it**: an insert with a code, and an update that changes, clears or gives one, are refused ("A tag code is
  given by the register, not written by hand.", "A tag code never changes."). The code is not in the list of a piece's
  changes. The number of a deleted piece is not given again.
- **The pieces in store on the day** get theirs in the same run, in one statement; the Catalogue is not counted again. A second
  run changes no code and makes none. The run ends with a check of its own and stops, with nothing changed, if a piece in
  store has no code, a code is not valid, or a piece out of store was given one.

Order: this migration, the drift check and its record, a read-only look (every piece in store has a code, no piece in transit
has one, no code twice, every code valid), then the merge. No service and no page. The till's search reads the code only
after this is live.
Undo: `db/rollback/lbl_01_tag_code_rollback.sql`, and only before any tag is printed: the codes are lost, and a later run
numbers the pieces from 1 again. Test: `db/tests/lbl_t1_tag_code.sql`; `ops_t5_freeze_copy.sql` undoes this step first and
applies it again.

Once tags are printed the undo is not run. What to do instead:

- **To stop new codes for a while** and lose none: `alter table public.ops_pieces disable trigger ops_pieces_tag_code;` keeps
  every code. After `enable trigger`, running the migration again gives codes to the pieces that came into store meanwhile.
- **A piece row put back from a backup** is put back with the trigger disabled, so that it keeps its old code. With the
  trigger on, a row carrying a code is refused, and a row without one gets a new number that no longer matches its printed tag.
- **The sequence is never set back.** If `lbl_tag_code_seq` is behind the highest running number on a piece, a write that
  needs a new code fails on the unique index `ops_pieces_tag_code_key` (and a caller such as `ops_edit_state` may report
  that as a duplicate serial).

## Till: the search finds a tag code

`20270129_reg_02_search_tag_code.sql` (QR scanning, part 2; design approved by Alex, 29 Dec 2026). Live since 29 Dec 2026. The till's search
finds a piece by the 12-digit code on its tag, scanned, typed or pasted. One function changes, `pos_search_pieces`; no table, no right
and no service does.

- **A valid tag code is searched alone**: a text that `lbl_tag_code_ok` accepts, with white space and no-break spaces left out, is
  looked up in `ops_pieces.tag_code` and nowhere else. The answer is the one piece that holds it, or nothing, even when another
  piece has the same digits as its serial, its barcode or in its article.
- **In any state**: the tag's piece comes back with its state, also when it is sold, not received or in transit (by any other text
  the last two stay left out). Only a piece in stock that no suspended sale holds is `sellable`, as before.
- **A serial on two rows** (sold, then listed again by Colibri): each tag gives its own row.
- **Any other text** is answered as before: exact barcode, then exact serial, then words; at most 20 pieces, the same order, the
  same fields. Twelve digits with a wrong check digit are such a text.

It needs `20270127_lbl_01_tag_code.sql`, live since 29 Dec 2026. Order: this migration, the drift check and its record, then the merge
(the page with the camera that takes only a Delardi tag). The page of before works with it, and sales-api is not deployed.
Undo: `db/rollback/reg_02_search_tag_code_rollback.sql` (the text of before; no data changes), and before the undo of the tag code, if
that one is ever run. Once the page of part 2 is merged, an undo leaves the camera finding nothing for a tag.
Test: `db/tests/pos_t12_search_tag_code.sql`; `ops_t5_freeze_copy.sql` undoes this step first and applies it again.

## Labels: the tool

`20270130_lbl_02_labels_tool.sql` (design approved by Alex, 29 Dec 2026). **Waits for go-live.** What the Labels page stands
on: a right, the tool's entry, the record of prints and five functions. The page and its service (`labels-api`) come after
this step; until they are there, nothing calls the functions.

- **The right** `board_users.can_print_tags` ("Print tags"), false by default. The step gives it to nobody: it is switched on
  in Access, person by person. `acc_right_keys()` names it directly before `can_manage_access`.
- **The entry** `labels` in `app_tools`: "Label Printing" / «Печать бирок», seventh, opened by the new right, greyed without
  it. `access` moves from the seventh place to the eighth. `ui/registry.json` holds the same entry.
- **`lbl_prints`**, the record: one row per piece and batch (`unique (batch_id, piece_id)`), with the store, the tag code,
  the layout (`tag_58x31` or `dumbbell_56x13`), the price that was on the paper, whether it was a reprint, who confirmed it
  and when. A batch is one press of Print on the page. A piece that has a print cannot be deleted from the register.
- **`lbl_me(actor)`**: `{"name"}` for an active person with the right; anybody else gets "This account does not have access
  to Labels." `lbl_start`, `lbl_list` and `lbl_record` ask it first.
- **`lbl_rows()`**: the pieces a tag is printed for (a tag code, and in stock, reserved, booked out or damaged), each with
  what its tag says, its arrival date as Inventory shows it (`stk_piece_arrived`), its newest print and how many it has.
  The carats are the number on file, else the text when it is a plain number (an Inventory upload stores the text only).
  The other three read it; it asks for no person and nothing else calls it.
- **`lbl_start(actor)`**: who asks; how many pieces are in store, have no tag yet, or have a tag with another price than
  today's; the brands by name; the arrivals (brand and date) newest first, those without a date last. An arrival's `key` is
  the brand, `|`, and the date or nothing.
- **`lbl_list(actor, filter)`**: at most 500 pieces and the `total`. `which` is `no_tag` (the start, also for any other
  word), `price_changed` or `all`; `brand` and `arrival` as `lbl_start` gives them; `q` of twelve digits, however spaced, is
  a whole tag code, anything else is a part of the serial or of the article in any case, or the whole barcode. A piece's
  `tag` is `none`, `ok`, or `price_changed` when the price of its newest print is not today's. With the key `pieces` (an
  array of piece ids) the answer is those of them that are in store now, whatever their tag, and the other keys are not
  looked at: the page reads the chosen pieces again before it draws their tags. An element that is no uuid is passed over;
  an empty array, or anything that is no array, gives no piece.
- **`lbl_record(actor, batch, layout, pieces)`**: 1 to 500 of `{"piece_id", "tag_code", "price_uzs"}`. Every piece must be on
  file with that very code, or the whole batch is refused ("A piece in this batch is not on file with that code. Load the
  list again.") and nothing is written. The same batch sent again writes nothing more. A piece sold since the list was read
  is recorded and left out of the answer. Also refused: an unknown layout, no pieces, more than 500.

Order: this migration, the drift check and its record, a read-only look (below), then the merge with the page, then the
service `labels-api`. The pages that are live take the list of tools from the database when a person signs in, so from the
database step on their menus and the home page list Labels, greyed with "No access" for everybody, because nobody holds
the right yet; the home page of before the merge keeps its "Coming soon" tile for Labels beside it until the merge.
The read-only look after the step, each answer a count or a yes/no: the statement `python3 ui/inline_registry.py
--production-check` prints (`registry_rows` is 8, the three `..._open` counts are 0, `registry_matches` is true: the
database's list of tools equals `ui/registry.json`); `labels` is at position 7 and `access` at 8; `board_users` has the
column and nobody holds the right; `lbl_prints` is there and empty; and the row of `db/checks/drift.sql` equals
`db/checks/drift.expected`.
Undo: `db/rollback/lbl_02_labels_tool_rollback.sql` (the functions, the record with every row in it, the entry and the right
go; Access is the seventh tool again; the tag codes of part 1 stay). Take the page and the service away first. Test:
`db/tests/lbl_t2_labels_tool.sql`; `ops_t5_freeze_copy.sql` undoes this step first and applies it again.
