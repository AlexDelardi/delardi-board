/* Delardi Task tracker — lists.js
   The rows of a task and the lists they stand in: My tasks, Done, and the Archive of a manager. */
/* --------------------------------------------------------------- task rows */
function clientChips(t) {
  const cs = t.clients || [];
  if (!cs.length) return null;
  if (!me().crm || cs.every((c) => !c.name)) return el("span", { class: "tag info client-tag", text: cs.length === 1 ? tr("Client attached") : tr("{n} clients attached", { n: cs.length }) });
  return cs.map((c) => el("span", { class: "tag info client-tag", text: c.name || c.client_id }));
}
function taskRow(t, opts) {
  const o = opts || {};
  const done = t.status === "done";
  const g = done ? null : dueGroup(t.due_on);
  const steps = t.checklist || [], ticked = steps.filter((c) => c.done).length;
  const meta = [
    o.scope === false ? null : el("span", { class: "tag line", text: scopeName(t.scope_id) }),
    t.priority === "high" && !done ? el("span", { class: "tag act", text: tr("High") }) : null,
    done ? null : t.status !== "todo" ? el("span", { class: "tag info", text: statusName(t.status) }) : null,
    t.sensitive ? el("span", { class: "tag alert", text: tr("Sensitive") }) : null,
    done ? el("span", { class: "meta-bit", text: tr("done {d}", { d: fmtDate(t.done_at) }) })
      : t.due_on ? el("span", { class: "meta-bit due" + (g === "overdue" ? " late" : ""), text: tr("due {d}", { d: dayLabel(t.due_on) }) }) : null,
    o.owner === false ? null : el("span", { class: "meta-bit who", text: (t.owner || tr("Nobody")) + (t.helper ? " + " + t.helper : "") }),
    steps.length ? el("span", { class: "meta-bit", text: tr("{done} of {all}", { done: ticked, all: steps.length }) + " ✓" }) : null,
    t.comments ? el("span", { class: "meta-bit", text: pl(t.comments, "comment") }) : null,
    clientChips(t),
  ];
  const quick = el("button", { type: "button", class: "btn quick", "data-id": t.task_id,
    onclick: (ev) => { ev.stopPropagation(); quickStatus(t, done ? "todo" : "done"); }, text: tr(done ? "Reopen" : "Mark done") });
  const open = el("button", { type: "button", class: "task-open", "aria-label": t.title, onclick: () => openTask(t.task_id) },
    el("span", { class: "item task-title", text: t.title }),
    el("span", { class: "task-meta" }, meta));
  return el("li", { class: "task" + (done ? " is-done" : "") + (g === "overdue" ? " is-late" : "") + (t.priority === "high" && !done ? " is-high" : ""), "data-id": t.task_id }, open, quick);
}
async function quickStatus(t, status) {
  try {
    putTask(await api("save", { task: { task_id: t.task_id, status } }));
    toast(tr(status === "done" ? "Done." : "Reopened."));
  } catch (e) { toast(e.message, true); }
  if (!S.locked) renderAll();
}
const byDue = (a, b) => (a.due_on || "9999").localeCompare(b.due_on || "9999") || (a.priority === "high" ? 0 : 1) - (b.priority === "high" ? 0 : 1) || a.created_at.localeCompare(b.created_at);
function newTaskButton() {
  return el("button", { type: "button", class: "btn primary", id: "new-task", onclick: () => openTask(null), text: "+ " + tr("New task") });
}
function screenHead(title, aside) {
  return el("div", { class: "screen-head" }, el("h1", { class: "title", text: title }), el("div", { class: "aside" }, aside));
}

