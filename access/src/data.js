/* Delardi Access — data.js
   The requests to access-api, and the one snapshot (people, rights, history) that People, the card and Rights are drawn from. */
/* --------------------------------------------------------------------- api */
// 20 s; window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}

async function api(action, body) {
  const payload = Object.assign({ action }, body || {});
  if (S.token) payload.token = S.token;
  // A request that hangs is cut after 20 s (window.__API_TIMEOUT_MS: test-only override),
  // so a busy panel can always be released.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), apiLimit());
  let res, data = {};
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctl.signal });
    // the timer stays on while the body is read
    try { data = await res.json(); } catch (e) { if (ctl.signal.aborted) throw e; /* empty body */ }
  } catch (e) {
    const err = new Error(ctl.signal.aborted ? tr("The server did not answer. Try again.") : tr("No connection. Check the Wi-Fi and try again."));
    err.status = 0;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // A lost session locks the page, and so does lost access (403): a right taken away mid-session must not leave the
    // people already loaded, or an open panel, readable behind an error message.
    if (res.status === 401 || res.status === 403) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error || "";            // the server's sentence as sent, before any translation
    throw err;
  }
  return data;
}

/* ---------------------------------------------------------------- the data
   One snapshot holds people, rights and history. A change answers with the person as they now stand, who is put back
   into the snapshot; the history is re-read after a change so the list under the matrix stays true. */
const me = () => (S.doc && S.doc.me) || {};
const allPeople = () => (S.doc && S.doc.people) || [];
const activePeople = () => allPeople().filter((p) => p.active && !p.test);
const offPeople = () => allPeople().filter((p) => !p.active || p.test);
const rightKeys = () => GROUPS.flatMap(([, rs]) => rs.map(([k]) => k)).filter((k) => !S.doc || S.doc.rights.includes(k));
const isMe = (p) => p && p.person_id === me().person_id;
// Who may take a person's open tasks: active people with a Tasks right on either ribbon, not the person themself, in
// the order of the People list (the database checks the same; test logins are not offered).
const usesTasks = (p) => !!(p.rights && (p.rights.can_use_floor_tasks || p.rights.can_use_backoffice_tasks));
const takersFor = (p) => activePeople().filter((x) => x.person_id !== p.person_id && usesTasks(x));
const rightsOn = (p) => rightKeys().filter((k) => p.rights[k]).length;

let loadSeq = 0;
async function loadDoc(quiet) {
  const seq = ++loadSeq;
  if (!quiet) { S.err = null; renderAll(); }
  try {
    const d = await api("snapshot");
    if (seq !== loadSeq || S.locked) return;
    S.doc = d; S.err = null;
  } catch (e) {
    if (seq !== loadSeq || S.locked) return;
    if (!quiet) S.err = e.message;
  }
  // an open panel is not redrawn (a passcode may be on show in it); it only keeps its person current
  if (S.panel && S.panel.person) { const p = allPeople().find((x) => x.person_id === S.panel.person.person_id); if (p) S.panel.person = p; }
  renderAll();
}
function putPerson(p) {
  if (!S.doc || !p) return;
  const i = S.doc.people.findIndex((x) => x.person_id === p.person_id);
  if (i >= 0) S.doc.people[i] = p; else S.doc.people.push(p);
}
// True when the page was locked, or signed in afresh, since the token was read: an answer to a request sent before that
// belongs to a session that is over.
const gone = (tok) => S.locked || S.token !== tok;
