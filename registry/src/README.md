# Delardi Sales (the till) — source (`registry/src/`)

`registry/index.html` is one self-contained file: the page, its styles, its script
and the brand marks, with no network request except to `sales-api` and
`crm-api`. That file is **built**, not edited by hand.

## Building the page

```
cd registry/src
python3 build.py        # writes ../index.html
```

`build.py` works as `crm/src/build.py` does: it takes `template.html` and
`app.js`, and drops the modules in, in this order, just before the
`/* ---- init */` marker in `app.js`:

| File | What is in it | Its styles | Its checks |
|---|---|---|---|
| `app.js` | the shell: state `S`, `api()`, the dictionary (`tr`, `RU`), `el()`, `toast()`, `modal()`, `frame()`, `screenBox()`, `errorPanel()`, routes and `go()`, the hand-over to the home page's sign-in, the idle lock, the header and the Training band, the start (`start()`, `startPage()`), and the init block at the end | `css/base.css` | `qa/shell.js`, `qa/start.js` |
| `sale.js` | the sale screen: search and scan, the lines, discounts, sellers, Set total, the total | `css/sale.css` | `qa/sale.js` |
| `drafts.js` | the suspended sales: Suspend, the "Suspended (n)" list, Resume, Cancel | `css/panels.css` | `qa/clients.js` |
| `pay.js` | the payment screen, the review before Post (`#/review`), posting, and the receipt | `css/pay.css`, `css/receipt.css` (paper too) | `qa/pay.js` |
| `outcome.js` | the posting outcome (U1-1 step A), the rules: the frozen attempt, the three outcomes, Check Tickets and Compare, the hand-off and open cases | – | `qa/outcome.js` |
| `outcome-view.js` | the posting outcome, its words and its drawing: the panel across the top, the bands, the comparison | `css/outcome.css` | `qa/outcome.js` |
| `attempt.js` | the one-time reference of a post (step B): `post_once`, the question `post_check` and its repeats, the fallback to a service of before (its words: `outcome-view.js`) | `css/outcome.css` | `qa/attempt.js` |
| `comeback.js` | the sale that came back, not posted: its editable copy in the tab, across a reload and a sign-in | | `qa/attempt.js` ("back: …") |
| `sell.js` | "Sell this" in the Catalogue: `#/sell/<serial>` puts that piece on the sale by the rules of a scan, then the address is `#/sale`; the way back to the design keeps the sale in the tab, and another person's sale is left alone | | `qa/sell.js` |
| `vendor/jsQR.js` | the QR reader, jsQR 1.4.0 (Apache 2.0, `vendor/jsQR.LICENSE`): the published file byte for byte, never edited (`vendor/README.md`) | – | `qa/scan.js` ("the reader in the page") |
| `scan.js` | scanning a tag's QR with the camera: the Scan button beside the search, the camera's panel, the reading of the picture, and what a Delardi tag's code is (`tagCodeOk`). Such a code goes through `enterCode` of `sale.js`, as a typed one and Enter do | `css/scan.css` | `qa/scan.js` (its QR codes: `qa/qr.js`) |
| `../../ui/clients.js` | "Find client", **shared with the Catalogue**: the CRM session, the search, the client's card, the CRM's add form opened over it. What a tool puts in it (title, "No client", what "Use this client" does) is its `CLIENT_PANEL` | `../../ui/clients.css` | `qa/clients.js` |
| `crmshim.js` | the free names `crm/src/addclient.js` needs | – | `qa/clients.js` |
| `../../crm/src/addclient.js` | the CRM's own add-client form, **unchanged** | `../../ui/clients.css` | `qa/clients.js` |
| `slot.js` | the client on the sale: the slot on the sale and the payment | `css/sale.css` | `qa/clients.js` |
| `client.js` | what the till adds to the client panel (`ui/clients.js`, below): the client on the sale, the new client held with the sale (its checks are the form's own, `addCheck`: a name of two letters, each error under its field; what the server refused at Post stands at its field when the form is opened again) | `css/panels.css` | `qa/clients.js` |
| `tickets.js` | the ticket list, one ticket, its receipt, and void | `css/tickets.css` | `qa/tickets.js` |
| `admin.js` | `#/admin`: Training / Live, the go-live date, clearing test sales | `css/admin.css` | `qa/admin.js` |

The words of a screen stand in its own file (`Object.assign(RU, …)`); the same English key in two files must have the same
Russian, because the later file wins (`qa/shell.js`, "one word"). The styles go in at the `/*__TOOL_CSS__*/` marker of `template.html`, after the kit, in
the order of `STYLES` in `build.py` (base first); each file holds its own screen's rules, the narrow widths included.

The shared UI kit is inlined too: `build.py` puts `ui/kit.css` where
`template.html` has the `/*__KIT_CSS__*/` marker. Frames, tables and the folding table (`ui/fold.js`, `kitFold`) are the kit's. The kit's scripts come first in the list of modules
(`ui/hub.js`, the tool list from `ui/registry.json`, `layer.js`, `dialog.js`, `confirm.js`, `undo.js`,
`unsaved.js`, `back.js`, `shell.js`, `fold.js`, `season.js`), so they too land just before the init marker,
after `app.js`'s own top-level code. `app.js` may call kit
functions (`kitHeader`, `kitMenuClose`) only from functions
that run at or after boot, never at its top level. There is
no theme: one light look, no dark mode, no `data-theme`. Dates on screen come
from `fmtDate` (`16 Nov 2026`, RU `16 ноя 2026`) and `fmtTime` (`14:05`),
both in Tashkent time; the date on a receipt (`16.11.2026`) comes with its text from the service.

The brand marks (`brand/`) are substituted as data URIs.

## How it behaves

- **Sign-in** is the home page's (`ui/hub.js`); the token is kept in `sessionStorage`, so it is gone
  when the tab closes. A 401 on any call sends the page to the home page's sign-in.
  At the start a 403 (no right to the till) does too. A start that fails in any other way (no line, 429, 5xx, no answer in
  20 seconds, an answer that is not one) keeps the person signed in: the bar, the menu and Lock, one framed line with the
  reason, and "Try again" (`start()`, `renderStart()`). Until `reference` has answered, nothing the tab keeps of a sale is
  taken or written, so Try again gives back exactly what a reload does. When the tab keeps one (sent and not known, come
  back, or set aside), the page says so in a second line and closing the tab gets the browser's question (`tabHolds()` in
  `outcome.js`, which only looks). Another account's refused sale stays unseen, as on the open till.
