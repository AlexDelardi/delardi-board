/* Delardi Task tracker — task.js
   One task: opening it, reading it, changing it, adding one, its comments, its history, Archive.
   It opens to be read. What is done most works there at once: the status, a tick, a new step, a comment. Edit puts the form in the
   place of the first frame, with Save and Cancel; a new task starts as the form. Leaving with something typed asks first. */
Object.assign(RU, {
  "Not saved yet": "Ещё не сохранено", "Edit": "Изменить", "Edit the task": "Изменить задачу", "Set the status": "Сменить статус",
  "Adding…": "Добавляем…", "Not added yet": "Ещё не добавлен",
  "Check the date: it needs a day, a month and a year from 2020 to 2099.": "Проверьте дату: нужны день, месяц и год от 2020 до 2099.",
  "Sunday": "Воскресенье", "Monday": "Понедельник", "Tuesday": "Вторник", "Wednesday": "Среда", "Thursday": "Четверг", "Friday": "Пятница", "Saturday": "Суббота",
  "Not the right person": "Это не тот человек", "{who} cannot see sensitive tasks. Choose another person.": "{who} не видит конфиденциальные задачи. Выберите другого человека.", "OK": "Понятно",
  "Not the right people": "Это не те люди", "{a} and {b} cannot see sensitive tasks. Choose other people.": "{a} и {b} не видят конфиденциальные задачи. Выберите других людей.",
  "The newest changes could not be read.": "Последние изменения не загрузились.",
  "You can no longer see this task.": "Эта задача вам больше не видна.", "Somebody changed who may see it. Ask a manager if you still need it.": "Доступ к ней изменили. Если она вам нужна, спросите руководителя.",
  "What you typed is not saved:": "Введённое не сохранено:",
  "{who} has this task now.": "Теперь задачу ведёт {who}.", "Nobody has this task now.": "Теперь у задачи нет ответственного.",
  "This step is no longer in the checklist.": "Этого шага больше нет в чек-листе.",
  "The new task may have been saved. Look for it in the list before you add it again.": "Новая задача, возможно, сохранилась. Поищите её в списке, прежде чем добавлять снова.",
  // the history (histWords)
  "title": "название", "scope": "направление", "owner": "ответственный", "who helps": "помощник", "due date": "срок", "priority": "приоритет", "status": "статус", "notes": "заметки",
  "piece": "изделие", "sensitive mark": "отметка «Конфиденциально»", "clients": "клиенты", "checklist": "чек-лист",
  "brought over from the Weekly Board": "перенесено с еженедельной доски", "added from a suggestion": "добавлено из предложения",
});
/* -------------------------------------------------------- the open task */
function blankForm() {
  return { title: "", scope_id: (scopesOf(S.ribbon)[0] || {}).scope_id, owner: S.name, helper: "", due_on: "", priority: "normal", status: "todo", notes: "", piece_ref: "",
    sensitive: false, clients: [], checklist: [] };
}
function formOf(t) {
  return { title: t.title, scope_id: t.scope_id, owner: t.owner || "", helper: t.helper || "", due_on: t.due_on || "", priority: t.priority, status: t.status, notes: t.notes || "",
    piece_ref: t.piece_ref || "", sensitive: !!t.sensitive, clients: (t.clients || []).map((c) => ({ client_id: c.client_id, name: c.name })),
    checklist: (t.checklist || []).map((c) => ({ item_id: c.item_id, body: c.body, done: c.done })) };
}
// What the form holds, to tell a change from what was loaded: a saved step's tick goes at once, so it is left out.
function formKey(f) {
  return JSON.stringify(Object.assign({}, f, { checklist: f.checklist.map((c) => [c.item_id, c.body, c.item_id ? null : c.done]) }));
}
/* The open task. Everything typed lives here, in memory only, so a redraw puts it back.
     id, task (as last read; null for a new one), ribbon
     edit (the form is open; else it is read. In reading the form holds what is on file, and steps that are not added yet)
     form (what stands in the form), base (what it is compared with: the task as it was opened, or as it has moved since where
       nothing was typed), orig (base as a text: formKey)
     busy (loading, or its form is being saved), running (how many of its requests are on their way)
     saving (from the press on Save until it is answered: { form, base }, both as they stood at the press and moved on together when
       another answer moves the task (follow); and what it finds out on its way: read, sent, id, see sendChange)
     unsure (a save whose answer never came: { sent: what it held (saving.js), look; for a new task also form, out, known: the tasks known before it })
     waits (from Edit on: { steps, err }: the steps added in reading that were not added yet, and why; Cancel gives them back)
     stale (Cancel after such a save, and the task has not been read again yet: what the page knows of it may be old)
     err (why it was not loaded or saved), again (loading it once more may help)
     comment, step (typed, not sent, not added), sending, sentAt (the comment on its way and its place in the box),
     cerr (why it was not sent), lost ({ body, known }: a comment whose answer never came, and the comments known before it)
     setting (the status pressed in reading and not answered yet), ticks (steps ticked here and not answered yet)
     withWas (what stood under "With" when the person came into the box; null: not in it since it was last asked about, withWrong)
     wrong (what is wrong with a field: { "t-title": fn, "t-due": fn }), find, found (the client looked for, those found), hist (the history is unfolded), histErr
     told, said (what is pending after a Save, form: typed in it since; and whether it was read out), bare (drawn while the lists were not there)
     away (it was this person's and somebody has given it to another), going (found not to be seen any more, and something of it is still on its way), gone (not to be seen by this person any more: only what they had
       typed, [[label, text]]; nothing of the task is kept) */
function newPanel(o) {
  return Object.assign({ id: null, task: null, ribbon: S.ribbon, edit: false, form: null, base: null, orig: "", busy: false, saving: null, running: 0, err: null, again: false, unsure: null, waits: null, stale: false,
    comment: "", step: "", sending: null, sentAt: null, cerr: null, lost: null, setting: null, ticks: new Map(), withWas: null, wrong: {}, find: "", found: null, hist: false, histErr: null, told: { comment: false, step: false, form: false }, said: true, bare: false, away: false, going: false, gone: null }, o);
}
// The task as it was read becomes what the form is compared with.
function panelBase(p, t) {
  p.task = t; p.id = t.task_id; p.ribbon = t.ribbon;
  p.base = formOf(t); p.form = formOf(t); p.orig = formKey(p.base);
}
const sameStep = (list, c) => (list || []).some((x) => x.k === c.k);           // a step that is not saved yet, among others (newStep)
// The task on file has moved: what is typed stays, the rest follows. A Save that waits for its turn follows as well, or it would take
// what somebody else has changed for a change of this person, and put the old values back.
function follow(p, t) {
  p.task = Object.assign({}, p.task, t); p.id = t.task_id; p.ribbon = t.ribbon;
  const now = formOf(p.task), sent = p.unsure && p.unsure.sent, s = p.saving, at = rebase(p.base, p.form, now, sent, p.ticks);
  if (s) { const x = rebase(s.base, s.form, now, sent, p.ticks); s.base = x.base; s.form = x.form; }
  p.base = at.base; p.form = at.form; p.orig = formKey(p.base);
  if (sent) p.unsure.sent = at.left;
  if (sent && p.waits) p.waits.steps = p.waits.steps.filter((c) => !sameStep(sent.steps, c) || sameStep(at.left.steps, c));          // on file by now
  if (S.panel === p && !p.task.archived) for (const [id, done] of at.late) tickStep(p, id, done);
}
// It has moved by a tick, a comment, a button of the list, or by somebody else: said where it changes what this person can do.
function panelTake(t) {
  const p = S.panel, mine = (x) => x.owner === S.name || x.helper === S.name;
  if (!p || !p.task || p.task.task_id !== t.task_id || olderThan(t, p.task)) return false;
  const was = p.task, lost = p.unsure;
  follow(p, t); p.stale = false;
  if (lost && !formDirty(p)) {                     // the save without an answer is on file, or there is nothing left of it
    p.unsure = null;
    if (p.err === lost.why) p.err = null;
    if (stands(p.task, lost.out)) toast(tr(savedSay(p, "Saved.")));
  }
  if (p.lost && p.sending === null && commentThere(p.task, p.lost)) {          // so is the comment without an answer
    if (p.comment.trim() === p.lost.body) p.comment = "";
    p.lost = p.cerr = null;
  }
  p.away = mine(p.task) ? false : p.away || mine(was);
  if (p.task.archived && !was.archived) { if (!formDirty(p)) p.edit = false; if (p.err && p.err.en === ARCHIVED) p.err = null; toast(tr("This task is archived.")); }
  renderPanel();
  return true;
}
/* The open task is not there for this person any more (made sensitive, a right taken away): it closes to them. Nothing of it stays, on the
   screen or in memory; what they had typed does, as text to copy, until they close it (which asks). */
