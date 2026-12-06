# Delardi internal tools

One repository, one page per tool:

| Path | Page |
|---|---|
| `/` — `index.html` | **Landing page.** Links to the tools below. It holds no key, makes no network request and shows no data; it only reads, from the visitor's own browser, whether each tool is already unlocked there. English / Russian. |
| `/crm/` — `crm/index.html` | **Client Instrument.** The CRM spring clean — see below. |
| `/catalogue/` — `catalogue/index.html` | **Catalogue.** Every watch and piece of jewellery for the floor — see below. |
| `/sales/` — `sales/index.html` | **Sales (the till).** Scan a piece, choose the client (read from the CRM through crm-api, or Walk-in), take payment, print the receipt; suspended sales, the ticket list with void, and Training / Live for the manager. Talks only to `sales-api` and `crm-api`. Source and build: `sales/src/` (see `sales/src/README.md`). |
| `/stock/` — `stock/index.html` | **Stock.** Every piece the boutique holds or expects, with its state, time in that state and retail price; filters, totals by state, a piece panel, Reserve / Book out / Damaged / Back in stock for the manager, the review queue, an Import screen and a "Download .xlsx". A piece in transit can be marked **Arrived** on its piece page. The Import file has a **Status** column: empty is in stock; "В пути" / "In transit" makes a piece in transit, which may have no serial but then needs its shipment ("Поставка") and carries a temporary number until it arrives; "Под заказ" / "To order" is refused for now. A row for a design the Catalogue does not have creates it when "Категория" is filled (ring/кольцо, necklace/колье/подвеска/pendant, earrings/серьги, bracelet/браслет, cufflinks/запонки, watch/часы, strap/ремешок, clasp/застёжка), and the design shows "New — details incomplete" until someone with the catalogue right presses "Details complete"; a row with a serial and no category waits for Colibri as before. A row whose colour code differs from the one colour of a design creates that colour. Uploading a piece in transit again as in stock (or pressing Arrived) moves it to in stock, a serial-less piece taking its serial then (never its temporary number); the arrival date is the Tashkent date. A Colibri load completes a serial-less piece when Colibri brings its serial, and raises no review for an uploaded piece Colibri has never listed. Loading a shipment file again creates nothing, also after some of its pieces arrived. The "Download .xlsx" leaves the Serial empty for a piece without its serial. The till search no longer shows pieces in transit or not received. Talks only to `stock-api`. Not live until the going-live steps in `stock/src/README.md` are done. Source and build: `stock/src/`. |

The Weekly Board was retired in December 2026: its service, page and right
(`can_view_board`) are gone from this repository. Its tables and the column stay
in the database, and its work lives on in Tasks (Backoffice tab). The database is
locked to the outside: nothing in schema `public` is open to the public roles, and
whatever a migration creates starts closed, because every tool reaches the data only
through its own service (`db/README.md`, "The lock"). Every check in the repository
runs with one command, `qa/run-all.sh` (see "Running the checks" below).

The address is deliberately not published here. Ask Alex for the link and a
passcode.

## Sign-in

People sign in once, on the home page; no tool asks for a passcode of its own. Sign-in lives in the home service (`hub-api`) only. The session rule (8 hours, ending after 30 idle minutes) lives in the database function `ses_check`, and the wrong-try rule in `ses_gate` and `ses_record`. Every service that has sessions carries one identical "shared sign-in block" (marked BEGIN and END in its source) that asks `ses_check`; `qa/api-session.cjs` checks that the copies match. How it goes live: `db/README.md`.

A browser that has signed in before is remembered as a device: it keeps a random marker, and only the marker's SHA-256 is stored. A remembered device has its own allowance of wrong passcodes, so a newcomer on the same network cannot use it up. A first sign-in on a new browser writes a security notice; the Access tool lists the devices (a device can be named or forgotten) and the notices, and the tools home page shows the unread count on the Access tile. Changing Performance targets and marking tickets needs its own right, Edit Performance, which needs See Performance. Database side: `db/README.md`.

## How it is put together

| Layer | What it is |
|---|---|
| Data | Supabase Postgres (project `hugduzqwyqwryicfzipu`, EU-West) |
| API | One edge function per tool (listed in `deploy/README.md`) — the only route to the data, in either direction |
| Page | One self-contained `index.html` per tool, built from its `src/` where it has one |
| Hosting | GitHub Pages from `main` |

## The security model

