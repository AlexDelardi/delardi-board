# Task tracker

The tool that takes over from the Weekly Board: tasks with an owner, a due date, a priority, a status, a checklist, comments, and tags for CRM clients and one catalogue piece.

Two ribbons, each with its scopes:

| Ribbon | Scopes | Right on the login |
|---|---|---|
| Shop floor | Operations · CRM · Brand · Aftersales · Sales | `can_use_floor_tasks` |
| Backoffice | Marketing · Retail · Operations · Company Steering | `can_use_backoffice_tasks` |

`can_manage_tasks` gives a task to someone else, archives, and sees the Archive. Without it a person creates tasks for themselves, and updates and comments on any task they can see. A sensitive task (Backoffice only) is seen with `can_view_sensitive`; a client's name on a tag with `can_view_crm`.

## Files

| File | What |
|---|---|
| `app.js` | the start: the state, the session and the lock, the header, the routes |
| `parts.js` | what every screen is built from: page head, frame, group head, list row, tag, facts, empty, loading and error lines, and the text twins for paper |
| `words.js` | the Russian for every English sentence of the page (`saving.js` and `fresh.js` bring their own) |
| `dates.js` | the boutique's day, dates as they are written, the groups by due date |
| `data.js` | the requests to `tasks-api` and the one snapshot the lists are drawn from |
| `saving.js` | every request that changes something: one at a time, its result, a lost answer, a field changed by two people |
| `redraw.js` | drawing the page again without taking anything from the person: focus, caret, scroll, an open dialog |
| `fresh.js` | asking for the lists again, "As of" and Refresh, the open task following what others change |
| `address.js` | the addresses, and the open task as a step in the history |
| `lists.js`, `team.js`, `task.js` | My tasks, Done and the Archive · Team · one task: where it stands, reading it, its form, the comments and the history, Save |
| `css/` | the styles around the shared kit (`ui/kit.css`), a file per part; `build.py` holds their order (STYLES) and the scripts' (MODULES) |
| `template.html` | the shell the build fills |
| `build.py` | builds `../index.html`: `python3 build.py` |
| `api/index.ts` | `tasks-api`, the only route to the data; thin: a session gives a name, the database decides |
| `qa/mock.js`, `qa/lib.js`, `qa/test.js` | a stand-in for the API, what the checks share, and their runner: `node qa/test.js [parts]` (`ONLY=`, `SHOTS=`); a part is a file (its list is in the runner), and parts can run side by side |
| `qa/states.js`, `qa/shots.js` | every screen with the steps that lead to it, on fuller data, and pictures of them: `node qa/shots.js <folder> [states] [widths] [languages]` |

The rules live in the database: `db/migrations/archive/20261124_tsk_1_tasks.sql` and `20261218_tsk_w3_2_archive_handover.sql`, checked by the `db/tests/tsk_t*` files (`db/dev/run_sql_tests.sh tsk_`).

## The open task

From 901 px it stands beside its list (480 px wide, 560 from 1101), with a scroll of its own; the list stays in use and shows which row is open. At 900 px and under it is a full view of its own over the page (`kitLayer`). One layout by width only: turning an iPad moves the same task, with what is typed in it, from one to the other, and waits while a question is open. The line with where the task stands, Edit and × stays in sight in both. In the full view that line shows the task's title, cut to one line, once the big title has gone under it (`headTitle`; in the form the title as saved). Closing it gives the focus back to its row. `#list` and `#task-panel` are drawn apart: a list drawn again leaves the open task alone.

Addresses: `#/my`, `#/team`, `#/done`, `#/archive`, and the open task on them, `#/my/<task id>` or `#/my/new`. Opening one from a list is one step in the history, so Back closes the task and not the tool. A link and a reload open it again.

It opens to be read: the title whole, tags, facts, links, notes, the checklist, and under them the comments, the history (in words: `histWords`), who added it and Archive. Three things work there at once, each sent alone: the status ("Done" is the same as the box of its row: `markDone` in `lists.js`), a tick, a new step. A step that was not taken stays on the list, marked "Not added yet", with Try again.

**Edit** puts the form in the place of the first frame; a new task starts as the form. Save and Cancel lead back to reading, with the new values or the old ones. Cancel asks nothing (guideline, "Unsaved typing"): it drops what was typed in the form, and a new task closes; a comment and a step being written stay in their boxes, and a step "Not added yet" stays on the list with its reason and Try again (`p.waits`). Only the form takes a step away. A missing title, half a date and a year outside 2020 to 2099 are said at their field and nothing is sent; an old date nobody touches is let be.

