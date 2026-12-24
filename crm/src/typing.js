/* ===========================================================================
   Typing that is not saved: what counts as such, and the question "Leave without saving?" (ui/unsaved.js) on every way out,
   the browser's Back included.
   ========================================================================= */

/* -------------------------------------------------------------- what counts */
// What is typed and not saved (ui/unsaved.js asks "Leave without saving?" before every way out while it is): a form that
// opens with what is on record and holds something else now (EDIT_KEY), a reason typed in the set-aside or delete form, a
// note, a contact being logged, the merge's note, the add form with anything filled or chosen. A form whose typing was
// dropped (Leave) is marked so and no longer counts.
const typedText = (v) => String(v == null ? "" : v).replace(/\r\n?/g, "\n").trim();
const chosen = (list) => list.map(String).sort().join();
const EDIT_KEY = {
  // a number typed under "Something else" counts only while that is chosen
  field: (e) => JSON.stringify(e.field === "phone" ? [e.source || "", e.source === "value" ? typedText(e.value) : "", e.basis || ""]
    : [e.field === "dob" ? (e.text != null ? e.text : isoToDmy(e.value)) : typedText(e.value), e.basis || ""]),
  owner: (e) => JSON.stringify([e.owner || "", typedText(e.reason)]),
  contact: (e) => JSON.stringify([!!e.dnc, typedText(e.note), typedText(e.ref)]),
  impdate: (e) => JSON.stringify([e.dkind || "", typedText(e.label), e.text || ""]),
  personal: (e) => JSON.stringify(e.group === "sizes" ? [chosen(e.rings), typedText(e.other), typedText(e.wrist), blank(e.neck) ? "" : Number(e.neck), typedText(e.note)]
    : e.group === "prefs" ? [chosen(e.metals), chosen(e.stones), chosen(e.styles), typedText(e.fav), typedText(e.dislikes), typedText(e.note)] : [typedText(e.text)]),
};
function editTyped() {
  const e = S.edit;
  if (S.locked || !e || e.dropped || !S.cardId) return false;
  if (EDIT_KEY[e.kind]) return e.orig !== undefined && EDIT_KEY[e.kind](e) !== e.orig;
  if (e.kind === "park" || e.kind === "delete") return !blank(e.reason);
  // a note; a contact being logged (its note, how, by whom, or a date other than the one it opened with); the reference of
  // the other record, typed and not looked up yet; the merge's
  // note, or the record to keep chosen other than the one the form suggested
  if (e.kind === "note") return !blank(e.note);
  if (e.kind === "logcontact") return !blank(e.note) || !!e.channel || (e.by || "me") !== "me" || (e.textWas !== undefined && e.text !== e.textWas);
  if (e.kind === "lookup") return !blank(e.ref);
  if (e.kind === "merge") return !blank(e.reason) || (!!e.keepWas && e.keep !== e.keepWas);
  return false;
}
function addTyped() {
  const a = S.add;
  if (S.locked || !a || a.dropped) return false;
  return ["name", "phone", "gender", "dobText", "how", "note"].some((k) => !blank(a[k])) || a.owner !== a.ownerWas;
}
const typingDirty = () => editTyped() || addTyped();
// Leave was said on a way out of the page (the wordmark, a tool, Lock) or on Back: the typing no longer counts; the
// page, or the history step being closed, takes the form away.
function forgetTyping(edit, add) {
  if (edit && S.edit) S.edit.dropped = true;
  if (add && S.add) S.add.dropped = true;
}
// Leave was said on a way out inside the page: the form with the typing closes, with its history step. Resolves once
// the history has caught up, so whatever comes next (another view, another client) starts from the step below.
function dropTyping() {
  if (addTyped()) return new Promise((res) => closeAddClient(false, res));
  if (!editTyped()) return Promise.resolve();
  return new Promise((res) => {
    S.edit = null; S.formError = null;
    popOverlay("edit", res);
    renderDrawer();
  });
}

/* ------------------------------------------------------------- the ways out */
// The question, for the ways out inside the page. What is on its way to the service is asked about too: it may still be
// refused. Saved while the question is open: the question closes by itself (act).
const askLeave = () => kitUnsavedAsk(LANG);
// A way out inside the page: the question when something is unsaved, then the typing goes, then go().
function askThen(go) {
  if (!typingDirty()) { go(); return; }
  askLeave().then((ok) => { if (ok && !S.locked) dropTyping().then(go); });
}
// The browser's Back (and a phone's back arrow) runs through syncFromHistory. The page's place as it was last seen
// (history state and address) is kept, so a Back that would close typing that is not saved is held: that place is put
// back at once (one step, at the same address and state, so the history is as long as before), and the question is
// asked. Stay: nothing more. Leave: the typing no longer counts and the page goes back one step, where the Back would
// have gone; syncFromHistory then closes the form as usual. A Back while a question is open (this one or another way
// out's) is held the same way and asks nothing: the open question decides.
let histHere = null, backAsking = false;
function noteHere() { histHere = { state: history.state, href: location.href, len: history.length }; }
["click", "keyup", "input", "change"].forEach((t) => document.addEventListener(t, () => setTimeout(noteHere, 0), true));
function holdBack(closing) {
  const depthOf = (st) => (st && st.depth) || 0;
  if (!histHere || (depthOf(history.state) === depthOf(histHere.state) && location.href === histHere.href)) return false;
  const m = /^#((?:DLD|PRS)-\d{3,4})$/.exec(location.hash);
  const cardGoes = m ? m[1] !== S.cardId : !!S.cardId;
  const edit = editTyped() && (closing.includes("edit") || closing.includes("card") || cardGoes);
  const add = addTyped() && closing.includes("add");
  const asking = backAsking || !!kitUnsavedAsking() || !!(S.edit && S.edit.asks);      // asks: "Save yours too?" (act)
  if (!edit && !add && !(asking && (closing.length || cardGoes))) return false;
  // an address typed into the bar adds a step of its own: the place is written over it rather than pushed after it
  const typed = history.length > histHere.len, went = { state: history.state, href: location.href };
  try {
    if (typed) history.replaceState(histHere.state, "", histHere.href);
    else history.pushState(histHere.state, "", histHere.href);
  } catch (e) { return false; }
  histHere.len = history.length;
  if (asking) return true;
  backAsking = true;
  const form = S.edit;
  kitUnsavedAsk(LANG).then((ok) => {
    backAsking = false;
    if (!ok || S.locked) return;
    if (edit && S.edit !== form) return;             // saved while the question was open: its step is gone already
    forgetTyping(edit, add);
    if (!typed) { history.back(); return; }
    try { history.replaceState(went.state, "", went.href); } catch (e) { return; }
    syncFromHistory();
  });
  return true;
}
