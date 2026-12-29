# sales-api — the contract

The Sales page (`/sales/`) talks to the database only through this edge
function. It has the same shape as crm-api (`crm/src/api/index.ts`): the page
holds no database key, every action but `health` needs a session
token from the single sign-in on the Delardi tools page (the function asks the database to check it: `ses_check`, tool `sales`), and the function calls the `pos_*` database functions over PostgREST with
the service key.

The repository copy is `registry/src/api/index.ts`. It reaches Supabase only by a
deploy (`verify_jwt false`, like crm-api), and the two are kept identical.

## Request and response

- `POST` with a JSON object body: `{ action, token?, … }`. `OPTIONS` answers the
  CORS preflight; any other method is `405`. Browsers are answered only from our own pages: a request from any other page is `403` before anything is read. There is no passcode entrance here: `unlock` is an unknown action (`400`).
- Success is `200` with the JSON shown for each action below.
- Failure is `{ error: "<sentence>" }` with one of these statuses:

| Status | When |
|---|---|
| `400` | The request is malformed: unknown action, a missing or wrongly typed field (including a `post` / `suspend` without `expect_mode`: "Reload the page: it did not say which mode it shows."), a bad date. |
| `401` | No token, an unknown token, an expired session. |
| `403` | There is one shared session for all tools, so the session itself never decides this: the person's own `board_users` row does. The login is no longer active (or has no row), or it lacks the right the action needs. Also `post` / `suspend` naming a client from a login without the CRM view right: "Your account cannot attach clients — use Walk-in."; `post` / `suspend` carrying a `new_client` form from a login without the CRM view and edit rights: "Your account cannot add clients. Choose a client on file, or Walk-in." |
| `404` | `ticket` / `ticket_by_line` with an id that matches nothing. |
| `405` | Not `POST`. |
| `409` | The database refused the request: every `raise exception` from a `pos_*` function comes back here with its message **verbatim** (the messages are written for the screen, e.g. `piece ZZ.00.30001 is not in stock`, `payments 29925000 do not match total 29925001`, `Five sales are already suspended. Resume or cancel one of them first.`, `already void`). Among them: `the till was switched to live — reload` (or `training`) when `expect_mode` is not the till's mode, `suspended sale 5 no longer exists`, `suspended sale 5 belongs to the other mode`. Also: cancelling a suspended sale that is not in the current mode, and asking for test tickets while the till is Live. |
| `500` | Anything else. The body is `{ error: "Something went wrong on the server." }`; the detail goes to the function log only. |

## Sessions and rights

- The session comes from the single sign-in on the tools page and proves who the person is; it carries no rights. The database checks it
  (`ses_check`, tool `sales`): unknown, expired or idle sessions are `401`.
- Every call re-reads the login's rights from `board_users` (active logins
  only), so a right taken away applies at once:

| Right in the response | `board_users` column | Opens |
|---|---|---|
| `view` | `can_view_sales` | `tickets`, `ticket`, `ticket_by_line` |
| `post` | `can_post_sales` | `search`, `post`, `post_once`, `post_check`, `suspend`, `drafts`, `cancel_draft`; also `ticket` and `ticket_by_line` (wave 4.2b: the CRM's "Ticket" button and the till's receipt open a ticket for a seller who cannot search the tickets) |
| `void` | `can_void_sales` | `void` |
| `manage` | `can_manage_till` | `set_mode`, `clear_training`; also `post_check`, with the ticket of another person's sale |
| `crm` | `can_view_crm` | Client data in this tool: client names, Colibri's raw client text, the client's name on a receipt; naming a client on `post` / `suspend`. Without it, clients are shown by `client_id` only and sales are Walk-in only, and a ticket's `note` and a suspended sale's client name and held new-client form are left out. |
| `crm_edit` | `can_view_crm` and `can_edit_crm` | A new client on `post` / `suspend` (`sale.new_client`, wave 4.2b): the CRM's own edit right. `pos_post_sale` checks it again. |

- `post` / `post_once` with any line's `discount_pct` above 40 also needs `manage` (wave 4.2a): without it `403` "Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount." `pos_post_sale` checks the same right again (`409`, same sentence). `suspend` is not limited.

- A person needs at least `view` or `post` to use the till; `ping` and `reference` need only that (no further right).
- `rights` is always `{ view, post, void, manage, crm, crm_edit }`, all booleans.
- The actor recorded on posts, suspends, voids, cancels and mode changes is the
  login's name (`board_users.name`). The page never sends it.

