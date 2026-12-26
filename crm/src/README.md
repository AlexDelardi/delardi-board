# The Client Instrument — source (`crm/src/`)

`crm/index.html` is one self-contained file: the page, its styles, its script and
the two brand marks, with no network request except to the API. That file is
**built**, not edited by hand.

## Building the page

```
cd crm/src
python3 build.py        # writes ../index.html
```

`build.py` takes `template.html` (the markup), puts the styles of `css/` at its `/*__TOOL_CSS__*/` marker and the scripts
at `__SCRIPT__`: `words.js`, `app.js`, and just before the `/* ---- init */` marker in `app.js` the kit's scripts and the
others in the order of the table. A file of `css/` or a script that the build does not name stops it.

| File | What is in it |
|---|---|
| `words.js` | the Russian words of the core, the list and the client's page, and the counted nouns; the other scripts add their own. A word is written once: before a new one, look whether the English is there |
| `app.js` | the core: session, state, helpers, the calls, the bar, a save with all that a form needs for one, the lock, the start (`start()`: refused with 401 or 403 the home page takes over; any other failure keeps the person signed in, `startPage()`: the bar, the menu and Lock, one framed line with the reason, and "Try again"; without a line it opens by itself when the browser says that the line is back, never because of a late answer of the start that failed), and the init block at the end |
| `parts.js` | what every screen is built from: the signs (`icon`), the frame, the strip of figures, a chip, a folded block, a table of the kit that turns into blocks |
| `list.js` | All clients: what the list asks for, the counts, the search and filter bar, the pills, the rows |
| `record.js` | the client's page: opening and closing, head, tabs and foot, Details (state, fields, merge), owner, contact preferences, questionnaire, notes and events |
| `insights.js` | the Insights tab, the view tabs, the tables that fold into blocks |
| `cockpit.js` | the cockpit: a rep's own cabinet (dates, who to contact, follow-ups, requests, clients by value) |
| `refresh-words.js` | Russian wording for the history lines the monthly Colibri refresh left on cards, and a few words other modules share (the Data tab and the refresh screen were retired on 24 Nov 2026; their words went on 12 Dec 2026) |
| `floor.js` | the device (phone, touch), what is remembered on it, the browser's history (an open client, form or menu is a step; the client's number in the address), "Hide amounts" |
| `typing.js` | what counts as unsaved typing, and the question before every way out |
| `quick.js` | the shortcuts (on a phone in one line, "Quick lists"), the clients opened lately |
| `reservations.js` | the Reservations tab (pieces reserved for the client now and before) and the Cockpit's "Reservations ending" |
| `purchases.js` | the Purchases tab, a line's links to the Catalogue and to its ticket |
| `sheet.js` | the forms that open as panels from the bottom on a phone |
| `idle.js` | the idle lock and the "no connection" banner; the line back: said once, and the screen read again once |
| `telegram.js` | chats, leads and missed requests on the list and the client's page |
| `insights-telegram.js` | the Telegram part of Insights |
| `personal.js` | phone numbers, the contact log and personal data |
| `overview.js` | the client's page as recomposed on 13 Dec 2026: the head (figures and actions), the Overview in columns, the row of add buttons, "Full record" |
| `listx.js` | sorting, the column checklists, which columns the list shows (all nine from 1280 px; under it Status, Segment and Lifecycle stand under the name, under 1024 px also ABC, Owner and Last contact; one more goes when the table would not fit) |
| `addclient.js` | adding a client by hand (v12, 12 Oct 2026). Built into the Cash Registry too: after a change build and test the till as well |
| `addlayer.js` | that form over the CRM's page, on the kit's controller (the till has its own), and its save when the answer comes late |
| `xlsx.js` | the workbook writer: a stored zip and the sheet XML, written by hand so the page still loads nothing from anywhere (v13) |
| `export.js` | the download dialog, the sheet's columns and the file name (v13, 15 Oct 2026) |

