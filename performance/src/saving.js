/* Delardi Performance — saving.js
   Typed, being saved, saved: one way for every form (the inputs, a payout, a manager's card, a rule, the Correct ticket sheet).
   saveRun(form, { action, body, took }) sends one request and holds the form's boxes off while it runs (form.busy). A way out
   that is taken meanwhile waits for the answers ("Still saving"): all saved, it goes on; one of them not saved, the person
   stays at the form with the text and the reason (form.err). Typed and not sent, the unsaved question is asked first
   (ui/unsaved.js), and once more for what is typed while the way out waits.
   look: { ask(), stands(doc), put(doc) }. No answer came, or the service broke: it may be saved all the same, only the file can
   tell. It is asked for again; what was sent stands there: saved, like any other save. It does not: put() shows what is on
   file (null: that could not be read either), and the typing stays with the reason.
   meet(doc): for a form that writes over figures more than one person types (the inputs, a payout). The month (o.month) is read
   before the save, with the boxes off, and what it says is brought together with what is typed; a question is asked from
   there. It gives what to send, null when there is nothing to send any more, or false: not sent, the person stays at the form.
   What is wrong with a form is held in it, both parts: form.err the reason, form.bad the boxes it is about (setWhy, whyIn below). */
Object.assign(RU, {
  "Checking…": "Проверяю…", "Nothing was saved.": "Ничего не сохранено.",
  "This is already on file. Nothing was sent.": "Это уже сохранено. Ничего не отправлено.",
  "This month was saved meanwhile by {who}, {when}.": "Пока форма была открыта, этот месяц уже сохранили: {who}, {when}.", "Other figures were saved here meanwhile.": "Пока форма была открыта, здесь уже сохранили другие значения.",
  "Another value was saved for this. If you save, yours replaces it:": "Для этой строки сохранили другое значение. Если сохранить, ваше его заменит:",
  "Other values were saved for these. If you save, yours replace them:": "Для этих строк сохранили другие значения. Если сохранить, ваши их заменят:",
  "This stays as saved:": "Это останется, как сохранено:", "This was saved meanwhile too, and stays:": "Это тоже сохранено за это время и останется:",
  "Your changes:": "Ваши изменения:", "Your other changes:": "Другие ваши изменения:",
  "This account can no longer edit Performance, so nothing was saved.": "У этой учётной записи больше нет права изменять показатели, поэтому ничего не сохранено.",
  "This account no longer has access to the managers' KPIs, so nothing was saved.": "У этой учётной записи больше нет доступа к KPI руководителей, поэтому ничего не сохранено.",
});
// the right was taken away while the form was open: said with what became of the save
const NOT_SAVED = { [NO_EDIT]: "This account can no longer edit Performance, so nothing was saved.", [NO_MANAGERS]: "This account no longer has access to the managers' KPIs, so nothing was saved." };
const whyNot = (e) => NOT_SAVED[e.raw] || e.raw || e.message;      // in English: drawn in the page's language
const mayBeSaved = (e) => !e.status || e.status >= 500;
const said = (m) => (typeof m === "function" ? m() : m ? tr(m) : "");          // what a form has to say: a sentence, or a function that makes it
let saveNow = null;                // the save on its way, the last one pressed: a promise that ends when it is answered
let saveFails = 0;                 // how many saves were not taken: a way out that waited looks whether it has grown
let saveWaits = false;             // a way out is waiting for the save
/* A box that is wrong is known by what it holds (boxFor: the row, or the form, and the key), not by its place: so it is marked again
   wherever it stands the next time the form is drawn. A mark goes when its box is typed in, or holds something else than what was
   wrong; the reason goes with the last mark there is to see. A reason that is about no box stays until the next save. */
