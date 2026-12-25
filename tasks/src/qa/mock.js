// A stand-in for tasks-api, for the page's checks. It keeps the same rules as the database functions
// (db/functions/tsk_*.sql) closely enough for the page: ribbons, the manage right, sensitive, client names with the CRM right
// only, the archive for managers. mock.before = true: the service as it was before slice 6.6 (it tells nobody who may see sensitive
// tasks, and gives one to anybody). Everything here is invented.
class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (s, m) => { throw new Fail(s, m); };
const NO_ACCESS = "This account does not have access to the task tracker.";

const PASSCODES = {
  demo:  { name: "Zz Tessa Boss", floor: true,  backoffice: true,  manage: true,  sensitive: true,  crm: true },
  lead:  { name: "Zz Lena Lead",  floor: true,  backoffice: false, manage: true,  sensitive: false, crm: true },
  rep:   { name: "Zz Rita Rep",   floor: true,  backoffice: false, manage: false, sensitive: false, crm: true },
  fresh: { name: "Zz Nina New",   floor: true,  backoffice: false, manage: false, sensitive: false, crm: false },
  back:  { name: "Zz Boris Back", floor: false, backoffice: true,  manage: false, sensitive: false, crm: false },
  none:  { name: "Nobody",     floor: false, backoffice: false },
};
const SCOPES = [
  { scope_id: 1, ribbon: "floor", slug: "operations", name_en: "Operations", name_ru: "Операции" },
  { scope_id: 2, ribbon: "floor", slug: "crm", name_en: "CRM", name_ru: "CRM" },
  { scope_id: 3, ribbon: "floor", slug: "brand", name_en: "Brand", name_ru: "Бренды" },
  { scope_id: 4, ribbon: "floor", slug: "aftersales", name_en: "Aftersales", name_ru: "Сервис" },
  { scope_id: 5, ribbon: "floor", slug: "sales", name_en: "Sales", name_ru: "Продажи" },
  { scope_id: 11, ribbon: "backoffice", slug: "marketing", name_en: "Marketing", name_ru: "Маркетинг" },
  { scope_id: 12, ribbon: "backoffice", slug: "retail", name_en: "Retail", name_ru: "Ритейл" },
  { scope_id: 13, ribbon: "backoffice", slug: "operations", name_en: "Operations", name_ru: "Операции" },
  { scope_id: 14, ribbon: "backoffice", slug: "steering", name_en: "Company Steering", name_ru: "Управление компанией" },
];
const CLIENTS = [{ client_id: "ZZC-0001", name: "Zz Amira Stone" }, { client_id: "ZZC-0002", name: "Zz Boris Stone" }, { client_id: "ZZC-0003", name: "Zz Clara Vale" }];
const ribbonOf = (scope) => (SCOPES.find((s) => s.scope_id === scope) || {}).ribbon;
// the boutique's day (Tashkent), as the page works it out
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
const day = (n) => { const d = new Date(today() + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

let tasks, comments, logs, sessions, calls, failNext, expired, seq, steps, before = false;
let lastComment = 1;
const delay = {};
function mk(o) {
  seq++;
  const id = "00000000-0000-4000-8000-" + String(seq).padStart(12, "0");
  const t = Object.assign({ task_id: id, title: "", notes: null, owner: null, helper: null, due_on: null, priority: "normal", status: "todo", sensitive: false, piece_ref: null,
    archived: false, from_board: false, created_by: "Zz Tessa Boss", created_at: new Date(Date.now() - (1000 - seq) * 60000).toISOString(), updated_at: new Date().toISOString(), done_at: null,
    checklist: [], clients: [] }, o);
  t.checklist = t.checklist.map((c, i) => ({ item_id: seq * 100 + i + 1, body: c.body, done: !!c.done }));
  tasks.push(t);
  return t;
}
function reset() {
  tasks = []; comments = {}; logs = {}; sessions = new Map(); calls = []; failNext = null; expired = false; seq = 0; steps = 900000; before = false;
  for (const k of Object.keys(delay)) delete delay[k];
  mk({ scope_id: 2, title: "Call back about the ring size", owner: "Zz Rita Rep", due_on: day(-2), priority: "high", clients: ["ZZC-0001"], checklist: [{ body: "Find the size", done: true }, { body: "Call" }] });
  mk({ scope_id: 1, title: "Polish the window display", owner: "Zz Rita Rep", due_on: day(0) });
  mk({ scope_id: 5, title: "Send the watch quote", owner: "Zz Rita Rep", due_on: day(3), status: "in_progress", piece_ref: "ZZ-REF-9" });
  mk({ scope_id: 3, title: "Learn the new collection", owner: "Zz Rita Rep", due_on: day(20) });
  mk({ scope_id: 4, title: "Check the strap order", owner: "Zz Rita Rep" });
  mk({ scope_id: 4, title: "Collect the repaired bracelet", owner: "Zz Lena Lead", helper: "Zz Rita Rep", due_on: day(1), status: "waiting", clients: ["ZZC-0002", "ZZC-0003"] });
  mk({ scope_id: 1, title: "Count the showcase stock", owner: "Zz Lena Lead", due_on: day(5) });
  mk({ scope_id: 5, title: "Prepare the VIP evening list", owner: "Zz Tessa Boss", due_on: day(2), priority: "high" });
  mk({ scope_id: 3, title: "Old finished floor task", owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - 3 * 86400000).toISOString() });
  mk({ scope_id: 12, title: "Review the incentive scheme", owner: "Zz Tessa Boss", due_on: day(4), from_board: true });
  mk({ scope_id: 11, title: "Plan the gifting campaign", owner: "Zz Boris Back", due_on: day(-1), status: "waiting" });
  mk({ scope_id: 14, title: "Owner salary review", owner: "Zz Tessa Boss", sensitive: true });
  comments[tasks[0].task_id] = [{ comment_id: 1, body: "She prefers a call after six", author: "Zz Lena Lead", at: new Date(Date.now() - 86400000).toISOString() }];
}
const userOf = (name) => Object.values(PASSCODES).find((u) => u.name === name);
function session(token) {
  if (expired) fail(401, "Your session has expired. Enter your passcode again.");
  const s = sessions.get(token);
  if (!s) fail(401, "That session is not valid. Enter your passcode again.");
  const u = userOf(s.name);
  if (!u || !(u.floor || u.backoffice)) fail(403, NO_ACCESS);
  return u;
}
const seesSensitive = (u) => !!(u && u.sensitive && u.backoffice);          // the rule of tsk_me
const canSee = (u, t) => !!u[ribbonOf(t.scope_id)] && (!t.sensitive || u.sensitive);
function out(u, t) {
  return Object.assign({}, t, { ribbon: ribbonOf(t.scope_id),
    checklist: t.checklist.map((c) => Object.assign({}, c)),
    clients: t.clients.map((id) => (u.crm ? { client_id: id, name: (CLIENTS.find((c) => c.client_id === id) || {}).name || null } : { client_id: null, name: null })),
    comments: (comments[t.task_id] || []).length });
}
const detail = (u, t) => Object.assign(out(u, t), { comment_list: (comments[t.task_id] || []).slice(), history: (logs[t.task_id] || []).slice().reverse() });
const log = (t, action, actor, what) => { (logs[t.task_id] = logs[t.task_id] || []).push({ action, actor, at: new Date().toISOString(), what: what || null }); };
function find(u, id) {
  const t = tasks.find((x) => x.task_id === id);
  if (!t || !canSee(u, t)) fail(409, "That task was not found.");
  return t;
}
// A save that is refused changes nothing, as in the database.
function save(u, p) {
  const t = p && p.task_id && tasks.find((x) => x.task_id === p.task_id), was = t && Object.assign({}, t), n = tasks.length;
  try { return saveIt(u, p); } catch (e) { if (t) Object.assign(t, was); tasks.length = n; throw e; }
}
function saveIt(u, p) {
  let t, changed = [];
  if (!p || typeof p !== "object") fail(400, "task must be an object.");
  if (!p.task_id) {
    const ribbon = ribbonOf(p.scope_id);
    if (!ribbon) fail(409, "Choose a scope for the task.");
    if (!u[ribbon]) fail(409, "This account cannot add tasks there.");
    if (!String(p.title || "").trim()) fail(409, "Give the task a title.");
    t = mk({ scope_id: p.scope_id, title: String(p.title).trim(), owner: u.name, created_by: u.name, created_at: new Date().toISOString() });
    changed.push("created");
  } else {
    t = find(u, p.task_id);
    if (t.archived) fail(409, "This task is archived. Restore it to change it.");
    if ("title" in p) { if (!String(p.title || "").trim()) fail(409, "Give the task a title."); const v = String(p.title).trim().slice(0, 200); if (v !== t.title) { t.title = v; changed.push("title"); } }
    if ("scope_id" in p && p.scope_id !== t.scope_id) { if (ribbonOf(p.scope_id) !== ribbonOf(t.scope_id)) fail(409, "A task stays on its ribbon: choose one of its scopes."); t.scope_id = p.scope_id; changed.push("scope"); }
  }
  const ribbon = ribbonOf(t.scope_id);
  if ("owner" in p) {
    const o = String(p.owner || "").trim() || null;
    if (o !== t.owner) {
      if (o !== u.name && !u.manage) fail(409, "Only a manager can give a task to someone else.");
      if (o && !(userOf(o) || {})[ribbon]) fail(409, "That person does not use this part of the tracker.");
      t.owner = o; changed.push("owner");
    }
  }
  for (const [k, key] of [["helper", "helper"], ["notes", "notes"], ["piece_ref", "piece"]]) if (k in p) { const v = String(p[k] || "").trim() || null; if (v !== t[k]) { t[k] = v; changed.push(key); } }
  if ("due_on" in p) { const v = p.due_on || null; if (v !== t.due_on) { t.due_on = v; changed.push("due"); } }
  if ("priority" in p && p.priority !== t.priority) { if (!["normal", "high"].includes(p.priority)) fail(409, "Priority is normal or high."); t.priority = p.priority; changed.push("priority"); }
  if ("status" in p && p.status !== t.status) {
    if (!["todo", "in_progress", "waiting", "done"].includes(p.status)) fail(409, "That is not a status.");
    t.status = p.status; t.done_at = p.status === "done" ? new Date().toISOString() : null; changed.push("status:" + p.status);
  }
  if ("sensitive" in p && !!p.sensitive !== t.sensitive) { if (ribbon !== "backoffice" || !u.sensitive) fail(409, "This account cannot mark a task sensitive."); t.sensitive = !!p.sensitive; changed.push("sensitive"); }
  // as tsk_save: asked when this save changes the owner or the mark
  if (!before && t.sensitive && t.owner && (changed.includes("owner") || changed.includes("sensitive")) && !seesSensitive(userOf(t.owner))) fail(409, "That person cannot see sensitive tasks. Choose another person.");
  if ("clients" in p) {
    if (!u.crm) fail(409, "Tagging a client needs CRM access.");
    for (const id of p.clients) if (!CLIENTS.some((c) => c.client_id === id)) fail(409, "That client was not found.");
    const ids = [...new Set(p.clients)], same = ids.length === t.clients.length && ids.every((x) => t.clients.includes(x));
    if (!same) { t.clients = ids; changed.push("clients"); }
  }
  if ("checklist" in p) {
    if (p.checklist.length > 40) fail(409, "A checklist takes up to 40 steps.");
    // as tsk_save: a step not in the list is deleted; one with an id that is no longer there is written anew
    const known = new Set(t.checklist.map((c) => c.item_id));
    t.checklist = p.checklist.filter((c) => String(c.body || "").trim()).map((c) => ({ item_id: known.has(c.item_id) ? c.item_id : ++steps, body: String(c.body).trim(), done: !!c.done }));
    changed.push("checklist");
  }
  t.updated_at = new Date().toISOString();
  log(t, p.task_id ? "changed" : "created", u.name, { changed });
  return out(u, t);
}
// A session for a passcode's person, as the home page's sign-in would have made it: the tests start the page from one.
function signIn(pass, at) {
  const u = PASSCODES[pass];
  const token = "tok-" + Math.random().toString(16).slice(2).padEnd(28, "0");
  sessions.set(token, { name: u.name });
  return { token, name: u.name, expires_at: new Date((at ? new Date(at).getTime() : Date.now()) + 8 * 3600000).toISOString() };
}
function handle(body) {
  calls.push(JSON.parse(JSON.stringify(body)));
  try {
    const action = body.action;
    if (failNext && failNext === action) { failNext = null; return [500, { error: "Something went wrong on the server." }]; }
    if (action === "health") return [200, { ok: true }];
    const u = session(body.token);
    if (action === "snapshot") {
      return [200, { me: { name: u.name, floor: u.floor, backoffice: u.backoffice, manage: !!u.manage, sensitive: !!u.sensitive, crm: !!u.crm, inbox: false },   // the database still sends both inbox keys, always false and 0; the page reads neither
        scopes: SCOPES.filter((s) => u[s.ribbon]),
        people: Object.values(PASSCODES).filter((p) => p.floor || p.backoffice)
          .map((p) => Object.assign({ name: p.name, floor: !!p.floor, backoffice: !!p.backoffice }, !before && seesSensitive(u) ? { sensitive: seesSensitive(p) } : null)).sort((a, b) => a.name.localeCompare(b.name)),
        tasks: tasks.filter((t) => !t.archived && canSee(u, t) && (t.status !== "done" || Date.parse(t.done_at) > Date.now() - 60 * 86400000)).map((t) => out(u, t)),
        inbox: 0 }];
    }
    if (action === "task") return [200, detail(u, find(u, body.task_id))];
    if (action === "save") return [200, save(u, body.task)];
    if (action === "tick") {
      const t = tasks.find((x) => x.checklist.some((c) => c.item_id === body.item_id));
      if (!t || !canSee(u, t)) fail(409, "That task was not found.");
      if (t.archived) fail(409, "This task is archived. Restore it to change it.");
      t.checklist.find((c) => c.item_id === body.item_id).done = body.done === true;
      t.updated_at = new Date().toISOString();   // as tsk_tick does
      return [200, out(u, t)];
    }
    if (action === "comment") {
      const t = find(u, body.task_id);
      if (!String(body.body || "").trim()) fail(409, "Write the comment first.");
      lastComment = Math.max(lastComment + 1, Date.now());
      (comments[t.task_id] = comments[t.task_id] || []).push({ comment_id: lastComment, body: String(body.body).trim(), author: u.name, at: new Date().toISOString() });
      t.updated_at = new Date().toISOString();   // as tsk_comment does
      return [200, detail(u, t)];
    }
    if (action === "archive") {
      const t = find(u, body.task_id);
      if (!u.manage) fail(409, "Only a manager can archive a task.");
      t.archived = body.on !== false; t.updated_at = new Date().toISOString(); log(t, t.archived ? "archived" : "restored", u.name);
      return [200, out(u, t)];
    }
    if (action === "client_search") {
      if (!u.crm) fail(409, "Tagging a client needs CRM access.");
      const q = String(body.q || "").trim().toLowerCase();
      return [200, { clients: q.length < 2 ? [] : CLIENTS.filter((c) => c.name.toLowerCase().includes(q) || c.client_id.toLowerCase().startsWith(q)) }];
    }
    // tsk_archived: managers only; what the caller may see, the newest archive first, each with who archived it and when
    // (the last "archived" line of its history; null when there is none), at most 200, and the total.
    if (action === "archived") {
      if (!u.manage) fail(409, "Only a manager can see the archive.");
      const seen = tasks.filter((t) => t.archived && canSee(u, t)).map((t) => {
        const l = (logs[t.task_id] || []).filter((x) => x.action === "archived").sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] || {};
        return { t, by: l.actor || null, at: l.at || null };
      }).sort((a, b) => (a.at === null) - (b.at === null) || String(b.at || "").localeCompare(String(a.at || "")) || String(b.t.updated_at).localeCompare(String(a.t.updated_at)) || a.t.task_id.localeCompare(b.t.task_id));
      return [200, { tasks: seen.slice(0, 200).map((z) => Object.assign(out(u, z.t), { archived_by: z.by, archived_at: z.at })), total: seen.length }];
    }
    fail(400, `Unknown action: ${action}`);
  } catch (e) {
    if (e instanceof Fail) return [e.status, { error: e.message }];
    throw e;
  }
}
// For the checks: a line of a task's history as the service has written it at some time.
function logged(title, action, actor, what, at) {
  const t = tasks.find((x) => x.title === title);
  (logs[t.task_id] = logs[t.task_id] || []).push({ action, actor, at: at || new Date().toISOString(), what: what || null });
}
// For the checks: put a task in the archive as if "by" archived it at "at" (no "by": archived with no line in its history).
function archive(title, by, at) {
  const t = tasks.find((x) => x.title === title);
  t.archived = true; t.updated_at = at || t.updated_at;
  if (by) (logs[t.task_id] = logs[t.task_id] || []).push({ action: "archived", actor: by, at: at || new Date().toISOString(), what: null });
  return t;
}
reset();
module.exports = { handle, mk, archive, logged, get before() { return before; }, set before(v) { before = v; }, signIn, reset, delay, day, PASSCODES, get calls() { return calls; }, get tasks() { return tasks; }, get failNext() { return failNext; }, set failNext(v) { failNext = v; },
  expire() { expired = true; }, revoke(pass) { PASSCODES[pass].floor = false; PASSCODES[pass].backoffice = false; }, restore(pass, floor, backoffice) { PASSCODES[pass].floor = floor; PASSCODES[pass].backoffice = backoffice; } };
