/* Delardi Task tracker — lists.js
   The rows of a task and the lists they stand in: My tasks, Done, and the Archive of a manager. */
Object.assign(RU, {
  "Done: {t}": "Готово: {t}", "Undone.": "Отменено.", "Steps: {done} of {all}": "Шаги: {done} из {all}",
  "Undo Done": "Вернуть из готовых", "Show more": "Показать ещё", "{n} of {all}": "{n} из {all}",
  "The task is not done any more. Nothing was changed.": "Задача уже не «Готово». Ничего не изменено.",
});
/* --------------------------------------------------------------- done, and back
   A press on the box of a row marks its task done, and a bar offers Undo for 15 seconds (ui/undo.js): the status it had comes back.
   The row is held in its place, ticked, until the bar is gone, so nothing moves under a finger and a double tap finishes one task.
   A second task takes the bar over; the first stays done. The bar and the tick say what is so: when the task has become something else
   (another status, archived) they go. Reopen (Done) puts back the status the task's history names, asks nothing
   and has no Undo (the day it was finished would not come back); its row is held for as long as the page says so. */
const held = new Map();            // task id → { t: the task as it stood when it was pressed, busy, at: when, until: shown at least so long, off: another status was pressed since }
let heldIn = "";                   // the list they stand in (its screen and what chooses its rows): another list holds nothing
let rowsWere = null, movedAt = -1e6;           // the rows of that list, and when others came to stand in their places
let holdClock = null, barFor = null, barKeys = false, barHigh = 0;          // the bar: whose task it is about, is the keyboard on it, its height
const TAP_MS = 500;                // a second tap within this time belongs to the first
function inList(name) { if (name !== heldIn) { held.clear(); heldIn = name; rowsWere = null; movedAt = -1e6; } }
// The tasks a list is made of, one that is held as it stood; and the rows as they are drawn, in their order.
const listed = (name) => { inList(name); return tasksHere().map((t) => (held.has(t.task_id) ? held.get(t.task_id).t : t)); };
function standing(list) {
  const now = list.map((t) => t.task_id).join();
  if (rowsWere !== null && now !== rowsWere) movedAt = performance.now();
  rowsWere = now;
  return list;
}
const justMoved = () => performance.now() - movedAt < TAP_MS;       // the second tap was meant for the row that has gone
let boxTap = { id: null, at: 0 };
// The second tap on the box of one row belongs to the first, whatever the first has done: ticked it, or taken the tick back.
function sameTap(id) {
  const at = performance.now(), same = boxTap.id === id && at - boxTap.at < TAP_MS;
  if (!same) boxTap = { id, at };
  return same;
}
const heldOn = (id) => { const h = held.get(id); return !!h && !h.off; };          // the row shows what its own button has done
const openOf = (list) => list.filter((t) => !heldOn(t.task_id)).length;
const rowNode = (id) => $('#list li[data-id="' + CSS.escape(id) + '"]');
function hold(t) {
  held.set(t.task_id, { t: Object.assign({}, t), busy: true, at: performance.now(), until: 0 });
  renderAll();
  clearInterval(holdClock);
  holdClock = setInterval(holdLook, 200);
}
/* Several statuses pressed for one task before the first is answered: they go one after the other, and the last one stands. The ones
   before it have nothing to say any more: no bar, no tick. The open task shows the last one at once (setting), and a held row stays in
   its place and shows what was pressed last, until that is answered.
   → last(): is it still the last one? last.over(): it is answered; keep: the row stays held */
