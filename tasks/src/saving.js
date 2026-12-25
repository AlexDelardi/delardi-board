/* Delardi Task tracker — saving.js
   Typed, on its way, saved: one way for every request that changes something (the form, a comment, a tick, "Mark done", a card
   moved, Archive, Restore). saveRun() sends them one after the other, never two at once, and the result is always told: in the
   open task when it is still there, else in a line at the foot of the page, whatever screen stands there by then.
   A way out of an open task whose save is on its way waits for the answer ("Still saving"): saved, it goes on; not saved, the
   person stays with the text and the reason. What is typed and not sent is asked about first (ui/unsaved.js).
   No answer came, or the service broke: it may be stored all the same, only the service can tell. look() asks it. If that does
   not get through either, the next press looks first, so nothing is stored twice.
   meet(): somebody else may have changed the task since it was opened. A save sends only what this person changed; a field both
   have changed is asked about once. */
Object.assign(RU, {
  "Still saving…": "Ещё сохраняем…",
  "It may have been saved. Press again: the page looks first, so nothing is saved twice.": "Возможно, всё сохранилось. Нажмите ещё раз: страница сначала проверит, и дубля не будет.",
  "Nothing to save. The task stays as it is.": "Сохранять нечего. Задача остаётся как есть.",
  "Somebody else changed this too": "Это изменили и вы, и кто-то ещё",
  "While you had the task open, it was saved by {who}, {when}.": "Пока задача была открыта у вас, её сохранили: {who}, {when}.",
  "While you had the task open, somebody else changed it.": "Пока задача была открыта у вас, её изменил кто-то другой.",
  "Theirs": "Их вариант", "Yours": "Ваш вариант", "Keep mine": "Оставить моё", "Take theirs": "Взять их вариант", "Back": "Назад",
  "(empty)": "(пусто)", "Not sensitive": "Не конфиденциально",
  "Earlier changes saved. Save again for the latest edits.": "Предыдущие изменения сохранены. Сохраните новые правки ещё раз.",
  "Task saved. The comment is not sent.": "Задача сохранена. Комментарий не отправлен.", "Task saved. The step is not added.": "Задача сохранена. Шаг не добавлен.",
  "Task saved. The comment is not sent, the step is not added.": "Задача сохранена. Комментарий не отправлен, шаг не добавлен.",
});

/* ------------------------------------------------------ one save at a time
   saveRun({ panel, send, look, took, failed })
     panel   the open task it belongs to: a way out of it waits
     send()  the request; what it answers goes to took(). false: not sent, the person stays. An error with .unsent: nothing left
     look()  after a lost answer: what is on file when it holds what was sent, else nothing
     took(answer), failed(error): what is drawn and said. After a lock neither is called.
   An answer waits while a word or a list is open in the open task (calm, redraw.js). Refused because the task is not there for this
   person any more: the open task is closed to them (panelGone, task.js) and nothing else is said. Refused for that, or because the task
   is archived, the lists are old: they are asked for again. */
let saveNow = null;                // the save on its way, the last one pressed: a promise that ends when it is answered
let saveFails = 0;                 // how many were not taken: a way out that waited looks whether it has grown
const mayBeSaved = (e) => !e.unsent && (!e.status || e.status >= 500);
const NOT_THERE = "That task was not found.", ARCHIVED = "This task is archived. Restore it to change it.";
const notThere = (e) => e.status === 409 && e.message === NOT_THERE;
function saveRun(o) {
  const before = saveNow, token = S.token, p = o.panel || null, over = () => S.locked || S.token !== token;
  if (p) p.running++;
  const run = (async () => {
    if (before) await before;
    let r = null, err = null;
    if (!over()) {
      try { r = await o.send(); } catch (e) {
        err = e;
        if (o.look && mayBeSaved(e) && !over()) {
          try { const seen = await o.look(); if (seen) { r = seen; err = null; } } catch (x) { e.unsure = true; }
        }
      }
    }
    if (!over()) await calm();
    if (p) p.running--;
    if (over()) return;
    if (err) {
      saveFails++;
      if (notThere(err) || err.message === ARCHIVED) loadTasks(true);
      if (p && S.panel === p && notThere(err)) { await panelAgain(p); if (p.gone || p.going || over()) return; }
      o.failed(err);
    } else if (r === false) saveFails++;
    else o.took(r);
  })().catch((e) => { saveFails++; console.error(e); });
  saveNow = run;
  run.then(() => { if (saveNow === run) saveNow = null; });
  return run;
}
// Why something was not saved, in the page's language when it is drawn.
const whyNot = (e) => Object.assign(() => e.say() + (e.unsure ? " " + tr("It may have been saved. Press again: the page looks first, so nothing is saved twice.") : ""), { en: e.message });
const said = (w) => (typeof w === "function" ? w() : w || "");
// look, for what one task shows: ask for it, and say whether it stands there
const lookAt = (id, stands) => async () => { const t = await api("task", { task_id: id }); return stands(t) ? t : null; };
// A change made outside the open task (a button of a list, a dropped card): told by its task's name when it fails.
function saveQuick(t, change, stands, done) {
  return saveRun({ send: () => api("save", { task: Object.assign({ task_id: t.task_id }, change) }), look: lookAt(t.task_id, stands),
    took: (r) => { putTask(r); toast(done()); renderAll(); },
    failed: (e) => { tellStay(t.task_id, t.title, e); renderAll(); } });
}

