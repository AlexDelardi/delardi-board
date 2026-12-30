/* Delardi Labels — data.js
   The state, and the requests to labels-api: the start (who asks, the counts, the brands, the arrivals), the list of pieces a
   filter leaves, and what is chosen out of it. */
/* -------------------------------------------------------------------- state */
// The layout kept on this device, when it is still one of LAYOUTS (tagdraw.js); else the first.
function layoutKept() {
  try { const v = localStorage.getItem(LAYOUT_KEY); if (LAYOUTS.some((l) => l.id === v)) return v; } catch (e) { /* storage blocked */ }
  return LAYOUTS[0].id;
}
const noFilter = () => ({ which: "no_tag", brand: "", arrival: "", q: "" });
const S = {
  token: null, name: null, expires_at: null,
  locked: true,
  start: null, err: null,            // what the page opens with: me, counts, brands, arrivals; why it did not come
  filter: noFilter(),                // which: no_tag, price_changed or all; brand; arrival: its key (brand|date); q: the search as it is typed
  list: null, listErr: null,         // { total, pieces }: what the filter leaves, 500 pieces at most; why it did not come
  loading: false,                    // a list is on its way
  chosen: new Map(),                 // piece_id → the piece as it was last read: what is ticked, whatever the filter shows now
  layout: layoutKept(),              // the id of one of LAYOUTS
};
let startSeq = 0, listSeq = 0;       // the newest request of each kind: an answer to an older one is dropped
let qTimer = null;                   // the search waits 300 ms after the last key (list.js searchSoon)
// A lock leaves nothing of the pieces: not the pieces, not what was chosen or typed, not a tag on screen or for the paper,
// no open question, and an answer still on its way is not taken. (lockDown() first keeps the number of tags of a print
// whose question was still open, and only that number: printing.js keepUnconfirmed.)
function forget() {
  dropPreview();                                   // printing.js: the preview, what waits for the paper, the question after a print
  startSeq++; listSeq++;
  clearTimeout(qTimer); qTimer = null;
  S.start = null; S.err = null; S.list = null; S.listErr = null; S.loading = false;
  S.chosen.clear();
  S.filter = noFilter();
}

/* --------------------------------------------------------------------- api */
// 20 s; window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}
// What a request can fail with: status (0: no answer), message in English, say() in the page's language as it is by then.
const fault = (status, en, vars) => Object.assign(new Error(en), { status, say: () => tr(en, vars) });
const NO_ANSWER = "The server did not answer. Try again.";
const NO_LINK = "No connection. Check the Wi-Fi and try again.";
// A yes that is the service's own. Any other 200 (the sign-in page of a public Wi-Fi, an empty body) counts as no answer.
const lists = (d, ...keys) => keys.every((k) => Array.isArray(d[k]));
const ITS_OWN = {
  start: (d) => !!d.me && typeof d.me === "object" && !!d.counts && typeof d.counts === "object" && lists(d, "brands", "arrivals"),
  list: (d) => Number.isInteger(d.total) && lists(d, "pieces"),
  record: (d) => Number.isInteger(d.recorded) && lists(d, "pieces"),
};
async function api(action, body) {
  const payload = Object.assign({ action }, body || {});
  if (S.token) payload.token = S.token;
  // A request that hangs is cut after 20 s (window.__API_TIMEOUT_MS: test-only override).
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), apiLimit());
  let res, data = {};
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctl.signal });
    // the timer stays on while the body is read
    try { data = (await res.json()) || {}; } catch (e) { if (ctl.signal.aborted) throw e; /* empty body, or no JSON */ }
  } catch (e) {
    throw fault(0, ctl.signal.aborted ? NO_ANSWER : NO_LINK);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // A lost session locks the page, and so does lost access (403): "Print tags" taken away mid-session must not leave
    // the pieces already loaded readable behind an error message.
    if (res.status === 401 || res.status === 403) lockDown();
    const what = /^Unknown action: (.*)$/.exec(data.error || "");
    throw what ? fault(res.status, "Unknown action: {a}", { a: what[1] }) : data.error ? fault(res.status, data.error) : fault(res.status, "Request failed ({n})", { n: res.status });
  }
  if (!ITS_OWN[action] || !ITS_OWN[action](data)) throw fault(0, NO_ANSWER);
  return data;
}

