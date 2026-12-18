# Migrations

This folder holds the migrations that are newer than the baseline (`db/schema.sql`): the changes being prepared,
and the ones gone live since the baseline was last refreshed. Right now there is one, waiting for its go-live:
`20261227_ops_w5_02b1_finish_reading.sql` ("Sales: the new reading finished" below). The two before it
("Incoming shipments" and "Sales side by side" below) went live on 18 Dec 2026 and are in `archive/`.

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

`20261227_ops_w5_02b1_finish_reading.sql`, not live yet. Nothing switches: every screen still reads the CRM's copy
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