function panelGone(p) {
  const kept = keptOf(p), id = p.id;
  forget(id);
  Object.assign(p, newPanel({ id, ribbon: p.ribbon }), { gone: kept });
  renderAll(); renderPanel();
  if ($("#task-panel")) $("#task-panel").scrollTop = 0;
}
// Nothing of a task that this person may not see any more stays on the page: its row, the bar with Undo, the lines that name it.
function forget(id) {
  const others = (list) => list.filter((t) => t.task_id !== id), a = S.archive;
  held.delete(id);
  if (barFor === id) { kitUndoClear(); barFor = null; }
  document.querySelectorAll("#toast-stay [data-task]").forEach((n) => { if (n.getAttribute("data-task") === id) lineOff(n); });
  if (S.doc) S.doc.tasks = others(S.doc.tasks);
  if (a && a.list) { a.total -= a.list.length; a.list = others(a.list); a.total += a.list.length; }
}
// What this person has typed and not saved: of a text that was there before, only the words they changed.
function keptOf(p) {
  const text = (k) => { const was = p.base[k], now = p.form[k]; let [x, y] = editSpan(was, now, null); y += now.length - was.length;
    if (x < y) { while (x > 0 && /\S/.test(now[x - 1])) x--; while (y < now.length && /\S/.test(now[y])) y++; } return now.slice(x, y); };
  return [["Title", text("title")], ["With", text("helper")], ["Notes", text("notes")], ["Piece", text("piece_ref")]].concat(newSteps(p.form).map((c) => ["Checklist", c.body]), [["Checklist", p.step], ["Comments", p.comment]])
    .map(([k, v]) => [k, v.trim()]).filter(([, v]) => v);
}
/* The open task goes while nobody knows whether its last save, or a comment, is on file (Cancel of a new task, ×, any way out with
   Leave): the lists are read again, so that they show what is. A new task is looked for in them (leftLook, when they have come or
   have not: fresh.js). There: that is said. Not there: it was not stored, and the person has dropped it. They have not come: nobody
   knows, and that is said. */
let leftNew = [];                  // the new tasks that were left like that (p.unsure)
function leftUnsure(p) {
  if (!p || S.locked || !(p.unsure || p.lost || p.stale)) return;
  if (!p.task && p.unsure) leftNew.push(p.unsure);
  loadTasks(true);
}
async function leftLook(came) {
  const all = leftNew; leftNew = [];
  for (const u of all) {
    let t = null, known = came;
    if (came) try { t = await findNew(u, S.doc.tasks); } catch (e) { known = false; }
    if (S.locked) return;
    if (t) toast(tr("Task added.")); else if (!known) toastStay(tr("The new task may have been saved. Look for it in the list before you add it again."));
  }
}
// A link from a task's panel to another tool's page (the client's page in the CRM, the Catalogue): the page it opens
// offers "Back to task" (ui/back.js), and Back opens this task again (boot: kitBackReturned). Typing in the panel asks first.
const xtLink = (a) => kitBackLink(a, { from: TOOL_ID, thing: "task", lang: () => LANG, before: () => mayLeave(true, typed()).then((ok) => moving.then(() => ok)), keep: () => (S.panel && S.panel.id ? { task: String(S.panel.id) } : null) });
// Opened (address.js: openTask, or an address that names it). id: the task's, or null for a new one
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function panelOpen(id) {
  leftUnsure(S.panel);
  if (!id) {
    const p = S.panel = newPanel({ edit: true });
    if (scopesOf(S.ribbon).length) { p.base = blankForm(); p.form = copyForm(p.base); p.orig = formKey(p.base); }        // without the lists there is nothing to choose a scope from
    renderPanel();
    return;
  }
  const p = S.panel = newPanel({ busy: true, id });
  renderPanel();
  try {
    if (!UUID.test(id)) throw fault(400, "That task was not found.");
    let t = await api("task", { task_id: id });
    if (S.panel !== p) return;
    // ticked or changed in the list while it was on its way: what has come is older than the row, so it is read again
    const row = S.doc && S.doc.tasks.find((x) => x.task_id === id);
    if (row && olderThan(t, row)) { t = await api("task", { task_id: id }); if (S.panel !== p) return; }
    panelBase(p, t);
    // the list beside it is the one it stands in
    if (t.ribbon !== S.ribbon && ribbons().includes(t.ribbon) && route().name !== "archive") { S.ribbon = t.ribbon; sstore(RIBBON_KEY, t.ribbon); renderAll(); }
  } catch (e) { if (S.panel !== p) return; p.err = e.say || (() => String(e)); p.again = mayBeSaved(e); }        // refused, or no such task: asking again would not help
  p.busy = false;
  renderPanel();
}
// The lists have come, or have not (fresh.js): an open task that was drawn without them is drawn again.
function panelBare() {
  const p = S.panel;
  if (!p || !p.bare) return;
  if (!p.form && !p.id && scopesOf(S.ribbon).length) panelOpen(null); else renderPanel();
}
// This person's rights have changed: the open task shows what they may see and do now. Without the right to clients' names those go from
// it at once, on the screen and in memory; on file the clients stay as they are (mergeClients), and one chosen here cannot be sent any more.
function panelRights() {
  const p = S.panel;
  if (!p) return;
  if (!me().crm) {
    for (const x of [p.task, p.base, p.saving && p.saving.base, p.unsure && p.unsure.form]) if (x) x.clients = (x.clients || []).map(() => ({ client_id: null, name: null }));
    for (const x of [p, p.saving]) if (x && x.base) x.form.clients = copyForm(x.base).clients;
    if (p.base) p.orig = formKey(p.base);
    p.find = ""; p.found = null;
  }
  renderPanel();
}
// From reading to the form and back. The keyboard goes with it: into the title (a touch screen would put its own keyboard over the
// form, so there it waits in the area), and back on Edit.
function panelMode(p, on) {
  p.waits = on ? { steps: copyForm(p.form).checklist.filter((c) => !c.item_id), err: p.busy ? null : p.err } : null;
  p.edit = on; p.withWas = null; p.wrong = {}; p.find = ""; p.found = null; p.told.form = false;
  renderPanel();
  const side = $("#task-panel"), n = on ? (touchDevice() ? side : $("#t-title")) : $("#panel-edit") || side;
  if (!side) return;
  side.scrollTop = 0; side.wanted = null;
  if (n) { n.focus({ preventScroll: true }); if (on && n !== side) n.setSelectionRange(n.value.length, n.value.length); }
}
// Cancel asks nothing (guideline, "Unsaved typing"): a new task closes; else what was typed in the form is dropped and the task is read
// again as it is on file. A comment and a step being written stay in their boxes, and a step added in reading that was not taken stays
// where it stood, with the reason (p.waits); one that has not been sent goes now. A save without an answer may have landed: only the
// service can tell what stands now.
function cancelEdit() {
  const p = S.panel;
  if (!p || p.busy) return;
  if (!p.task) { closePanel(true); return; }
  const unsure = p.unsure, steps = p.waits ? p.waits.steps : [], doubt = steps.filter((c) => unsure && sameStep(unsure.sent.steps, c)), why = doubt.length ? p.err : steps.length ? p.waits.err : null;
  panelBase(p, p.task); p.form.checklist.push(...steps);
  p.err = why; p.unsure = doubt.length ? { sent: { steps: doubt }, out: {}, why } : null;
  for (const c of p.form.checklist) if (p.ticks.has(c.item_id)) c.done = p.ticks.get(c.item_id);
  panelMode(p, false);
  if (unsure) { p.stale = true; panelAgain(p); }
  if (steps.length && !why) saveTask();
}
// The open task as it is on file now. → true when it was read. Not there for this person any more: panelGone, after what is on its way.
async function panelAgain(p) {
  let t = null, gone = false;
  try { t = await api("task", { task_id: p.id }); } catch (e) { gone = notThere(e); }
  await calm();
  if (S.panel !== p || !p.task) return false;
  if (gone) {
    const shut = () => { if (S.panel !== p || !p.task) return; if (p.running) saveNow.then(shut); else panelGone(p); };
    p.going = true; askClose(); shut();
  }
  if (t && !p.busy) { putTask(t); renderAll(); }
  return !!t;
}
/* Where the open task stands: beside the list from 901 px, both in sight and in use; at 900 px and under a view of its own over the
   page (ui/layer.js kitLayer: the keyboard stays in it, the page behind is shut). Turning an iPad changes one into the other and
   takes nothing away: the area stays, only what is in it is drawn again. */