**This repository is public, so it contains no key of any kind.** Earlier versions
of the page carried a read-only database key; they no longer do. Everything the
page needs comes from the API, and the API answers nothing without a session.

- Opening a tool requires signing in on the home page. The home service compares
  a SHA-256 digest of the passcode with the one stored for the person and returns
  an opaque 8-hour session token. **No passcode is stored in this repository, in
  a page, or in the database in plaintext.**
- Until that token exists a page fetches nothing at all.
- Anonymous read access is revoked in Postgres: the public roles can read and
  write nothing, so a key would not help even if one leaked.
- Failed passcode attempts are limited and recorded (see Sign-in above).
- Every write is attributed and logged by the tool that makes it.

## The Client Instrument (`crm/`)

A second page in the same repository, for the CRM spring clean: the client list,
each client's card, and what needs checking between Colibri and the marketing
questionnaire. People with edit rights settle each field (and say how they know),
mark records checked, set them aside or delete them, merge duplicates, change the
owner, record do-not-contact and referrals, and add notes. English or Russian.

It follows the same model as the other tools, with its own API and its own right:

- Its data comes only from the `crm-api` edge function. This page, like the
  other pages, holds no key of any kind.
- Each tool has its own right (for the instrument, `can_view_crm`); a person opens
  only what they have been given. Editing client records is a
  further right (`can_edit_crm`). Rights are re-checked on every request, so
  switching someone off takes effect at once.
- Every change is made by a database function that writes the change and its
  line in `crm_events` together, with who and when. Merges also keep a full
  before-image in `crm_merge_log` so they can be undone by hand.
- Phone numbers are shown to everyone with CRM access (since 22 Sept 2026): on
  the card with call, Telegram and WhatsApp links, in the clean-up, and in
  search. They are hidden with the amounts by the eye button, and never kept
  in this repository. Since 12 October 2026 sales people appear by name —
  first name and the initial of the surname — and anyone who has left the
  team is marked "(left)". A name is one field in `crm_sales_reps`; every
  screen reads it at request time, so renaming is a single change.
- Every retail client has one owner: a current sales rep, or "Shared (store)"
  for lapsed and dormant clients the whole team works. The card keeps the
  previous owner and says how the current one was assigned.
- The **Insights** tab (`crm/?view=insights`) shows where the value sits (ABC
  class by lifecycle), the priority lists in playbook order, each owner's book,
  acquisition and brand/category mix by year, and birthdays in the next 30 days.
  Every figure opens the client list filtered to the same people. The figures
  are computed in the database (`crm_insights()`); retail by default, with a
  switch to include related parties.
- ABC class, lifecycle and segment are recalculated every night at 00:05
  Tashkent (`crm_recompute_segments()`, scheduled with pg_cron), and after a
  merge or a delete. ABC is cut on retail clients only; related parties keep
  their own class. Each change is written to the client's history.
- The **Data** tab (`crm/?view=data`) shows how clean the file is: where the
  review stands, a progress line that gains a point every night (00:10
  Tashkent, `crm_health_snapshot()`), how settled each field is, and a short
  list of what needs a person. Every item opens the records behind it.
- The **monthly Colibri refresh** also lives on the Data tab, for whoever holds
  the refresh right (`can_import_crm`, Alex only). The month's three exports go
  into the CRM source-files folder and Claude stages them; nothing changes in
  the client file until the refresh is reviewed and applied here. The latest
  applied refresh can be undone. No client data is kept in this repository.
- **On a phone or iPad** the page works as a floor tool: a compact header with
  a menu (views, filters, language, theme, lock), search first, quick lists
  (birthdays this week, cannot lose, shared list, do-not-contact left out) and
  the clients opened recently (only their references are kept on the device;
  names are asked of the API each time). The card opens on an at-a-glance
  overview, with tabs for purchases (by brand and category), clean-up and
  history, and a pinned "Add note". The phone's back button closes whatever is
  open. The eye button hides amounts on that device. On an iPad in landscape
  the list and the card sit side by side.
- **Clean-up on a phone:** each form on the card opens as a panel from the
  bottom with Save pinned; merge and delete take the whole screen, and a merge
  asks twice. On the Clean-up tab the card's foot walks the list (Previous,
  Next, and Mark checked on touch screens; J and K on a keyboard).
- **Insights and Data on a phone:** wide tables become one small card per row;
  nothing scrolls sideways. The refresh review keeps Apply and Discard pinned.
