/* ===========================================================================
   The core: configuration, language, state, helpers, calls, the bar, the lock, the start, and a save with all that a
   form needs for one. The screens are in files of their own: list.js, listx.js and quick.js (All clients), record.js,
   overview.js, purchases.js, personal.js and telegram.js (a client's page), cockpit.js, insights.js.

   There is deliberately NO database key in this file. Every read and every
   write goes through the crm-api edge function, which needs a session token
   from the home page's sign-in — and only for someone who
   has been given CRM access, which is a separate right from the Weekly Board.
   Changing a record is a further right again. Until there is a session
   the page holds nothing but invented placeholder content.

   Phone numbers reach the page since v11 (22 Sept 2026) and are hidden with
   the amounts ("Hide amounts", in the menu). Sales people appear by name since v12
   (12 Oct 2026); a seller who has left is marked "(left)", and a seller the
   refresh has just met is "Sales rep N" until someone gives the name.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-api";
const SESSION_KEY = "crm_session";
const LANG_KEY = "delardi_lang";          // shared with the landing page
const PAGE = 50;

/* ----------------------------------------------------------------- language */
// English is written in the code; Russian comes from the tables, keyed by the English (words.js).
function initialLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en" || v === "ru") return v;
  } catch (e) { /* storage blocked */ }
  return /^ru\b/i.test(navigator.language || "") ? "ru" : "en";
}
let LANG = initialLang();
const LOC = () => (LANG === "ru" ? "ru-RU" : "en-GB");
function tr(s, vars) {
  let out = (LANG === "ru" && Object.prototype.hasOwnProperty.call(RU, s)) ? RU[s] : s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return out;
}
function pl(n, key) {
  const f = PL[key][LANG];
  if (LANG === "ru") {
    const a = Math.abs(n) % 10, b = Math.abs(n) % 100;
    const i = a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2;
    return n + " " + f[i];
  }
  return n + " " + (n === 1 ? f[0] : f[1]);
}
function setLang(l) {
  LANG = l;
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* ignore */ }
  document.documentElement.lang = l;
  renderAll();
  if (S.cardId) renderDrawer();
}

/* --------------------------------------------------------------- vocabulary */
// One status per record, as the API reports it.
const STATUS = {
  decision: { label: "Needs a decision" }, confirm: { label: "Needs confirming" }, clean: { label: "Clean" }, checked: { label: "Checked" },
  set_aside: { label: "Set aside" }, deleted: { label: "Deleted" }, merged: { label: "Merged" }, lead: { label: "Telegram lead" },
};
const FIELD_LABEL = { name: "Name", phone: "Phone", gender: "Gender", dob: "Date of birth" };
const LIFECYCLES = ["Active", "At risk", "Lapsed", "Dormant"];
// The store's shared list. The API labels it "Shared (store)"; older responses
// said "Unassigned", so both are recognised.
const SHARED = "Shared (store)";
const isShared = (o) => o === SHARED || o === "Unassigned";
const ownerHasLeft = (o, active) => !blank(o) && !isShared(o) && !active;
const READ_ACTIONS = ["reference", "stats", "clients", "client", "ping", "peek", "insights", "facets", "cockpit"];

/* ------------------------------------------------------------------- state */
const blankFilters = () => ({
  q: "", status: "", owner: "", type: "", abc_class: "", lifecycle_status: "", sort: "spend", offset: 0,
  drill: null,         // { label, params } when the list was opened from Insights
  quick: "",           // a shortcut chip: "bday" | "cannot" | "shared"
  dnc_out: false,      // leave out do-not-contact clients
  multi: { status: [], abc: [], segment: [], lifecycle: [], owner: [] },   // column checklists (listx.js)
  contact: "",         // not contacted in 30 / 60 / 90 days
});
const S = {
  locked: true, session: null,
  startErr: null, startBusy: false,      // the start failed, or is asked again (startPage)
  ref: null, stats: null,
  rows: [], total: 0, loading: false, error: null,
  f: blankFilters(),
  card: null, cardId: null, cardError: null, lastFocus: null,
  edit: null,          // the one inline form open on the card, if any
  busy: false,         // a write is in flight
  formError: null, formAt: null, formNew: false, formStill: null,      // what is wrong in the open form, the field it is about, whether it was just said, and whether it still applies (placeError)
  view: "clients",     // "clients" | "cockpit" | "insights"
  ins: null, insBasis: "retail", insLoading: false, insError: null,
};
const canEdit = () => !!(S.session && S.session.can_edit && S.ref && S.ref.can_edit);

/* ----------------------------------------------------------------- helpers */
const $ = (sel, root) => (root || document).querySelector(sel);
function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") { if (v) n.className = v; }
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of [].concat(kids)) {
    if (kid === null || kid === undefined || kid === false) continue;
    n.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
  }
  return n;
}
const blank = (v) => v === null || v === undefined || String(v).trim() === "";
const sentence = (t) => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
const fmtGender = (g) => g === "M" ? tr("Male") : g === "F" ? tr("Female") : (blank(g) ? "—" : g);
const trv = (v) => blank(v) ? "—" : tr(String(v));   // data values that may have a translation
// Owners, sales reps and whoever made a change: labels translate, names don't.
const who = (v) => {
  if (blank(v)) return v;
  const m = /^Sales rep (\d+)$/.exec(String(v));
  if (m) return LANG === "ru" ? "Продавец " + m[1] : String(v);
  return tr(String(v));
};
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  toastPlace();
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 3000);
}
// What was refused or failed, said where no form is there to say it: it stays until it is closed (or the page locks).
// More than one stand under each other, each with its own ×; the same line is not there twice. At the foot, above a phone's
// bar and a form's buttons, so that Back stays free; the passing message goes above them.
function toastStay(msg) {
  let host = $("#toast-stay");
  if (!host) {
    host = el("div", { id: "toast-stay", class: "toast err show", role: "alert" });
    document.body.appendChild(host);
  }
  const old = [...host.children].find((n) => n.firstChild.textContent === msg);
  if (old) old.remove();                             // said again: read out again, still one line
  const line = el("div", {}, [el("p", { text: msg }),
    el("button", { type: "button", "aria-label": tr("Close"), text: "×", onclick: () => toastStayOff(line) })]);
  host.appendChild(line);
  host.scrollTop = host.scrollHeight;                // the newest is the one in sight
  toastPlace();
  return line;
}
function toastStayOff(line) {
  const host = $("#toast-stay");
  line.remove();
  if (host && !host.children.length) host.remove();
  toastPlace();
}
// Where they stand: above the bar at the foot of a client's page (--foot-h); the passing one above the lines, and so does a
// phone's panel (--stay, css/forms.css). A field in use that a line would lie over goes up, clear of it, at every width.
function toastPlace() {
  const root = document.documentElement, set = (name, px) => root.style.setProperty(name, Math.round(px) + "px");
  const foot = $("#drawer .drawer-foot"), host = $("#toast-stay");
  set("--foot-h", S.cardId && foot ? foot.offsetHeight : 0);
  const top = host ? host.getBoundingClientRect().top : 0;
  $("#toast").style.bottom = host ? Math.round(window.innerHeight - top + 8) + "px" : "";
  set("--stay", host ? window.innerHeight - top + 8 : 0);
  if (host) clearOfStay();
  placeBoxes();
}
// How far down the window is free of the lines that stay: what a box under a button may use (placeUnder, placeFilters).
const freeHeight = () => { const host = $("#toast-stay"); return host ? host.getBoundingClientRect().top - 8 : window.innerHeight; };
function clearOfStay() {
  const host = $("#toast-stay"), a = document.activeElement;
  if (!host || !a || !a.closest || !a.closest("#drawer form.editor") || a.closest(".sheet")) return;
  const over = a.getBoundingClientRect().bottom + 8 - host.getBoundingClientRect().top;
  if (over > 0) window.scrollBy(0, over);
}
document.addEventListener("focusin", () => { if ($("#toast-stay")) setTimeout(clearOfStay, 0); });
// The line that says for a form what it cannot show just now (S.formLine, act) goes when the form is in sight again or closed.
function formLineOff() {
  const x = S.formLine;
  if (x && (x.edit !== S.edit || ($("#drawer form.editor") && !kitUnsavedAsking()))) { S.formLine = null; toastStayOff(x.line); }
}
function store(key, val) {
  try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); }
  catch (e) { return null; }
}

