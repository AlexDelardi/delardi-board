// Checks for access-api (access/src/api/index.ts) without Deno or a database: the function is compiled with esbuild
// and run in Node against a stand-in for PostgREST. What is checked here is the function's own work — sessions,
// passcode generation, the encrypted copy, input shapes, how refusals travel. The rules themselves are in the
// database and are tested there (db/tests/acc_t1_access.sql).
// Sessions are checked by the database (ses_check); the stand-in answers it from its own sessions list, and the shared
// sign-in block is checked for every service in qa/api-session.cjs.
// Run from access/src:  node qa/api.test.cjs
const esbuild = require("esbuild");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), vm = require("vm");

let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const js = esbuild.transformSync(fs.readFileSync(path.join(__dirname, "..", "api", "index.ts"), "utf8").replace(/^import .*$/m, ""), { loader: "ts", format: "cjs" }).code;

// A stand-in database: sessions by token (each with the tools it opens), ses_check over them, and a scripted answer for
// each acc_* function.
function world(env) {
  const w = { env, errors: [], sessions: [], reqs: [], checks: [], rpc: [], script: {}, handler: null };
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => (body === undefined ? "" : JSON.stringify(body)) });
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), p = u.pathname.replace("/rest/v1/", ""), q = u.searchParams, body = init.body ? JSON.parse(init.body) : null;
    w.reqs.push({ p, method: init.method || "GET" });
    if (init.headers.apikey !== "service-key") return res(401, { message: "no key" });
    if (p === "rpc/ses_check") {
      w.checks.push(body);
      const s = w.sessions.find((x) => x.token === body.p_token && (x.tools || []).includes(body.p_tool));
      if (!s) return res(200, { ok: false, reason: "unknown" });
      if (Date.parse(s.expires_at) <= Date.now()) return res(200, { ok: false, reason: "expired" });
      return res(200, { ok: true, name: s.display_name, expires_at: s.expires_at });
    }
    if (p.startsWith("rpc/")) {
      const fn = p.slice(4); w.rpc.push({ fn, args: body });
      const s = w.script[fn];
      const out = typeof s === "function" ? s(body, w.rpc.filter((r) => r.fn === fn).length) : s;
      if (out && out.__refuse) return res(400, { code: out.code || "P0001", message: out.__refuse });
      return res(200, out === undefined ? null : out);
    }
    if (p === "board_users") return res(200, [{ name: "x" }]);
    return res(404, { message: "unknown path " + p });
  };
  const sandbox = { Deno: { env: { get: (k) => env[k] }, serve: (h) => { w.handler = h; } }, fetch: w.fetch, crypto: globalThis.crypto, TextEncoder, TextDecoder, URL, Response, Request, btoa, atob, console: { error: (...a) => w.errors.push(a.join(" ")), log: (...a) => w.errors.push(a.join(" ")), warn: (...a) => w.errors.push(a.join(" ")), info: (...a) => w.errors.push(a.join(" ")) },
    Uint8Array, Uint32Array, module: { exports: {} }, exports: {} };
  vm.runInNewContext(js, sandbox);
  w.post = async (body, ip) => { const r = await w.handler(new Request("https://x/functions/v1/access-api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip || "203.0.113.7" }, body: JSON.stringify(body) })); return [r.status, await r.json()]; };
  // a live session for the Access tool, as the single sign-in would have made it
  w.login = async () => { const token = crypto.randomBytes(32).toString("hex"); w.sessions.push({ token, display_name: "Zz Boss", expires_at: new Date(Date.now() + 3600e3).toISOString(), tools: ["access"] }); return token; };
  return w;
}
const ENV = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-key", ACCESS_PASSCODE_KEY: "a-long-enough-test-secret-0123456789" };
const UID = "11111111-2222-4333-8444-555555555555";

(async () => {
  // ---- sessions
  let w = world(ENV);
  let [st, d] = await w.post({ action: "health" });
  check("health: answers, and says the passcode key is set", st === 200 && d.ok === true && d.passcode_key === true, d);
  const token = await w.login();
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code", token });
  check("unlock: no longer an action, the ordinary 400", st === 400 && /^Unknown action/.test(d.error), d);
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("unlock without a session: refused, and no session or attempt is written", st === 401 && w.reqs.every((r) => r.p !== "editor_sessions" && r.p !== "auth_attempts"), d);
  [st, d] = await w.post({ action: "snapshot" });
  check("no token: 401", st === 401, d);
  w.sessions.push({ token: "t".repeat(64), display_name: "Zz Rep", expires_at: new Date(Date.now() + 3600e3).toISOString(), tools: ["tasks"] });
  [st, d] = await w.post({ action: "snapshot", token: "t".repeat(64) });
  check("another tool's token does not open this one: 401, asked for the access tool, nothing else read", st === 401 && w.rpc.length === 0 && w.checks.at(-1).p_tool === "access", d);
  w.sessions.push({ token: "e".repeat(64), display_name: "Zz Boss", expires_at: new Date(Date.now() - 1000).toISOString(), tools: ["access"] });
  [st, d] = await w.post({ action: "snapshot", token: "e".repeat(64) });
  check("an expired session: 401", st === 401 && /expired/.test(d.error), d);

  // ---- reading, and refusals from the database
  w.script.acc_snapshot = { me: { name: "Zz Boss" }, people: [] };
  [st, d] = await w.post({ action: "snapshot", token });
  check("snapshot: the database's answer, asked in the session's name, plus whether passcodes can be issued", st === 200 && d.me.name === "Zz Boss" && d.passcode_key === true && w.rpc.at(-1).args.p_actor === "Zz Boss", d);
  w.script.acc_snapshot = { __refuse: "This account does not have access to the Access tool." };
  [st, d] = await w.post({ action: "snapshot", token });
  check("a right taken away mid-session: the database's refusal becomes 403, so the page locks", st === 403, d);
  w.script.acc_set_right = { __refuse: "You cannot remove your own access to this tool. Ask for it to be done for you." };
  [st, d] = await w.post({ action: "set_right", token, person_id: UID, right: "can_manage_access", on: false });
  check("any other refusal comes back as 409 with the database's sentence", st === 409 && /your own access/.test(d.error), d);
  w.script.acc_set_right = { __refuse: "relation missing", code: "42P01" };
  [st, d] = await w.post({ action: "set_right", token, person_id: UID, right: "can_view_stock", on: true });
  check("a fault is a 500 with no detail", st === 500 && d.error === "Something went wrong on the server.", d);

  // ---- shapes
  const before = w.rpc.length;
  [st, d] = await w.post({ action: "set_right", token, person_id: "not-a-uuid", right: "can_view_stock", on: true });
  check("set_right: a bad person reference never reaches the database", st === 400 && w.rpc.length === before, d);
  w.script.acc_set_right = (a) => ({ person_id: a.p_person });
  [st, d] = await w.post({ action: "set_right", token, person_id: UID.toUpperCase(), right: "can_view_stock", on: "yes" });
  check("set_right: only a real true switches a right on", st === 200 && w.rpc.at(-1).args.p_on === false && w.rpc.at(-1).args.p_person === UID && w.rpc.at(-1).args.p_right === "can_view_stock", w.rpc.at(-1));
  w.script.acc_save_person = (a) => ({ person_id: a.p_person.person_id || UID, got: a });
  [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, role: "Sales Rep", rep: null, active: true, passcode_hash: "x", can_manage_access: true, rights: { can_view_cost: true }, name: "Zz" } });
  const sent = w.rpc.at(-1).args;
  check("save_person (change): only the known keys go through, no passcode is made", st === 200 && d.passcode === undefined && JSON.stringify(Object.keys(sent.p_person).sort()) === JSON.stringify(["active", "name", "person_id", "rep", "role"])
    && sent.p_person.active === true && sent.p_person.rep === "" && sent.p_hash === undefined, sent);
  // "Sells": passed through as a boolean, only a real true is true; absent stays absent
  for (const [given, want] of [[true, true], [false, false], ["true", false], [1, false], [null, false]]) {
    [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, sells: given } });
    check("save_person: sells " + JSON.stringify(given) + " goes through as " + want, st === 200 && w.rpc.at(-1).args.p_person.sells === want
      && JSON.stringify(Object.keys(w.rpc.at(-1).args.p_person).sort()) === JSON.stringify(["person_id", "sells"]), w.rpc.at(-1));
  }
  check("save_person: no sells sent, none passed on", !("sells" in sent.p_person), sent);
  [st, d] = await w.post({ action: "save_person", token, person: { name: "Zz Seller", sells: true, rep: "Zz S." } });
  check("save_person (add): sells goes through with the new person", st === 200 && w.rpc.at(-1).args.p_person.sells === true && typeof w.rpc.at(-1).args.p_hash === "string", w.rpc.at(-1).args.p_person);
  w.script.acc_save_person = { __refuse: "Someone else already has that sales rep name." };
  [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, sells: true } });
  check("save_person: the database's refusal of a seller's name comes back as 409 with its sentence", st === 409 && d.error === "Someone else already has that sales rep name.", d);
  w.script.acc_save_person = (a) => ({ person_id: a.p_person.person_id || UID, got: a });
  [st, d] = await w.post({ action: "save_person", token, person: [1, 2] });
  check("save_person: person must be an object", st === 400, d);

  // ---- save_person since wave 6: what the form had seen, no copying of rights, switching off by its own action
  let n0 = w.rpc.length;
  [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, role: "Lead", was: { role: "Rep\u0000", rep: null, sells: true, name: "Zz", can_view_cost: true } } });
  check("save_person: \"was\" goes through with role, rep and sells, and nothing else", st === 200 && JSON.stringify(w.rpc.at(-1).args.p_person) === JSON.stringify({ person_id: UID, role: "Lead", was: { role: "Rep", rep: null, sells: true } }), w.rpc.at(-1).args.p_person);
  [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, role: "Lead", was: { role: "Rep" } } });
  check("save_person: only what \"was\" names", st === 200 && JSON.stringify(w.rpc.at(-1).args.p_person.was) === JSON.stringify({ role: "Rep" }), w.rpc.at(-1).args.p_person);
  [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, role: "Lead" } });
  check("save_person: no \"was\" sent (the old page), none passed on", st === 200 && !("was" in w.rpc.at(-1).args.p_person), w.rpc.at(-1).args.p_person);
  n0 = w.rpc.length;
  const badWas = [];
  for (const was of [null, "Rep", 7, true, ["Rep"], { role: 5 }, { rep: { a: 1 } }, { sells: "true" }, { sells: null }, { role: ["x"] }]) badWas.push((await w.post({ action: "save_person", token, person: { person_id: UID, role: "Lead", was } }))[0]);
  check("save_person: a \"was\" of another shape is 400 and never reaches the database (it would save unprotected)", badWas.every((x) => x === 400) && w.rpc.length === n0, badWas);
  w.script.acc_save_person = { __refuse: "Somebody else has changed this person. Look at it again." };
  [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, role: "Lead", was: { role: "Rep" } } });
  check("save_person: somebody else was faster: 409 with the database's sentence", st === 409 && d.error === "Somebody else has changed this person. Look at it again.", d);
  w.script.acc_save_person = (a) => ({ person_id: a.p_person.person_id || UID, got: a });
  n0 = w.rpc.length;
  const copies = [];
  for (const copy_from of [UID, "nobody", 5, { a: 1 }, true]) for (const who of [{ name: "Zz New" }, { person_id: UID }]) copies.push(await w.post({ action: "save_person", token, person: { ...who, copy_from } }));
  check("save_person: copy_from with a value is refused, for a new person and for one who is there; no passcode is made, nothing reaches the database",
    copies.every(([x, b]) => x === 409 && b.error === "Rights are given one by one. Add the person without them." && !("passcode" in b)) && w.rpc.length === n0, copies);
  for (const none of [null, ""]) {
    [st, d] = await w.post({ action: "save_person", token, person: { name: "Zz New", copy_from: none } });
    check("save_person: copy_from " + JSON.stringify(none) + " is no copying, and is not passed on", st === 200 && !("copy_from" in w.rpc.at(-1).args.p_person), d);
  }
  n0 = w.rpc.length;
  const offs = [];
  for (const active of [false, null, "false", "true", 0, 1]) offs.push(await w.post({ action: "save_person", token, person: { person_id: UID, active } }));
  offs.push(await w.post({ action: "save_person", token, person: { name: "Zz New", active: false } }));
  check("save_person: nobody is switched off here, only by switch_off", offs.every(([x, b]) => x === 409 && b.error === "Use Switch off.") && w.rpc.length === n0, offs);
  [st, d] = await w.post({ action: "save_person", token, person: { person_id: UID, active: true } });
  check("save_person: switching on goes through", st === 200 && w.rpc.at(-1).args.p_person.active === true, d);

  // ---- open tasks on switch-off
  const UID2 = "99999999-2222-4333-8444-555555555555";
  w.script.acc_tasks_of = (a) => (a.p_take ? { owns: 3, helps: 1, cannot_see: 2 } : { owns: 3, helps: 1 });
  [st, d] = await w.post({ action: "tasks_of", token, person_id: UID.toUpperCase() });
  check("tasks_of: the counts, asked in the session's name, no taker sent as null", st === 200 && d.owns === 3 && d.helps === 1 && !("cannot_see" in d)
    && JSON.stringify(w.rpc.at(-1)) === JSON.stringify({ fn: "acc_tasks_of", args: { p_actor: "Zz Boss", p_person: UID, p_take: null } }), w.rpc.at(-1));
  [st, d] = await w.post({ action: "tasks_of", token, person_id: UID, take_id: UID2 });
  check("tasks_of with a taker: the taker goes through, cannot_see comes back", st === 200 && d.cannot_see === 2 && w.rpc.at(-1).args.p_take === UID2, d);
  let b4 = w.rpc.length;
  [st, d] = await w.post({ action: "tasks_of", token, person_id: "x" });
  const badTake = await w.post({ action: "tasks_of", token, person_id: UID, take_id: "nobody" });
  check("tasks_of: a bad person or taker reference never reaches the database", st === 400 && badTake[0] === 400 && w.rpc.length === b4, [d, badTake]);
  w.script.acc_switch_off = (a) => ({ person: { person_id: a.p_person, active: false }, moved: a.p_take ? 3 : 0, unassigned: a.p_take ? 0 : 3, helper_cleared: 1 });
  [st, d] = await w.post({ action: "switch_off", token, person_id: UID, take_id: UID2 });
  check("switch_off with a taker: the database's answer as it is", st === 200 && d.person.active === false && d.moved === 3 && d.unassigned === 0 && d.helper_cleared === 1
    && JSON.stringify(w.rpc.at(-1)) === JSON.stringify({ fn: "acc_switch_off", args: { p_actor: "Zz Boss", p_person: UID, p_take: UID2 } }), w.rpc.at(-1));
  for (const none of [undefined, null, ""]) {
    [st, d] = await w.post({ action: "switch_off", token, person_id: UID, take_id: none });
    check("switch_off with no taker (" + JSON.stringify(none) + "): null goes to the database", st === 200 && d.unassigned === 3 && w.rpc.at(-1).args.p_take === null, w.rpc.at(-1));
  }
  b4 = w.rpc.length;
  [st, d] = await w.post({ action: "switch_off", token, person_id: UID, take_id: 7 });
  check("switch_off: a taker that is not a reference never reaches the database", st === 400 && w.rpc.length === b4, d);
  w.script.acc_switch_off = { __refuse: "That person is switched off and cannot take tasks. Choose someone else." };
  [st, d] = await w.post({ action: "switch_off", token, person_id: UID, take_id: UID2 });
  w.script.acc_switch_off = { person: { person_id: UID, active: false }, moved: 0, unassigned: 0, helper_cleared: 0, devices_kept: 2, devices_gone: 1 };
  const kept = (await w.post({ action: "switch_off", token, person_id: UID }))[1];
  w.script.acc_tasks_of = { owns: 0, helps: 0, devices_kept: 2, devices_gone: 1 };
  const ask = (await w.post({ action: "tasks_of", token, person_id: UID }))[1];
  check("switch_off and tasks_of: the browsers that stay and those that go come through", [kept, ask].every((x) => x.devices_kept === 2 && x.devices_gone === 1), [kept, ask]);
  check("switch_off: the database's refusal comes back as 409 with its sentence", st === 409 && d.error === "That person is switched off and cannot take tasks. Choose someone else.", d);

  // ---- passcodes
  [st, d] = await w.post({ action: "save_person", token, person: { name: "Zz New", role: "Trainee" } });
  const add = w.rpc.at(-1).args;
  check("add: a passcode is generated — a word and four digits", st === 200 && /^[a-z]{4,8}\d{4}$/.test(d.passcode), d.passcode);
  check("add: the database gets its SHA-256 and an encrypted copy, never the passcode itself", add.p_hash === sha(d.passcode) && /^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/.test(add.p_enc) && !JSON.stringify(add).includes(d.passcode), add);
  const firstEnc = add.p_enc, firstCode = d.passcode;
  w.script.acc_passcode = firstEnc;
  [st, d] = await w.post({ action: "show_passcode", token, person_id: UID });
  check("show: the copy decrypts back to the passcode that was issued", st === 200 && d.passcode === firstCode && w.rpc.at(-1).fn === "acc_passcode", d);
  w.script.acc_set_passcode = (a, n) => (n <= 2 ? { __refuse: "That passcode is already in use. Generate another." } : { person_id: a.p_person });
  [st, d] = await w.post({ action: "new_passcode", token, person_id: UID });
  const tries = w.rpc.filter((r) => r.fn === "acc_set_passcode");
  check("new passcode: one already in use is replaced by another, until one is free", st === 200 && tries.length === 3 && new Set(tries.map((t) => t.args.p_hash)).size === 3 && tries[2].args.p_hash === sha(d.passcode), tries.length);
  check("new passcode: every copy is encrypted afresh", new Set(tries.map((t) => t.args.p_enc)).size === 3 && tries.every((t) => t.args.p_enc !== firstEnc));
  w.script.acc_set_passcode = { __refuse: "That person was not found." };
  [st, d] = await w.post({ action: "new_passcode", token, person_id: UID });
  check("new passcode: another refusal is passed on at once, no retry", st === 409 && /not found/.test(d.error) && w.rpc.filter((r) => r.fn === "acc_set_passcode").length === 4, d);
  const seen = new Set(); let shape = true;
  w.script.acc_set_passcode = (a) => ({ person_id: a.p_person });
  for (let i = 0; i < 40; i++) { const r = (await w.post({ action: "new_passcode", token, person_id: UID }))[1]; seen.add(r.passcode); shape = shape && /^[a-z]{4,8}\d{4}$/.test(r.passcode) && !/delardi|boss|zz/i.test(r.passcode); }
  check("generated passcodes differ and carry nothing of the person or the company", shape && seen.size >= 39, seen.size);
  w.script.acc_passcode = { __refuse: "This passcode was set earlier and cannot be shown. Issue a new one." };
  [st, d] = await w.post({ action: "show_passcode", token, person_id: UID });
  check("show: a passcode from before the tool is refused in the database's words", st === 409 && /set earlier/.test(d.error), d);

  w.script.acc_passcode = { __refuse: "An administrator's passcode cannot be shown. Issue a new one." };
  [st, d] = await w.post({ action: "show_passcode", token, person_id: UID });
  check("show: another administrator's passcode is refused in the database's words, and no passcode is in the answer", st === 409 && d.error === "An administrator's passcode cannot be shown. Issue a new one." && Object.keys(d).length === 1, d);

  // ---- the key
  const w2 = world({ ...ENV, ACCESS_PASSCODE_KEY: "another-long-enough-secret-9876543210" });
  const t2 = await w2.login();
  w2.script.acc_passcode = firstEnc;
  [st, d] = await w2.post({ action: "show_passcode", token: t2, person_id: UID });
  check("a copy made under another key cannot be read, and that is said plainly", st === 409 && /can no longer be shown/.test(d.error), d);
  for (const key of [undefined, "short"]) {
    const w3 = world({ ...ENV, ACCESS_PASSCODE_KEY: key });
    const t3 = await w3.login();
    [st, d] = await w3.post({ action: "health" });
    const noKey = st === 200 && d.passcode_key === false;
    w3.script.acc_snapshot = { me: {} };
    const snap = (await w3.post({ action: "snapshot", token: t3 }))[1];
    const n = w3.rpc.length;
    const a = await w3.post({ action: "new_passcode", token: t3, person_id: UID });
    const b = await w3.post({ action: "save_person", token: t3, person: { name: "Zz" } });
    const c = await w3.post({ action: "show_passcode", token: t3, person_id: UID });
    check("no key (" + (key || "unset") + "): nothing is issued or shown, nothing reaches the database, and the page is told", noKey && snap.passcode_key === false && [a, b, c].every(([s, x]) => s === 409 && /passcode key is not set up/.test(x.error)) && w3.rpc.length === n, [a, b, c]);
    w3.script.acc_save_person = (x) => ({ person_id: x.p_person.person_id });
    [st, d] = await w3.post({ action: "save_person", token: t3, person: { person_id: UID, role: "x" } });
    check("no key (" + (key || "unset") + "): everything else still works", st === 200, d);
  }

  // ---- logins
  w.script.acc_logins = (a) => ({ days: a.p_days });
  [st, d] = await w.post({ action: "logins", token, days: 90 });
  const d2 = (await w.post({ action: "logins", token, days: "all" }))[1];
  check("logins: the days asked for, 30 when it is not a whole number", st === 200 && d.days === 90 && d2.days === 30, [d, d2]);
  // ---- devices and notices
  const last = () => w.rpc.at(-1);
  w.script.dev_list = [{ id: 7, name: null, label: "Zz Tablet", people: ["Zz Boss"] }];
  [st, d] = await w.post({ action: "devices", token });
  check("devices: dev_list in the session's name, the list as the database gave it", st === 200 && Array.isArray(d) && d[0].id === 7 && last().fn === "dev_list" && last().args.p_actor === "Zz Boss", [st, d, last()]);
  [st, d] = await w.post({ action: "devices" });
  const nBefore = w.rpc.length;
  check("devices: no token is 401 and nothing reaches the database", st === 401 && w.rpc.length === nBefore, d);
  w.script.dev_rename = null;
  [st, d] = await w.post({ action: "device_rename", token, id: 7, name: "Counter iPad" });
  check("device_rename: id, name and the actor go through", st === 200 && last().fn === "dev_rename" && last().args.p_id === 7 && last().args.p_name === "Counter iPad" && last().args.p_actor === "Zz Boss", [st, d, last()]);
  [st, d] = await w.post({ action: "device_rename", token, id: 7, name: "" });
  check("device_rename: an empty name goes through (it clears the name)", st === 200 && last().args.p_name === "", [st, d, last()]);
  [st, d] = await w.post({ action: "device_rename", token, id: 7, name: null });
  check("device_rename: a null name clears too", st === 200 && last().args.p_name === "", [st, d, last()]);
  const n1 = w.rpc.length;
  const bad = [];
  for (const id of [0, -1, 1.5, "7", null, undefined, "x", 1e30]) bad.push((await w.post({ action: "device_rename", token, id, name: "A" }))[0]);
  bad.push((await w.post({ action: "device_rename", token, id: 7, name: 5 }))[0]);
  bad.push((await w.post({ action: "device_rename", token, id: 7, name: "x".repeat(201) }))[0]);
  bad.push((await w.post({ action: "device_forget", token, id: "7" }))[0]);
  bad.push((await w.post({ action: "device_forget", token, id: 0 }))[0]);
  check("device_rename / device_forget: a bad id, a non-string name or one over 200 characters is 400 and never reaches the database", bad.every((x) => x === 400) && w.rpc.length === n1, bad);
  [st, d] = await w.post({ action: "device_rename", token, id: 7, name: "x".repeat(200) });
  check("device_rename: 200 characters is allowed", st === 200, d);
  w.script.dev_forget = null;
  [st, d] = await w.post({ action: "device_forget", token, id: 7 });
  check("device_forget: id and the actor go through", st === 200 && last().fn === "dev_forget" && last().args.p_id === 7 && last().args.p_actor === "Zz Boss", [st, d, last()]);
  w.script.dev_forget = { __refuse: "That device is not on the list." };
  [st, d] = await w.post({ action: "device_forget", token, id: 8 });
  check("device_forget: a refusal is 409 with the database's sentence", st === 409 && /not on the list/.test(d.error), [st, d]);
  w.script.dev_list = { __refuse: "This account does not have access to the Access tool." };
  [st, d] = await w.post({ action: "devices", token });
  check("devices: lost access is the database's refusal, 403, so the page locks", st === 403, [st, d]);

  w.script.ntc_list = (a) => ({ unread: 2, rows: [], got: a });
  [st, d] = await w.post({ action: "notices", token });
  check("notices: no kind → null, no limit → 100, in the session's name", st === 200 && d.unread === 2 && last().fn === "ntc_list" && last().args.p_kind === null && last().args.p_limit === 100 && last().args.p_actor === "Zz Boss", [st, d, last()]);
  [st, d] = await w.post({ action: "notices", token, kind: "new_device", limit: 100 });
  check("notices: kind and limit go through", st === 200 && last().args.p_kind === "new_device" && last().args.p_limit === 100, last());
  [st, d] = await w.post({ action: "notices", token, kind: "", limit: "many" });
  check("notices: an empty kind is no filter; a limit that is not a number is the default 100", st === 200 && last().args.p_kind === null && last().args.p_limit === 100, last());
  const lims = [];
  for (const limit of [0, -5, 201, 1e12, Infinity, 3.9, 200, 1]) { await w.post({ action: "notices", token, limit }); lims.push(last().args.p_limit); }
  check("notices: a limit is clamped to 1..200; out of range is 100, never a huge number", JSON.stringify(lims) === JSON.stringify([100, 100, 100, 100, 100, 3, 200, 1]), lims);
  [st, d] = await w.post({ action: "device_rename", token, id: 7, name: "A\u0000B" });
  await w.post({ action: "notices", token, kind: "new\u0000_device" });
  check("device_rename and notices: NUL characters are stripped", w.rpc.filter((r) => r.fn === "dev_rename").at(-1).args.p_name === "AB" && last().args.p_kind === "new_device", last());
  const n2 = w.rpc.length;
  const bad2 = [(await w.post({ action: "notices", token, kind: "k".repeat(61) }))[0], (await w.post({ action: "notices", token, kind: { a: 1 } }))[0]];
  check("notices: a kind that is not a short string is 400, nothing reaches the database", bad2.every((x) => x === 400) && w.rpc.length === n2, bad2);
  check("notices: no \"before\" sent, none passed on (the database's default)", w.rpc.filter((r) => r.fn === "ntc_list").every((r) => !("p_before" in r.args)), last());
  [st, d] = await w.post({ action: "notices", token, before: null });
  check("notices: before null is none", st === 200 && !("p_before" in last().args), last());
  [st, d] = await w.post({ action: "notices", token, kind: "new_device", before: 17 });
  check("notices: before goes through, with the kind", st === 200 && last().args.p_before === 17 && last().args.p_kind === "new_device" && last().args.p_limit === 100, last());
  const n4 = w.rpc.length, bad4 = [];
  for (const before of [0, -1, 1.5, "17", {}, 1e30, true]) bad4.push((await w.post({ action: "notices", token, before }))[0]);
  check("notices: a \"before\" that is no notice number is 400, nothing reaches the database", bad4.every((x) => x === 400) && w.rpc.length === n4, bad4);
  w.script.ntc_list = { __refuse: "This account does not have access to the Access tool." };
  [st, d] = await w.post({ action: "notices", token });
  check("notices: lost access is 403", st === 403, [st, d]);
  w.script.ntc_read = (a) => 3;
  [st, d] = await w.post({ action: "notices_read", token });
  check("notices_read: no ids → p_ids null (every unread one), the count comes back", st === 200 && d.changed === 3 && last().fn === "ntc_read" && last().args.p_ids === null && last().args.p_actor === "Zz Boss", [st, d, last()]);
  [st, d] = await w.post({ action: "notices_read", token, ids: [4, 5] });
  check("notices_read: the ids go through", st === 200 && JSON.stringify(last().args.p_ids) === "[4,5]", last());
  const n3 = w.rpc.length;
  const bad3 = [];
  for (const ids of [[0], [1.5], ["a"], "4", [null], 4, [] .concat(Array(501).fill(1))]) bad3.push((await w.post({ action: "notices_read", token, ids }))[0]);
  check("notices_read: ids that are not a short list of positive integers are 400, nothing reaches the database", bad3.every((x) => x === 400) && w.rpc.length === n3, bad3);
  [st, d] = await w.post({ action: "notices_read", token, ids: [] });
  check("notices_read: an empty list marks nothing (it is not 'all')", st === 200 && JSON.stringify(last().args.p_ids) === "[]", last());
  // ---- history (wave 6)
  w.script.acc_history = { total: 277, rows: [{ log_id: 5 }] };
  [st, d] = await w.post({ action: "history", token });
  check("history: everybody's, from the newest, in the session's name", st === 200 && d.total === 277 && d.rows[0].log_id === 5 && JSON.stringify(last()) === JSON.stringify({ fn: "acc_history", args: { p_actor: "Zz Boss", p_person: null, p_before: null } }), [d, last()]);
  [st, d] = await w.post({ action: "history", token, person_id: UID.toUpperCase(), before: 5 });
  check("history: one person's, older than a line", st === 200 && last().args.p_person === UID && last().args.p_before === 5, last());
  const n5 = w.rpc.length, bad5 = [];
  for (const x of [{ person_id: "x" }, { person_id: 7 }, { before: "5" }, { before: 0 }, { before: 1.5 }, { before: {} }]) bad5.push((await w.post({ action: "history", token, ...x }))[0]);
  check("history: a bad person or line number is 400, nothing reaches the database", bad5.every((x) => x === 400) && w.rpc.length === n5, bad5);

  // ---- this_device (wave 6)
  const marker = "0123456789abcdef".repeat(4);
  w.script.dev_this = { id: 7 };
  [st, d] = await w.post({ action: "this_device", token, marker });
  check("this_device: the number, and only that", st === 200 && JSON.stringify(d) === '{"id":7}', d);
  check("this_device: the database gets the marker's SHA-256 (as the home service makes it) and the session's name", JSON.stringify(last()) === JSON.stringify({ fn: "dev_this", args: { p_actor: "Zz Boss", p_marker_hash: sha(marker) } }), last());
  [st, d] = await w.post({ action: "this_device", token, marker: marker.toUpperCase() });
  check("this_device: capitals are the same marker", st === 200 && last().args.p_marker_hash === sha(marker), last());
  w.script.dev_this = { id: null };
  [st, d] = await w.post({ action: "this_device", token, marker });
  check("this_device: not remembered: null", st === 200 && JSON.stringify(d) === '{"id":null}', d);
  const n6 = w.rpc.length, bad6 = [];
  for (const m of [undefined, null, "", marker.slice(1), marker + "0", marker.slice(1) + "g", " " + marker.slice(1), marker + "\n", " " + marker, 7, [marker], { marker }]) bad6.push(await w.post({ action: "this_device", token, marker: m }));
  check("this_device: anything but exactly 64 hex characters is 400, says nothing back of it and never reaches the database",
    bad6.every(([x, b]) => x === 400 && JSON.stringify(b) === '{"error":"That is not a valid device marker."}') && w.rpc.length === n6, bad6);
  w.script.dev_this = { __refuse: "relation missing", code: "42P01" };
  [st, d] = await w.post({ action: "this_device", token, marker });
  check("this_device: a fault is a 500 with no detail", st === 500 && d.error === "Something went wrong on the server.", d);
  check("this_device: the marker is in no log line and in no call to the database", w.errors.length > 0 && !w.errors.join(" ").toLowerCase().includes(marker.slice(0, 20)) && !JSON.stringify(w.rpc).toLowerCase().includes(marker), w.errors.at(-1));

  // a valid Access session whose person is not an administrator: the database refuses every function
  const w5 = world(ENV); const t5 = await w5.login();
  const NOPE = { __refuse: "This account does not have access to the Access tool." };
  for (const f of ["dev_list", "dev_rename", "dev_forget", "ntc_list", "ntc_read", "acc_history", "dev_this"]) w5.script[f] = NOPE;
  const outs = [];
  for (const [a, extra] of [["devices", {}], ["device_rename", { id: 1, name: "x" }], ["device_forget", { id: 1 }], ["notices", {}], ["notices_read", {}], ["notices", { before: 3 }], ["history", {}], ["history", { person_id: UID }], ["this_device", { marker }]]) outs.push(await w5.post({ action: a, token: t5, ...extra }));
  check("a person who is not an administrator: each of these actions is refused (403), and the answer holds only the sentence", outs.every(([x, b]) => x === 403 && JSON.stringify(Object.keys(b)) === '["error"]') && w5.rpc.length === 9, outs);
  const w4 = world(ENV); const t4 = await w4.login();
  w4.script.dev_list = []; w4.script.ntc_list = { unread: 0, rows: [] }; w4.script.ntc_read = 0;
  const ans = [];
  for (const [a, extra] of [["devices", {}], ["device_rename", { id: 1, name: "x" }], ["device_forget", { id: 1 }], ["notices", {}], ["notices_read", {}], ["history", {}], ["this_device", { marker }]]) {
    w4.sessions[0].tools = ["tasks"];
    ans.push((await w4.post({ action: a, token: t4, ...extra }))[0]);
  }
  check("these actions need an Access session: another tool's token is 401 and nothing is read", ans.every((x) => x === 401) && w4.rpc.length === 0, ans);
  [st, d] = await w.post({ action: "drop_everything", token });
  check("an unknown action: 400", st === 400, d);

  // Every sentence with which the database or the service refuses what the page can ask has its Russian (words.js and the screens'
  // own files). Left out: a sentence only a broken caller could get, never this page.
  const ROOT = path.join(__dirname, "..", "..", ".."), read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8"), said = new Set();
  for (const f of fs.readdirSync(path.join(ROOT, "db/functions")).filter((x) => /^(acc|dev|ntc)_/.test(x))) for (const m of read("db/functions/" + f).matchAll(/raise exception '((?:[^']|'')*)'/g)) said.add(m[1].replace(/''/g, "'"));
  for (const m of read("access/src/api/index.ts").matchAll(/HttpErr\(\s*4\d\d\s*,\s*"((?:[^"\\]|\\.)*)"/g)) said.add(m[1]);
  for (const m of read("access/src/api/index.ts").matchAll(/^const (?:MSG_\w+|NO_\w+) = "([^"]*)";/gm)) said.add(m[1]);
  const NEVER = ["person must be an object.", "A new person needs a passcode.", "A passcode is needed.", "ids must be a short list of notice numbers.", "was must hold the role, sales rep name and Sells as the form had seen them.",
    "That is not a valid notice kind.", "A device name must be text.", "acc_person_of: the kind is seller or person", "acc_fill_seller_list_links: not made for %", "%"];
  const pageWords = fs.readdirSync(path.join(ROOT, "access/src")).filter((x) => x.endsWith(".js")).map((x) => read("access/src/" + x)).concat(read("ui/hub.js"), read("ui/shell.js")).join("\n");
  const bare = [...said].filter((x) => !NEVER.includes(x) && !new RegExp("(?:" + [JSON.stringify(x), "'" + x + "'"].map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + "):\\s*[\"'][^\n]*[а-яё]", "i").test(pageWords));
  check("every refusal the page can meet has its Russian", said.size > 30 && bare.length === 0, bare);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