The look is the kit's (`ui/kit.css`); the styles here are what only the CRM has, in this order: `css/base.css`
(what every screen shares), `list.css`, `client.css`, `forms.css`, `cockpit.css`, `insights.css` (also what the Cockpit
shares with it: cards, tables that fold) and `print.css` (A4). The layout goes by the width only: a phone to 720 px, a
tablet to 1023, a computer from 1024.

The filter bar, the pills and the filter panel live in `list.js` and `listx.js`; the sticky offsets are measured by
`syncSticky()` into `--top-h` / `--bar-h`.

## The client's page (wave 3.4, Dec 2026)

- **A page, not a side sheet.** A client opens at its number (`#DLD-0003`, `#PRS-343`) as a full-width page under the
  bar, on every size; the element is still `#drawer`. Back returns to the list with its filters and scroll, or to the
  client or tool before; refresh and sent links open the same client. The links from the Registry, Inventory, the
  Catalogue and Tasks are unchanged. Tabs: Overview, Purchases, Details (key `cleanup`), History.
- **The head and the Overview (13 Dec 2026, `overview.js`).** The page of 12 Dec was the old sheet at full width, one long
  column (4.2 screens at 1280 x 800 for a record with everything filled in). Now the head is one band: Back and the number,
  the name and its chips, four figures in the display face (lifetime spend, visits and segment, last visit, birthday; for a
  prospect: on file since, last contact, birthday) and the actions (Call, Telegram, WhatsApp for the first number; Log
  contact, Add note). From 721 px there is no bar at the bottom; a phone keeps it. The Overview is three columns from
  1024 px (Client with Telegram in brief · Purchases: brands ranked and sized by net amount with a bar each (by number
  of lines while the amounts are hidden), the latest five lines · Notes and contacts as one line of time) with Personal
  data as a band under them; two columns from 721 px (Client and Personal data · Purchases and the notes); one on a
  phone. A client marked do-not-contact has no Call / Telegram / WhatsApp on the page (`mayReachOut` in `overview.js`); a band
  under the tabs says so on all four, also on a set-aside, merged or deleted record (`dncBand`). The Cockpit marks such a client
  in the dates, in what clients asked for and in the clients by value; its lists of whom to contact leave the client out (`crm_cockpit`).
  Personal groups that are empty are one row of "+" buttons, never a section each. The commercial figures, the contact
  preferences, the questionnaire and the Telegram summary in full are behind "Full record" (the last block), closed until asked for. A note typed from the Overview opens there; from another tab, on History. The same
  record is now about 1.3 screens.
- **Brand at read time.** A purchase line matched to the Catalogue shows and counts the Catalogue's brand everywhere
  (lines, brand totals, chips, the "bought brand X" filter, the queue, Insights); the stored Colibri label stays in the
  database and shows as the line's tooltip when it differs. `crm-api` reads the lines from the view `crm_lines`.
- **Ticket button.** A line sold through the Cash Registry has a button that opens its ticket there, for a login with
  Registry access; 2022 lines (before the ticket history) and logins without that right show none.
- **Reservations.** The tab shows the pieces reserved for the client now (with their day, who reserved them, the note and
  the price) and earlier ones with how each ended. They are set in the Catalogue or in Inventory; nothing is changed here.
  `crm-api` reads them with `crm_client_reservations`; a page that gets none from an older service has no such tab. A client
  with a piece reserved now cannot be deleted. "Reservations ending" in the Cockpit lists a rep's clients whose day has come.
- **Delete.** A client with purchases cannot be deleted (the database refuses it): the page does not offer Delete, says
  why, and offers Set aside… and the merge. A record without purchases keeps Delete…, a plain button (no red on the
  page: a deleted record can be restored). A set-aside or deleted record says so, with its reason, to every login;
  Restore is for those who can edit.
- **Confirms.** Merge, removing a contact or a date, and linking a Telegram chat use the kit's confirm (`ui/confirm.js`);
  red only on the merge and the removals. Set aside is a form with a reason and no confirm; Restore is its reverse.
  Every form on the client's page asks "Leave without saving?" (`ui/unsaved.js`) on every way out but its own Cancel. Back while a confirm is
  open closes it as Cancel along with the page under it.