/* --------------------------------------------------------------------- api */
// The cockpit is served by its own small function, crm-cockpit, beside crm-api: same session, same rules.
const API_COCKPIT = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-cockpit";
// 20 s, or a call's own `base` (the workbook: 60 s); window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit(base = 20000) {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < base ? ms : base;
}
// limit: this call's own time limit, times: how often that is waited for (a write: sendWrite). A request that hangs is cut
// then: no answer (status 0), as when the line is lost, and a save may have arrived all the same (lostAnswer). It says nothing
// about the line (slow): the "no connection" band stays off.
const noAnswer = () => Object.assign(new Error(tr("The server did not answer. Try again.")), { status: 0, slow: true });
async function call(action, payload = {}, limit, times = 1) {
  const body = { action, ...payload }, session = S.session;
  if (session) body.token = session.token;
  // asked by a start that has failed since: whether this one is answered says nothing about the line any more (start)
  const asked = S.locked ? startSeq : 0, late = () => asked !== 0 && asked !== startSeq;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), apiLimit(limit) * times), began = performance.now();
  let res, data = {};
  try {
    res = await fetch(action === "cockpit" ? API_COCKPIT : API, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal,
    });
    // the timer stays on while the body is read
    try { data = await res.json(); } catch (e) { if (ctl.signal.aborted) throw e; /* empty body */ }
  } catch (e) {
    // No answer at all: the connection, not the request. Said once, on the banner.
    if (ctl.signal.aborted) throw noAnswer();
    // A save that has waited past the limit is long said to be without an answer: its end says nothing about the line now.
    if (!late() && performance.now() - began <= apiLimit(limit)) netDown();
    throw Object.assign(new Error(tr("No connection. Check the Wi-Fi or mobile data and try again.")), { status: 0, slow: false });
  } finally { clearTimeout(timer); }
  if (!late()) netUp();
  if (!res.ok && !data) data = {};
  if (!res.ok) {
    // A failed session locks the page. A refused write does not: the person
    // is still signed in and can keep reading. Nor does an answer to a session that has left since.
    const sessionGone = res.status === 401 || (res.status === 403 && READ_ACTIONS.includes(action));
    if (sessionGone && S.session === session) lockDown();
    const err = new Error(data.error ? serverWords(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error;                          // the sentence as the service sent it (addclient.js)
    throw err;
  }
  return data;
}
// A sentence of the service's in the language on screen; one of them names a record.
const MERGED_NOTE = "This record was merged into {id}. Write the note there.";
const mergedNote = (raw) => /^This record was merged into (\S+)\. Write the note there\.$/.exec(raw || "");
const serverWords = (raw) => { const m = mergedNote(raw); return m ? tr(MERGED_NOTE, { id: m[1] }) : tr(raw); };
const isList = (d) => !!d && Array.isArray(d.rows);
// What the page opens with. live(): still the start that asked, nothing is kept otherwise (start).
async function loadAll(live) {
  const [ref, stats, list] = await Promise.all([
    call("reference"), call("stats"), call("clients", listParams()),
  ]);
  if (!live()) return;
  // a 200 that is not the service's answer: nothing is opened on it
  if (!ref || !Array.isArray(ref.sales_reps) || !stats || typeof stats.clients !== "number" || !isList(list)) throw START_SLOW;
  S.ref = ref; S.stats = stats;                    // myClientsDefault reads whose clients these are; chosen already where a start failed after it
  const rows = myClientsDefault() || S.f.quick === "mine" ? await call("clients", listParams()) : list;
  if (!live()) return;
  if (!isList(rows)) throw START_SLOW;
  S.rows = rows.rows; S.total = rows.total || 0; S.error = null;
}
// The lists' words and the figures over the list. S.figuresOld: how often in a row they could not be read. After the first
// time they are asked for once more when the list has come (loadList); from the second on the page says it (renderFiguresOld).
Object.assign(S, { figuresOld: 0 });
async function readFigures() {
  const session = S.session;
  // both to their end: an answer that came after this reading would pass for the line coming back once more (netUp, idle.js)
  const [ref, stats] = await Promise.allSettled([call("reference"), call("stats")]);
  if (S.locked || S.session !== session) return;     // locked meanwhile: these answers belong to the session that left
  if (ref.value && stats.value) { S.ref = ref.value; S.stats = stats.value; S.figuresOld = 0; } else S.figuresOld++;
  renderScoreboard();
}
// After a write: the counts and the list move, quietly, behind the open card. Done when every answer is in.
async function refreshBehind() {
  const session = S.session;
  if (S.locked) return;
  await readFigures();
  if (S.locked || S.session !== session) return;
  const view = S.view === "insights" ? loadInsights() : S.view === "cockpit" ? loadCockpit() : null;
  if (S.view !== "insights") S.ins = null;
  if (S.view !== "cockpit") { S.ck = null; cockpitTab(); }
  await Promise.all([view, loadList()]);
}

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader): "can edit" / "view only" is the note under the person in the menu, the
// views (the tabs under the bar) are the menu's sections, and "Hide amounts" is a switch in it, under "With a client".
const TOOL_ID = "crm";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function renderHeader() {
  const on = !!(S.session && !S.locked);           // a start that failed (startPage): the person and Lock, nothing of the tool
  return kitHeader({ tool: TOOL_ID, lang: LANG, person: on || startPage() ? S.session.name : null,
    personNote: on ? tr(canEdit() ? "can edit" : "view only") : null,
    // asked when the menu opens: on a client's page no section is the current one, and the cockpit's word follows whose it is
    sections: on ? viewList().map(({ view, href, label }) => ({ href, get label() { return view === "cockpit" ? tr(cockpitWord()) : label; }, get current() { return S.view === view && !S.cardId; } })) : [],
    menuSwitches: () => (on ? [{ label: tr("With a client"), nodes: [discreetBtn()] }] : []),
    onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: viewInPlace });
}

