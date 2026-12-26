/* ===========================================================================
   The posting outcome (slice 6.0, U1-1 step A; Usability_U1_Plan_20Dec2026.md)
   The rule: the till never posts an uncertain sale a second time, and a search that finds nothing never turns that sale
   back into a postable one.
   - Post freezes the sale: a copy of what is sent (S.attempt: the sale, the payments, the client, the draft, the mode,
     the total, the signed-in account and the time) is kept in this tab (sessionStorage ATTEMPT_KEY), marked "sending",
     before the request goes. If the tab cannot keep it, the box says so and nothing is sent.
   - The answer gives one of three outcomes, in the panel across the top (#post-outcome), never in a toast. Posted: a
     ticket id, the same mode and the same total (the sale is cleared and the receipt opens). Refused: a refusal this
     request is known to get from the server (knownRefusal): the sale is editable again. Status unknown: anything else,
     also 30 seconds without an answer and a reload or a lock while sending. Unknown keeps the sale frozen.
   - Check Tickets opens the list in the same mode from the attempt's Tashkent day, and the till reads every page itself
     and every ticket with the same total (runCheck). "This is the sale" is offered only when exactly one ticket agrees in
     every point (compareRows); that ticket is read once more before the sale is cleared. Training never matches: a
     manager discards the test sale instead.
   - Hand off unresolved sale (Manage the till; once "Not found in Tickets", UX-03 F6) moves the frozen sale to a
     read-only open case (CASES_KEY) and frees the till. A case is never posted again; a manager closes it with a reason.
   Step B (wave 6, slice 6.4, attempt.js): a sale now goes under a one-time reference (S.attempt.ref), and when its answer
   is lost the till asks the server about that reference by itself. What stands here still serves the sales without one: a
   sale frozen before the change, an open case, a service of before the change, and a service that cannot answer.
   Everything is kept in this tab only: a closed tab or another device cannot remind anyone (README).
   Only the rules are here. The words and what is drawn from them are outcome-view.js.
   ========================================================================= */

const ATTEMPT_KEY = "sales_post_attempt";   // sessionStorage, this tab only: the sale sent and not yet known
const CASES_KEY = "sales_open_cases";       // sessionStorage, this tab only: the handed-off sales with unknown status
// sessionStorage, this tab only: the sales refused with a 401 while the page locked, each for the account that sent it
// (UX-03 F2), as a list, oldest first: a second refusal never replaces the first (UX-03 F9)
const REFUSED_KEY = "sales_refused_sale";
const SEND_LIMIT_MS = 30000;                // no answer after this: status unknown
const TICKET_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// S.attempt: { id, ref, state: "sending" | "unknown", why, status, at, account, label, mode, sale, lastPct, total, draft_id, sent }
//   ref: the one-time reference it was sent under (attempt.js); none: sent the old way, and never asked about by reference
//   from: the attempt this sale had come back from (comeback.js), whose copy it replaces, or null
//   label: the sending account's seller label, when this page knows it (the CRM session's my_rep), else null
// S.cases: open cases, each an attempt plus { handed_by, handed_at }
// S.refusal: { text, more, sale, stored }: the last attempt's refusal, shown while that sale is on screen
// S.check: the till's own search for one attempt or case: { id, state: "running" | "failed" | "done", err, seen, results, note }
// S.checking: the id of the attempt or case the Tickets screen is checking; S.draftNote: { id, text } (point 6)
S.attempt = null; S.cases = []; S.refusal = null; S.check = null; S.checking = null; S.draftNote = null;
let checkSeq = 0;
// The attempt whose post request is on its way from this page (pay.js postSale), or null. Only pageshow needs it: a page
// brought back from history with a request still running keeps "sending". Post itself is guarded by S.attempt.
let postingId = null;
// S.lostAttempt: a kept attempt or case was in the tab but could not be read at boot (dropped): one line says so.
S.lostAttempt = false;
// The page is being left (reload, another page): the browser cuts a request in flight, which is not a lost connection.
let pageLeaving = false;
window.addEventListener("pagehide", () => { pageLeaving = true; });