- **A time limit for every request but the posting** (`sendRequest` in `app.js`, 20 seconds, the CRM's requests too; `POSTING`
  names the three that have none there: the posting and its check keep their own rules, below). When no answer came, the
  line was cut, or the server failed (408, 5xx), a request that changes something may still have worked (`notKnown`):
  Suspend, Cancel of a suspended sale and Void then say that it is not known and where to look, never that nothing
  happened. A refusal (4xx) is said as it is. When the page of the ticket was left before the answer to Void, both are said
  in a notice, with the ticket's number.
- **What could not be read** is never shown as empty: the list of tickets, a ticket and the suspended sales say so in the error
  panel (`errorPanel`) with "Try again".
- **Idle lock:** on a touch device, 15 minutes without a touch sends the
  page to the home page's sign-in. The sale on screen is kept in the tab; the token is dropped.
- **Training** shows on every screen while the till is in training: a band under the tabs.
- **The sale's two frames.** From 900 px the lines stand on the left (about 60%) and the client, the summary, what a discount
  asks for, the total, Suspend and Payment in a frame on the right, pinned under the tabs. To 899 px it is one column, and the
  total, Suspend and Payment are a bar at the bottom of the window (two rows and at most 120 px on a phone); while a touch
  keyboard is open the bar is not pinned, so it never covers the field being typed in. The same nodes move when an iPad is
  turned (`placeSale` in `sale.js`), so nothing typed is lost.
- **One main action a screen**, 52 px high: Payment, Review, Post sale, New sale; Back to the sale after a refusal for the
  price or the stock, Check Tickets when the status is unknown.
- **What opens over the page** (the sheets of `modal()`: the camera's panel, Suspended sales, Set the total, Already on file, Close the case;
  the client panel; the new-client form) stands on the kit's one controller (`ui/layer.js`, `kitLayer`): the focus goes in,
  stays in and comes back to what opened it, the page behind is inert, Escape and the scrim close it. Set the total asks
  before a changed amount is thrown away. Lock closes all of them without asking. A sheet that a late answer opens under
  Help or a question waits there until that is closed. `modal()` with the id of an open sheet draws it afresh in place;
  close one with its `close()` or `closeModal(id)`, never by taking it out of the page.
- **Notices** (`toast(text)`) go after 3 seconds; on the sale they stand clear of the total and Payment. An error (`toast(text, true)`) stays until its ✕, the next error or Lock; a notice that comes meanwhile stands over it for its 3 seconds. Only the notice that the same
  thing has worked now takes its place (`toast(text, false, about)`: the same sale suspended, the same number cancelled, the same ticket voided).