/* ----------------------------------------------------------- what is pinned */
// The bar and the tab row are the kit's to pin (kitPin, ui/shell.js: --kit-bar-h, --kit-pin-h). Here is what goes under
// them: the list's filter bar (--bar-h), and a client's own tabs, which stand under the client's head and stop under the bar.
// Those follow the kit's rule by themselves: from 600 px the bar goes too when it and the tabs would take 20% of the window
// (card-bar-goes); to 599 px it always goes.
function syncSticky() {
  fitList();                                         // the list was hidden, and could not be measured, while a client was open
  const root = document.documentElement, set = (name, px) => root.style.setProperty(name, Math.round(px) + "px");
  const high = (n) => (n ? n.getBoundingClientRect().height : 0), bar = $("#toolbar"), tabs = S.cardId && $("#drawer .card-tabs");
  set("--bar-h", bar && !isPhone() ? high(bar) : 0);
  set("--card-tabs-h", tabs ? high(tabs) : 0);
  root.classList.toggle("card-bar-goes", !!tabs && (high($(".kit-head")) + high(tabs)) / kitPinHeight() >= 0.2);
  kitPin();
}
// The window made wider or narrower (turned): the field in use on a client's page is still in sight. Not when only its height
// changed: a phone's keyboard and its address bar do that while the person scrolls.
let wasWide = window.innerWidth;
window.addEventListener("resize", () => {
  clearTimeout(syncSticky.t);
  syncSticky.t = setTimeout(() => {
    syncSticky();
    const n = document.activeElement, turned = window.innerWidth !== wasWide;
    wasWide = window.innerWidth;
    if (turned && n && n.matches("#drawer form :is(input, select, textarea)")) n.scrollIntoView({ block: "nearest" });
  }, 120);
});

/* ------------------------------------------------------------------- a mark */

/* -------------------------------------------------- the client's page, read */
// Each opening of a client's page has its number (S.visit): an answer that belongs to an earlier one is never drawn,
// and a save still under way for the client that was left switches nothing off on the next page.
Object.assign(S, { visit: 0, cardSeq: 0, cardStale: false, cardOld: false, unsure: {} });
// An entry whose save is still under way is not forgotten with the page (adding): typed again it is the same one.
function newVisit() { S.busy = false; S.cardStale = false; S.cardOld = false; S.unsure = { ...adding.get(S.cardId) }; return ++S.visit; }
// The open client, read again. Reads are numbered as they are asked, and S.cardSeq is the number of what is on screen (a
// save's answer takes the next one): a read asked before that is older, and is dropped, as is one that lands during a
// save, unless that save still waits and has sent nothing (edit.waits). True: it brought something to the open form
// (takeFresh). A save without an answer (S.unsure) is settled by a read asked after its end only when it had no words: a
// second call the same day is a second call, the same words typed again are the same note.
let cardAsk = 0;
async function readCard() {
  const id = S.cardId, visit = S.visit, n = ++cardAsk;
  const data = whole(await call("client", { id }));
  if (S.locked || S.visit !== visit || S.cardId !== id || n < S.cardSeq) return false;
  if (S.busy && !(S.edit && S.edit.waits)) { S.cardStale = true; return false; }      // asked again after the save (act)
  S.cardSeq = n; S.card = data; S.cardError = null; S.cardOld = false;
  if (!S.edit && !underWay.has(id)) for (const [k, u] of Object.entries(S.unsure)) {
    if (n > Math.max(u.seq, outrunOf(id)) && u.sent.some((p) => !SAVED_ALREADY[k].words(p))) delete S.unsure[k];
  }
  return takeFresh(data);
}
// The same behind the page as it stands: drawn at once, or, with a form open, when the form closes or holds something
// newer now. During a save it waits.
async function refreshCard() {
  if (S.busy) { S.cardStale = true; return; }
  const visit = S.visit, seq = S.cardSeq, old = S.cardOld;
  try { const moved = await readCard(); if (moved || (!S.edit && S.cardSeq > seq) || old !== S.cardOld) renderDrawer(); }
  catch (e) {                                        // the page stays as it was read before, and says so (cardOldLine, record.js)
    if (S.locked || S.visit !== visit || !S.card || S.cardSeq > seq) return;
    S.cardOld = true;
    if (!S.busy) renderDrawer();
  }
}
// The client read before a write: 15 seconds, then it counts as not answered.
const readFirst = async (id) => whole(await inTime(call("client", { id }), 15000));
// An answer about a client that broke off on its way is no answer.
function whole(data, part = "client") {
  if (!data || !data[part]) throw new Error(tr("No connection. Check the Wi-Fi or mobile data and try again."));
  return data;
}

/* ---- writes: one at a time, the card redraws from the server's answer ---- */
// Writes that no form on the page belongs to: a form open beside them stays as it is.
const FORMLESS = ["contact_remove", "date_remove", "missed_status", "telegram_reject", "telegram_link"];
// No answer, or the server failed on the way: it may have been saved all the same.
const lostAnswer = (e) => !e.status || e.status >= 500;
const notSaved = (id, e) => (lostAnswer(e) && !e.unsent ? tr("No answer for {id}: it may or may not be saved. Check the client's page.", { id })
  : tr("Not saved for {id}: {why}", { id, why: e.why || e.message }));
const unsent = (msg, why) => Object.assign(new Error(msg), { unsent: true, why });
/* A write is not cut as a read is: the service may store it long after. At the limit (apiLimit, 20 seconds) its form is free
   again, with the words of any request without an answer, and the request stays under way for six times as long (2 minutes). Until it
   ends the next save on that client waits for it (earlierEnds), 15 seconds and no longer: so a late one never lands on newer
   words, nor beside the same entry sent again. An answer that comes in that time is told (lateAnswer).
   underWay: the writes on their way, by client; outrun: the number of the newest read each may have outrun: what was read up to
   then may lack what they saved. adding: the entries among them (S.unsure), by client and action. */
const underWay = new Map(), outrun = new Map(), adding = new Map();
const outrunOf = (id) => (outrun.has(id) ? outrun.get(id) : -1);
const WRITE_TIMES = 6;
// late(data, err): the answer that came after the limit
function sendWrite(id, action, payload, late) {
  const done = call(action, id ? { id, ...payload } : payload, undefined, WRITE_TIMES).then((data) => { outrun.set(id, cardAsk); return whole(data); })
    .catch((e) => { if (lostAnswer(e)) outrun.set(id, cardAsk); throw e; });
  const all = Promise.allSettled([underWay.get(id), done]).then(() => { if (underWay.get(id) === all) underWay.delete(id); });
  underWay.set(id, all);
  return new Promise((ok, no) => {
    let cut = false;
    const timer = setTimeout(() => { cut = true; no(Object.assign(noAnswer(), { cut: true })); }, apiLimit());
    done.then((data) => { clearTimeout(timer); if (cut) late(data, null); else ok(data); }, (e) => { clearTimeout(timer); if (cut) late(null, e); else no(e); });
  });
}
const inTime = (p, ms) => Promise.race([p, new Promise((done) => setTimeout(done, ms))]);
const earlierEnds = (id) => inTime(underWay.get(id), apiLimit() * 0.75);
const notYet = (form) => unsent(tr(form ? "Not saved yet: the earlier save has not answered. Your text is still here, save again in a moment."
  : "Not saved yet: the earlier save has not answered. Try again in a moment."), tr("the earlier save has not answered yet. Try again in a moment."));
