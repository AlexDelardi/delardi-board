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
  "Still saving…": "Ещё сохраняю…",
  "It may have been saved. Press again: the page looks first, so nothing is saved twice.": "Возможно, всё сохранилось. Нажмите ещё раз: страница сначала проверит, и дубля не будет.",
  "Nothing to save. The task stays as it is.": "Сохранять нечего. Задача остаётся как есть.",
  "Somebody else changed this too": "Это изменили и вы, и кто-то ещё",
  "While you had the task open, it was saved by {who}, {when}.": "Пока задача была открыта у вас, её сохранили: {who}, {when}.",
  "While you had the task open, somebody else changed it.": "Пока задача была открыта у вас, её изменил кто-то другой.",
  "Theirs": "Их вариант", "Yours": "Ваш вариант", "Keep mine": "Оставить моё", "Take theirs": "Взять их вариант", "Back": "Назад",
  "(empty)": "(пусто)", "Not sensitive": "Не конфиденциально",
});

/* ------------------------------------------------------ one save at a time
   saveRun({ panel, send, look, took, failed })
     panel   the open task it belongs to: a way out of it waits
     send()  the request; what it answers goes to took(). false: not sent, the person stays. An error with .unsent: nothing left
     look()  after a lost answer: what is on file when it holds what was sent, else nothing
     took(answer), failed(error): what is drawn and said. After a lock neither is called. */
let saveNow = null;                // the save on its way, the last one pressed: a promise that ends when it is answered
let saveFails = 0;                 // how many were not taken: a way out that waited looks whether it has grown
const mayBeSaved = (e) => !e.unsent && (!e.status || e.status >= 500);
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
    if (p) p.running--;
    if (over()) return;
    if (err) { saveFails++; o.failed(err); }
    else if (r === false) saveFails++;
    else o.took(r);
  })().catch((e) => { saveFails++; console.error(e); });
  saveNow = run;
  run.then(() => { if (saveNow === run) saveNow = null; });
  return run;
}
// Why something was not saved, in the page's language when it is drawn.
const whyNot = (e) => () => e.say() + (e.unsure ? " " + tr("It may have been saved. Press again: the page looks first, so nothing is saved twice.") : "");
const said = (w) => (typeof w === "function" ? w() : w || "");
// look, for what one task shows: ask for it, and say whether it stands there
const lookAt = (id, stands) => async () => { const t = await api("task", { task_id: id }); return stands(t) ? t : null; };
// A change made outside the open task (a button of a list, a dropped card): told by its task's name when it fails.
function saveQuick(t, change, stands, done) {
  return saveRun({ send: () => api("save", { task: Object.assign({ task_id: t.task_id }, change) }), look: lookAt(t.task_id, stands),
    took: (r) => { putTask(r); toast(done()); renderAll(); },
    failed: (e) => { toastStay(t.title + ": " + said(whyNot(e))); renderAll(); } });
}

/* ------------------------------------------------- somebody else's changes
   Three forms are compared: base (as the task was opened), mine (as it stands in the form) and now (as it is on file). */
const FIELDS = [["title", "Title"], ["scope_id", "Scope"], ["owner", "Owner"], ["helper", "With"], ["due_on", "Due"], ["priority", "Priority"], ["status", "Status"],
  ["notes", "Notes"], ["piece_ref", "Piece"], ["sensitive", "Sensitive"]];