## Seller names

- Wave 5, slice 5.3b: a seller is a person who sells (Access's Sells tick); the label is their sales rep name
  (`acc_sellers.label`). The store as a whole is the fixed label `"Shared (store)"` (no person). Sellers go **in**
  as labels and come **out** as labels. Colibri source names never reach the page, and neither does `seller_raw`.
- `post` / `suspend` pass labels straight to the database, which picks the person (`acc_seller_pick`: a
  switched-on seller, or the store; otherwise the refusal is a `409`, "choose a seller: <label> is not a current
  sales rep") and stores the link with the person's name beside it.
- A ticket filter passes the label straight to the database, which finds the person's tickets by the link
  (`"Shared (store)"`: the tickets with no seller link). A label that is no one's finds no ticket.
- Every outgoing seller is the label the database answers beside it (`seller_label`, which itself never goes
  out); a seller with no label is `"Unassigned"`; an empty seller stays `null`. The suspended sales come out of
  `pos_drafts_view` with labels already.
- `entered_by`, `voided_by` and `created_by` show a seller's label when that login name is one of the seller's
  spellings (`acc_seller_names`), and the login name otherwise.

## Never returned

Cost, invoice, landed-price or margin columns are never selected. Ticket detail
never carries `seller_raw`, `card_no`, `source_file` or a line's raw `extra`.

## Actions

### `health` — no token
→ `{ ok: true }`

### `ping {token}` — any signed-in person with `view` or `post`
→ `{ ok: true, name, rights, mode }` — `mode` is `"training"` or `"live"`.

### `reference {token}` — any signed-in person with `view` or `post`
→ `{ mode, go_live_date, vat_pct, cash_notice_uzs, shop_address, sellers, rights }`
- `go_live_date`: `"YYYY-MM-DD"` or `null` (set the first time the till goes Live).
- `vat_pct`: number (0); `cash_notice_uzs`: number (170000000).
- `sellers`: the labels of the switched-on sellers and `"Shared (store)"`, sorted (in the database's order),
  each once.

### `search {token, q}` — post
Looks the text up in the current mode (`pos_search_pieces(q, mode)`). A valid
tag code (the 12 digits on a Delardi tag, spaces ignored) gives the one piece that
holds it, in any state, or no pieces, and nothing else is tried. Any other text: an exact
barcode, else an exact serial, else every word literally in serial, article,
brand, collection or model name. At most 20, sellable first. Empty `q` → no pieces.
→ `{ mode, pieces: [ { piece_id, serial, barcode, brand, article, collection,
model_name, colour, size, metal_keys: [], stone_keys: [], price_uzs, state,
held: null | {draft_id}, sellable } ] }`

### `post {token, expect_mode, sale}` — post
`expect_mode` (required): `"training"` or `"live"`, the mode the screen shows.
`pos_post_sale` compares it with the till's mode under its lock and refuses a
difference with `409` `the till was switched to <mode> — reload`; the page then
reloads `reference` and shows the message.

`sale`:
```
{ client_id?: "DLD-…"|"PRS-…", walk_in?: bool,     // exactly one of the three, with new_client
  new_client?: { name, phone?, gender?: "M"|"F", dob?: "YYYY-MM-DD", owner?: "<rep label>", how_met?, note?, force?: true },
  seller: "<label>", fiscal_ref?: "<Era receipt no.>", draft_id?: int,
  discount_reason?: "<text>",                      // ≤ 500 characters; required when a line is above 10%
  lines: [ { piece_id: uuid, price_uzs: int, discount_pct?: number, net_uzs?: int, seller?: "<label>" } ],   // 1–50
  payments: [ { method: "cash"|"card"|"transfer", card_type?: "uzcard"|"humo"|"visa", amount: int } ] }  // ≤ 10
```
Posted in the till's current mode, all or nothing. `client_id` needs the `crm`
right (`403` otherwise). `draft_id` (resuming a suspended sale) is locked by
`pos_post_sale` after the pieces; a draft that is gone is refused with
`suspended sale <id> no longer exists`, one of the other mode with
`suspended sale <id> belongs to the other mode` (both `409`). Its lines may
have been edited since it was suspended. A posted draft is removed and logged in
`pos_settings_log` (`field 'draft_posted'`, `new_value '<draft_id> → <ticket_no>'`).
→ `{ ticket_id, ticket_no, mode, total, cash_notice, new_client_id }` — `ticket_no` is
`D-000001…` (live) or `T-000001…` (training); `cash_notice` is true when the
cash paid is above `cash_notice_uzs`. The receipt is read with `ticket`.

Wave 4.2a:
- `price_uzs` must be the piece's Inventory price (`ops_pieces.price_uzs`, the `price_uzs` that `search` gives);
  any other price, or a piece without one, is refused by the database (`409`: "The price of piece ZZ.00.30001 is
  31 500 000 so'm in Inventory. Remove the piece and add it again." / "Piece … has no price in Inventory. …").
- A line above 10% needs `discount_reason` (one per sale): `400` from the service, `409` from the database, both
  "A discount above 10% needs a reason. Write why on the sale."; above 500 characters `400`. The reason is stored on
  the ticket (`ticket.discount_reason`) only when a line is above 10%; it is not on the receipt.
- Above 40%: the `manage` right (see the rights table).
- A live sale with a line above 10% leaves one notice in Access (`sec_notices`, kind `discount`).

Wave 4.2b:
- Another suspended sale no longer blocks a post (up to five may wait); a piece held by another suspended sale still
  does (`409` "piece … is in suspended sale …").
- `new_client`: the till's "+ New client" form, held with the sale. The service keeps only the fields above, as text
  (`400` without a name, with a field that is not text or too long, or a `dob` not as YYYY-MM-DD; `403` without
  `crm_edit`). `pos_post_sale` makes the CRM record with the CRM's own `crm_client_add` (the same checks and
  sentences, e.g. "That is not a phone number.") only after every check of the sale, attaches it to the sale and
  answers its reference in `new_client_id`. A record already on file: `409` "Already on file: PRS-012. Choose that
  client for this sale, or say it is a different person." (`force: true` = "a different person", as in the CRM).
  In training no record is made (`new_client_id` null): the ticket is a Walk-in with the typed name in `client_raw`.

### `post_once {token, post_ref, expect_mode, sale}` — post
Wave 6, slice 6.4. As `post` (the same `sale`, the same checks, rights and sentences), under a one-time reference:
`post_ref`, a UUID the page makes for each press of Post and keeps with the frozen sale before it sends. Missing or
malformed: `400` "That is not a valid posting reference." The same reference never makes a second ticket
(`pos_post_once`, table `pos_post_refs`).
→ `{ state: "posted", post_ref, repeated, status, ticket_id, ticket_no, display_no, colibri_no, mode, total, cash_notice, new_client_id }`
- `repeated: true`: this reference was posted before, by the same person with the same sale; the answer is the first
  one's and nothing was posted now. `status` is the ticket's state now: `"posted"`, `"void"`, or `"cleared"` (a test
  sale since cleared, `ticket_id` null).
- A refused sale is `409` with the same sentence as `post`. It also closes the reference: a copy of the same request
  still on its way cannot post it later. The next press of Post needs a new reference.
- `409` "This attempt was closed as not posted. Post the sale again.": the reference was closed by a refusal or by
  `post_check`. Nothing was posted.
- `409` "This posting reference belongs to another sale.": the reference was posted with another sale or by another
  person. A fault of the page; this is **not** "not posted".
- `500` or no answer: nobody knows. Ask `post_check`.
- A service of before this slice answers `400` "Unknown action: post_once" and posts nothing.

### `post_check {token, post_ref}` — post or manage
Was the sale sent by `post_once` under this reference posted? Always `200`:
- `{ state: "running" }`: that post has not finished (the database waited 3 seconds for it). Ask again.
- `{ state: "not_posted" }`: it was not posted and never will be. If nobody had used the reference, **asking closes
  it**, so a request that arrives later is refused.
- `{ state: "posted", mine, ticket_id, ticket_no, display_no, mode, total, status }`: for the person who posted it
  (`mine: true`) and for a person with `manage`. `status` as in `post_once`.
- `{ state: "posted", mine: false }`: posted by someone else, asked without `manage`. No number and no total.

Only the exact state `not_posted` means not posted; an error of any status never does. Never ask about a sale sent by
`post`: it leaves no reference, and the answer would be a wrong `not_posted`. Who asks and whether they may manage the
till are read from the session.

### `suspend {token, expect_mode, sale}` — post
Same `expect_mode` and `sale` as `post` without `payments`; client, walk-in,
seller and prices may still be empty (`client_id` needs the `crm` right); a price given must be the Inventory
price, and `discount_reason` is kept with the suspended sale (no 10% or 40% check here). With
`draft_id` it replaces that suspended sale's lines. Wave 4.2b: at most five suspended sales per mode (the sixth `409`
"Five sales are already suspended. Resume or cancel one of them first."); `new_client` (needs `crm_edit`) is held with
the suspended sale, no CRM record is made. With `draft_id`, no `client_id`, no `walk_in` and **no `new_client` key**, the
form the suspended sale holds is kept as it is (the service passes the sale on without the key; no right needed): the
till of a person without `crm_edit` never gets the form back and sends no key. `new_client: null` clears it, as a
client on file or Walk-in does. `pos_suspend` checks the CRM edit right again for a new or changed form.
→ `{ draft_id }`

### `drafts {token}` — post
The suspended sales of the current mode (at most five), newest first, whoever suspended them (`pos_drafts_view`).
→ `{ mode, drafts: [ { draft_id, created_by, created_at, updated_at, client_id, client_name, walk_in, has_new_client,
new_client, seller, discount_reason, pieces, total, lines: [ { piece_id, serial, brand, model_name, price_uzs, discount_pct, net_uzs, image, seller } ] } ] }`
- `client_name` and `new_client` (the held form) only with the `crm` right; without it they are left out.
- `price_uzs` is the piece's Inventory price now; `net_uzs` (a "Set total" amount) only while that price is the one
  the sale was suspended with.

### `cancel_draft {token, draft_id}` — post
Only a suspended sale of the current mode; otherwise `409`.
→ `{ ok: true }`

### `tickets {token, filters}` — view
`filters` (all optional):
```
{ q, from: "YYYY-MM-DD", to: "YYYY-MM-DD", seller: "<label>",
  source: "colibri"|"delardi", status: "posted"|"void", training: bool, page: int ≥ 1 }
```
No `from` and no `to` → the last 30 days (Tashkent). `training: true` lists only
test tickets and is accepted only while the till is in training (`409` when Live).
→ `{ count, void_count, net_total, page, page_size: 50, rows: [ { ticket_id,
ticket_no, source, sold_at, status, seller, client_id, client_name, walk_in,
items, lines, net } ] }`
- `count`: every filtered ticket; `void_count`: the void ones among them;
  `net_total`: posted tickets only, refunds negative.
- Without the `crm` right a row carries no `client_name` (only `client_id`).

### `ticket {token, ticket_id}` — view or post
→ `{ ticket: {…}, lines: [ … ], payments: [ … ], client_name }`
- `ticket`: `ticket_id, store_id, source, ticket_no, sold_at, seller (label),
  client_id, client_raw, walk_in, entered_by, note, fiscal_ref, status,
  receipt_text, void_reason, voided_by, voided_at, loaded_at, updated_at, discount_reason` (the reason typed for a
  discount above 10%, else null).
- `lines[]`: `line_id, line_no, kind, article, colour, item_name, brand_raw, size,
  model_id, variant_id, piece_id, serial_raw, qty, price_list, price_current,
  discount_pct, discount_amt, net, seller` — `seller` is the line's own seller
  label, `null` when it is the ticket's seller.
- `payments[]`: `payment_id, method, amount, raw, card_type`.
- Without the `crm` right: no `client_name` in the answer, no `client_raw` and no `note` on
  the ticket, and `receipt_text`'s `Client: <name>` line reads
  `Client: <client_id>` (`Client: Walk-in` is unchanged).
- Unknown id → `404`.

### `ticket_by_line {token, line_id}` — view or post
The ticket a sale line belongs to (the client panel's purchase rows).
→ `{ ticket_id }`; unknown line → `404`.

### `void {token, ticket_id, reason}` — void
Only a posted sale from this tool (`delardi` or `training`); `reason` is required.
Live: its pieces go back in stock and its CRM purchase rows are removed.
→ `{ ticket_no, pieces_returned }`

### `set_mode {token, mode}` — manage
`mode`: `"training"` or `"live"`. Logged with who and when.
→ `{ mode, go_live_date }`

### `clear_training {token}` — manage
Deletes every test ticket and every training suspended sale. Logged.
→ `{ tickets, drafts }` (how many of each were removed)