// What stands in a form, as a text: whether it is still what was sent (lateAnswer).
const formHolds = (e) => (EDIT_KEY[e.kind] ? EDIT_KEY[e.kind](e) : JSON.stringify([e.note, e.reason, e.text, e.channel, e.by, e.keep].map(typedText)));
// payload: what the person had on screen when they pressed Save. A form that opened with what is on record (edit.opened)
// first waits for its own reading of the client and for an earlier save; when that brings something new, Save stops.
async function act(action, payload, okMsg) {
  if (S.busy || !S.cardId) return;
  const id = S.cardId, visit = S.visit, session = S.session;
  const edit = FORMLESS.includes(action) || payload.state === "open" ? null : S.edit;
  const open = () => !!edit && S.visit === visit && S.edit === edit && !edit.dropped;      // its form is still there
  const gone = () => S.locked || S.session !== session;
  const left = () => unsent(tr(S.visit === visit ? "the form was closed first." : "the client's page was closed first."));
  // the same save before this one had no answer (S.unsure), or what the page knew before this first try
  const twice = SAVED_ALREADY[action], again = twice && S.unsure[action];
  const had = again || (twice && ((edit && edit.look) || { ids: new Set(twice.list(S.card).map((x) => x.id)), sure: !!edit && S.cardSeq > edit.asked, sent: [] }));
  // An earlier save of this client is still on its way, and the page does not know it as this entry: it may be the same one, sent
  // before the page was locked, by whoever was signed in then (any). Looked for before this one is sent, on a later press as well.
  if (twice && edit && !again && underWay.has(id)) edit.look = { ...had, any: true };
  // w: this save, for an answer that comes after the limit (lateAnswer)
  const w = { id, visit, action, payload, edit, open, gone, okMsg: okMsg || tr("Saved.") };
  let data = null, err = null, msg = w.okMsg, sent = false, earlier = false;
  S.busy = true;
  if (edit) { edit.saving = true; edit.caret = caretNow(); }
  if (edit || !S.edit) S.formError = null;           // the message of a form open beside it stays too
  const beside = edit ? null : caretNow() || caretNow(kitUnsavedState.field);     // where the person was typing in it
  renderDrawer();
  if (beside) putCaret(beside);
  // hit: such an entry is on record (now: what was read). It is this one, or the person says whether theirs is another.
  const settle = async (hit, now) => {
    if (hit && hit.sure) { data = now; msg = tr("It was already saved."); return; }
    if (!open()) throw left();
    if (!hit) return;
    const both = await askBoth(edit, action, hit.entry);
    if (gone()) return;
    if (!open()) throw left();
    if (both) had.ids.add(hit.entry.id); else { data = now; msg = tr("Nothing was added."); }
  };
  try {
    const ends = underWay.has(id) ? earlierEnds(id) : null;      // 15 seconds from now, whatever is read meanwhile
    if (again) {                                     // look first whether it is there after all
      let now = await readFirst(id);
      if (gone()) return;
      let hit = savedAlready(action, now, payload, had);
      if (!(hit && hit.sure) && ends) {              // not there yet, and it may still come
        await ends;
        if (gone()) return;
        if (!open()) throw left();
        if (underWay.has(id)) throw notYet(true);
        now = await readFirst(id);
        if (gone()) return;
        hit = savedAlready(action, now, payload, had);
      }
      await settle(hit, now);
      if (gone()) return;
      earlier = !data && !had.said && had.sent.some((p) => { const x = savedAlready(action, now, p, had); return x && x.sure; });
    } else if (edit && edit.opened) {
      Object.assign(edit, { waits: true, clash: false });
      const read = async () => { const n = ++cardAsk, now = await readFirst(id); if (!gone() && open()) { Object.assign(S, { card: now, cardSeq: n, cardOld: false }); takeFresh(now); } return now; };
      await inTime(edit.reading, 5000);
      // the form's own earlier save, still under way: is it on record by now? Then nothing can land on this one
      const landed = edit.lost && underWay.has(id) && !gone() && open() && isLanded(edit, await read());
      if (landed) { if (edit.cut) edit.cut.over = true; } else await ends;
      edit.waits = false;
      if (gone()) return;
      if (!open()) throw left();
      if (!edit.clash && !landed && underWay.has(id)) throw notYet(true);
      if (!edit.clash && S.cardSeq <= outrunOf(id)) {
        await read();
        if (gone()) return;
        if (!open()) throw left();
      }
      if (!edit.clash && edit.lost && isStored(edit)) { data = S.card; msg = tr("It was already saved."); }
      if (edit.clash) throw unsent(tr("Not saved yet: the record has changed meanwhile. Check it and save again."));
    } else if (ends || (edit && edit.look)) {
      if (ends) await ends;
      if (gone()) return;
      if (edit ? !open() : S.visit !== visit) throw left();
      if (underWay.has(id)) throw notYet(!!edit);
      if (edit && edit.look) {
        const now = await readFirst(id);
        if (gone()) return;
        await settle(savedAlready(action, now, payload, edit.look), now);
        if (gone()) return;
        edit.look = null;
      }
    }
    if (!data) {
      if (edit) { edit.sentKey = formHolds(edit); edit.cut = w; }
      if (edit && edit.opened) Object.assign(edit, { before: { ...edit.opened }, sent: Object.fromEntries(Object.keys(edit.opened).map((k) => [k, copyOf(held(edit, k))])) });
      if (twice) {                                   // kept while it is under way, whatever page is open (newVisit)
        w.unsure = { ...had, sent: had.sent.concat(payload), seq: cardAsk, save: w, said: false, any: false };
        adding.set(id, { ...adding.get(id), [action]: w.unsure });
      }
      sent = true; w.seq = cardAsk;
      data = await sendWrite(id, action, payload, (d, e) => lateAnswer(w, d, e));
    }
  } catch (e) { err = e; }
  const lost = !!err && lostAnswer(err) && !err.unsent;
  if (sent && !(err && err.cut)) forgetAdding(w);    // it has ended: what the client's page says is all there is to know
  if (edit) edit.saving = false;
  if (edit && sent) edit.lost = !!err && lostAnswer(err);
  if (gone()) return;                                // locked meanwhile: nothing of the client comes back
  const early = earlier && !err ? tr("Your earlier version was saved too.") : "";
  if (S.visit !== visit) {
    saidElsewhere(w, err, msg);
    if (early) toastStay(id + ": " + early);
    return;
  }
  S.busy = false;
  const asking = edit && S.edit === edit ? kitUnsavedAsking() : null;      // "Leave without saving?" is open over the form
  if (err) {
    if (twice && lost && sent) S.unsure[action] = Object.assign(w.unsure, { seq: cardAsk });
    // in its form; Restore on Details, beside its button; anything else in a line that stays
    if (open() || (action === "set_state" && !S.edit && S.cardTab === "cleanup")) Object.assign(S, { formError: err.message, formAt: refusedAt(edit, err), formNew: true, formStill: null });
    else w.line = toastStay(notSaved(id, err));
  } else {
    if (again && again.save) { again.save.over = true; forgetAdding(again.save); }      // what became of the earlier one is known: its answer has nothing to add
    savedHere(w, data, msg);
    if (early) toastStay(early);
  }
  renderDrawer();
  if (err && open()) {
    alsoInLine(w, err);
    if (asking) asking.then((go) => {                 // Stay: the message is in sight, the cursor goes to what is wrong
      if (go || !open() || !$("#drawer form.editor")) return;
      if (!S.formAt) edit.caret = null;
      renderDrawer();
    });
  }
  if (err && isMerged(edit, err)) S.cardStale = true;      // the page does not know yet that the record was merged
  if (S.cardStale) { S.cardStale = false; const reading = refreshCard(); if (S.edit) S.edit.reading = reading; }
}
// Refused: the record was merged. The refusal names the record that is kept at the end of a chain of merges, the page only
// knows the next one: the form keeps the refusal's (edit.end, takeFresh).
function isMerged(e, err) { const m = mergedNote(err.raw); if (m && e) e.end = m[1]; return !!m; }
// What is wrong in a form that is not on the tab that is shown, or that a question covers: said in a line as well.
function alsoInLine(w, err) { if (kitUnsavedAsking() || !$("#drawer form.editor")) S.formLine = { edit: w.edit, line: toastStay(notSaved(w.id, err)) }; }
// Saved, and the client's page is still the one it was pressed on: the page shows the answer, the save's form closes.
function savedHere(w, data, msg) {
  Object.assign(S, { card: data, cardSeq: ++cardAsk, cardOld: false });
  delete S.unsure[w.action];
  // After a merge the card is the kept record: its address changes once the
  // form's history step is gone.
  const newId = data.client.client_id !== w.id ? data.client.client_id : null;
  if (newId) S.cardId = newId;
  const fixUrl = () => { if (newId) { try { history.replaceState(history.state, "", baseUrl() + "#" + newId); } catch (e) { /* ignore */ } } };
  if (w.open()) { if (kitUnsavedAsking()) kitConfirmCancel(); popOverlay("edit", fixUrl); S.edit = null; } else { fixUrl(); takeFresh(data); }
  toast(msg);
  refreshBehind();
}
// The client was left meanwhile: the page the person is on stays as it is, and a line says what became of the save.
function saidElsewhere(w, err, msg) {
  if (err) w.line = toastStay(notSaved(w.id, err));
  else { toast(w.action === "merge" ? msg : tr("Saved: {id}.", { id: w.id })); if (w.unsure) w.unsure.said = true; refreshBehind(); }
  if (S.cardId && [w.id, w.payload.keep, w.payload.drop].includes(S.cardId)) refreshCard();    // its page is open again
}
function forgetAdding(w) {
  const all = adding.get(w.id);
  if (w.unsure && all && all[w.action] === w.unsure) delete all[w.action];
}
/* The answer to a save (w, act) that came after the limit, when its form was free again and the page had said that it is not
   known. Still not known (given up, or the line was lost): that stays true. Refused: the form says why, else a line. Saved: its
   form closes as after any save when it still holds what was sent; typed on since, it stays, and it is said that the earlier
   version is in. While another save waits for this one, that one looks for itself (act). */
