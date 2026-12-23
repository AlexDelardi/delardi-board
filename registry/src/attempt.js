/* ===========================================================================
   One reference for each press of Post (wave 6, slice 6.4, step B; api/README.md "post_once", "post_check")
   The rule: a sale is called "not posted" only on the server's word. No answer, an error, an answer that cannot be read
   and a missing right are never that word: the sale stays frozen and the till asks again.
   - Each press of Post makes a new reference, kept with the frozen copy before anything is sent (outcome.js
     freezeAttempt); a reload keeps it. The server never makes a second ticket under it.
   - postOnce sends the sale. When the answer is lost, askPosted asks the server about the reference. Asking CLOSES a
     reference nobody used, so a request that arrives later is refused: that is what makes "not posted" a fact. So the
     till asks only once the answer to the post is lost, never while it is still awaited.
   - Posted: the receipt opens, if the mode and the total are the frozen sale's. Not posted: the sale comes back, editable,
     to the account that sent it, in the mode it was sent in, and the tab keeps it from then on (comeback.js); the seller
     presses Post, the till never does.
   - A service of before the reference says "Unknown action" and has posted nothing: the reference is taken off the kept
     copy, THAT is saved, and only then the sale goes the old way (pay.js postSale). The order matters: a sale sent
     without a reference but kept with one would be asked about later, and called "not posted" although it was.
   - A sale without a reference is never asked about here: the server would answer a wrong "not posted". It keeps the check
     in Tickets (outcome.js, step A).
   The words and the drawing are in outcome-view.js (askBox, settledNotes).
   ========================================================================= */
const ASK_AGAIN_MS = [2000, 5000, 10000];         // no answer yet: asked again after these, then on "Check again" and when the connection returns
const SAID_OLD_SERVICE = "Unknown action: post_once";
const SAID_CLOSED = "This attempt was closed as not posted. Post the sale again.";
const SAID_OTHER_SALE = "This posting reference belongs to another sale.";
const NOT_POSTED = "Checked: this sale was not posted. You can post it again.";
// S.ask: the question about S.attempt: { id, state: "asking" | "waiting" (asks again by itself) | "stopped", no, status }
//   no: why there is no answer yet: null (first question) | "running" | "connection" | "server" | "unreadable" | "mismatch"
//   (the server names a ticket that is not this sale) | "right" (this account may not ask) | "keep" (not posted, but the tab
//   cannot keep the sale for its account)
// S.settled: what became of a frozen sale that left the screen: { say: "other" | "void" | "cleared" | "kept", … }, until closed;
//   and "posted" | "back" when the answer came while the person was elsewhere in the till (elsewhere())
S.ask = null; S.settled = [];
let askSeq = 0, askTimer = 0;

const hasRef = (a) => !!a && typeof a.ref === "string" && TICKET_ID_RE.test(a.ref);
function newPostRef() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + x.toString(16).padStart(2, "0")).join("");
}

/* -------------------------------------------------------------- the post */
// Sends the frozen sale under its reference and settles what the answer proves. true: the service is of before the
// reference and posted nothing, the kept copy has no reference any more, and the caller sends the sale the old way.
async function postOnce(a, token) {
  postingId = a.id;
  const timer = setTimeout(() => attemptUnknown(a.id, "timeout"), SEND_LIMIT_MS);
  let r = null, fault = null;
  try { r = await api("post_once", { post_ref: a.ref, expect_mode: a.mode, sale: a.sent }); } catch (e) { fault = e; }
  clearTimeout(timer);
  if (postingId === a.id) postingId = null;
  if (!S.attempt || S.attempt.id !== a.id) return false;         // settled meanwhile (the till asked, or it was handed off)
  const code = fault ? fault.status : 0, said = fault && typeof fault.raw === "string" ? fault.raw : "";
  // The session was refused and the page is locked: the sale is kept for its account and asked about before it comes back.
  if (code === 401 && S.locked && S.token === null && sameName(a.account, S.name)) { attemptRefused(a, fault); return false; }
  if (S.locked) return false;                                    // asked about at the next sign-in (outcomeBoot)
  if (S.token !== token) { answerLost(a, "unexpected", code); return false; }   // an answer to another session: asked by this one
  if (!fault) {
    const kind = String((r && r.post_ref) || "").toLowerCase() === a.ref.toLowerCase() ? readPosted(a, r) : "unreadable";
    if (kind === "same") settlePosted(a, r); else answerLost(a, kind);
    return false;
  }
  if (code === 400 && said === SAID_OLD_SERVICE) return withoutRef(a);
  if (code === 409 && said === SAID_CLOSED) { notPosted(a); return false; }
  // 409: said only for a sale the server has closed. A 400 is a refusal when the till knows the sentence (sales-api's own
  // checks, before the database); any other, and a 403, is said once the server's word is there that nothing was posted.
  if (said && ((code === 409 && said !== SAID_OTHER_SALE) || (code === 400 && knownRefusal(fault)))) { attemptRefused(a, fault); return false; }
  if (said && (code === 400 || code === 403)) { a.said = said; answerLost(a, code === 403 ? "forbidden" : "unexpected", code); return false; }
  answerLost(a, pageLeaving ? "reloaded" : code === 403 ? "unexpected" : faultKind(fault), code);
  return false;
}
// The answer to the post is lost: from now on the till asks. After the 30 seconds it is asking already, or has stopped.
function answerLost(a, why, status) {
  if (a.state === "sending") attemptUnknown(a.id, why, status);
  else { storeJSON(ATTEMPT_KEY, a); askPosted(); }
}
function withoutRef(a) {
  if (a.state !== "sending") { notPosted(a); return false; }     // told "not known" already: nothing goes out by itself now
  const bare = Object.assign({}, a);
  delete bare.ref;
  if (storeJSON(ATTEMPT_KEY, bare)) { delete a.ref; return true; }
  endAttempt();                                                  // the tab cannot keep it: nothing is sent
  comeBack(a, { text: tr("This tab could not keep a copy of the sale, so it was not sent. Nothing was posted."), stored: false });
  backOnReview();
  return false;
}