// Written and read back, or false (storage blocked or full).
function storeJSON(key, val) {
  try {
    if (val === null) { sessionStorage.removeItem(key); return sessionStorage.getItem(key) === null; }
    const t = JSON.stringify(val);
    sessionStorage.setItem(key, t);
    return sessionStorage.getItem(key) === t;
  } catch (e) { return false; }
}
function storedRaw(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
function readJSON(key) { try { return JSON.parse(sessionStorage.getItem(key) || "null"); } catch (e) { return null; } }
const validAttempt = (a) => !!(a && typeof a === "object" && typeof a.id === "string" && a.sale && Array.isArray(a.sale.lines) &&
  Array.isArray(a.sale.payments) && (a.mode === "live" || a.mode === "training") && typeof a.total === "number");
const modeName = (m) => tr(m === "live" ? "Live" : "Training");
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase() && !blank(a);
const piecesText = (s) => s.lines.map((l) => [l.brand, pieceName(l), l.serial].filter(Boolean).join(" ")).join("; ");
// The Tashkent day of a moment, as the ticket filters take it (YYYY-MM-DD).
function tkDayOf(iso) {
  const t = tashkentDay(iso);
  return t ? t.y + "-" + String(t.m).padStart(2, "0") + "-" + String(t.d).padStart(2, "0") : tkToday(0);
}
// The signed-in account's seller label, which sales-api gives a ticket's "entered by" for a seller (actorLabel: the
// label is the person's CRM rep name, or the name). Only the CRM session tells this page (crm-api my_rep), and only for
// the same person; without it, null.
function ownSellerLabel() {
  const c = S.crm;
  return c && c.ref && !blank(c.ref.my_rep) && sameName(c.name, S.name) ? String(c.ref.my_rep).trim() : null;
}

/* ------------------------------------------------------------- the attempt */
// Point 1: the copy is kept and marked "sending" before anything is sent. null when the tab cannot keep it.
function freezeAttempt(sent) {
  const a = { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10), ref: newPostRef(), state: "sending", why: null, status: null,
    at: new Date().toISOString(), account: S.name || "", label: ownSellerLabel(), mode: S.mode, sale: JSON.parse(JSON.stringify(S.sale)), lastPct: S.lastPct,
    total: saleTotal(), draft_id: S.sale.draft_id || null, sent, from: S.back && S.back.sale === S.sale ? S.back.id : null };
  S.refusal = null; S.settled = S.settled.filter((n) => n.say !== "back");
  if (!storeJSON(ATTEMPT_KEY, a)) {
    storeJSON(ATTEMPT_KEY, null);
    S.refusal = { text: tr("This tab could not keep a copy of the sale, so it was not sent. Nothing was posted."), sale: S.sale, stored: false };
    renderAll();
    return null;
  }
  S.attempt = a; S.check = null; S.checking = null; S.draftNote = null;
  S.sale = newSale(); S.lastPct = null;      // nothing on screen to edit, suspend or post: the frozen copy is the sale now
  sstore(KEPT_KEY, null);
  renderAll();
  return a;
}
// The attempt is over (posted, refused, matched, discarded or handed off). keep: the tab's copy goes a moment later
// (attempt.js dropLater).
function endAttempt(keep) {
  if (!keep) storeJSON(ATTEMPT_KEY, null);
  S.attempt = null; S.check = null; S.checking = null; S.draftNote = null;
  checkSeq++;
  askOver();                                  // attempt.js: no more questions about it
}
// Posted: only a readable answer with a well-formed ticket id, the same mode and the same total.
function attemptAnswered(a, r) {
  const ok = !!r && typeof r === "object" && typeof r.ticket_id === "string" && TICKET_ID_RE.test(r.ticket_id) &&
    r.mode === a.mode && Number(r.total) === a.total;
  if (!ok) { attemptUnknown(a.id, r && typeof r === "object" && r.ticket_id ? "mismatch" : "unreadable"); return; }
  attemptPosted(a, r);
}
// Proven posted as r: the frozen sale is over and its receipt opens.
function attemptPosted(a, r) {
  endAttempt(hasRef(a));
  if (hasRef(a)) dropLater(a, r.ticket_id);
  S.lastPosted = r;
  if (a.draft_id) loadDrafts();               // a resumed suspended sale is gone once posted
  go("#/receipt/" + encodeURIComponent(r.ticket_id));
  if (r.new_client_id) toast(tr("New client {id} saved in the CRM.", { id: r.new_client_id }));
}
// Refused: the sale comes back, editable; the box repeats the refusal. The duplicate client and the price path as before.
function attemptRefused(a, e) {
  // A 401: the page is locked. The sale is kept apart, bound to the account that sent it, never in the ordinary
  // kept-sale slot (which any account signing in next would take) and never on screen behind the lock (UX-03 F2). That
  // account gets it back after signing in, editable, if it may still make sales in the same mode (takeRefused).
  // Each refused sale is added to the tab's list (UX-03 F9): one for another account, or one already waiting, stays.
  // Sent under a reference, it is kept whole: the network can send one request twice, and the other copy may have been
  // posted, so the server is asked about the reference before the sale is given back (takeRefused, attempt.js).
  if (S.locked) {
    const kept = hasRef(a) ? Object.assign({}, a, { state: "unknown", why: "session", status: null, text: refusalText(e) })
      : { account: a.account, mode: a.mode, sale: a.sale, lastPct: a.lastPct === undefined ? null : a.lastPct,
        text: refusalText(e), at: new Date().toISOString() };
    if (!keepRefused(kept)) return;           // the tab cannot keep it: the attempt stays (status unknown after sign-in)
    endAttempt();
    S.sale = newSale(); S.lastPct = null; S.refusal = null;
    return;
  }
  givenBack(a, { text: refusalText(e) });     // attempt.js: kept in the tab as it stands from now on (comeback.js)
  backOnReview();                             // attempt.js: the review, or a notice for someone in Tickets or Settings
  numberGone(S.sale, e);                      // drafts.js: its suspended sale is not there any more
  if (elsewhere()) return;
  const refs = /^Already on file: /.test(e.raw || "") ? (e.raw.match(/\b(?:DLD|PRS)-\d{3,}\b/g) || []) : [];
  if (refs.length && S.sale.new_client) openOnFile(refs);
}
function attemptUnknown(id, why, status) {
  const a = S.attempt;
  if (!a || a.id !== id || a.state !== "sending") return;
  a.state = "unknown"; a.why = why; a.status = status || null;
  storeJSON(ATTEMPT_KEY, a);                  // kept in memory as well: the sale stays frozen on this page either way
  redrawOutcome();
  askPosted();                                // attempt.js: the till asks the server, for a sale with a reference only
}
function faultKind(e) {
  const n = e && e.status;
  if (!n) return "connection";
  if (n === 408) return "late";
  if (n >= 500) return "server";
  return "unexpected";
}

/* Refusals the till recognises from the server for a post: sales-api's own checks (api/index.ts: requireSales, saleIn,
   expectMode, the client and discount rules) and pos_post_sale's and crm_client_add's raise exception texts, which
   come as 409. Anything else, of any status, is "status unknown". */