- **Leaving the till:** a tool in the menu and the wordmark ask "Leave the till?"
  («Уйти из кассы?») when the sale on screen has lines — Leave / Stay. With no
  lines they just go. While locked, `#app` is `inert`.
- **Routes:** `#/sale`, `#/pay`, `#/review`, `#/receipt/<ticket_id>`, `#/tickets`,
  `#/ticket/<ticket_id>`, `#/admin` (shown only with the manage right).
- **The client:** at login the page sends the same passcode to crm-api
  `unlock` and keeps that CRM session for the tab. If crm-api answers 401 or
  403, the till offers Walk-in only and says "No CRM access — Walk-in only".
  Otherwise Find client searches crm-api `clients` (300 ms pause) and opens
  the panel from `client`: name, the CRM owner (read-only) with
  "View in CRM ↗" (`../crm/#<id>`, the CRM's deep link), purchase count and
  total from the card's `rollup`, the last purchase, the purchases (a row with
  `ticket_line_id` opens its ticket through `ticket_by_line`), notes and
  important dates. **No ABC class and no lifecycle tag.** "+ New" (CRM
  editors only) opens the CRM's own add-client form; the record it makes goes
  on the sale.
- **Suspended sales:** one per mode. Suspend sets the sale aside (its pieces
  are held) and clears the screen; "Suspended (n)" lists it with Resume and
  Cancel (Cancel asks first). Resume puts it back, keeping its `draft_id`.
  When the list could not be read the button says "Suspended" without a number, and the sheet says why, over the list as it
  was last read.
  When Suspend or Post is refused with "another sale is suspended", a pop-up
  offers to resume or cancel that sale.
  When Cancel was not answered and that sale is on screen, the next list that was really read, in the mode the sale is
  suspended in, decides (`draftGone`): its number is there, nothing changes; it is not there, the sale is freed of the number (the
  server would refuse every Suspend and Post with it) and the page says that the till cannot tell whether it was cancelled or
  posted by a colleague. It cannot be sold twice: what a colleague posted is sold, and the database refuses a sold piece.
  Only in Training, where no piece is sold, can a second test ticket come of it.
- **A discount that cannot be read** stays in its field with a sentence under the
  line; the total, Payment and "{p}% for all lines" wait for it: the button leads to the
  field and never puts an earlier discount in its place.
- **Refusals in the screen's language:** the service and the database refuse in
  English. `serverText()` (`app.js`) gives the Russian sentence, with the serial,
  number, price or name kept; in English the sentence shows as sent. It is display
  only: `e.raw` stays as sent and decides Posted / Refused / Unknown. A new refusal
  needs its Russian there: `qa/outcome.js` ("refusals …") reads every refusal from
  `api/index.ts`, `db/functions/pos_*.sql` and `crm_client_add.sql` and fails when
  one has none.
- **Tickets:** with more than 900 px of room in its frame a table that always fits (the names wrap, the net
  stays whole); with less each ticket is folded into a block (`kitFold`), so also on an iPad held upright. Search (a login without the CRM view right cannot search by client name: the service asks `pos_ticket_find` with `p_match_client` false, and the search hint omits "client"), a date range (last 30 days, Tashkent, by default),
  seller, source and status, with the count and net total. Under From and To stands the day in words, because the browser
  writes the date in the box its own way. Nothing found: a sentence and, when a filter is set, "Clear filters". Colibri tickets are
  read-only; refund lines show negative. Sales from this till show their
  receipt, and a login with the void right can void a posted one, with a
  reason and a confirm; the page then reminds you to cancel the fiscal receipt
  in Era as well. A void refused because the ticket changed meanwhile (409) reads the ticket again: one voided elsewhere is
  shown as void, with a line saying so; when it cannot be read again, the refusal says that the page may be out of date. Only a missing reason marks the reason field. Test sales are offered only while the
  till is in training.
- **Admin:** Training / Live with a confirm that says what Live means, the
  go-live date, and "Clear test sales" (confirm), which says how many test
  tickets and suspended test sales it removed.
- **Search:** suggestions after two characters (250 ms pause). Enter adds the
  piece only when exactly one sellable piece matches (as the API reports it,
  whatever is already on the sale); if that piece is already on the sale it
  says so and adds nothing. Several sellable pieces on one barcode always open
  the list, so the seller taps the serial — a re-scan never picks the other copy. Pieces that cannot be sold are greyed with their state in
  words, or "in suspended sale #n".
  The hint in the empty box is the longest of three that fits its width, measured in its own letters (`searchHint`).
