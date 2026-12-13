// Delardi UI kit: the way back to another tool (kitBackLink, kitBackHere, kitBackLabel, kitBackGo, kitBackState).
// No dependencies; asks through ui/unsaved.js (kitUnsavedAsk) when it is in the page. Inlined after unsaved.js and
// before shell.js. Functions only: nothing runs at load.
// A link from one tool's page to another tool's page opens in the same tab (the tools also run as a home-screen app,
// with no browser Back and no tabs). The page it opens offers the way back: its own Back button says "Back to client"
// (to piece, to model, to ticket, to task) and steps back in the history, so the page left comes back as it was.
// How: the click writes a mark into the tab's sessionStorage (where to, where from, and how long the history can be
//   there at most). The page that opens reads it once, at its start (kitBackHere), and when the address, the history
//   length (no longer than the mark says: a click made after a "Back to …" replaces the steps ahead, so the history
//   does not grow, and a browser at its 50 steps stops counting), the page it came from (when the browser names it)
//   and the kind of opening (a new page, not a reload and not Back / Forward) all fit, writes
//   { kitBack: { from, thing, steps } } into its own history entry. From then on only the entry is read: a refresh of that entry keeps it (the page before it is
//   still the one left), a step further inside the tool is a new entry without it (the tool's normal Back), a direct
//   link, a bookmark or a typed address has neither mark nor entry. A mark that does not fit is thrown away.
// kitBackLink(a, { from, thing, lang, before }) → a: `a` is a link to another tool. A plain click asks the unsaved
//   question (kitUnsavedAsk), then before(href) when given (true / false or a Promise; false stays), writes the mark
//   and follows the link. A modified click and a link with a target are left to the browser, with no mark.
//   from: the tool's id; thing: 'client' | 'piece' | 'model' | 'ticket' | 'task' (anything else: plain "Back").
//   keep() (optional): what the page shows that its address does not say (the open tab, the open task), as plain
//   data; it is put aside in the tab for the return.
// kitBackReturned() → what keep() gave, once, when this page was opened again by Back (or Forward) at the address it
//   was left at; null on any other opening (a link, a refresh, a typed address), and what was put aside is dropped.
// kitBackHere() → { from, thing, steps } | null: the way back of the history entry the page is on. A tool calls it
//   first thing at its start, before it changes its address, and again whenever it draws its Back button.
// kitBackLabel(lang, b) → 'Back to client' / «Назад к клиенту» … for b (default: kitBackHere()); no arrow.
// kitBackGo(lang) → Promise<boolean>: the unsaved question, then `steps` back in the history; false when there is no
//   way back (the tool then does its normal Back) or the person stays.
// kitBackState(state, b, add) → a history state: `state` with b carried `add` steps further, for a tool that pushes
//   steps of its own over the entry it was opened on (the CRM's client page, the kit's unsaved guard); `state`
//   itself when b is null.
// The sign-in (ui/hub.js: kitHubHome) calls kitBackKeep() before the page leaves for the home page: the entry is
// replaced there and again on the return, so the way back is written into the mark once more and read back by the
// returning page (same address, same history length, within 30 minutes). A Lock the person pressed carries no place,
// and no way back.
const KIT_BACK_KEY = 'delardi_back';
const KIT_BACK_LEFT = 'delardi_back_left';
const KIT_BACK_MAX_AGE = 10 * 60 * 1000;   // a mark from a click: the page it names opens at once, or after a sign-in
const KIT_BACK_KEPT_AGE = 30 * 60 * 1000;  // a mark kept over the sign-in: the person signs in again, or it is forgotten
const KIT_BACK_THINGS = ['client', 'piece', 'model', 'ticket', 'task'];
const KIT_BACK_TEXT = {
  en: { client: 'Back to client', piece: 'Back to piece', model: 'Back to model', ticket: 'Back to ticket', task: 'Back to task', back: 'Back' },
  ru: { client: 'Назад к клиенту', piece: 'Назад к изделию', model: 'Назад к модели', ticket: 'Назад к чеку', task: 'Назад к задаче', back: 'Назад' }
};
let kitBackRead = false;

