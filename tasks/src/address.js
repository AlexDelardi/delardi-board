/* Delardi Task tracker — address.js
   #/my  #/team  #/done  #/archive (managers), and the task that is open on it: #/my/<task id>, or #/my/new.
   Opening a task from its list is one step in the history, so Back closes the task first; another task takes the place of the one
   that is open. Closing goes that step back, so no step is left behind that would open it again. A task opened straight by its
   address (a link, a reload of one) has no list before it: closing it puts the list's address in its place, and stays in the tool.
   Forward, a reload and "Back to task" from another tool open the task again. */
const ROUTES = { my: renderMy, team: renderTeam, done: renderDone, archive: renderArchive };
function route() {
  const m = /^#\/([a-z]+)(?:\/([^/?#]+))?/.exec(location.hash || ""), known = !!m && Object.prototype.hasOwnProperty.call(ROUTES, m[1]);
  return { name: known ? m[1] : "my", id: known && m[2] ? m[2] : null };
}
const listAddr = () => "#/" + route().name;
const taskAddr = (p) => listAddr() + "/" + (p.id || "new");
/* A step's own mark (history.state.tsk): 1 when the step before it is this task's list. The step the kit adds while something is
   typed (kitUnsavedBack, "guard") stands over the task's and takes its mark, so it outlives a reload. */
let under = 0;
const marked = (state, tsk) => kitBackState(Object.assign({}, state, { tsk }), kitBackHere(), 0);
function addrPush(a, tsk) { under = tsk; try { history.pushState(kitBackState({ tsk }, kitBackHere(), 1), "", a); } catch (e) { /* the address stays as it is */ } }
function addrPut(a, tsk) { under = tsk; try { history.replaceState(marked(history.state, tsk), "", a); } catch (e) { /* the address stays as it is */ } }
const onGuard = () => !!(history.state && history.state.kitUnsavedGuard);
function markGuard() { if (onGuard() && history.state.tsk === undefined && route().id) addrPut(location.hash, under); }
function markLater() { setTimeout(markGuard, 0); }

// Steps back in the history take a moment. What comes next (another task, a tab) waits for them: await moving.
// The addresses passed on the way are nobody's wish: they open nothing.
let moving = Promise.resolve(), stepping = false;
function stepBack(there) {
  stepping = true;
  return moving = new Promise((done) => {
    const end = () => { window.removeEventListener("popstate", look); clearTimeout(limit); stepping = false; done(); };
    const look = () => { if (there()) setTimeout(end, 0); };
    const limit = setTimeout(end, 1000);
    window.addEventListener("popstate", look);
    history.back();
  });
}
// The task is closed: its address goes. The kit goes on by itself over a guard with nothing typed any more, down to the list.
function addrClose() {
  if (!route().id) return;
  const list = listAddr();
  if ((history.state && history.state.tsk !== undefined ? history.state.tsk : under) === 1) {
    stepBack(() => !route().id).then(() => { if (S.panel || S.locked) return; if (route().id) addrPut(listAddr(), 0); if (route().name !== drawnScreen) arrive(); });
    return;
  }
  if (!onGuard()) { addrPut(list, 0); return; }
  // a guard over a task that was opened by its address: under it is the way out of the tool, so the kit is kept from going on
  unsavedBack.off();
  stepBack(() => !onGuard()).then(() => { if (!S.panel) addrPut(list, 0); unsavedStart(); });
}
// A new task is on file and stays open: its address gets the task's name. A guard that is left over from the typing goes first, or the
// step under it would open an empty form when Back passes it.
function addrNamed(p) {
  const put = () => { if (S.panel === p && route().id === "new") addrPut(taskAddr(p), under); };
  if (route().id !== "new") return;
  if (!onGuard()) { put(); return; }
  unsavedBack.off();
  stepBack(() => !onGuard()).then(() => { put(); unsavedStart(); });
}
let unsavedBack = null;
function unsavedStart() { unsavedBack = kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping }); }