const boxFor = (n, row, key) => { n.boxFor = [row, key]; return n; };
function setWhy(form, err, boxes) {
  form.err = err || null;
  form.bad = (boxes || []).filter(Boolean).map((n) => [...n.boxFor, n.value]);
  if (form.root && form.root.isConnected) showWhy(form);
}
// The form is drawn (root: with its boxes and its .form-err in it). say: how its reason is put into words.
function whyIn(root, form, say) {
  form.root = root; form.say = say || said;
  root.addEventListener("input", (e) => {
    if (!form.bad || !form.bad.length) return;
    const [row, key] = e.target.boxFor || [];
    form.bad = form.bad.filter((b) => b[0] !== row || b[1] !== key);
    if (!form.bad.length) form.err = null;
    showWhy(form);
  });
  showWhy(form);
  return root;
}
function showWhy(form) {
  const bad = form.bad || [], why = form.root.querySelector(".form-err"), text = form.say(form.err);
  let marks = 0;
  const same = (a, b) => { const x = readAmount(a), y = readAmount(b); return a === b || (!x.invalid && !y.invalid && x.value === y.value); };      // a figure is written anew when its box is left
  form.root.querySelectorAll("input, select, textarea").forEach((n) => { const at = n.boxFor && bad.some(([row, key, was]) => row === n.boxFor[0] && key === n.boxFor[1] && same(was, n.value)); markInvalid(n, at); if (at) marks++; });
  if (why.textContent !== text) why.textContent = text;
  why.hidden = !text || (bad.length > 0 && !marks);
}
// Something in the form was changed by a button: a reason that is about boxes stays with them.
const dropWhy = (form) => { if (!form.bad || !form.bad.length) form.err = null; };

function saveRun(form, o) {
  if (S.locked || form.busy) return;
  form.busy = true; form.saving = true; form.reading = !!o.meet; form.err = form.bad = null;
  const before = saveNow, free = () => { form.busy = form.saving = form.reading = false; };
  const run = (async () => {
    if (before) await before;                      // two payouts pressed one after the other: one request at a time
    let d, body = o.body;
    if (o.meet) {
      if (S.locked) return;
      try { d = await api("month", { month: o.month }); } catch (e) {
        if (S.locked) return;
        saveFails++; free();
        form.err = () => tr(whyNot(e)) + (NOT_SAVED[e.raw] ? "" : " " + tr("Nothing was saved."));
        o.failed(e);
        return;
      }
      if (S.locked) return;
      form.busy = form.reading = false;            // in use again under the question, so that the keyboard finds its place afterwards
      body = await o.meet(d);
      if (S.locked) return;
      if (!body) { if (body === false) saveFails++; free(); return; }
      form.busy = true;
      renderAll();
    }
    try {
      d = await api(o.action, body);
    } catch (e) {
      if (S.locked) return;
      const look = mayBeSaved(e) ? o.look : null;
      let seen = null;
      if (look) {
        try { seen = await look.ask(); } catch (x) { /* why it was not saved is said */ }
        if (S.locked) return;
      }
      if (seen && look.stands(seen)) d = seen;
      else {
        saveFails++;
        free();
        form.err = whyNot(e);
        if (look) look.put(seen);
        if (o.failed) o.failed(e); else renderAll();
        return;
      }
    }
    if (S.locked) return;
    free();
    o.took(d);
  })();
  saveNow = run;
  run.finally(() => { if (saveNow === run) saveNow = null; });
  if (o.start) o.start(); else renderAll();
}
// the browser's own warning while an answer is on its way (what is typed and not sent has the kit's)
window.addEventListener("beforeunload", (e) => { if (saveNow && !S.locked && !(typeof kitHubLeaving !== "undefined" && kitHubLeaving)) { e.preventDefault(); e.returnValue = ""; } });

// look, for what the month's own document shows
const monthLook = (month, stands) => ({ ask: () => api("month", { month }), stands, put: (d) => { if (d) takeDoc(month, d); else markOld("monthDoc", "yearDoc", "brandDoc", "rulesDoc", "inDoc"); } });

