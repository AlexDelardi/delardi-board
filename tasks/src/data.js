/* Delardi Task tracker — data.js
   The requests to tasks-api, and the one snapshot everything on the screens is drawn from. */
/* --------------------------------------------------------------------- api */
// 20 s; window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}

// What a request can fail with: status (0: no answer), message in English, say() in the page's language as it is by then.
const fault = (status, en, vars) => Object.assign(new Error(en), { status, say: () => tr(en, vars) });
const NO_ANSWER = "The server did not answer. Try again.";
// A yes that is the service's own: the lists, the archive, the clients found; everything else answers with a task. Any other 200 (the
// sign-in page of a public Wi-Fi, an empty body) counts as no answer.
const lists = (d, ...keys) => keys.every((k) => Array.isArray(d[k]));
const ITS_OWN = { snapshot: (d) => !!d.me && typeof d.me === "object" && lists(d, "scopes", "people", "tasks"), archived: (d) => lists(d, "tasks"), client_search: (d) => lists(d, "clients") };
const itsOwn = (action, d) => (ITS_OWN[action] || ((x) => typeof x.task_id === "string"))(d);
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
    try { data = (await res.json()) || {}; } catch (e) { if (ctl.signal.aborted) throw e; /* empty body, or no JSON */ }
  } catch (e) {
    throw fault(0, ctl.signal.aborted ? NO_ANSWER : "No connection. Check the Wi-Fi and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // A lost session locks the page, and so does lost access (403): a right taken away mid-session must not leave the
    // tasks already loaded, or an open panel, readable behind an error message.
    if (res.status === 401 || res.status === 403) lockDown();
    const what = /^Unknown action: (.*)$/.exec(data.error || "");
    throw what ? fault(res.status, "Unknown action: {a}", { a: what[1] }) : data.error ? fault(res.status, data.error) : fault(res.status, "Request failed ({n})", { n: res.status });
  }
  if (!itsOwn(action, data)) throw fault(0, NO_ANSWER);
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

// The other ribbon is another list: the open task goes with its own.
function setRibbon(r) {
  if (!ribbons().includes(r) || r === S.ribbon) return;
  leaveThen(() => {
    S.ribbon = r; sstore(RIBBON_KEY, r);
    S.filters.owner = ""; filtersKeep();
    toList();                                      // address.js
  });
}
// A task as the server now has it goes back into the snapshot (or leaves it, when archived), and into the open task when it is
// the same one. An answer older than what stands there already changes nothing.
const olderThan = (t, x) => String(t.updated_at || "") < String((x && x.updated_at) || "");
function putTask(t) { putRow(t); return panelTake(t); }
// The lists hold what is finished for 60 days, and nothing that is archived.
const outOfLists = (t) => t.archived || (t.status === "done" && !!t.done_at && Date.now() - new Date(t.done_at).getTime() > 60 * 86400000);
let changes = 0;                   // how many answers were put in: a list asked for before the last of them is asked for again
function putRow(t) {
  if (!S.doc || !t) return;
  changes++;
  const list = S.doc.tasks, i = list.findIndex((x) => x.task_id === t.task_id);
  if (i < 0 || !olderThan(t, list[i])) {
    const lean = Object.assign({}, t); delete lean.comment_list; delete lean.history;
    if (outOfLists(t)) { if (i >= 0) list.splice(i, 1); }
    else if (i >= 0) list[i] = lean; else list.push(lean);
  }
  heldStill();
}