const POST_REFUSALS = [
  /^This account does not have access to Sales\.$/, /^Your account cannot (make sales|attach clients|add clients)\b/,
  /^Reload the page: it did not say which mode it shows\.$/, /^the till was switched to (training|live) — reload$/,
  /^Add at least one piece\.$/, /^A sale can (hold|take) at most \d+ (pieces|payments)\.$/, /^That is not a valid [a-z ]+( reference)?\.$/,
  /^[a-z_]+ must be (a number|an object|true or false|a list|one of .*|text)\.?$/i, /^payments must be a list\.$/,
  /^The discount reason (must be text|is too long)/, /^A discount above 10% needs a reason\./,
  /^Only the administrator can post a discount above 40%\./, /^The new client's .* (must be text|is too long)\.$/,
  /^Give the date of birth as YYYY-MM-DD\.$/, /^Write the client's name\.$/, /^That is not a phone number\.$/, /^That is not a date\.$/,
  /^That date of birth is outside the plausible range\.$/, /^Keep (the name|how you met|the note) under \d+ characters\.$/,
  /^Gender must be M or F\.$/, /^No sales rep with that name\.$/, /^Choose a current sales rep or the shared list\.$/, /^Already on file: /,
  /^no lines/, /^piece listed twice$/, /^piece .+ is twice in the sale$/, /^choose a client or walk-in/, /^choose a seller$/,
  /^choose a seller: .+ is not a current sales rep$/, /^The new client's details are not readable\. Fill in the form again\.$/,
  /^seller .* is not a current sales rep$/, /^discount (must be|of .+ must be)/, /^price (must be positive|of .+ must be)/,
  /^Colibri receipt number is (too long|needed)$/, /^Colibri receipt .+ is already (on sale .+|in the register, loaded from Colibri)$/,
  /^suspended sale \d+ (no longer exists|belongs to the other mode|not found)$/, /^piece not found$/, /^piece .+ is not in stock$/,
  /^Piece .+ has no price in Inventory\./, /^The price of piece .+ in Inventory\./, /^piece .+ is in suspended sale \d+$/,
  /^piece .+ could not be marked sold$/, /^payment method must be/, /^unknown payment method/, /^card payments? needs? a card type$/,
  /^(payment amount must be|a payment must be) a /, /^payments -?\d+ do not match total -?\d+$/, /^a line total does not match/,
];
const SESSION_REFUSALS = /^(That session is not valid\.|Your session has expired\.|Enter your passcode)/;
function knownRefusal(e) {
  if (!e || typeof e.raw !== "string" || !e.raw) return false;
  if (e.status === 401) return SESSION_REFUSALS.test(e.raw);
  if (e.status !== 400 && e.status !== 403 && e.status !== 409) return false;
  return POST_REFUSALS.some((re) => re.test(e.raw));
}
// A piece of an open case that is not in stock: the box never says which sale took it (point 4).
function refusalText(e) {
  const m = /^piece (.+) is not in stock$/.exec(e.raw || "");
  if (m && S.cases.some((c) => c.sale.lines.some((l) => l.serial === m[1])))
    return tr("Piece {s} is not in stock. It may have been sold by the unknown sale or by another sale. Check Tickets.", { s: m[1] });
  return e.raw || e.message;                  // as sent; refusalBox puts it in the language on screen (app.js serverText)
}

/* ------------------------------------------------------- boot, history, ownership */
const validRefused = (k) => !!(k && typeof k === "object" && typeof k.account === "string" && k.account.trim() !== "" && k.sale && typeof k.sale === "object" &&
  Array.isArray(k.sale.lines) && Array.isArray(k.sale.payments) && (k.mode === "live" || k.mode === "training") &&
  (k.ref === undefined || (hasRef(k) && validAttempt(k))));   // with a reference: whole, so that it can be asked about
