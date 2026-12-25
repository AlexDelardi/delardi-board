/* Delardi Task tracker — task.js
   One task: opening it, adding one, the form, the comment, Save and Archive. */
/* -------------------------------------------------------------- task panel
   One panel to add a task and to change one. The fields are a form with a Save button; a tick on a saved step and a
   comment go at once. Leaving with unsaved changes asks first. */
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
     form (what stands in the form), base (what it is compared with: the task as it was opened, or as it has moved since where
       nothing was typed), orig (base as a text: formKey)
     busy (loading, or its form is being saved), sentKey (the form being saved), running (how many of its requests are on their way),
     err (why it was not loaded or saved), unsure ({ form, known }: a save whose answer never came, and the tasks known before it)
     comment, step (typed, not sent, not added), sending, sentAt (the comment on its way and its place in the box),
     cerr (why it was not sent), lost ({ body, known }: a comment whose answer never came, and the comments known before it)
     ticks (steps ticked here and not answered yet), found (the clients found), told, said (what is pending after a Save, and
     whether it was read out) */
function newPanel(o) {
  return Object.assign({ id: null, task: null, ribbon: S.ribbon, form: null, base: null, orig: "", busy: false, sentKey: "", running: 0, err: null, unsure: null,
    comment: "", step: "", sending: null, sentAt: null, cerr: null, lost: null, ticks: new Map(), found: null, told: { comment: false, step: false, form: false }, said: true }, o);
}
// The task as it was read becomes what the form is compared with.
function panelBase(p, t) {
  p.task = t; p.id = t.task_id; p.ribbon = t.ribbon;
  p.base = formOf(t); p.form = formOf(t); p.orig = formKey(p.base);
}
// The task on file has moved (a tick, a comment, a button of the list, somebody else): what is typed stays, the rest follows.
function panelTake(t) {
  const p = S.panel;
  if (!p || !p.task || p.task.task_id !== t.task_id || olderThan(t, p.task)) return false;
  p.task = Object.assign({}, p.task, t);
  const at = rebase(p.base, p.form, formOf(p.task), null, p.ticks);
  p.base = at.base; p.form = at.form; p.orig = formKey(p.base);
  renderPanel();
  return true;
}
// A link from a task's panel to another tool's page (the client's page in the CRM, the Catalogue): the page it opens
// offers "Back to task" (ui/back.js), and Back opens this task again (boot: kitBackReturned). Typing in the panel asks first.
const xtLink = (a) => kitBackLink(a, { from: TOOL_ID, thing: "task", lang: () => LANG, before: () => mayLeave(true, typed()).then((ok) => moving.then(() => ok)), keep: () => (S.panel && S.panel.id ? { task: String(S.panel.id) } : null) });
// Opened (address.js: openTask, or an address that names it). id: the task's, or null for a new one
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function panelOpen(id) {
  if (!id) {
    const p = S.panel = newPanel({ base: blankForm() });
    p.form = copyForm(p.base); p.orig = formKey(p.base);
    renderPanel();
    return;
  }
  const p = S.panel = newPanel({ busy: true, id });
  renderPanel();
  try {
    if (!UUID.test(id)) throw fault(400, "That task was not found.");
    const t = await api("task", { task_id: id });
    if (S.panel !== p) return;
    panelBase(p, t);
    // the list beside it is the one it stands in
    if (t.ribbon !== S.ribbon && ribbons().includes(t.ribbon) && route().name !== "archive") { S.ribbon = t.ribbon; sstore(RIBBON_KEY, t.ribbon); renderAll(); }
  } catch (e) { if (S.panel !== p) return; p.err = e.say || (() => String(e)); }
  p.busy = false;
  renderPanel();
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
    keepRow(p.id, () => { $("#main").append(side); $("#main").classList.add("with-task"); });
  }
  // what has the focus keeps it, with the caret, through the redraw (a tick or a Send answered meanwhile). A button that is off while a
  // save runs gives it to the area, and gets it back when it is on again.
  drawing = true;
  const place = same && side.wanted && document.activeElement === side ? side.wanted : focusTake(side);
  try {
    side.replaceChildren(...drawPanel(p, full));
    side.shows = p; side.full = full; side.wanted = null;
    side.setAttribute("aria-label", !p.task && !p.id ? tr("New task") : p.task ? p.task.title : tr("Tasks"));
    if (full) { side.setAttribute("role", "dialog"); side.setAttribute("aria-modal", "true"); } else { side.removeAttribute("role"); side.removeAttribute("aria-modal"); }
    if (place && !focusGive(side, place)) { side.wanted = place; side.focus({ preventScroll: true }); }
    side.scrollTop = scroll;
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
/* What stands in the area: its parts, one frame under another. full: where the task stands and × are pinned over them (css/task.css),
   else they are the head of the first frame. */
function drawPanel(p, full) {
  const t = p.task, f = p.form, isNew = !t && !p.id;
  // "not sent yet" / "not added yet": said after a Save with that text pending, until that text is sent, added or cleared;
  // announced (role=status) on the first drawing after that Save only, not again on every redraw
  if (!pendingComment(p)) p.told.comment = false;
  if (!pendingStep(p)) p.told.step = false;
  const say = p.said ? null : "status";
  p.said = true;
  const ro = !!(t && t.archived);                  // an archived task is read, not changed: Restore first
  const ribbon = p.ribbon;
  const head = el("div", { class: "panel-head" }, crumb([tr(RIBBON_NAME[ribbon] || "Tasks"), t ? scopeName(t.scope_id) : isNew ? tr("New task") : null]),
    el("button", { type: "button", class: "btn subtle close", id: "panel-close", "aria-label": tr("Close"), onclick: () => closePanel(), text: "×" }));
  const body = frame(null, null, full ? null : head, { cls: "task-main" }), parts = full ? [head, body] : [body];
  if (p.busy && !f) { body.append(loadingBox("panel-loading", tr("Loading the task…"))); return parts; }
  if (!f) { body.append(errorBox("panel-err", said(p.err))); return parts; }
  const touch = () => { const b = $("#panel-save"); if (b) b.disabled = p.busy || (!isNew && !formDirty(p)); };
  const field = (label, control, cls) => el("label", { class: "field" + (cls ? " " + cls : "") }, el("span", { class: "lbl", text: label }), control);
  const title = el("input", { type: "text", id: "t-title", maxlength: "200", value: f.title, placeholder: tr("What needs doing?"), oninput: (e) => { f.title = e.target.value; touch(); } });
  const scope = el("select", { id: "t-scope", onchange: (e) => { f.scope_id = Number(e.target.value); touch(); } },
    scopesOf(ribbon).map((s) => el("option", { value: String(s.scope_id), selected: s.scope_id === f.scope_id ? true : null, text: LANG === "ru" ? s.name_ru : s.name_en })));
  // Without the manage right a person may hold the task or hand it to nobody else: the list is the owner as it is, and themselves.
  const names = peopleOf(ribbon);
  const ownerOptions = me().manage ? names.slice() : [S.name];
  if (f.owner && !ownerOptions.includes(f.owner)) ownerOptions.unshift(f.owner);
  const owner = el("select", { id: "t-owner", onchange: (e) => { f.owner = e.target.value; touch(); } },
    (me().manage ? [el("option", { value: "", selected: !f.owner ? true : null, text: tr("Nobody") })] : []).concat(
      ownerOptions.map((n) => el("option", { value: n, selected: n === f.owner ? true : null, text: n }))));
  const helper = el("input", { type: "text", id: "t-helper", maxlength: "80", value: f.helper, placeholder: tr("Anyone helping (optional)"), oninput: (e) => { f.helper = e.target.value; touch(); } });
  const due = el("input", { type: "date", id: "t-due", value: f.due_on, oninput: (e) => { f.due_on = e.target.value; touch(); } });
  const seg = (id, label, value, options, on) => el("div", { class: "field" }, el("span", { class: "lbl", id: id + "-l", text: label }),
    el("div", { class: "seg", id, role: "group", "aria-labelledby": id + "-l" }, options.map(([v, text]) =>
      el("button", { type: "button", class: "btn", "data-v": v, "aria-pressed": v === value ? "true" : "false", onclick: () => { on(v); touch(); renderPanel(); }, text }))));
  const notes = el("textarea", { id: "t-notes", rows: "4", maxlength: "8000", oninput: (e) => { f.notes = e.target.value; touch(); } }); notes.value = f.notes;
  const piece = el("input", { type: "text", id: "t-piece", maxlength: "80", value: f.piece_ref, placeholder: tr("Catalogue reference (optional)"), oninput: (e) => { f.piece_ref = e.target.value; touch(); } });
  const pieceLink = t && t.piece_ref ? xtLink(el("a", { class: "small link", id: "t-piece-link", href: "../catalogue/#/list?q=" + encodeURIComponent(t.piece_ref), text: tr("Open in the Catalogue") })) : null;

  // checklist: a saved step ticks at once; steps added or removed here go with Save
  const stepRow = (c, i) => {
    const box = el("input", { type: "checkbox", checked: c.done ? true : null, "aria-label": c.body,
      onchange: (e) => { c.done = e.target.checked; if (c.item_id) tickStep(p, c.item_id, c.done); else touch(); } });
    return el("li", { class: "step" + (c.done ? " ticked" : "") }, el("label", { class: "step-l" }, box, el("span", { text: c.body })),
      ro ? null : el("button", { type: "button", class: "btn subtle step-x", "aria-label": tr("Remove the step") + ": " + c.body, onclick: () => { f.checklist.splice(i, 1); touch(); renderPanel(); }, text: "×" }));
  };
  const stepIn = el("input", { type: "text", id: "t-step", maxlength: "300", value: p.step, placeholder: tr("Add a step"), "aria-label": tr("Add a step"),
    oninput: (e) => { p.step = e.target.value; if (!pendingStep(p)) { p.told.step = false; const n = $("#t-step-pending"); if (n) n.remove(); } } });
  const addStep = () => { const v = p.step.trim(); if (!v) return; f.checklist.push(newStep(v)); p.step = ""; touch(); renderPanel(); const n = $("#t-step"); if (n) n.focus(); };
  stepIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addStep(); } });
  const checklist = el("div", { class: "field", id: "t-checklist" }, el("span", { class: "lbl", text: tr("Checklist") }),
    f.checklist.length ? el("ul", { class: "steps" }, f.checklist.map(stepRow)) : null,
    ro ? null : el("div", { class: "add-row" }, stepIn, el("button", { type: "button", class: "btn", id: "t-step-add", onclick: addStep, text: tr("Add") })),
    !ro && p.told.step ? el("p", { class: "small", role: say, id: "t-step-pending", text: tr("Step not added yet") }) : null);

  // clients: names and the search only with CRM access
  let clients;
  if (me().crm) {
    const res = el("ul", { class: "found", id: "t-found" });
    const drawFound = () => {
      res.innerHTML = "";
      if (!p.found) return;
      if (!p.found.length) { res.append(el("li", { class: "small", text: tr("No client found.") })); return; }
      for (const c of p.found.filter((x) => !f.clients.some((y) => y.client_id === x.client_id))) {
        res.append(el("li", {}, el("button", { type: "button", class: "btn found-pick", onclick: () => { f.clients.push({ client_id: c.client_id, name: c.name }); p.found = null; touch(); renderPanel(); } },
          el("span", { text: c.name || c.client_id }), el("span", { class: "small", text: c.client_id }))));
      }
    };
    let seq = 0;
    const find = el("input", { type: "search", id: "t-client-q", placeholder: tr("Find a client by name or reference"), "aria-label": tr("Find a client by name or reference"), autocomplete: "off",
      oninput: (e) => {
        const q = e.target.value.trim(), mine = ++seq;
        if (q.length < 2) { p.found = null; drawFound(); return; }
        setTimeout(async () => {
          if (mine !== seq || S.panel !== p) return;
          try { const r = await api("client_search", { q }); if (mine === seq && S.panel === p) { p.found = r.clients || []; drawFound(); } }
          catch (err) { if (mine === seq && S.panel === p) { res.innerHTML = ""; res.append(el("li", { class: "form-err", role: "alert", text: err.say() })); } }
        }, 250);
      } });
    clients = el("div", { class: "field", id: "t-clients" }, el("span", { class: "lbl", text: tr("Clients") }),
      f.clients.length ? el("ul", { class: "chips" }, f.clients.map((c, i) => el("li", { class: "chip" },
        c.client_id ? xtLink(el("a", { href: "../crm/#" + encodeURIComponent(c.client_id), title: tr("Open the client's card"), text: c.name || c.client_id })) : el("span", { text: tr("Client attached") }),
        ro ? null : el("button", { type: "button", class: "btn subtle chip-x", "aria-label": tr("Remove the client") + ": " + (c.name || c.client_id), onclick: () => { f.clients.splice(i, 1); touch(); renderPanel(); }, text: "×" })))) : null,
      ro ? null : find, ro ? null : res);
    drawFound();
  } else {
    const n = f.clients.length;
    clients = n ? el("div", { class: "field", id: "t-clients" }, el("span", { class: "lbl", text: tr("Clients") }),
      el("p", { class: "small" }, el("span", { class: "tag info client-tag", text: n === 1 ? tr("Client attached") : tr("{n} clients attached", { n }) }), " ", tr("Client names are shown to people with CRM access."))) : null;
  }
  const sensitive = ribbon === "backoffice" && me().sensitive ? el("label", { class: "check" },
    el("input", { type: "checkbox", id: "t-sensitive", checked: f.sensitive ? true : null, onchange: (e) => { f.sensitive = e.target.checked; touch(); } }), el("span", { text: tr("Sensitive: seen only by those with that right") })) : null;

  const err = el("p", { class: "form-err", role: "alert", id: "panel-err", hidden: p.err ? null : true, text: said(p.err) });
  const save = el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: p.busy || (!isNew && !formDirty(p)) ? true : null, text: p.busy ? tr("Saving…") : tr(isNew ? "Add the task" : "Save changes") });
  const archive = t && me().manage ? el("button", { type: "button", class: "btn quiet", id: "panel-archive", onclick: archiveTask, text: tr("Archive") }) : null;
  const fields = [
    field(tr("Title"), title),
    el("div", { class: "two" }, field(tr("Scope"), scope), field(tr("Owner"), owner)),
    el("div", { class: "two" }, field(tr("Due"), due), field(tr("With"), helper)),
    seg("t-status", tr("Status"), f.status, STATUSES.map(([v, l]) => [v, tr(l)]), (v) => { f.status = v; }),
    seg("t-priority", tr("Priority"), f.priority, [["normal", tr("Normal")], ["high", tr("High")]], (v) => { f.priority = v; }),
    field(tr("Notes"), notes),
    checklist,
    clients,
    el("div", { class: "field" }, el("label", { class: "lbl", for: "t-piece", text: tr("Piece") }), piece, pieceLink),
    sensitive];
  // Archived: the same fields inside a disabled group, nothing to save, and Restore above them.
  const form = ro
    ? el("form", { class: "task-form", id: "task-form", novalidate: true, onsubmit: (e) => e.preventDefault() }, el("fieldset", { class: "ro", disabled: true }, fields))
    : el("form", { class: "task-form", id: "task-form", novalidate: true, onsubmit: (e) => { e.preventDefault(); saveTask(); } }, fields, err, el("div", { class: "form-foot" }, save, archive),
      // Save stayed open because the form changed while it ran: that typing is not saved yet
      p.told.form && formDirty(p) && !p.busy ? el("p", { class: "small", role: say, id: "t-save-pending", text: tr("Changes made while saving are not saved yet") }) : null);
  // Restore is a manager's: anyone else (an archived task opened from a list not yet refreshed) just reads that it is archived.
  if (ro) body.append(el("div", { class: "notice archived-note", id: "panel-archived" }, el("span", { text: tr(me().manage ? "This task is archived. Restore it to change it." : "This task is archived.") }),
    me().manage ? el("button", { type: "button", class: "btn primary", id: "panel-restore", disabled: restoring.has(t.task_id) ? true : null, onclick: (e) => restoreTask(t.task_id, e.currentTarget, t.title), text: tr("Restore") }) : null));
  body.append(form);

  if (t) {
    if (t.from_board) body.append(el("p", { class: "small from-board", text: tr("From the Weekly Board.") }));
    const list = t.comment_list || [];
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
    const send = el("button", { type: "button", class: "btn", id: "t-comment-send", disabled: p.sending !== null ? true : null, text: tr("Send"), onclick: () => sendComment(p) });
    parts.push(frame(tr("Comments"), list.length ? String(list.length) : null, [
      list.length ? el("ul", { class: "comment-list" }, list.map((c) => el("li", { class: "comment" },
        el("div", { class: "small" }, el("b", { text: c.author }), el("span", { text: fmtDate(c.at) + ", " + fmtTime(c.at) })), el("p", { text: c.body })))) : el("p", { class: "small", text: tr("No comments yet.") }),
      ro ? null : el("div", { class: "add-row top" }, cIn, send),
      !ro && p.cerr ? el("p", { class: "form-err", role: "alert", id: "t-comment-err", text: said(p.cerr) }) : null,
      // the text on its way is not "not sent": it is being sent
      !ro && p.told.comment ? el("p", { class: "small", role: say, id: "t-comment-pending", text: tr(p.sending !== null && p.comment === p.sending ? "Sending…" : "Comment not sent yet") }) : null], { id: "t-comments" }));
    parts[parts.length - 1].append(el("details", { class: "history", id: "t-history" }, el("summary", { text: tr("History") }),
      el("p", { class: "small", text: tr("Added by {who}, {when}", { who: t.created_by, when: fmtDate(t.created_at) }) }),
      el("ul", {}, (t.history || []).map((h) => el("li", { class: "small", text: fmtDate(h.at) + ", " + fmtTime(h.at) + " · " + h.actor + " · " + tr(h.action)
        + (h.what && h.what.changed ? ": " + h.what.changed.filter((x) => x !== "created").join(", ") : "") })))));
  }
  return parts;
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
const commentThere = (t, lost) => (t.comment_list || []).some((c) => c.author === S.name && c.body === lost.body && !lost.known.has(c.comment_id));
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
        let now;
        try { now = await api("task", { task_id: t.task_id }); } catch (e) { e.unsent = e.unsure = true; throw e; }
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
      if (S.panel !== p) { toastStay(t.title + ": " + said(whyNot(e))); return; }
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
      toastStay((c ? c.body : t.title) + ": " + said(whyNot(e)));
    } });
}
/* Save saves the task, never a comment. A new task goes whole. For one that is on file it is read again first, and only what
   this person changed is sent (saving.js: meet); a field somebody else has changed too is asked about. With a comment or a step
   still pending, or the form changed while Save ran, the task stays open as saved (a new one takes its id and its steps' ids, so
   a second Save changes it and makes no other): what was typed meanwhile stays, and the lines say what is pending. */