- **Home screen:** `crm/app/` holds the web-app manifest and the icons (the
  brandbook monogram, white on navy), so the page can be added to a phone's
  home screen and opens full screen. On phones and iPads it locks after 15
  minutes without use (the home page's sign-in is asked again; sessions still last 8
  hours). There is no service worker: nothing is stored for offline use, and
  without a connection the page says so.
- **Telegram:** the boutique's Telegram chats (a summary as of 14 Aug 2026) are
  in the database. A card shows whether the client is in Telegram, when they
  last wrote and what the chat shows; the Clean-up tab offers chats that may be
  theirs, to link or reject; the Purchases tab lists what they asked for that
  the boutique could not offer, in their own words, with a status. People who
  wrote but are in neither Colibri nor the questionnaire are "Telegram leads",
  outside the clean-up. Insights has a Telegram section. Telegram IDs stay on
  the server. On a phone the shortcut chips sit on one row that swipes
  sideways.
- **Contacts and personal data:** every contact with a client is logged (when,
  how, by whom, a note); the latest shows on the card and in the list, which
  can be filtered to clients not contacted in 30, 60 or 90 days. The card has a
  Personal data block: sizes, preferences, important dates, address and a free
  "about the client". Each change goes into the client's history.
- **The list:** click a column header to sort on it; the ▾ beside Status, ABC,
  Segment, Lifecycle and Owner opens a checklist of that column's values with a
  count for each, to pick several at once. On a phone these are in the menu
  under "Sort and filter". A login linked to a sales rep opens on "My clients".
- **Adding a client by hand** (12 Oct 2026): anyone with edit rights can put a
  person on file from the list, the phone search row or the phone menu. The
  form asks only for what someone can say at the counter — name, number, who
  they are, date of birth, owner, how we met, a note — and then opens the card,
  where the rest already has its own editors. The number is checked while it is
  typed and again on the server, by number and by name: a record already on
  file is offered instead, and is only passed by saying plainly that this is a
  different person. What the team types goes in on the questionnaire side of
  the record, so the clean-up, the merge and the monthly refresh treat it like
  any other record: it is a prospect with a PRS reference until Colibri brings
  a purchase, and a second person confirms what was typed. The list has an
  "Added by the team" shortcut.
- **Downloading a list** (15 Oct 2026): a **Download .xlsx** button beside the
  filters, for a login holding the export right (`can_export_crm` — three
  people hold it; it is not implied by being able to edit). It saves exactly what the
  filters and the sort say, the whole set rather than the page on screen, as a
  real workbook: 23 columns including the phone numbers and the birthday that
  the list itself does not carry, numbers as numbers and dates as dates, a
  frozen header and a filter row. A tick box, on by default, decides whether
  the phone numbers go in; a second sheet records the filters, who exported it
  and when; and every download writes a line in `crm_export_log`. The file is
  written in the page itself — no library is fetched, in keeping with the rule
  that this page loads nothing from anywhere.
- **Birthdays** now count every date on file, not only confirmed ones, with the
  unconfirmed ones marked on screen and in the file (15 Oct 2026). Insights has
  a month picker that downloads that month’s greeting list, sorted by day, with
  do-not-contact clients left out.
- **The screen above the list** was taken apart on 16 Oct 2026. The filter bar is
  one row — search, a **Filters** button with a count, a pill for each filter in
  force (each able to take itself off), and the two actions on the right. The
  selects fold into a panel behind that button, and ABC and Lifecycle have gone
  from it altogether: their column headings already hold the same checklist. The
  clean-up tiles show three figures with the other three behind a toggle each
  device remembers; the clients opened recently moved into the search box (they
  keep their own row on a phone); the filter bar and the column headings stay in
  view while the list scrolls; and the rows are tighter — the name leads and the
  reference, the source and any marks share one line. **Four clients fitted on a
  1000px screen before; ten do now.**

- **Purchases open the catalogue** (25 Oct 2026): on a client card, every purchase
  line whose article is in the Delardi Catalogue has a small **Catalogue ↗** link
  that opens that model, in the colour sold, in a new tab. The match is made in
  the database (`crm_transactions.cat_model_id` / `cat_variant_id`), kept by a
  trigger for new lines and refreshed after every catalogue load; 852 of 853
  lines matched on the first run. The catalogue checks the right after the home page's sign-in.