/* ------------------------------------------------------- opening, closing */
async function openTask(id) {
  await moving;
  const p = S.panel, want = id || "new";
  if (p && !p.gone && !(p.err && !p.task) && (p.id || "new") === want) { if (!id) { const n = $("#t-title"); if (n) n.focus(); } return; }      // it is open
  if (p) {
    if (!(await mayLeave())) return;
    S.panel = null; leftUnsure(p);
    if (onGuard()) addrClose();
    await moving;
  }
  const a = listAddr() + "/" + want;
  if (!route().id) addrPush(a, 1); else if (location.hash !== a) addrPut(a, under);
  panelOpen(id);
}
// Closed by the person: what is typed is asked about, what is on its way is waited for. force: the answer is known already.
async function closePanel(force) {
  const p = S.panel;
  if (!p || (!force && !(await mayLeave())) || S.panel !== p) return;
  dropPanel();
}
// Away with the open task, and with its address, unless the page is on its way to another one (away).
function dropPanel(away) {
  const p = S.panel, back = panelAway(p);
  S.panel = null;
  if (!away) addrClose();
  if (S.locked) return;
  renderAll();
  if (back && !away) focusRow(p);
  leftUnsure(p);
}

// The list alone. After "Leave" the task is gone already (dropTyping, saving.js), its address is not.
function toList() { if (S.panel) { dropPanel(); return; } addrClose(); renderAll(); }

/* --------------------------------------- the address says where to go
   at the start, after a tab, a link, Back and Forward. */
function arrive() {
  const r = route(), have = S.panel ? S.panel.id || "new" : null;
  under = history.state && history.state.tsk === 1 ? 1 : 0;
  if (!r.id && location.hash !== listAddr()) addrPut(listAddr(), under);       // no address, or none of this tool: My tasks, and it says so
  if (r.name === "archive" && drawnScreen !== "archive") S.archive = null;
  if (r.id !== have) { if (r.id) panelOpen(r.id === "new" ? null : r.id); else dropPanel(true); }
  if (r.name !== drawnScreen && S.doc) loadTasks(); else renderAll();         // the lists are asked for again on every tab (fresh.js)
}
window.addEventListener("hashchange", () => {
  if (S.locked || stepping) return;
  const p = S.panel, to = location.hash;
  if (!p || to === taskAddr(p) || (!panelDirty() && !p.running)) { arrive(); return; }
  if (kitUnsavedAsking()) return;                  // Back, held by the kit: its question decides
  // Back while a save runs, or an address typed by hand: the task's own goes back at once, and the way out is taken again once it may be
  const list = listAddr(), name = drawnScreen, mine = "#/" + name + "/" + (p.id || "new"), closes = to === "#/" + name;
  addrPush(mine, closes ? 1 : 0);
  leaveThen(() => { if (closes) toList(); else if (location.hash === to) arrive(); else location.hash = to; });
});

/* --------------------------------------------- the filters of Team
   They stay for this tab: after a reload the list is as it was left. A lock forgets them, and they are never another person's. */
const FILTERS_KEY = "tasks_filters";
const noFilters = () => ({ owner: "", status: "open", high: false, q: "" });
function filtersKeep() { const f = S.filters, any = JSON.stringify(f) !== JSON.stringify(noFilters()); sstore(FILTERS_KEY, any ? JSON.stringify({ who: S.name, f }) : null); }
function filtersBack() {
  let k = null;
  try { k = JSON.parse(sstore(FILTERS_KEY) || "null"); } catch (e) { /* none */ }
  if (!k || k.who !== S.name || !k.f) { sstore(FILTERS_KEY, null); return; }
  S.filters = { owner: ownerKnown(k.f.owner) ? k.f.owner : "", status: ["open", "todo", "in_progress", "waiting"].includes(k.f.status) ? k.f.status : "open", high: k.f.high === true, q: String(k.f.q || "").slice(0, 200) };
}
