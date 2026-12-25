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
// A panel's state. The comment box and the "Add a step" field live here, in memory only, so a redraw puts them back.
function newPanel(o) {
  return Object.assign({ task: null, form: null, busy: false, err: null, dirty: false, found: null, comment: "", step: "", sending: null, sentAt: null, told: { comment: false, step: false, form: false }, said: true, heard: 0, heardAt: "" }, o);
}
// Text in the comment box or the "Add a step" field: not sent, not added.
const pendingComment = (p) => !!p && !blank(p.comment);
const pendingStep = (p) => !!p && !blank(p.step);
// Typed and not saved: the form differs from what was loaded, or a comment or a step is still pending
// (ui/unsaved.js asks before every way out while it does).
function panelDirty() {
  const p = S.panel;
  return !S.locked && !!p && ((!!p.form && formKey(p.form) !== p.orig) || pendingComment(p) || pendingStep(p));
}
// Leave was said: the typing is dropped with the panel.
function dropTyping() {
  if (panelDirty()) closePanel(true);
}
// A link from a task's panel to another tool's page (the client's page in the CRM, the Catalogue): the page it opens
// offers "Back to task" (ui/back.js), and Back opens this task again (boot: kitBackReturned). Typing in the panel asks first.
const xtLink = (a) => kitBackLink(a, { from: TOOL_ID, thing: "task", lang: () => LANG, keep: () => (S.panel && S.panel.id ? { task: String(S.panel.id) } : null) });
async function openTask(id) {
  if (S.panel && !(await kitUnsavedAsk(LANG))) return;
  if (!id) { const form = blankForm(); S.panel = newPanel({ form, orig: formKey(form) }); renderPanel(); return; }
  S.panel = newPanel({ busy: true, id });
  renderPanel();
  const p = S.panel;
  try { const t = await api("task", { task_id: id }); if (S.panel !== p) return; p.task = t; p.form = formOf(t); p.orig = formKey(p.form); }
  catch (e) { if (S.panel !== p) return; p.err = e.message; }
  p.busy = false;
  renderPanel();
}
async function closePanel(force) {
  if (!S.panel) return;
  if (!force && !(await kitUnsavedAsk(LANG))) return;
  if (!S.panel) return;
  S.panel = null;
  const w = $("#task-panel"); if (w) w.remove();
  if (!S.locked) renderAll();
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.panel && !document.querySelector(".kit-confirm") && !document.querySelector("#kit-menu")) { e.preventDefault(); closePanel(); } });
function renderPanel() {
  const old = $("#task-panel");
  const scroll = old ? (old.querySelector(".panel") || {}).scrollTop || 0 : 0;
  // A field being typed in keeps the focus and the caret through the redraw (a tick or a Send answered meanwhile).
  const a = document.activeElement;
  const keep = old && a && old.contains(a) && a.id && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /^(text|search|date)$/.test(a.type)))
    ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  if (old) old.remove();
  const p = S.panel;
  if (!p || S.locked) return;
  const t = p.task, f = p.form, isNew = !t && !p.id;
  // "not sent yet" / "not added yet": said after a Save with that text pending, until that text is sent, added or cleared;
  // announced (role=status) on the first drawing after that Save only, not again on every redraw
  if (!pendingComment(p)) p.told.comment = false;
  if (!pendingStep(p)) p.told.step = false;
  const say = p.said ? null : "status";
  p.said = true;
  const ro = !!(t && t.archived);                  // an archived task is read, not changed: Restore first
  const ribbon = t ? t.ribbon : S.ribbon;
  const body = el("section", { class: "panel", role: "dialog", "aria-modal": "true", "aria-label": isNew ? tr("New task") : (t ? t.title : tr("Tasks")) });
  const wrap = el("div", { class: "panel-wrap", id: "task-panel" }, el("div", { class: "panel-scrim", onclick: () => closePanel() }), body);
  const head = el("div", { class: "panel-head" }, el("h2", { class: "h2", text: isNew ? tr("New task") : tr(RIBBON_NAME[ribbon] || "Tasks") }),
    el("button", { type: "button", class: "btn subtle close", id: "panel-close", "aria-label": tr("Close"), onclick: () => closePanel(), text: "×" }));
  body.append(head);
  document.body.appendChild(wrap);
  if (p.busy && !f) { body.append(el("p", { class: "small", role: "status", text: tr("Loading the tasks…") })); return; }
  if (!f) { body.append(el("p", { class: "notice", role: "alert", id: "panel-err", text: p.err || "" })); return; }
  const touch = () => { p.dirty = true; const b = $("#panel-save"); if (b) b.disabled = false; };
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
      onchange: async (e) => {
        c.done = e.target.checked;
        if (c.item_id && t) {
          try { const r = await api("tick", { item_id: c.item_id, done: c.done }); putTask(r); t.checklist = r.checklist; }
          catch (err) { c.done = !c.done; toast(err.message, true); }
          if (S.panel === p) renderPanel();
        } else touch();
      } });
    return el("li", { class: "step" + (c.done ? " ticked" : "") }, el("label", { class: "step-l" }, box, el("span", { text: c.body })),
      ro ? null : el("button", { type: "button", class: "btn subtle step-x", "aria-label": tr("Remove the step") + ": " + c.body, onclick: () => { f.checklist.splice(i, 1); touch(); renderPanel(); }, text: "×" }));
  };
  const stepIn = el("input", { type: "text", id: "t-step", maxlength: "300", value: p.step, placeholder: tr("Add a step"), "aria-label": tr("Add a step"),
    oninput: (e) => { p.step = e.target.value; if (!pendingStep(p)) { p.told.step = false; const n = $("#t-step-pending"); if (n) n.remove(); } } });
  const addStep = () => { const v = p.step.trim(); if (!v) return; f.checklist.push({ item_id: null, body: v, done: false }); p.step = ""; touch(); renderPanel(); const n = $("#t-step"); if (n) n.focus(); };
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
          catch (err) { if (mine === seq) toast(err.message, true); }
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

  const err = el("p", { class: "form-err", role: "alert", id: "panel-err", hidden: p.err ? null : true, text: p.err || "" });
  const save = el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: p.busy || (!isNew && !p.dirty) ? true : null, text: p.busy ? tr("Saving…") : tr(isNew ? "Add the task" : "Save changes") });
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
      p.told.form && p.dirty && !p.busy ? el("p", { class: "small", role: say, id: "t-save-pending", text: tr("Changes made while saving are not saved yet") }) : null);
  // Restore is a manager's: anyone else (an archived task opened from a list not yet refreshed) just reads that it is archived.
  if (ro) body.append(el("div", { class: "notice archived-note", id: "panel-archived" }, el("span", { text: tr(me().manage ? "This task is archived. Restore it to change it." : "This task is archived.") }),
    me().manage ? el("button", { type: "button", class: "btn primary", id: "panel-restore", disabled: restoring.has(t.task_id) ? true : null, onclick: (e) => restoreTask(t.task_id, e.currentTarget), text: tr("Restore") }) : null));
  body.append(form);

  if (t) {
    if (t.from_board) body.append(el("p", { class: "small from-board", text: tr("From the Weekly Board.") }));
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
    body.append(el("div", { class: "comments", id: "t-comments" }, el("h3", { class: "lbl", text: tr("Comments") }),
      (t.comment_list || []).length ? el("ul", { class: "comment-list" }, t.comment_list.map((c) => el("li", { class: "comment" },
        el("div", { class: "small" }, el("b", { text: c.author }), " · " + fmtDate(c.at) + ", " + fmtTime(c.at)), el("p", { text: c.body })))) : el("p", { class: "small", text: tr("No comments yet.") }),
      ro ? null : el("div", { class: "add-row top" }, cIn, send),
      // the text on its way is not "not sent": it is being sent
      !ro && p.told.comment ? el("p", { class: "small", role: say, id: "t-comment-pending", text: tr(p.sending !== null && p.comment === p.sending ? "Sending…" : "Comment not sent yet") }) : null));
    body.append(el("details", { class: "history", id: "t-history" }, el("summary", { text: tr("History") }),
      el("p", { class: "small", text: tr("Added by {who}, {when}", { who: t.created_by, when: fmtDate(t.created_at) }) }),
      el("ul", {}, (t.history || []).map((h) => el("li", { class: "small", text: fmtDate(h.at) + ", " + fmtTime(h.at) + " · " + h.actor + " · " + tr(h.action)
        + (h.what && h.what.changed ? ": " + h.what.changed.filter((x) => x !== "created").join(", ") : "") })))));
  }
  if (keep) {
    const n = document.getElementById(keep.id);
    if (n && wrap.contains(n) && !n.disabled) {
      n.focus({ preventScroll: true });
      if (keep.s !== null && keep.s !== undefined) { try { n.setSelectionRange(keep.s, keep.e); } catch (e) { /* no caret */ } }
    }
  }
  body.scrollTop = scroll;
  if (isNew && !p.dirty && !touchDevice()) setTimeout(() => { const n = $("#t-title"); if (n) n.focus(); }, 30);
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
// Send keeps everything. An answer that lands after the panel was closed, another task opened or the page locked changes
// nothing on screen.
async function sendComment(p) {
  const t = p.task;
  if (!t || p.sending !== null || S.panel !== p) return;
  if (blank(p.comment)) { const n = $("#t-comment"); if (n) n.focus(); return; }
  const sent = p.comment, token = S.token;
  p.sending = sent; p.sentAt = { s: 0, e: sent.length };
  const b = $("#t-comment-send"); if (b) b.disabled = true;
  let r;
  try { r = await api("comment", { task_id: t.task_id, body: sent }); }
  catch (e) {
    p.sending = null; p.sentAt = null;
    if (S.panel !== p || S.locked) return;
    toast(e.message, true);
    const n = $("#t-comment-send"); if (n) n.disabled = false;
    return;
  }
  p.sending = null;
  const span = p.sentAt; p.sentAt = null;
  if (S.locked || S.token !== token) return;
  // The answer may be older than what a Save or an Archive answered meanwhile (it is the task as it stood when the comment
  // was written): then only its comments are taken. A task no longer in the list (archived meanwhile) is not brought back.
  const row = S.doc ? S.doc.tasks.find((x) => x.task_id === r.task_id) : null;
  const newer = (x) => !!x && String(x.updated_at || "") > String(r.updated_at || "");
  if (row && !newer(row)) putTask(r);
  else if (row) row.comments = r.comments;
  if (S.panel !== p) return;
  p.task = newer(p.task) ? Object.assign({}, p.task, { comment_list: r.comment_list, history: r.history, comments: r.comments }) : Object.assign({}, p.task, r);
  p.heard++; p.heardAt = String(r.updated_at || "");   // a Save on its way meanwhile keeps these comments
  // Only the text that was sent leaves the box, from where it now stands (with the blank that followed it, when it stood at
  // the start or after a blank: "x" + sent + " y" leaves "x y"). If the sent
  // part itself was edited or replaced meanwhile the box is kept exactly as it is.
  const now = p.comment;
  let at = -1, cut = 0;
  if (span && now.slice(span.s, span.e) === sent) at = span.s;
  if (at >= 0) {
    const rest = now.slice(at + sent.length);
    cut = sent.length + (at === 0 || /\s/.test(now[at - 1]) ? rest.length - rest.replace(/^\s+/, "").length : 0);
    p.comment = now.slice(0, at) + now.slice(at + cut);
  }
  const a = document.activeElement, here = a && a.id === "t-comment", s0 = here ? a.selectionStart : 0, e0 = here ? a.selectionEnd : 0;
  const move = (x) => (at < 0 || x <= at ? x : Math.max(at, x - cut));
  renderPanel();
  if (here) { const n = $("#t-comment"); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(move(s0), move(e0)); } catch (e) { /* no caret */ } } }
}
// Save saves the task, never a comment. With a comment or a step still pending, or the form changed while Save ran, the
// panel stays open on the task as saved (a new task takes its id and its steps' ids, so a second Save changes it and makes
// no other): the saved task is the clean baseline, what was typed meanwhile stays in the form, and the lines say what is pending.
async function saveTask() {
  const p = S.panel;
  if (!p || p.busy) return;
  const f = p.form, t = p.task;
  if (!f.title.trim()) { p.err = tr("Give the task a title."); renderPanel(); const n = $("#t-title"); if (n) { markInvalid(n, true); n.focus(); } return; }
  const out = { title: f.title, scope_id: f.scope_id, owner: f.owner, helper: f.helper, due_on: f.due_on, priority: f.priority, status: f.status, notes: f.notes, piece_ref: f.piece_ref,
    checklist: f.checklist.map((c) => ({ item_id: c.item_id, body: c.body, done: c.done })) };
  if (t) out.task_id = t.task_id;
  if (me().crm) out.clients = f.clients.map((c) => c.client_id).filter(Boolean);
  if ((t ? t.ribbon : S.ribbon) === "backoffice" && me().sensitive) out.sensitive = f.sensitive;
  p.busy = true; p.err = null;
  const sentKey = formKey(f), heard = p.heard;
  renderPanel();
  try {
    let r = await api("save", { task: out });
    if (S.panel !== p) return;
    // A comment sent while Save ran may have landed first: Save's answer is then older on comments (it is the task as it
    // stood when Save arrived), so the panel's comments, their count and the history stay, and the list row keeps that count.
    if (p.heard !== heard && p.task && (String(r.updated_at || "") < p.heardAt || (r.comments || 0) < (p.task.comments || 0)))
      r = Object.assign({}, r, { comments: p.task.comments, comment_list: p.task.comment_list, history: p.task.history });
    putTask(r);
    toast(tr(t ? "Saved." : "Task added."));
    // Typing in the form while Save ran keeps the panel open too: that typing is not saved yet.
    if (!pendingComment(p) && !pendingStep(p) && formKey(p.form) === sentKey) {
      S.panel = null;
      const w = $("#task-panel"); if (w) w.remove();
      renderAll();
      return;
    }
    // Stay open: what the server now holds is the clean baseline.
    p.task = Object.assign({}, p.task || {}, r);
    p.id = r.task_id;
    const saved = formOf(p.task);
    if (formKey(p.form) === sentKey) p.form = saved;
    else {
      // typed into the form while Save ran: that typing stays; new steps take the ids the server gave them
      const free = saved.checklist.filter((c) => !p.form.checklist.some((x) => x.item_id === c.item_id));
      for (const c of p.form.checklist) if (!c.item_id) { const i = free.findIndex((x) => x.body === c.body.trim()); if (i >= 0) { c.item_id = free[i].item_id; free.splice(i, 1); } }
    }
    p.orig = formKey(saved);
    p.dirty = formKey(p.form) !== p.orig;
    p.busy = false; p.told = { comment: pendingComment(p), step: pendingStep(p), form: formKey(p.form) !== sentKey }; p.said = false;
    renderAll();
    renderPanel();
    const n = $(pendingStep(p) ? "#t-step" : "#t-comment");
    const act = document.activeElement;
    if (n && !(act && act.closest && act.closest("#task-panel input, #task-panel textarea, #task-panel select"))) n.focus({ preventScroll: true });
  } catch (e) {
    if (S.panel !== p) return;
    p.busy = false; p.err = e.message;
    renderPanel();
  }
}
async function archiveTask() {
  const p = S.panel;
  if (!p || !p.task) return;
  // typing not yet saved, sent or added: the unsaved question first, then the archive's own
  if (panelDirty() && !(await kitUnsavedAsk(LANG))) return;
  if (S.panel !== p) return;
  if (!(await kitConfirm({ title: tr("Archive this task?"), body: tr("It leaves every list. It is kept, and a manager can restore it."), ok: tr("Archive"), lang: LANG }))) return;
  try { const r = await api("archive", { task_id: p.task.task_id, on: true }); restored.delete(r.task_id); putTask(r); toast(tr("Archived.")); closePanel(true); }
  catch (e) { toast(e.message, true); }
}
