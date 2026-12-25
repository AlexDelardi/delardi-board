/* Delardi Access — saving.js
   One way for every change: a right, a person, Add, switching on and off, the hand-over, a device's name, Forget, notices read.
   saveRun() sends them one after the other, never two at once, so that an older answer cannot paint over a newer one.
   No answer came, one that cannot be read, or the service broke: the change may have been made all the same, and only the service
   can tell. The page reads again and says what is on file: "It was saved." or "It was not saved. Try again." When that reading does
   not come either, what was pressed is shown as not known, with "Check again": never as on or off. The next reading that
   comes, whoever asked for it, settles it.
   A way out while a save runs waits for its answer: saved, it goes on; not saved, the person stays with the reason. Lock alone
   waits two seconds at most and then locks (lockSoon). */
Object.assign(RU, {
  "It was saved.": "Это сохранено.", "It was not saved. Try again.": "Это не сохранено. Попробуйте ещё раз.", "Still saving…": "Ещё сохраняю…",
  "Not known": "Неизвестно", "Check again": "Проверить ещё раз", "No answer came. It is not known whether this was saved.": "Ответа не было. Неизвестно, сохранилось ли это.",
});
let queue = Promise.resolve();     // the changes on their way, one behind the other; never fails
let saveNow = null;                // the last one pressed: a promise that ends when it is answered. A way out waits for it
let saveFails = 0;                 // how many were not taken: a way out that waited looks whether it has grown
let changes = 0;                   // how many were answered: a list asked for before the last of them is asked for again (data.js)
const mayBeSaved = (e) => !e.status || e.status >= 500;
const NOT_SAVED = "It was not saved. Try again.";
function inTurn(work) {
  const run = queue.then(work);
  queue = run.then(() => {}, (e) => { if (e.status === undefined) console.error(e); });
  return run;
}
/* saveRun({ key, kind, send, stands, took, failed, unsure }) → a promise that ends when the outcome is said
     key     what is being changed ("right|<person>|<right>", "person|<id>", "add", "device|<id>", "read|…"): held until it is known
     kind    the slot that shows it (data.js READS)
     about   what of the person it changes, when one key stands for several ("form", "active", "tasks"): "Not known" is said of that alone
     send()  the request
     stands() after a reading: does the file hold it? May ask the service itself (a promise); one that fails leaves it not known
     took(r) saved; r is null when the answer was lost and the file says so
     failed(e, why) refused, or not on file: why is what to say
     unsure() neither the answer nor the reading came: draw it as not known (S.saves[key].unsure)
   After a lock, or in another session, none of them is called. */
function saveRun(o) {
  if (S.locked || S.saves[o.key]) return Promise.resolve();
  const token = S.token, over = () => gone(token), save = S.saves[o.key] = { o, lost: false, unsure: false };
  cardHeld();                                      // card.js
  const run = inTurn(async () => {
    if (over()) return;
    let r = null, err = null;
    try { r = await o.send(); } catch (e) { err = e; }
    if (over()) return;
    changes++;
    if (!err || !mayBeSaved(err)) {
      delete S.saves[o.key];
      if (!err) o.took(r); else { saveFails++; o.failed(err, err.message); }
      cardHeld();
      return;
    }
    save.lost = true; save.err = err;
    try { await readNow(o.kind); } catch (e) { /* not known, then */ }
    if (over()) return;
    if (S.saves[o.key] === save) { saveFails++; save.unsure = true; o.unsure(); }
    cardHeld();
    renderAll();
  });
  saveNow = run;
  run.then(() => {}, () => {}).then(() => { if (saveNow === run) saveNow = null; });
  return run;
}
// A reading has come: each change of its kind whose answer was lost is on file, or it is not.
async function settle(kind) {
  for (const [key, save] of Object.entries(S.saves)) {
    if (!save.lost || save.o.kind !== kind) continue;
    let on;
    try { on = await save.o.stands(); } catch (e) { continue; }
    if (S.saves[key] !== save) continue;
    delete S.saves[key];
    if (on) { save.o.took(null); cardHeld(); continue; }
    saveFails++;
    save.o.failed(save.err, save.err.status ? save.err.message + " " + tr(NOT_SAVED) : tr(NOT_SAVED));
    cardHeld();
  }
}
const savingAt = (key) => !!S.saves[key] && !S.saves[key].unsure;
const unsureAt = (key) => !!S.saves[key] && S.saves[key].unsure;
const unsureOf = (key, about) => unsureAt(key) && S.saves[key].o.about === about;
// What to say of a change that was saved: a lost answer is told apart.
const savedSay = (r, text) => (r ? text : tr("It was saved.") + (text ? " " + text : ""));
const againBtn = (kind) => el("button", { type: "button", class: "btn again", disabled: S[kind].busy ? true : null, onclick: () => load(kind), text: tr("Check again") });
const unsureBox = (kind, id) => el("div", { class: "unsure-box", role: "alert", id: id || null }, el("p", { text: tr("No answer came. It is not known whether this was saved.") }), againBtn(kind));
// the browser's own warning while an answer is on its way (what is typed and not sent has the kit's)
window.addEventListener("beforeunload", (e) => { if (saveNow && !S.locked && !(typeof kitHubLeaving !== "undefined" && kitHubLeaving)) { e.preventDefault(); e.returnValue = ""; } });