const FULL_MQ = window.matchMedia("(max-width: 900px)");
let taskLayer = null, onPaper = false;
["beforeprint", "afterprint"].forEach((ev) => window.addEventListener(ev, () => { onPaper = ev === "beforeprint"; if (!onPaper) setTimeout(widthChanged, 0); }));
function widthChanged() { if (!onPaper && S.panel && !S.locked && $("#task-panel") && FULL_MQ.matches !== $("#task-panel").full) renderPanel(); }        // a sheet is narrow too: that is no turn of the device
FULL_MQ.addEventListener("change", widthChanged);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !S.panel || e.defaultPrevented || kitLayerOpen() || document.querySelector("#kit-menu")) return;
  if (kitUnsavedEditable(e.target) && !$("#task-panel").contains(e.target)) return;      // a search box of the list has its own use for it
  e.preventDefault(); closePanel();
});
// Over the page or beside the list, as the width has it. Turned while a question stands over it: the question stays on top, and the
// page is shut behind the task once it is answered.
function layerFit() {
  const side = $("#task-panel"), full = !!side && FULL_MQ.matches;
  if (!full) { const l = taskLayer; taskLayer = null; if (l) l.close(false); return; }
  if (taskLayer) return;
  if (kitDlgOpen()) { kitDlgAfter(layerFit); return; }
  const a = document.activeElement, l = taskLayer = kitLayer(side, { focus: a && side.contains(a) ? a : side, remove: false, canClose: () => { closePanel(); return false; }, onClose: () => { if (taskLayer === l) taskLayer = null; } });
}
// The row of a task in the list, or null
const rowOf = (id) => (id ? document.querySelector('#list .task[data-id="' + CSS.escape(id) + '"] .task-open') : null);
// The keyboard goes back to the list: to the task's row, to "New task" after a new one, else to the heading.
function focusRow(p) { const n = rowOf(p.id) || (!p.id && $("#new-task")) || $("#list h1.title"); if (n) n.focus({ preventScroll: true }); }
// The list gets narrower or wider beside the task, and Team's columns one list: a row that was in sight and is no longer comes back to
// where it was on the screen.
function keepRow(id, change) {
  const at = () => { const n = rowOf(id); return n && n.getBoundingClientRect(); }, pinned = () => $(".kit-top").getBoundingClientRect().bottom;
  const seen = (r) => !!r && r.top >= pinned() && r.bottom <= window.innerHeight, was = at();
  change();
  const now = at();
  if (seen(was) && !seen(now)) window.scrollBy({ top: now.top - was.top, behavior: "instant" });
}
// The area goes. → true when the keyboard was in it, or nowhere: it is then to be given a place (focusRow)
function panelAway(p) {
  const side = $("#task-panel"), a = document.activeElement;
  if (!side) return false;
  if (side.contains(holdAt)) holdOff();
  const back = !a || a === document.body || side.contains(a);
  keepRow(p && p.id, () => { side.remove(); $("#main").classList.remove("with-task"); });
  layerFit();
  markRow($("#list"), null);
  return back;
}
function renderPanel() {
  const p = S.panel;
  let side = $("#task-panel");
  if (holds && side && side.shows === p) { later.task = true; return; }
  if (!p || S.locked) { if (side) panelAway(p); return; }
  if (!$("#main")) renderAll();
  const full = FULL_MQ.matches, same = !!side && side.shows === p, scroll = same ? side.scrollTop : 0;
  if (!side) {
    side = el("aside", { id: "task-panel", tabindex: "-1" });
    side.addEventListener("scroll", headTitle, { passive: true });
    keepRow(p.id, () => { $("#main").append(side); $("#main").classList.add("with-task"); });
  }
  // what has the focus keeps it, with the caret, through the redraw (a tick or a Send answered meanwhile). A button that is off while a
  // save runs gives it to the area, and gets it back when it is on again.
  drawing = true;
  const place = same && side.wanted && document.activeElement === side ? side.wanted : focusTake(side);
  try {
    side.replaceChildren(...drawPanel(p));
    growAll();
    side.shows = p; side.full = full; side.wanted = null;
    side.setAttribute("aria-label", !p.task && !p.id ? tr("New task") : p.task ? p.task.title : tr("Tasks"));
    if (full) { side.setAttribute("role", "dialog"); side.setAttribute("aria-modal", "true"); } else { side.removeAttribute("role"); side.removeAttribute("aria-modal"); }
    if (place && !focusGive(side, place)) { side.wanted = place; side.focus({ preventScroll: true }); }
    side.scrollTop = scroll;
    headTitle();
  } finally {
    if (place && place.hold) place.hold.remove();
    drawing = false;
  }
  markRow($("#list"), p.id);
  layerFit();
  if (!p.id && !formDirty(p) && !p.busy && !same && !touchDevice()) setTimeout(() => {
    const n = $("#t-title"), at = document.activeElement;
    if (n && S.panel === p && !(at && at.closest("#task-form"))) n.focus();      // another box chosen meanwhile keeps the caret
  }, 30);
}
// In a view of its own (900 px and under) the head shows the task's title once the big one, or its box in the form, has gone under it
// (.titled, css/task.css). Only to be seen: the big one is still there to be read out, and it names the area.
function headTitle() {
  const side = $("#task-panel"), head = side && $(".panel-head", side), big = side && $("#task-name, #t-title", side);
  if (head) head.classList.toggle("titled", !!big && !!$("#head-title") && big.getBoundingClientRect().bottom <= head.getBoundingClientRect().bottom);
}
/* What stands in the area: its head (where the task stands, Edit and ×; pinned at the top, css/task.css) and its parts, one frame
   under another: first the task (read, or its form), then its comments. */
function drawPanel(p) {
  const t = p.task, isNew = !t && !p.id, lists = scopesOf(p.ribbon).length > 0;
  // "not sent yet" / "not added yet": said after a Save with that text pending, until that text is sent, added or cleared;
  // announced (role=status) on the first drawing after that Save only, not again on every redraw
  if (!pendingComment(p)) p.told.comment = false;
  if (!pendingStep(p)) p.told.step = false;
  const say = p.said ? null : "status";
  p.said = true;
  p.bare = !lists;
  const head = el("div", { class: "panel-head" }, el("div", { class: "head-at" }, crumb([tr(RIBBON_NAME[p.ribbon] || "Tasks"), t ? scopeName(t.scope_id) : isNew ? tr("New task") : null]),
      t ? el("p", { class: "head-title", id: "head-title", "aria-hidden": "true", title: t.title, text: t.title }) : null,
      p.told.form ? el("p", { class: "head-unsaved", id: "head-unsaved", hidden: !formDirty(p), text: tr("Not saved yet") }) : null),
    t && !p.edit && !t.archived && lists ? el("button", { type: "button", class: "btn", id: "panel-edit", onclick: () => panelMode(p, true), text: tr("Edit") }) : null,
    el("button", { type: "button", class: "btn subtle close", id: "panel-close", "aria-label": tr("Close"), onclick: () => closePanel(), text: "×" }));
  const body = frame(null, null, [], { cls: "task-main" }), parts = [head, body];
  if (isNew && !p.form) {
    // the lists did not come, or are on their way: there is no scope to choose yet
    body.append(S.err ? errorBox("panel-err", said(S.err), () => { loadTasks(); renderPanel(); }) : loadingBox("panel-loading", tr("Loading the tasks…")));
    return parts;
  }
  if (p.gone) { body.append(drawGone(p)); return parts; }
  if (p.busy && !p.form) { body.append(loadingBox("panel-loading", tr("Loading the task…"))); return parts; }
  if (!p.form) { body.append(errorBox("panel-err", said(p.err), p.again ? () => panelOpen(p.id) : null)); return parts; }
  body.append(p.edit ? drawForm(p, say) : drawRead(p, say));
  if (t) parts.push(drawComments(p, say));
  return parts;
}

// Over the task, read or in its form: that it is archived, with Restore for a manager (anyone else, with a list not yet refreshed, just
// reads that it is); that somebody else has it now.
const panelNotes = (p) => [p.task && p.task.archived ? el("div", { class: "notice archived-note", id: "panel-archived" }, el("span", { text: tr(me().manage ? ARCHIVED : "This task is archived.") }),
  me().manage ? el("button", { type: "button", class: "btn primary", id: "panel-restore", disabled: restoring.has(p.task.task_id) ? true : null, onclick: (e) => restoreTask(p.task.task_id, e.currentTarget, p.task.title), text: tr("Restore") }) : null) : null,
  p.task && p.away ? el("p", { class: "notice", id: "panel-note", role: "status", text: p.task.owner ? tr("{who} has this task now.", { who: p.task.owner }) : tr("Nobody has this task now.") }) : null];
const drawGone = (p) => el("div", { class: "task-read" },
  el("div", { class: "notice", role: "alert", id: "panel-gone" }, el("p", {}, el("b", { text: tr("You can no longer see this task.") }), " ", tr("Somebody changed who may see it. Ask a manager if you still need it."))),
  p.gone.length ? [el("p", { class: "gone-said", text: tr("What you typed is not saved:") }), el("dl", { class: "kept", id: "panel-kept" }, p.gone.map(([k, v]) => el("div", {}, el("dt", { class: "lbl", text: tr(k) }), el("dd", { text: v }))))] : null);