/* ------------------------------------------------- somebody else's changes
   Three forms are compared: base (as the task was opened), mine (as it stands in the form) and now (as it is on file). A fourth
   thing comes in after a lost answer: what was sent then (sent). Where the task on file holds it by now it was my own save, not
   somebody else's: the comparison goes on from there. sent: { a field: its value, clients: [ids], steps: [the new ones] }. */
const FIELDS = [["title", "Title"], ["scope_id", "Scope"], ["owner", "Owner"], ["helper", "With"], ["due_on", "Due"], ["priority", "Priority"], ["status", "Status"],
  ["notes", "Notes"], ["piece_ref", "Piece"], ["sensitive", "Sensitive"]];
const LOGGED = { scope_id: "scope", due_on: "due", piece_ref: "piece" };          // how the task's history names a field, where that is another word
const plain = (v) => (typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : v);
let stepKey = 0;                   // a step that is not saved yet is known by a number of its own, until the service gives it one
const newStep = (body) => ({ item_id: null, k: ++stepKey, body, done: false });
const copyForm = (f) => Object.assign({}, f, { clients: f.clients.map((c) => Object.assign({}, c)), checklist: f.checklist.map((c) => Object.assign({}, c)) });
const newSteps = (f) => (f ? f.checklist.filter((c) => !c.item_id) : []);
// What the service makes of a text: the ends go, and what is too long is cut (tsk_save).
const LONGEST = { title: 200, helper: 80, notes: 8000, piece_ref: 80, step: 300 };
const filed = (k, v) => (LONGEST[k] ? plain(v).slice(0, LONGEST[k]).trim() : plain(v));
// The steps on file with my own changes on them: what I took away goes, what I added comes last, the rest is theirs. sent: my new
// steps that were sent once already; they are found again by their words (got: its number here → its id). ticks: what is ticked here
// and not answered yet. late: [id, done] of a step of mine that was ticked after it was sent: that tick is still to be sent.
function mergeSteps(base, mine, now, sent, ticks) {
  const had = new Set(base.map((c) => c.item_id)), got = new Map(), was = new Map(), late = [], free = now.filter((c) => !had.has(c.item_id));
  for (const c of sent || []) { const i = free.findIndex((x) => x.body === filed("step", c.body)); if (i >= 0) { const id = free.splice(i, 1)[0].item_id; got.set(c.k, id); was.set(id, c); } }
  const has = new Map(mine.map((c) => [c.item_id || got.get(c.k), c]));
  const kept = now.filter((c) => has.has(c.item_id) || !(had.has(c.item_id) || was.has(c.item_id))).map((c) => {
    const w = was.get(c.item_id), m = has.get(c.item_id);
    if (w && m && m.done !== w.done && m.done !== c.done) late.push([c.item_id, m.done]);
    return { item_id: c.item_id, body: c.body, done: w && m && m.done !== w.done ? m.done : ticks && ticks.has(c.item_id) ? ticks.get(c.item_id) : c.done };
  });
  const added = mine.filter((c) => !c.item_id && !got.has(c.k)).map((c) => Object.assign({}, c));
  return { list: kept.concat(added), changed: kept.length !== now.length || added.length > 0, got, late };
}
// The same for the clients. Without the CRM right they have no names and no numbers here, and stay as they are on file.
function mergeClients(base, mine, now, sent) {
  if (now.concat(base).some((c) => !c.client_id)) return { list: now, changed: false };
  const ids = (list) => new Set(list.map((c) => c.client_id)), had = ids(base), has = ids(mine), there = ids(now);
  if (sent) for (const id of new Set([...had, ...sent])) if (there.has(id) === sent.includes(id)) { if (there.has(id)) had.add(id); else had.delete(id); }
  const kept = now.filter((c) => has.has(c.client_id) || !had.has(c.client_id)), added = mine.filter((c) => !had.has(c.client_id) && !there.has(c.client_id));
  return { list: kept.concat(added), changed: kept.length !== now.length || added.length > 0 };
}
/* The task on file has moved while the form is open: what was not touched here follows it, what was typed stays, and a field that
   both have changed keeps the base it had, so that Save asks about it.
   → { base, form, left: what of sent is not on file (yet), late (mergeSteps) } */
