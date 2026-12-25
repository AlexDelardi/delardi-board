/* Delardi Access — data.js
   The requests to access-api, and what is read from it: the snapshot (people, rights, history: People, the card and Rights are
   drawn from it), the devices, the notices, the logins. Each has a slot in S:
     { data, of (what it was asked with), at (when it was read), busy (the person sees it being read), err (why the last one did not come), run }
   A slot is read when its screen is entered, when one comes back to the page and by "Refresh" (loadFor). The old answer stays until
   the new one is there, and when none comes it stays too, with the reason and its time. */
/* --------------------------------------------------------------------- api */
// 20 s; window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}

const NO_ANSWER = "The server did not answer. Try again.";
// A yes that is the service's own. Any other 200 (the sign-in page of a public Wi-Fi, an empty body) counts as no answer:
// nothing is drawn from it. A new passcode is looked at where it is asked for (codes.js).
const isPerson = (p) => !!p && typeof p.person_id === "string" && !!p.rights;
const isCount = (n) => n !== null && n !== undefined && Number.isFinite(Number(n));
const ITS_OWN = {
  snapshot: (d) => !!d.me && Array.isArray(d.people) && Array.isArray(d.rights),
  set_right: isPerson, save_person: (d) => isPerson(d.person), switch_off: (d) => isPerson(d.person), tasks_of: (d) => isCount(d.owns) && isCount(d.helps),
  show_passcode: (d) => typeof d.passcode === "string" && !!d.passcode,
  history: (d) => Array.isArray(d.rows) && isCount(d.total),
  devices: Array.isArray, this_device: (d) => d.id === null || isCount(d.id), device_rename: (d) => d.ok === true, device_forget: (d) => d.ok === true,
  notices: (d) => Array.isArray(d.rows), notices_read: (d) => isCount(d.changed), logins: (d) => Array.isArray(d.people),
};
/* One's own new passcode ends the session it was asked in. Whatever is asked after that is refused (401), a refusal locks the page, and
   the box with the passcode would go before anybody noted it. So from the moment it is sent (ownNewStart) nothing else is sent, and a
   refusal of something sent before does not lock: it all waits until it is known that the session still stands (ownNewEnd: the
   new passcode was refused, or its box was closed), or for ever when the page is locked. */
let ownNew = null;                 // { over: the promise they wait for, end }
function ownNewStart() { let end; const over = new Promise((done) => { end = done; }); ownNew = { over, end }; ownTouched(); }
function ownNewEnd() { const was = ownNew; ownNew = null; if (was) was.end(); }
const ownWait = async (action) => { while (ownNew && action !== "new_passcode") await ownNew.over; };
async function api(action, body) {
  await ownWait(action);
  const payload = Object.assign({ action }, body || {});
  if (S.token) payload.token = S.token;
  // A request that hangs is cut after 20 s (window.__API_TIMEOUT_MS: test-only override),
  // so a busy panel can always be released.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), apiLimit());
  const fault = (status, message, raw) => Object.assign(new Error(message), { status, raw: raw || "" });   // raw: the server's sentence as sent, before any translation
  let res, data = {};
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctl.signal });
    // the timer stays on while the body is read
    try { data = (await res.json()) || {}; } catch (e) { if (ctl.signal.aborted) throw e; /* empty body, or no JSON */ }
  } catch (e) {
    throw fault(0, tr(ctl.signal.aborted ? NO_ANSWER : "No connection. Check the Wi-Fi and try again."));
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // A lost session locks the page, and so does lost access (403): a right taken away mid-session must not leave the
    // people already loaded, or an open panel, readable behind an error message.
    if (res.status === 401 || res.status === 403) { await ownWait(action); lockDown(); }
    throw fault(res.status, data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }), data.error);
  }
  if (ITS_OWN[action] && !ITS_OWN[action](data)) throw fault(0, tr(NO_ANSWER));
  return data;
}

