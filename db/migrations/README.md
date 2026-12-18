# Migrations

This folder holds the migrations that are newer than the baseline (`db/schema.sql`): the changes being prepared,
and the ones gone live since the baseline was last refreshed. Right now there is one, waiting for its go-live
("Incoming shipments" below).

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
page changes. Until then `db/checks/drift.expected` and `db/checks/drift.production` differ in `views` only.