function rebase(base, mine, now, sent, ticks) {
  const b = Object.assign({}, now), f = Object.assign({}, now), left = Object.assign({}, sent);
  for (const [k] of FIELDS) {
    const landed = k in left && plain(now[k]) === filed(k, left[k]) && plain(now[k]) !== plain(base[k]), was = landed ? left[k] : base[k];
    if (landed) delete left[k];
    if (mine[k] === was) continue;
    f[k] = mine[k];
    if (!landed && plain(mine[k]) !== plain(now[k])) b[k] = base[k];
  }
  const steps = mergeSteps(base.checklist, mine.checklist, now.checklist, left.steps, ticks);
  f.clients = mergeClients(base.clients, mine.clients, now.clients, left.clients).list;
  f.checklist = steps.list;
  if (left.steps) left.steps = left.steps.filter((c) => !steps.got.has(c.k));
  return { base: copyForm(b), form: copyForm(f), left, late: steps.late };
}
// What a save has to send, and the fields both have changed. picked: how the question about a field was answered, and for which
// value of theirs: a field → { theirs, mine: true or false }. When theirs has changed again it is asked again.
// A name goes out plain: the service takes blanks off its ends, not a tab or a hard space that came with it from a table.
function meet(base, mine, now, picked) {
  const out = {}, clash = [];
  for (const [k] of FIELDS) {
    const m = plain(mine[k]), n = plain(now[k]), said = picked.get(k), answered = !!said && said.theirs === n;
    if (m === plain(base[k]) || m === n) continue;
    if (n === plain(base[k]) || (answered && said.mine)) out[k] = k === "owner" || k === "helper" ? m : mine[k];
    else if (!answered) clash.push(k);
  }
  const clients = mergeClients(base.clients, mine.clients, now.clients), steps = mergeSteps(base.checklist, mine.checklist, now.checklist);
  if (clients.changed) out.clients = clients.list.map((c) => c.client_id);
  if (steps.changed) out.checklist = steps.list.map((c) => ({ item_id: c.item_id, body: c.body, done: c.done }));
  return { out, clash };
}
// Does the task hold what was sent? The steps and the clients by what they are, not by their order. but: what the task's history says
// was changed since, by its names there: that need not be as it was sent.
function stands(t, out, but) {
  const now = formOf(t), line = (list) => list.slice().sort().join("\n"), free = (name) => !!but && but.has(name);
  return FIELDS.every(([k]) => !(k in out) || free(LOGGED[k] || k) || plain(now[k]) === filed(k, out[k]))
    && (!out.clients || free("clients") || line(now.clients.map((c) => c.client_id)) === line(out.clients))
    && (!out.checklist || free("checklist") || line(now.checklist.map((c) => c.body)) === line(out.checklist.map((c) => filed("step", c.body))));
}
const changedSince = (t) => new Set((t.history || []).filter((h) => h.action === "changed" && h.what && Array.isArray(h.what.changed)).flatMap((h) => h.what.changed.map((c) => String(c).split(":")[0])));
const fieldWords = (k, v) => (k === "scope_id" ? scopeName(v) : k === "owner" ? v || tr("Nobody") : k === "due_on" ? (v ? fmtDate(v) : tr("(empty)")) : k === "priority" ? tr(v === "high" ? "High" : "Normal")
  : k === "status" ? statusName(v) : k === "sensitive" ? tr(v ? "Sensitive" : "Not sensitive") : String(v || "").trim() || tr("(empty)"));
