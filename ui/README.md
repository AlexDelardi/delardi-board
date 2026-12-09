# Delardi UI kit

One shared stylesheet (`kit.css`), top bar and menu (`shell.js`), dialog (`dialog.js`), confirm (`confirm.js`), undo bar (`undo.js`) and unsaved-typing question (`unsaved.js`) that every in-store tool inlines. Palette only (navy, navy-deep, slate, sky, mist, card, white, alert), radius 0, no shadows, no dark mode. Every tool and the home page are on the kit. Check: `node qa/kit.cjs` (`KIT_ONLY=1` skips the tool pages).

## Classes

- `.kit-head` header bar (wordmark 18 px high); inside: `.kit-brand`, `.kit-staff` (signed-in name, white 14 px, truncated with an ellipsis past 200 px), `.kit-rule`, `.kit-tool`, `.kit-spacer`, `.kit-hbtn` (header button), `.kit-lang` (EN/RU pair, active half `[aria-pressed="true"]` or `.on`), `.kit-burger` (the menu button); the menu is `.kit-shell-menu` / `.kit-shell-panel` (see "The top bar, the menu and the dialog").
- `.kit-tabs` / `.kit-tab` tab row (tabs 48 px high, 28 px apart); active tab `[aria-current="page"]`.
- `.btn` with `.primary`, `.quiet`, `.danger`, `.big`.
- `input`, `select`, `textarea` styled by element; `[aria-invalid="true"]` for errors; `.lbl` field label.
- `.title` page title, `.h2` section title, `.item` item name (Palatino 17/1.35, normal weight, never bold), `.keynum` key number, `.small` small text.
- `.tbl` table (`thead`, `th`, `td`, `.r` right-aligned); body rows are at least 48 px high (`.tbl tbody tr { height: 48px }`: a row height is a minimum in a table, `td` min-height does nothing).
- `.tag` with `.act` (navy fill), `.info` (card fill), `.done` (mist border), `.line` (navy outline), `.alert` (alert outline).
- `.band` full-width card strip (13 px text); `.notice` card box.
- `.panel-wrap` / `.panel-scrim` / `.panel` right detail panel (560 px, full width under 600 px).
- `.modal-wrap` / `.modal-scrim` / `.modal` centred dialog (`.confirm` is 480 px).
- `.toast` (`.err` for errors).
- `.sr-only` visually hidden text.

Legacy variables `--muted`, `--page`, `--surface-2` (and the other aliases) are kept with literal hex values; `qa/ui-foundations.cjs` reads them.

## Stacking order

Lowest to highest: header `.kit-head` (50), its menu (60), the burger menu `.kit-shell-menu` (90), `.panel-wrap` (100), the undo bar `.kit-undo` (105), `.modal-wrap` and `.kit-dlg-wrap` (110), `.toast` (120). The kit sets these, so a new tool needs no z-index overrides: a toast shows above any open panel or dialog. A tool that adds its own layers keeps to this order.

## JS

The tools come from the registry (see below); the list of them is in the kit's menu (`shell.js`, below). The old Tools drop-down (`kitToolsMenu`, `kitCloseMenus`) and phone menu (`kitPhoneMenu`) are gone. The kit's bar and menu call the tool's `beforeLeave(href)` before the wordmark, a tool, a section or Lock; it returns a Promise (`true` follows the link, `false` stays), and a modified click (Ctrl/Cmd, a new tab) is left alone. The kit does not know what a tool keeps on screen: the tool decides. Registry asks with its confirm dialog when the sale on screen has lines ("Leave the till?" / «Уйти из кассы?»).

## Adopting the kit in a second tool