function lateAnswer(w, data, err) {
  forgetAdding(w);
  if (w.gone() || w.over || (err && lostAnswer(err))) return;
  if (w.line) toastStayOff(w.line);
  if (!err && w.unsure) w.unsure.sure = true;        // it is there: the same words again are this one
  if (S.visit !== w.visit) { saidElsewhere(w, err, w.okMsg); return; }
  const here = w.open(), kept = S.unsure[w.action] === w.unsure && w.unsure;
  if (err && kept) delete S.unsure[w.action];
  if (S.busy) { if (!here) { S.cardStale = true; if (err) toastStay(notSaved(w.id, err)); } return; }
  if (S.formLine && here) { toastStayOff(S.formLine.line); S.formLine = null; }
  if (here || !S.edit) S.formError = null;           // "The server did not answer."
  if (err) {
    if (here) {
      w.edit.lost = false; w.edit.caret = caretNow();
      Object.assign(S, { formError: err.message, formAt: refusedAt(w.edit, err), formNew: !w.edit.caret, formStill: null });
      renderDrawer(); alsoInLine(w, err);
    } else { toastStay(notSaved(w.id, err)); renderDrawer(); }
    if (isMerged(w.edit, err)) refreshCard();
    return;
  }
  const newest = cardAsk === w.seq;                  // nothing was asked or saved since: this answer is the newest there is
  if (here && formHolds(w.edit) === w.edit.sentKey) savedHere(w, data, w.okMsg);
  else {
    if (newest) savedHere({ ...w, open: () => false }, data, w.okMsg); else { toast(w.okMsg); refreshBehind(); }
    if (kept && S.edit) S.unsure[w.action] = kept; else delete S.unsure[w.action];
    if (here) toast(tr("Earlier changes saved. Save again for the latest edits."));
  }
  renderDrawer();
  if (!newest) refreshCard();
}
// Is it on the record after all? Only what is new since the first try (u.ids: what the page knew before it), with the same
// words; a contact also of the same day, kind and hand. An older identical one is never taken for it, nor an active
// colleague's. It is surely this one when what the page knew was read after the form was opened (u.sure: by the server's
// own order, no clock) and it has words or is known to be the person's. Else the person is asked (entry): a login that is
// switched off as a seller goes by a name the page cannot know. An important date stands there once, whoever added it.
const savedText = (v, max) => String(v || "").trim().slice(0, max);
const isMe = (name) => !blank(name) && [S.session && S.session.name, S.ref && S.ref.my_rep].includes(name);
const isColleague = (name) => !isMe(name) && ((S.ref && S.ref.sales_reps) || []).some((r) => r.label === name && r.active);
const SAVED_ALREADY = {
  add_note: { list: (d) => ((d && d.events) || []).filter((e) => e.action === "note"), by: (x) => x.actor, words: (p) => !blank(p.note),
    same: (x, p) => savedText(x.note) === savedText(p.note, 1000) },
  contact_add: { list: (d) => (d && d.contacts) || [], by: (x) => x.logged_by, words: (p) => !blank(p.note),
    same: (x, p) => String(x.contacted_on).slice(0, 10) === p.on && x.channel === p.channel
      && (p.by === "me" ? isMe(x.by) || x.by === x.logged_by : x.by === p.by) && savedText(x.note) === savedText(p.note, 500) },
  date_add: { list: (d) => (d && d.important_dates) || [], by: () => "", words: () => true,
    same: (x, p) => x.kind === p.kind && x.day === p.day && x.month === p.month && (x.year || null) === (p.year || null) && savedText(x.label) === savedText(p.label, 80) },
};
// The question when the page cannot tell whether the entry is this one: its title, and the entry in a line.
const ASK_BOTH = {
  add_note: ["The same note is there already. Save yours too?", (x) => tr("{by}, {d}", { by: who(x.actor) || "—", d: fmtDateTime(x.at) })],
  contact_add: ["The same contact is there already. Save yours too?", (x) => tr("{d} · {how} · {by}", { d: fmtDate(x.contacted_on), how: channelLabel(x.channel), by: who(x.logged_by) || "—" })],
  date_add: ["The same date is there already. Save yours too?", (x) => [dateWhat(x), dateText(x), who(x.added_by)].filter(Boolean).join(" · ")],
};
function savedAlready(action, d, p, u) {
  const how = SAVED_ALREADY[action];
  const found = how.list(d).filter((x) => !u.ids.has(x.id) && how.same(x, p) && !isColleague(how.by(x)));
  const mine = found.find((x) => u.sure && ((how.words(p) && !u.any) || isMe(how.by(x))));
  return mine ? { sure: true, entry: mine } : found.length ? { sure: false, entry: found[0] } : null;
}
// true: save this one as well; false: the one on the record is enough.
async function askBoth(edit, action, x) {
  edit.asks = true;                                  // Back waits for the answer (typing.js, holdBack)
  const yes = await kitConfirm({ title: tr(ASK_BOTH[action][0]), body: ASK_BOTH[action][1](x),
    ok: tr("Save both"), cancel: tr("Keep one"), lang: LANG });
  edit.asks = false;
  return yes;
}