/* ---------------------------------------------------------- the question */
function askOver() { clearTimeout(askTimer); askSeq++; S.ask = null; }
// Asks the server whether S.attempt was posted. tries: how many times it was asked again already.
async function askPosted(tries) {
  const a = S.attempt, n = tries || 0;
  if (!hasRef(a) || a.state === "sending" || S.locked || pageLeaving) return;
  clearTimeout(askTimer);
  const seq = ++askSeq, token = S.token, last = S.ask && S.ask.id === a.id ? S.ask : null;
  const show = (state, no, status) => { S.ask = { id: a.id, state, no: no || null, status: status || null }; redrawAsk(); };
  if (!S.rights.post && !S.rights.manage) { show("stopped", "right"); return; }
  show("asking", last && last.no, last && last.status);
  let r = null, fault = null, limit = 0;
  try {
    // the server waits up to 3 seconds for a post still running; the limit is for an answer that never comes
    r = await Promise.race([api("post_check", { post_ref: a.ref }), new Promise((ok, no) => { limit = setTimeout(() => no({ status: 0 }), SEND_LIMIT_MS); })]);
  } catch (e) { fault = e; }
  clearTimeout(limit);
  if (seq !== askSeq || !S.attempt || S.attempt.id !== a.id || S.locked) return;   // asked again since, settled, or locked (asked at the next sign-in)
  if (S.token !== token) { askPosted(); return; }                // somebody else signed in: the answer depends on who asks
  let no = null;
  if (fault) no = fault.status ? "server" : "connection";
  else if (r && r.state === "not_posted") { notPosted(a); return; }
  else if (r && r.state === "running") no = "running";
  else if (r && r.state === "posted" && r.mine === false && r.ticket_no === undefined && r.total === undefined) { settled(a, { say: "other", name: a.account }); return; }
  else {
    no = readPosted(a, r);
    if (no === "same") { settlePosted(a, r); return; }
  }
  if (no === "mismatch" || n >= ASK_AGAIN_MS.length) { show("stopped", no, fault && fault.status); return; }
  show("waiting", no, fault && fault.status);
  askTimer = setTimeout(() => askPosted(n + 1), ASK_AGAIN_MS[n]);
}
window.addEventListener("online", () => { if (!S.ask || S.ask.no !== "mismatch") askPosted(); });
// The server answers, but not this question (a service set back to before the reference, a fault that stays), or it names
// another ticket: the check in Tickets and the hand-off of step A are offered too.
const askStuck = (a) => !!S.ask && S.ask.id === a.id && S.ask.state === "stopped" && ["server", "unreadable", "mismatch"].includes(S.ask.no);