// The tab's refused sales, readable ones only, oldest first. An earlier till kept one sale as a single entry: read as a list.
function readRefused() {
  const v = readJSON(REFUSED_KEY);
  return (Array.isArray(v) ? v : v ? [v] : []).filter(validRefused);
}
// The list as it was before a write that failed (best effort: storage may be blocked).
function putBackRefused(raw) {
  try { if (raw === null) sessionStorage.removeItem(REFUSED_KEY); else sessionStorage.setItem(REFUSED_KEY, raw); } catch (e) { /* as it is */ }
}
// One more sale for its account; the same one twice (the tab died between two writes) stays once. false: the tab cannot
// keep it, and the sales already kept stay as they were.
function keepRefused(k) {
  if (!validRefused(k)) return false;
  const before = storedRaw(REFUSED_KEY);
  if (storeJSON(REFUSED_KEY, readRefused().filter((x) => !k.id || x.id !== k.id).concat([k]))) return true;
  putBackRefused(before);
  return false;
}
// The sales a 401 refused while the page locked (attemptRefused): one back on screen, editable, with the refusal, only for
// the verified account that sent it, with the post right as read at this sign-in, in the same mode. Anyone else's stay in
// the tab for them, unseen. Only the entry restored leaves the list; if the tab cannot write the list without it, nothing
// is taken and every entry stays. The same account refused twice in one mode: the older comes back first and the box
// says another is waiting; that one comes back at a later sign-in, never over a sale kept on screen at the lock (it
// waits, and boot's toast says so). An entry that cannot be read is dropped alone. Returns the number of pieces put back.
// An entry with a reference is not given back here: it is the frozen sale again (S.attempt), in either mode, and the server
// is asked about it first.
// The sale kept for the sign-in trip will come back (the same test as app.js takeKeptSale): readable, with lines, same mode.
function keptComesBack() {
  let k = null;
  try { k = JSON.parse(sstore(KEPT_KEY) || "null"); } catch (e) { k = null; }
  return !!(k && k.sale && Array.isArray(k.sale.lines) && k.mode === S.mode);
}
// A sale coming back, with the client fields as this account may hold them now (the Clients right may have been taken
// away), as draftToSale.
function saleForNow(sale) {
  const s = Object.assign(newSale(), sale);
  if (!S.rights.crm) s.client_name = null;
  if (s.new_client && !mayHoldNew()) {
    s.held_new = { name: S.rights.crm ? s.new_client.name || null : null };
    s.new_client = null;
  }
  return s;
}
function takeRefused() {
  const raw = storedRaw(REFUSED_KEY);
  if (raw === null) return 0;
  const list = readRefused();
  const all = readJSON(REFUSED_KEY);
  if (!Array.isArray(all) || all.length !== list.length) {   // unreadable entries, or the earlier single form: tidied
    if (!storeJSON(REFUSED_KEY, list.length ? list : null)) putBackRefused(raw);
  }
  const mine = (k) => sameName(k.account, S.name) && (k.mode === S.mode || hasRef(k));
  const i = S.rights.post ? list.findIndex(mine) : -1;
  if (i < 0) return 0;
  const k = list[i];
  if (k.waiting && keptComesBack()) {   // the sale kept on screen at the lock comes back; this one waits
    S.refusedWaiting = true;             // boot says so in the same toast as the kept sale (app.js)
    return 0;
  }
  const rest = list.filter((x, j) => j !== i);
  const more = rest.some(mine);
  const left = rest.map((x) => (mine(x) ? Object.assign({}, x, { waiting: true }) : x));
  const before = storedRaw(REFUSED_KEY);
  const next = more ? "Another sale refused when the session ended is kept in this tab for this account. It comes back at the next sign-in." : "";
  const again = hasRef(k) ? Object.assign({}, k, { state: "unknown", more: next }) : null;
  if (again) {
    delete again.text; delete again.waiting;
    if (!storeJSON(ATTEMPT_KEY, again)) { storeJSON(ATTEMPT_KEY, null); return 0; }   // it stays in the list
  }
  const text = k.text ? String(k.text) : "";
  if (!again) comeBack(k, text || next ? { text, more: next, checked: !!k.checked } : null);   // its copy first (comeback.js)
  if (!storeJSON(REFUSED_KEY, left.length ? left : null)) {   // not let go by the tab: it would come back a second time
    putBackRefused(before);
    if (again) storeJSON(ATTEMPT_KEY, null);
    else { S.sale = newSale(); S.lastPct = null; S.refusal = null; dropBack(); }
    return 0;
  }
  sstore(KEPT_KEY, null);                        // a sale kept for the sign-in trip (maybe another account's) never comes back over it
  if (again) {
    S.attempt = again; S.sale = newSale(); S.lastPct = null;
    askPosted();
    return 0;
  }
  if (!saveBack()) {                             // tried again, now that the list is shorter: no room at all, so it stays in the list
    putBackRefused(before);
    S.sale = newSale(); S.lastPct = null; S.refusal = null; dropBack();
    S.settled.push({ say: "noroom" });
    return 0;
  }
  // proven not posted while somebody else was signed in (attempt.js): the sender is told so, on the review
  if (k.checked && ["sale", "pay"].includes(route().name)) go("#/review");
  return S.sale.lines.length;
}
// After a sign-in or a reload: the attempt and the cases come back from the tab. One still "sending" lost its answer
// with the page: status unknown. The kept sale is not used while an attempt is open (the attempt is the sale).
// An attempt or a case that is in the tab but cannot be read is dropped, and one line on the till says so (lostLine).
// takeKept: app.js takeKeptSale. A sale refused with a 401 (takeRefused) comes first, for its own account only.
function outcomeBoot(takeKept) {
  const cases = readJSON(CASES_KEY);
  S.cases = Array.isArray(cases) ? cases.filter(validAttempt) : [];
  if (storedRaw(CASES_KEY) !== null && (!Array.isArray(cases) || S.cases.length !== cases.length)) {
    S.lostAttempt = true;
    storeJSON(CASES_KEY, S.cases.length ? S.cases : null);
  }
  let a = readJSON(ATTEMPT_KEY);
  // a sale that came back (comeback.js) is newer than the frozen copy it came from, and older than any other: posted again
  const b = readBack();
  if (b && validAttempt(a) && a.id === b.id) { storeJSON(ATTEMPT_KEY, null); a = null; }
  else if (b && validAttempt(a)) { if (a.from === b.id) storeJSON(RETURNED_KEY, null); else parkBack(b); }
  if (!validAttempt(a) || seenAlready(a)) {
    if (!validAttempt(a) && storedRaw(ATTEMPT_KEY) !== null) { S.lostAttempt = true; storeJSON(ATTEMPT_KEY, null); }
    else if (a) storeJSON(ATTEMPT_KEY, null);
    const own = b && !a ? takeBack(b) : null;
    if (own !== null) return own;
    const n = takeRefused();
    return S.attempt ? 0 : n || takeKept();   // the sale taken back is asked about first: nothing may come on screen beside it
  }
  if (a.state !== "unknown") { a.state = "unknown"; a.why = "reloaded"; storeJSON(ATTEMPT_KEY, a); }
  S.attempt = a;
  sstore(KEPT_KEY, null);
  S.sale = newSale(); S.lastPct = null;
  askPosted();                                // by whoever is signed in now (attempt.js); a sale without a reference: nothing
  return 0;
}
// For the page of a start that failed (app.js renderStart): what the tab keeps, only looked at, in the order of outcomeBoot.
// "sent": a sale was sent and it is not known whether it was posted; "kept": a sale not posted (sent and come back, refused
// when the session ended, or set aside for the sign-in). "": nothing, or only what was refused to another account, which
// stays unseen here as on the open till.
function tabHolds() {
  const a = readJSON(ATTEMPT_KEY), b = readBack();
  if (validAttempt(a) && !(b && b.id === a.id) && !seenAlready(a)) return "sent";
  const mine = readRefused().filter((k) => sameName(k.account, S.name)), k = readJSON(KEPT_KEY);
  if (!b && mine.some((x) => hasRef(x) && !x.waiting)) return "sent";
  return b || mine.length || (k && k.sale && Array.isArray(k.sale.lines)) ? "kept" : "";
}
// A page brought back from the browser's history keeps its memory: the tab's copy follows it, and one that was sending
// has lost its answer.
window.addEventListener("pageshow", (e) => {
  ocLeaving = false;
  if (!e.persisted) return;
  pageLeaving = false;
  if (!S.ref) return;                         // the till never opened on this page: the start reads the tab (app.js start)
  const a = S.attempt || readJSON(ATTEMPT_KEY);
  if (validAttempt(a) && !(S.back && S.back.id === a.id)) {
    if (a.state === "sending" && postingId !== a.id) { a.state = "unknown"; a.why = "reloaded"; }
    S.attempt = a; S.sale = newSale();
    storeJSON(ATTEMPT_KEY, a);
  }
  const stored = readJSON(CASES_KEY);
  if (Array.isArray(stored)) for (const c of stored.filter(validAttempt)) if (!S.cases.some((x) => x.id === c.id)) S.cases.push(c);
  if (!S.locked) { renderAll(); askPosted(); }
});
// Closing or reloading the tab while a sale is sending or its status is unknown: the browser asks first (the attempt is
// kept in this tab only). Not through kitUnsaved: its Back guard would ask "Leave without saving?" on the frozen review,
// where Back changes nothing. A lock the sign-in code starts (kitHubLeaving) never asks, and neither does a way out the
// person has just answered Leave on in the till's own question (app.js beforeLeave: ocLeaveConfirmed), so it is asked
// once. That answer holds for a few seconds only, or until the page is shown again: a later reload still asks.
let ocLeaving = false, ocLeavingTimer = 0;
function ocLeaveConfirmed() {
  ocLeaving = true;
  clearTimeout(ocLeavingTimer);
  ocLeavingTimer = setTimeout(() => { ocLeaving = false; }, 3000);
}
// The page of a start that failed asks as well: what the tab keeps is not on screen there, and goes with the tab.
window.addEventListener("beforeunload", (e) => {
  if (!(S.locked ? startPage() && tabHolds() : S.attempt) || ocLeaving || (typeof kitHubLeaving !== "undefined" && kitHubLeaving)) return;
  e.preventDefault();
  e.returnValue = "";
});
const ownsAttempt = (a) => !!a && sameName(a.account, S.name);
// A suspended sale behind an open attempt or case: not resumed or cancelled here (point 6).
const draftHeld = (id) => !!id && ((S.attempt && S.attempt.draft_id === id) || S.cases.some((c) => c.draft_id === id));

