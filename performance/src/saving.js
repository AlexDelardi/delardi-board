/* Delardi Performance — saving.js
   Typed, being saved, saved: one way for every form (the inputs, a payout, a manager's card, a rule, the Correct ticket sheet).
   saveRun(form, { action, body, took }) sends one request and holds the form's boxes off while it runs (form.busy). A way out
   that is taken meanwhile waits for the answers ("Still saving"): all saved, it goes on; one of them not saved, the person
   stays at the form with the text and the reason (form.err). Typed and not sent, the unsaved question is asked first
   (ui/unsaved.js), and once more for what is typed while the way out waits. */
let saveNow = null;                // the save on its way, the last one pressed: a promise that ends when it is answered
let saveFails = 0;                 // how many saves were not taken: a way out that waited looks whether it has grown
let saveWaits = false;             // a way out is waiting for the save
function saveRun(form, o) {
  if (S.locked || form.busy) return;
  form.busy = true; form.saving = true; form.err = null;
  const before = saveNow;
  const run = (async () => {
    if (before) await before;                      // two payouts pressed one after the other: one request at a time
    let d;
    try {
      d = await api(o.action, o.body);
    } catch (e) {
      if (S.locked) return;
      saveFails++;
      form.busy = form.saving = false;
      form.err = e.raw || e.message;               // in English: drawn in the page's language
      if (o.failed) o.failed(e); else renderAll();
      return;
    }
    if (S.locked) return;
    form.busy = form.saving = false;
    o.took(d);
  })();
  saveNow = run;
  run.finally(() => { if (saveNow === run) saveNow = null; });
  if (o.start) o.start(); else renderAll();
}
// the browser's own warning while an answer is on its way (what is typed and not sent has the kit's)
window.addEventListener("beforeunload", (e) => { if (saveNow && !S.locked && !(typeof kitHubLeaving !== "undefined" && kitHubLeaving)) { e.preventDefault(); e.returnValue = ""; } });

// Not saved because the right to edit is gone: the form goes with it, so the reason stays on the page.
function refused(e) { renderAll(); if (e.status === 403) toastStay(e.message); }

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
  const line = el("div", {}, el("p", { text: msg }), el("button", { type: "button", "aria-label": tr("Close"), text: "×",
    onclick: () => { line.remove(); if (!host.children.length) host.remove(); toastPlace(); } }));
  host.appendChild(line);
  host.scrollTop = host.scrollHeight;
  toastPlace();
}
// the passing word stands above the lines that stay
function toastPlace() { const host = $("#toast-stay"); $("#toast").style.bottom = host ? Math.round(window.innerHeight - host.getBoundingClientRect().top + 8) + "px" : ""; }