/* ---- a form that opens with what is on record, and newer data under it ---- */
// What such a form opens with, by its own keys: the groups of Personal data (personal.js), the contact preferences, the
// owner (was), one field of the Details; for the phone the number in use (main) and the one of each source.
// edit.opened keeps it; a field that still holds it is untouched.
const contactValues = (c) => ({ dnc: !!c.do_not_contact, note: c.contact_note || "", ref: c.referred_by || "" });
const LOADED = {
  contact: (e, d) => contactValues(d.client),
  owner: (e, d) => ({ was: d.client.client_owner }),
  field: (e, { client: c }) => (e.field === "phone" ? { main: c.phone_confirmed, colibri: colibriPhones(c)[0], marketing: c.phone_marketing, telegram: c.phone_telegram }
    : e.field === "dob" ? { text: isoToDmy(rawValue(c, "dob")) } : { value: rawValue(c, e.field) }),
};
// What the form would put in place of it.
const held = (e, k) => (k === "was" ? e.owner : k === "main" ? (e.source === "value" ? e.value : e[e.source]) : e[k]);
const sameValue = (k, a, b) => {
  const key = (v) => (k === "main" ? (phoneParts(v) || {}).digits : Array.isArray(v) ? chosen(v) : typeof v === "boolean" ? String(v) : k === "wrist" && !blank(v) ? String(Number(typedText(v).replace(",", "."))) : typedText(v));
  return key(a) === key(b);
};
// A save without an answer was stored after all: the record holds what was sent, and so does the form. Not for one field of
// the Details: how its value is known does not show in the value.
const isStored = (e) => (e.kind === "field" ? EDIT_KEY.field(e) === e.orig
  : Object.keys(e.sent).every((k) => sameValue(k, held(e, k), e.sent[k]) && sameValue(k, held(e, k), e.opened[k])));
// Its own earlier save is on record: it changed something, and what it sent stands there.
const isLanded = (e, d) => { const now = LOADED[e.kind](e, d), keys = Object.keys(e.sent || {}); return keys.some((k) => !sameValue(k, e.before[k], e.sent[k])) && keys.every((k) => sameValue(k, now[k], e.sent[k])); };
const copyOf = (v) => (Array.isArray(v) ? v.slice() : v);
// Newer data came under the open form: a field nobody touched takes the new value, one that was changed keeps what was
// typed, and the form names each with what is on the record now (underNote; edit.clash stops a Save under way, act),
// unless that is what the form holds or the person's own earlier try. How a value is known was said of the one before.
// A form about the record as a whole closes when the record was merged or deleted elsewhere: it has no place any more
// (not while the menu or another form lies over it: its history step is not the last one then).
// True: the form holds something else now, or says something else.
function takeFresh(d) {
  const e = S.edit;
  if (e && recordClosed(d.client) && ["park", "delete", "lookup", "merge"].includes(e.kind) && S.ov[S.ov.length - 1] === "edit") { kitConfirmCancel(); cancelEdit(); return false; }
  // a note: the page behind and the form say that the record was merged meanwhile (noteForm)
  const into = mergedInto(d.client) && ((e && e.end) || mergedInto(d.client));
  if (e && e.kind === "note" && into !== (e.merged || null)) { e.merged = into; if (into) S.formError = null; return true; }
  if (!e || !e.opened) return false;
  const now = LOADED[e.kind](e, d), moved = Object.keys(now).filter((k) => !sameValue(k, e.opened[k], now[k]));
  if (!moved.length) return false;
  e.under = (e.under || []).filter((x) => !moved.includes(x.k));
  for (const k of moved) {
    const mine = held(e, k), touched = !sameValue(k, mine, e.opened[k]);
    if (!touched) e[k] = copyOf(now[k]);
    if (!touched || !(sameValue(k, mine, now[k]) || (e.sent && sameValue(k, e.sent[k], now[k])))) { e.clash = true; e.basis = ""; e.under.push({ k, v: now[k] }); }
    e.opened[k] = copyOf(now[k]);
  }
  if (e.field === "dob") e.value = dmyToIso(e.text) || "";
  if (e.field === "phone" && e.source !== "value" && blank(e[e.source])) e.source = "";
  e.orig = EDIT_KEY[e.kind]({ ...e.first, ...e.opened });
  return true;
}
const UNDER = {
  contact: (e, k, v) => [{ dnc: "Do not contact", note: "Contact note", ref: "Referred by" }[k], k === "dnc" ? tr(v ? "Yes" : "No") : v],
  owner: (e, k, v) => ["Owner", who(v)],
  field: (e, k, v) => [PHONE_SRC[k] || FIELD_LABEL[e.field], e.field === "gender" ? fmtGender(v) : e.field === "phone" ? fmtPhone(v) : v],
};
function underNote(e) {
  if (!e || !(e.under || []).length) return null;
  return el("div", { class: "form-under", role: "status" }, e.under.map(({ k, v }) => {
    const [what, value] = UNDER[e.kind](e, k, v), text = blank(value) ? "—" : String(value);
    return el("p", { text: tr("{what}: changed meanwhile, now “{value}”.", { what: sentence(tr(what)), value: text.length > 300 ? text.slice(0, 300) + "…" : text })
      + (sameValue(k, held(e, k), v) || (k === "was" && blank(e.owner)) ? "" : " " + tr("Yours replaces it when you save.")) });
  }));
}

/* ---- the cursor on the client's page, over a redraw and a save ---- */
function caretNow(a = document.activeElement, within = "#drawer form.editor") {
  if (!a || !(a.id || a.name) || !a.closest || !a.closest(within)) return null;
  const at = { sel: a.id ? "#" + a.id : '[name="' + a.name + '"][value="' + a.value + '"]', s: null, e: null, y: a.scrollTop };
  try { at.s = a.selectionStart; at.e = a.selectionEnd; } catch (x) { /* a field without a caret */ }
  return at;
}
function putCaret(at) {
  const n = at && $("#drawer " + at.sel);
  if (!n || n.disabled) return null;
  n.focus({ preventScroll: true });
  if (at.s !== null) { try { n.setSelectionRange(at.s, at.e); } catch (x) { /* a field without a caret */ } }
  n.scrollTop = at.y;
  return document.activeElement === n ? n : null;
}
// Which card tab each form lives on.
const EDIT_TAB = { field: "cleanup", park: "cleanup", delete: "cleanup", merge: "cleanup", lookup: "cleanup",
  owner: "overview", contact: "overview", note: "history" };
