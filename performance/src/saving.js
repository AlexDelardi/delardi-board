/* Delardi Performance — saving.js
   Typed, being saved, saved: one way for every form (the inputs, a payout, a manager's card, a rule, the Correct ticket sheet).
   saveRun(form, { action, body, took }) sends one request and holds the form's boxes off while it runs (form.busy). A way out
   that is taken meanwhile waits for the answer ("Still saving"): saved, it goes on; not saved, the person stays at the form
   with the text and the reason (form.err). Typed and not sent, the unsaved question is asked first (ui/unsaved.js). */
let saveNow = null;                // the save on its way: a promise of true (saved) or false (not)
function saveRun(form, o) {
  if (S.locked || form.busy) return Promise.resolve(false);
  form.busy = true; form.saving = true; form.err = null;
  const before = saveNow;
  const run = (async () => {
    if (before) await before;                      // two payouts pressed one after the other: one request at a time
    let d;
    try {
      d = await api(o.action, o.body);
    } catch (e) {
      if (S.locked) return false;
      form.busy = form.saving = false;
      form.err = e.raw || e.message;               // in English: drawn in the page's language
      if (o.failed) o.failed(e); else renderAll();
      return false;
    }
    if (S.locked) return false;
    form.busy = form.saving = false;
    o.took(d);
    return true;
  })();
  saveNow = run;
  run.finally(() => { if (saveNow === run) saveNow = null; });
  if (o.start) o.start(); else renderAll();
  return run;
}
// → true when nothing is being saved, or when it has been; false when it was not saved.
function saveEnds() {
  if (!saveNow) return Promise.resolve(true);
  toast(tr("Still saving…"));
  return saveNow.then((ok) => (ok ? saveEnds() : false));
}
// the browser's own warning while an answer is on its way (what is typed and not sent has the kit's)
window.addEventListener("beforeunload", (e) => { if (saveNow && !S.locked && !(typeof kitHubLeaving !== "undefined" && kitHubLeaving)) { e.preventDefault(); e.returnValue = ""; } });

/* Typed and not saved: the month's inputs with a figure changed (inputs.js), a count or "Paid" (incentive.js), a manager's
   card (managers.js), a rule (rules.js), or the Correct ticket sheet with a field changed (month.js tkSheet). What is
   being saved is not asked about. */
const typingDirty = () => !S.locked && S.ready && (inputsDirty() || payDirty() || mgrDirty() || rulesDirty() || (!!tkSheet && tkSheet.dirty()));
// Leave was said: the typing is dropped (the form is built again from the month on file; the sheet closes).
function dropTyping() {
  const any = typingDirty();
  if (inputsDirty()) S.form = null;
  if (payDirty()) S.pay = null;
  if (mgrDirty()) S.mgr.form = null;
  if (rulesDirty()) S.ruleForm = null;
  if (tkSheet && tkSheet.dirty()) tkSheet.drop();
  if (any) renderAll();
}
// May the person go? The question about what is typed, then the answer to a save that is on its way. → a promise of true / false
async function mayLeave() {
  if (typingDirty() && !(await kitUnsavedAsk(LANG))) return false;
  return saveEnds();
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