let presses = 0;
const pressed = new Map();         // task id → the number of the status pressed last
function press(id, status) {
  const n = ++presses, h = held.get(id), p = S.panel && S.panel.task && S.panel.id === id ? S.panel : null, last = () => pressed.get(id) === n;
  pressed.set(id, n);
  if (h) { h.off = (status === "done") === (h.t.status === "done"); h.busy = true; }
  if (p) { p.setting = status; renderPanel(); }
  last.over = (keep) => { if (!last()) return; if (p) p.setting = null; if (!keep) held.delete(id); };
  return last;
}
// The form is saved with another status: it goes by itself (saveTask), and what was pressed before it says no more. → last(), as press
function pressOver(p) { const n = ++presses, id = p.id; pressed.set(id, n); held.delete(id); p.setting = null; return () => pressed.get(id) === n; }
// The bar and the held rows speak of a task as their button has left it. It has moved on, is archived, or is not in the lists any more: they go.
function heldStill() {
  const now = (id) => S.doc.tasks.find((t) => t.task_id === id), bar = barFor && now(barFor);
  for (const [id, h] of held) { const t = now(id); if (!h.busy && (!t || (t.status === "done") === (h.t.status === "done"))) held.delete(id); }
  if (barFor && !(bar && bar.status === "done") && !$(".kit-undo-btn:disabled")) { kitUndoClear(); barFor = null; }          // off: Undo is on its way, and says itself how it went
}
// Is the bar still up, or something on its way? Else the held rows go.
function holdLook() {
  const bar = $(".kit-undo"), high = bar ? bar.offsetHeight : 0;
  if (high !== barHigh) { barHigh = high; document.documentElement.style.setProperty("--undo-h", high + "px"); toastPlace(); }       // the messages stand above it
  if (bar) barKeys = bar.contains(document.activeElement);
  if (!S.locked && (bar || [...held.values()].some((h) => h.busy || h.until > Date.now()))) return;
  clearInterval(holdClock);
  // the keyboard goes on to the next row that stays
  const a = document.activeElement, li = a && a.closest("#list .task") || (barKeys && barFor && rowNode(barFor)), rows = [...document.querySelectorAll("#list .task")], i = rows.indexOf(li);
  const stays = (n) => !held.has(n.getAttribute("data-id")), next = i < 0 || stays(li) ? null : rows.slice(i).find(stays) || rows.slice(0, i).reverse().find(stays);
  const lost = i >= 0 && !stays(li), any = held.size > 0;
  held.clear(); barFor = null; barKeys = false;
  if (S.locked || !any) return;
  renderAll();
  if (lost) { const n = (next && rowNode(next.getAttribute("data-id")) || document).querySelector(next ? ".quick" : "#list h1.title"); if (n) n.focus({ preventScroll: true }); }
}
const notTaken = (t, last) => (e) => { last.over(); tellStay(t.task_id, t.title, e); renderAll(); renderPanel(); };
const rest = (id, ms) => { const h = held.get(id); if (h) { h.busy = false; h.until = Date.now() + ms; } };
const settled = (t, r, ms) => { rest(t.task_id, ms); putTask(r); };
// The row of a task that was done from the open task is held where it stands in the list beside or behind it.
const holdRow = (t) => { if (rowNode(t.task_id) && route().name !== "done") hold(t); };
// The bar once "Done" is on file. was: the task with the status it had; more: the form has saved other fields with it, which stay, so the
// button says that it takes back "Done" alone.
function doneBar(was, r, more) {
  barFor = r.task_id;
  toastOff("Still saving…");                       // a way out that waited for it: the bar is the answer
  const name = r.title.length > 44 ? r.title.slice(0, 43).trimEnd() + "…" : r.title;
  const bar = kitUndo({ text: tr("Done: {t}", { t: name }), lang: LANG, undo: () => takeBack(was) });
  if (more) bar.el.querySelector(".kit-undo-btn").textContent = tr("Undo Done");
  clearInterval(holdClock); holdClock = setInterval(holdLook, 200); holdLook();
}
// One way for both: a press on the box of its row, and "Done" in the open task (p).
function markDone(t, p) {
  const id = t.task_id, h = held.get(id), was = h ? h.t : t;          // as it stood before the first of several presses
  if (!p && sameTap(id)) return;
  if (heldOn(id) && !p) { if (!h.busy && performance.now() - h.at > TAP_MS) takeBack(was).then(() => toast(tr("Undone.")), (e) => { if (e) toast(e.message); }); return; }
  if (!p && !h && justMoved()) return;
  const last = press(id, "done");
  if (p) holdRow(was); else hold(was);
  saveRun({ panel: p, send: () => api("save", { task: { task_id: id, status: "done" } }), look: lookAt(id, (x) => x.status === "done"),
    failed: notTaken(t, last),
    took: (r) => {
      const stands = last();
      last.over(true);
      if (!stands) { putTask(r); renderAll(); return; }
      settled(was, r, 0); doneBar(was, r);
      renderAll();
      if (p && p.hist) panelAgain(p);
    } });
}
// The task gets back the status it had before "done", as its history names it: the list the press was made in may have been old. Not
// done any more: somebody has moved it on since, and it stays as it is (moved: called then).
const undone = (id, before, moved) => async () => { const x = await readFirst(api("task", { task_id: id })); if (x.status === "done") return api("save", { task: { task_id: id, status: statusBefore(x, before) } }); if (moved) moved(); return x; };
// Undo. → a promise: kept when it was taken back; broken with the sentence to say when there was nothing to take back, and with nothing
// when it failed (that is told here). After a lock nobody hears of it.
function takeBack(t) {
  const id = t.task_id, h = held.get(id), keys = barKeys || ($(".kit-undo") || document.head).contains(document.activeElement);
  let nothing = false;
  const last = press(id, t.status === "done" ? "todo" : t.status);
  if (h) h.at = performance.now();
  return new Promise((over, not) => saveRun({ send: undone(id, t.status, () => { nothing = true; }), look: lookAt(id, (x) => x.status !== "done"),
    took: (r) => {
      last.over(); putTask(r); renderAll();
      const box = rowNode(id) && rowNode(id).querySelector(".quick");
      if (keys && box) box.focus({ preventScroll: true });
      if (barFor === id) barFor = null;                                             // what the bar says now is no longer about a task that is done
      if (nothing) not(new Error(tr("The task is not done any more. Nothing was changed."))); else over();
    },
    failed: (e) => { last.over(); kitUndoClear(); tellStay(id, t.title, e); renderAll(); renderPanel(); not(); } }));
}
// The status a finished task had before: the last one its history names before "done". None named (never moved, or it came from the
// Board): the one the page knows, else To do.
function statusBefore(t, known) {
  let done = false;
  for (const h of t.history || []) for (const c of (h.what && Array.isArray(h.what.changed) ? h.what.changed : [])) {
    const s = String(c).startsWith("status:") ? String(c).slice(7) : null;
    if (s === "done") done = true; else if (s && done) return s;
  }
  return known && known !== "done" ? known : "todo";
}
function reopen(t) {
  const id = t.task_id;
  if (heldOn(id) || justMoved()) return;
  const last = press(id, "todo");
  hold(t);
  saveRun({ look: lookAt(id, (x) => x.status !== "done"), failed: notTaken(t, last), send: undone(id),
    took: (r) => { const stands = last(); last.over(true); if (stands) settled(t, r, 3000); else putTask(r); toast(tr("Reopened.")); renderAll(); } });
}