/* ------------------------------------------------------------ the ways out
   Typed and not saved (ui/unsaved.js asks before every way out while it is): the person form differs from what was
   loaded, or a device name being typed differs from the saved one. What is being saved is not asked about. */
function panelDirty() {
  const P = S.panel;
  return !S.locked && !!P && !P.busy && JSON.stringify(P.form) !== P.orig;
}
function deviceDirty() {
  const st = S.devices, d = st.editing !== null && (st.data || []).find((x) => x.id === st.editing);
  return !S.locked && !!d && st.typed.trim() !== (d.name || "");
}
const typingDirty = () => panelDirty() || deviceDirty();
// What is typed, as a text: tells what a person has agreed to drop from what was typed after that.
const typedKey = () => JSON.stringify([panelDirty() && S.panel.form, deviceDirty() && [S.devices.editing, S.devices.typed]]);
// Leave was said: the typing is dropped (the card shows what is on file, the device name goes back).
function dropTyping() {
  if (panelDirty()) { const P = S.panel; P.form = P.person ? formFor(P.person) : JSON.parse(P.orig); P.orig = JSON.stringify(P.form); P.err = null; renderPanel(); }
  if (deviceDirty()) { S.devices.editing = null; renderAll(); }
}
// May the person go? The question about what is typed, then the answer to the save on its way, then the question again if
// more was typed meanwhile. agreed: the typing (typedKey) the person has already said Leave about. → a promise of true / false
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
    await saveNow.catch(() => {});
    if (S.locked || saveFails !== fails) return false;
  }
}
// The ways out of the kit's bar and menu (ui/shell.js), which has asked about the typing by then. to: the address, none for Lock.
async function kitLeave(to) {
  codesAway();
  if (to === undefined) return lockSoon();
  if (!(await mayLeave(typedKey()))) return false;
  dropTyping();
  return true;
}
// Lock always locks. A save on its way gets two seconds, so that it can still be told whether it went; then the page locks, whatever
// became of it, and asks nothing more. Meanwhile no code comes on screen (codes.js looks at locking). → true, always
const LOCK_WAIT_MS = 2000;
let locking = false;
async function lockSoon() {
  locking = true;
  if (saveNow && !S.locked) {
    toast(tr("Still saving…"));
    await Promise.race([saveNow.catch(() => {}), new Promise((done) => setTimeout(done, LOCK_WAIT_MS))]);
  }
  return true;
}
// A way out inside the tool (a tab, another person, Close). Of several taken while one waits, the last one counts.
let wayOut = 0;
function leaveThen(go) {
  const mine = ++wayOut;
  codesAway();                                     // codes.js: gone at once, also while the question stands
  if (!typingDirty() && !saveNow) { go(); return; }
  mayLeave().then((ok) => { if (ok && mine === wayOut && !S.locked) { dropTyping(); go(); } });
}
// A link inside the tool (a tab, See rights). A new tab is left alone.
function linkGo(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const href = e.currentTarget.getAttribute("href");
  leaveThen(() => { location.hash = href; });
}

/* ------------------------------------------------------------- the message */
function toast(msg, isErr) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("err", !!isErr);
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 4200);
}
