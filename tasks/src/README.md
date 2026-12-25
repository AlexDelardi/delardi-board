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
| `words.js` | the Russian for every English sentence of the page |
| `dates.js` | the boutique's day, dates as they are written, the groups by due date |
| `data.js` | the requests to `tasks-api` and the one snapshot the lists are drawn from |
| `lists.js`, `team.js`, `task.js` | My tasks, Done and the Archive · Team · one task: the form, the comment, Save |
| `css/` | the styles around the shared kit (`ui/kit.css`), a file per part; `build.py` holds their order (STYLES) |
| `template.html` | the shell the build fills |
| `build.py` | builds `../index.html`: `python3 build.py` |
| `api/index.ts` | `tasks-api`, the only route to the data; thin: a session gives a name, the database decides |
| `qa/mock.js`, `qa/lib.js`, `qa/test.js` | a stand-in for the API, what the checks share, and their runner: `node qa/test.js [parts]` (`ONLY=`, `SHOTS=`); a part is a file, and parts can run side by side |
| `qa/states.js`, `qa/shots.js` | every screen with the steps that lead to it, on fuller data, and pictures of them: `node qa/shots.js <folder> [states] [widths] [languages]` |

The rules live in the database: `db/migrations/archive/20261124_tsk_1_tasks.sql` and `20261218_tsk_w3_2_archive_handover.sql`, checked by the `db/tests/tsk_t*` files (`db/dev/run_sql_tests.sh tsk_`).

## Typing in the task panel

The comment box and the "Add a step" field are kept in the panel's state (memory only, never browser storage), so a redraw (a tick, a failed check, a Stay) puts the text, focus and caret back, and they count as unsaved typing for every way out (×, scrim, Escape, Back, another task, leaving the page, and Archive, which asks the unsaved question before its own). Save never sends a comment: with a comment or step still pending it saves the task, stays open on it (a new task takes its id, so a second Save makes no other task) and says "Comment not sent yet" / "Step not added yet". It also stays open when the form was changed while Save ran: the saved task becomes the clean baseline and the newer typing stays in the form, unsaved. Send clears only the text it sent: its place in the box is followed through every edit made while it is on its way (typing in front of it or after it keeps that typing), and if the sent text itself was edited or replaced meanwhile the box is kept exactly as it is; a failed Send keeps everything; cancelling either of Archive's two questions keeps every draft; Lock or another sign-in drops the text with the panel. While the panel is open the toast keeps off its fields: beside the panel where there is room (760 px and wider), else at the top over the panel's heading, which stays in place as the panel scrolls.

## The Archive

A section for managers (`#/archive`; without the manage right there is no tab, and the address goes to My tasks). Archived tasks are not in the snapshot: the section asks the service for them (`archived` → `tsk_archived`) each time it is opened. One list for both ribbons, the newest archive first, at most 200 with a line saying how many there are in all. A row shows the title, ribbon and scope, the owner, who archived it and when, and **Restore**.

Restore is the existing `archive` action with `on: false`. It asks nothing and has no undo bar (a "Neither" action in the design guideline: nothing is lost, and Archive puts the task straight back): the row leaves, "Restored." is said, and the task is back in the live lists. A row opens the task in the usual panel, read-only, with the line "This task is archived. Restore it to change it." and Restore. Someone without the manage right who opens an archived task from a list not yet refreshed reads only "This task is archived.", with no Restore. After a restore from an archive longer than the 200 shown, the list is fetched again quietly so a hidden task takes the freed place; a list asked for before a restore landed never brings the restored task back.

The suggestions inbox (drafts from emails and calls, fed by the Weekly Board) was removed in December 2026 with its service actions and database functions. The database still answers `inbox: false` and `inbox: 0` in the snapshot; the page reads neither.

## Going live

In this order, each with the owner's yes: the migration → deploy `tasks-api` (`verify_jwt` off, as the other tools) → merge the page → switch the rights on → `select tsk_carry_over('<name>')` once, which copies the Board's live topics into Backoffice → the Board off the hub and the switcher, and read-only.

The Board's own tables are not altered. Decided, done and parked topics stay there.

## Left for later

Repeating tasks; tasks created by other tools; ticket tags; notifications; the client's open tasks on the CRM card.