/* ----------------------------------------------------------- the answers */
// The answer can come while a reload is already on its way: the page would clear the sale, open the receipt and
// be gone, and the next one would show an empty till, with a ticket nobody was told about. So the tab's copy goes only a
// moment after the person was told; loaded again before that, the till asks again and says the same, unless the address is
// that very receipt (told: its ticket).
const TOLD_MS = 3000;
let toldId = null, toldTimer = 0;
function dropLater(a, ticket) {
  dropTold();                                                    // one before it
  toldId = a.id;
  storeJSON(ATTEMPT_KEY, Object.assign({}, a, { told: ticket }));
  toldTimer = setTimeout(dropTold, TOLD_MS);
}
function dropTold() {
  clearTimeout(toldTimer);
  const k = toldId ? readJSON(ATTEMPT_KEY) : null;
  if (k && k.id === toldId && !(S.attempt && S.attempt.id === toldId)) storeJSON(ATTEMPT_KEY, null);
  toldId = null;
}
const seenAlready = (a) => !!a && !!a.told && route().name === "receipt" && route().arg === a.told;
// on from the receipt, to a new sale or elsewhere: it has been seen
window.addEventListener("hashchange", (e) => { if (/#\/receipt\//.test(e.oldURL)) dropTold(); });
// "same": posted, and it is this sale; "mismatch": a whole answer, but another mode or total; else "unreadable".
function readPosted(a, r) {
  if (!r || typeof r !== "object" || r.state !== "posted" || !["posted", "void", "cleared"].includes(r.status) || blank(r.ticket_no) ||
    (r.mode !== "live" && r.mode !== "training") || blank(r.total) || !Number.isFinite(Number(r.total)) ||
    (r.status !== "cleared" && !(typeof r.ticket_id === "string" && TICKET_ID_RE.test(r.ticket_id)))) return "unreadable";
  return r.mode === a.mode && Number(r.total) === a.total ? "same" : "mismatch";
}
// Tickets, Settings: something may be typed there (a void reason), so an answer never changes the screen: a notice says it,
// and one sentence stands on the sale screen.
const elsewhere = () => !["sale", "pay", "review", "receipt"].includes(route().name);
// The frozen sale is the one on screen again: its editable copy is written first (comeback.js), then the frozen one goes. If
// that copy cannot be written, the frozen one stays with what was refused: loaded again, the till asks, and says the same.
function givenBack(a, refusal) {
  const kept = comeBack(a, refusal), stays = !kept && hasRef(a);
  endAttempt(stays);
  if (stays) storeJSON(ATTEMPT_KEY, Object.assign({}, a, { state: "unknown", said: refusal.checked ? undefined : refusal.text }));
}
// A sale not posted is on screen again (S.sale, S.refusal are set): the review shows it.
function backOnReview() {
  if (!elsewhere()) { if (route().name === "review") renderAll(); else go("#/review"); return; }
  const note = { say: "back" };
  S.settled.push(note);
  redrawOutcome();
  toast([settledText(note), backWarning()].filter(Boolean).join(" "), true);
}
function settlePosted(a, r) {
  if (r.status === "posted" && elsewhere()) { S.lastPosted = r; settled(a, { say: "posted", no: shownNo(r) }); }
  else if (r.status === "posted") attemptPosted(a, r);
  else settled(a, { say: r.status, no: shownNo(r) });            // voided or cleared since: said, and the sale does not come back
}
// The frozen sale is over and nothing of it comes on screen: one sentence says what became of it, on the sale screen, and
// in a notice as well when the person is somewhere else in the till.
function settled(a, note) {
  const waits = note.say === "kept";                             // safe in the tab's list already
  endAttempt(!waits);
  if (!waits) dropLater(a, null);
  S.sale = newSale(); S.lastPct = null; S.refusal = null;
  S.settled.push(note);
  if (a.draft_id) loadDrafts();                                  // posted: its suspended sale is gone
  if (["sale", "pay", "review"].includes(route().name)) { go("#/sale"); return; }
  redrawOutcome();
  toast(settledText(note), true);
}
// Proven not posted. It goes back on screen only for the account that sent it, with the post right, in the mode it was sent
// in; else it waits in this tab for that account, as a sale refused with a 401 does (outcome.js takeRefused), with nothing
// left to ask. A test sale never comes up on a Live till.
function notPosted(a) {
  const text = a.said || NOT_POSTED;                             // a.said: why the server refused one copy (a missing right)
  const own = sameName(a.account, S.name) && S.rights.post;
  if (own && S.mode === a.mode) {
    givenBack(a, { text, more: a.more || "", checked: !a.said });
    backOnReview();
    return;
  }
  if (!keepRefused({ id: a.id, account: a.account, mode: a.mode, sale: a.sale, lastPct: a.lastPct === undefined ? null : a.lastPct, text, checked: true, at: new Date().toISOString() })) {
    clearTimeout(askTimer);
    S.ask = { id: a.id, state: "stopped", no: "keep", status: null };
    redrawAsk();
    return;
  }
  settled(a, { say: "kept", name: a.account, own, mode: a.mode === S.mode ? null : a.mode });
}