/* ----------------------------------------------------------------- screens */
function renderMy(main) {
  const sec = el("section", { class: "screen", id: "screen-my" }, screenHead(tr("My tasks"), newTaskButton()));
  main.append(sec);
  if (pending(sec)) return;
  const mine = tasksHere().filter((t) => t.status !== "done" && (t.owner === S.name || t.helper === S.name)).sort(byDue);
  if (!mine.length) { sec.append(el("p", { class: "notice", id: "my-empty", text: tr("Nothing here. Enjoy it, or add a task.") })); return; }
  for (const [key, label] of [["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["later", "Later"], ["none", "No date"]]) {
    const list = mine.filter((t) => dueGroup(t.due_on) === key);
    if (!list.length) continue;
    sec.append(el("h2", { class: "sec-title" + (key === "overdue" ? " late" : ""), "data-group": key }, tr(label), el("span", { class: "count", text: String(list.length) })),
      el("ul", { class: "tasks", "data-group": key }, list.map((t) => taskRow(t, { owner: t.owner !== S.name }))));
  }
}
function renderDone(main) {
  const sec = el("section", { class: "screen", id: "screen-done" }, screenHead(tr("Done"), null));
  main.append(sec);
  if (pending(sec)) return;
  const list = tasksHere().filter((t) => t.status === "done").sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)));
  sec.append(el("p", { class: "small", text: tr("Finished tasks stay here for 60 days.") }));
  if (!list.length) { sec.append(el("p", { class: "notice", id: "done-empty", text: tr("No finished tasks in the last 60 days.") })); return; }
  sec.append(el("ul", { class: "tasks" }, list.map((t) => taskRow(t))));
}
// What a screen shows while the tasks are loading or could not be loaded. → true when it should stop there.
function pending(sec) {
  if (S.err) {
    sec.append(el("p", { class: "notice", role: "alert", id: "doc-err" }, S.err + " ", el("button", { type: "button", class: "btn", onclick: loadTasks, text: tr("Try again") })));
    return true;
  }
  if (!S.doc) { sec.append(el("p", { class: "small", role: "status", id: "doc-loading", text: tr("Loading the tasks…") })); return true; }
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
    if (!quiet || !st.list) st.err = e.message;          // a quiet refetch that fails leaves the list as it is
    else return;
  }
  if (S.locked || route().name !== "archive") return;
  // A quiet refetch redraws under the reader: focus goes back to the same button of the same row (or the heading).
  const a = quiet ? document.activeElement : null, row = a && a.closest ? a.closest("#archive-list .task") : null;
  const sel = row ? `#archive-list .task[data-id="${row.getAttribute("data-id")}"] ${a.classList.contains("restore") ? ".restore" : ".task-open"}` : (a && a.matches && a.matches("#screen-archive h1.title") ? "#screen-archive h1.title" : null);
  renderAll();
  const n = sel ? $(sel) : null;
  if (n) n.focus();
}
// After a row has left the list: the Restore of the row now in its place, else of the last row, else the heading.
function focusArchive(i) {
  const btns = document.querySelectorAll("#screen-archive .restore");
  const n = btns[Math.min(i, btns.length - 1)] || $("#screen-archive h1.title");
  if (n) n.focus();
}
async function restoreTask(id, btn) {
  if (restoring.has(id)) return;
  restoring.add(id);
  if (btn) btn.disabled = true;
  let r = null, failed = null;
  try { r = await api("archive", { task_id: id, on: false }); }
  catch (e) { failed = e; }
  restoring.delete(id);
  if (S.locked) return;
  if (failed) {
    toast(failed.message, true);
    if (btn && btn.isConnected) { btn.disabled = false; btn.focus(); }
    else if (route().name === "archive") renderAll();
    return;
  }
  restored.set(id, performance.now());
  // Back in the live lists, unless it is a task finished more than 60 days ago: the lists would not hold it either.
  if (!(r.status === "done" && r.done_at && Date.now() - new Date(r.done_at).getTime() > 60 * 86400000)) putTask(r);
  const st = S.archive, i = st && st.list ? st.list.findIndex((x) => x.task_id === id) : -1;
  const more = !!(st && st.list && st.total > st.list.length);          // the archive holds more than is shown
  if (i >= 0) { st.list.splice(i, 1); st.total = Math.max(st.total - 1, st.list.length); }
  toast(tr("Restored."));
  if (S.panel && (S.panel.id === id || (S.panel.task && S.panel.task.task_id === id))) { S.panel = null; const w = $("#task-panel"); if (w) w.remove(); }
  renderAll();
  if (route().name === "archive") {
    focusArchive(Math.max(i, 0));
    if (more) loadArchive(true);                   // a hidden task takes the freed place, and the line says what is true
  } else if (!S.panel) {
    // Restored from the panel over a live list: focus to the task's row there, else to the section's heading.
    let n = null;
    for (const li of document.querySelectorAll("main .task")) if (li.getAttribute("data-id") === id) { n = li.querySelector(".task-open"); break; }
    if (!n) { n = $("main h1.title"); if (n) n.setAttribute("tabindex", "-1"); }
    if (n) n.focus();
  }
}
function archiveRow(t) {
  const owner = t.owner || tr("Unassigned"), dated = !!(t.archived_by && t.archived_at);
  // The date keeps to one line ("9 Dec 2026" never breaks after the 9): the words around it are the translation's.
  const parts = dated ? tr("Archived by {who}, {when}", { who: t.archived_by, when: "\u0001" }).split("\u0001") : [tr("Archived")];
  const when = dated ? fmtDate(t.archived_at) : "";
  const meta = [
    el("span", { class: "tag line", text: tr(RIBBON_NAME[t.ribbon] || "") + " · " + scopeName(t.scope_id) }),
    t.sensitive ? el("span", { class: "tag alert", text: tr("Sensitive") }) : null,
    el("span", { class: "meta-bit who", text: owner }),
    dated ? el("span", { class: "meta-bit arch" }, parts[0], el("span", { class: "when", text: when }), parts[1] || "") : el("span", { class: "meta-bit arch", text: parts[0] }),
  ];
  const open = el("button", { type: "button", class: "task-open", "aria-label": [t.title, owner, parts.join(when)].join(", "), onclick: () => openTask(t.task_id) },
    el("span", { class: "item task-title", text: t.title }),
    el("span", { class: "task-meta" }, meta));
  const restore = el("button", { type: "button", class: "btn quick restore", "data-id": t.task_id, "aria-label": tr("Restore") + ": " + t.title, disabled: restoring.has(t.task_id) ? true : null,
    onclick: (ev) => { ev.stopPropagation(); restoreTask(t.task_id, ev.currentTarget); }, text: tr("Restore") });
  return el("li", { class: "task is-archived", "data-id": t.task_id }, open, restore);
}
function renderArchive(main) {
  const sec = el("section", { class: "screen", id: "screen-archive" }, screenHead(trc("Archive", "section"), null));
  sec.querySelector("h1.title").setAttribute("tabindex", "-1");
  main.append(sec);
  if (pending(sec)) return;
  if (!me().manage) { location.replace("#/my"); return; }          // the address typed by hand: back to My tasks
  if (!S.archive) loadArchive();
  const st = S.archive;
  if (st.err) { sec.append(el("p", { class: "notice", role: "alert", id: "archive-err" }, st.err + " ", el("button", { type: "button", class: "btn", onclick: () => { S.archive = null; renderAll(); }, text: tr("Try again") }))); return; }
  if (!st.list) { sec.append(el("p", { class: "small", role: "status", id: "archive-loading", text: tr("Loading the archive…") })); return; }
  if (!st.list.length) { sec.append(el("p", { class: "notice", id: "archive-empty", text: tr("Nothing is archived.") })); return; }
  if (st.total > st.list.length) sec.append(el("p", { class: "small", id: "archive-cap", text: tr("Showing the latest {n} of {total}.", { n: st.list.length, total: st.total }) }));
  sec.append(el("ul", { class: "tasks", id: "archive-list" }, st.list.map(archiveRow)));
}