- **Lock:** on lock the tool calls `kitMenuClose()` and removes its own `.panel-wrap` and `.modal-wrap` elements (the kit does not know which are open), then hands over to the home page's sign-in (`kitHubGate`; the tools have no lock card of their own). Make the page behind the card `inert` while locked so Tab cannot reach the header, and clear it on unlock.
- **Wordmark:** `.kit-brand` holds the vector wordmark `brand/wordmark_white.svg` (DELARDI alone, cut from the agency master `Delardi_logo_white.pdf`, not recoloured), inlined as a data URI by the tool's `build.py`, 18 px high, linking to the landing page (`../`). The PNG with "WATCHES & JEWELRY" is unreadable at header size — do not use it there.
- **No machine translation:** put `translate="no"` on `<html>` and `<meta name="google" content="notranslate">` in the head. The tools have their own EN/RU; a browser translating the page turns "EN" into "IN" and regroups money as "25,290,750".
- **Global rules:** the kit styles elements, not only classes: `* { border-radius: 0 }`, `input, select, textarea { width: 100%; min-height: 44px }` and the `body` font. An existing form will change: inline fields and narrow selects need a `width` of their own, checkboxes and radios are reset to 20 px.
- **Order of scripts:** the kit's scripts define functions only; call them from the tool's own boot code, never from top-level code that runs before they are in the script.

## `xlsx.js`: `kitXlsx(sheetName, columns, rows) → Blob`

A real .xlsx (a stored ZIP of six small XML parts, no library), for a tool that hands a list to Excel. `columns = [{ title, key, type }]` with `type` `"text"` (default), `"number"` or `"date"`; `rows` are plain objects read by `key`. A number column writes numeric cells (null, empty or a non-numeric value leaves the cell empty; a plain decimal string such as `"31500000"` is read as a number); control characters are dropped from text while newline and tab are kept; a date column takes `"YYYY-MM-DD"` and writes a real date shown `dd.mm.yyyy`; the first row is the bold, frozen heading row with a filter. The sheet name is cut to 31 characters and loses `\ / ? * [ ] :`. It knows nothing of any tool: no words, no translation, no logging, and it only builds the Blob. Saving is the caller's job: `URL.createObjectURL(blob)`, a temporary `<a download>`, revoke afterwards (a `blob:` URL is local, so a page that allows no foreign requests is unaffected). It adds one global, `kitXlsx`. Inventory is the second tool on the kit and uses it (`inventory/src/export.js`); `crm/src/xlsx.js` still has its own writer and moves to this one later.

## Inlining from a `build.py`

Replace the `/*__KIT_CSS__*/` marker in the template's `<style>` with the contents of `ui/kit.css`, and prepend `ui/hub.js`, then `registry_js()` from `ui/inline_registry.py` (the tool list), to the tool's JS modules; a tool that exports to Excel also inlines `ui/xlsx.js` (required: fail the build if it is missing). A tool on the shared bar also inlines `ui/dialog.js`, `ui/confirm.js`, `ui/undo.js`, `ui/unsaved.js` and `ui/shell.js`, in that order, after the registry (`shell.js` calls the three before it), and replaces `__WORDMARK__` in the script as well as in the template (`shell.js` holds the wordmark as `KIT_WORDMARK = '__WORDMARK__'`; left unreplaced, the bar shows the word instead).

## Not yet

The Evolventa font is not embedded; the stack falls back to Segoe UI on Windows and the system font on iPad/Mac — the same stack the other tools use. Century Gothic is deliberately not in it: it renders wide on Windows PCs.

## The single sign-in (`hub.js`)

One passcode on the home page gives one session that every tool's API accepts (`home/api/index.ts`, deployed as `hub-api`; database side `db/migrations/20261125_hub_1_single_login.sql`). `ui/hub.js` is inlined into every tool, first, and into the home page (built by `python3 home/src/build.py`, like the tools).

