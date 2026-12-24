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
   the amounts by the eye button. Sales people appear by name since v12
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
  decision:  { label: "Needs a decision", glyph: "◆", tone: "serious" },
  confirm:   { label: "Needs confirming", shape: "half", tone: "warning" },
  clean:     { label: "Clean",            glyph: "✓", tone: "good" },
  checked:   { label: "Checked",          glyph: "✓", tone: "good" },
  set_aside: { label: "Set aside",        glyph: "‖", tone: "" },
  deleted:   { label: "Deleted",          glyph: "×", tone: "critical" },
  merged:    { label: "Merged",           glyph: "→", tone: "" },
  lead:      { label: "Telegram lead",    glyph: "✈", tone: "" },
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
  ref: null, stats: null,
  rows: [], total: 0, loading: false, error: null,
  f: blankFilters(),
  filtersOpen: false,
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
function fmtUZS(n) {
  if (n === null || n === undefined || n === "") return "—";
  if (S.discreet) return "•••";
  const x = Number(n), a = Math.abs(x);
  const num = (v, d) => v.toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d });
  if (a >= 1e9) return num(x / 1e9, 2) + (LANG === "ru" ? " млрд" : "bn");
  if (a >= 1e6) return num(x / 1e6, 1) + (LANG === "ru" ? " млн" : "m");
  return x.toLocaleString(LOC());
}
const fullUZS = (n) => (n === null || n === undefined || S.discreet) ? "" : Number(n).toLocaleString(LOC()) + " UZS";
function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).length === 10 ? iso + "T00:00:00Z" : iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric" }) + ", " +
    d.toLocaleTimeString(LOC(), { hour: "2-digit", minute: "2-digit" });
}
const fmtGender = (g) => g === "M" ? tr("Male") : g === "F" ? tr("Female") : (blank(g) ? "—" : g);
const trv = (v) => blank(v) ? "—" : tr(String(v));   // data values that may have a translation
// Owners, sales reps and whoever made a change: labels translate, names don't.
const who = (v) => {
  if (blank(v)) return v;
  const m = /^Sales rep (\d+)$/.exec(String(v));
  if (m) return LANG === "ru" ? "Продавец " + m[1] : String(v);
  return tr(String(v));
};
function chip(def, text, extraClass) {
  const mark = def.shape
    ? el("span", { class: "shape " + def.shape, "aria-hidden": "true" })
    : el("span", { class: "glyph", "aria-hidden": "true", text: def.glyph });
  return el("span", { class: "chip" + (extraClass ? " " + extraClass : ""), "data-tone": def.tone || null }, [
    mark, text || tr(def.label),
  ]);
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  toastPlace();
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2600);
}
// What was refused or failed, said where no form is there to say it: it stays until it is closed (or the page locks).
// More than one stand under each other, each with its own ×; the same line is not there twice. At the foot, above a phone's
// bar and a form's buttons, so that Back stays free; the passing message goes above them.
function toastStay(msg) {
  let host = $("#toast-stay");
  if (!host) {
    host = el("div", { id: "toast-stay", class: "toast show", role: "alert" });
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
// The passing message goes above them, and so does a phone's form (--stay, css/base.css).
function toastPlace() {
  const host = $("#toast-stay"), up = host ? Math.round(window.innerHeight - host.getBoundingClientRect().top + 8) + "px" : "";
  $("#toast").style.bottom = up;
  document.documentElement.style.setProperty("--stay", up || "0px");
}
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
async function call(action, payload = {}) {
  const body = { action, ...payload };
  if (S.session) body.token = S.session.token;
  let res;
  try {
    res = await fetch(action === "cockpit" ? API_COCKPIT : API, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch (e) {
    // No answer at all: the connection, not the request. Said once, on the banner.
    netDown();
    throw new Error(tr("No connection. Check the Wi-Fi or mobile data and try again."));
  }
  netUp();
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty body */ }
  if (!res.ok) {
    // A failed session locks the page. A refused write does not: the person
    // is still signed in and can keep reading.
    const sessionGone = res.status === 401 || (res.status === 403 && READ_ACTIONS.includes(action));
    if (sessionGone) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error;                          // the sentence as the service sent it (addclient.js)
    throw err;
  }
  return data;
}
async function loadAll() {
  const [ref, stats, list] = await Promise.all([
    call("reference"), call("stats"), call("clients", listParams()),
  ]);
  S.ref = ref; S.stats = stats;
  const rows = myClientsDefault() ? await call("clients", listParams()) : list;
  S.rows = rows.rows || []; S.total = rows.total || 0; S.error = null;
  loadRecent();
}
// After a write: the counts and the list move, quietly, behind the open card.
async function refreshBehind() {
  const session = S.session;
  if (S.locked) return;
  try {
    const [ref, stats] = await Promise.all([call("reference"), call("stats")]);
    if (S.locked || S.session !== session) return;   // locked meanwhile: these answers belong to the session that left
    S.ref = ref; S.stats = stats;
    renderScoreboard(); renderProgress();
  } catch (e) { /* the list reload below reports trouble */ }
  if (S.locked || S.session !== session) return;
  if (S.view === "insights") loadInsights(); else S.ins = null;
  if (S.view === "cockpit") loadCockpit(); else S.ck = null;
  loadList();
}

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader): the discreet-amounts button is the tool's own switch, "can edit" /
// "view only" the note under the person in the menu, the views (the tabs under the bar) the menu's sections.
const TOOL_ID = "crm";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function renderHeader() {
  const on = !!(S.session && !S.locked);
  return kitHeader({ tool: TOOL_ID, lang: LANG, person: on ? S.session.name : null,
    personNote: on ? tr(canEdit() ? "can edit" : "view only") : null,
    sections: on ? viewList().map(({ href, label, current }) => ({ href, label, current })) : [],
    switches: () => (on ? [discreetBtn("kit-hbtn")] : []),
    onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: viewInPlace });
}

/* -------------------------------------------------------- a tile of figures */
function tile(opts) {
  const kids = [
    el("div", { class: "label" }, [
      opts.tone ? el("span", { class: "tone", "aria-hidden": "true",
        style: "background: var(--" + opts.tone + ")" }) : el("span", { class: "tone blank", "aria-hidden": "true" }),
      opts.label,
    ]),
    el("div", { class: "val", text: opts.val }),
    el("div", { class: "sub", text: opts.sub, title: opts.subTitle || opts.sub }),
  ];
  if (!opts.onclick) return el("div", { class: "stat" }, kids);
  return el("button", { class: "stat", type: "button", "aria-pressed": opts.pressed ? "true" : "false",
    title: opts.pressed ? tr("Click to clear this filter") : tr("Click to filter the list"), onclick: opts.onclick }, kids);
}

/* ----------------------------------------------------------- what is pinned */
// The pinned header's height changes (the tiles fold, the language switches),
// so the sticky offsets are measured rather than guessed.
function syncSticky() {
  const r = document.documentElement.style;
  const top = $(".top"), bar = $("#toolbar");
  r.setProperty("--top-h", (top ? Math.round(top.getBoundingClientRect().height) : 0) + "px");
  r.setProperty("--bar-h", (bar && !isPhone() ? Math.round(bar.getBoundingClientRect().height) : 0) + "px");
}
window.addEventListener("resize", () => { clearTimeout(syncSticky.t); syncSticky.t = setTimeout(syncSticky, 120); });

/* ------------------------------------------------------------------- a mark */
const dncChip = () => chip({ glyph: "⊘", tone: "critical" }, tr("Do not contact"), "dnc");

/* -------------------------------------------------- the client's page, read */
// Each opening of a client's page has its number (S.visit): an answer that belongs to an earlier one is never drawn,
// and a save still under way for the client that was left switches nothing off on the next page.
Object.assign(S, { visit: 0, cardSeq: 0, cardStale: false, unsure: {} });
function newVisit() { S.busy = false; S.cardStale = false; S.unsure = {}; return ++S.visit; }
// The open client, read again. Reads are numbered as they are asked, and S.cardSeq is the number of what is on screen (a
// save's answer takes the next one): a read asked before that is older, and is dropped, as is one that lands during a
// save, unless that save still waits and has sent nothing (edit.waits). True: it brought something to the open form
// (takeFresh). A save without an answer (S.unsure) is settled by a read asked after it only when it had no words: a second
// call the same day is a second call, the same words typed again are the same note.
let cardAsk = 0;
async function readCard() {
  const id = S.cardId, visit = S.visit, n = ++cardAsk;
  const data = whole(await call("client", { id }));
  if (S.locked || S.visit !== visit || S.cardId !== id || n < S.cardSeq) return false;
  if (S.busy && !(S.edit && S.edit.waits)) { S.cardStale = true; return false; }      // asked again after the save (act)
  S.cardSeq = n; S.card = data; S.cardError = null;
  if (!S.edit) for (const [k, u] of Object.entries(S.unsure)) if (n > u.seq && u.sent.some((p) => blank(p.note))) delete S.unsure[k];
  return takeFresh(data);
}
// The same behind the page as it stands: drawn at once, or, with a form open, when the form closes or holds something
// newer now. During a save it waits.
async function refreshCard() {
  if (S.busy) { S.cardStale = true; return; }
  try { const seq = S.cardSeq, moved = await readCard(); if (moved || (!S.edit && S.cardSeq > seq)) renderDrawer(); } catch (e) { /* the banner says why */ }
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
  : tr("Not saved for {id}: {why}", { id, why: e.message }));
const unsent = (msg) => Object.assign(new Error(msg), { unsent: true });
// The writes under way, by client, and the number of the newest read each may have outrun: what was read up to then may
// lack what they saved. References and numbers only.
const underWay = new Map(), outrun = new Map();
function sendWrite(id, action, payload) {
  const done = call(action, { id, ...payload }).then((data) => { outrun.set(id, cardAsk); return whole(data); })
    .catch((e) => { if (lostAnswer(e)) outrun.set(id, cardAsk); throw e; });
  const all = Promise.allSettled([underWay.get(id), done]).then(() => { if (underWay.get(id) === all) underWay.delete(id); });
  underWay.set(id, all);
  return done;
}
const inTime = (p, ms) => Promise.race([p, new Promise((done) => setTimeout(done, ms))]);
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
  const had = again || (twice && { ids: new Set(twice.list(S.card).map((x) => x.id)), sure: !!edit && S.cardSeq > edit.asked, sent: [] });
  let data = null, err = null, msg = okMsg || tr("Saved."), sent = false, earlier = false;
  S.busy = true;
  if (edit) { edit.saving = true; edit.caret = caretNow(); }
  if (edit || !S.edit) S.formError = null;           // the message of a form open beside it stays too
  const beside = edit ? null : caretNow() || caretNow(kitUnsavedState.field);     // where the person was typing in it
  renderDrawer();
  if (beside) putCaret(beside);
  try {
    if (again) {                                     // look first whether it is there after all
      const now = await readFirst(id);
      if (gone()) return;
      const hit = savedAlready(action, now, payload, had);
      if (hit && hit.sure) { data = now; msg = tr("It was already saved."); }
      else {
        if (!open()) throw left();
        if (hit) {
          const both = await askBoth(edit, action, hit.entry);
          if (gone()) return;
          if (!open()) throw left();
          if (both) had.ids.add(hit.entry.id); else { data = now; msg = tr("Nothing was added."); }
        }
        earlier = !data && had.sent.some((p) => { const x = savedAlready(action, now, p, had); return x && x.sure; });
      }
    } else if (edit && edit.opened) {
      Object.assign(edit, { waits: true, clash: false });
      await Promise.all([inTime(edit.reading, 5000), inTime(underWay.get(id), 15000)]);
      edit.waits = false;
      if (gone()) return;
      if (!open()) throw left();
      if (!edit.clash && underWay.has(id)) throw unsent(tr("Not saved yet: the earlier save has not answered. Your text is still here, save again in a moment."));
      if (!edit.clash && S.cardSeq <= (outrun.has(id) ? outrun.get(id) : -1)) {
        const n = ++cardAsk, now = await readFirst(id);
        if (gone()) return;
        if (!open()) throw left();
        S.card = now; S.cardSeq = n; takeFresh(now);
      }
      if (!edit.clash && edit.lost && isStored(edit)) { data = S.card; msg = tr("It was already saved."); }
      if (edit.clash) throw unsent(tr("Not saved yet: the record has changed meanwhile. Check it and save again."));
    }
    if (!data) {
      if (edit && edit.opened) edit.sent = Object.fromEntries(Object.keys(edit.opened).map((k) => [k, copyOf(held(edit, k))]));
      sent = true;
      data = await sendWrite(id, action, payload);
    }
  } catch (e) { err = e; }
  if (edit) edit.saving = false;
  if (edit && sent) edit.lost = !!err && lostAnswer(err);
  if (gone()) return;                                // locked meanwhile: nothing of the client comes back
  const lost = !!err && lostAnswer(err) && !err.unsent;
  const early = earlier && !err ? tr("Your earlier version was saved too.") : "";
  // The client was left meanwhile: the page the person is on stays as it is, and a line says what became of the save.
  if (S.visit !== visit) {
    if (err) toastStay(notSaved(id, err));
    else { toast(action === "merge" ? msg : tr("Saved: {id}.", { id })); refreshBehind(); }
    if (early) toastStay(id + ": " + early);
    if (S.cardId && [id, payload.keep, payload.drop].includes(S.cardId)) refreshCard();    // its page is open again
    return;
  }
  S.busy = false;
  const asking = edit && S.edit === edit ? kitUnsavedAsking() : null;      // "Leave without saving?" is open over the form
  if (err) {
    if (twice && lost && sent) S.unsure[action] = { ...had, sent: had.sent.concat(payload), seq: cardAsk };
    // in its form; Restore on Details, beside its button; anything else in a line that stays
    if (open() || (action === "set_state" && !S.edit && S.cardTab === "cleanup")) Object.assign(S, { formError: err.message, formAt: refusedAt(edit, err), formNew: true, formStill: null });
    else toastStay(notSaved(id, err));
  } else {
    S.card = data; S.cardSeq = ++cardAsk;
    if (twice) delete S.unsure[action];
    // After a merge the card is the kept record: its address changes once the
    // form's history step is gone.
    const newId = data.client.client_id !== id ? data.client.client_id : null;
    if (newId) S.cardId = newId;
    const fixUrl = () => { if (newId) { try { history.replaceState(history.state, "", baseUrl() + "#" + newId); } catch (e) { /* ignore */ } } };
    if (open()) { if (asking) kitConfirmCancel(); popOverlay("edit", fixUrl); S.edit = null; } else { fixUrl(); takeFresh(data); }
    toast(msg);
    if (early) toastStay(early);
    refreshBehind();
  }
  renderDrawer();
  if (err && open()) {
    // its form is not on the tab that is shown, or a question covers it: said in a line as well
    if (asking || !$("#drawer form.editor")) S.formLine = { edit, line: toastStay(notSaved(id, err)) };
    if (asking) asking.then((go) => {                 // Stay: the message is in sight, the cursor goes to what is wrong
      if (go || !open() || !$("#drawer form.editor")) return;
      if (!S.formAt) edit.caret = null;
      renderDrawer();
    });
  }
  const h = $("#drawer-title");
  if (h && !S.edit) h.focus({ preventScroll: true });
  if (S.cardStale) { S.cardStale = false; const reading = refreshCard(); if (S.edit) S.edit.reading = reading; }
}
// Is it on the record after all? Only what is new since the first try (u.ids: what the page knew before it), with the same
// words; a contact also of the same day, kind and hand. An older identical one is never taken for it, nor an active
// colleague's. It is surely this one when what the page knew was read after the form was opened (u.sure: by the server's
// own order, no clock) and it has words or is known to be the person's. Else the person is asked (entry): a login that is
// switched off as a seller goes by a name the page cannot know.
const savedText = (v, max) => String(v || "").trim().slice(0, max);
const isMe = (name) => !blank(name) && [S.session && S.session.name, S.ref && S.ref.my_rep].includes(name);
const isColleague = (name) => !isMe(name) && ((S.ref && S.ref.sales_reps) || []).some((r) => r.label === name && r.active);
const SAVED_ALREADY = {
  add_note: { list: (d) => ((d && d.events) || []).filter((e) => e.action === "note"), by: (x) => x.actor,
    same: (x, p) => savedText(x.note) === savedText(p.note, 1000) },
  contact_add: { list: (d) => (d && d.contacts) || [], by: (x) => x.logged_by,
    same: (x, p) => String(x.contacted_on).slice(0, 10) === p.on && x.channel === p.channel
      && (p.by === "me" ? isMe(x.by) || x.by === x.logged_by : x.by === p.by) && savedText(x.note) === savedText(p.note, 500) },
};
function savedAlready(action, d, p, u) {
  const how = SAVED_ALREADY[action];
  const found = how.list(d).filter((x) => !u.ids.has(x.id) && how.same(x, p) && !isColleague(how.by(x)));
  const mine = found.find((x) => u.sure && (!blank(p.note) || isMe(how.by(x))));
  return mine ? { sure: true, entry: mine } : found.length ? { sure: false, entry: found[0] } : null;
}
// true: save this one as well; false: the one on the record is enough.
async function askBoth(edit, action, x) {
  edit.asks = true;                                  // Back waits for the answer (typing.js, holdBack)
  const yes = await kitConfirm({ title: tr(action === "add_note" ? "The same note is there already. Save yours too?" : "The same contact is there already. Save yours too?"),
    body: action === "add_note" ? tr("{by}, {d}", { by: who(x.actor) || "—", d: fmtDateTime(x.at) })
      : tr("{d} · {how} · {by}", { d: fmtDate(x.contacted_on), how: channelLabel(x.channel), by: who(x.logged_by) || "—" }),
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
const copyOf = (v) => (Array.isArray(v) ? v.slice() : v);
// Newer data came under the open form: a field nobody touched takes the new value, one that was changed keeps what was
// typed, and the form names each with what is on the record now (underNote; edit.clash stops a Save under way, act),
// unless that is what the form holds or the person's own earlier try. How a value is known was said of the one before.
// A form about the record as a whole closes when the record was merged or deleted elsewhere: it has no place any more
// (not while the menu or another form lies over it: its history step is not the last one then).
// True: the form holds something else now.
function takeFresh(d) {
  const e = S.edit;
  if (e && recordClosed(d.client) && ["park", "delete", "lookup", "merge"].includes(e.kind) && S.ov[S.ov.length - 1] === "edit") { kitConfirmCancel(); cancelEdit(); return false; }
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
// then: once the new form is open.
function startEdit(edit, then) {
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
  if (!e || !err.raw || lostAnswer(err)) return null;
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
function formButtons(saveLabel) {
  const out = document.createDocumentFragment(), under = underNote(S.edit);
  if (under) out.append(under);
  out.append(el("div", { class: "form-actions" }, [
    el("button", { class: "btn primary", type: "submit", disabled: S.busy ? true : null,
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

/* ----------------------------------------- Escape, and the focus in a panel */
// Escape closes a form open on the client's page (the page itself is left by Back). Keyboard focus stays inside a
// phone's panel while one is open.
document.addEventListener("keydown", (e) => {
  if (document.querySelector("#kit-menu") || kitDlgOpen()) return;   // the kit's menu or a question is open over it: its keys are its own
  if (e.key === "Escape" && S.navOpen) { e.preventDefault(); closeNav(); return; }
  if (e.key === "Escape" && S.cardId && S.edit && !S.busy) { e.preventDefault(); closeEditAsk(); return; }
  if (e.key !== "Tab" || !S.cardId) return;
  const d = $("#drawer .sheet");
  if (!d) return;
  const focusables = [...d.querySelectorAll("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
    .filter((n) => !n.disabled && n.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0], last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (!d.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
});

/* -------------------------------------------------------------------- gate */
// Only when locked: this function runs on every redraw, and the home page must not be handed an open page. The tool has
// no passcode of its own: signing in is the home page's job (ui/hub.js).
function renderGate() { if (S.locked) kitHubGate(TOOL_ID); }
function lockDown() {
  ++listSeq; S.loading = false; // invalidate reads issued before this lock
  ++insSeq; S.insLoading = false;
  const stay = $("#toast-stay");
  if (stay) { stay.remove(); toastPlace(); }
  if (S.add) closeAddClient(true);
  if (S.exp) { S.exp.busy = false; closeExport(true); }      // a file being made is not saved after it (export.js)
  S.session = null;
  store(SESSION_KEY, "");
  pref(IDLE_KEY, null);
  S.locked = true;
  S.ref = null; S.stats = null; S.rows = skeleton(); S.total = 0;
  S.ins = null; S.insError = null; ckForget();
  S.recentRows = null;
  kitMenuClose();
  if (S.navOpen) closeNav(true);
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

/* -------------------------------------------------------------------- init */
function renderAll() {
  if (S.add) renderAddClient();                    // the add form follows the language
  if (S.exp) renderExport();                       // and so does the download dialog
  const app = $("#app");
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  app.innerHTML = "";
  app.className = S.locked ? "gated" : "";
  if (S.locked || !kitDlgOpen()) app.setAttribute("aria-hidden", S.locked ? "true" : "false");   // an open kit dialog keeps it hidden
  const phone = isPhone();
  // The kit's bar on every size; under it the views as tabs, except on a phone, where they live in the menus.
  const header = (extra) => el("div", { class: "top" }, [renderHeader(), phone ? null : renderViews(), ...(extra || [])]);
  if (S.view === "insights" && !S.locked) {
    app.append(header(), el("main", {}, [el("div", { class: "ins", id: "ins-host" })]));
    renderInsights();
    if (!S.ins && !S.insLoading) loadInsights();
  } else if (S.view === "cockpit" && !S.locked) {
    app.append(header(), el("main", {}, [el("div", { class: "ins ck", id: "cockpit-host" })]));
    renderCockpit();
    if (!S.ck) loadCockpit();
  } else if (phone) {
    app.append(
      header(),
      el("main", {}, [
        renderToolbar(),
        el("div", { class: "quick", id: "quick-host" }),
        el("div", { class: "counts", id: "counts-host" }),
        el("div", { class: "list-wrap", id: "list-host" }),
      ]),
    );
    renderQuick();
    renderCounts();
    renderListHost();
  } else if (isTouch()) {
    // iPad: the counts scroll with the page, so the pinned header stays small.
    app.append(
      header(),
      el("main", {}, [el("div", { class: "scoreboard in-main", id: "scoreboard" }), el("div", { class: "progress", id: "progress" }), renderToolbar(),
        el("div", { class: "quick", id: "quick-host" }), el("div", { class: "list-wrap", id: "list-host" })]),
    );
    renderScoreboard();
    renderProgress();
    renderQuick();
    renderPills();
    renderListHost();
    syncSticky();
  } else {
    app.append(
      header([el("div", { class: "scoreboard", id: "scoreboard" })]),
      el("main", {}, [el("div", { class: "progress", id: "progress" }), renderToolbar(),
        el("div", { class: "quick", id: "quick-host" }), el("div", { class: "list-wrap", id: "list-host" })]),
    );
    renderScoreboard();
    renderProgress();
    renderQuick();
    renderPills();
    renderListHost();
    syncSticky();
  }
  if (S.navOpen) renderNav();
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
(async function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  S.cameBack = kitBackReturned();   // Back from a page of another tool that a client's page opened (openFromHash)
  document.documentElement.lang = LANG;
  kitUnsaved(typingDirty);                          // ui/unsaved.js: the browser warns on close; every way out asks
  S.view = viewFromUrl();
  restoreSession();
  // A phone or iPad left unused past the idle lock goes back to the home page's sign-in,
  // even if the page was closed in between.
  if (S.session && idleExpiredOnOpen()) { S.session = null; store(SESSION_KEY, ""); pref(IDLE_KEY, null); }
  if (S.session) {
    S.booting = true;
    try { await loadAll(); S.locked = false; }
    catch (e) {
      // Refused: sign in again. No connection: keep the session and try again when it is back.
      if (e.status || !S.offline) { S.session = null; store(SESSION_KEY, ""); }
    }
    S.booting = false;
  }
  if (S.locked) S.rows = skeleton();
  renderAll();
  renderNet();
  if (!S.locked) activeNow();
  openFromHash();
  noteHere();
})();