A sensitive task is not given to somebody who cannot see sensitive tasks, and does not name one under "With" either. The snapshot tells who can (`people[].sensitive`, only to those who can themselves; not there: not known). Choosing such an owner, or ticking Sensitive while one is the owner or under "With", opens a small window at once and the box goes back; are both wrong, it names both. "With" is typed, so it is asked about when the person leaves the box or presses Save (`withWrong`), and what stood there before comes back; a name that is nobody on the list cannot see the task either. Cancel and × ask nothing about it. The refusals of `tsk_save` are shown in the same window (`refusedPerson`). A task that stands that way already is asked about only when that name or the mark is changed.

What others do to the open task comes in with the next list: archived by somebody else, it says so and is only read (an open form with something typed stays: its fields can be read and copied, nothing in it can be changed, `formShut`; Restore, for a manager, opens it again); given to another person, a line says who has it now. When this person may not see it any more, it closes to them (`panelGone`): "You can no longer see this task.", nothing of it stays on the screen or in memory, and what they had typed stays as text to copy, only the words they changed. The lines that stay and the undo bar follow (`forget`): a refusal is then said without the task's name, and a line from before that names it goes with the next lists. When the right to clients' names is taken away, they go from the open task with the next lists as well (`panelRights`).

## Typing in the open task

Every box writes into the panel's state at that moment (`p.form`), and an answer changes state and boxes together. While a word is being put together or a list of choices is open in the open task, an answer waits (`calm` in `redraw.js`).

The comment box and the "Add a step" field are kept in the panel's state (memory only, never browser storage), so a redraw (a tick, a failed check, a Stay) puts the text, focus and caret back, and they count as unsaved typing for every way out (×, another task of the list, a tab, Escape, Back, leaving the page, and Archive, which asks the unsaved question before its own). Save never sends a comment: with a comment or step still pending it saves the task, puts the keyboard into that box and says "Comment not sent yet" / "Step not added yet". A new task takes its id and its own address, so a second Save makes no other task and Back leads to the list. The form stays open when it was changed while Save ran: the saved task becomes the clean baseline and the newer typing stays in the form, unsaved. The message then says "Earlier changes saved. Save again for the latest edits.", and the pinned line shows "Not saved yet" for as long as the form differs from what is on file. With a comment or a step pending the message names it; "Saved." alone is said only when nothing is left (`savedSay`). Send clears only the text it sent: its place in the box is followed through every edit made while it is on its way (typing in front of it or after it keeps that typing), and if the sent text itself was edited or replaced meanwhile the box is kept exactly as it is; a failed Send keeps everything; cancelling either of Archive's two questions keeps every draft, and what is typed while Archive is on its way keeps the task open, archived, with Restore; Lock or another sign-in drops the text with the panel, and the next sign-in of the same person says so. The toast keeps off the fields: beside the open task it stands over the list, in the full view at the foot, above the undo bar and clear of the pinned line.

## Saving

Every request that changes something goes through `saveRun()`: one after the other, never two at once, and its result is always told, in the open task or, when that is gone, in a line at the foot of the page. A reason stays until it is closed. A way out of a task whose save is on its way waits for the answer.

Save reads the task first and sends only the fields this person changed, so what somebody else saved meanwhile stays. Three forms are compared (`rebase`, `meet`): as the task was opened, as the form stands, as it is on file; an answer that lands while a Save waits for its turn moves the first two together (`follow`). A field both have changed is asked about ("Theirs" / "Yours"); after the answer the task is read again, and a field that has moved again is asked about again. When no answer came, the page asks the service whether the change is on file; if that fails too, the next press looks before it sends, so nothing is stored twice. Going away instead (Cancel of a new task, ×, any way out with Leave) reads the lists again (`leftUnsure`): a new task that is on file stands there and "Task added." is said; when the lists do not come either, one line says that it may have been saved.

An answer counts only when it is the service's own (`itsOwn` in `data.js`): any other 200, as the sign-in page of a public Wi-Fi sends it, is "The server did not answer."

### Late, lost, changed meanwhile

Checked in `qa/late.js` and `qa/saves.js`; Done, Undo and Reopen also in `qa/lists.js`, a dragged card in `qa/fresh.js`.

| Request | Late answer, or something pressed meanwhile | Lost answer | Somebody else changed the task meanwhile |
|---|---|---|---|
| Save in the form | waits its turn; typing goes on and stays unsaved | read; not known: the next Save, or a Refresh, finds it | only my fields go; the same field: asked, and read again after the answer |
| New task | the same | found by who added it, what it holds, and that it was not there before | found all the same: what its history says was changed since may differ |
| New step in reading | the next one goes after it | found by its words, also after Refresh | their steps stay |
| Status in reading | the last press stands; a "Done" before it shows no bar and no tick | read; a second press does no harm | the press counts: it is a decision about now |
| Done (row or open task) | the row is held, a second tap is the same press | the same | the same |
| Undo, Reopen | the task is read first | the same | the status its history names comes back; moved on since: left as it is, and Undo says so |
| Tick | stays as it was put | the same | step taken away: said, and the list follows |
| Comment | the text stays in the box until it lands | looked for among the comments; Send again, or a Refresh, finds it | nothing to clash |
| Archive | typing meanwhile keeps the task open, with Restore | read | the same |
| Restore | a second tap does nothing | read | the same |
| Card moved | the list waits while a card is dragged | read | the last move stands |
| Any of them | a way out waits for the answer | "It may have been saved" is said | refused, not there or archived: said, and the lists are asked for again |