// Another form on the same card while one with typing is open: the question first. Stay keeps that form; Leave puts the
// new one in its place, in the same history step.
// then: once the new form is open. The button that opened it has the focus again when the form closes (focusBack).
function startEdit(edit, then) {
  edit.back = opener();
  const go = () => { startEditNow(edit); if (then) then(); };
  if (!editTyped()) { go(); return; }
  askLeave().then((ok) => { if (ok && !S.locked && S.cardId) go(); });
}
function startEditNow(edit) {
  if (!S.edit && S.cardId) pushOverlay("edit");
  S.edit = edit; S.formError = null; edit.asked = cardAsk;
  if (LOADED[edit.kind]) { Object.assign(edit, LOADED[edit.kind](edit, S.card)); edit.first = { ...edit }; edit.opened = LOADED[edit.kind](edit, S.card); }
  if (EDIT_KEY[edit.kind]) edit.orig = EDIT_KEY[edit.kind](edit);      // what it opened with: a change from it is unsaved typing (typing.js)
  // a note opens where the person is, on the Overview or on History; every other form has one tab
  const home = edit.kind === "note" && S.cardTab === "overview" ? "overview" : EDIT_TAB[edit.kind];
  if (home && S.cardTab !== home) S.cardTab = home;
  renderDrawer();
  const first = $("#drawer .editor input:not([type=radio]), #drawer .editor textarea, #drawer .editor select, #drawer .editor input[type=radio]");
  if (first) first.focus();
  // the client as it is now: a colleague's newer mark is not undone (act waits for it), and a save without an answer can be
  // told from an older identical one
  edit.reading = refreshCard();
}
// The form's own Cancel is the stated discard: it never asks (Guideline v4, G12).
function cancelEdit() { S.edit = null; S.formError = null; popOverlay("edit"); renderDrawer(); }
// Where the focus goes when a form or a box closes: to the button that opened it or, the page drawn again since, to the one
// that stands in its place (the same words, the same turn among them). pressed: a tap on an iPad leaves the focus where it was.
let pressed = null;
document.addEventListener("click", (e) => { pressed = e.target.closest ? e.target.closest("button, a") : null; }, true);
function opener() {
  const a = document.activeElement, n = pressed && pressed.isConnected ? pressed : a && a.closest && a.closest("button, a, input, tr");
  return !n || n.closest("#kit-menu, .kit-dlg-wrap") ? () => null : standIn(n);
}
function standIn(n) {
  const words = (x) => x.getAttribute("aria-label") || x.textContent, shown = (x) => x.isConnected && !x.disabled && x.getClientRects().length > 0;
  const same = words(n), all = () => [...document.querySelectorAll(n.tagName)].filter((x) => words(x) === same && shown(x)), i = all().indexOf(n);
  return () => (shown(n) ? n : all()[i] || all()[0] || null);
}
// Closing the form by Close, Escape or the panel's scrim: with typing in it, the question first.
function closeEditAsk() { askThen(() => { if (S.edit) cancelEdit(); }); }
// What is wrong in a form. It is drawn above the buttons; one that is about a field is then moved under it (placeError).
function formError() {
  if (S.formStill && !S.formStill()) S.formError = null;
  return S.formError ? el("p", { class: "form-err", role: "alert", text: S.formError }) : null;
}
// The form again with what is wrong. at: the id of the field it is about, or the name of its group of choices.
// still: whether it is still so, when that hangs on a choice elsewhere in the form.
function formFail(msg, at, still) {
  Object.assign(S, { formError: msg, formAt: at || null, formNew: true, formStill: still || null });
  if (S.edit) S.edit.caret = null;                   // where the cursor was belongs to an earlier Save
  renderDrawer();
}
// Which field of the open form a refusal of the service's (as it sent it) is about; null: about none, or no answer at all.
const REFUSED_AT = {
  field: [[/^Say how the value/, "fe-basis"], [/^A name must|^Gender must|date of birth|phone number|no value to|no number on file|where the value/, (e) => (e.field === "phone" && e.source !== "value" ? "fe-src" : "fe-other")]],
  park: [[/\breason\b/, "state-reason"]], delete: [[/\breason\b/, "state-reason"]], merge: [[/\breason\b/, "merge-reason"]],
  lookup: [[/./, "lookup-ref"]], note: [[/\bnote\b/, "note-text"]],
  owner: [[/\breason\b/, "owner-reason"], [/already the owner|sales rep/, "owner-new"]],
  contact: [[/contact note/, "contact-note"], [/referred by/, "referred-by"]],
};
function refusedAt(e, err) {
  if (!e || !err.raw || lostAnswer(err) || mergedNote(err.raw)) return null;      // a merged record: nothing is wrong with the words
  const hit = (REFUSED_AT[e.kind] || []).find(([re]) => re.test(err.raw));
  return hit ? (typeof hit[1] === "function" ? hit[1](e) : hit[1]) : null;
}
// Called at the end of each drawing: the message goes under its field, which is marked for a screen reader; said just now,
// it brings the cursor there (to itself, when it is about no field) and into sight, but not from under a question: then
// after Stay (act). Typing in the field puts it away, and so does a choice elsewhere by which it no longer applies.
function placeError(d) {
  const fresh = S.formNew && !kitUnsavedAsking(), p = d.querySelector("form.editor .form-err");
  if (!kitUnsavedAsking()) S.formNew = false;
  if (!p) return;
  const form = p.closest("form"), at = S.formAt;
  const n = at ? form.querySelector("#" + at + ', [name="' + at + '"]') : null;
  const group = n && (n.tagName === "FIELDSET" || n.type === "radio" || n.type === "checkbox") ? n.closest("fieldset") : null, f = group || n;
  let to = p;
  if (f) {
    to = group ? group.querySelector("input:checked, [aria-pressed=true]") || group.querySelector("input, button") : n;
    p.id = "form-err"; p.removeAttribute("role");    // read with its field
    if (group) group.append(p); else (n.closest(".when-row, .opt.other") || n).after(p);
    if (to.type === "radio") group.setAttribute("role", "radiogroup");
    f.setAttribute("aria-invalid", "true");
    for (const x of new Set([f, to])) x.setAttribute("aria-describedby", p.id);
    const right = () => {
      S.formError = null; p.remove(); f.removeAttribute("aria-invalid");
      for (const x of [f, to]) x.removeAttribute("aria-describedby");
    };
    f.addEventListener("input", right);
    if (group) group.addEventListener("click", (ev) => { if (ev.target.closest("button, input")) right(); }, true);
    for (const t of ["click", "change"]) form.addEventListener(t, () => { if (p.isConnected && (n.disabled || (S.formStill && !S.formStill()))) right(); });
  } else p.tabIndex = -1;
  if (!fresh) return;
  // about no field: the cursor goes back where it was when Save was pressed, else to the message
  const at0 = S.edit && S.edit.caret, was = at0 && (!f || form.querySelector(at0.sel) === to) ? putCaret(at0) : null;
  if (was) to = was; else to.focus({ preventScroll: true });
  const hidden = (x) => { const r = x.getBoundingClientRect(), t = document.elementFromPoint(r.left + 8, r.top + r.height / 2); return !t || !(x.contains(t) || t.contains(x)); };
  if (form.closest(".sheet") || hidden(p) || hidden(to)) p.scrollIntoView({ block: "center" });
}
function formButtons(saveLabel, off) {
  const out = document.createDocumentFragment(), under = underNote(S.edit);
  if (under) out.append(under);
  out.append(el("div", { class: "form-actions" }, [
    el("button", { class: "btn primary", type: "submit", disabled: S.busy || off ? true : null,
      text: S.busy ? tr("Saving…") : saveLabel }),
    el("button", { class: "btn subtle", type: "button", onclick: cancelEdit, disabled: S.busy ? true : null, text: tr("Cancel") }),
  ]));
  return out;
}
function radio(name, value, checked, label, onpick, extra) {
  return el("label", { class: "opt" }, [
    el("input", { type: "radio", name, value, checked: checked ? true : null, onchange: () => onpick(value) }),
    el("span", {}, [label, extra || null]),
  ]);
}

/* -------------------------------------------------- dates as they are typed */
// dd.mm.yyyy on screen, ISO to the server.
function maskDmy(v) {
  const d = String(v || "").replace(/\D/g, "").slice(0, 8);
  return d.slice(0, 2) + (d.length > 2 ? "." + d.slice(2, 4) : "") + (d.length > 4 ? "." + d.slice(4) : "");
}
function dmyToIso(t) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(t || ""));
  if (!m) return null;
  const [dd, mm, yy] = [+m[1], +m[2], +m[3]];
  const x = new Date(Date.UTC(yy, mm - 1, dd));
  if (x.getUTCFullYear() !== yy || x.getUTCMonth() !== mm - 1 || x.getUTCDate() !== dd) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}
function isoToDmy(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}

/* ------------------------------------------------------------------- Escape */
// Escape closes a form open on the client's page (the page itself is left by Back). What is open over the page has its own
// keys: the kit's menu and dialogs, a phone's panel, the boxes (kitLayer).
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || document.querySelector("#kit-menu") || kitLayerOpen()) return;
  if (S.cardId && S.edit && !S.busy) { e.preventDefault(); closeEditAsk(); }
});

