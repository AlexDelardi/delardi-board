# The Client Instrument — source (`crm/src/`)

`crm/index.html` is one self-contained file: the page, its styles, its script and
the two brand marks, with no network request except to the API. That file is
**built**, not edited by hand.

## Building the page

```
cd crm/src
python3 build.py        # writes ../index.html
```

`build.py` takes `template.html` and drops the modules into it in this order,
just before the `/* ---- init */` marker in `app.js`:

| File | What is in it |
|---|---|
| `app.js` | the shell: session, state, the client list, the card and its forms, the dictionary, and the init block at the end |
| `insights.js` | the Insights tab |
| `cockpit.js` | the cockpit: a rep's own cabinet (dates, who to contact, follow-ups, requests, clients by value) |
| `refresh-words.js` | Russian wording for the history lines the monthly Colibri refresh left on cards, and a few words other modules share (the Data tab and the refresh screen were retired on 24 Nov 2026; their words went on 12 Dec 2026) |
| `floor.js` | the phone and iPad layer: menu, overlays and the back button, the client's page (full width at the client's number, `#DLD-0003`; Back to the list with its filters and scroll), the card at a glance, what counts as unsaved typing |
| `mobile.js` | the forms that open as panels from the bottom on a phone, the card's foot (Log contact, Add note), the tables that fold into cards, the idle lock and the "no connection" banner (walking the list from the card and "Mark checked" were removed on 12 Dec 2026) |
| `telegram.js` | chats, leads and missed requests |
| `personal.js` | phone numbers, the contact log and personal data |
| `overview.js` | the client's page as recomposed on 13 Dec 2026: the head (figures and actions), the Overview in columns, the row of add buttons, "Full record" |
| `listx.js` | sorting and the column checklists |
| `addclient.js` | adding a client by hand (v12, 12 Oct 2026) |
| `xlsx.js` | the workbook writer: a stored zip and the sheet XML, written by hand so the page still loads nothing from anywhere (v13) |
| `export.js` | the download dialog, the sheet's columns and the file name (v13, 15 Oct 2026) |

The filter bar, the pills and the folded panel live in `app.js` and `listx.js`;
the sticky offsets are measured by `syncSticky()` into `--top-h` / `--bar-h`
(offline, the banner's `--net` is added to them).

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
  1100 px (Client with Telegram in brief · Purchases: brands ranked and sized by net amount with a bar each (by number
  of lines while the eye hides amounts), the latest five lines · Notes and contacts as one line of time) with Personal
  data as a band under them; two columns from 721 px (Client and Personal data · Purchases and the notes); one on a
  phone. A client marked do-not-contact has no Call / Telegram / WhatsApp on the page (`mayReachOut` in `overview.js`).
  Personal groups that are empty are one row of "+" buttons, never a section each. The commercial figures, the contact
  preferences, the questionnaire and the Telegram summary in full are behind "Full record" (a button beside the Client
  block's heading), closed until asked for. A note typed from the Overview opens there; from another tab, on History. The same
  record is now about 1.3 screens.
- **Brand at read time.** A purchase line matched to the Catalogue shows and counts the Catalogue's brand everywhere
  (lines, brand totals, chips, the "bought brand X" filter, the queue, Insights); the stored Colibri label stays in the
  database and shows as the line's tooltip when it differs. `crm-api` reads the lines from the view `crm_lines`.
- **Ticket button.** A line sold through the Cash Registry has a button that opens its ticket there, for a login with
  Registry access; 2022 lines (before the ticket history) and logins without that right show none.
- **Delete.** A client with purchases cannot be deleted (the database refuses it): the page does not offer Delete, says
  why, and offers Set aside… and the merge. A record without purchases keeps Delete…, a plain button (no red on the
  page: a deleted record can be restored). A set-aside or deleted record says so, with its reason, to every login;
  Restore is for those who can edit.
- **Confirms.** Merge, removing a contact or a date, and linking a Telegram chat use the kit's confirm (`ui/confirm.js`);
  red only on the merge and the removals. Set aside is a form with a reason and no confirm; Restore is its reverse.
  Every form on the client's page asks "Leave without saving?" (`ui/unsaved.js`) on every way out but its own Cancel. Back while a confirm is
  open closes it as Cancel along with the page under it.
- **Export.** The phone numbers are off until ticked; the dialog says the download is logged and the administrator is
  told (an Access notice of kind `crm_export`).

The brand marks are substituted as data URIs, so the built file has no image
request either. The build prints the size of what it wrote.

## Checking it

```
cd crm/src
node qa/test.js                 # everything
node qa/test.js list client     # one part or several (qa/<part>.js); parts can run side by side
```

`qa/mock.js` is a stand-in for `crm-api` — invented clients, invented numbers, no
real data — so the checks run offline, in Chromium through Playwright. They cover
the list, the card, adding a client (the duplicate guard, what is wrong said at its
field, a name of two letters, what is sent, where the new record lands), downloading a list (the right, the count, the phone tick box,
do-not-contact kept and marked, the birthday month and its order), a viewer with
no edit right, a sales rep who edits but cannot download, the Russian page and
the phone layout, including tap targets and sideways scroll. The downloaded
workbook is opened back up with Python's own zipfile and, where it is installed,
with openpyxl — a file that only opens in the thing that wrote it is not a file.
2,450 checks as of 24 December 2026 (588 on 13 December), also covering the client's
page and Back, its head and Overview at 1440, 1280, 1024, 768 and 390 px (the mock's richest record, `DLD-0901`, and its barest, `DLD-0902`), unsaved typing, the brand at read time and the ticket button, the
delete rule, the kit's confirms in English and Russian, and the offline offsets.
The suite the earlier phases had was lost with its workspace in October 2026; this
one replaces it.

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