// The question about the fields both have changed. → "mine", "theirs", or null: back to the task, nothing sent
function askClash(keys, mine, t) {
  const now = formOf(t), names = keys.map((k) => LOGGED[k] || k);
  const by = (t.history || []).find((h) => h.what && Array.isArray(h.what.changed) && h.what.changed.some((c) => names.includes(String(c).split(":")[0])));      // the newest first
  const body = el("div", {}, el("p", { class: "kit-calm", text: by ? tr("While you had the task open, it was saved by {who}, {when}.", { who: by.actor, when: fmtDate(by.at) + ", " + fmtTime(by.at) }) : tr("While you had the task open, somebody else changed it.") }),
    el("dl", { class: "kit-changes clash", id: "clash" }, keys.map((k) => el("div", { class: "kit-change" }, el("dt", { class: "kit-change-lbl", text: tr(FIELDS.find((f) => f[0] === k)[1]) }),
      el("dd", {}, el("span", { class: "small", text: tr("Theirs") }), el("span", { class: "kit-change-val theirs", text: fieldWords(k, now[k]) })),
      el("dd", {}, el("span", { class: "small", text: tr("Yours") }), el("span", { class: "kit-change-val mine", text: fieldWords(k, mine[k]) }))))));
  return new Promise((done) => {
    let answer = null;
    const opened = performance.now(), take = (v) => () => { if (performance.now() - opened < 300) return false; answer = v; };      // a double tap on Save answers nothing
    askWindow({ title: tr("Somebody else changed this too"), body, focus: "cancel", onClose: () => done(answer),
      actions: [{ label: tr("Back"), cancel: true }, { label: tr("Take theirs"), onClick: take("theirs") }, { label: tr("Keep mine"), primary: true, onClick: take("mine") }] });
  });
}
// A window of this tool's own, with the kit's look of a question. It may hold the text of a task: on a lock, and when the task goes, it
// closes as "Back" does (the kit closes its own by itself).
let askOpen = null;
function askWindow(o) {
  const d = askOpen = kitDialog(Object.assign({ lang: LANG }, o, { onClose: () => { if (askOpen === d) askOpen = null; o.onClose(); } }));
  d.el.querySelector(".kit-dlg").classList.add("kit-confirm");
}
function askClose() { if (askOpen) askOpen.close(false); }

/* ------------------------------------------------------------ the ways out */
// Text in the comment box or the "Add a step" field: not sent, not added.
const pendingComment = (p) => !!p && !blank(p.comment);
const pendingStep = (p) => !!p && !blank(p.step);
const formDirty = (p) => !!p && !!p.form && formKey(p.form) !== p.orig;
// What is said when a Save has landed: never a plain "Saved." (plain) while something typed is not. A comment on its way is being sent.
const EARLIER = "Earlier changes saved. Save again for the latest edits.";
function savedSay(p, plain) {
  const c = pendingComment(p) && p.comment !== p.sending, s = pendingStep(p);
  return formDirty(p) ? EARLIER : c && s ? "Task saved. The comment is not sent, the step is not added." : c ? "Task saved. The comment is not sent." : s ? "Task saved. The step is not added." : plain;
}
// Typed and not saved: the form differs from what was loaded, or a comment or a step is still pending. What is on its way is
// not asked about: the way out waits for it.
const panelDirty = () => typed().some(Boolean);
// What is typed: the form, the comment, the step, each as a text, empty when nothing is there.
function typed() {
  const p = S.panel;
  if (S.locked || !p) return ["", "", ""];
  if (p.gone) return [p.gone.length ? JSON.stringify(p.gone) : "", "", ""];
  return [formDirty(p) && !(p.busy && p.saving && formKey(p.form) === formKey(p.saving.form)) ? formKey(p.form) : "", pendingComment(p) && p.comment !== p.sending ? p.comment : "", pendingStep(p) ? p.step : ""];
}
// Is there more than a person has agreed to drop? (A comment that was on its way has left the box by then.)
const typedMore = (agreed) => typed().some((x, i) => x && !(agreed && (i === 1 ? agreed[i].includes(x) : agreed[i] === x)));
// Leave was said: the typing is dropped with the open task.
function dropTyping() { if (panelDirty()) dropPanel(true); }
// May the person go? The question about what is typed, then the answer to the save on its way, then the question again if more was
// typed meanwhile. page: the page itself is left, so whatever is on its way is waited for; inside the tool only the open task's own.
// agreed: the typing (typed) the person has already said Leave about. → a promise of true / false
async function mayLeave(page, agreed) {
  for (;;) {
    if (typedMore(agreed)) {
      if (!(await kitUnsavedAsk(LANG))) return false;
      agreed = typed();
    }
    if (S.locked) return false;
    if (!saveNow || !(page || (S.panel && S.panel.running))) return true;
    const fails = saveFails;
    toast(tr("Still saving…"), 30000);
    holdOff();                                     // the way out ends a word that stands open: the answer would wait for it
    await saveNow;
    if (S.locked || saveFails !== fails) { toastOff("Still saving…"); return false; }
  }
}
// The ways out of the kit's bar and menu (ui/shell.js), which has asked about the typing by then. to: the address, none for Lock.
async function kitLeave(to) {
  const inside = !!to && to.split("#")[0] === location.href.split("#")[0];
  if (!(await mayLeave(!inside, typed()))) return false;
  await moving;
  dropTyping();
  return !to || to !== location.href;                // the place that is open is no way out: no step to go back over
}
// A way out inside the tool (a tab, another task). Of several taken while one waits, the last one counts.
let wayOut = 0;
function leaveThen(go) {
  const mine = ++wayOut;
  if (!panelDirty() && !(S.panel && S.panel.running)) { go(); return; }
  mayLeave().then(async (ok) => { if (!ok) return; await moving; if (mine === wayOut && !S.locked) { dropTyping(); go(); } });
}
// A tab: a new browser tab is left alone.
function tabGo(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const href = e.currentTarget.getAttribute("href");
  leaveThen(() => { if (location.hash !== href) location.hash = href; });
}
// the browser's own warning while an answer is on its way (what is typed and not sent has the kit's)
window.addEventListener("beforeunload", (e) => { if (saveNow && !S.locked && !(typeof kitHubLeaving !== "undefined" && kitHubLeaving)) { e.preventDefault(); e.returnValue = ""; } });