/* ----------------------------------------------------------- the checklist
   In reading and in the form. A tick on a step that is on file goes at once in both. In reading a new step goes at once too, by the
   same Save as the form's (saveTask: only the steps are sent). In the form it goes with Save, and only there a step is taken away. */
const shut = (p) => !!(p.task && p.task.archived);
function stepRow(p, c) {
  const ro = shut(p), waits = !p.edit && !c.item_id;
  return el("li", { class: "step" + (c.done ? " ticked" : "") }, el("label", { class: "step-l" },
      el("input", { type: "checkbox", checked: c.done ? true : null, disabled: ro || waits ? true : null, "aria-label": c.body,
        onchange: (e) => { c.done = e.target.checked; if (c.item_id) tickStep(p, c.item_id, c.done); else formTouch(p); } }), el("span", { text: c.body })),
    waits ? el("span", { class: "small step-waits", text: tr(p.busy ? "Adding…" : "Not added yet") }) : null,
    p.edit && !ro ? el("button", { type: "button", class: "btn subtle step-x", "aria-label": tr("Remove the step") + ": " + c.body, onclick: () => { p.form.checklist = p.form.checklist.filter((x) => x !== c); renderPanel(); }, text: "×" }) : null);
}
const stepList = (p) => (p.form.checklist.length ? el("ul", { class: "steps" }, p.form.checklist.map((c) => stepRow(p, c))) : null);
function stepAdd(p, say) {
  const box = el("input", { type: "text", id: "t-step", maxlength: "300", value: p.step, placeholder: tr("Add a step"), "aria-label": tr("Add a step"),
    oninput: (e) => { p.step = e.target.value; if (!pendingStep(p)) { p.told.step = false; const n = $("#t-step-pending"); if (n) n.remove(); } } });
  const add = () => {
    if (p.edit && shut(p)) return;                 // formShut: Enter in the box as well
    const v = p.step.trim();
    if (v) { p.form.checklist.push(newStep(v)); p.step = ""; renderPanel(); if (!p.edit) saveTask(); }
    const n = $("#t-step"); if (n) n.focus();
  };
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); add(); } });
  return [el("div", { class: "add-row" }, box, el("button", { type: "button", class: "btn", id: "t-step-add", onclick: add, text: tr("Add") })),
    p.told.step ? el("p", { class: "small", role: say, id: "t-step-pending", text: tr("Step not added yet") }) : null];
}

/* ----------------------------------------------------------------- reading */
// A link to a client or a piece: a tag, with an area of 44 px around it to press.
const linkTag = (href, text, says, id) => xtLink(el("a", { class: "tag-link", id: id || null, href, title: says, "aria-label": text + ". " + says }, el("span", { class: "tag info", text })));
const pieceHref = (ref) => "../catalogue/#/list?q=" + encodeURIComponent(ref), clientHref = (id) => "../crm/#" + encodeURIComponent(id);
function drawRead(p, say) {
  const t = p.task, ro = !!t.archived, open = t.status !== "done", steps = p.form.checklist, clients = t.clients || [], named = clients.filter((c) => c.client_id);
  const late = open && dueGroup(t.due_on) === "overdue", high = t.priority === "high", status = p.setting || t.status;
  const tags = [t.sensitive ? chip(tr("Sensitive"), "info") : null].filter(Boolean);
  const links = named.map((c) => linkTag(clientHref(c.client_id), c.name || c.client_id, tr("Open the client's card")))
    .concat(t.piece_ref ? linkTag(pieceHref(t.piece_ref), t.piece_ref, tr("Open in the Catalogue"), "t-piece-link") : []);
  return el("div", { class: "task-read", id: "task-read" },
    panelNotes(p),
    el("h2", { class: "title", id: "task-name", text: t.title }),
    tags.length ? el("div", { class: "tags", id: "t-tags" }, tags) : null,
    facts([fact(tr("Owner"), (t.owner || tr("Nobody")) + (t.helper ? " + " + t.helper : "")),
      fact(tr("Due"), t.due_on ? [fmtDate(t.due_on), late ? el("span", { class: "sr-only", text: ", " + tr("Overdue") }) : null] : tr("No date"), late),
      fact(tr("Priority"), tr(high ? "High" : "Normal"), high), fact(tr("Status"), statusName(status))], "t-facts"),
    ro ? null : el("div", { class: "seg status-now", id: "t-status", role: "group", "aria-label": tr("Set the status") }, STATUSES.map(([v, l]) =>
      el("button", { type: "button", class: "btn", "data-v": v, "aria-pressed": v === status ? "true" : "false", onclick: () => setStatus(p, v), text: tr(l) }))),
    links.length ? el("div", { class: "tag-links", id: "t-links" }, links) : null,
    clients.length > named.length ? el("p", { class: "small", id: "t-clients" }, el("span", { class: "tag info client-tag", text: clients.length === 1 ? tr("Client attached") : tr("{n} clients attached", { n: clients.length }) }), " ", tr("Client names are shown to people with CRM access.")) : null,
    t.notes ? el("div", { class: "read-notes", id: "t-notes-read" }, el("h3", { class: "lbl", text: tr("Notes") }), el("p", { text: t.notes })) : null,
    ro && !steps.length && !pendingStep(p) ? null : el("section", { class: "read-steps", id: "t-checklist" },
      el("div", { class: "phead" }, el("h3", { class: "h2", text: tr("Checklist") }), steps.length ? el("span", { class: "aside", text: tr("{done} of {all}", { done: steps.filter((c) => c.done).length, all: steps.length }) }) : null),
      stepList(p), ro && !pendingStep(p) ? null : stepAdd(p, say),
      p.err && !p.busy ? errorBox("panel-err", said(p.err), formDirty(p) || p.unsure ? () => saveTask() : null) : null));
}
/* A status pressed in reading goes at once, alone. Until it is answered it stands as it was pressed (press, lists.js). "Done" is the
   list's (markDone): its row is held, ticked, and the bar offers Undo. */
function setStatus(p, v) {
  const t = p.task, id = t.task_id;
  if (v === (p.setting || t.status)) return;
  kitUndoClear();                                  // another action: the one before stands
  if (v === "done") { markDone(t, p); return; }
  const last = press(id, v);
  if (held.has(id)) renderAll();
  saveRun({ panel: p, send: () => api("save", { task: { task_id: id, status: v } }), look: lookAt(id, (x) => x.status === v),
    took: (r) => {
      last.over(); putTask(r);
      const more = S.panel === p && p.edit && formDirty(p);      // the form was opened and changed meanwhile
      if (more) p.told.form = true;
      renderPanel(); renderAll(); if (p.hist) panelAgain(p); toast(tr(more ? EARLIER : "Saved."));
    },
    failed: (e) => { last.over(); renderAll(); if (S.panel === p) renderPanel(); tellStay(id, t.title, e); } });
}

/* ---------------------------------------------------------------- the form
   Changing a task, or adding one. What is wrong with a field is said under it, as long as it is so. */
const field = (id, label, control, more) => el("div", { class: "field" }, el("label", { class: "lbl", for: id, text: label }), control, more);
// Save is off when there is nothing to save. After a lost answer there may be: the file can hold what was sent, whatever stands here now.
const saveOff = (p) => p.busy || (!!p.task && (!!p.task.archived || !(formDirty(p) || p.unsure)));
function formTouch(p) {
  const b = $("#panel-save"); if (b) b.disabled = saveOff(p);
  for (const n of document.querySelectorAll("#head-unsaved, #t-save-pending")) n.hidden = !formDirty(p);      // typed back to what is on file: nothing is unsaved
}
/* A box for one line of text that shows all of it: it grows with the text (growAll, after every drawing and when the width changes).
   Enter saves, as in any box of one line; a line break that is pasted in becomes a blank. */