/* -------------------------------------------------------------------- gate */
// Only when locked: this function runs on every redraw, and the home page must not be handed an open page. The tool has
// no passcode of its own: signing in is the home page's job (ui/hub.js).
function renderGate() { if (S.locked && !startPage()) kitHubGate(TOOL_ID); }
function lockDown() {
  ++listSeq; S.loading = false; S.figuresOld = 0; // invalidate reads issued before this lock
  ++insSeq; S.insLoading = false;
  adding.clear();
  const stay = $("#toast-stay");
  if (stay) { stay.remove(); toastPlace(); }
  if (S.add) closeAddClient(true);
  if (S.exp) { S.exp.busy = false; closeExport(true); }      // a file being made is not saved after it (export.js)
  S.session = null;
  store(SESSION_KEY, "");
  pref(IDLE_KEY, null);
  S.locked = true;
  S.startErr = null; S.startBusy = false;
  S.ref = null; S.stats = null; S.rows = skeleton(); S.total = 0;
  S.ins = null; S.insError = null; ckForget();
  S.recentRows = null;
  kitMenuClose();
  if (S.cardId) closeCard(true);
  S.ov = [];
  // The address is cleared where the page stays on screen. When the page is handed to the home page's sign-in it is
  // kept, so the home page can bring the person back to the open card (ui/hub.js passes it as `at`).
  if (location.hash && !kitHubOn()) { try { history.replaceState(null, "", baseUrl()); } catch (e) { /* ignore */ } }
  renderAll();
}
// The person pressed Lock: the open card's address is cleared here, and the hand-over to the home page carries no place
// (the idle lock and a 401 keep it, so the home page can bring the person back to the card).
function lockNow() {
  kitHubNoPlace();
  if (location.hash) { try { history.replaceState(null, "", baseUrl()); } catch (e) { /* ignore */ } }
  lockDown(); toast(tr("Locked."));
}

/* --------------------------------------------------------------- the start
   The lists' words and whose clients these are (`reference`), the counts, the first page of the list; then the view and the
   client the address names. Refused (401, or 403: no right to Clients): call() has locked, and the home page takes over.
   Anything else (no line, an error of the service, no answer in 20 seconds, an answer that is not one) says nothing about
   the person: they stay signed in, and the page says why and offers Try again under the bar, with the menu and Lock in
   reach (startPage). Without a line it opens by itself when the browser says that the line is back (idle.js): an answer that
   comes after the start has failed changes nothing (call). */
const startPage = () => S.locked && !!S.session && (!!S.startErr || S.startBusy);
const START_SLOW = { status: 0, slow: true };
// 20 s for all that the start asks together (apiLimit). An answer after that is not taken.
function startInTime(asked) {
  let t = 0;
  return Promise.race([asked, new Promise((ok, no) => { t = setTimeout(() => no(START_SLOW), apiLimit()); })]).finally(() => clearTimeout(t));
}
// The reason, in the language on screen: the service's own sentence, else what happened.
const startWords = (e) => (e.raw ? tr(e.raw) : e.status ? tr("Request failed ({n})", { n: e.status })
  : tr(e.slow ? "The server did not answer. Try again." : "No connection. Check the Wi-Fi or mobile data and try again."));
let starting = false, startSeq = 0;
async function start() {
  if (starting) return;                            // Try again pressed twice asks once
  starting = true;
  const again = !!S.startErr, session = S.session, n = ++startSeq;
  const gone = () => S.session !== session || kitHubLeaving;       // locked, or on the way to the home page
  if (again) { S.startErr = null; S.startBusy = true; renderAll(); }          // at the very first the page is empty until it knows who is there
  try {
    await startInTime(loadAll(() => n === startSeq && !gone()));
    if (gone()) return;
  } catch (e) {
    ++startSeq;                                    // what is still on its way belongs to no start
    if (gone()) return;                            // refused: call() has handed over
    S.ref = null; S.stats = null; S.rows = []; S.total = 0;        // nothing half read
    S.startErr = e; S.startBusy = false;
    renderAll();
    if (again && document.activeElement === document.body) $("#start-again").focus();
    return;
  } finally { starting = false; }
  S.startBusy = false; S.locked = false;
  activeNow();
  renderAll();
  loadRecent();
  openFromHash();
  noteHere();
}
const renderStart = () => el("main", {}, [el("section", { id: "screen-start" }, [el("h1", { class: "screen-title", text: toolName(true) }),
  S.startErr ? el("div", { class: "notice start-err", role: "alert", id: "start-err" }, [el("p", { text: startWords(S.startErr) }),
    el("button", { type: "button", class: "btn", id: "start-again", onclick: start, text: tr("Try again") })])
    : el("p", { class: "loading", role: "status", "aria-busy": "true", text: tr("Loading…") })])]);

/* -------------------------------------------------------------------- init */
function renderAll() {
  if (S.add) renderAddClient();                    // the add form follows the language
  if (S.exp) renderExport();                       // and so does the download dialog
  const app = $("#app"), search = searchHeld();
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  const closed = startPage(), gated = S.locked && !closed;
  app.innerHTML = "";
  app.className = gated ? "gated" : "";
  if (gated || !kitLayerOpen()) app.setAttribute("aria-hidden", gated ? "true" : "false");   // what is open over the page keeps it hidden
  if (closed) { app.append(el("div", { class: "kit-top" }, [renderHeader()]), renderStart()); renderNet(); syncCardPage(); return; }
  // One layout at every width: the kit's pinned block (the bar, the views, the "no connection" line), then the screen.
  const locked = S.locked, view = locked ? "clients" : S.view;
  const host = (id, cls) => el("div", { id, class: cls });
  app.append(el("div", { class: "kit-top" }, [renderHeader(), renderViews()]), el("main", {},
    view === "insights" ? [host("ins-host", "ins")] : view === "cockpit" ? [host("cockpit-host", "ins ck")]
      : [el("h1", { class: "screen-title", text: tr("All clients") }), host("scoreboard", "scoreboard"), host("figures-old", "figures-old"), renderToolbar(), el("div", { class: "list-line" }, [host("quick-host", "quick"), el("div", { class: "listbar", id: "list-count", role: "status", "aria-live": "polite" })]), host("list-host", "list-wrap")]));
  renderNet();
  if (view === "insights") {
    renderInsights();
    if (!S.ins && !S.insLoading) loadInsights();
  } else if (view === "cockpit") {
    renderCockpit();
    if (!S.ck) loadCockpit();
  } else {
    renderScoreboard();
    renderPills();
    renderQuick();
    renderListHost();
    searchBack(search);
  }
  syncCardPage();
  renderGate();
}
function restoreSession() {
  kitHubAdopt(TOOL_ID, SESSION_KEY, { local: true, idleKey: IDLE_KEY, active: activeNow });   // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const raw = store(SESSION_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s && s.token && new Date(s.expires_at).getTime() > Date.now()) S.session = s;
  } catch (e) { /* ignore */ }
}
(function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  S.cameBack = kitBackReturned();   // Back from a page of another tool that a client's page opened (openFromHash)
  document.documentElement.lang = LANG;
  kitUnsaved(typingDirty);                          // ui/unsaved.js: the browser warns on close; every way out asks
  S.view = viewFromUrl();
  restoreSession();
  // A phone or iPad left unused past the idle lock goes back to the home page's sign-in,
  // even if the page was closed in between.
  if (S.session && idleExpiredOnOpen()) { S.session = null; store(SESSION_KEY, ""); pref(IDLE_KEY, null); }
  if (S.session) { start(); return; }
  S.rows = skeleton();
  renderAll();
  noteHere();
})();