/* --------------------------------------------------------------- task rows */
// The words under a title: where it stands, whose it is, its clients and its piece
const subLine = (parts) => el("span", { class: "sub" }, parts.flat().filter(Boolean).flatMap((x, i) => (i ? ["\u00a0· ", x] : [x])));
function clientWords(t) {
  const cs = t.clients || [];
  if (cs.length && (!me().crm || cs.every((c) => !c.name))) return cs.length === 1 ? tr("Client attached") : tr("{n} clients attached", { n: cs.length });
  return cs.map((c) => c.name || c.client_id);
}
function taskRow(t, opts) {
  const o = opts || {}, id = t.task_id, h = heldOn(id), done = t.status === "done", struck = done !== h;
  const g = done ? null : dueGroup(t.due_on), steps = t.checklist || [];
  const meta = [
    subLine([o.scope === false ? null : scopeName(t.scope_id), o.owner === false ? null : el("span", { class: "who", text: (t.owner || tr("Nobody")) + (t.helper ? " + " + t.helper : "") }), clientWords(t), t.piece_ref ? el("span", { class: "ref", text: t.piece_ref }) : null]),
    t.priority === "high" && !done ? chip(tr("High"), "act") : null,
    !done && t.status !== "todo" ? chip(statusName(t.status), "info") : null,
    t.sensitive ? chip(tr("Sensitive"), "info") : null,
    steps.length ? el("span", { class: "meta-bit", text: tr("Steps: {done} of {all}", { done: steps.filter((c) => c.done).length, all: steps.length }) }) : null,
    t.comments ? el("span", { class: "meta-bit", text: pl(t.comments, "comment") }) : null,
  ];
  const what = tr(done ? "Reopen" : "Mark done"), label = what + ": " + t.title;
  const box = done ? null : el("button", { type: "button", class: "tick quick", role: "checkbox", "aria-checked": h ? "true" : "false", "aria-label": label, title: what, onclick: () => markDone(t) }, el("span", { class: "tick-box" }));
  const back = done ? el("button", { type: "button", class: "btn quick", "aria-label": label, "aria-disabled": h ? "true" : null, onclick: () => reopen(t), text: what }) : null;
  return listRow({ id, cls: [struck ? "is-done" : "", g === "overdue" ? "is-late" : ""].filter(Boolean).join(" "), label: t.title, title: t.title, meta, before: box, after: back, current: isOpen(id), open: () => openTask(id),
    end: done ? tr("done {d}", { d: fmtDate(t.done_at) }) : t.due_on ? el("span", { class: "due" + (g === "overdue" ? " late" : ""), text: tr("due {d}", { d: dayLabel(t.due_on).replace(/ /g, "\u00a0") }) }) : null });
}
const isOpen = (id) => !!S.panel && S.panel.id === id;
const byDue = (a, b) => (a.due_on || "9999").localeCompare(b.due_on || "9999") || (a.priority === "high" ? 0 : 1) - (b.priority === "high" ? 0 : 1) || a.created_at.localeCompare(b.created_at);
function newTaskButton() {
  return el("button", { type: "button", class: "btn primary", id: "new-task", onclick: () => openTask(null), text: tr("New task") });
}
// A screen is a frame. Its head: the title with how old the list is, the ribbon (the Archive is one list for both), a button.
const listScreen = (id, title, tools) => el("section", { class: "screen frame", id }, pageHead({ title, meta: freshBox(), tools }));