// Only a well-formed way back counts: the mark and the history entry both come from the browser's storage.
function kitBackValid(b) {
  if (!b || typeof b !== 'object') return null;
  if (typeof b.from !== 'string' || !/^[a-z]{2,20}$/.test(b.from)) return null;
  const steps = b.steps === undefined ? 1 : b.steps;
  if (typeof steps !== 'number' || steps !== Math.floor(steps) || steps < 1 || steps > 40) return null;
  return { from: b.from, thing: KIT_BACK_THINGS.indexOf(b.thing) >= 0 ? b.thing : 'back', steps: steps };
}
function kitBackStore(v, key) {
  const k = key || KIT_BACK_KEY;
  try {
    if (v === undefined) return JSON.parse(sessionStorage.getItem(k) || 'null');
    if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v));
  } catch (e) { /* no storage, or not JSON: no mark */ }
  return null;
}
// How this page was opened: 'navigate' (a link, a typed address, a replace), 'reload' or 'back_forward'.
function kitBackOpening() {
  try {
    const n = performance.getEntriesByType('navigation')[0];
    return n && typeof n.type === 'string' ? n.type : 'navigate';
  } catch (e) { return 'navigate'; }
}
// An address without its #part, as document.referrer gives it.
const kitBackNoHash = u => String(u).split('#')[0];
// The mark, read once per page: it fits when it names this address, the page was opened anew, and it is fresh.
// A mark from a click: the history is no longer than the mark says (one step more than the page left; the same, or
// shorter, when the click replaced steps ahead of it, as after a "Back to …", or when the browser has stopped
// counting at its 50), and the page before is the one that wrote it, whenever the browser says which it was.
// A mark kept over the sign-in: the same history length (both steps were replacements).
function kitBackAdopt() {
  if (kitBackRead) return;
  kitBackRead = true;
  const m = kitBackStore();
  if (m === null) return;
  kitBackStore(null);
  const b = kitBackValid(m);
  if (!b || typeof m.to !== 'string' || typeof m.len !== 'number') return;
  if (m.to !== location.href || b.steps >= history.length) return;
  if (m.kept ? history.length !== m.len : history.length > m.len) return;
  if (kitBackOpening() !== 'navigate') return;
  if (!(typeof m.at === 'number' && Math.abs(Date.now() - m.at) < (m.kept ? KIT_BACK_KEPT_AGE : KIT_BACK_MAX_AGE))) return;
  if (!m.kept && m.ref !== undefined) {
    let ref = '';
    try { ref = typeof document !== 'undefined' && typeof document.referrer === 'string' ? document.referrer : ''; } catch (e) { ref = ''; }
    if (typeof m.ref !== 'string' || (ref && kitBackNoHash(ref) !== kitBackNoHash(m.ref))) return;
  }
  if (kitBackValid(history.state && history.state.kitBack)) return;
  try { history.replaceState(kitBackState(history.state, b, 0), '', location.href); } catch (e) { /* no way back */ }
}
function kitBackHere() {
  kitBackAdopt();
  let s = null;
  try { s = history.state; } catch (e) { return null; }
  const b = kitBackValid(s && typeof s === 'object' ? s.kitBack : null);
  return b && history.length > b.steps ? b : null;
}
function kitBackState(state, b, add) {
  const v = kitBackValid(b);
  if (!v) return state;
  const steps = v.steps + (typeof add === 'number' ? add : 0);
  if (!kitBackValid({ from: v.from, steps: steps })) return state;
  return Object.assign({}, state && typeof state === 'object' ? state : null, { kitBack: { from: v.from, thing: v.thing, steps: steps } });
}
function kitBackLabel(lang, b) {
  const t = KIT_BACK_TEXT[lang === 'ru' ? 'ru' : 'en'];
  const v = b === undefined ? kitBackHere() : kitBackValid(b);
  return (v && t[v.thing]) || t.back;
}
function kitBackGo(lang) {
  const b = kitBackHere();
  if (!b) return Promise.resolve(false);
  const ask = typeof kitUnsavedAsk === 'function' ? kitUnsavedAsk(lang) : Promise.resolve(true);
  return ask.then(ok => {
    if (!ok) return false;
    const now = kitBackHere();
    if (!now) return false;
    if (typeof kitUnsavedLeaving === 'function') kitUnsavedLeaving();
    try { history.go(-now.steps); } catch (e) { return false; }
    return true;
  });
}
// The mark of a click: the page at `to` will be at most one step further than this one, and this page the one before it.
function kitBackMark(from, thing, to) {
  const b = kitBackValid({ from: from, thing: thing, steps: 1 });
  if (!b || typeof to !== 'string') return;
  kitBackStore({ from: b.from, thing: b.thing, steps: 1, to: to, len: history.length + 1, at: Date.now(), ref: location.href });
}
// Before the sign-in takes the page away (ui/hub.js): the way back of this entry, for the page that returns to it.
function kitBackKeep() {
  let b = null;
  try { b = kitBackValid(history.state && history.state.kitBack); } catch (e) { b = null; }
  if (!b) return;
  if (typeof kitHubNoPlaceOn !== 'undefined' && kitHubNoPlaceOn) return;
  kitBackStore({ from: b.from, thing: b.thing, steps: b.steps, to: location.href, len: history.length, kept: 1, at: Date.now() });
}
function kitBackReturned() {
  const l = kitBackStore(undefined, KIT_BACK_LEFT);
  if (l === null) return null;
  // what another page put aside is that page's: the page a link opened boots first and must leave it (Codex, PR 94)
  if (l && typeof l === 'object' && typeof l.href === 'string' && l.href !== location.href) return null;
  kitBackStore(null, KIT_BACK_LEFT);
  if (!l || typeof l !== 'object' || kitBackOpening() !== 'back_forward') return null;
  return l.keep === undefined ? null : l.keep;
}
function kitBackLink(a, opts) {
  const o = opts || {};
  let going = false;
  a.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = a.getAttribute('target');
    if (target && target !== '_self') return;
    e.preventDefault();
    if (going) return;
    const to = a.href;
    const lang = (typeof o.lang === 'function' ? o.lang() : o.lang) === 'ru' ? 'ru' : 'en';
    const open = typeof kitUnsavedAsking === 'function' ? kitUnsavedAsking() : null;
    const ask = typeof kitUnsavedAsk === 'function' ? kitUnsavedAsk(lang) : Promise.resolve(true);
    if (open && ask === open) return;
    going = true;
    ask.then(ok => {
      if (!ok) return false;
      if (typeof o.before !== 'function') return true;
      return Promise.resolve(o.before(to)).then(yes => {
        if (!yes && typeof kitUnsavedStayed === 'function') kitUnsavedStayed();
        return !!yes;
      });
    }).then(yes => {
      going = false;
      if (!yes) return;
      if (typeof kitUnsavedLeaving === 'function') kitUnsavedLeaving();
      kitBackMark(o.from, o.thing, to);
      if (typeof o.keep === 'function') {
        let keep = null;
        try { keep = o.keep(); } catch (e) { keep = null; }
        if (keep !== null && keep !== undefined) kitBackStore({ href: location.href, keep: keep }, KIT_BACK_LEFT);
      }
      location.assign(to);
    }, () => { going = false; });
  });
  return a;
}