- **Every wait has an end.** `call()` (`app.js`) cuts a request after 20 seconds, the workbook's after 60 (`apiLimit`). It says
  nothing about the line: the "No connection" band stays off. Figures over the list that could not be read again are asked for
  once more after the list; if that fails too, a line under them says so. An open client who could not be read again keeps
  the page as it was, with a line under the tabs that it may be out of date and Try again (`cardOldLine`).
- **A save is not cut, only the wait for it.** After 20 seconds the form is free with its text and the page says that there was no
  answer, but the request stays under way for two minutes (`sendWrite`, `underWay`), because the service may store it long
  after. The next save on that client waits for it, 15 seconds and no longer, then says that the earlier one has not
  answered yet: so an old save never lands on newer words, and a note, a contact, a date or a new client (`addlayer.js`) is
  never there twice. An answer that comes in that time puts the "may or may not be saved" away and shows what is on record
  (`lateAnswer`). A note, contact or date whose answer was lost is looked for before it is sent again (`SAVED_ALREADY`).
- **Merged while a note is written.** The form says into which record, with the way there; Save is off and the text stays
  (`takeFresh`, `noteForm`). The same when the service refuses the note ("This record was merged into … Write the note there."):
  after a chain of merges the refusal names the record at its end, and so does the form.
- **Days are Tashkent's,** whatever the device says, in one form: "18 Nov 2026, 01:30", «18 ноя 2026, 01:30» (`parts.js`); in the
  workbook 18.11.2026.
- **Export.** The phone numbers are off until ticked; the dialog says the download is logged and the administrator is
  told (an Access notice of kind `crm_export`).

The brand marks are substituted as data URIs, so the built file has no image
request either. The build prints the size of what it wrote.

## Checking it

```
cd crm/src
node qa/test.js                 # everything
node qa/test.js list client     # one part or several (qa/<part>.js); parts can run side by side
node qa/shots.js /tmp/shots     # pictures of the page in every state (qa/states.js), on the stand-in's data
```

`qa/mock.js` is a stand-in for `crm-api` — invented clients, invented numbers, no
real data — so the checks run offline, in Chromium through Playwright. They cover
the start and how it can fail (`start.js`), the list, the card, adding a client (the duplicate guard, what is wrong said at its
field, a name of two letters, what is sent, where the new record lands), downloading a list (the right, the count, the phone tick box,
do-not-contact kept and marked, the birthday month and its order), a viewer with
no edit right, a sales rep who edits but cannot download, the Russian page and
the phone layout, including tap targets and sideways scroll. The downloaded
workbook is opened back up with Python's own zipfile and, where it is installed,
with openpyxl — a file that only opens in the thing that wrote it is not a file.
3,963 checks as of 25 December 2026 (588 on 13 December), also covering the client's page and Back, its head and Overview at
every width (the mock's richest record, `DLD-0901`, and its barest, `DLD-0902`), unsaved typing, the brand at read time and
the ticket button, the delete rule, the kit's confirms in English and Russian, what every state shows and says (`seen.js`,
`answers.js`, `forms.js`, `rights.js`) the page as one whole (`whole.js`) what the last
reviews found (`points.js`), that every wait has an end (`ends.js`) and what becomes of a save that arrives late (`late.js`). The checks that all tools share are in
`qa/` at the root: `node qa/v4-shell.cjs`, `node qa/v4-print.cjs`; `TOOLS=crm` for this one.

## The API

`api-cockpit/index.ts` is the deployed `crm-cockpit` edge function: the one read-only `cockpit` action, with crm-api's session rules. It is a function of its own so that adding the cockpit did not mean redeploying crm-api.

`api/index.ts` is the deployed `crm-api` edge function, kept here so the page and
its API can be read side by side. It is deployed from Supabase, not from this
repository — editing this copy changes nothing on its own. `api/HISTORY.md` holds
the version history that used to sit in the file's header. The actions the page no
longer called (reset_field, accept_single_source, clear_duplicate and the six
Colibri refresh actions) were removed on 12 Dec 2026; their database functions stay
until Colibri is switched off (wave 5). `health` stays: every service has it.

**No key, no client data, ever, in this repository.**