- **Purchase lines read like the catalogue** (25 Oct 2026): a line in the catalogue shows
  the catalogue's name for the piece (RU or EN with the page) and its thumbnail, with
  Colibri's text kept as the tooltip. The name is the researched name of the colour sold
  (read from Colibri's text when the article does not say it), else a sibling colour's
  with the metal swapped, else type · brand · model; failing all that, Colibri's text.
  Kept in `crm_transactions.cat_name_ru / cat_name_en / cat_thumb_url`, refreshed with
  every catalogue load and every new photo. On 25 Oct: 115 lines named, 110 with a photo;
  the 737 lines of sold-out models keep Colibri's text until those models are researched.

## The Catalogue (`catalogue/`)

The floor's catalogue of watches and jewellery, built for the shared iPad in
portrait and for a phone. It went live on 24 October 2026, read-only, for the
floor team.

- **Data.** The `cat_*` tables in the same Supabase project:
  - `cat_models`: one row per reference.
  - `cat_variants`: one row per colour.
  - `cat_pieces`: the pieces on hand.
  - `cat_attributes`: every attribute per colour, with a flag that says whether it is confirmed, from Colibri only, unconfirmed, or in conflict with the brand's own page.
  - `cat_links`: matching pieces.
  - `cat_reports`: error reports from the floor.

  The data is loaded from the Colibri Data Hub on OneDrive and enriched from the brands' own sites. **No cost data is held anywhere.** RLS is on with no policies, and nothing is granted to the public roles.
- **API.** The `catalogue-api` edge function is the only route to the data. Its source is in `catalogue/src/api/index.ts`, kept identical to the deployed function.
- **Access.** `board_users.can_view_catalogue` opens the catalogue after signing in on the home page. A Board or CRM session does not open the catalogue, and a catalogue session opens nothing else. `can_manage_catalogue` (Alex) also sees what the data rests on and reviews the error reports at `catalogue/#/reports`. As of 24 October 2026 the floor team has access: the owner and four members of the team.
- **On the floor:**
  - Search across every field, including serial numbers.
  - Brand, category, type and collection tiles.
  - A list with filters for metal, stone, movement, case size, price and gender.
  - One page per model with a colour switch.
  - The crucial facts at the top, a "For the advisor" block, and full specifications. Missing values read "TBC", and a small mark flags anything not yet confirmed.
- **Client view.** One tap turns the screen to the client: it hides stock counts, TBC and the marks. The eye button hides prices, as in the CRM.
- **Device behaviour.**
  - Like the CRM, an iPad or phone locks after 15 minutes without use.
  - There is no service worker, so nothing is kept offline.
  - The page can be added to the home screen; `catalogue/app/` holds the manifest and icons.
- **Building.** `catalogue/index.html` is built from `catalogue/src/` with `python3 build.py`, then checked with `node qa/test.js` (invented data, offline). See `catalogue/src/README.md`.

## Updating a page

Edit the page's `index.html` — the landing page at the root —
commit, push. GitHub Pages redeploys within a minute or two.

`crm/index.html` and `catalogue/index.html` are the exceptions: each is
**built** from its `src/` folder (`python3 build.py`), so change the module
there, rebuild, run the checks (`node qa/test.js`), then commit both. See
`crm/src/README.md` and `catalogue/src/README.md`.

## Running the checks

One command runs everything: `qa/run-all.sh`, from any folder. It restarts the local test database, runs every SQL test
file (the prefixes are found from the file names), each tool's build and page suite, every script in `qa/`, the home and
Access API tests, the build-match and public-repository checks (set `PRIVATE_WORDS` to a file of words to refuse as well),
and the Python unit tests. It prints one line per suite and a summary, and exits non-zero if any suite fails, crashes, or
leaves the working tree changed. "Known" counts findings written down in a script and waiting for a decision (see
`qa/ui-foundations.cjs`), each pinned to the values accepted; they do not fail the run, and any other failure, or a
known finding that changes or is fixed, does. It needs Node 22.13+ with Playwright and esbuild: `/opt/npm-tools/node_modules`
is added to `NODE_PATH` (whatever it already holds is kept), and pytest for `tools/tests`. The local database script must
run as root (`db/dev/local_db.sh` refuses otherwise); the SQL line then shows "FAIL" with `run as root (the cluster runs as
user ...)` and the other suites still run. A run takes about ten minutes.

## If the tools will not load

Free Supabase projects pause after about a week of low activity. The daily
keep-alive workflow in `.github/workflows/keepalive.yml` normally prevents it.
If it happens anyway: Supabase dashboard → the project → **Resume project**.
No data is lost, and you have up to a year to restore.

Note that GitHub disables scheduled workflows in a repository with no commits
for 60 days; a single commit re-enables them.
