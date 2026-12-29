# Access

The tool where the holder of `can_manage_access` manages people, their rights and their passcodes, and reads the login log. It is not on the home page or in the Tools menu yet: it is opened by its address, `access/`, until the single sign-in knows who is looking.

Five screens:

| Screen | What |
|---|---|
| People | the list of people and beside it one person: role, sales rep name, Sells, switch off or on, show or issue a passcode; "+ Add a person" |
| Rights | the same list, above it "Who has this right?", and beside it the 28 rights of one person, in groups; a tap switches one at once (the seven sensitive ones, `can_manage_access`, `can_view_cost`, `can_export_crm`, `can_void_sales`, `can_edit_performance`, `can_view_manager_kpis`, `can_view_my_performance`, carry a lock and ask first; see "Rights that go together"); the change history under it. Somebody switched off stands here with the rights they will have again, and they can be changed |
| Devices | the browsers remembered from earlier sign-ins: its number (#12, the one the notices name) and name (Edit opens a field with Save and Cancel; leaving the field does neither, and a way out asks first), "This device" on the row of the browser that asks, what the browser says, who first signed in on it, who used it, first seen, last used; Forget (asks first). A block for each from 1000 px of frame down |
| Notices | security notices, newest first, unread marked, each in the page's language from its `data`, a filter by kind (a pause of one device and a pause of one person's new devices are separate kinds), "Mark these as read"; opening a notice marks it read; "Show older" goes on 100 at a time to the first one |
| Logins | who signed in to what in the chosen period: a matrix (hatched: no right to the tool; a dash: the right, but no sign-in) and the latest sign-ins (needs `can_view_logins`) |

Rules worth knowing:

- A person is switched off, never deleted: their name stays on tickets, tasks and notes. For the same reason a name cannot be changed after it is created.
- Switching off, and a new passcode, end that person's sessions at once.
- Switching off hands the person's open tasks over (open: not done and not archived). The page first asks how many they own and help on (`tasks_of`). With none, the question is the plain one. With tasks they own, the confirm also asks "Who takes their open tasks?": the active people with a Tasks right (shop floor or backoffice; not the person, not test logins), in the order of the People list, then "Leave unassigned". Nothing is chosen at first and "Switch off" stays disabled until a choice is made. The list of changes names the count and the new owner, and that the person stops being a helper. When a taker is chosen the page asks again with the taker and says how many of the tasks that person cannot see: those are left unassigned. A person who only helps on tasks gets the plain question with the helper line and no pick list. If the counts cannot be read, the error is shown and nothing is switched off.
- "Switch off" / "Switch on" and "Hand over open tasks" are disabled from the click until the whole flow has ended (the counts, the question, the call); Cancel and an error enable them again.
- The toast after a hand-over never says a count of 0 ("0 tasks moved to"): with nothing moved it says only what was left, and with nothing to say at all, "{name} has no open tasks left."
- Every switch-off goes through `switch_off` (one step in the database: tasks, then the person); switching on stays on `save_person`.
- A person who is already switched off and still has open tasks in their name gets a quiet "Hand over open tasks" button in their panel (asked for when the panel opens; no button when there is nothing, or when the question fails). It runs the same question under the title "Hand over {name}'s open tasks?" and calls `switch_off`, which for such a person only hands over what is left.
- Nobody removes their own access to the tool or switches themselves off. A new person starts without any right: nobody's rights can be copied, they are given one by one in Rights.
- Two administrators, one person: Save sends only what was changed, with `was`, the three boxes as they were when the typing in each began; no reading moves that. When somebody else has changed the same box meanwhile, the card shows both, "On file now" and "You typed", and Save waits for "Keep what I typed" or "Take what is on file". The page shows it as soon as a reading brings it, so also with a service that does not know `was`; otherwise after the refusal, when it reads again.
- The question before switching off says how many browsers stay remembered and how many are forgotten (`devices_kept`, `devices_gone`; nothing when the service does not say).
- After Add the new person's card opens; the box with the passcode and the card lead on to "Give rights".
- A question is about the person on the card alone: Back, and an answer that closes the card, close it as Cancel. By keyboard the focus goes into the card (its heading) and back to the row on Close; after a change it stays in the card.
- Every change is written to `acc_log`, and so is every look at a passcode.
- "Sells" ("Продаёт", wave 5 slice 5.3b) is a tick in the person panel, in the look of a right, saved with the form (Save, or Add for a new person) and written to the history ("Sells: on" / "off"). It puts the person on the one list of sellers the till, the CRM and Performance pick from. While a person sells, their sales rep name (else their name) may not be the store's ("Shared (store)", "Unassigned"); and anyone's sales rep name may not be someone else's name or sales rep name, or a seller list spelling of someone else: the database refuses with "That sales rep name is the store's. A seller needs a name of their own." or "Someone else already has that sales rep name." (the page has the Russian).
- A person made without a passcode (the former sellers, added from the old seller list in slice 5.3a) shows "No passcode" on the card and in the card. They cannot be switched on until a passcode is issued ("New passcode"): "Switch on" waits and a line says so, and the database refuses with "Issue a passcode first."

