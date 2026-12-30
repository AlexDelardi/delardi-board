// A stand-in for access-api, for the page's tests. Everything in it is invented.
// It keeps people, their rights, the change history and a login log in memory, and answers as the real function does.
// It is the service since wave 6 (20270110_acc_w6_01_access.sql). mock.old = true makes it the one from before: no "was", rights
// copied by copy_from, active: false taken, any passcode shown, no data in a notice, no older notices, no log_total, no history, no
// this_device, no devices_kept and devices_gone. reset() puts the new one back. The rules themselves are the database's
// (db/tests/acc_t7 to acc_t9); what the service adds is in api.test.cjs.
const RIGHTS = ["can_view_crm", "can_edit_crm", "can_view_all_cockpits", "can_export_crm", "can_import_crm", "can_view_catalogue", "can_manage_catalogue", "can_reserve_pieces", "can_ask_assistant",
  "can_view_sales", "can_post_sales", "can_void_sales", "can_manage_till", "can_view_stock", "can_manage_stock", "can_edit_stock", "can_view_cost", "can_view_performance", "can_edit_performance", "can_view_manager_kpis", "can_view_my_performance",
  "can_use_floor_tasks", "can_use_backoffice_tasks", "can_manage_tasks", "can_view_sensitive", "can_view_email_suggestions", "can_print_tags", "can_manage_access", "can_view_logins"];