/* ----------------------------------------------------------- what is read */
const slot = (more) => Object.assign({ data: null, of: "", at: 0, busy: false, err: null, run: null }, more);
const emptySlots = () => ({ snap: slot(), devices: slot({ editing: null, typed: "" }), notices: slot({ kind: "", limit: NOTICE_PAGE }), logins: slot({ days: 30 }) });
const READS = {
  snap: { action: "snapshot", screens: ["people", "rights"], ask: () => ({}) },
  devices: { action: "devices", screens: ["devices"], ask: () => ({}) },
  notices: { action: "notices", screens: ["notices"], ask: () => ({ kind: S.notices.kind || null }), read: readNoticePages },
  logins: { action: "logins", screens: ["logins"], ask: () => ({ days: S.logins.days }) },
};
const kindOf = (screen) => Object.keys(READS).find((k) => READS[k].screens.includes(screen));
// The choice has changed since (another period, another kind): what stands there is still the answer to the one before.
const isOld = (kind) => !!S[kind].data && S[kind].of !== JSON.stringify(READS[kind].ask());
/* Reads now. → true; false when a later reading, a lock or another session has taken its place; throws when nothing came.
   What was read before the last change was answered (changes, saving.js) may be older than that answer: it is asked for again. */
async function readNow(kind) {
  const st = S[kind], token = S.token, run = st.run = {}, over = () => gone(token) || S[kind] !== st || st.run !== run;
  let d, n, ask;
  try {
    do {
      n = changes; ask = READS[kind].ask();
      d = await (READS[kind].read ? READS[kind].read(ask) : api(READS[kind].action, ask));      // notices.js: as many pages as stand there
      if (over()) return false;
    } while (n !== changes);
  } catch (e) {
    if (over()) return false;
    st.busy = false; st.err = e.message;
    throw e;
  }
  Object.assign(st, { data: d, of: JSON.stringify(ask), at: Date.now(), busy: false, err: null });
  if (kind === "snap") panelFollow();              // card.js: the open card follows, what is typed in it stays
  await settle(kind);                              // saving.js: what was not known is known now
  return true;
}
// quiet: after a change, not asked for by the person: nothing is said about it, not even that it failed.
async function load(kind, quiet) {
  const st = S[kind], token = S.token, err = st.err, unasked = quiet && !st.busy;      // busy: it takes the place of one that was asked for
  if (!quiet) { st.busy = true; st.err = null; redrawFor(kind); }
  await queue;                                     // read after what is being saved, or the list would show it as it was
  if (gone(token) || S[kind] !== st) return;
  try { await readNow(kind); } catch (e) { if (unasked) st.err = err; }
  if (!gone(token)) redrawFor(kind);
}
const redrawFor = (kind) => { if (READS[kind].screens.includes(route().name) || !S.doc) renderAll(); };
// Entering a screen, coming back to the page, "Refresh". While one's own new passcode is issued or on show nothing is asked: its session is over.
function askAgain() {
  if (S.locked || ownNew) return;
  load(S.doc ? kindOf(route().name) : "snap");
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.snap.data) askAgain(); });

/* ---------------------------------------------------------------- the data
   One snapshot holds people, rights and history. A change answers with the person as they now stand, who is put back
   into the snapshot; the history is re-read after a change so the list under the rights stays true. */
const me = () => (S.doc && S.doc.me) || {};
const allPeople = () => (S.doc && S.doc.people) || [];
const personById = (id) => allPeople().find((p) => p.person_id === id) || null;
const activePeople = () => allPeople().filter((p) => p.active && !p.test);
const rightKeys = () => GROUPS.flatMap(([, rs]) => rs.map(([k]) => k)).filter((k) => !S.doc || S.doc.rights.includes(k));
const isMe = (p) => p && p.person_id === me().person_id;
// Who may take a person's open tasks: active people with a Tasks right on either ribbon, not the person themself, in
// the order of the People list (the database checks the same; test logins are not offered).
const usesTasks = (p) => !!(p.rights && (p.rights.can_use_floor_tasks || p.rights.can_use_backoffice_tasks));
const takersFor = (p) => activePeople().filter((x) => x.person_id !== p.person_id && usesTasks(x));
// How many rights; "?" while one of them is not known (rights.js): no number is claimed then.
const rightsOn = (p) => (rightKeys().some((k) => rightUnsure(p, k)) ? "?" : rightKeys().filter((k) => p.rights[k]).length);
function putPerson(p) {
  if (!S.doc || !p) return;
  const i = S.doc.people.findIndex((x) => x.person_id === p.person_id);
  if (i >= 0) S.doc.people[i] = p; else S.doc.people.push(p);
}
// True when the page was locked, or signed in afresh, since the token was read: an answer to a request sent before that
// belongs to a session that is over.
const gone = (tok) => S.locked || S.token !== tok;