function lineBox(p, key, id, max, placeholder) {
  const n = el("textarea", { class: "line-box", id, rows: "1", maxlength: String(max), placeholder, "aria-describedby": id + "-err", oninput: (e) => {
    if (/[\r\n]/.test(n.value)) n.value = n.value.replace(/\s*[\r\n]+\s*/g, " ");
    p.form[key] = n.value; grow(n); fieldRight(p, id); formTouch(p); } });
  n.value = p.form[key];
  n.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (!$("#panel-save").disabled) saveTask(); } });
  return n;
}
function grow(n) {
  const side = $("#task-panel"), y = side ? side.scrollTop : 0;
  n.style.height = "auto";
  n.style.height = n.scrollHeight + n.offsetHeight - n.clientHeight + "px";
  if (side && side.scrollTop !== y) side.scrollTop = y;
}
const growAll = () => { document.querySelectorAll("#task-form .line-box").forEach(grow); headTitle(); };
window.addEventListener("resize", growAll);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(growAll);
// "Friday, 25 Dec 2026": the browser writes the date in the box its own way (12/25/2026 on an American device)
const dayWords = (s) => tr(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(s + "T00:00:00Z").getUTCDay()]) + ", " + fmtDate(s);
const yearFits = (s) => { const y = Number(String(s).slice(0, -6)); return y >= 2020 && y <= 2099; };
// What keeps the form from being saved: { a field's id: what to say }. A date nobody has touched here is let be, whatever it is.
function formWrong(p) {
  const out = {}, due = $("#t-due");
  if (blank(p.form.title)) out["t-title"] = () => tr("Give the task a title.");
  if ((due && due.validity.badInput) || (p.form.due_on && p.form.due_on !== p.base.due_on && !yearFits(p.form.due_on))) out["t-due"] = () => tr("Check the date: it needs a day, a month and a year from 2020 to 2099.");
  return out;
}
// Said under the box, in place: the box stays, with whatever part of a date stands in it.
function fieldSay(n, why) {
  const old = n.parentNode.querySelector(".form-err");
  if (old) old.remove();
  markInvalid(n, !!why);
  if (why) n.after(el("p", { class: "form-err", role: "alert", id: n.id + "-err", text: said(why) }));
}
function fieldRight(p, id) { if (p.wrong[id]) { delete p.wrong[id]; fieldSay($("#" + id), null); } }

/* A sensitive task is not given to somebody who cannot see it, and does not name one under "With" either. The service tells who can
   (people[].sensitive, to those who can themselves; nothing there: not known), and refuses it too. Either way the same small window says
   so, and the box goes back. "With" is typed: capitals do not count, and a name that is nobody on the list cannot see the task (tsk_save). */
const peopleAll = () => (S.doc && S.doc.people) || [], nameKey = (v) => plain(v).toLowerCase();
const cannotSee = (name) => peopleAll().some((x) => x.name === name && x.sensitive === false);
const withCannotSee = (name) => !!nameKey(name) && peopleAll().some((x) => "sensitive" in x) && !peopleAll().some((x) => nameKey(x.name) === nameKey(name) && x.sensitive);
// names: one, or the owner and the person under "With"
const wrongPerson = (names, back) => askWindow({ title: tr(names[1] ? "Not the right people" : "Not the right person"), body: el("p", { class: "kit-calm", id: "wrong-person",
  text: names[1] ? tr("{a} and {b} cannot see sensitive tasks. Choose other people.", { a: names[0], b: names[1] }) : tr("{who} cannot see sensitive tasks. Choose another person.", { who: names[0] }) }),
  actions: [{ label: tr("OK"), primary: true }], onClose: back });
/* "With" is asked about when the person leaves the box, and on Save; not at every letter. A wrong name goes back to what stood there
   before (withWas), and the keyboard goes back into the box. In the form of a task that somebody archived meanwhile nobody is asked and
   the name stays, to be copied; after Restore the next Save asks. → true: the window is open, nothing is to be sent. */
function withWrong(p) {
  const was = p.withWas, now = p.form.helper, box = $("#t-helper");
  if (was === null || shut(p)) return false;
  if (!p.form.sensitive || plain(now) === plain(was) || !withCannotSee(now)) { p.withWas = document.activeElement === box ? now : null; return false; }
  box.focus({ preventScroll: true });
  wrongPerson([plain(now)], () => {
    if (S.panel !== p || !p.form || shut(p)) return;
    p.withWas = null;
    if (p.form.helper === now) p.form.helper = was;
    const n = $("#t-helper");
    if (n) { n.value = p.form.helper; grow(n); }
    formTouch(p);
  });
  return true;
}
// The box was left: by the press on another button, whose own work comes first (Cancel drops the name, × asks its own question).
const withLeft = (p) => setTimeout(async () => { await calm(); const box = $("#t-helper"); if (S.panel === p && p.edit && !p.busy && box && document.activeElement !== box && !kitDlgOpen()) withWrong(p); }, 200);
// The service refused it. what: whom (the owner, or "With"). That name goes back to what it was when this person has changed it, else the mark.
const REFUSED = { "That person cannot see sensitive tasks. Choose another person.": "owner", 'The person under "With" cannot see sensitive tasks. Choose another person.': "helper" };
function refusedPerson(p, sent, what) {
  const k = plain(sent[what]) !== plain(p.base[what]) ? what : "sensitive";
  wrongPerson([plain(sent[what])], () => { if (S.panel !== p || shut(p)) return; if (p.form[k] === sent[k]) p.form[k] = p.base[k]; p.withWas = null; renderPanel(); });
}