// The till's own search of this attempt has finished, with a result or with a failure (and Retry): only then, in Live and
// the same mode, is "Hand off unresolved sale" offered.
const checkFinished = (a) => !!S.check && S.check.id === a.id && (S.check.state === "done" || S.check.state === "failed");
const agreeing = (a) => (a.mode === "live" && S.check && S.check.id === a.id && S.check.state === "done") ? S.check.results.filter((r) => r.agrees) : [];
/* ---------------------------------------------------------- the search (point 3) */
function checkingSubject() {
  if (!S.checking) return null;
  if (S.attempt && S.attempt.id === S.checking) return S.attempt;
  return S.cases.find((c) => c.id === S.checking) || null;
}
// The list in the same mode, filters fresh: from the attempt's own Tashkent day through tomorrow (an iPad clock a little
// slow near midnight still covers today's tickets), posted, from the till.
function checkTickets(subj) {
  S.checking = subj.id;
  S.tk = { f: { q: "", from: tkDayOf(subj.at), to: tkToday(-1), seller: "", source: subj.mode === "training" ? "training" : "delardi", status: "posted" },
    page: 1, data: null, err: null, seq: 0 };
  if (subj.mode === "live" && S.mode === "live") runCheck(subj);
  else if (subj.draft_id) readDraft(subj);
  go("#/tickets");
}
// The till's own search: every page of that list, and the details of every ticket with the same total.
async function runCheck(subj) {
  const seq = ++checkSeq;
  S.check = { id: subj.id, state: "running" };
  redrawOutcome();
  const f = { from: tkDayOf(subj.at), to: tkToday(-1), status: "posted", source: "delardi" };
  try {
    if (subj.draft_id) await readDraft(subj);
    if (seq !== checkSeq) return;
    const rows = new Map();
    let count = 0;
    for (let page = 1, pages = 1; page <= pages; page++) {
      const r = await api("tickets", { filters: Object.assign({ page }, f) });
      if (seq !== checkSeq) return;
      if (!r || !Array.isArray(r.rows) || typeof r.count !== "number") throw new Error(tr("The list of tickets could not be read."));
      r.rows.forEach((x) => rows.set(x.ticket_id, x));
      count = r.count;
      pages = Math.min(Math.ceil(r.count / (r.page_size || 50)), 100000);
    }
    if (rows.size !== count) throw new Error(tr("The list of tickets changed while it was read."));
    const same = [...rows.values()].filter((x) => x.status === "posted" && Number(x.net) === subj.total);
    const results = [];
    for (const x of same) {
      const d = await api("ticket", { ticket_id: x.ticket_id });
      if (seq !== checkSeq) return;
      if (!d || !d.ticket || !Array.isArray(d.lines)) throw new Error(tr("Ticket {no} could not be read.", { no: shownNo(x) }));
      results.push(Object.assign(candidateOf(subj, d, shownNo(d.ticket)), { ticket_id: x.ticket_id }));
    }
    S.check = { id: subj.id, state: "done", seen: rows.size, results, from: f.from, note: null };
  } catch (e) {
    if (seq !== checkSeq) return;
    S.check = { id: subj.id, state: "failed", err: e.message };
  }
  redrawOutcome();
}
// Every point the frozen sale and a ticket must agree on, side by side. The client is compared by reference (what every
// person who can see tickets sees); a new client's name only with the Clients right.
function compareRows(subj, doc) {
  const s = subj.sale, t = doc.ticket || {}, lines = (doc.lines || []).filter((l) => l.kind !== "refund"), pays = doc.payments || [];
  const rows = [];
  // unverified: not the same, and this page cannot tell either way (the operator without a known seller label): it
  // counts as a difference all the same
  const row = (key, label, a, b, same, unverified) => rows.push({ key, label, sale: a, ticket: b, same: !!same, unverified: !same && !!unverified });
  const src = subj.mode === "live" ? "delardi" : "training";
  row("source", tr("Source"), tr(SOURCE_LABEL[src]), tr(SOURCE_LABEL[t.source] || t.source || "—"), t.source === src);
  // what the ticket must be is Posted; the sale itself is not known to be (VIS-21 F1): only the ticket's own word is "Posted"
  row("status", tr("Status"), tr("Status unknown"), tr(t.status === "void" ? "Void" : t.status === "posted" ? "Posted" : String(t.status || "—")), t.status === "posted");
  const ids = (xs) => xs.map((x) => x.piece_id).sort().join();
  row("pieces", tr("Pieces"), s.lines.map((l) => l.serial).sort().join(", "), lines.map((l) => l.serial_raw || "—").sort().join(", "),
    lines.length === s.lines.length && ids(lines) === ids(s.lines));
  const pct = (v) => Math.round((Number(v) || 0) * 10000);
  // no discount, no discount text (UX-03 screenshot b: "−0%")
  const lineText = (net, d, seller) => [fmtUZS(net), pct(d) ? "−" + pctText(d) + "%" : null, sellerName(seller) || "—"].filter(Boolean).join(" · ");
  for (const l of s.lines) {
    const m = lines.find((x) => x.piece_id === l.piece_id);
    const want = l.seller || s.seller, got = m ? m.seller || t.seller : null;
    row("line", l.serial, lineText(lineNet(l), l.discount_pct, want), m ? lineText(m.net, m.discount_pct, got) : "—",
      !!m && Number(m.net) === lineNet(l) && pct(m.discount_pct) === pct(l.discount_pct) && (got || "") === (want || ""));
  }
  row("seller", tr("Seller"), sellerName(s.seller) || "—", sellerName(t.seller) || "—", (t.seller || "") === (s.seller || ""));
  const total = docTotal(doc.lines);
  row("total", tr("Total"), fmtUZS(subj.total), fmtUZS(total), total === subj.total);
  // both sides normalised first: the database keeps a Visa card as method "visa" (UX-03 F3, payNorm)
  const pk = (p) => { const n = payNorm(p); return n.method + "|" + (n.card_type || "") + "|" + n.amount; };
  const pt = (xs) => xs.map((p) => payLabel(p) + " " + fmtUZS(p.amount)).join(", ") || "—";
  row("payments", tr("Payments"), pt(s.payments), pt(pays), s.payments.map(pk).sort().join() === pays.map(pk).sort().join());
  // The operator: the API names it by the seller label where the account is a seller's (sales-api actorLabel). It agrees
  // only with the verified sign-in name or with the label kept at Post (UX-03 F1). With no label known (no CRM session)
  // another name is "Operator unverified": a different cashier could have sold the same piece, so the ticket is never
  // taken as this sale (README, step B).
  const label = subj.label || null;
  const opSame = sameName(t.entered_by, subj.account) || (!!label && sameName(t.entered_by, label));
  row("operator", tr("Entered by"), who(subj.account) + (label && !sameName(label, subj.account) ? " · " + label : "") || "—",
    t.entered_by ? who(t.entered_by) : "—", opSame, !label && !blank(t.entered_by));
  // UX-03 F4: the Clients right as it is now decides every client field shown, the reference included, for the owner and
  // a manager alike. Without it the reference is still compared, but never printed.
  const crm = !!S.rights.crm, name = doc.client_name || null, hid = tr("Client not shown (no Clients right)");
  let want, same;
  if (s.walk_in) { want = walkInText(); same = !!t.walk_in && blank(t.client_id); }
  else if (s.client_id) { want = crm ? s.client_id + (s.client_name ? " · " + s.client_name : "") : hid; same = !t.walk_in && t.client_id === s.client_id; }
  else if (s.new_client) {
    want = crm ? tr("New client") + ": " + s.new_client.name : hid;
    // with the Clients right the name must be there and the same; without it only the reference can be compared
    same = !t.walk_in && !blank(t.client_id) && (!crm || (!!name && sameName(name, s.new_client.name)));
  } else { want = "—"; same = false; }
  const got = t.walk_in ? walkInText() : t.client_id ? (crm ? t.client_id + (name ? " · " + name : "") : hid) : "—";
  row("client", tr("Client"), want, got, same);
  return rows;
}
// A ticket agrees only when every row does: an unverified operator is not agreement (UX-03 F1).
const allAgree = (rows) => rows.every((r) => r.same);
// The search's result for one ticket: agrees, or not, and whether the only point against it is an unverified operator.
function candidateOf(subj, d, no) {
  const rows = compareRows(subj, d), off = rows.filter((r) => !r.same);
  return { ticket_id: d.ticket.ticket_id, no, agrees: !off.length, unverified: off.length > 0 && off.every((r) => r.unverified) };
}
// Back to the frozen review (an attempt) or to the till with its case band (a case).
function backToSubject(subj) { go(subj === S.attempt ? "#/review" : "#/sale"); }