/* --------------------------------------------------------------- the start
   Asked when the page opens, and again whenever the counts may have changed. The first one that comes brings the list
   after it; one that fails later changes nothing on the screen. */
async function loadStart() {
  const seq = ++startSeq, first = !S.start;
  S.err = null;
  if (first) renderAll();                          // "Loading…"
  try {
    const d = await api("start");
    if (seq !== startSeq) return;                  // locked, or asked again since
    S.start = d;
    if (d.me.name) S.name = d.me.name;
  } catch (e) {
    if (seq !== startSeq) return;
    if (first) S.err = e;
  }
  renderAll();
  if (first && S.start) { sayUnconfirmed(); await loadList(); }      // printing.js: a print that a lock cut off before it was confirmed
}

/* ---------------------------------------------------------------- the list */
// The search as it is sent. A tag code is 12 digits however they are spaced (typed in groups, copied from a sheet with
// no-break, narrow or figure spaces: \s holds all of them, U+00A0, U+202F and U+2007 are named for the reader): the
// digits alone are sent, because the database knows the plain space only. Anything else goes without the blanks at its ends.
function sentQ(typed) {
  const text = String(typed || ""), bare = text.replace(/[\s\u00a0\u202f\u2007]/g, "");
  return /^[0-9]{12}$/.test(bare) ? bare : text.trim().slice(0, 80);
}
// The filter as the service takes it: which always, the others only when they are set. Never null, never an empty text.
function filterSent() {
  const f = S.filter, out = { which: f.which }, q = sentQ(f.q);
  if (f.brand) out.brand = f.brand;
  if (f.arrival) out.arrival = f.arrival;
  if (q) out.q = q;
  return out;
}
// Asks for the pieces the filter leaves. A search that still waits goes with it. Of two answers the one to the newer
// request counts, whichever comes first. A chosen piece that comes again is kept as it now stands.
async function loadList() {
  clearTimeout(qTimer); qTimer = null;
  const seq = ++listSeq, stays = !!S.list && !S.listErr;
  S.loading = true; S.listErr = null;
  if (stays) drawBusy(); else drawList();          // list.js: the pieces of before stay until the answer, dimmed and not to be ticked; "Loading…" where there are none
  try {
    const d = await api("list", { filter: filterSent() });
    if (seq !== listSeq) return;
    S.list = d;
    for (const p of d.pieces) if (S.chosen.has(p.piece_id)) S.chosen.set(p.piece_id, p);
  } catch (e) {
    if (seq !== listSeq) return;
    S.list = null; S.listErr = e;
  }
  S.loading = false;
  drawList();
}

// The pieces of these ids (500 at most) as they stand now, whatever the filter shows: a Map from the id. One that is not in
// it is not in store any more. It changes nothing on the screen; it throws when they could not be read.
async function readPieces(ids) {
  const d = await api("list", { filter: { pieces: ids } });
  return new Map(d.pieces.map((p) => [p.piece_id, p]));
}

/* ------------------------------------------------------------- what is chosen */
// The order of the list (lbl_list): brand, the newest arrival first and no date last, article, serial, code.
const asc = (a, b) => (a === b ? 0 : blank(a) ? 1 : blank(b) ? -1 : a < b ? -1 : 1);
const newest = (a, b) => (a === b ? 0 : blank(a) ? 1 : blank(b) ? -1 : a < b ? 1 : -1);
const inOrder = (a, b) => asc(a.brand, b.brand) || newest(a.arrived, b.arrived) || asc(a.article, b.article) || asc(a.serial, b.serial) || asc(a.tag_code, b.tag_code);
// What was read of these pieces (readPieces) is what is chosen of them from now on; one no longer in store loses its tick.
function chosenNow(ids, now) {
  for (const id of ids) {
    if (!S.chosen.has(id)) continue;
    if (now.has(id)) S.chosen.set(id, now.get(id)); else S.chosen.delete(id);
  }
}
// The chosen pieces in that order, whatever was ticked first.
function chosenList() { return [...S.chosen.values()].sort(inOrder); }
function setLayout(id) {
  if (!LAYOUTS.some((l) => l.id === id)) return;
  S.layout = id;
  try { localStorage.setItem(LAYOUT_KEY, id); } catch (e) { /* storage blocked: for this visit only */ }
  drawLayout();
}