// Every box writes into p.form as it is at that moment, never into the form it was drawn from: an answer may have put another in its place.
function drawForm(p, say) {
  const t = p.task, f = p.form, isNew = !t, ribbon = p.ribbon, touch = () => formTouch(p);
  const title = lineBox(p, "title", "t-title", 200, tr("What needs doing?"));
  title.setAttribute("aria-required", "true");
  const scope = el("select", { id: "t-scope", onchange: (e) => { p.form.scope_id = Number(e.target.value); touch(); } },
    scopesOf(ribbon).map((s) => el("option", { value: String(s.scope_id), selected: s.scope_id === f.scope_id ? true : null, text: LANG === "ru" ? s.name_ru : s.name_en })));
  // Without the manage right a person may hold the task or hand it to nobody else: the list is the owner as it is, and themselves.
  const names = peopleOf(ribbon);
  const ownerOptions = me().manage ? names.slice() : [S.name];
  if (f.owner && !ownerOptions.includes(f.owner)) ownerOptions.unshift(f.owner);
  const owner = el("select", { id: "t-owner", onchange: (e) => {
    const who = e.target.value;
    if (p.form.sensitive && cannotSee(who)) { wrongPerson([who], () => { const n = $("#t-owner"); if (n && S.panel === p) n.value = p.form.owner; }); return; }
    p.form.owner = who; touch(); } },
    (me().manage ? [el("option", { value: "", selected: !f.owner ? true : null, text: tr("Nobody") })] : []).concat(
      ownerOptions.map((n) => el("option", { value: n, selected: n === f.owner ? true : null, text: n }))));
  const helper = lineBox(p, "helper", "t-helper", 80, tr("Anyone helping (optional)"));
  helper.addEventListener("focus", () => { if (p.withWas === null) p.withWas = p.form.helper; });
  helper.addEventListener("blur", () => withLeft(p));
  const inWords = () => (p.form.due_on && yearFits(p.form.due_on) ? dayWords(p.form.due_on) : ""), words = el("p", { class: "small due-words", id: "t-due-words", text: inWords() });
  const due = el("input", { type: "date", id: "t-due", value: f.due_on, "aria-describedby": "t-due-err t-due-words", oninput: (e) => { p.form.due_on = e.target.value; words.textContent = inWords(); fieldRight(p, "t-due"); touch(); } });
  const seg = (id, label, value, options, on) => el("div", { class: "field" }, el("span", { class: "lbl", id: id + "-l", text: label }),
    el("div", { class: "seg", id, role: "group", "aria-labelledby": id + "-l" }, options.map(([v, text]) =>
      el("button", { type: "button", class: "btn", "data-v": v, "aria-pressed": v === value ? "true" : "false", onclick: () => { on(v); renderPanel(); }, text }))));
  const notes = el("textarea", { id: "t-notes", rows: "4", maxlength: "8000", oninput: (e) => { p.form.notes = e.target.value; touch(); } }); notes.value = f.notes;
  const piece = lineBox(p, "piece_ref", "t-piece", 80, tr("Catalogue reference (optional)"));
  const pieceLink = t && t.piece_ref ? xtLink(el("a", { class: "small link", id: "t-piece-link", href: pieceHref(t.piece_ref), text: tr("Open in the Catalogue") })) : null;
  const sensitive = ribbon === "backoffice" && me().sensitive ? el("label", { class: "check" },
    el("input", { type: "checkbox", id: "t-sensitive", checked: f.sensitive ? true : null, onchange: (e) => {
      const o = p.form.owner, w = plain(p.form.helper), who = [cannotSee(o) && o, withCannotSee(w) && !(cannotSee(o) && nameKey(o) === nameKey(w)) && w].filter(Boolean);
      if (e.target.checked && who.length) { wrongPerson(who, () => { const n = $("#t-sensitive"); if (n && S.panel === p) n.checked = p.form.sensitive; }); return; }
      p.form.sensitive = e.target.checked; touch(); } }), el("span", { text: tr("Sensitive: seen only by those with that right") })) : null;
  const form = el("form", { class: "task-form", id: "task-form", novalidate: true, onsubmit: (e) => { e.preventDefault(); saveTask(); } },
    panelNotes(p),
    el("h2", { class: "h2", text: tr(isNew ? "New task" : "Edit the task") }),
    field("t-title", tr("Title"), title),
    el("div", { class: "two" }, field("t-scope", tr("Scope"), scope), field("t-owner", tr("Owner"), owner)),
    el("div", { class: "two" }, field("t-due", tr("Due"), due, words), field("t-helper", tr("With"), helper)),
    seg("t-status", tr("Status"), f.status, STATUSES.map(([v, l]) => [v, tr(l)]), (v) => { p.form.status = v; }),
    seg("t-priority", tr("Priority"), f.priority, [["normal", tr("Normal")], ["high", tr("High")]], (v) => { p.form.priority = v; }),
    field("t-notes", tr("Notes"), notes),
    el("div", { class: "field", id: "t-checklist" }, el("span", { class: "lbl", text: tr("Checklist") }), stepList(p), shut(p) && !pendingStep(p) ? null : stepAdd(p, say)),
    clientField(p, touch),
    field("t-piece", tr("Piece"), piece, pieceLink),
    sensitive,
    el("p", { class: "form-err", role: "alert", id: "panel-err", hidden: p.err ? null : true, text: said(p.err) }),
    el("div", { class: "form-foot" },
      el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: saveOff(p) ? true : null, text: p.busy ? tr("Saving…") : tr(isNew ? "Add the task" : "Save changes") }),
      el("button", { type: "button", class: "btn", id: "panel-cancel", disabled: p.busy ? true : null, onclick: cancelEdit, text: tr("Cancel") })),
    // Save stayed open because the form changed while it ran: that typing is not saved yet (the head says so too, #head-unsaved)
    p.told.form && !p.busy ? el("p", { class: "small", role: say, id: "t-save-pending", hidden: !formDirty(p), text: tr("Changes made while saving are not saved yet") }) : null);
  for (const n of [title, due]) if (p.wrong[n.id]) fieldSay(n, p.wrong[n.id]);
  if (shut(p)) formShut(form);
  return form;
}
// Archived by somebody else while the form is open: what was typed stays, to be read and copied, and nothing can be changed. Cancel
// leads back to reading; Restore, for a manager, opens it all again (the form is drawn anew).
function formShut(form) {
  for (const n of form.querySelectorAll("input, textarea, select, button"))
    if (n.matches("textarea, input:not([type=checkbox])")) n.readOnly = true; else if (!n.matches("#panel-cancel, #panel-restore")) n.disabled = true;
}
// The clients in the form: names and the search only with CRM access.
function clientField(p, touch) {
  const f = p.form;
  if (!me().crm) {
    const n = f.clients.length;
    return n ? el("div", { class: "field", id: "t-clients" }, el("span", { class: "lbl", text: tr("Clients") }),
      el("p", { class: "small" }, el("span", { class: "tag info client-tag", text: n === 1 ? tr("Client attached") : tr("{n} clients attached", { n }) }), " ", tr("Client names are shown to people with CRM access."))) : null;
  }
  const first = el("ul", { class: "found", id: "t-found" });
  const drawFound = (list) => {
    const res = list || $("#t-found");               // the form may have been drawn again since the search went out
    if (!res) return;
    res.innerHTML = "";
    if (!p.found || shut(p)) return;
    if (!p.found.length) { res.append(el("li", { class: "small", text: tr("No client found.") })); return; }
    for (const c of p.found.filter((x) => !p.form.clients.some((y) => y.client_id === x.client_id))) {
      res.append(el("li", {}, el("button", { type: "button", class: "btn found-pick", onclick: () => { p.form.clients.push({ client_id: c.client_id, name: c.name }); p.find = ""; p.found = null; touch(); renderPanel(); } },
        el("span", { text: c.name || c.client_id }), el("span", { class: "small", text: c.client_id }))));
    }
  };
  const find = el("input", { type: "search", id: "t-client-q", value: p.find, placeholder: tr("Find a client by name or reference"), "aria-label": tr("Find a client by name or reference"), autocomplete: "off",
    oninput: (e) => {
      const said = p.find = e.target.value, q = said.trim(), last = () => p.find === said && S.panel === p;
      if (q.length < 2) { p.found = null; drawFound(); return; }
      setTimeout(async () => {
        if (!last()) return;
        try { const r = await api("client_search", { q }); if (last()) { p.found = r.clients || []; drawFound(); } }
        catch (err) { const res = $("#t-found"); if (last() && res) { res.innerHTML = ""; res.append(el("li", { class: "form-err", role: "alert", text: err.say() })); } }
      }, 250);
    } });
  drawFound(first);
  return el("div", { class: "field", id: "t-clients" }, el("span", { class: "lbl", text: tr("Clients") }),
    f.clients.length ? el("ul", { class: "chips" }, f.clients.map((c) => el("li", { class: "chip" },
      xtLink(el("a", { href: clientHref(c.client_id), title: tr("Open the client's card"), text: c.name || c.client_id })),
      shut(p) ? null : el("button", { type: "button", class: "btn subtle chip-x", "aria-label": tr("Remove the client") + ": " + (c.name || c.client_id), onclick: () => { p.form.clients = p.form.clients.filter((x) => x.client_id !== c.client_id); touch(); renderPanel(); }, text: "×" })))) : null,
    findBox(find), first);
}

