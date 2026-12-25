/* Delardi Task tracker — data.js
   The requests to tasks-api, and the one snapshot everything on the screens is drawn from. */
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
    // tasks already loaded, or an open panel, readable behind an error message.
    if (res.status === 401 || res.status === 403) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error || "";            // the server's sentence as sent, before any translation
    throw err;
  }
  return data;
}

/* --------------------------------------------------------------- the tasks
   One snapshot holds everything the lists show. A change answers with the task as it now stands, which is put
   back into the snapshot; the lists are then redrawn from it. */
const me = () => (S.doc && S.doc.me) || {};
const scopesOf = (ribbon) => ((S.doc && S.doc.scopes) || []).filter((s) => s.ribbon === ribbon);
const scopeName = (id) => { const s = ((S.doc && S.doc.scopes) || []).find((x) => x.scope_id === id); return s ? (LANG === "ru" ? s.name_ru : s.name_en) : ""; };
const peopleOf = (ribbon) => ((S.doc && S.doc.people) || []).filter((p) => p[ribbon]).map((p) => p.name);
const ribbons = () => ["floor", "backoffice"].filter((r) => me()[r]);
const RIBBON_NAME = { floor: "Shop floor", backoffice: "Backoffice" };
const STATUSES = [["todo", "To do"], ["in_progress", "In progress"], ["waiting", "Waiting"], ["done", "Done"]];
const statusName = (s) => tr((STATUSES.find((x) => x[0] === s) || ["", s])[1]);
const tasksHere = () => ((S.doc && S.doc.tasks) || []).filter((t) => t.ribbon === S.ribbon);

let loadSeq = 0;
async function loadTasks() {
  const seq = ++loadSeq;
  S.err = null;
  renderAll();
  try {
    const d = await api("snapshot");
    if (seq !== loadSeq || S.locked) return;
    S.doc = d;
    const saved = sstore(RIBBON_KEY);
    S.ribbon = ribbons().includes(saved) ? saved : ribbons()[0] || null;
  } catch (e) {
    if (seq !== loadSeq || S.locked) return;
    S.err = e.message;
  }
  renderAll();
}
function setRibbon(r) {
  if (!ribbons().includes(r) || r === S.ribbon) return;
  S.ribbon = r; sstore(RIBBON_KEY, r);
  S.filters.owner = "";
  renderAll();
}
// A task as the server now has it goes back into the snapshot (or leaves it, when archived).
function putTask(t) {
  if (!S.doc || !t) return;
  const list = S.doc.tasks, i = list.findIndex((x) => x.task_id === t.task_id);
  const lean = Object.assign({}, t); delete lean.comment_list; delete lean.history;
  if (t.archived) { if (i >= 0) list.splice(i, 1); }
  else if (i >= 0) list[i] = lean; else list.push(lean);
}