/* ----------------------------------------------------------------- screens */
function renderMy(main) {
  const sec = listScreen("screen-my", tr("My tasks"), [ribbonSwitch(), newTaskButton()]);
  main.append(sec);
  if (pending(sec)) return;
  const mine = standing(listed("my " + S.ribbon).filter((t) => t.status !== "done" && (t.owner === S.name || t.helper === S.name)).sort(byDue));
  if (!mine.length) { sec.append(emptyBox("my-empty", tr("Nothing here. Enjoy it, or add a task."))); return; }
  for (const [key, label] of [["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["later", "Later"], ["none", "No date"]]) {
    const list = mine.filter((t) => dueGroup(t.due_on) === key);
    if (!list.length) continue;
    sec.append(groupHead(tr(label), openOf(list), { key, late: key === "overdue" }),
      el("ul", { class: "tasks", "data-group": key }, list.map((t) => taskRow(t, { owner: t.owner !== S.name }))));
  }
}
const DONE_STEP = 30;
let doneShown = DONE_STEP;         // how many of the finished tasks are shown; Done opened again starts afresh
function renderDone(main) {
  const sec = listScreen("screen-done", tr("Done"), ribbonSwitch()), name = "done " + S.ribbon;
  main.append(sec);
  if (pending(sec)) return;
  if (name !== heldIn) doneShown = DONE_STEP;
  const all = listed(name).filter((t) => t.status === "done").sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)));
  if (!all.length) { sec.append(emptyBox("done-empty", tr("No finished tasks in the last 60 days."))); return; }
  const list = standing(all.slice(0, doneShown));
  sec.append(el("p", { class: "small list-note", text: tr("Finished tasks stay here for 60 days.") }));
  sec.append(el("ul", { class: "tasks" }, list.map((t) => taskRow(t))));
  if (all.length > list.length) sec.append(el("div", { class: "list-more" }, el("button", { type: "button", class: "btn", id: "done-more", onclick: () => {
    doneShown += DONE_STEP; renderAll();
    const first = document.querySelectorAll("#screen-done .task-open")[list.length];          // the keyboard goes on where the list went on
    if (first) first.focus({ preventScroll: true });
  }, text: tr("Show more") }), el("span", { class: "small", id: "done-count", text: tr("{n} of {all}", { n: list.length, all: all.length }) })));
}
// What a screen shows while the tasks are loading or could not be loaded. → true when it should stop there.
function pending(sec) {
  if (S.err) {
    sec.append(errorBox("doc-err", said(S.err), () => loadTasks()));
    return true;
  }
  if (!S.doc) { sec.append(loadingBox("doc-loading", tr("Loading the tasks…"))); return true; }
  const old = staleErr(); if (old) sec.append(old);
  return false;
}

/* ----------------------------------------------------------------- archive
   Managers only. Archived tasks are not in the snapshot: the list is asked for each time the section is opened, both
   ribbons in one list, the newest archive first (at most 200, with the total). Restore needs no confirm: it loses
   nothing, and Archive puts the task straight back. */