- A tool calls `kitHubAdopt(tool, SESSION_KEY, opts)` where it restores its session, and `kitHubGate(tool)` where the tool is locked. With no shared session the page goes to the home page (`../?next=<tool>#at=<address hash>`: the place travels in the fragment, never in the query, because the web host logs query strings and the hash can hold a client id) and comes back to that place after the sign-in (the home page follows `at` only when it starts with `#` and is under 200 characters). A tool calls `kitHubNoPlace()` where its Lock button is pressed: a deliberate Lock carries no place.
- While the person works, `kitHubActive()` sends hub-api `touch` ("still here") at most once every 5 minutes per browser (the last time is in memory and in `localStorage`, `delardi_last_touch`). Only a 401 ends the session; no connection, 400 (an older service), 403, 429 and 5xx change nothing.
- The session is in `localStorage` (`delardi_session`), so every tab on the device shares it. Lock, 8 hours, or 15 idle minutes on a touch device end it everywhere.
- The session only says who the person is. What they may do is decided by each API from `board_users` on every request, as before.
- The tools have no passcode card and no `unlock` call any more. `window.__HUB_OFF = true` (tests only) switches `hub.js` off; a tool's tests then start it from a session seeded in the tab, and a locked tool draws nothing.
- Tests: `node qa/hub.cjs` (home page, every tool's handover, the Tools menu), `node home/qa/api.test.cjs`, `db/dev/run_sql_tests.sh hub_`.

## The tool list (`registry.js`)

The database's tool table is the master of which tools exist, their names and descriptions. `hub_registry()` returns it (an ordered array: `{ id, aliases, name{en,ru}, short{en,ru}, desc{en,ru}, art, no_right }`), and the sign-in service sends it as `registry` in its `unlock` and `me` answers. `hub.js` keeps it in the stored session (`{ token, name, expires_at, tools, registry }`; `kitHubWrite` keeps the stored one when the new session carries none). The `tools` map in the same answers comes from `hub_tools(name)`: one true/false per active tool, under its id only (since `20261216_tool_4_tools_by_id.sql`; the aliases are not keys), plus `crm_edit` and `catalogue_manage`.

`ui/registry.js` is inlined after `hub.js` (every `build.py` calls `registry_js()` from `ui/inline_registry.py`; `home/src/build.py` does the same for the home page). It holds a built-in copy of the list, put in where the marker `/*__KIT_REGISTRY__*/[]` stands from `ui/registry.json`, which must equal `hub_registry()` exactly (`qa/registry-parity.sh` checks it against the local database; after changing the table, copy the new answer into `ui/registry.json` and rebuild every page).

- `kitTools()`: the list stored with the session when it is a non-empty array, else the built-in copy. A tool added in the database shows in every menu without a rebuild, once the person signs in again.
- `kitTool(label)`: the entry whose id or alias is `label`, or `null`. `kitToolName(label, lang, full)`: short name (full name when `full`) in `'en'` / `'ru'`; the label itself when unknown. `kitToolHref(label, rest, base)`: `base + id + '/' + (rest || '')`, `base` default `'../'`; `null` when unknown.
- Older labels (`sales`, `stock`, `perf`) are aliases: `kitHubAdopt`, `kitHubGate`, `kitHubNext` and `kitHubAllowed` resolve the label to the id first. `kitHubAllowed` reads the session's `tools` map under the id, then under the aliases, and counts the tool as allowed when there is no entry at all. A fresh answer has only ids; the alias fallback stays for a session stored before the ids were added (it may have only the old keys).

## Adding a tool, or renaming one

The registry is the one list of tools, so a new tool needs no edit to any menu:

1. A row in `app_tools`, added through a migration. Columns: `id` (2 to 20 lower-case letters; not `home`, `crm_edit` or `catalogue_manage`), `aliases` (older labels, same shape, each unused by any other row), `position` (unique; the order the home page shows), `name_en`, `short_en`, `name_ru`, `short_ru`, `desc_en`, `desc_ru`, `art`, `no_right` (`grey` or `hide`), `active`, and `open_rights`. `open_rights` is a `text[]` that is not null and has no default: the rights that open the tool, each of which must be a true/false column of `board_users` (the trigger `app_tools_check` refuses the row otherwise). It is the only column of the row that `ui/registry.json` leaves out; `position` and `active` shape the order and the list that `hub_registry()` returns but are not in it either.
2. The same entry in `ui/registry.json` (everything `hub_registry()` returns, without `open_rights`). `qa/registry-parity.sh` compares the file with `hub_registry()` on the local database; after the migration, copy the new answer in and rebuild every page.
3. A picture under `ui/cards/`, a `.webp` (or `.svg`) file named by the entry's `art`.
4. The tool's own folder with its `src/build.py`, which calls `registry_js()` from `ui/inline_registry.py` like the others.

A tool that has its own right also needs that right to exist and to be switchable: a `boolean` column on `board_users` (in a migration), its key in `acc_right_keys()` (re-created in a migration, as `20261213_board_1_right.sql` does), and a group for it in the `GROUPS` list in `access/src/app.js`, so the Access tool can show and change it. A tool that only reuses an existing right needs none of this.

Dropping or retyping a rights column of `board_users` that a row of `app_tools` names in `open_rights` is not caught by the database; the tool then reads as closed for everyone, so change the row in the same migration.

For a rename, move the tool's folder with `git mv` and put the old label into the entry's `aliases` (in the row and in `registry.json`); `python3 ui/inline_registry.py` then writes a forwarding page into the old folder, so old bookmarks keep working.

Then check: `python3 ui/inline_registry.py`, `qa/registry-parity.sh` and `python3 qa/check-builds.py` (it fails if a forwarding page is out of date).

## The top bar, the menu and the dialog (`shell.js`, `dialog.js`)

One bar, one burger menu and one dialog for every page, built by the kit; a tool hands over only what is its own. See them on the examples page `ui/examples/shell.html` (built by `python3 ui/build_examples.py`, invented data, not a tool; `?lang=ru`, `?mode=signedout` or `client`, `?menu=open`, `?news=open`, `?help=open`). Check: `node qa/shell.cjs` (360, 390, 768, 1024 and 1280 px, English and Russian). Screenshots for review go to `ui/examples/shots/` (git-ignored).

**`kitHeader(opts) → header.kit-head.kit-bar`**, called each time the tool draws its bar:

- `tool`: the tool's id (or an older label); `null` with `title: { en, ru }` on the home page. `lang`: `'en'` or `'ru'`.
- `person`: the person's label (`null` for none); `personNote`: one line under it in the menu (for example "can edit").
- `sections`: `[{ label, href, current }]`, the same links as the tool's tabs (the tabs stay under the bar).
- `switches()`: returns the tool's own bar controls (`Node[]`); called once for the bar and once for the menu, so it must build new nodes each time. They show in the bar from 600 px and in the menu on a phone.
- `onLang(lang)`: the tool changes its language and draws its bar again. `onLock()`: the tool locks (and calls `kitMenuClose()`).
- `beforeLeave(href)` (optional): `true` / `false` or a Promise of it, asked before the wordmark, a tool, a section, a link among the switches or Lock (Lock asks with no address). A modified click (a new tab) is left alone. Each of these ways out first asks the unsaved question (`kitUnsavedAsk`, below) when something typed is not saved, then `beforeLeave`: a no from either stays. Two fast taps give one question. A change of language does not ask.
- `titleHref` (optional): the name beside the wordmark is a link to the tool's own start (the Catalogue: `#/`); in the normal bar only.
- `mode`: `'normal'` (default); `'signedout'`: wordmark, title and language only; `'client'`: the wordmark as a plain image (no link), title, language and `leaveClientLabel` as a button calling `onLeaveClient()`; no burger, no link at all. On a phone the client bar drops the title and shows `leaveClientShort` (when given; the Catalogue: "Leave" / «Выйти») so the way out reads in full at 360 px; the button's name (`aria-label`) is `leaveClientLabel` at every width.

What the bar holds: on a phone (to 599 px) the wordmark, the short name and the burger; from 600 px the wordmark, a rule, the full name, the switches, the person's label (from 900 px), Lock and the burger. One 56 px row; names are cut with an ellipsis.

The menu is a navy panel from the right (320 px or 86% of the width) over a 40% navy scrim, on every size: the person and the note with a close button; Tools (from the registry, short names, the current one marked `aria-current`, no right: greyed and not a link, `no_right: "hide"`: left out); This tool (the sections); the switches (phone only); EN / RU; What's new; Help; Lock. A choice, Escape, the close button and a tap beside the panel close it and return focus to the burger; Tab stays inside. The kit keeps the open state and the panel (`#kit-menu`, in `document.body`), so a tool that draws its bar again while the menu is open (a language change, a timed refresh) keeps one panel, open, at the same scroll position, with focus on the same control: the one with focus, or else the one touched last (a tap in iPad Safari does not move focus to a button). The language buttons and the switches leave the menu open. `kitMenuClose()` closes it (a tool calls it on lock), with the dialogs opened from it; it also closes an open confirm as Cancel and ends the undo bar.

What's new asks hub-api `news` with the session's token and shows the list with `kitNewsBody(items, lang)` (newest first; title, date as `16 Nov 2026` / `16 ноя 2026`, text with its line breaks, text only): an empty list says "Nothing new yet.", a refusal or no answer "Could not load. Try again later.". Help says the questions and answers are being prepared.

**`kitDialog({ title, body, actions, focus, onClose, lang }) → { el, close() }`**: centred, 480 px, a full-width sheet from the bottom at 720 px and under; navy 2 px top rule, 40% navy scrim, Palatino title. `actions`: `[{ label, primary, danger, cancel, onClick }]`; a button closes the dialog after its `onClick` unless that returns `false`; with no `actions`, one primary Close. Focus goes to the primary action (with `focus: 'cancel'`, to the action marked `cancel: true`) and stays inside; `onClose(reason)` gets `'action'`, `'escape'`, `'scrim'` or `'page'` (`close()`, or a second dialog replacing it); Escape and the scrim close; focus returns to what had it (when the page was redrawn behind the dialog and that element is gone: to the element that now has its `id`, else to the page's `<main>` or `role="main"`, which gets `tabindex="-1"` if it has none, so focus is never left on nothing; a button that opens a confirm in a page that redraws itself should therefore carry an `id`); the page behind is `inert` and `aria-hidden`. One at a time: a second dialog closes the first (its `onClose` is called).

## The confirm (`confirm.js`)

One confirm for every tool, over `kitDialog`; inlined after `dialog.js`. See it on the examples page `ui/examples/actions.html` (built by `python3 ui/build_examples.py`; `?lang=ru`, `?open=plain` or `danger`). In a page that keeps its own button styles (the CRM, the Catalogue) the confirm's buttons still look like the kit's `.btn`, `.btn.primary` and `.btn.danger`. Check: `node qa/actions.cjs` (360, 390, 768, 1024 and 1280 px, English and Russian).

**`kitConfirm({ title, body, changes, ok, cancel, danger, lang }) → Promise<boolean>`**: `title` names the action; `body` is a string, a Node or a list of both (strings become plain lines); `changes` is `[{ label, was, becomes }]`, shown with `kitChanges`; `ok` is the verb on the confirming button and is required (called without it, `kitConfirm` throws: a confirm never says "Yes" or "OK"); `cancel` defaults to Cancel / Отмена. The confirming button is `btn primary`, or `btn danger` (the muted red, the only place it appears) with `danger: true`. Cancel left, the verb right; in the bottom sheet (720 px and under) the verb on top, full width, Cancel under it; a long verb wraps inside its button. Focus starts on Cancel, so Enter cancels. It resolves `true` only from the confirming button; `false` from Cancel, Escape, the scrim, a second dialog replacing it, and `kitMenuClose()` (lock). For the first 300 ms the confirming button and the scrim ignore a click, so a double tap on the button that opened it does nothing. A tool that redraws its page behind it leaves it open, with its focus. The CRM's own confirmations (a merge, which asks twice, and the Colibri refresh's apply, discard and undo) keep their in-page form for now and move to `kitConfirm` in wave 4, with the CRM's own work.

When to use which fields: give `changes` when the tool already knows the old and the new value (a price, an amount, a count, a status), so the person sees "was → becomes"; otherwise plain lines in `body`. Set `danger: true` only when the action destroys or cannot be taken back (delete, void, clear, revoke); a confirm that only commits an ordinary change stays `btn primary`. A confirm is for an action that is hard to take back; an action that is easy to take back gets the undo bar instead, and a harmless one gets neither.

**`kitChanges(rows) → Node`**: the list inside the confirm: one row per change, the label in small capitals, then `was → becomes` (the old value in slate, the arrow and the new value in navy, Palatino); a row without `was` shows only the new value. Text only, never markup.

## The undo bar (`undo.js`)

For an action that is done at once and can be taken back. Inlined after `confirm.js`, before `shell.js`. See it on `ui/examples/actions.html` (`?undo=2` runs a 2-second clock; tests only). Check: `node qa/actions.cjs`.

**`kitUndo({ text, undo, seconds, done, lang }) → { el, clear() }`**: the action is already done when the bar shows. `text` says what was done (text only); `undo()` is the tool's reverse (it may return a Promise); `seconds` is 15 (another value only in tests); `done` replaces "Undone." / «Отменено.». The bar is navy with white text, square, no shadow (never the muted red), fixed at the bottom of the window above the page's own bars fixed there, at the end of `document.body` so Tab from the page's end reaches it; `role="status"`, `aria-live="polite"`. It says what was done, the seconds left ("12 s" / «12 с», with a thin rule shrinking along its top; both hidden from screen readers) and has an **Undo** / **Отменить** button. Undo disables the button and calls `undo()` once; then the bar says "Undone." for 3 seconds, or the error's message (or "Could not undo." / «Не удалось отменить.») for 6 seconds. One bar at a time: a second `kitUndo` replaces the first without calling its reverse (the first action stays done). The bar and its chance end at the end of the clock, on `kitUndoClear()`, on `kitMenuClose()` (lock) and on `pagehide`; a late tap does nothing.

- **For a screen reader:** the bar goes into the page with its line of text empty, and the text follows 100 ms later, because a live region that arrives already filled is often not announced, while a change inside one the reader already knows is. "Undone." and an error are changes in the same region. The seconds and the shrinking rule are `aria-hidden`; Undo is a real `<button>` named by its text and reached by Tab. A test that reads the bar's text waits for it (`qa/actions.cjs` `undoText`). Checked in the accessibility tree and by the order of the changes; not yet heard with VoiceOver on an iPad.
- **Above the page's bottom bars:** the kit measures what is fixed or sticky at the window's bottom edge (in its lower half) and puts the bar 8 px above it; it measures when the bar shows, on a resize and with every tick of the clock (five times a second), so a bar of the page that comes late, grows or goes is followed and never covered.
- **Over a side panel:** the bar (105) is above an open `.panel-wrap` (100) and under a dialog (110). The foot of a panel counts like a bar of the page when it is fixed or sticky at the window's bottom edge: the undo bar sits above it and its buttons stay free. A foot that is only the last thing in the panel's scrolling content is not measured (like any content at the end of a page, the bar may lie over it for its 15 seconds); a panel whose foot holds its Save or Close should make that foot sticky at the bottom edge. Under a dialog the bar is covered and its clock runs on.
- **First use:** the Catalogue's selection (`catalogue/src/selection.js`, `cartRemoveAt` and `cartClear`): "Remove" on a line and "Clear the selection". Its own toast moves above the bar while the bar is up, since both show at the bottom.

After Undo the button is gone; if it held the focus, focus lands on the main content (`<main>`, given `tabindex="-1"`, no ring). After a dialog closes, focus is looked at once more a moment later: if the tool drew the page again and the opener was lost with it, focus goes to the element now under the opener's id, else to the main content; focus placed on purpose in between is left alone.

The rule: only an action with a true reverse gets an undo bar. The reverse must put back exactly what was there (the tool's own call, not a guess), must work after the page has been redrawn, and must be safe to run once. It reads the tool's state as it is when Undo is pressed, not as it was: what is already back is not added twice, and when it cannot be done any more (a list that is full) it throws an `Error` whose message the bar shows. A tool ends the bar itself (`kitUndoClear()`) where its reverse would no longer mean the same. An action gets a confirm or an undo bar, never both. If the reverse cannot be offered honestly (money has moved, something was sent, the old value is gone), ask first with `kitConfirm` instead.

## Unsaved typing (`unsaved.js`)

One rule for typing that is not saved. Inlined after `confirm.js` (it asks with `kitConfirm`), before `shell.js`. Check: `node qa/actions.cjs`.

- **`kitUnsaved(fn | null)`**: the tool registers one function that returns `true` while something typed is not saved (`null` switches it off). While it does, closing or reloading the tab shows the browser's own warning (`beforeunload`); when it returns `false` nothing happens. After a successful save it must return `false`; after a failed one, still `true`.
- **`kitUnsavedAsk(lang) → Promise<boolean>`**: `true` at once when nothing is unsaved; otherwise the question "Leave without saving?" / «Закрыть без сохранения?», "What you typed is not saved." / «Введённое не сохранено.», with **Stay** / **Остаться** (focused, Cancel) and **Leave** / **Закрыть** (the confirming button, not `danger`). While it is open a second call gets the same promise: never two questions. Stay gives back the focus and the caret to the last field that had the focus when the way out had taken them (a tap in the bar or in the menu). The tool calls it before closing a sheet or dialog with typing in it (Close, Escape, the scrim) and before its own tabs; on Leave the tool drops the typing. The kit's bar calls it before every way out it owns.
- **`kitUnsavedBack({ lang: () => 'en'|'ru', onLeave }) → { off() }`**: the browser's Back asks the same question. While something is unsaved the kit keeps one guard step in the history, at the same address (pushed as soon as the tool's function turns true: the kit checks it after any click, key, input or change, so a change made by a button alone counts too). A Back off it is held (the guard goes back at once) and asked: Stay leaves the address and `history.length` as before, Leave calls `onLeave()` (the tool drops the typing) and goes back past the guard, so one Back goes where it would have gone, and nothing asks again. Any further Back while a question is open (this one or another way out's, such as Lock) is held the same way and adds no navigation: the first way out that asked decides. A guard left over after a save is passed by itself (a Back off it with nothing unsaved goes on at once), so it never traps. A tool with its own history handling (the CRM's `pushOverlay`, the Catalogue's `layerPushed` and client-view guard) may instead call `kitUnsavedAsk` from its own `popstate` code; one of the two per tool.
- After Leave the browser's warning keeps quiet for that one way out only: until the page moves (`hashchange`, `popstate`, `pageshow`) or for one second; then it warns again while `fn()` is `true` (for example after Leave on Lock when the tool kept the text).
- **Ways out**, each asked once: the wordmark, any tool or section in the burger, the tool's own tabs, Lock, closing a sheet or dialog with typing in it (Close, Escape, the scrim) and the browser's Back; closing or reloading the tab shows the browser's own warning. A section that the tool shows in place, with no page change (the CRM's views), is still a way out: the kit's menu asks the unsaved question and then the tool's `beforeLeave(href)`; the tool switches the view itself and answers `false` (the page does not follow the link). The CRM does so through `viewInPlace`.
- **Known limits**:
  - Two Backs that the browser merges into one move are not caught.
  - After Leave the browser's close-tab warning is off for up to one second.
  - The question returns focus to the last field typed in, not to the control that was tapped.
  - A change that only becomes unsaved after an awaited call in the tool's click handler arms the Back guard at the next event, not at once.
  - The CRM's kit-menu section for the current view still asks.
- The automatic locks do not ask. A tool's own idle lock goes through its `lockDown`, whose `kitMenuClose()` closes an open question as Stay. A lock the sign-in code starts itself (Lock in another tab, the shared idle lock of `hub.js`, a session the server ended) covers the page and sends it to the home page; `hub.js` sets `kitHubLeaving` before it goes, and while it is set the browser's warning keeps quiet, so the page leaves at once and the typing goes with it. The till's own "Leave the till?" stays the tool's `beforeLeave`.