## The list, the addresses

People and Rights share one list (`people.js`): search by name, role or sales rep name, and the groups "Active", "Switched off" and "Test logins" with their counts (a test login that is switched on says so). From 720 px it stands beside the person (320 px, 240 px below 900), below that a picker stands over the person. The layout follows the width alone.

`#/people`, `#/people/<id>`, `#/people/new`, `#/rights`, `#/rights/<id>`, `#/devices`, `#/notices`, `#/logins` (`address.js`). Choosing a person is a step in the history, so Back goes to the one before; closing the card puts the list's address in the place of its own. Without an id, and with an id nobody has, the page says "Choose a person". It never shows somebody else instead.

The head of the card and of the rights stays under the tabs while one scrolls (windows of 480 px and more in height), so the name is there at every button. From 720 px "Show in the list" stands beside the name while the row of the chosen person is out of sight (`rowSight` in `people.js`); it brings the row back and leaves the search as it is.

## Rights that go together (`rights.js`)

`can_edit_performance` and `can_view_manager_kpis` need `can_view_performance`, `can_edit_stock` needs `can_manage_stock`: the database gives none of them without the other and takes them away with it (`GOES_WITH`, the same as in `acc_set_right`).

- Switching off the one asks first and names what goes too. The words under each right say it as well.
- Without the right it needs, a right cannot be pressed: a dashed box and "Needs …", so that it is not taken for "off". The same box stands on one's own `can_manage_access`.
- While one of them is on its way the others wait ("Waits for …"). When its answer is lost and the reading fails, it is "Not known" together with what needs it, and no count claims a number ("? of 28 rights").
- "Sell" without "See tickets" gets a quiet line. Nothing is held for it.

**"Who has this right?"** filters the shared list (`whoList(id, { over, only, none })` in `people.js`): who has it, who may have it (not known, counted apart), the switched-off in their own group. The choice lives in the tab's memory (`S.snap.has`), not in storage or the address, and goes with a lock. Somebody without the right who is on show stays named in the picker.

**History** (`history.js`): the snapshot brings the latest 200 lines; "Show older" asks for 100 more (action `history`), for one person or for everybody. Under Rights stands the history of the person on show, "Everybody" is a switch. The service from before wave 6 has no `log_total`: then there is no "Show older" and no total. `historyBox(personId)` is the same for the card: ten lines, "Show all"; `historyFollow()` brings an open one up to date after a reading. Older lines stand beside the snapshot (`S.snap.hist`) and go with a lock; if the snapshot no longer reaches them, they are let go rather than leaving a gap.

On paper one person's rights are one sheet of A4 with the role and the date; the history starts on the next.

## The saving rule (`saving.js`)

Every change goes through `saveRun()`: a right, the card, Add, switching on and off, the hand-over, a device's name, Forget, notices read. (A new passcode has its own rules, see Passcodes; it takes its turn in the same queue, and a way out waits for it as for the others.)

- Changes are sent one after the other. A reading that started before a change was answered is asked again, so an older answer never paints over a newer one.
- A refusal of the service is shown as it is said. No answer, an answer that is not the service's own (`ITS_OWN` in `data.js`: a 200 with anything else in it) and a 5xx mean that nobody knows: the page reads again and says "It was saved." or "It was not saved. Try again."
- When that reading fails too, what was pressed is shown as "Not known" with "Check again", never as on or off, and stays held. Any later reading that comes settles it.
- A person who was added while the answer was lost: their card opens and says that nobody has seen the passcode and that a new one has to be issued. The line stays until that is done or the page is locked.
- While the card is saved its boxes are held. A way out (a tab, another person, Back, the menu) waits for the answer: saved, it goes on; not saved, the person stays with the reason and the typing. **Lock always locks**: it waits two seconds at most, then locks whatever became of the save, and asks nothing more; no passcode comes on screen meanwhile.
- What was refused or failed and has no place of its own (a form, a field) is said in a line at the foot of the page that stays until it is closed, the page is locked or the same thing is changed again (`toast(text, true)`). It begins with what was refused and whose it is (`refused` in `saving.js`): it is still there when one has gone on to somebody else. It lies over a card and under a box or a question, so on a phone it never covers a passcode. A passing word goes after 3 seconds.
- A device's name that was not saved: its field is open again with what was typed and the reason under it. When another row is open by then, that one is left alone and a message names the device and the name that was typed.
- Switching somebody off or on while their card is still being saved waits for that save; the question says when something typed will be dropped.
- "Not known" is said of what was pressed (`about` in `saveRun`): at the form when the role, the rep name or Sells is not known, of the person only when it is their switching on or off.
- Add with a lost answer: somebody of that name is taken for the new person only when the history says that this administrator added them after the press. Else the page says that the name is taken, by whom, or that nobody knows who added them.