const PASSCODES = { demo: "Zz Tessa Boss", nolog: "Zz Peter Peek", rep: "Zz Rita Rep" };
const NO_ACCESS = "This account does not have access to the Access tool.";
const delay = {};
// An answer that is lost on its way back (drop: the connection is cut) or cannot be read (garble: a 200 whose body is
// not JSON), once, for the named action. The change itself is made, as a server that did its work would have.
const lost = {};
// This browser's marker, as Home keeps it in localStorage (delardi_device): the stand-in knows it as device 11.
const MARKER = "0123456789abcdef".repeat(4);
const COPY = "Rights are given one by one. Add the person without them.", MOVED = "Somebody else has changed this person. Look at it again.";
let old = false;
let people, history, sessions, calls, failNext, seq, hseq, keyReady, codes, codeSeq, devices, notices, nseq, tasks;
const uid = () => "00000000-0000-4000-8000-" + String(++seq).padStart(12, "0");
const fail = (status, error) => { const e = new Error(error); e.status = status; throw e; };
function mk(name, o = {}) {
  const p = { person_id: uid(), name, active: o.active !== false, role: o.role || null, rep: o.rep || null, sells: !!o.sells, test: /^Claude|^QA /.test(name), passcode: o.viewable ? "viewable" : "earlier",
    passcode_set_at: o.viewable ? "2031-03-02T09:00:00Z" : null, last_login: o.last || null, rights: Object.fromEntries(RIGHTS.map((k) => [k, (o.rights || []).includes(k)])) };
  // a person who still holds the retired Board right in the database: the page is sent the value, and must carry on
  if (o.board) p.rights.can_view_board = true;
  if (o.viewable) codes[p.person_id] = o.viewable;
  people.push(p);
  return p;
}
// A notice, newest first. o.data are the values of its sentence (null: an old one, or one written by hand).
function note(kind, body, o = {}) {
  const n = { id: ++nseq, created_at: o.at || new Date(Date.UTC(2031, 2, 1, 6, nseq)).toISOString(), kind, body, data: o.data || null, ip: o.ip === undefined ? null : o.ip, person: o.person || null, read: !!o.read };
  notices.unshift(n);
  return n;
}
// Is this passcode an administrator's? While they hold "manage access", and after it was taken away until a new one is issued.
const adminCodes = new Set();
const adminCode = (p) => p.rights.can_manage_access || adminCodes.has(p.person_id);
// A passcode looked up, or another administrator's replaced: told to the administrators; a look-up as read when there is no other one.
function passcodeNote(kind, u, p) {
  if (old) return;
  const others = people.some((x) => x !== u && x.active && x.rights.can_manage_access);
  note(kind, kind === "passcode_shown" ? "Passcode looked up: " + p.name + ", by " + u.name + "." : "New passcode for an administrator: " + p.name + ", issued by " + u.name + ".",
    { at: new Date().toISOString(), person: u.name, data: { who: u.name, whose: p.name }, read: kind === "passcode_shown" && !others });
}
const log = (actor, p, action, field, o, n) => history.unshift({ log_id: hseq = Math.max(hseq, ...history.slice(0, 1).map((h) => h.log_id)) + 1, at: new Date(Date.UTC(2031, 2, 3, 8, 0, hseq)).toISOString(), actor, person_id: p.person_id, person: p.name, action, field: field || null, old_value: o === undefined ? null : o, new_value: n === undefined ? null : n });
function reset() {
  old = false; adminCodes.clear();
  people = []; history = []; sessions = new Map(); calls = []; failNext = null; seq = 0; hseq = 0; keyReady = true; codes = {}; codeSeq = 0;
  // remembered devices and security notices, as the database would list them (newest first)
  devices = [
    { id: 11, name: "Counter iPad", label: "Safari on iPad", people: ["Zz Tessa Boss", "Zz Rita Rep"], created_by: "Zz Tessa Boss", first_seen_at: "2031-02-10T08:00:00Z", last_used_at: "2031-03-03T05:10:00Z" },
    { id: 12, name: null, label: "Chrome on Windows", people: ["Zz Lena Lead"], created_by: "Zz Lena Lead", first_seen_at: "2031-02-20T09:30:00Z", last_used_at: "2031-03-02T11:00:00Z" },
    { id: 13, name: "Back office", label: "Safari on Mac", people: [], created_by: null, first_seen_at: "2031-01-05T09:30:00Z", last_used_at: "2031-03-01T07:30:00Z" },
  ];
  nseq = 0;
  notices = [];
  note("signin_pause_address", "Sign-ins from one address are paused for 15 minutes.", { ip: "203.0.113.9", read: true, data: { count: 5 } });
  note("new_device", "A new device signed in: Safari on iPad.", { person: "Zz Rita Rep", ip: "198.51.100.4", data: { device: 11, label: "Safari on iPad" } });
  note("admin_recovery", "Administrator recovery was used.", { person: "Zz Tessa Boss", read: true });
  note("device_forgotten", "Device forgotten: Old phone.", { person: "Zz Tessa Boss", data: { device: 9, name: "Old phone", label: "Safari on iPhone" } });
  note("signin_pause_cleared", "<b>Pause</b> cleared <img src=x onerror=\"window.__xss=1\">", { ip: "203.0.113.9" });
  note("future_kind_x", "Something the page does not know yet.");
  for (const k of Object.keys(delay)) delete delay[k];
  for (const k of Object.keys(lost)) delete lost[k];
  mk("Zz Tessa Boss", { role: "Retail Director", rights: RIGHTS, last: "2031-03-03T05:10:00Z" });
  mk("Zz Lena Lead", { role: "Head of Sales", rep: "Zz Lena L.", sells: true, rights: ["can_view_crm", "can_edit_crm", "can_view_all_cockpits", "can_view_catalogue", "can_view_sales", "can_view_stock", "can_manage_stock", "can_use_floor_tasks", "can_manage_tasks"], last: "2031-03-02T11:00:00Z" });
  mk("Zz Rita Rep", { role: "Sales Rep", rep: "Zz Rita R.", sells: true, viewable: "opal4821", board: true, rights: ["can_view_crm", "can_edit_crm", "can_view_catalogue", "can_use_floor_tasks"], last: "2031-03-01T07:30:00Z" });
  mk("Zz Nina New", { role: "Sales Rep", rights: ["can_view_catalogue", "can_use_floor_tasks"] });
  mk("Zz Peter Peek", { role: "Managing Partner", rights: ["can_manage_access", "can_view_crm", "can_view_performance"] });
  mk("Zz Gone Gary", { active: false, role: "Junior Consultant" });
  mk("Claude QA", { active: false });
  // The task tracker's tasks, as acc_tasks_of and acc_switch_off read them: owner and helper by name, the ribbon, the
  // sensitive flag. Open = not done and not archived. Zz Nina New has none, Zz Peter Peek only helps, Zz Gone Gary
  // (switched off) still has some in his name.
  tasks = [];
  const task = (owner, o = {}) => tasks.push({ task_id: tasks.length + 1, owner, helper: o.helper || null, ribbon: o.ribbon || "floor", sensitive: !!o.sensitive, status: o.status || "open", archived: !!o.archived });
  task("Zz Rita Rep"); task("Zz Rita Rep"); task("Zz Rita Rep", { helper: "Zz Lena Lead" });
  task("Zz Rita Rep", { ribbon: "backoffice" }); task("Zz Rita Rep", { ribbon: "backoffice", sensitive: true });
  task("Zz Rita Rep", { status: "done" }); task("Zz Rita Rep", { archived: true });
  task("Zz Tessa Boss", { helper: "Zz Rita Rep" }); task("Zz Lena Lead", { helper: "Zz Rita Rep" });
  task("Zz Tessa Boss", { ribbon: "backoffice", helper: "Zz Peter Peek" });
  task("Zz Gone Gary"); task("Zz Gone Gary"); task("Zz Tessa Boss", { helper: "Zz Gone Gary" }); task("Zz Gone Gary", { status: "done" });
  log("Zz Tessa Boss", people[2], "passcode");
  log("Zz Tessa Boss", people[1], "right", "can_manage_stock", "false", "true");
  log("Zz Tessa Boss", people[3], "profile", "role", null, "Sales Rep");
}
const find = (id) => people.find((p) => p.person_id === id) || fail(409, "That person was not found.");
const clone = (p) => JSON.parse(JSON.stringify(p));
// The hand-over rules, as the database has them (acc_tasks_of, acc_switch_off).
const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const openTask = (t) => !t.archived && t.status !== "done";
const canSee = (k, t) => (t.ribbon === "floor" ? k.rights.can_use_floor_tasks : k.rights.can_use_backoffice_tasks && (!t.sensitive || k.rights.can_view_sensitive));
function taker(id, p) {
  if (id === null || id === undefined || id === "") return null;
  if (id === p.person_id) fail(409, "A person cannot take their own tasks. Choose someone else.");
  const k = people.find((x) => x.person_id === id) || fail(409, "The person to take the tasks was not found.");
  if (!k.active) fail(409, "That person is switched off and cannot take tasks. Choose someone else.");
  if (!k.rights.can_use_floor_tasks && !k.rights.can_use_backoffice_tasks) fail(409, "That person does not use the task tracker. Choose someone else.");
  return k;
}
// The remembered browsers: one whose first user is switched off is not on the list. When a person is switched off, one that
// another active person uses goes over to the one who used it last (people stand in that order); the others go.
const known = () => devices.filter((d) => !d.created_by || people.some((p) => p.name === d.created_by && p.active));
const heirOf = (d, p) => d.people.find((n) => n !== p.name && people.some((x) => x.name === n && x.active)) || null;
const theirs = (p) => (p.active ? devices.filter((d) => d.created_by === p.name) : []);
const counts = (p) => { const l = theirs(p), kept = l.filter((d) => heirOf(d, p)).length; return { devices_kept: kept, devices_gone: l.length - kept }; };
// A list from the line after the one with this number (nothing: from the newest). One that is gone: those with a lower number.
function after(list, key, before) {
  if (before === undefined || before === null) return list;
  if (!Number.isSafeInteger(before) || before < 1) fail(400, "That is not a valid " + (key === "id" ? "notice" : "history") + " number.");
  const i = list.findIndex((x) => x[key] === before);
  return i < 0 ? list.filter((x) => x[key] < before) : list.slice(i + 1);
}
// What the service refuses in a person before it asks the database.
function checkPerson(o) {
  if ("active" in o && o.active !== true) fail(409, "Use Switch off.");
  if ("was" in o) {
    const w = o.was, text = (v) => v === undefined || v === null || typeof v === "string";
    if (!w || typeof w !== "object" || Array.isArray(w) || !text(w.role) || !text(w.rep) || ("sells" in w && typeof w.sells !== "boolean")) fail(400, "was must hold the role, sales rep name and Sells as the form had seen them.");
  }
  if (o.copy_from !== undefined && o.copy_from !== null && o.copy_from !== "") fail(409, COPY);
}
// "was": what the form had seen. A field this save would change and that is no longer so refuses the whole save.
function checkWas(o, p) {
  if (!("was" in o)) return;
  const text = (v) => String(v === undefined || v === null ? "" : v).trim(), w = o.was;
  for (const k of ["role", "rep"]) if (k in o && text(o[k]) !== text(p[k]) && (!(k in w) || text(w[k]) !== text(p[k]))) fail(409, MOVED);
  if ("sells" in o && (o.sells === true) !== p.sells && w.sells !== p.sells) fail(409, MOVED);
}
const nextCode = () => ["jade", "coral", "pearl", "amber"][codeSeq % 4] + String(1000 + 137 * ++codeSeq).slice(-4);
// A session for a passcode's person, as the home page's sign-in would have made it: the tests start the page from one.
function signIn(pass, at) {
  const name = PASSCODES[pass];
  const token = "tok-" + name.replace(/\W/g, "") + "-" + "x".repeat(24) + sessions.size;
  sessions.set(token, name);
  return { token, name, expires_at: new Date((at ? new Date(at).getTime() : Date.now()) + 8 * 3600e3).toISOString() };
}
function me(token) {
  const name = sessions.get(token);
  if (!name) fail(401, "That session is not valid. Enter your passcode again.");
  const u = people.find((p) => p.name === name);
  if (!u || !u.active || !u.rights.can_manage_access) fail(403, NO_ACCESS);
  return u;
}
function usage(days) {
  const tools = ["registry", "inventory", "crm", "catalogue", "tasks", "performance", "labels", "access"];
  const row = (name, active, last_at, last_tool, per) => ({ name, active, last_at, last_tool, logins_7: Object.values(per).reduce((a, b) => a + b, 0), days_7: Object.keys(per).length, logins_n: Object.values(per).reduce((a, b) => a + b, 0), days_n: Object.keys(per).length,
    tools: Object.fromEntries(tools.map((t) => [t, { allowed: t in per || name === "Zz Tessa Boss", logins: per[t] || 0, days: per[t] ? 1 : 0, last_at: per[t] ? last_at : null }])) });
  return { as_of: "2031-03-03T06:00:00Z", today: "2031-03-03", days, since: "2031-02-20T05:00:00Z", tools,
    people: [row("Zz Tessa Boss", true, "2031-03-03T05:10:00Z", "performance", { performance: 4, registry: 1, tasks: 2 }), row("Zz Lena Lead", true, "2031-03-02T11:00:00Z", "stock", { inventory: 3, crm: 2 }), row("Zz Rita Rep", true, "2031-03-01T07:30:00Z", "catalogue", { catalogue: 5 }), row("Zz Nina New", true, null, null, {})],
    daily: [{ day: "2031-03-02", logins: 5, people: 2 }, { day: "2031-03-03", logins: 7, people: 1 }],
    recent: [{ at: "2031-03-03T05:10:00Z", who: "Zz Tessa Boss", tool: "performance" }, { at: "2031-03-03T05:02:00Z", who: "Zz Tessa Boss", tool: "access" }, { at: "2031-03-02T11:00:00Z", who: "Zz Lena Lead", tool: "stock" }, { at: "2031-03-01T07:30:00Z", who: "Zz Rita Rep", tool: "catalogue" }, { at: "2031-02-28T07:30:00Z", who: "Zz Rita Rep", tool: "board" }, { at: "2031-02-27T07:30:00Z", who: "Zz Rita Rep", tool: "zz-gone" }]
      // the latest sign-ins keep to the period (days counted in Tashkent, UTC+5)
      .filter((r) => old || Date.parse(r.at) >= Date.UTC(2031, 2, 3) - 5 * 3600e3 - (days - 1) * 86400e3) };
}
function handle(body) {
  const action = body.action;
  calls.push(JSON.parse(JSON.stringify(body)));
  try {
    if (failNext && failNext === action) { failNext = null; return [500, { error: "Something went wrong on the server." }]; }
    const u = me(body.token);
    if (action === "snapshot") return [200, { me: { name: u.name, person_id: u.person_id, logins: u.rights.can_view_logins }, rights: RIGHTS, people: people.map(clone), history: history.slice(0, 200), ...(old ? {} : { log_total: history.length }), passcode_key: keyReady }];
    if (action === "history" && !old) {
      if (body.person_id) find(body.person_id);
      const l = history.filter((h) => !body.person_id || h.person_id === body.person_id);
      return [200, { total: l.length, rows: after(l, "log_id", body.before).slice(0, 100).map(clone) }];
    }
    if (action === "set_right") {
      const p = find(body.person_id), on = body.on === true;
      if (!RIGHTS.includes(body.right)) fail(409, "That is not a right this tool manages.");
      if (body.right === "can_manage_access" && !on && p === u) fail(409, "You cannot remove your own access to this tool. Ask for it to be done for you.");
      if (body.right === "can_edit_stock" && on && !p.rights.can_manage_stock) fail(409, '"Edit stock records" needs "Manage stock".');
      if ((body.right === "can_edit_performance" || body.right === "can_view_manager_kpis") && on && !p.rights.can_view_performance) fail(409, "Give the right to see Performance first.");
      if (body.right === "can_manage_access" && !on && p.rights.can_manage_access) adminCodes.add(p.person_id);
      if (p.rights[body.right] !== on) { log(u.name, p, "right", body.right, String(p.rights[body.right]), String(on)); p.rights[body.right] = on; }
      if (body.right === "can_view_performance" && !on) for (const k of ["can_edit_performance", "can_view_manager_kpis"]) if (p.rights[k]) { log(u.name, p, "right", k, "true", "false"); p.rights[k] = false; }
      if (body.right === "can_manage_stock" && !on && p.rights.can_edit_stock) { log(u.name, p, "right", "can_edit_stock", "true", "false"); p.rights.can_edit_stock = false; }
      return [200, clone(p)];
    }
    if (action === "save_person") {
      const o = body.person || {};
      let p, passcode;
      if (!old) checkPerson(o);
      // a seller's label (the sales rep name, else the name) is not the store's, and a sales rep name is no one
      // else's name or sales rep name (acc_save_person), checked when Sells is switched on or the sales rep name
      // changes, before anything is written
      if (!old && o.person_id) checkWas(o, find(o.person_id));
      const was = o.person_id ? find(o.person_id) : { name: String(o.name || "").trim(), rep: null, sells: false };
      const rep2 = "rep" in o ? String(o.rep || "").trim() || null : was.rep, sells2 = "sells" in o ? o.sells === true : was.sells;
      if ((sells2 && sells2 !== was.sells) || rep2 !== was.rep) {
        const lab = rep2 || sells2 ? String(rep2 || was.name).trim().toLowerCase() : null;
        if (sells2 && (lab === "shared (store)" || lab === "unassigned")) fail(409, "That sales rep name is the store's. A seller needs a name of their own.");
        if (lab && people.some((x) => x.person_id !== was.person_id && [x.name, x.rep].some((n) => String(n || "").trim().toLowerCase() === lab))) fail(409, "Someone else already has that sales rep name.");
      }
      if (!o.person_id) {
        const name = String(o.name || "").trim();
        if (!name) fail(409, "Give the person a name.");
        if (people.some((x) => x.name.toLowerCase() === name.toLowerCase())) fail(409, "There is already a person with that name.");
        if (!keyReady) fail(409, "Passcodes cannot be issued or shown yet: the passcode key is not set up.");
        passcode = nextCode();
        p = mk(name, { viewable: passcode });
        p.passcode_set_at = new Date().toISOString();
        log(u.name, p, "add", "role", null, String(o.role || "").trim() || null);
        if (o.copy_from) for (const k of RIGHTS) if (k !== "can_manage_access" && k !== "can_view_manager_kpis" && find(o.copy_from).rights[k]) { p.rights[k] = true; log(u.name, p, "right", k, "false", "true"); }
      } else {
        p = find(o.person_id);
        if ("name" in o && String(o.name || "").trim() !== p.name) fail(409, "A name cannot be changed: it is on this person's tickets, tasks and notes. Switch the person off and add a new one.");
      }
      for (const [k, field] of [["role", "role"], ["rep", "rep"]]) if (k in o) {
        const v = String(o[k] || "").trim() || null;
        if (v !== p[field]) { if (o.person_id || k === "rep") log(u.name, p, "profile", k, p[field], v); p[field] = v; }
      }
      if ("sells" in o && (o.sells === true) !== p.sells) { log(u.name, p, "profile", "sells", String(p.sells), String(o.sells === true)); p.sells = o.sells === true; }
      if ("active" in o) {
        const on = o.active === true;
        if (!on && p === u) fail(409, "You cannot switch yourself off.");
        if (on && !p.active && p.passcode === "none") fail(409, "Issue a passcode first.");
        if (on !== p.active) { log(u.name, p, "active", "active", String(p.active), String(on)); p.active = on; if (!on) for (const [t, n] of sessions) if (n === p.name) sessions.delete(t); }
      }
      return [200, passcode ? { person: clone(p), passcode } : { person: clone(p) }];
    }
    if (action === "tasks_of") {
      const p = find(body.person_id);
      const out = { owns: tasks.filter((t) => openTask(t) && same(t.owner, p.name)).length, helps: tasks.filter((t) => openTask(t) && same(t.helper, p.name)).length };
      const k = taker(body.take_id, p);
      if (!old) Object.assign(out, counts(p));
      if (k) out.cannot_see = tasks.filter((t) => openTask(t) && same(t.owner, p.name) && !canSee(k, t)).length;
      return [200, out];
    }
    if (action === "switch_off") {
      const p = find(body.person_id);
      if (p === u) fail(409, "You cannot switch yourself off.");
      const k = taker(body.take_id, p);
      let moved = 0, unassigned = 0, cleared = 0;
      for (const t of tasks.filter(openTask)) {
        const was = t.owner;
        if (same(t.owner, p.name)) { if (k && canSee(k, t)) { t.owner = k.name; moved++; } else { t.owner = null; unassigned++; } }
        if (same(t.helper, p.name)) { t.helper = null; cleared++; }
        else if (t.owner && t.owner !== was && same(t.helper, t.owner)) t.helper = null;
      }
      const stay = old ? {} : counts(p);
      if (!old) for (const d of theirs(p)) { const h = heirOf(d, p); if (h) d.created_by = h; }
      if (p.active) { log(u.name, p, "active", "active", "true", "false"); p.active = false; for (const [tk, n] of sessions) if (n === p.name) sessions.delete(tk); }
      return [200, { person: clone(p), moved, unassigned, helper_cleared: cleared, ...stay }];
    }
    if (action === "new_passcode") {
      const p = find(body.person_id);
      if (!keyReady) fail(409, "Passcodes cannot be issued or shown yet: the passcode key is not set up.");
      const passcode = nextCode();
      codes[p.person_id] = passcode; p.passcode = "viewable"; p.passcode_set_at = new Date().toISOString();
      for (const [t, n] of sessions) if (n === p.name) sessions.delete(t);   // their own too, as the database does
      log(u.name, p, "passcode");
      if (p !== u && adminCode(p)) passcodeNote("passcode_replaced", u, p);
      adminCodes.delete(p.person_id);
      return [200, { person: clone(p), passcode }];
    }
    if (action === "show_passcode") {
      const p = find(body.person_id);
      if (!old && p !== u && adminCode(p)) fail(409, "An administrator's passcode cannot be shown. Issue a new one.");
      if (!codes[p.person_id]) fail(409, "This passcode was set earlier and cannot be shown. Issue a new one.");
      log(u.name, p, "passcode_view");
      passcodeNote("passcode_shown", u, p);
      return [200, { passcode: codes[p.person_id] }];
    }
    if (action === "logins") {
      if (!u.rights.can_view_logins) fail(409, "This account does not have access to the login log.");
      return [200, usage(typeof body.days === "number" ? body.days : 30)];
    }
    if (action === "devices") return [200, known().map(clone)];
    if (action === "this_device" && !old) {
      if (typeof body.marker !== "string" || !/^[0-9a-f]{64}$/i.test(body.marker)) fail(400, "That is not a valid device marker.");
      return [200, { id: body.marker.toLowerCase() === MARKER && known().some((d) => d.id === 11) ? 11 : null }];
    }
    if (action === "device_rename") {
      const d = known().find((x) => x.id === body.id) || fail(409, "That device is not on the list.");
      d.name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 40).trim() || null;
      return [200, { ok: true }];
    }
    if (action === "device_forget") {
      const d = known().find((x) => x.id === body.id) || fail(409, "That device is not on the list.");
      devices = devices.filter((x) => x !== d);
      note("device_forgotten", "Device forgotten: " + (d.name || d.label) + ".", { at: new Date().toISOString(), person: u.name, data: { device: d.id, name: d.name, label: d.label } });
      return [200, { ok: true }];
    }
    if (action === "notices") {
      const rows = after(notices, "id", old ? null : body.before).filter((n) => !body.kind || n.kind === body.kind).slice(0, Math.min(Math.max(body.limit || 50, 1), 200)).map(clone);
      if (old) for (const r of rows) delete r.data;
      return [200, { unread: notices.filter((n) => !n.read).length, rows }];
    }
    if (action === "notices_read") {
      if (Array.isArray(body.ids) && body.ids.length > 500) fail(400, "ids must be a short list of notice numbers.");
      let n = 0;
      for (const x of notices) if (!x.read && (!Array.isArray(body.ids) || body.ids.includes(x.id))) { x.read = true; n++; }
      return [200, { changed: n }];
    }
    fail(400, "Unknown action: " + action);
  } catch (e) {
    if (e.status) return [e.status, { error: e.message }];
    throw e;
  }
}
reset();
module.exports = { handle, signIn, reset, note, delay, lost, RIGHTS, PASSCODES, MARKER, get old() { return old; }, set old(v) { old = v === true; }, get calls() { return calls; }, get people() { return people; }, get history() { return history; }, get devices() { return devices; }, get notices() { return notices; }, get codes() { return codes; }, get tasks() { return tasks; },
  get failNext() { return failNext; }, set failNext(v) { failNext = v; }, set keyReady(v) { keyReady = v; }, expire() { sessions.clear(); } };