/* ----------------------------------------------------------- dispositions */
function setDraftNote(subj, text, failed) { S.draftNote = { id: subj.id, text, failed: !!failed }; redrawOutcome(); }
// Point 6: the suspended sale behind it, read afresh. It proves nothing either way; false when it could not be read.
// A sale sent in the other mode: its suspended sale is listed only in that mode. The hand-off still goes ahead (it keeps
// everything); closing the case waits for that mode (caseBand).
async function readDraft(subj) {
  const id = subj.draft_id;
  if (!id) return true;
  if (S.mode !== subj.mode) {
    setDraftNote(subj, tr("Suspended sale #{n} belongs to {mode}: it can be read only in that mode.", { n: id, mode: modeName(subj.mode) }), false);
    return true;
  }
  // Without the post right (a manager who does not sell) suspended sales cannot be read: said in the box, and the
  // disposition goes ahead (the draft is kept with the case either way).
  const noRight = () => { setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: tr("This account cannot read suspended sales.") }), true); return true; };
  if (!S.rights.post) return noRight();
  let r;
  try { r = await api("drafts"); } catch (e) {
    if (e.status === 403) return noRight();
    if (e.status !== 401) setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: e.message }), true);
    return false;
  }
  if (!r || !Array.isArray(r.drafts) || r.mode !== subj.mode) {
    setDraftNote(subj, tr("Suspended sale #{n} could not be read: {e}", { n: id, e: tr("The answer could not be read.") }), true);
    return false;
  }
  r.drafts.forEach((d) => { d.mode = r.mode; });               // as loadDrafts does (drafts.js)
  S.drafts = r.drafts; S.draftsErr = null; refreshSuspended();
  const d = r.drafts.find((x) => x.draft_id === id);
  if (!d) { setDraftNote(subj, tr("Suspended sale #{n} is no longer on file. That does not prove this sale was posted.", { n: id }), false); return true; }
  setDraftNote(subj, draftNoteText(id, draftDiffs(d, subj.sale)), false);
  return true;
}
// The box's sentence for a suspended sale still on file: what differs, what agrees, and what could not be compared
// (review P3-3: a field that could not be compared is never said to agree).
const DRAFT_FIELDS = ["pieces", "prices", "discount", "sellers", "client"];
const DRAFT_IN = { en: { pieces: "pieces", prices: "prices", discount: "discounts", sellers: "sellers", client: "client", and: " and " },
  ru: { pieces: "изделиям", prices: "ценам", discount: "скидкам", sellers: "продавцам", client: "клиенту", and: " и " } };