/* ------------------------------------------ comments, history, the archive */
function drawComments(p, say) {
  const t = p.task, ro = !!t.archived, box = !ro || pendingComment(p), list = t.comment_list || [];      // what was begun before it was archived can still be sent
  // While a comment is on its way, each edit moves its place in the box (p.sentAt) or, when it falls inside it, drops it.
  let pre = null;
  const cIn = el("textarea", { id: "t-comment", rows: "2", maxlength: "4000", placeholder: tr("Write a comment…"), "aria-label": tr("Add a comment"),
    oninput: (e) => {
      const was = p.comment, now = e.target.value;
      if (p.sentAt) p.sentAt = shiftSpan(p.sentAt, editSpan(was, now, pre, e.inputType), now.length - was.length);
      pre = null;
      p.comment = now; if (!pendingComment(p)) { p.told.comment = false; const n = $("#t-comment-pending"); if (n) n.remove(); } } });
  cIn.value = p.comment;
  cIn.addEventListener("beforeinput", (e) => { pre = { v: e.target.value, a: e.target.selectionStart, b: e.target.selectionEnd }; });
  const send = el("button", { type: "button", class: "btn primary", id: "t-comment-send", disabled: p.sending !== null ? true : null, text: tr("Send"), onclick: () => sendComment(p) });
  return frame(el("h3", { class: "h2", text: tr("Comments") }), list.length ? String(list.length) : null, [
    list.length ? el("ul", { class: "comment-list" }, list.map((c) => el("li", { class: "comment" },
      el("div", { class: "small" }, el("b", { text: c.author }), el("span", { text: fmtDate(c.at) + ", " + fmtTime(c.at) })), el("p", { text: c.body })))) : el("p", { class: "small", text: tr("No comments yet.") }),
    box ? el("div", { class: "add-row top" }, cIn, send) : null,
    box && p.cerr ? el("p", { class: "form-err", role: "alert", id: "t-comment-err", text: said(p.cerr) }) : null,
    // the text on its way is not "not sent": it is being sent
    box && p.told.comment ? el("p", { class: "small", role: say, id: "t-comment-pending", text: tr(p.sending !== null && p.comment === p.sending ? "Sending…" : "Comment not sent yet") }) : null,
    el("details", { class: "history", id: "t-history", open: p.hist ? true : null, ontoggle: (e) => { if (e.target.open !== p.hist) histOpen(p, e.target.open); } }, el("summary", { text: tr("History") }),
      p.histErr ? el("p", { class: "small", role: "status", text: said(p.histErr) }) : null,
      el("ul", {}, (t.history || []).map((h) => el("li", { class: "small", text: fmtDate(h.at) + ", " + fmtTime(h.at) + " · " + h.actor + " · " + histWords(h) })))),
    el("p", { class: "small added-by" }, tr("Added by {who}, {when}", { who: t.created_by, when: fmtDate(t.created_at) }), t.from_board ? [". ", el("span", { class: "from-board", text: tr("From the Weekly Board.") })] : null),
    !ro && me().manage ? el("button", { type: "button", class: "btn quiet", id: "panel-archive", onclick: archiveTask, text: tr("Archive") }) : null], { id: "t-comments" });
}
// Unfolded, the history is asked for again: an answer to a save does not bring its newest line.
async function histOpen(p, open) {
  p.hist = open; p.histErr = null;
  if (open && !(await panelAgain(p)) && S.panel === p) { p.histErr = () => tr("The newest changes could not be read."); renderPanel(); }
}
// A line of the history in words. The service writes what was changed as short names, a status with its value ("status:in_progress").
// A name this page does not know is left out rather than printed as a code.
const HIST_DID = { created: "created", changed: "changed", archived: "archived", restored: "restored", carried_over: "brought over from the Weekly Board", suggestion_accepted: "added from a suggestion" };
const HIST_WHAT = { title: "title", scope: "scope", owner: "owner", helper: "who helps", due: "due date", priority: "priority", status: "status", notes: "notes", piece: "piece", sensitive: "sensitive mark", clients: "clients", checklist: "checklist" };
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
function histWords(h) {
  const list = (h.what && Array.isArray(h.what.changed) ? h.what.changed : []).map((x) => String(x).split(":")).filter(([k]) => own(HIST_WHAT, k))
    .map(([k, v]) => tr(HIST_WHAT[k]) + (k === "status" && STATUSES.some((s) => s[0] === v) ? " (" + statusName(v) + ")" : ""));
  return tr(own(HIST_DID, h.action) || "changed") + (list.length ? ": " + list.join(", ") : "");
}
// Where an edit fell in the comment box: [x, y) of the text before it, replaced by what is there now. Taken from the
// selection before the edit when that fits (a letter typed, a delete, a paste over a selection), else from the longest
// common start and end (a change made by script, an undo, an IME commit, an autocorrect): then the third value is true,
// as text added at an edge of the sent text may as well belong on its other side.
function editSpan(was, now, pre, kind) {
  const d = now.length - was.length;
  const fits = (x, y) => x >= 0 && y <= was.length && x <= y && y - x + d >= 0 && was.slice(0, x) === now.slice(0, x) && was.slice(y) === now.slice(now.length - (was.length - y));
  if (pre && pre.v === was && pre.a !== null && pre.a !== undefined) {
    let x = pre.a, y = pre.b;
    if (x === y && d < 0) { if (/Backward/.test(kind || "")) x = y + d; else y = x - d; }
    if (fits(x, y)) return [x, y, false];
  }
  let x = 0; while (x < was.length && x < now.length && was[x] === now[x]) x++;
  let k = 0; while (k < was.length - x && k < now.length - x && was[was.length - 1 - k] === now[now.length - 1 - k]) k++;
  return [x, was.length - k, true];
}
// The place of the text on its way after an edit: moved by an edit wholly in front of it (typing at its very start counts),
// kept by one wholly after it (typing at its very end counts), lost (null) when the edit touches it. An edit only guessed
// from the text (span[2]) that touches an edge of it is lost too: the box is then kept exactly as it is.
function shiftSpan(r, span, d) {
  const guess = !!span[2];
  if (guess ? span[1] < r.s : span[1] <= r.s) return { s: r.s + d, e: r.e + d };
  if (guess ? span[0] > r.e : span[0] >= r.e) return r;
  return null;
}
// Send: the comment goes at once, by itself. The text on its way is marked (a redraw keeps Send off) and its place in the
// box is followed through every edit (p.sentAt), and only that text leaves the box when it lands: what was typed
// meanwhile stays. If the sent text itself was edited or replaced meanwhile, the box is kept exactly as it is. A failed
// Send keeps everything. After a lost answer the comments are read first: what is there already is not sent again.
// The service keeps the line breaks at a comment's ends, so both sides are compared without them.
const commentThere = (t, lost) => (t.comment_list || []).some((c) => c.author === S.name && c.body.trim() === lost.body && !lost.known.has(c.comment_id));
function sendComment(p) {
  const t = p.task;
  if (!t || p.sending !== null || S.panel !== p) return;
  if (blank(p.comment)) { const n = $("#t-comment"); if (n) n.focus(); return; }
  const sent = p.comment, body = sent.trim();
  p.sending = sent; p.sentAt = { s: 0, e: sent.length }; p.cerr = null;
  const b = $("#t-comment-send"), why = $("#t-comment-err"); if (b) b.disabled = true; if (why) why.remove();
  const over = () => { p.sending = null; const span = p.sentAt; p.sentAt = null; return span; };
  saveRun({ panel: p,
    send: async () => {
      if (p.lost) {
        const now = await readFirst(api("task", { task_id: t.task_id }), true);
        const lost = p.lost; p.lost = null;
        if (commentThere(now, lost) && lost.body === body) return now;
      }
      p.lost = { body, known: new Set((p.task.comment_list || []).map((c) => c.comment_id)) };
      const r = await api("comment", { task_id: t.task_id, body: sent });
      p.lost = null;
      return r;
    },
    look: async () => { const now = await api("task", { task_id: t.task_id }); if (!commentThere(now, p.lost)) return null; p.lost = null; return now; },
    failed: (e) => {
      over();
      if (!mayBeSaved(e) && !e.unsent) p.lost = null;                    // refused: it is not there
      if (S.panel !== p) { tellStay(t.task_id, t.title, e); return; }
      p.cerr = whyNot(e);
      renderPanel();
    },
    took: (r) => { commentTook(p, r, sent, over()); } });
}
// Only the text that was sent leaves the box, from where it now stands (with the blank that followed it, when it stood at
// the start or after a blank: "x" + sent + " y" leaves "x y"). If the sent
// part itself was edited or replaced meanwhile the box is kept exactly as it is.
function commentTook(p, r, sent, span) {
  const here = S.panel === p, now = p.comment;
  let at = -1, cut = 0;
  if (here) {
    if (span && now.slice(span.s, span.e) === sent) at = span.s;
    if (at >= 0) {
      const rest = now.slice(at + sent.length);
      cut = sent.length + (at === 0 || /\s/.test(now[at - 1]) ? rest.length - rest.replace(/^\s+/, "").length : 0);
      p.comment = now.slice(0, at) + now.slice(at + cut);
    }
  }
  const a = document.activeElement, in_ = here && a && a.id === "t-comment", s0 = in_ ? a.selectionStart : 0, e0 = in_ ? a.selectionEnd : 0;
  const move = (x) => (at < 0 || x <= at ? x : Math.max(at, x - cut));
  const drawn = putTask(r);                        // the list, and the open task with its comments
  renderAll();
  if (!here) return;
  if (!drawn) renderPanel();
  if (in_) { const n = $("#t-comment"); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(move(s0), move(e0)); } catch (e) { /* no caret */ } } }
}
// A tick on a saved step goes at once. Until it is answered it stays as the person put it, whatever is drawn meanwhile.
function tickStep(p, id, done) {
  const t = p.task, over = () => { if (p.ticks.get(id) === done) p.ticks.delete(id); }, step = (x) => x.checklist.find((c) => c.item_id === id);
  p.ticks.set(id, done);
  saveRun({ panel: p, send: () => api("tick", { item_id: id, done }), look: lookAt(t.task_id, (x) => !!step(x) && step(x).done === done),
    took: (r) => { over(); putTask(r); renderAll(); },
    failed: (e) => {
      over();
      const c = p.form.checklist.find((x) => x.item_id === id); if (c && !p.ticks.has(id)) c.done = !done;
      if (S.panel === p) renderPanel();
      const what = (c || step(t) || { body: t.title }).body;
      if (!notThere(e)) tellStay(t.task_id, what, e);
      else if (!step(p.task)) toastStay(what + ": " + tr("This step is no longer in the checklist."), t.task_id);          // the task is there and the step is not: somebody has taken it away
      else toastStay(tr(NOT_THERE));               // the step, or the whole task, and it could not be read again: no words of either
    } });
}
/* Save saves the task, never a comment. A new task goes whole. For one that is on file it is read again first, and only what
   this person changed is sent (saving.js: meet); a field somebody else has changed too is asked about. Afterwards the task is there
   to be read, with its new values (a new one takes its id and its steps' ids). With a comment or a step still pending the lines say
   so. When the form was changed while Save ran it stays open: what was typed meanwhile stays, not saved yet, and a second Save
   changes that task and makes no other. A Save that makes the task "Done" says so in the bar with Undo, as "Done" in reading does
   (doneBar, lists.js). In reading the same Save sends the steps that were added there, quietly; one added while it
   runs goes next. */