## Reading (`data.js`)

The people with their rights and history, the devices, the notices and the logins are read when their screen is entered, when one comes back to the page and by "Refresh"; "As of 14:05" stands beside the title. When a reading fails the old one stays and the page says from when it is. After another period or another kind was chosen, what stands there is marked as the choice before until the answer comes. A reading never touches what is being typed, nor a passcode on show (`redraw.js`, `panelFollow` in `card.js`).

## Service actions (`api/index.ts`)

Every action but `health` needs the session token and is asked in the session's name (`p_actor`); the database decides, and its refusals come back as 409 with its sentence (403 when access itself is gone).

| Action | Body | Database function | Answer |
|---|---|---|---|
| `snapshot` | none | `acc_snapshot` | `{ me, rights, people, history, log_total, passcode_key }`: the latest 200 lines of the history and how many there are |
| `history` | `person_id` (optional: one person's lines), `before` (optional: the `log_id` of the last line already shown) | `acc_history` | `{ total, rows }`: 100 lines, newest first, each as in `history` above; `total` is of that choice |
| `save_person` | `person`: `person_id` (none: a new person), `name`, `role`, `rep`, `sells`, `active` (only `true`), `was` (optional, see below) | `acc_save_person` | `{ person }`, for a new person also `passcode`, once |
| `show_passcode` | `person_id` | `acc_passcode` | `{ passcode }`; another administrator's is refused |
| `new_passcode` | `person_id` | `acc_set_passcode` | `{ person, passcode }` |
| `tasks_of` | `person_id`, `take_id` (optional: who would take the tasks) | `acc_tasks_of` | `{ owns, helps, devices_kept, devices_gone }`, and with `take_id` also `cannot_see` |
| `switch_off` | `person_id`, `take_id` (optional; none: the tasks are left unassigned) | `acc_switch_off` | `{ person, moved, unassigned, helper_cleared, devices_kept, devices_gone }` |
| `devices` | none | `dev_list` | the list of devices |
| `this_device` | `marker` (this browser's `delardi_device`: exactly 64 hex characters, else 400) | `dev_this` | `{ id }`, or `{ id: null }` when this browser is not remembered |
| `device_rename` | `id` (whole number above 0), `name` (text up to 200 characters; empty or null clears it) | `dev_rename` | `{ ok: true }` |
| `device_forget` | `id` | `dev_forget` | `{ ok: true }` |
| `notices` | `kind` (optional, up to 60 characters), `limit` (optional number, up to 200, else 100), `before` (optional: the `id` of the last notice already shown) | `ntc_list` | `{ unread, rows }`; a row is `{ id, created_at, kind, body, data, ip, person, read }` |
| `notices_read` | `ids` (optional list of up to 500 whole numbers; none means every unread notice) | `ntc_read` | `{ changed }` |

Since wave 6 (`20270110_acc_w6_01_access.sql`):

- **`was`** in `save_person` is `{ role, rep, sells }` as the form had seen them, at least for the fields it changes (text or null, text or null, true or false; another shape is 400). When somebody else changed a field meanwhile that this save would change, the whole save is refused: "Somebody else has changed this person. Look at it again." A value that is already what is asked for is no conflict. Without `was` nothing is compared.
- **Rights are not copied.** `copy_from` with a value is refused: "Rights are given one by one. Add the person without them." A new person starts with every right off.
- **`active: false`** in `save_person` is refused: "Use Switch off."
- **An administrator's passcode** is shown to its owner only: "An administrator's passcode cannot be shown. Issue a new one." That holds while they have "manage access", switched on or off, and after it was taken away until a new passcode is issued. Every look at a passcode leaves the notice `passcode_shown`, a new passcode for another administrator `passcode_replaced`. When the one who looks is the only active administrator, `passcode_shown` is written as already read; `passcode_replaced` never is.
- **Switching off**: a remembered browser that other active people use goes over to the one of them who used it last and stays remembered (`devices_kept`; it does not count towards that person's own eight); the others go with the person (`devices_gone`). For a person who is already off both are 0.
- **`this_device`** sends the browser's marker. The service hashes it as the home service does and passes on the hash only; the marker is not stored, logged or sent back.
- **`data` of a notice** holds the values of its sentence, so that the page can say it in its own language. It is null for an old notice and for one written by hand; then `body` is what there is. `person` is who signed in or who acted.

| Kind | `data` |
|---|---|
| `new_device` | `device` (its number), `label` (the browser; can be null) |
| `device_forgotten` | `device`, `name` (can be null), `label` (can be null) |
| `device_dropped` (forgotten to make room for a ninth) | `device`, `name`, `label`, as above |
| `device_full` (a ninth browser was not remembered; one a day per person) | `count` (how many the person has: 8; a browser taken over from a colleague does not count), `label` of the new one |
| `signin_pause_device` | `device`, `count` |
| `signin_pause_person`, `signin_pause_address`, `signin_pause_outside` | `count` |
| `passcode_shown`, `passcode_replaced` | `who` did it, `whose` passcode |
| `crm_export` | `who`, `list` (`list` or `birthdays`), `rows`, `phones` (true or false) |
| `discount` | null: written by the function that posts a sale, which was left alone |

For a page's tests `qa/mock.js` answers in this way; `mock.old = true` makes it the service from before, `mock.note(kind, body, { data, person })` adds a notice, and `mock.MARKER` is the marker of device 11.

`can_view_email_suggestions` ("Suggestions inbox") opens nothing since the Tasks inbox was removed, so the page has no row for it: it is not in the lists or the counts and cannot be switched here. The database and the service still know the key, the snapshot may still send it, and old history lines about it keep their words. `can_refund_sales` is no longer a right this tool manages; `can_edit_performance` is (it needs `can_view_performance`; the database says so). Since wave 4.1 so are `can_view_manager_kpis` ("Managers' KPIs": it needs `can_view_performance` too) and `can_view_my_performance` ("My performance": it stands alone, and opens the Performance tool on its one tab). Since the Labels tool (`20270128_lbl_02_labels_tool.sql`) so is `can_print_tags` ("Print tags": the one right of the group headed by the Labels tool's name, after Tasks and before Access; it stands alone, opens that tool, and does not ask first). A right the snapshot does not list has no row (`rightKeys()` in `data.js`), so until that step is live the page shows no such group.

## Passcodes

Sign-in everywhere checks a SHA-256 of the passcode, as before. A passcode issued here is generated by `access-api` (a word and four digits) and returned once to the access manager. A copy is stored encrypted with AES-256-GCM so it can be looked up later; the key is derived from the function secret `ACCESS_PASSCODE_KEY` (32 characters or more), which is not in the database. Passcodes set before the tool have no copy and cannot be shown. If the secret is missing, passcodes cannot be issued or shown and the page says so; everything else works. If the secret is changed, earlier copies can no longer be read and those people need a new passcode.

The page never keeps a passcode in its state: it lives in the dialog or the card that shows it and goes with it. How long it stands:

- One that was **looked up** hides by itself after 60 seconds, and at once when the tab or the window is left (`visibilitychange`, `pagehide`), the card is closed, or another person, another screen, Back or Lock is chosen, also while the question about typing stands. Nothing asks before the look; the line above the button says that each look is recorded and leaves a notice.
- A **new** one of somebody else stays until it is closed by hand (×, the scrim, Close); Lock and `pagehide` take it.
- A new one of **another administrator** cannot be looked up again by anybody: its box has no × and one button, "I have noted it", and the browser asks before the page goes (`data-once`).
- **An administrator's** is not offered to others, only "New passcode", with one line why. Where only the service knows it (the right was taken away and no new passcode issued since), its refusal takes the button away.
- **The page the browser keeps for Back** holds nothing: on `pagehide` it lets go of the data, the card and every box (`clearPage`), on `pageshow` it loads anew, so the sign-in is asked before anything is drawn.
- Nothing of a card or a passcode is printed.

One's own new passcode (slice 6.0, U1-4): issuing it ends the reader's own session, so the page treats it apart.

- The question before it says "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box." Someone else's keeps "they are signed out everywhere".
- The box that shows it has no ×; a tap on the scrim and Escape do nothing; focus starts on its one button, "I have noted it. Back to sign-in", and Tab and Shift+Tab stay in the box (the Copy button and that one). The page behind is inert. The button locks the page and hands over to the home page's sign-in, as before.
- The idle lock, a lock or a new sign-in in another tab, and the single sign-in's own idle check still take the box away, and the code with it (`dropAll`, passed to `kitHubAdopt` as `leaving`). While the box is open the page keeps the shared "server heard from this session" time fresh, so no "still here" call goes out for the ended session: its 401 would otherwise send the page to the sign-in before the code was noted.
- From the moment it is sent until its box is closed the page sends **nothing else** (`ownNew` in `data.js`), and a refusal of something sent before does not lock: a reading after Back, a tab, Refresh or coming back to the window would answer 401 and take the box away. What was asked meanwhile waits; it goes on only when the new passcode was refused, and the session stands.
- **Lock** waits for that box once the passcode was sent, the one exception to "Lock always locks" (one that still waits behind another save is dropped, and the old passcode stands): the old passcode is dead by then, and nobody would ever see the new one. The box's button locks, also the one that says that the answer was lost. The browser warns when the tab is closed meanwhile.
- Scrolling now counts as activity for the idle lock, so a scroll while one's own new code is on show does not leave the page idle and set off a "still here" call for the ended session.
- New passcode is off from the press until the question and the call have ended. If the answer is lost (no connection, no answer in 20 s) or cannot be read, nothing is issued again: for one's own passcode a box says "The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps."; for someone else the page reads again, and the history says whether this administrator issued one after the press. If so, their card says that nobody has seen it until it is looked up or another one is issued; if not, "It was not saved. Try again."
- A way out (another tool, a tab, Close) waits for a passcode that is on its way and then stays: the box is to be read first. The same after Add.
- Someone else's passcode box: ×, the scrim and Close close it; the focus starts on Close and Tab stays in the box.

## Files

| File | What |
|---|---|
| `app.js` | the state, helpers, the header, the gate, locking, the start |
| `words.js` | the language, the names of rights and tools, the Russian |
| `data.js` | requests, what counts as an answer, reading and reading again |
| `saving.js` | the saving rule, the ways out, the messages |
| `redraw.js` | drawing a screen again without taking the focus, the caret or the place |
| `parts.js` | the sheet over the page, the head of a screen, loading and errors |
| `people.js` | the shared list and picker, the screen People |
| `card.js` | one person: the card, Add, switching on and off, the hand-over |
| `codes.js` | passcodes on screen, looking one up, a new one |
| `history.js` | the lines of the history, older ones on request: under Rights, and in a person's card |
| `rights.js`, `devices.js`, `notices.js`, `logins.js` | the other screens |
| `address.js` | the addresses, Back |
| `css/` | the tool's own styles on top of the kit (`ui/kit.css`): `base.css`, a file per screen, `print.css` (paper: no bar, tabs, buttons, passcodes or cards) |
| `template.html` | the page around them |
| `build.py` | builds `../index.html`: `python3 build.py`; it stops when a script or a style in the folder is not in its lists |
| `api/index.ts` | `access-api`, the only route to the data; a session gives a name, the database decides |
| `qa/mock.js`, `qa/test.js`, `qa/lib.js` | a stand-in for the API and the page's checks, a file per part: `node qa/test.js` for all, `node qa/test.js people rights` for some (`ONLY=`, `SHOTS=`); parts can run side by side |
| `qa/states_more.js` | the same for Devices, Notices and Logins |
| `qa/states_rights.js` | the states of Rights and its history on invented data, for the checks and for pictures: `node qa/states_rights.js <folder> [states] [widths] [languages]` |
| `qa/states.js`, `qa/looks.js` | the screens with the steps to them, and a look at each in three widths (`SHOTS=` for pictures) |
| `qa/owncode.js`, `qa/review.js` | a new passcode is always seen by the one who issued it; what the review of the whole found |
| `qa/whose.js` | whose rights, whose card, whose refusal: the name is there wherever something is done to a person |
| `qa/api.test.cjs` | `access-api` itself, compiled and run in Node against a stand-in database: `node qa/api.test.cjs` |

The rules live in the database: `db/migrations/archive/20261125_acc_1_access.sql`, `20261125_acc_2_session.sql` and, for the hand-over of open tasks, `20261218_tsk_w3_2_archive_handover.sql`, checked by `db/tests/acc_t1_access.sql` (`db/dev/run_sql_tests.sh acc_`).

## Going live

In this order, each with the owner's yes: the migrations → the secret `ACCESS_PASSCODE_KEY` set on the project's edge functions → deploy `access-api` (`verify_jwt` off, as the other tools) → merge the page.
