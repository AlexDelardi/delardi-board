# Migrations

This folder holds the migrations that are newer than the baseline (`db/schema.sql`): the changes being prepared,
and the ones gone live since the baseline was last refreshed. Right now there are two, each waiting for its
go-live ("Incoming shipments" and "Sales side by side" below).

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

`20261225_cat_w5_01a_incoming_shipment.sql` waits for its go-live. It rewrites one view, `cat_live_incoming` (the
Catalogue's pieces in transit): the shipment and the date shipped come from the Inventory register (`ops_pieces`)
first, and from the older list `cat_incoming` only when the register has none. Before, the shipment came from the
older list alone, so the service answered without a shipment for a piece uploaded through Inventory. The Catalogue page
does not print the shipment (only the count, sizes and date shipped), so nobody sees a difference today. No data, no function
and no right changes; the view keeps its columns, its option and its rights. Test: `db/tests/cat_t6_incoming_shipment.sql`.
Undo: `db/rollback/cat_w5_01a_incoming_shipment_rollback.sql`.

Go-live: the database (the paste), the drift check and its record, then the merge. No service is deployed and no
page changes. With this migration alone, `db/checks/drift.expected` and `db/checks/drift.production` would differ in
`views` only; the next section's migration adds its own columns.

## Sales side by side (slice 5.2a)

`20261226_ops_w5_02a_sales_side_by_side.sql` waits for its go-live. Today a sale is written twice: on the ticket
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

Go-live: the database (the paste), the drift check and its record, then the merge. No service is deployed and no
page changes. After the two waiting migrations `db/checks/drift.expected` and `db/checks/drift.production` differ in
`relations`, `views`, `function_text`, `function_settings`, `function_rights` and `table_rights`.