- **The Scan button and the camera** (`scan.js`). Scan, beside the search box (under it on a phone), opens the back camera in a panel.
  The seller holds the QR of the tag in the square; the camera closes with the first Delardi tag it reads, and the tag's code goes
  through the search as a typed code and Enter would, by all the rules above. One piece that can be sold is added and the till says "Added: …";
  anything else shows what a typed search shows. No keyboard opens. One press of Scan reads one tag.
  - **The picture stays on the device.** The page reads it there; no picture is sent or stored. Only the code of a Delardi tag is
    sent to the search, as typed text is.
  - **Only a Delardi tag is taken:** a QR that holds a tag code, twelve digits that begin with 2 and end in a check digit
    (`tagCodeOk`, the twin of the database's `lbl_tag_code_ok`). For any other QR, a brand's own, a link or a serial, the line under
    the picture says "This is not a Delardi tag" and the camera looks on: nothing is searched, and the text of that QR is not
    shown. The line goes 3 seconds after the last such read. White space and control characters round a code do not count, and
    a QR of nothing else is no read.
  - **A tag code names one piece.** The search looks a valid tag code up among the tag codes alone, never as a serial, a barcode or
    words. The tag of a sold piece shows that piece with "Sold" and adds nothing, also when others of its kind are in stock; so
    with "Reserved" and the other states. A tag shows its piece also when the piece is in transit or not received; a typed serial
    does not show those. A code of no piece ends in "Nothing found". Typed, or scanned with a handheld
    scanner, a tag code does the same; white space in a typed code is ignored.
  - **The tag says "Sold", but the piece in the hand is in stock:** Colibri listed the serial again, so it is a new row with a new
    code. Type the serial and pick the row in stock; the piece needs a new tag.
  - **Old tags** without the Delardi QR are not for the camera: their striped barcode is scanned with a handheld scanner, which types
    it into the search box, or the number or the serial is typed.
  - **The camera goes off** with Cancel, ✕, Escape, a tap beside the panel, another screen, Lock, and when the page goes to the
    background. An answer of the search that comes after the seller left the sale adds nothing and says nothing.
    One that comes after the sale on screen was replaced (suspended, resumed, posted, a new sale) adds nothing, and the till
    says so; one that finds the seller back on the same sale is added to it.
    A read while "Sell this" of the Catalogue still looks its piece up (`#/sell/…`) is taken when its own answer comes
    first: that is the sale too. When the answer of "Sell this" comes first, the read is dropped, nearly always without a word, as a
    typed code would be (a piece added to the sale ends every search that is still open): the seller scans again.
  - **Limits:** the camera has no time limit of its own: with the panel left open, the idle lock or the iPad's sleep closes it.
    Between a read and the answer of the search only the code in the box shows.
  - **A typed code**, a handheld scanner's too, has the same guard against a changed sale: when its answer comes after the sale on
    screen was replaced, nothing is added, no list opens and the till says "The piece was not added: the sale on screen changed.
    Enter it again." Unlike the camera's, its answer is still taken when the seller only left the screen or locked the till.
  - **While a sale is being suspended** nothing is added to it, by a typed code, the camera or a tap on a row: the suspended sale is
    what stood on the screen at the tap on Suspend. The till says "The piece was not added: the sale was being suspended."
  - **No camera, not allowed, or it fails:** the panel says why, with "Try again"; the search box works as before. A camera
    that was given but sends no picture within 6 seconds has failed too; until the first picture the line says "Starting the
    camera…". 10 seconds after the first picture, or after the last QR that was not a Delardi tag, the line
    under it says how to hold the tag.
  - **"Details: …"** stands under "The camera could not be started", with a short code of what failed, the same in both
    languages: the browser's name of the refusal (`NotReadableError`, `OverconstrainedError`, `AbortError`…; `unknown` when it
    gives none), `no-picture`, `play` or `reader` with the name of the error, or `ended` (the camera stopped by itself). "Not
    allowed" and "No camera" say their cause and have no such line.
  - **Not tried on a real iPad** by those who built it: the checks use a pretend camera in Chromium. To be tried there:
    - in Safari, and with the till opened from its icon on the home screen;
    - the question for permission, and whether it returns after each sign-in;
    - the focus on a small tag, and the distance at which a QR of a tag's size reads;
    - the Home button, or the iPad locked, with the panel open: the camera's light goes off;
    - the iPad turned with the panel open;
    - Scan tapped with the keyboard open, on a code that opens a list;
    - the row on one line and the Russian hint whole in landscape (1024 wide has only 3 px to spare in Chromium's letters);
    - Low Power Mode;
    - a camera interrupted while the panel is open: the picture may freeze with no words (Cancel, then Scan again).
- **Money:** whole so'm, on the screen with a true minus and spaces that do not break (`fmtUZS`); the receipt's text is the
  service's. Line net = round(price × (1 − discount/100)), half away
  from zero, computed in integers (BigInt) exactly as the database rounds; the
  total is the sum of the nets. A discount is 0–99.9999 % with at most four
  decimals (`numeric(6,4)`); more is capped, with a message.
- **The price is Inventory's** (wave 4.2a): each line shows the piece's price as
  the search gives it (`price_uzs`, the piece's `ops_pieces.price_uzs`); there is
  no box to type it. A piece without a price says "no price" and holds Payment
  back. "Set total" still works, by a discount spread over the lines. The
  database refuses any other price, so a price changed in Inventory while the
  piece is on the sale is refused at Post with "The price of piece … is … so'm in
  Inventory. Remove the piece and add it again."
- **On paper:** from the receipt (after a sale, and shown again on its ticket) only the receipt, on the printer's own paper
  and margins: no page rule reaches it, so it prints on A4 and on a roll of 80 mm as it always did. The Tickets list and a
  ticket without its receipt are an A4 sheet with margins of their own (`@page till-list` in `css/tickets.css`).
  `qa/v4-print.cjs` checks both.
- **A discount above 10%** (any line, strictly above) opens one box, "Why is the discount above 10%?":
  in the right frame from 900 px, right under the lines to 899; when it appears it is
  brought into view and the focus stays in the discount field. One reason for the whole sale (at most
  500 characters). Payment waits for it, and a line beside it says so.
  The reason is kept with a suspended sale, sent with the post, shown on the
  ticket ("Discount reason") and never printed on the receipt. A live sale with
  a line above 10% leaves one notice for the administrator in Access.
- **A discount above 40%** (strictly above) is posted only by a person with the
  "Manage the till" right. Anyone else sees "A discount above 40% can be posted
  only by the administrator. You can still suspend this sale." on the sale, the
  payment and the review, and Post stays disabled; Suspend, Resume and editing
  work as usual. The service and the database check it again.
- **Review →** on the payment screen is offered only when the payments equal the
  total to the so'm, a seller is set and a client or Walk-in is chosen; the line
  beside it says what is missing. It opens **the review**: the pieces with list
  price, discount, net and the reason, the total, the seller, the client or
  Walk-in, the payments and the receipt numbers. **Post sale** is pressed there:
  the review is the confirm for Post (no second question). "Back to the sale"
  and "Change the payment" keep everything. The server checks it all again. What
  happens next is **the posting outcome** (below), in a panel across the top,
  never in a toast.
- **The till asks by itself whether a sale was posted** (slice 6.4, step B, `attempt.js`; `api/README.md`, `post_once` and
  `post_check`). Each press of Post makes a new reference (a random UUID, `ref` in the frozen copy), kept in the tab before
  anything is sent, and sends `post_once`. The server never makes a second ticket under one reference.
  - **The answer is lost** (30 s, a cut connection, a 5xx, an unreadable answer, a reload or a lock while sending, a 401 or
    403, "belongs to another sale"): the sale stays frozen and the till sends `post_check`, again after 2, 5 and 10 s,
    when the connection returns, and on "Check again". Never while the answer is still awaited: asking closes the reference.
  - **"Not posted" is said only** for the exact state `not_posted`, for a 409 of `post_once` with a sentence (except "belongs
    to another sale") and for a 400 of `post_once` that the till knows (`knownRefusal`); any other 400 is asked about first.
    Any error of `post_check` is no answer.
  - **Posted**: the mode and the total must be the frozen sale's, then the receipt opens. Voided or cleared since: said, the
    sale does not come back. Another total or mode: it stays frozen and says so. The mode in both answers is the ticket's, so
    `api()` does not take it for the till's.
  - **Not posted**: the sale comes back, editable; the seller presses Post, with a new reference. It comes up only for the
    account that sent it, with the post right, in the mode it was sent in; otherwise it waits in the tab for them
    (`sales_refused_sale`). After a 401 the whole attempt waits there, and the server is asked before it is given back.
  - **The sale that came back survives a reload** (`comeback.js`, UX-04): from then on the tab keeps it as it stands
    (`sales_returned_sale`), written with every change, with what the server refused. A reload gives back the latest edits,
    and a sold piece or a changed price still allows only "Back to the sale". The copy is written before the frozen one goes;
    if the tab cannot write it, the frozen one stays and the person is told. It goes when the sale is posted again, suspended,
    replaced or left with "Leave". With its last piece taken off it still keeps the client and the payments. Loaded again while it
    is being suspended, the till looks into the suspended sales first (`stillSuspending`). At a sign-in it is for the account that sent it, in its mode; for anyone else it moves to
    the waiting ones (`sales_refused_sale`). A sale never sent is not kept: a reload clears it, as before.
  - **Someone in Tickets or Settings** when the answer comes stays there (a void reason may be half typed): a notice says it,
    and one sentence stands on the sale screen (`elsewhere`).
  - **A sale begun in one mode is posted in the other only after a question** (`made_in`, `pay.js` `otherModeOk`): a practice
    sale never becomes a real one without a word.
  - **Somebody else signed in**: anyone with the post right or Manage the till settles it. They see one sentence, posted or
    not posted; the number and the receipt only with Manage the till.
  - **A service of before** answers `Unknown action: post_once` and has posted nothing. The reference is taken off the kept
    copy, that is saved, and only then the plain `post` goes; if it cannot be saved, nothing goes. A sale without a reference
    is never asked about (the server would say a wrong "not posted") and has all of step A below. Step A is also offered
    beside "Check again" when the server answers but cannot say, or names another ticket.
  - The tab's copy of a posted sale goes 3 s after the receipt opened, or when the person moves on: an answer that comes
    while a reload is on its way would else leave an empty till and a ticket nobody was told about.
  - **Limits.** "Not posted" is about this press of Post, not about the same sale entered on another device. A closed tab
    forgets the reference. "Duplicate tab" copies it: both tabs may get the sale back.
- **The posting outcome** (slice 6.0, U1-1 step A, `outcome.js`, from
  `Usability_U1_Plan_20Dec2026.md`). The rule: the till never posts an uncertain
  sale a second time, and a search that finds nothing never turns that sale back
  into a postable one.
  - **Frozen before it is sent.** Post first keeps a copy of what it sends (lines,
    nets, discounts, sellers, payments, client, suspended-sale number, mode, total,
    the signed-in account, the time) in this tab's `sessionStorage`
    (`sales_post_attempt`), marked "sending", and only then sends. If the tab
    cannot keep it, the box says so and nothing is sent. From then on the sale
    cannot be edited, suspended, resumed over or replaced: New sale and Payment
    lead back to the review, which has no Post; leaving the review for another tab
    asks first, and so does leaving the till. Closing or reloading the tab while a
    sale is sending or unknown gets the browser's own question (a `beforeunload`
    of its own, not `kitUnsaved`, whose Back guard would ask "Leave without
    saving?" on a review where Back changes nothing). The browser's Back button
    from the frozen review does not ask: the sale stays frozen and comes back
    under New sale. Leave on the till's own question when going to another tool
    is the answer: the browser does not ask a second time. A second tap on Post finds
    the attempt already frozen; nothing page-wide blocks Post, so after a hand-off
    a new sale can be posted while the first request is still on its way. An
    attempt or case in the tab that cannot be read at load is dropped, and one
    line on the till says so and to check Tickets.
  - **Three outcomes, in `#post-outcome`.** *Posted*: a readable answer with a
    well-formed ticket id, the same mode and the same total; the sale is cleared
    and the receipt opens (if the receipt does not load, it stays Posted with "Load
    the receipt again"; nothing is sent again). *Refused*: one of the refusals the
    till knows for a post (`POST_REFUSALS`: sales-api's own checks and the
    `pos_post_sale` / `crm_client_add` texts, as 400 / 403 / 409, and a lost
    session as 401); the panel says "Not posted. No payment was recorded.", why, and what stays on the sale; the
    sale is editable again (the duplicate-client choice and the price message as
    before). A 401 locks the page: the refused sale is then kept apart in the tab
    (`sales_refused_sale`), bound to the account that sent it, and comes back,
    editable, only when that account signs in again with the post right in the
    same mode; another account signing in never gets it (it is not in the
    ordinary kept-sale slot). The tab keeps these as a list, oldest first, so a
    second 401 refusal in the same tab (another account's, or the same one's)
    never replaces the first (UX-03 F9): each comes back once, to its own
    account; only the entry put back leaves the list, and if the tab cannot
    write the list without it nothing is taken; an entry that cannot be read is
    dropped alone. The same account refused twice in one mode gets the older
    first, with a line saying another is kept for it; that one comes back at a
    later sign-in, but never over a sale kept on screen at the lock in the same
    mode (the toast that says the kept sale is back also says it is still
    waiting). An entry with a blank account is not kept. "Duplicate tab" copies
    `sessionStorage`, so both tabs may hold the same refused sale; a second post
    of it is refused by the server because the piece is no longer in stock. A 401 from before a lock or another sign-in is gated
    like any late answer (this attempt, this session or none since) and does not
    lock a newer session. *Status unknown*: anything else — no answer in 30 seconds, a cut
    connection, a 408, a 5xx, an answer that cannot be read, an "OK" without a
    good ticket id or with another total or mode, and a reload or a lock while
    sending: "**Sale status unknown.** Do not post it again until Tickets has been
    checked." / «Статус продажи неизвестен. Не проводите продажу повторно, пока не
    проверите Чеки.» An answer that comes late counts only for the same attempt,
    still open, in the same session.
  - **Check Tickets** (Live) opens the list with fresh filters — from the attempt's
    own Tashkent day through tomorrow (so an iPad clock a little slow near midnight
    still covers today), posted, this till — under a band naming the pieces
    and the total, with Back to the frozen review. The till then reads every page
    of that list itself and the details of every ticket with the same total. A
    ticket agrees only if the source and status, pieces, each line's net, discount
    and seller, the sale's seller, the total, the payments by method and card type,
    the operator and the client (by reference; with the Clients right a new
    client's name must be there and the same) all agree. Payments are normalised
    on both sides first: the database keeps a Visa card as method `visa`
    (`pos_post_sale`), the till sends `card` + `visa`; both read "Card · Visa"
    (`payNorm`, also on a ticket's own page), in any order. **The operator**:
    sales-api gives "Entered by" as the person's seller label where the sign-in
    name is a seller's (`actorLabel`: `acc_seller_names`, the label being
    `coalesce(crm_rep_label, name)`). It agrees with the sending account's sign-in
    name, or with its seller label kept with the attempt at Post (`label`: the CRM
    session's `my_rep`, for the same person). Without a CRM session the page does
    not know the label: another name is then "Operator unverified" (in the band
    and in Compare, with a note) and the ticket does **not** agree — another
    cashier may have sold the same piece — so there is no "This is the sale" for
    it; the manager hand-off stays. *Still open*: sales-api should give the
    account's own seller label in `reference` (or the session) so the operator
    can be confirmed without the CRM session. Any ticket opened
    meanwhile has "Compare with this sale", which marks every difference (the
    sale's own status reads "Status unknown" there, never "Posted"), and
    "Back to the sale" to the frozen review (no discount shows no discount text). A page or
    a detail that fails leaves it unresolved, with Retry. "This is the sale" is
    offered to the account that sent it only when exactly one ticket agrees; after
    Yes that ticket is read again (still posted, not void, from the till, same mode,
    still agreeing) and only then is the sale cleared and its receipt shown.
  - **Hand off unresolved sale** (Manage the till, on that person's own sign-in;
    in Live only once a check of this attempt has finished or failed with Retry,
    and at once when the till's mode changed since; it was "Not found in Tickets",
    which was wrong after a match, several candidates or a failed lookup): a
    confirm saying what the check found and naming the pieces and the total moves the frozen sale into a read-only
    **open case** (`sales_open_cases`, with who handed it off and when) and frees
    the till. A case is never posted again; its suspended-sale number is kept, and
    that suspended sale cannot be resumed or cancelled in this tab. A piece of an
    open case that is refused as not in stock gets "Piece … is not in stock. It may
    have been sold by the unknown sale or by another sale. Check Tickets." The band
    "1 sale with unknown status" (Manage the till) offers Check Tickets again and
    Close the case (a reason: found in Tickets / the sale never happened, the
    client left / other). Cases do not expire.
  - **Training** never matches (test sales repeat): Check Tickets to look, and
    "Discard this test sale" (Manage the till). The mode is part of the attempt: if
    the till's mode changed since, the box offers only "Switch back to … to check"
    (Manage the till, Admin's own confirm) or the hand-off.
  - **The suspended sale behind it** is read afresh before every disposition
    (match, discard, hand-off, closing a case) and by every check; missing or
    different is reported, and proves nothing. It is compared field by field
    (pieces, each line's price, net, discount and seller, the sale's seller, the
    client; a suspended sale holds no payments): "still on file and agrees … in
    pieces, prices, discounts, sellers and client", or "differs … Differs in: …". A manager without the post right
    cannot read suspended sales: the box says it could not be read, and the
    disposition goes ahead. It is never re-created, cancelled or
    dropped from the case. Its list is per mode: a sale sent in the other mode is
    handed off with a note that its suspended sale can be read only in that mode,
    and such a case is closed only from that mode.
  - **Who.** The account that sent it gets the frozen review back after a lock, a
    reload or a new sign-in (rights read afresh). Another account with Manage the
    till gets the reconciliation view (read-only; Check Tickets, Compare, the
    hand-off; never Post). The Clients right as read at this sign-in decides every
    client field shown — name and reference — in the frozen review and in Compare,
    for the owner and a manager alike; without it Compare still compares the
    reference but prints "Client not shown (no Clients right)". Anyone else sees "A
    sale by … has an unknown status" and cannot start a sale. An account without
    the Tickets right is told to ask a manager.
  - **Limits.** All of this lives in the tab. A closed tab or another device cannot
    remind anyone. The team is told in "What's new" (a hub news row, added at
    go-live outside this page; not part of the page change): "Till: after any
    connection trouble while posting, check Tickets before entering the sale
    again. A sale with unknown status is kept only in the tab it was sent from." /
    «Касса: после любых проблем со связью при проведении проверьте Чеки, прежде
    чем вводить продажу снова. Продажа с неизвестным статусом хранится только во
    вкладке, из которой её отправили.»
- Sellers are the labels from `reference.sellers`, sent as they are.

## Checking it

```
cd registry/src
python3 build.py && node qa/test.js
node qa/test.js pay outcome            # one screen or several: shell, start, sale, scan, sell, pay, outcome, attempt, tickets, admin, clients
SEED=7 POSTS=600 ONLY="at random" node qa/test.js attempt   # the random run: lost, late and doubled requests, reloads, other people
ONLY="set total" node qa/test.js       # only the groups whose name holds these words
SHOTS=/some/folder node qa/test.js     # also saves screenshots there
```

Each screen's checks are in their own file (the table above); what they share is `qa/lib.js`. `qa/states.js` names the
screens and panels that take a few steps to reach, on invented data; the v4 suite (`TOOLS=registry node qa/v4-shell.cjs`,
from the repository root) goes through them at every width, with the till's own assertions (`cashRegistry` in
`qa/lib/v4checks.cjs`: the two frames and the bar, the one main action, the panel after a refused or unknown post), and
`TOOLS=registry node qa/v4-print.cjs` prints the receipt, Tickets and a ticket.

`qa/mock.js` is an in-memory stand-in for `sales-api` that follows
`api/README.md` (actions, shapes, 400/401/403/404/409 with `{error}`), and a
second one for `crm-api` (`crmHandle`: unlock, ping, reference, clients,
client, client_add, in `crm/src/api/index.ts`'s shapes). Every piece, rep,
ticket and client in it is invented: serials `ZZ.00.xxxxx`, barcodes `200…`, tag codes `29990000…`,
clients `DLD-9xxx` / `PRS-9xxx`. The checks run in Chromium through Playwright: login, scan, a shared
barcode, discounts and rounding, the Post guard, split payments, the cash
notice, posting and the receipt, a 409, the idle lock (with Playwright's
clock), the posting outcome (`u1 …` checks: answers held, delayed, lost, cut,
5xx, 408, unreadable, without a good ticket id, known refusals, a late answer
after a reload, a lock or another sign-in, multi-page ticket lists, a list page
or a detail that fails, other payments / operator / line seller / discount /
client, the operator by seller label (known, and not known: "Operator unverified",
no match), a 401 then another seller signing in and a late 401 after a lock (the
basket goes back only to its own account; one after another sign-in on the same
page neither locks it nor ends the attempt), two 401 refusals in one tab (Till
Manager then Zz Rep A., restored in both orders: each once, to its own account,
nothing posted) and the refused list itself (a failed write, an unreadable entry,
the earlier single form, the same account twice), Visa alone and split tenders in both
orders against the database's `visa` method and other card types, client fields
without the Clients right (a manager, and the owner whose right was removed), the
suspended sale compared field by field (discount, client), the hand-off's name and
confirm after a match / two candidates / a failed lookup, the ticket number on one
line at 390 px RU, a new sale after a
hand-off while the first request is in flight, the attempt's Tashkent day
(19:30 UTC), a kept sale that cannot be read, the unload question, two agreeing
tickets, voids, mode switches, training, the hand-off and open cases, drafts,
storage refused, other accounts, EN / RU at 390 / 768 / 1024 / 1280 px), Russian, the client panel, adding a client, no CRM access, suspended
sales, the ticket list, void, admin, the landing tile, and the iPad sizes
(1024×768 and 768×1024: no sideways scroll on every screen — sale, search,
client, payment, receipt, tickets, lock — and buttons at least 44 px). The run
also fails if the page asks for anything but the two APIs.

With `SHOTS` set the run saves `01-sale.png`, `02-search.png`,
`03-payment.png`, `04-receipt.png`, `05-client.png`, `06-tickets.png`,
`07-lock.png` (1024×768) and `08-sale-portrait.png`, `09-payment-portrait.png`,
`10-client-portrait.png` (768×1024), plus a few per-screen extras.

## The API

`api/index.ts` is the `sales-api` edge function and `api/README.md` its
contract.