function draftNoteText(id, r) {
  const the = (ks) => ks.map((k) => tr("the " + k)).join(", ");
  const notCompared = r.unchecked.length ? " " + tr("Could not be compared: {what}.", { what: the(r.unchecked) }) : "";
  if (r.off.length)
    return tr("Suspended sale #{n} is on file but differs from this sale. That does not prove anything about this sale.", { n: id }) + " " +
      tr("Differs in: {what}.", { what: the(r.off) }) + notCompared;
  if (!r.unchecked.length) return tr("Suspended sale #{n} is still on file and agrees with this sale in pieces, prices, discounts, sellers and client.", { n: id });
  const W = DRAFT_IN[LANG === "ru" ? "ru" : "en"], agreed = DRAFT_FIELDS.filter((k) => !r.unchecked.includes(k)).map((k) => W[k]);
  const list = agreed.length > 1 ? agreed.slice(0, -1).join(", ") + W.and + agreed[agreed.length - 1] : agreed.join("");
  return (agreed.length ? tr("Suspended sale #{n} is still on file and agrees with this sale in {what}.", { n: id, what: list })
    : tr("Suspended sale #{n} is still on file.", { n: id })) + notCompared;
}
// UX-03 F5: every field the suspended sale holds (pos_drafts_view: pieces, each line's price, net, discount and seller,
// the sale's seller, the client), normalised, against the sale as it was sent. Returns the names of what differs. A
// suspended sale holds no payments, so they are not compared, and the text says only what was. Returns { off, unchecked }:
// what differs, and what could not be compared (a piece with no price in Inventory now; a new client's name where the
// Clients right does not show it or a name is missing), never counted as agreeing (review P3-3).
function draftDiffs(d, s) {
  const out = [], add = (k) => { if (!out.includes(k)) out.push(k); };
  const unchecked = [], skip = (k) => { if (!unchecked.includes(k)) unchecked.push(k); };
  const str = (v) => String(v === null || v === undefined ? "" : v).trim();
  const pct = (v) => Math.round((Number(v) || 0) * 10000);
  const dl = d.lines || [], ids = (xs) => xs.map((x) => x.piece_id).sort().join();
  if (dl.length !== s.lines.length || ids(dl) !== ids(s.lines)) add("pieces");
  for (const l of s.lines) {
    const m = dl.find((x) => x.piece_id === l.piece_id);
    if (!m) continue;
    const otherPct = pct(m.discount_pct) !== pct(l.discount_pct);
    if (otherPct) add("discount");
    // the price, and the net where it does not follow from the discount (a "Set total" amount)
    const noPrice = m.price_uzs === null || m.price_uzs === undefined;
    if ((!noPrice && Number(m.price_uzs) !== Number(l.price_uzs)) ||
      (!otherPct && lineNet(m) !== null && lineNet(m) !== lineNet(l))) add("prices");
    else if (noPrice) skip("prices");
    if (str(m.seller) !== str(l.seller)) add("sellers");
  }
  if (str(d.seller) !== str(s.seller)) add("sellers");
  const kind = (x, held) => (x.walk_in ? "walk-in" : !blank(x.client_id) ? "id:" + str(x.client_id) : held ? "new" : "none");
  if (kind(d, d.has_new_client || !!d.new_client) !== kind(s, !!(s.new_client || s.held_new))) add("client");
  else if (kind(s, !!(s.new_client || s.held_new)) === "new") {
    // both hold a new client: the same person only by name, with the Clients right and both names known
    const dn = d.new_client && d.new_client.name, sn = (s.new_client && s.new_client.name) || (s.held_new && s.held_new.name);
    if (!S.rights.crm || blank(dn) || blank(sn)) skip("client");
    else if (!sameName(dn, sn)) add("client");
  }
  return { off: out, unchecked: unchecked.filter((k) => !out.includes(k)) };
}
const changesOf = (subj) => [{ label: tr("Pieces"), becomes: piecesText(subj.sale) }, { label: tr("Total"), becomes: fmtUZS(subj.total) + " " + tr("so'm") }];
// "This is the sale": exactly one ticket agrees. After Yes the ticket is read once more: still posted, not void, from the
// till, in the same mode, agreeing. Only then is the sale cleared and that receipt shown.
async function confirmMatch() {
  const a = S.attempt;
  if (!a || a.mode !== "live" || S.mode !== "live" || !ownsAttempt(a)) return;
  const one = agreeing(a);
  if (one.length !== 1) return;
  const c = one[0];
  const yes = await kitConfirm({ title: tr("Is {no} this sale?", { no: c.no }),
    body: [tr("The ticket agrees with this sale in every point. The till reads it once more, then clears this sale and shows that receipt."), tr("Nothing is posted again.")],
    changes: [{ label: tr("Ticket"), becomes: c.no }].concat(changesOf(a)), ok: tr("Yes, this is the sale"), lang: LANG });
  if (!yes || S.attempt !== a) return;
  if (!(await readDraft(a)) || S.attempt !== a) return;
  const stillOff = (why) => {
    if (S.attempt !== a || !S.check || S.check.id !== a.id) return;
    S.check.results = S.check.results.map((r) => (r.ticket_id === c.ticket_id ? Object.assign({}, r, { agrees: false }) : r));
    S.check.note = why;
    redrawOutcome();
  };
  let d;
  try { d = await api("ticket", { ticket_id: c.ticket_id }); }
  catch (e) { if (e.status !== 401) stillOff(tr("Ticket {no} could not be read again: {e}", { no: c.no, e: e.message })); return; }
  if (S.attempt !== a) return;
  const t = d && d.ticket;
  const why = !t || !Array.isArray(d.lines) ? tr("Ticket {no} could not be read again: {e}", { no: c.no, e: tr("The answer could not be read.") })
    : t.status === "void" ? tr("Ticket {no} has been voided. It cannot be this sale.", { no: c.no })
    : t.source !== "delardi" || S.mode !== a.mode ? tr("Ticket {no} is not a till sale of the same mode.", { no: c.no })
    : !allAgree(compareRows(a, d)) ? tr("Ticket {no} no longer agrees with this sale.", { no: c.no }) : null;
  if (why) { stillOff(why); return; }
  endAttempt();
  S.lastPosted = { ticket_id: t.ticket_id, ticket_no: t.ticket_no, display_no: shownNo(t), colibri_no: t.colibri_no || null, mode: a.mode, total: a.total };
  if (a.draft_id) loadDrafts();
  go("#/receipt/" + encodeURIComponent(t.ticket_id));
}
// Point 4: no match. Someone with Manage the till moves the frozen sale to a read-only open case; the till is free.
async function handOff() {
  const a = S.attempt;
  if (!a || a.state !== "unknown" || !S.rights.manage) return;
  if (S.mode === a.mode && (a.mode !== "live" || !checkFinished(a))) return;
  const yes = await kitConfirm({ title: tr("Hand off this unresolved sale?"),
    body: [summaryLine(a), tr("The sale moves to an open case with unknown status, kept in this tab, and the till is free for a new sale. The case is never posted again.")].filter(Boolean),
    changes: changesOf(a), ok: tr("Hand off the case"), lang: LANG });
  if (!yes || S.attempt !== a) return;
  if (!(await readDraft(a)) || S.attempt !== a) return;
  const cases = S.cases.concat([Object.assign({}, a, { handed_by: S.name, handed_at: new Date().toISOString() })]);
  if (!storeJSON(CASES_KEY, cases)) {
    storeJSON(CASES_KEY, S.cases.length ? S.cases : null);
    S.check = { id: a.id, state: "failed", err: tr("This tab could not keep the case, so the sale stays here.") };
    redrawOutcome();
    return;
  }
  S.cases = cases;
  const note = S.draftNote;
  endAttempt();
  S.draftNote = note;                         // what was found of its suspended sale goes on with the case (same id)
  S.sale = newSale(); S.lastPct = null;
  go("#/sale");
}
// Point 5: a test sale is never matched; a manager frees the till. Nothing is sent again.
async function discardTest() {
  const a = S.attempt;
  if (!a || a.mode !== "training" || S.mode !== "training" || !S.rights.manage) return;
  const yes = await kitConfirm({ title: tr("Discard this test sale?"),
    body: tr("The till is freed for a new sale. Nothing is sent again; a test ticket, if one was made, stays in Tickets."),
    changes: changesOf(a), ok: tr("Discard this test sale"), lang: LANG });
  if (!yes || S.attempt !== a || S.mode !== "training") return;
  if (!(await readDraft(a)) || S.attempt !== a) return;
  endAttempt();
  S.sale = newSale(); S.lastPct = null;
  go("#/sale");
}