const restoring = new Set();          // task ids with a Restore on its way: a second tap does nothing
// Tasks restored here, with when each restore landed. A list asked for before that moment may still hold the task (the
// answers can come back in either order), so it is left out of such a list; a list asked for later is believed.
const restored = new Map();
let archiveAsk = 0;                    // the latest request for the list: an older answer is dropped
// quiet: the list on the screen stays while a fresh one is fetched (after a restore from a list longer than what is shown).
async function loadArchive(quiet) {
  const ask = ++archiveAsk, started = performance.now();
  if (!quiet || !S.archive) S.archive = { list: null, total: 0, err: null };
  const st = S.archive;
  try {
    const r = await api("archived");
    if (S.archive !== st || ask !== archiveAsk) return;
    const all = r.tasks || [], list = all.filter((t) => !(restored.get(t.task_id) > started));
    for (const [id, at] of restored) if (at <= started) restored.delete(id);
    st.list = list; st.total = Math.max((Number(r.total) || 0) - (all.length - list.length), list.length); st.err = null;
  } catch (e) {
    if (S.archive !== st || ask !== archiveAsk) return;
    if (!quiet || !st.list) st.err = e.say;          // a quiet refetch that fails leaves the list as it is
    else return;
  }
  if (S.locked || route().name !== "archive") return;
  renderAll();
}
// After a row has left the list: the Restore of the row now in its place, else of the last row, else the heading.
function focusArchive(i) {
  const btns = document.querySelectorAll("#screen-archive .restore");
  const n = btns[Math.min(i, btns.length - 1)] || $("#screen-archive h1.title");
  if (n) n.focus();
}
function restoreTask(id, btn, title) {
  if (restoring.has(id)) return;
  restoring.add(id);
  if (btn) btn.disabled = true;
  saveRun({ send: () => api("archive", { task_id: id, on: false }), look: lookAt(id, (t) => !t.archived), took: (r) => { restoring.delete(id); restoreTook(id, r); },
    failed: (e) => {
      restoring.delete(id);
      tellStay(id, title, e);
      if (btn && btn.isConnected) { btn.disabled = false; btn.focus(); }
      else if (route().name === "archive") renderAll();
      if (S.panel && S.panel.id === id) renderPanel();
    } });
}
function restoreTook(id, r) {
  restored.set(id, performance.now());
  putTask(r);
  const st = S.archive, i = st && st.list ? st.list.findIndex((x) => x.task_id === id) : -1;
  const more = !!(st && st.list && st.total > st.list.length);          // the archive holds more than is shown
  if (i >= 0) { st.list.splice(i, 1); st.total = Math.max(st.total - 1, st.list.length); }
  toast(tr("Restored."));
  const stays = S.panel && S.panel.id === id && panelDirty();           // typed before it was archived: it can be saved now
  if (S.panel && S.panel.id === id && !stays) dropPanel(); else renderAll();
  if (stays) return;
  if (route().name === "archive") {
    focusArchive(Math.max(i, 0));
    if (more) loadArchive(true);                   // a hidden task takes the freed place, and the line says what is true
  } else if (!S.panel) {
    focusRow({ id });                              // restored from the panel over a live list
  }
}
function archiveRow(t) {
  const owner = t.owner || tr("Nobody"), dated = !!(t.archived_by && t.archived_at);
  // The date keeps to one line ("9 Dec 2026" never breaks after the 9): the words around it are the translation's.
  const parts = dated ? tr("Archived by {who}, {when}", { who: t.archived_by, when: "\u0001" }).split("\u0001") : [tr("Archived")];
  const when = dated ? fmtDate(t.archived_at) : "";
  const meta = [
    subLine([el("span", { class: "where", text: tr(RIBBON_NAME[t.ribbon] || "") + " / " + scopeName(t.scope_id) }), el("span", { class: "who", text: owner }),
      dated ? el("span", { class: "arch" }, parts[0], el("span", { class: "when", text: when }), parts[1] || "") : el("span", { class: "arch", text: parts[0] })]),
    t.sensitive ? chip(tr("Sensitive"), "info") : null,
  ];
  const restore = el("button", { type: "button", class: "btn quick restore", "data-id": t.task_id, "aria-label": tr("Restore") + ": " + t.title, disabled: restoring.has(t.task_id) ? true : null,
    onclick: (ev) => { if (!justMoved()) restoreTask(t.task_id, ev.currentTarget, t.title); }, text: tr("Restore") });
  return listRow({ id: t.task_id, cls: "is-archived", label: [t.title, owner, parts.join(when)].join(", "), title: t.title, meta, after: restore, current: isOpen(t.task_id), open: () => openTask(t.task_id) });
}
function renderArchive(main) {
  const sec = listScreen("screen-archive", trc("Archive", "section"));
  main.append(sec);
  if (pending(sec)) return;
  if (!me().manage) { location.replace("#/my"); return; }          // the address typed by hand: back to My tasks
  inList("archive");
  if (!S.archive) loadArchive();
  const st = S.archive;
  if (st.err) { sec.append(errorBox("archive-err", said(st.err), () => { S.archive = null; renderAll(); })); return; }
  if (!st.list) { sec.append(loadingBox("archive-loading", tr("Loading the archive…"))); return; }
  if (!st.list.length) { sec.append(emptyBox("archive-empty", tr("Nothing is archived."))); return; }
  if (st.total > st.list.length) sec.append(el("p", { class: "small list-note", id: "archive-cap", text: tr("Showing the latest {n} of {total}.", { n: st.list.length, total: st.total }) }));
  sec.append(el("ul", { class: "tasks", id: "archive-list" }, standing(st.list).map(archiveRow)));
}
