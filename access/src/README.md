# Access

The tool where the holder of `can_manage_access` manages people, their rights and their passcodes, and reads the login log. It is not on the home page or in the Tools menu yet: it is opened by its address, `access/`, until the single sign-in knows who is looking.

Five screens:

| Screen | What |
|---|---|
| People | add a person, role, sales rep name, switch off or on, show or issue a passcode |
| Rights | the matrix: people across, the 25 rights down, a tap switches one at once (the seven sensitive ones, `can_manage_access`, `can_view_cost`, `can_export_crm`, `can_void_sales`, `can_edit_performance`, `can_view_manager_kpis`, `can_view_my_performance`, ask first; so does switching See Performance off for a person who has Edit Performance or Managers' KPIs, which go with it); the change history under it. On a narrow screen: one person at a time, as a list |
| Devices | the browsers remembered from earlier sign-ins: its number (#12, the one the pause notices name) and name (edited in the row), what the browser says, who first signed in on it, who used it, first seen, last used; Forget (asks first) |
| Notices | security notices, newest first, unread marked, a filter by kind (a pause of one device and a pause of one person's new devices are separate kinds), "Mark these as read"; opening a notice marks it read |
| Logins | who signed in to what (needs `can_view_logins`) |

Rules worth knowing:

- A person is switched off, never deleted: their name stays on tickets, tasks and notes. For the same reason a name cannot be changed after it is created.
- Switching off, and a new passcode, end that person's sessions at once.
- Switching off hands the person's open tasks over (open: not done and not archived). The page first asks how many they own and help on (`tasks_of`). With none, the question is the plain one. With tasks they own, the confirm also asks "Who takes their open tasks?": the active people with a Tasks right (shop floor or backoffice; not the person, not test logins), in the order of the People list, then "Leave unassigned". Nothing is chosen at first and "Switch off" stays disabled until a choice is made. The list of changes names the count and the new owner, and that the person stops being a helper. When a taker is chosen the page asks again with the taker and says how many of the tasks that person cannot see: those are left unassigned. A person who only helps on tasks gets the plain question with the helper line and no pick list. If the counts cannot be read, the error is shown and nothing is switched off.
- "Switch off" / "Switch on" and "Hand over open tasks" are disabled from the click until the whole flow has ended (the counts, the question, the call); Cancel and an error enable them again.
- The toast after a hand-over never says a count of 0 ("0 tasks moved to"): with nothing moved it says only what was left, and with nothing to say at all, "{name} has no open tasks left."
- Every switch-off goes through `switch_off` (one step in the database: tasks, then the person); switching on stays on `save_person`.
- A person who is already switched off and still has open tasks in their name gets a quiet "Hand over open tasks" button in their panel (asked for when the panel opens; no button when there is nothing, or when the question fails). It runs the same question under the title "Hand over {name}'s open tasks?" and calls `switch_off`, which for such a person only hands over what is left.
- Nobody removes their own access to the tool or switches themselves off. Access to the tool is never copied to a new person.
- Every change is written to `acc_log`, and so is every look at a passcode.
- "Sells" ("Продаёт", wave 5 slice 5.3b) is a tick in the person panel, in the look of a right, saved with the form (Save, or Add for a new person) and written to the history ("Sells: on" / "off"). It puts the person on the one list of sellers the till, the CRM and Performance pick from. While a person sells, their sales rep name (else their name) may not be the store's ("Shared (store)", "Unassigned"); and anyone's sales rep name may not be someone else's name or sales rep name, or a seller list spelling of someone else: the database refuses with "That sales rep name is the store's. A seller needs a name of their own." or "Someone else already has that sales rep name." (the page has the Russian).
- A person made without a passcode (the former sellers, added from the old seller list in slice 5.3a) shows "No passcode" on the card and in the panel. They cannot be switched on until a passcode is issued ("New passcode"): the database refuses with "Issue a passcode first."

## Service actions (`api/index.ts`)

Every action but `health` needs the session token and is asked in the session's name (`p_actor`); the database decides, and its refusals come back as 409 with its sentence (403 when access itself is gone).

| Action | Body | Database function | Answer |
|---|---|---|---|
| `tasks_of` | `person_id`, `take_id` (optional: who would take the tasks) | `acc_tasks_of` | `{ owns, helps }`, and with `take_id` also `cannot_see` |
| `switch_off` | `person_id`, `take_id` (optional; none: the tasks are left unassigned) | `acc_switch_off` | `{ person, moved, unassigned, helper_cleared }` |
| `devices` | none | `dev_list` | the list of devices |
| `device_rename` | `id` (whole number above 0), `name` (text up to 200 characters; empty or null clears it) | `dev_rename` | `{ ok: true }` |
| `device_forget` | `id` | `dev_forget` | `{ ok: true }` |
| `notices` | `kind` (optional, up to 60 characters), `limit` (optional number) | `ntc_list` | `{ unread, rows }` |
| `notices_read` | `ids` (optional list of up to 500 whole numbers; none means every unread notice) | `ntc_read` | `{ changed }` |

`can_view_email_suggestions` ("Suggestions inbox") opens nothing since the Tasks inbox was removed, so the page has no row for it: it is not in the matrix, the lists or the counts and cannot be switched here. The database and the service still know the key, the snapshot may still send it, and old history lines about it keep their words. `can_refund_sales` is no longer a right this tool manages; `can_edit_performance` is (it needs `can_view_performance`; the database says so). Since wave 4.1 so are `can_view_manager_kpis` ("Managers' KPIs": it needs `can_view_performance` too, and is never copied by "Start with the rights of") and `can_view_my_performance` ("My performance": it stands alone, and opens the Performance tool on its one tab).

## Passcodes

Sign-in everywhere checks a SHA-256 of the passcode, as before. A passcode issued here is generated by `access-api` (a word and four digits) and returned once to the access manager. A copy is stored encrypted with AES-256-GCM so it can be looked up later; the key is derived from the function secret `ACCESS_PASSCODE_KEY` (32 characters or more), which is not in the database. Passcodes set before the tool have no copy and cannot be shown. If the secret is missing, passcodes cannot be issued or shown and the page says so; everything else works. If the secret is changed, earlier copies can no longer be read and those people need a new passcode.

The page never keeps a passcode in its state: it lives in the dialog or the panel that shows it and goes with it.

One's own new passcode (slice 6.0, U1-4): issuing it ends the reader's own session, so the page treats it apart.

- The question before it says "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box." Someone else's keeps "they are signed out everywhere".
- The box that shows it has no ×; a tap on the scrim and Escape do nothing; focus starts on its one button, "I have noted it. Back to sign-in", and Tab and Shift+Tab stay in the box (the Copy button and that one). The page behind is inert. The button locks the page and hands over to the home page's sign-in, as before.
- The idle lock, a lock or a new sign-in in another tab, and the single sign-in's own idle check still take the box away, and the code with it (`dropAll`, passed to `kitHubAdopt` as `leaving`). While the box is open the page keeps the shared "server heard from this session" time fresh, so no "still here" call goes out for the ended session: its 401 would otherwise send the page to the sign-in before the code was noted.
- Scrolling now counts as activity for the idle lock, so a scroll while one's own new code is on show does not leave the page idle and set off a "still here" call for the ended session.
- New passcode is off from the press until the question and the call have ended. If the answer is lost (no connection, no answer in 20 s) or cannot be read, nothing is issued again: for one's own passcode a box says "The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps."; for someone else the error is shown and their card is read again.
- Someone else's passcode box is as before: ×, the scrim and Close close it.

## Files

| File | What |
|---|---|
| `app.js` | the page: language, People, the person panel, Rights, Logins, header, gate |
| `template.html` | the stylesheet around the shared kit (`ui/kit.css`) |
| `build.py` | builds `../index.html`: `python3 build.py` |
| `api/index.ts` | `access-api`, the only route to the data; a session gives a name, the database decides |
| `qa/mock.js`, `qa/test.js` | a stand-in for the API and the page's checks: `node qa/test.js` (`ONLY=`, `SHOTS=`) |
| `qa/api.test.cjs` | `access-api` itself, compiled and run in Node against a stand-in database: `node qa/api.test.cjs` |

The rules live in the database: `db/migrations/archive/20261125_acc_1_access.sql`, `20261125_acc_2_session.sql` and, for the hand-over of open tasks, `20261218_tsk_w3_2_archive_handover.sql`, checked by `db/tests/acc_t1_access.sql` (`db/dev/run_sql_tests.sh acc_`).

## Going live

In this order, each with the owner's yes: the migrations → the secret `ACCESS_PASSCODE_KEY` set on the project's edge functions → deploy `access-api` (`verify_jwt` off, as the other tools) → merge the page.