/* ---------------------------------------------------------------- messages
   toast(): a passing word. toastStay(): what was refused or failed where no form is there to say it; it stays until it is closed
   or the page locks, each with its own ×, the same line once. id: the task it names (its title, a step): when this person may not see
   that task any more, the line goes as well (forget, task.js). */
function toast(msg, ms) {
  const t = $("#toast");
  t.textContent = msg;
  t.title = msg;   // cut to one line over an open panel's heading on a narrow screen: the whole text stays here
  toastPlace();
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), typeof ms === "number" ? ms : 3000);
}
const toastOff = (en) => { const t = $("#toast"); if (t.textContent === tr(en)) t.classList.remove("show"); };
function toastStay(msg, id) {
  let host = $("#toast-stay");
  if (!host) { host = el("div", { id: "toast-stay", class: "toast err show", role: "alert" }); document.body.appendChild(host); }
  const old = [...host.children].find((n) => n.firstChild.textContent === msg);
  if (old) old.remove();                           // said again: read out again, still one line
  host.appendChild(el("div", { "data-task": id || null }, el("p", { text: msg }), el("button", { type: "button", "aria-label": tr("Close"), text: "×", onclick: (e) => lineOff(e.currentTarget.parentElement) })));
  host.scrollTop = host.scrollHeight;
  toastPlace();
}
function lineOff(n) { const host = n.parentElement; n.remove(); if (!host.children.length) host.remove(); toastPlace(); }
// Why a change of a task was not taken, with the task's name (or the words of its step). Refused because this person may not see the
// task: said without its name, and nothing of it stays.
function tellStay(id, name, e) {
  if (!notThere(e)) { toastStay(name + ": " + said(whyNot(e)), id); return; }
  forget(id); renderAll();
  toastStay(tr("You can no longer see this task."));
}
// The lists have come again: a line about a task they do not hold. Archived, or not to be seen any more: only the service can tell.
async function linesStill() {
  for (const id of new Set([...document.querySelectorAll("#toast-stay [data-task]")].map((n) => n.getAttribute("data-task")))) {
    if (S.locked) return;
    if (!S.doc.tasks.some((t) => t.task_id === id)) try { await api("task", { task_id: id }); } catch (e) { if (notThere(e)) forget(id); }
  }
}
// the passing word stands above the lines that stay
function toastPlace() { const host = $("#toast-stay"); $("#toast").style.bottom = host ? Math.round(window.innerHeight - host.getBoundingClientRect().top + 8) + "px" : ""; }