function saveTask() {
  const p = S.panel;
  if (!p || p.busy) return;
  if (!p.form.title.trim()) { p.err = () => tr("Give the task a title."); renderPanel(); const n = $("#t-title"); if (n) { markInvalid(n, true); n.focus(); } return; }
  const sent = copyForm(p.form), isNew = !p.task;
  p.busy = true; p.err = null; p.sentKey = formKey(sent);
  renderPanel();
  saveRun({ panel: p, send: () => (p.task ? sendChange(p, sent) : sendNew(p, sent)), look: () => p.unsure && p.unsure.look(),
    took: (r) => { p.unsure = null; saveTook(p, sent, r, isNew); },
    failed: (e) => {
      p.busy = false;
      if (!mayBeSaved(e) && !e.unsent) p.unsure = null;                  // refused: nothing was stored
      if (S.panel !== p) { toastStay(sent.title.trim() + ": " + said(whyNot(e))); return; }
      p.err = whyNot(e);
      renderPanel();
    } });
}
// Read before anything is sent: when that fails nothing has gone out.
const readFirst = (action, body, unsure) => api(action, body).catch((e) => { e.unsent = true; e.unsure = !!unsure; throw e; });
async function sendNew(p, sent) {
  if (p.unsure) {
    // an earlier press had no answer: the task may be there. Then it is changed to what the form says now, not added again.
    const got = p.unsure.find(await readFirst("snapshot", {}, true));
    if (got) {
      const at = rebase(p.unsure.form, p.form, formOf(got), p.unsure.form), mine = rebase(p.unsure.form, sent, formOf(got), p.unsure.form);
      p.task = got; p.id = got.task_id; p.base = formOf(got); p.form = at.form; p.orig = formKey(p.base); p.unsure = null;
      p.sentKey = formKey(p.form);
      return sendChange(p, mine.form);
    }
  }
  const out = { title: sent.title, scope_id: sent.scope_id, owner: sent.owner, helper: sent.helper, due_on: sent.due_on, priority: sent.priority, status: sent.status, notes: sent.notes, piece_ref: sent.piece_ref,
    checklist: sent.checklist.map((c) => ({ item_id: null, body: c.body, done: c.done })) };
  if (me().crm) out.clients = sent.clients.map((c) => c.client_id).filter(Boolean);
  if (p.ribbon === "backoffice" && me().sensitive) out.sensitive = sent.sensitive;
  // known by what it holds, by who added it, and by not having been there before
  const known = new Set(((S.doc && S.doc.tasks) || []).map((t) => t.task_id)), find = (d) => d.tasks.find((t) => !known.has(t.task_id) && t.created_by === S.name && stands(t, out));
  p.unsure = { form: sent, find, look: async () => find(await api("snapshot")) };
  return api("save", { task: out });
}
async function sendChange(p, sent) {
  const id = p.task.task_id, base = p.base, before = p.unsure && p.unsure.form;
  const now = await readFirst("task", { task_id: id }, before), there = formOf(now);
  let at = meet(base, sent, there, before);
  if (at.clash.length) {
    p.busy = false;                                // in use again under the question, so that the keyboard finds its place afterwards
    if (S.panel === p) renderPanel();
    const answer = await askClash(at.clash, sent, now);
    if (!answer || S.locked || S.panel !== p) return false;
    p.busy = true; renderPanel();
    at = meet(base, sent, there, before, answer);
    if (!Object.keys(at.out).length) return Object.assign({}, now, { nothing: true });
  }
  if (!Object.keys(at.out).length) return now;
  const out = Object.assign({ task_id: id }, at.out);
  p.unsure = { form: sent, look: async () => { const t = await api("task", { task_id: id }); return stands(t, out) ? t : null; } };
  return Object.assign({}, now, await api("save", { task: out }));
}
function saveTook(p, sent, r, isNew) {
  const nothing = r.nothing, here = S.panel === p, more = here && formKey(p.form) !== p.sentKey;
  delete r.nothing;
  if (here) {
    // what the service now holds is what the form is compared with; what was typed while Save ran stays
    const now = formOf(r), form = rebase(sent, p.form, now, sent, p.ticks).form;
    p.task = Object.assign({}, p.task || {}, r); p.id = r.task_id; p.base = now;
    if (isNew && route().id === "new") addrPut(taskAddr(p), under); p.orig = formKey(now); p.form = form;
    p.busy = false; p.told = { comment: pendingComment(p), step: pendingStep(p), form: more }; p.said = false;
  }
  putRow(r);
  toast(tr(isNew ? "Task added." : nothing ? "Nothing to save. The task stays as it is." : "Saved."));
  if (!here) { renderAll(); return; }
  // Typing in the form while Save ran keeps the task open too: that typing is not saved yet.
  if (!pendingComment(p) && !pendingStep(p) && !formDirty(p)) { dropPanel(); return; }
  renderAll();
  renderPanel();
  const n = $(pendingStep(p) ? "#t-step" : "#t-comment"), act = document.activeElement;
  if (n && !(act && act.closest && act.closest("#task-panel input, #task-panel textarea, #task-panel select"))) n.focus({ preventScroll: true });
}
async function archiveTask() {
  const p = S.panel;
  if (!p || !p.task) return;
  // typing not yet saved, sent or added: the unsaved question first, then the archive's own
  if (panelDirty() && !(await kitUnsavedAsk(LANG))) return;
  if (S.panel !== p) return;
  if (!(await kitConfirm({ title: tr("Archive this task?"), body: tr("It leaves every list. It is kept, and a manager can restore it."), ok: tr("Archive"), lang: LANG }))) return;
  const id = p.task.task_id;
  saveRun({ panel: p, send: () => api("archive", { task_id: id, on: true }), look: lookAt(id, (t) => t.archived),
    took: (r) => { restored.delete(id); if (S.panel === p) dropPanel(); putTask(r); toast(tr("Archived.")); renderAll(); },
    failed: (e) => { if (S.panel !== p) { toastStay(p.task.title + ": " + said(whyNot(e))); return; } p.err = whyNot(e); renderPanel(); } });
}