const CLOSE_REASONS = [["found", "Found in Tickets"], ["never", "The sale never happened, the client left"], ["other", "Other"]];
// Point 6: the suspended sale behind the case is read afresh before it is closed, and what was found is in the confirm.
async function closeCase(c) {
  if (!S.rights.manage) return;
  if (c.draft_id && (S.mode !== c.mode || !(await readDraft(c)))) return;   // not read: said in the band; the case stays
  if (!S.cases.some((x) => x.id === c.id)) return;
  let reason = null;
  const err = el("p", { class: "form-err", id: "close-case-err", role: "alert", hidden: true });
  const m = modal("close-case", tr("Close the case?"), [
    el("p", { text: tr("{pieces} · total {x} so'm", { pieces: piecesText(c.sale), x: fmtUZS(c.total) }) }),
    c.draft_id && S.draftNote && S.draftNote.id === c.id ? el("p", { class: "small", id: "close-case-draft", text: S.draftNote.text }) : null,
    el("fieldset", { class: "oc-reasons" }, el("legend", { class: "lbl", text: tr("Why is it closed?") }),
      CLOSE_REASONS.map(([v, t]) => el("label", { class: "opt" },
        el("input", { type: "radio", name: "case-reason", value: v, onchange: () => { reason = v; err.hidden = true; } }), el("span", { text: tr(t) })))),
    err,
    el("p", { class: "small", text: tr("Closing takes the case off this till. Nothing is posted, and nothing changes in Tickets.") }),
  ], [
    el("button", { type: "button", class: "btn primary", id: "close-case-ok", onclick: () => {
      if (!reason) { err.textContent = tr("Choose why the case is closed."); err.hidden = false; return; }
      const rest = S.cases.filter((x) => x.id !== c.id);
      if (!storeJSON(CASES_KEY, rest.length ? rest : null)) { err.textContent = tr("This tab could not keep the case, so the sale stays here."); err.hidden = false; return; }
      S.cases = rest;
      if (S.checking === c.id) S.checking = null;
      m.close();
      renderAll();
      toast(tr("Case closed: {r}.", { r: tr(CLOSE_REASONS.find((x) => x[0] === reason)[1]) }));
    } }, tr("Close the case")),
    el("button", { type: "button", class: "btn", onclick: () => m.close() }, tr("Cancel")),
  ], "confirm");
}