const LOGGED = { scope_id: "scope", due_on: "due", piece_ref: "piece" };          // how the task's history names a field, where that is another word
const plain = (v) => (typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : v);
let stepKey = 0;                   // a step that is not saved yet is known by a number of its own, until the service gives it one
const newStep = (body) => ({ item_id: null, k: ++stepKey, body, done: false });
const copyForm = (f) => Object.assign({}, f, { clients: f.clients.map((c) => Object.assign({}, c)), checklist: f.checklist.map((c) => Object.assign({}, c)) });
const newSteps = (f) => (f ? f.checklist.filter((c) => !c.item_id) : []);
// The steps on file with my own changes on them: what I took away goes, what I added comes last, the rest is theirs. sent: my new
// steps that were sent once already; they are found again by their words. ticks: what is ticked here and not answered yet.
function mergeSteps(base, mine, now, sent, ticks) {
  const had = new Set(base.map((c) => c.item_id)), got = new Map(), free = now.filter((c) => !had.has(c.item_id));
  for (const c of sent || []) { const i = free.findIndex((x) => x.body === c.body.trim().slice(0, 300)); if (i >= 0) got.set(c.k, free.splice(i, 1)[0].item_id); }
  const has = new Set(mine.map((c) => c.item_id || got.get(c.k)));
  const kept = now.filter((c) => has.has(c.item_id) || !(had.has(c.item_id) || [...got.values()].includes(c.item_id)))
    .map((c) => ({ item_id: c.item_id, body: c.body, done: ticks && ticks.has(c.item_id) ? ticks.get(c.item_id) : c.done }));
  const added = mine.filter((c) => !c.item_id && !got.has(c.k)).map((c) => Object.assign({}, c));
  return { list: kept.concat(added), changed: kept.length !== now.length || added.length > 0 };
}
// The same for the clients. Without the CRM right they have no names and no numbers here, and stay as they are on file.
function mergeClients(base, mine, now) {
  if (now.concat(base).some((c) => !c.client_id)) return { list: now, changed: false };
  const had = new Set(base.map((c) => c.client_id)), has = new Set(mine.map((c) => c.client_id)), there = new Set(now.map((c) => c.client_id));
  const kept = now.filter((c) => has.has(c.client_id) || !had.has(c.client_id)), added = mine.filter((c) => !had.has(c.client_id) && !there.has(c.client_id));
  return { list: kept.concat(added), changed: kept.length !== now.length || added.length > 0 };
}
// What a save has to send, and the fields both have changed. sent: a form of mine whose answer never came (what it holds is mine,
// not somebody else's); answer: "mine" or "theirs", once the question was asked.
function meet(base, mine, now, sent, answer) {
  const out = {}, clash = [];
  for (const [k] of FIELDS) {
    const m = plain(mine[k]), n = plain(now[k]);
    if (m === plain(base[k]) || m === n) continue;
    if (n === plain(base[k]) || (sent && n === plain(sent[k])) || answer === "mine") out[k] = mine[k];
    else if (!answer) clash.push(k);
  }
  const clients = mergeClients(base.clients, mine.clients, now.clients), steps = mergeSteps(base.checklist, mine.checklist, now.checklist, newSteps(sent));
  if (clients.changed) out.clients = clients.list.map((c) => c.client_id);
  if (steps.changed) out.checklist = steps.list.map((c) => ({ item_id: c.item_id, body: c.body, done: c.done }));
  return { out, clash };
}
// The task on file has moved while the form is open: what was not touched here follows it, what was typed stays, and a field that
// both have changed keeps the base it had, so that Save asks about it.
function rebase(base, mine, now, sent, ticks) {
  const b = Object.assign({}, now), f = Object.assign({}, now);
  for (const [k] of FIELDS) {
    if (plain(mine[k]) === plain(base[k])) continue;
    f[k] = mine[k];
    if (plain(mine[k]) !== plain(now[k])) b[k] = base[k];
  }
  f.clients = mergeClients(base.clients, mine.clients, now.clients).list;
  f.checklist = mergeSteps(base.checklist, mine.checklist, now.checklist, newSteps(sent), ticks).list;
  return { base: copyForm(b), form: copyForm(f) };
}
// Does the task hold what was sent? The steps and the clients by what they are, not by their order.
function stands(t, out) {
  const now = formOf(t), line = (list) => list.slice().sort().join("\n");
  return FIELDS.every(([k]) => !(k in out) || plain(now[k]) === (k === "title" ? plain(out[k]).slice(0, 200) : plain(out[k])))
    && (!out.clients || line(now.clients.map((c) => c.client_id)) === line(out.clients))
    && (!out.checklist || line(now.checklist.map((c) => c.body)) === line(out.checklist.map((c) => c.body.trim().slice(0, 300))));
}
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
    const d = kitDialog({ title: tr("Somebody else changed this too"), body, lang: LANG, focus: "cancel", onClose: () => done(answer),
      actions: [{ label: tr("Back"), cancel: true }, { label: tr("Take theirs"), onClick: take("theirs") }, { label: tr("Keep mine"), primary: true, onClick: take("mine") }] });
    d.el.querySelector(".kit-dlg").classList.add("kit-confirm");         // the kit's look of a question's buttons
  });
}

/* ------------------------------------------------------------ the ways out */
// Text in the comment box or the "Add a step" field: not sent, not added.
const pendingComment = (p) => !!p && !blank(p.comment);
const pendingStep = (p) => !!p && !blank(p.step);
const formDirty = (p) => !!p && !!p.form && formKey(p.form) !== p.orig;
// Typed and not saved: the form differs from what was loaded, or a comment or a step is still pending. What is on its way is
// not asked about: the way out waits for it.
const panelDirty = () => typed().some(Boolean);
// What is typed: the form, the comment, the step, each as a text, empty when nothing is there.
function typed() {
  const p = S.panel;
  if (S.locked || !p) return ["", "", ""];
  return [formDirty(p) && !(p.busy && formKey(p.form) === p.sentKey) ? formKey(p.form) : "", pendingComment(p) && p.comment !== p.sending ? p.comment : "", pendingStep(p) ? p.step : ""];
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
   or the page locks, each with its own ×, the same line once. */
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
function toastStay(msg) {
  let host = $("#toast-stay");
  if (!host) { host = el("div", { id: "toast-stay", class: "toast err show", role: "alert" }); document.body.appendChild(host); }
  const old = [...host.children].find((n) => n.firstChild.textContent === msg);
  if (old) old.remove();                           // said again: read out again, still one line
  host.appendChild(el("div", {}, el("p", { text: msg }), el("button", { type: "button", "aria-label": tr("Close"), text: "×",
    onclick: (e) => { e.currentTarget.parentElement.remove(); if (!host.children.length) host.remove(); toastPlace(); } })));
  host.scrollTop = host.scrollHeight;
  toastPlace();
}
// the passing word stands above the lines that stay
function toastPlace() { const host = $("#toast-stay"); $("#toast").style.bottom = host ? Math.round(window.innerHeight - host.getBoundingClientRect().top + 8) + "px" : ""; }
