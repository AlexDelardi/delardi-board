# labels-api — the contract

The Labels page (`/labels/`) talks to the database only through this edge
function. It has the shape of tasks-api (`tasks/src/api/index.ts`): the page
holds no database key, every action but `health` needs the session token from
the single sign-in on the Delardi tools page (the function asks the database to
check it: `ses_check`, tool `labels`), and each action is passed to one
database function over PostgREST with the service key.

The repository copy is `labels/src/api/index.ts`. It reaches Supabase only by a
deploy (`deploy/README.md`).

## Request and response

- `POST` with a JSON object body: `{ action, token?, … }`. `OPTIONS` answers the
  CORS preflight; any other method is `405`. Browsers are answered only from our
  own pages: a request from any other page is `403` before anything is read.
  There is no passcode entrance here: `unlock` is an unknown action (`400`).
- Success is `200` with the answer of the action's database function, as it is.
- Failure is `{ error: "<sentence>" }` with one of these statuses:

| Status | When |
|---|---|
| `400` | The request has the wrong shape: a body that is not a JSON object, an unknown action, or a field that fails a rule under "Actions" below. The database function is not asked. |
| `401` | No token, an unknown token ("That session is not valid. Enter your passcode again."), an expired or idle session ("Your session has expired. Enter your passcode again."). |
| `403` | A page that is not ours ("Open the tools from the Delardi tools page."). Or the person may not print tags (any more): the database's refusal "This account does not have access to Labels." comes back with this status from `start`, `list` and `record` alike, so the page locks. |
| `405` | Not `POST`. |
| `409` | Any other refusal of the database (`raise exception`, SQLSTATE P0001), with its sentence **verbatim**: "A piece in this batch is not on file with that code. Load the list again." (`record`: the list on the page is stale). The database's two other refusals of `record`, "That is not a tag layout." and "A batch takes 1 to 500 tags.", are met here as `400` with the same sentences, because the service checks both first. |
| `500` | Anything else. The body is `{ error: "Something went wrong on the server." }` and nothing more: what the database said goes to the function log only, never to the caller. |

## Sessions and the right

- The session comes from the single sign-in on the tools page and proves who the
  person is; it carries no rights. The database checks it (`ses_check`, tool
  `labels`).
- This service reads no rights itself. Each of the three database functions
  asks first whether the person is active and has "Print tags"
  (`board_users.can_print_tags`), as the rights stand at that moment, so a
  right taken away applies at the next request.
- The person is the session's. The page never sends a name: whatever a body
  says (`p_actor`, `name`, `printed_by`), the database is handed the name
  `ses_check` returned.

## Actions

Four actions, and no other. Only the keys named here are passed on to the
database; anything else in the body, in `filter` or in a piece is dropped.

### `health` — no token
→ `{ ok: true, key }`. `key` is `"secret"` or `"legacy"`: which kind of
database key the function runs with, never the key.

### `start {token}`
`lbl_start(p_actor)`: what the page needs when it opens.
→ `{ me: { name }, counts: { in_store, no_tag, price_changed }, brands: [{ brand, n, no_tag }], arrivals: [{ key, brand, arrived, n, no_tag }] }`.
An arrival's `key` is what `list` takes as `arrival`.

### `list {token, filter}`
`lbl_list(p_actor, p)`: the pieces in store, at most 500, and how many there
are in all. → `{ total, pieces: [piece] }`.

A piece: `piece_id, tag_code, brand, article, serial, size, state, price_uzs,
barcode, name_ru, category, retail_category, metal_keys, carat, arrived`,
`tag` (`none`, `ok` or `price_changed`), `last` (`{ at, by, layout, price_uzs }`
of the newest recorded print, or `null`) and `prints` (how many are recorded).

`filter` must be an object; the page always sends one, `{}` when nothing is
chosen. Each key may be left out. A key that is sent must meet its rule, and
`null` does not: leave the key out, or send `""` for "none".

| Key | Rule | Meaning (the database's) |
|---|---|---|
| `which` | one of `no_tag`, `price_changed`, `all` | left out: `no_tag` |
| `brand` | text, at most 120 characters | a brand as `start` gives it; `""` or left out: every brand |
| `arrival` | text, at most 120 characters | an arrival's `key` as `start` gives it; `""` or left out: every arrival |
| `q` | text, at most 80 characters | passed on as typed: the database trims it, and reads twelve digits, however spaced, as a tag code |
| `pieces` | an array of 1 to 500 UUIDs, as text (anything else in its place: "A read takes 1 to 500 pieces.") | the pieces with these ids that are in store now, whatever their tag; `which`, `brand`, `arrival` and `q` are then not looked at (they must still meet their rules). A piece that is not in store or not on file is left out, without an error. Left out: the list goes by the other keys |

A text is not trimmed and not cut: one that is too long is refused. NUL
characters are dropped, because the database cannot hold them.

`{ filter: { pieces } }` is how the page reads the chosen pieces again before it
draws their tags: they may have been chosen under different filters. The answer
has the same shape and the list's own order, not the order they were sent in.

### `record {token, batch, layout, pieces}`
`lbl_record(p_actor, p_batch, p_layout, p_pieces)`: the tags a person says
were printed. → `{ recorded, pieces: [piece] }`: how many rows were written,
and the batch's pieces as `list` gives them, read again (one that is no longer
in store is left out). The same batch sent twice writes nothing the second
time.

| Key | Rule |
|---|---|
| `batch` | a UUID, made by the page when Print is pressed |
| `layout` | `tag_58x31` or `dumbbell_56x13` |
| `pieces` | an array of 1 to 500 objects |
| `pieces[].piece_id` | a UUID |
| `pieces[].tag_code` | text of exactly 12 digits, as drawn in the QR |
| `pieces[].price_uzs` | the price on the paper: a whole number from 0 to 9,007,199,254,740,991, or `null` for a piece with no price. The key must be there in every piece: a piece without it is refused, because the database would record "no price" for it. |

UUIDs go to the database in lower case.

## Not offered

`lbl_me` (the right check the three functions make themselves) and `lbl_rows`
(the rows they read; it asks for no person and checks no right) are not
actions and are not called from here.

## Checks

- `node labels/src/qa/api.test.cjs` (needs esbuild; `qa/run-all.sh` runs it):
  this service, compiled and run in Node against a stand-in for the database:
  the arguments that reach each database function, every refusal and every
  wrong shape above.
- `node qa/api-session.cjs`: the sign-in block every service shares, and this
  service's wiring to it.
- The rules of the database functions: `db/tests/lbl_t2_labels_tool.sql`.