function saveTask() {
  const p = S.panel;
  if (!p || p.busy || !p.form) return;
  const quiet = !p.edit;
  let last = null;                                 // the status is changed: is it still the last one pressed for this task?
  if (!quiet) {
    p.wrong = formWrong(p);
    for (const id of ["t-title", "t-due"]) { const n = $("#" + id); if (n) fieldSay(n, p.wrong[id]); }
    const first = $("#" + Object.keys(p.wrong)[0]);
    if (first) { first.focus(); return; }
    if (withWrong(p)) return;
    kitUndoClear();                                // another action: the one before stands
    if (p.task && p.form.status !== p.base.status) last = pressOver(p);
  }
  const isNew = !p.task;
  p.saving = { base: copyForm(p.base), form: copyForm(p.form) };
  p.busy = true; p.err = null;
  renderPanel();
  saveRun({ panel: p, send: () => (p.task ? sendChange(p) : sendNew(p)), look: () => p.saving.sent.look(),
    took: (r) => saveTook(p, r, isNew, quiet, last),
    failed: (e) => {
      const s = p.saving, title = s.form.title.trim();
      p.busy = false;
      readIn(p);
      if (s.sent) p.unsure = mayBeSaved(e) && !e.unsent ? s.sent : null;          // refused: nothing was stored
      p.saving = null;
      const gone = () => tellStay(p.id, title, e);
      if (S.panel !== p) { gone(); return; }
      if (p.task) addrNamed(p);
      // a question may be open over the task by now: the window waits for its answer
      if (own(REFUSED, e.message)) { renderPanel(); kitDlgAfter(() => { if (S.panel === p) refusedPerson(p, s.form, REFUSED[e.message]); else if (!S.locked) gone(); }); return; }
      p.err = whyNot(e);
      if (p.unsure) p.unsure.why = p.err;
      if (quiet && p.waits) p.waits.err = p.err;
      renderPanel();
    } });
}
// Read before anything is sent: when that fails nothing has gone out. unsure: but something may have before.
const readFirst = (asked, unsure) => asked.catch((e) => { e.unsent = true; e.unsure = !!unsure && !notThere(e); throw e; });
async function sendNew(p) {
  const s = p.saving, was = p.unsure, f = s.form;
  if (was) {
    // an earlier press had no answer: the task may be there. Then it is changed to what the form says now, not added again.
    const got = await readFirst(findNew(was), true);
    if (got) { s.id = got.task_id; s.base = copyForm(was.form); return sendChange(p); }
  }
  const out = { title: f.title, scope_id: f.scope_id, owner: plain(f.owner), helper: plain(f.helper), due_on: f.due_on, priority: f.priority, status: f.status, notes: f.notes, piece_ref: f.piece_ref,
    checklist: f.checklist.map((c) => ({ item_id: null, body: c.body, done: c.done })) };
  if (me().crm) out.clients = f.clients.map((c) => c.client_id).filter(Boolean);
  if (p.ribbon === "backoffice" && me().sensitive) out.sensitive = f.sensitive;
  const known = was ? was.known : new Set(((S.doc && S.doc.tasks) || []).map((t) => t.task_id));
  s.sent = { form: f, sent: { steps: newSteps(f) }, out, known, look: () => findNew(s.sent) };
  return api("save", { task: out });
}
/* The new task whose answer never came: added by this person, not there before, and with everything it was sent with, but for what its
   history says was changed since (by a colleague, or by this person in the list). tasks: the lists as they have just been read */
async function findNew(u, tasks) {
  const mine = (tasks || (await api("snapshot")).tasks).filter((t) => !u.known.has(t.task_id) && t.created_by === S.name);
  for (const t of mine) if (stands(t, u.out)) return t;
  for (const t of mine) { const x = await api("task", { task_id: t.task_id }); if (stands(x, u.out, changedSince(x))) return x; }
  return null;
}
/* A change. The task is read, what this person changed is sorted out from what others did, and only that is sent. While somebody else's
   change of the same field is asked about the task may move again: after the answer it is read once more, and a field that has another
   value by then is asked about again. */
async function sendChange(p) {
  const id = p.saving.id || p.task.task_id, picked = new Map();
  for (;;) {
    const lost = p.unsure && p.unsure.sent, now = await readFirst(api("task", { task_id: id }), lost), s = p.saving, there = formOf(now);
    s.read = now;
    const at = rebase(s.base, s.form, there, lost), { out, clash } = meet(at.base, at.form, there, picked);
    if (!clash.length) {
      if (!Object.keys(out).length) return Object.assign({}, now, { nothing: picked.size > 0 });
      s.sent = { sent: Object.assign({}, out, { steps: newSteps(at.form) }), out, look: async () => { const t = await api("task", { task_id: id }); return stands(t, out) ? t : null; } };
      return Object.assign({}, now, await api("save", { task: Object.assign({ task_id: id }, out) }));
    }
    await calm();
    if (S.locked || S.panel !== p) return false;
    readIn(p);
    p.busy = false; renderPanel();                 // in use again under the question, so that the keyboard finds its place afterwards
    const answer = await askClash(clash, at.form, now);
    if (!answer || S.locked || S.panel !== p) { p.saving = null; return false; }
    p.busy = true; renderPanel();
    for (const k of clash) picked.set(k, { theirs: plain(there[k]), mine: answer === "mine" });
  }
}
// What a Save has read on its way comes into the open task when that Save does not end it.
function readIn(p) {
  const now = p.saving.read;
  if (!now) return;
  p.saving.read = null;
  if (!p.task) p.base = copyForm(p.unsure.form);    // the new task of an earlier press, found
  follow(p, now); p.unsure = null;
}
function saveTook(p, r, isNew, quiet, last) {
  const nothing = r.nothing, here = S.panel === p, s = p.saving;
  // done by this Save (or by the one before it, whose answer never came); and the names of all that was sent
  const was = !isNew && last && last() && s.base.status !== "done" && s.form.status === "done" && r.status === "done" ? Object.assign({}, r, { status: s.base.status }) : null;
  const sent = Object.keys(Object.assign({}, p.unsure && p.unsure.out, s.sent && s.sent.out));
  delete r.nothing;
  p.busy = false; p.saving = null; p.unsure = null;
  let more = false, next = false;
  if (here) {
    // what was sent is what the form is compared with now: what was typed while Save ran stays, and so does the question about a
    // field that somebody else has changed meanwhile
    p.base = s.form; p.unsure = { sent: { steps: newSteps(s.form) } };
    follow(p, r); p.unsure = null;
    more = formDirty(p); next = newSteps(p.form).some((c) => !newSteps(s.form).some((x) => x.k === c.k));
    addrNamed(p);
    if (!quiet) { p.told = { comment: pendingComment(p), step: pendingStep(p), form: more }; p.said = false; }
  }
  if (was) { holdRow(was); rest(p.id, 0); }
  putRow(r);
  if (was) doneBar(was, r, sent.some((k) => k !== "status"));
  if (!quiet && p.waits) p.waits.steps = [];       // what was taken away in the form is taken away for good
  const plain = isNew ? "Task added." : "Saved.", says = nothing ? (more ? "Changes made while saving are not saved yet" : "Nothing to save. The task stays as it is.") : here ? savedSay(p, plain) : plain;
  if ((!quiet || !here) && !(was && says === plain)) toast(tr(says));          // the bar says it already
  renderAll();
  if (!here) return;
  if (p.hist) panelAgain(p);
  // Typing in the form while Save ran keeps the form open: that typing is not saved yet.
  if (quiet || more) { renderPanel(); if (quiet && !p.edit && next) saveTask(); return; }
  const at = document.activeElement, typing = !!at && at.id === "t-comment";      // a comment begun meanwhile: the caret stays in it
  if (typing) { p.edit = false; renderPanel(); return; }
  panelMode(p, false);
  // what is not sent or added yet: the keyboard is in it, and the line that says so is in sight
  const left = pendingStep(p) ? "#t-step" : pendingComment(p) ? "#t-comment" : null, line = left && $(left + "-pending");
  if (left) $(left).focus();
  if (line) line.scrollIntoView({ block: "nearest" });
}
// Archive. What the person has agreed to drop goes with the task; what they type while it is on its way keeps the task open, read
// only, with Restore beside it.
async function archiveTask() {
  const p = S.panel;
  if (!p || !p.task) return;
  // typing not yet saved, sent or added: the unsaved question first, then the archive's own
  if (panelDirty() && !(await kitUnsavedAsk(LANG))) return;
  if (S.panel !== p) return;
  if (!(await kitConfirm({ title: tr("Archive this task?"), body: tr("It leaves every list. It is kept, and a manager can restore it."), ok: tr("Archive"), lang: LANG }))) return;
  if (S.panel !== p || !p.task) return;
  const t = p.task, id = t.task_id, agreed = typed();
  saveRun({ panel: p, send: () => api("archive", { task_id: id, on: true }), look: lookAt(id, (x) => x.archived),
    took: (r) => {
      restored.delete(id);
      if (S.panel === p) { if (typedMore(agreed)) { p.told = { comment: pendingComment(p), step: pendingStep(p), form: false }; p.said = false; } else dropPanel(); }
      putTask(r); toast(tr("Archived.")); renderAll();
    },
    failed: (e) => { if (S.panel !== p) { tellStay(id, t.title, e); return; } p.err = whyNot(e); renderPanel(); } });
}
