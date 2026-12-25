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
  "It was saved.": "Это сохранено.", "It was not saved. Try again.": "Это не сохранено. Попробуйте ещё раз.", "Still saving…": "Ещё сохраняем…",
  "{what}: {why}": "{what}. {why}",
  "Not known": "Неизвестно", "Check again": "Проверить ещё раз", "No answer came. It is not known whether this was saved.": "Ответа не было. Неизвестно, сохранилось ли это.",
});
let queue = Promise.resolve();     // the changes on their way, one behind the other; never fails
let saveNow = null;                // the last one pressed: a promise that ends when it is answered. A way out waits for it
let saveFails = 0;                 // how many were not taken: a way out that waited looks whether it has grown
let changes = 0;                   // how many were answered: a list asked for before the last of them is asked for again (data.js)
const mayBeSaved = (e) => !e.status || e.status >= 500;
const NOT_SAVED = "It was not saved. Try again.";
// A refusal stays while one goes on to somebody else: it says what was refused, and whose it is.
const refused = (what, why) => tr("{what}: {why}", { what, why });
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
  stayOff((n) => n.dataset.key === o.key);         // what was said of it before
  const token = S.token, over = () => gone(token), save = S.saves[o.key] = { o, lost: false, unsure: false };
  cardHeld();                                      // card.js
  const said = (say) => { sayingOf = o.key; try { say(); } finally { sayingOf = null; } };
  const run = inTurn(async () => {
    if (over()) return;
    let r = null, err = null;
    try { r = await o.send(); } catch (e) { err = e; }
    if (over()) return;
    changes++;
    if (!err || !mayBeSaved(err)) {
      delete S.saves[o.key];
      if (!err) o.took(r); else { saveFails++; said(() => o.failed(err, err.message)); }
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
  return waitFor(run);
}
// A way out waits for this (a change, a new passcode).
function waitFor(run) {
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
    saveFails++; sayingOf = key;
    try { save.o.failed(save.err, save.err.status ? save.err.message + " " + tr(NOT_SAVED) : tr(NOT_SAVED)); } finally { sayingOf = null; }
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
// the browser's own warning while an answer is on its way or a passcode is on show that nobody can look up again: one's own new one,
// another administrator's (what is typed and not sent has the kit's)
window.addEventListener("beforeunload", (e) => { if ((saveNow || ownNew || $("#code-dialog[data-once]")) && !S.locked && !(typeof kitHubLeaving !== "undefined" && kitHubLeaving)) { e.preventDefault(); e.returnValue = ""; } });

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
// more was typed meanwhile. A passcode that came on screen while one waited is to be read first: one stays. agreed: the typing (typedKey) the person has already said Leave about. → a promise of true / false
async function mayLeave(agreed) {
  for (;;) {
    if (typingDirty() && typedKey() !== agreed) {
      if (!(await kitUnsavedAsk(LANG))) return false;
      agreed = typedKey();
    }
    if (S.locked) return false;
    if (!saveNow) return true;
    const fails = saveFails, word = tr("Still saving…");
    toast(word, false, true);
    await saveNow.catch(() => {});
    if ($("#toast").textContent === word) toastOff();
    if (S.locked || saveFails !== fails || codeOpen()) return false;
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
// became of it, and asks nothing more. Meanwhile no code comes on screen and none is issued any more (codes.js looks at locking). The one
// exception: one's own new passcode was sent already. The old one is dead by then, and locked now nobody would ever see the new one:
// Lock waits for its box, and the box's button locks. → true; false when that box stands there
const LOCK_WAIT_MS = 2000;
let locking = false;
async function lockSoon() {
  if (ownRun && !S.locked) {
    toast(tr("Your new passcode is on its way. Wait for it."), false, true);
    await ownRun.catch(() => {});
    toastOff();
    const lost = $("#pass-unknown");
    if (lost) lost.dataset.lock = "1";              // closed, it locks (codes.js)
    if (S.locked || codeOpen()) return S.locked;
  }
  locking = true;
  if (saveNow && !S.locked) {
    toast(tr("Still saving…"), false, true);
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

/* ------------------------------------------------------------ the messages
   toast(text): a passing word, 3 seconds; with hold it stands until the next one or toastOff().
   toast(text, true): what was refused or failed. It stays until it is closed (×), the page is locked, or the same thing is
   changed again (key: what the change is about, as in saveRun); said again it is still one line. A box or a question lies over it. */
let sayingOf = null;               // what the change is about whose outcome is being said (saveRun)
function toast(msg, isErr, hold) {
  if (isErr) return toastStay(msg, sayingOf);
  const t = $("#toast");
  t.textContent = msg;
  toastPlace();
  t.classList.add("show");
  clearTimeout(toast._t);
  if (!hold) toast._t = setTimeout(toastOff, 3000);
}
function toastOff() { clearTimeout(toast._t); $("#toast").classList.remove("show"); }
function toastStay(msg, key) {
  let host = $("#toast-stay");
  if (!host) { host = el("div", { id: "toast-stay", class: "toast err show", role: "alert" }); document.body.appendChild(host); }
  toastOff();
  [...host.children].filter((n) => n.firstChild.textContent === msg || (key && n.dataset.key === key)).forEach((n) => n.remove());
  host.appendChild(el("div", { "data-key": key || null }, el("p", { text: msg }), el("button", { type: "button", "aria-label": tr("Close"), text: "×", onclick: (e) => stayOff((n) => n === e.currentTarget.parentElement) })));
  host.scrollTop = host.scrollHeight;
  toastPlace();
}
// takes away the lines this says yes to; the keyboard goes on on the page
function stayOff(which) {
  const host = $("#toast-stay");
  if (!host) return;
  const had = host.contains(document.activeElement);
  [...host.children].filter(which).forEach((n) => n.remove());
  if (!host.firstChild) host.remove();
  if (had && !document.activeElement.closest("#toast-stay")) focusCard("#main button:not(:disabled), #main a[href]");
  toastPlace();
}
function toastPlace() { const host = $("#toast-stay"); $("#toast").style.bottom = host ? Math.round(window.innerHeight - host.getBoundingClientRect().top + 8) + "px" : ""; }