// The page is drawn again after a save, or with what the file says: the button that was pressed (sel) stands where it stood on
// the screen, and has the keyboard when nothing else does: the question and the boxes that were off have taken it.
function drawAt(sel) {
  const top = () => { const n = document.querySelector(sel); return n && n.getBoundingClientRect().top; }, was = top();
  renderAll();
  const n = document.querySelector(sel), a = document.activeElement;
  if (!n) return;
  if (was !== null && Math.abs(top() - was) >= 1) window.scrollBy({ left: 0, top: top() - was, behavior: "instant" });
  if (!a || a === document.body) n.focus({ preventScroll: true });
}
// What only somebody else has changed is kept by a save, and its question says so. kept (of the form): key → { held: what stood here
// before, by }. Called with each reading: mine, was, now: what is typed, what was on file and what is by now, in a form to compare.
function keptMark(kept, key, mine, was, now, held) {
  if (mine !== was) kept.delete(key);              // typed here: no longer theirs alone
  else if (now !== was && !kept.has(key)) kept.set(key, { held, by: was });
  if (kept.has(key) && kept.get(key).by === now) kept.delete(key);
}
// For the question of Save, under who saved last and when, where the service says so. "Somebody else" may be the same person on another
// screen, so nobody is called a colleague.
const savedBy = (i) => (i && i.updated_by ? tr("This month was saved meanwhile by {who}, {when}.", { who: i.updated_by, when: fmtDate(i.updated_at) + " " + fmtTime(i.updated_at) }) : tr("Other figures were saved here meanwhile."));
const sinceLine = (text) => el("p", { class: "kit-calm" }, figures(text));
// First what somebody else has changed too, theirs → mine. more: { text, rows }, what else their save means for this one, said after it.
function sinceBox(rows, i, more) {
  const parts = [rows.length ? [tr(rows.length > 1 ? "Other values were saved for these. If you save, yours replace them:" : "Another value was saved for this. If you save, yours replaces it:"), rows] : null, more ? [more.text, more.rows] : null].filter(Boolean);
  return parts.length ? el("div", { class: "since" }, parts.map(([text, list], k) => [sinceLine((k ? "" : savedBy(i) + " ") + text), list.length ? kitChanges(list) : null])) : null;
}
// Last what only they have changed, there and now: this save leaves it as it is. told: a sinceBox stands above.
const keptBox = (rows, i, told) => (rows.length ? el("div", { class: "since kept" }, sinceLine(told ? tr("This was saved meanwhile too, and stays:") : savedBy(i) + " " + tr("This stays as saved:")), kitChanges(rows)) : null);
// Between the two the person's own changes: under a sinceBox they need a name, or they would read as part of it.
const ownLine = (since, theirs) => (since ? tr(theirs.length ? "Your other changes:" : "Your changes:") : "");

// Not saved because the right to edit is gone: the form goes with it, so the reason stays on the page.
function refused(e) { renderAll(); if (e.status === 403) toastStay(tr(whyNot(e))).focus({ preventScroll: true }); }
/* After a refusal the keyboard is at the box it is about, the first one marked, or at the reason (tabindex -1), and that is in
   sight. Somebody who types in another form by then, or has a question open, is left alone. */
function focusWhy(why) {
  const a = document.activeElement, home = why && why.closest("form, .inc-person, .screen");
  if (!why || (kitLayerOpen() && !why.closest(".modal")) || (kitUnsavedEditable(a) && !home.contains(a))) return;
  (home.querySelector('[aria-invalid="true"]') || why).focus();
  why.scrollIntoView({ block: "nearest" });
}

/* Typed and not saved: the month's inputs with a figure changed (inputs.js), a count or "Paid" (incentive.js), a manager's
   card (managers.js), a rule (rules.js), or the Correct ticket sheet with a field changed (tickets.js tkSheet). What is
   being saved is not asked about. */