What the page cannot close, as only the service could: `tsk_save` takes the checklist as a whole, so a step that somebody adds after the page has read the task and before its Save arrives is taken away by a Save that changes steps. That gap lasts as long as the answer of the reading takes: a fraction of a second as a rule, some seconds on a slow line, never more than the 20 seconds after which the page gives up. And a request that reaches the service only after the page has given up on it and looked (20 seconds and more) can store a new task, step or comment a second time.

## Fresh lists

After midnight in Tashkent the lists and the open task are drawn again. The snapshot is asked for at the start, on a tab, on coming back to the page, by Refresh, and quietly every four minutes while somebody is using the page (the service counts every request as use, so an iPad left alone must stay quiet to end its session). The lists stay while a new one is on its way and when it fails; "As of" is the time they were read. An open task takes over what others changed where nothing was typed. One that the new lists do not hold is asked for by itself: archived, finished long ago, or not for this person any more. A refusal that says the lists are old asks for them again.

## Done, Undo, Reopen

The box at the left of a row marks its task done, and so does "Done" in the open task; the kit's bar offers Undo for 15 seconds, which gives back the status it had. "Done" chosen in the form and saved offers the same bar (`doneBar`); with other fields saved in the same press the button is "Undo Done": they stay, only the status comes back. The row is held where it was, ticked, until the bar is gone (`held` in `lists.js`), so nothing moves under a finger and a double tap finishes one task; a press on the ticked box takes it back too. A second task takes the bar over and the first stays done. The bar and the tick say what is so (`heldStill`): they go when the task gets another status, is archived or leaves the lists. Of several statuses pressed before the first is answered the last one counts (`press`), and its row stays in its place meanwhile. Another screen, ribbon or filter holds nothing; the bar goes along. For half a second after rows have moved, a press on a box, Reopen or Restore does nothing: it was meant for the row that has gone.

Reopen (Done) puts back the status the task's history names before "done", "To do" when it names none. It has no Undo: the day the task was finished would not come back. Done shows 30 tasks, then "Show more".

## Team

A column for each scope while no task is open and the frame is at least 1010 px wide inside (a window of 1100); else one list by scope (`css/team.css`, by the width of the frame). With a filter the list leaves out the scopes with nothing in them; the columns stay, as places to drop a card on. The Owner filter also has "Nobody" and, apart, the owners of open tasks who are no longer among the people of the ribbon.

## Paper

Printing leaves out the bar, the tabs and the buttons. An open task is printed alone and whole, its boxes as text; without one the list is printed, on Team with the filters that are set in words.

## The Archive

A section for managers (`#/archive`; without the manage right there is no tab, and the address goes to My tasks). Archived tasks are not in the snapshot: the section asks the service for them (`archived` → `tsk_archived`) each time it is opened. One list for both ribbons, the newest archive first, at most 200 with a line saying how many there are in all. A row shows the title, ribbon and scope, the owner, who archived it and when, and **Restore**.

Restore is the existing `archive` action with `on: false`. It asks nothing and has no undo bar (a "Neither" action in the design guideline: nothing is lost, and Archive puts the task straight back): the row leaves, "Restored." is said, and the task is back in the live lists. A row opens the task in the usual panel, read-only, with the line "This task is archived. Restore it to change it." and Restore. Someone without the manage right who opens an archived task from a list not yet refreshed reads only "This task is archived.", with no Restore. After a restore from an archive longer than the 200 shown, the list is fetched again quietly so a hidden task takes the freed place; a list asked for before a restore landed never brings the restored task back.

The suggestions inbox (drafts from emails and calls, fed by the Weekly Board) was removed in December 2026 with its service actions and database functions. The database still answers `inbox: false` and `inbox: 0` in the snapshot; the page reads neither.

## Going live

In this order, each with the owner's yes: the migration → deploy `tasks-api` (`verify_jwt` off, as the other tools) → merge the page → switch the rights on → `select tsk_carry_over('<name>')` once, which copies the Board's live topics into Backoffice → the Board off the hub and the switcher, and read-only.

The Board's own tables are not altered. Decided, done and parked topics stay there.

## Left for later

Repeating tasks; tasks created by other tools; ticket tags; notifications; the client's open tasks on the CRM card.