const typingDirty = () => !S.locked && S.ready && (inputsDirty() || payDirty() || mgrDirty() || rulesDirty() || (!!tkSheet && tkSheet.dirty()));
// What is typed, as a text: tells what a person has agreed to drop from what was typed after that.
const typedKey = () => JSON.stringify([inputsDirty() && inputsKey(S.form), payDirty() && payTyped().map(([k, r]) => [k, payKey(r)]), mgrDirty() && mgrKey(S.mgr.form),
  rulesDirty() && [S.ruleForm.pattern, S.ruleForm.note], !!tkSheet && tkSheet.dirty() && tkSheet.text()]);
// Leave was said: the typing is dropped (the form is built again from the month on file; the sheet closes). A payout on
// its way is not typing: its row stays, for the answer.
function dropTyping() {
  const any = typingDirty();
  if (inputsDirty()) S.form = null;
  if (payDirty()) payTyped().forEach(([k]) => { delete S.pay.rows[k]; });
  if (mgrDirty()) S.mgr.form = null;
  if (rulesDirty()) S.ruleForm = null;
  if (tkSheet && tkSheet.dirty()) tkSheet.drop();
  if (any) renderAll();
}
// May the person go? The question about what is typed, then the answers to the saves on their way, then the question again
// if more was typed meanwhile. agreed: the typing (typedKey) the person has already said Leave about. → a promise of true / false
async function mayLeave(agreed) {
  for (;;) {
    if (typingDirty() && typedKey() !== agreed) {
      if (!(await kitUnsavedAsk(LANG))) return false;
      agreed = typedKey();
    }
    if (S.locked) return false;
    if (!saveNow) return true;
    const fails = saveFails;
    toast(tr("Still saving…"));
    saveWaits = true;
    await saveNow;
    saveWaits = false;
    if (S.locked || saveFails !== fails) return false;
  }
}
// The ways out of the kit's bar and menu (ui/shell.js), which has asked about the typing by then. to: the address, none for
// Lock. The screen that is open, chosen in the menu, is no way out: no step to go back over.
async function kitLeave(to) {
  if (!(await mayLeave(typedKey()))) return false;
  dropTyping();
  return !to || to.split("#")[0] !== location.href.split("#")[0] || to.split("#")[1] !== "/" + S.screen;
}
// A way out inside the tool (a tab, another month). Of several taken while one waits, the last one counts.
let wayOut = 0;
function leaveThen(go) {
  const me = ++wayOut;
  if (!typingDirty() && !saveNow) { go(); return; }
  mayLeave().then((ok) => { if (ok && me === wayOut && !S.locked) { dropTyping(); go(); } });
}
function tabGo(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const href = e.currentTarget.getAttribute("href");
  if (href === "#/" + S.screen) { e.preventDefault(); return; }          // the open tab: no step to go back over
  if (!typingDirty() && !saveNow) { wayOut++; return; }
  e.preventDefault();
  leaveThen(() => { location.hash = href; });
}

/* ---------------------------------------------------------------- messages
   toast(): a passing word, 3 seconds. toastStay(): what was refused or failed where no form is there to say it; it stays
   until it is closed or the page locks, each with its own ×, the same line once. */
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  toastPlace();
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 3000);
}
function toastStay(msg) {
  let host = $("#toast-stay");
  if (!host) { host = el("div", { id: "toast-stay", class: "toast err show", role: "alert" }); document.body.appendChild(host); }
  const old = [...host.children].find((n) => n.firstChild.textContent === msg);
  if (old) old.remove();                           // said again: read out again, still one line
  const line = el("div", { tabindex: "-1" }, el("p", { text: msg }), el("button", { type: "button", "aria-label": tr("Close"), text: "×",
    onclick: () => { line.remove(); if (!host.children.length) host.remove(); toastPlace(); } }));
  host.appendChild(line);
  host.scrollTop = host.scrollHeight;
  toastPlace();
  return line;
}
// the passing word stands above the lines that stay
function toastPlace() { const host = $("#toast-stay"); $("#toast").style.bottom = host ? Math.round(window.innerHeight - host.getBoundingClientRect().top + 8) + "px" : ""; }
