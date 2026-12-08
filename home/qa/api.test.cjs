// Checks for hub-api (home/api/index.ts) without Deno or a database: compiled with esbuild and run in Node against a
// stand-in for PostgREST. The rules (which tools, the log line) are in the database and tested there
// (db/tests/hub_t1_single_login.sql).  Run from the repository root:  node home/qa/api.test.cjs
const esbuild = require("esbuild");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), vm = require("vm");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + JSON.stringify(detail) : "")); };
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const js = esbuild.transformSync(fs.readFileSync(path.join(__dirname, "..", "api", "index.ts"), "utf8").replace(/^import .*$/m, ""), { loader: "ts", format: "cjs" }).code;
const OURS = "https://alexdelardi.github.io";
// hub_tools answers each tool once, under its id (20261216_tool_4_tools_by_id.sql); old labels are still accepted as input.
const ALL = { registry: true, inventory: true, crm: true, catalogue: true, tasks: true, performance: true, access: true, crm_edit: true, catalogue_manage: true };
const REGISTRY = [["registry", ["sales"], "Cash Registry"], ["inventory", ["stock"], "Inventory Management"], ["crm", [], "CRM"], ["catalogue", [], "Catalogue"], ["tasks", [], "Task Manager"], ["performance", ["perf"], "Performance Dashboard"], ["access", [], "Access Management"]]
  .map(([id, aliases, en]) => ({ id, aliases, name: { en, ru: en }, short: { en: id, ru: id }, desc: { en: "d", ru: "d" }, art: "a", no_right: { en: "n", ru: "n" } }));
function world() {
  const w = { users: [{ name: "Zz Boss", hash: sha("boss-code"), active: true }, { name: "Zz Rep", hash: sha("rep-code"), active: true }, { name: "Zz Gone", hash: sha("gone-code"), active: false }],
    tools: { "Zz Boss": ALL, "Zz Rep": Object.assign({}, ALL, { inventory: false, performance: false, access: false }) }, sessions: [], rpc: [], handler: null, asked: [], reqs: [], gate: null, check: null, records: [], tries: [], calls: 0, devices: new Set(), unread: {}, unreadFail: false, newDevice: null, registryFail: false, news: [], newsFail: false, recent: [], recentFail: false, seen: [] };
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => (body === undefined ? "" : JSON.stringify(body)) });
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), p = u.pathname.replace("/rest/v1/", ""), q = u.searchParams, body = init.body ? JSON.parse(init.body) : null;
    w.calls++; w.reqs.push({ p, method: init.method || "GET", token: q.get("token") });
    if (init.headers.apikey !== "service-key") return res(401, { message: "no key" });
    if (p === "rpc/hub_tools") { w.rpc.push({ fn: "hub_tools", args: body }); if (w.toolsFail) return res(500, { message: "boom" }); return res(200, w.tools[body.p_name] || null); }
    if (p === "rpc/hub_open") { w.rpc.push({ fn: "hub_open", args: body }); const rt = REGISTRY.find((t) => t.id === body.p_tool || t.aliases.includes(body.p_tool)); if (!rt) return res(400, { code: "P0001", message: "That is not a tool." }); return res(200, !!(w.tools[body.p_name] || {})[rt.id]); }
    // the tool table and the announcements (database functions hub_registry, news_unseen, news_seen)
    if (p === "rpc/hub_registry") { w.rpc.push({ fn: "hub_registry", args: body }); if (w.registryFail) return res(500, { message: "boom" }); return res(200, REGISTRY); }
    if (p === "rpc/news_unseen") { w.rpc.push({ fn: "news_unseen", args: body }); if (w.newsFail) return res(500, { message: "boom" }); return res(200, w.news); }
    if (p === "rpc/news_recent") { w.rpc.push({ fn: "news_recent", args: body }); if (w.recentFail) return res(500, { message: "boom" }); return res(200, w.recent); }
    if (p === "rpc/news_seen") { w.rpc.push({ fn: "news_seen", args: body }); w.seen.push(body); return res(200, body.p_ids.length); }
    // the three database rules of the sign-in plan; w.gate / w.check force an answer, otherwise they work from the world
    if (p === "rpc/ses_check") {
      w.rpc.push({ fn: "ses_check", args: body });
      if (w.check) return res(200, w.check);
      const s = w.sessions.find((x) => x.token === body.p_token && x.shared);
      if (!s) return res(200, { ok: false, reason: "unknown" });
      if (Date.parse(s.expires_at) <= Date.now()) return res(200, { ok: false, reason: "expired" });
      return res(200, { ok: true, name: s.display_name, expires_at: s.expires_at });
    }
    if (p === "rpc/ses_gate") {
      w.rpc.push({ fn: "ses_gate", args: body });
      if (w.gate === "error") return res(500, { message: "boom" });
      if (w.gate) return res(200, w.gate);
      // a try is reserved as wrong the moment it is let in; ten reserved-and-unsettled-or-wrong tries pause the address
      if (w.tries.filter((t) => t.ip === body.p_ip && !t.ok).length >= 10) return res(200, { allowed: false, scope: "address" });
      const t = { id: 1000 + w.tries.length, ip: body.p_ip, ok: false }; w.tries.push(t);
      return res(200, { allowed: true, try: t.id, device: !!body.p_device && w.devices.has(body.p_device) });
    }
    if (p === "rpc/ses_settle") {
      w.rpc.push({ fn: "ses_settle", args: body }); w.records.push(body);
      const t = w.tries.find((x) => x.id === body.p_try); if (t && body.p_ok) t.ok = true;
      // the database remembers a new marker only on a right passcode; w.newDevice forces the answer (a race)
      let nd = !!(body.p_ok && body.p_new_marker_hash);
      if (w.newDevice !== null) nd = w.newDevice;
      if (nd && body.p_new_marker_hash) w.devices.add(body.p_new_marker_hash);
      return res(200, { new_device: nd });
    }
    if (p === "rpc/ntc_unread") {
      w.rpc.push({ fn: "ntc_unread", args: body });
      if (w.unreadFail) return res(500, { message: "boom" });
      return res(200, w.unread[body.p_name] || 0);
    }
    // the passcode lookup: only by signin_hash
    if (p === "board_users" && q.get("signin_hash")) {
      w.asked.push("signin_hash");
      return res(200, w.users.filter((x) => "eq." + x.hash === q.get("signin_hash") && x.active));
    }
    if (p === "board_users") return res(200, [{ name: "x" }]);
    if (p === "editor_sessions" && init.method === "POST") { w.sessions.push(body); return res(201); }
    if (p === "editor_sessions" && init.method === "DELETE") { w.sessions = w.sessions.filter((s) => !("eq." + s.token === q.get("token") && q.get("shared") === "is.true" && s.shared)); return res(204); }
    if (p === "editor_sessions") return res(200, w.sessions.filter((s) => "eq." + s.token === q.get("token")));
    return res(404, { message: "unknown path " + p });
  };
  const env = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
  w.clockSkew = 0;
  const Clock = class extends Date { constructor(...a) { if (a.length) super(...a); else super(Date.now() + w.clockSkew); } static now() { return Date.now() + w.clockSkew; } };
  vm.runInNewContext(js, { Date: Clock, Deno: { env: { get: (k) => env[k] }, serve: (h) => { w.handler = h; } }, fetch: w.fetch, crypto: globalThis.crypto, TextEncoder, TextDecoder, URL, Response, Request, console: { error() {} },
    Uint8Array, module: { exports: {} }, exports: {} });
  // every request carries an Origin the test chooses: ours by default, null for none
  w.post = async (body, ip, origin) => {
    const headers = { "content-type": "application/json", "x-forwarded-for": ip || "203.0.113.1" };
    if (origin !== null) headers.origin = origin || OURS;
    const r = await w.handler(new Request("https://x/functions/v1/hub-api", { method: "POST", headers, body: JSON.stringify(body) }));
    w.last = r; return [r.status, await r.json()];
  };
  // a request with exactly the headers and body the test gives
  w.raw = async (method, headers, text) => { const r = await w.handler(new Request("https://x/functions/v1/hub-api", { method, headers, body: text })); w.last = r; return r; };
  return w;
}
(async () => {
  let w = world();
  let [st, d] = await w.post({ action: "health" });
  check("health answers", st === 200 && d.ok === true, d);
  [st, d] = await w.post({ action: "unlock", passcode: "nope" });
  check("unlock: a wrong passcode is refused and counted", st === 401 && w.records.length === 1 && w.records[0].p_ok === false && w.records[0].p_try === w.tries[0].id && w.sessions.length === 0, d);
  [st, d] = await w.post({ action: "unlock", passcode: "gone-code" });
  check("unlock: a switched-off login is refused like a wrong passcode", st === 401 && /not right/.test(d.error) && w.sessions.length === 0, d);
  [st, d] = await w.post({ action: "unlock", passcode: "rep-code" }, "203.0.113.9");
  const s0 = w.sessions[0] || {};
  check("unlock: any active login gets a session, with their tools", st === 200 && d.name === "Zz Rep" && /^[0-9a-f]{64}$/.test(d.token) && d.tools.registry === true && d.tools.inventory === false && !("sales" in d.tools) && !("stock" in d.tools), d);
  check("unlock: the session is shared, carries every tool's flag and nothing about the retired Board, and the address", s0.shared === true && s0.ip === "203.0.113.9" && !("can_view_board" in s0)
    && ["can_use_sales", "can_use_stock", "can_use_perf", "can_use_tasks", "can_use_access", "can_view_crm", "can_edit_crm", "can_view_catalogue"].every((k) => s0[k] === true), s0);
  check("unlock: 8 hours", Math.abs(Date.parse(d.expires_at) - Date.now() - 8 * 3600e3) < 5000);
  const token = d.token;
  [st, d] = await w.post({ action: "me", token });
  check("me: name and tools as they stand now", st === 200 && d.name === "Zz Rep" && d.tools.crm === true && d.tools.access === false, d);
  w.tools["Zz Rep"].crm = false;
  [st, d] = await w.post({ action: "me", token });
  check("me: a right taken away shows at once", d.tools.crm === false, d);
  [st, d] = await w.post({ action: "open", token, tool: "sales" }, "203.0.113.7");
  const o = w.rpc.filter((r) => r.fn === "hub_open").pop();
  check("open: logged for the session's person with the address", st === 200 && d.allowed === true && o.args.p_name === "Zz Rep" && o.args.p_tool === "sales" && o.args.p_ip === "203.0.113.7", d);
  [st, d] = await w.post({ action: "open", token, tool: "stock" });
  check("open: a tool they may not open comes back not allowed", st === 200 && d.allowed === false, d);
  [st, d] = await w.post({ action: "open", token, tool: "board" });
  check("open: only tools", st === 400, d);
  for (const a of ["me", "open"]) {
    [st, d] = await w.post({ action: a, tool: "sales" });
    check(a + ": no token, no answer", st === 401, d);
    [st, d] = await w.post({ action: a, tool: "sales", token: "x".repeat(64) });
    check(a + ": an unknown token is refused", st === 401, d);
  }
  w.sessions.push({ token: "t".repeat(64), display_name: "Zz Boss", expires_at: new Date(Date.now() + 3600e3).toISOString(), shared: false, can_use_sales: true });
  [st, d] = await w.post({ action: "me", token: "t".repeat(64) });
  check("me: a tool's own session is not a home-page session", st === 401, d);
  [st, d] = await w.post({ action: "lock", token: "t".repeat(64) });
  check("lock: cannot end a tool's own session", st === 200 && w.sessions.some((s) => s.token === "t".repeat(64)));
  w.sessions.push({ token: "e".repeat(64), display_name: "Zz Boss", expires_at: new Date(Date.now() - 1000).toISOString(), shared: true });
  [st, d] = await w.post({ action: "me", token: "e".repeat(64) });
  check("me: an expired session is refused", st === 401 && /expired/.test(d.error), d);
  delete w.tools["Zz Rep"];
  [st, d] = await w.post({ action: "me", token });
  check("me: switched off since sign-in: the session is over", st === 401, d);
  [st, d] = await w.post({ action: "lock", token });
  check("lock: ends the session", st === 200 && !w.sessions.some((s) => s.token === token), d);
  [st, d] = await w.post({ action: "me", token });
  check("lock: the token no longer works", st === 401, d);
  [st, d] = await w.post({ action: "lock" });
  check("lock: nothing to end is not an error", st === 200, d);
  w = world();
  for (let i = 0; i < 10; i++) await w.post({ action: "unlock", passcode: "bad" + i }, "198.51.100.9");
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" }, "198.51.100.9");
  check("unlock: ten wrong tries from one address shut it, even for the right passcode", st === 429 && d.error === "Too many wrong passcodes. Try again in 15 minutes." && w.sessions.length === 0, d);
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" }, "198.51.100.8");
  check("unlock: another address is not affected", st === 200, d);
  [st, d] = await w.post({ action: "nonsense", token: d.token });
  check("an unknown action is refused", st === 400, d);
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("unlock: looks the person up by signin_hash", st === 200 && w.asked.join() === "signin_hash", w.asked.join());
  // ---- session check, wrong-try gate and page origin (database rules ses_check / ses_gate / ses_record)
  w = world();
  [st, d] = await w.post({ action: "health" }, null, null);
  check("origin: health with no origin answers", st === 200 && d.ok === true && d.key === "legacy", d);
  w = world();
  [st, d] = await w.post({ action: "health" }, null, "https://evil.example");
  check("origin: a foreign origin is refused and the database is not touched", st === 403 && d.error === "Open the tools from the Delardi tools page." && w.calls === 0, [d, w.calls]);
  check("origin: the refusal names no allowed origin", !w.last.headers.get("access-control-allow-origin"));
  check("origin: the refusal still says Vary: Origin", w.last.headers.get("vary") === "Origin");
  [st, d] = await w.post({ action: "health" }, null, null);
  check("origin: an answer to a request with no origin says Vary: Origin and names no origin", w.last.headers.get("vary") === "Origin" && !w.last.headers.get("access-control-allow-origin"));
  let r2 = await w.handler(new Request("https://x/", { method: "OPTIONS", headers: { origin: "https://evil.example" } }));
  check("origin: OPTIONS from a foreign origin is refused", r2.status === 403 && !r2.headers.get("access-control-allow-origin"));
  r2 = await w.handler(new Request("https://x/", { method: "OPTIONS", headers: { origin: OURS } }));
  check("origin: OPTIONS from our page is answered with that origin", r2.status === 200 && r2.headers.get("access-control-allow-origin") === OURS && r2.headers.get("vary") === "Origin"
    && r2.headers.get("access-control-allow-methods") === "POST, OPTIONS" && r2.headers.get("access-control-allow-headers") === "authorization, x-client-info, apikey, content-type");
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("unlock: right passcode from our page is recorded as ok and answers with our origin", st === 200 && w.records.length === 1 && w.records[0].p_ok === true && w.records[0].p_try === w.tries[0].id && w.last.headers.get("access-control-allow-origin") === OURS && w.last.headers.get("vary") === "Origin", [d, w.records]);
  check("unlock: the gate is asked first with the address, the session carries last_tool home and last_seen_at now", w.rpc[0].fn === "ses_gate" && w.rpc[0].args.p_ip === "203.0.113.1" && w.rpc[w.rpc.length - 1].fn !== "ses_gate" && w.sessions[0].last_tool === "home" && typeof w.sessions[0].last_seen_at === "string" && Math.abs(Date.now() - Date.parse(w.sessions[0].last_seen_at)) < 5000, w.rpc[0]);
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" }, null, null);
  check("unlock: no origin is refused", st === 403 && w.sessions.length === 0 && w.calls === 0, d);
  w = world(); w.gate = { allowed: false, scope: "address" };
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("unlock: gate says address -> 429, no passcode lookup", st === 429 && d.error === "Too many wrong passcodes. Try again in 15 minutes." && w.asked.length === 0 && w.records.length === 0, d);
  w = world(); w.gate = { allowed: false, scope: "outside" };
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("unlock: gate says outside -> 429, no passcode lookup", st === 429 && d.error === "Sign-in is paused for 15 minutes. Try again later." && w.asked.length === 0, d);
  w = world(); w.gate = "error";
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("unlock: a database error from the gate fails closed", st >= 500 && w.sessions.length === 0 && w.asked.length === 0, d);
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  const tk = d.token;
  for (const a of ["me", "touch"]) {
    w.check = { ok: false, reason: "idle" };
    [st, d] = await w.post({ action: a, token: tk });
    check(a + ": idle -> 401 expired message", st === 401 && d.error === "Your session has expired. Sign in again.", d);
    w.check = { ok: false, reason: "expired" };
    [st, d] = await w.post({ action: a, token: tk });
    check(a + ": expired -> 401 expired message", st === 401 && d.error === "Your session has expired. Sign in again.", d);
    w.check = { ok: false, reason: "unknown" };
    [st, d] = await w.post({ action: a, token: tk });
    check(a + ": unknown -> 401 sign in", st === 401 && d.error === "Sign in to continue.", d);
  }
  w.check = null; w.rpc.length = 0;
  [st, d] = await w.post({ action: "touch", token: tk });
  check("touch: a valid session answers ok and is checked for home", st === 200 && d.ok === true && w.rpc[0].fn === "ses_check" && w.rpc[0].args.p_tool === "home" && w.rpc[0].args.p_token === tk, [d, w.rpc[0]]);
  await w.post({ action: "me", token: tk }); await w.post({ action: "open", token: tk, tool: "sales" }); await w.post({ action: "lock", token: tk });
  check("no action reads auth_attempts or looks a session up by token; only the insert and lock touch sessions",
    w.reqs.every((q) => q.p !== "auth_attempts" && !(q.p === "editor_sessions" && q.method === "GET")), w.reqs.map((q) => q.method + " " + q.p));
  // ---- origin table: look-alike and odd origins are refused for every method, before the database is touched
  for (const o of ["https://alexdelardi.github.io.evil.example", "http://alexdelardi.github.io", "https://ALEXDELARDI.github.io", "https://alexdelardi.github.io/", "null"]) {
    w = world();
    const rs = [await w.raw("GET", { origin: o }), await w.raw("OPTIONS", { origin: o }), await w.raw("POST", { origin: o, "content-type": "text/plain" }, "not json")];
    check("origin " + o + ": GET, OPTIONS and a non-JSON POST are all 403 with no database call and no allow-origin",
      rs.every((r) => r.status === 403 && !r.headers.get("access-control-allow-origin")) && w.calls === 0, [rs.map((r) => r.status), w.calls]);
  }
  // ---- no Origin header: the follow-up actions still work (scripts and the tools' own servers)
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  for (const b of [{ action: "me" }, { action: "touch" }, { action: "open", tool: "sales" }]) {
    [st, d] = await w.post(Object.assign({ token: w.sessions[0].token }, b), null, null);
    check(b.action + ": works with no Origin header", st === 200, d);
  }
  [st, d] = await w.post({ action: "lock", token: w.sessions[0].token }, null, null);
  check("lock: works with no Origin header", st === 200 && w.sessions.length === 0, d);
  // ---- the client address: only a real address is passed on; the caller cannot choose a label
  const ipSeen = async (headers) => { w = world(); await w.raw("POST", Object.assign({ origin: OURS, "content-type": "application/json" }, headers), JSON.stringify({ action: "unlock", passcode: "nope" })); return w.rpc.find((x) => x.fn === "ses_gate").args.p_ip; };
  const IPS = [
    ["cf-connecting-ip wins over x-forwarded-for", { "cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "198.51.100.7" }, "203.0.113.5"],
    ["x-forwarded-for: first entry", { "x-forwarded-for": "203.0.113.9, 198.51.100.1" }, "203.0.113.9"],
    ["x-forwarded-for: IPv6", { "x-forwarded-for": "2001:db8::1" }, "2001:db8::1"],
    ["x-forwarded-for: the word unknown", { "x-forwarded-for": "unknown" }, "unknown"],
    ["x-forwarded-for: empty", { "x-forwarded-for": "" }, "unknown"],
    ["x-forwarded-for: junk after an address", { "x-forwarded-for": "203.0.113.4.evil" }, "unknown"],
    ["x-forwarded-for: number out of range", { "x-forwarded-for": "1.2.3.256" }, "unknown"],
    ["x-forwarded-for: 200 characters", { "x-forwarded-for": "a".repeat(200) }, "unknown"],
    ["no address headers", {}, "unknown"],
  ];
  for (const [name, h, want] of IPS) { const got = await ipSeen(h); check("address: " + name, got === want, got); }
  // ---- device marker and unread notices count (database rules ses_gate(p_ip, p_device) / ses_settle / ntc_unread)
  const HEX64 = /^[0-9a-f]{64}$/;
  const gateOf = (x) => x.rpc.filter((r) => r.fn === "ses_gate").pop().args, settleOf = (x) => x.rpc.filter((r) => r.fn === "ses_settle").pop().args;
  w = world(); w.unread["Zz Boss"] = 3;
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  let ga = gateOf(w), se = settleOf(w);
  check("marker: no device sent -> gate asked with p_device null", ga.p_device === null && "p_device" in ga, ga);
  check("marker: a new marker (64 hex) comes back as device", st === 200 && HEX64.test(d.device) && d.device !== d.token, d);
  check("marker: settle has person, label and the SHA-256 of the returned marker", se.p_ok === true && se.p_person === "Zz Boss" && typeof se.p_label === "string" && se.p_label.length > 0 && se.p_new_marker_hash === sha(d.device), se);
  check("unread: sign-in answer carries notices_unread from ntc_unread", d.notices_unread === 3 && w.rpc.some((r) => r.fn === "ntc_unread" && r.args.p_name === "Zz Boss"), d);
  const mk = d.device, tkn = d.token;
  [st, d] = await w.post({ action: "me", token: tkn });
  check("unread: me carries notices_unread", st === 200 && d.notices_unread === 3, d);
  w.unreadFail = true;
  [st, d] = await w.post({ action: "me", token: tkn });
  check("unread: me answers 0 when ntc_unread fails", st === 200 && d.notices_unread === 0 && d.name === "Zz Boss", d);
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code", device: mk });
  check("unread: sign-in answers 0 and still signs in when ntc_unread fails", st === 200 && d.notices_unread === 0 && HEX64.test(d.token), d);
  w.unreadFail = false;
  // a remembered marker: gate says device true -> no new marker
  w.rpc.length = 0;
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code", device: mk.toUpperCase() });
  ga = gateOf(w); se = settleOf(w);
  check("marker: a presented marker is lower-cased and hashed for the gate", ga.p_device === sha(mk), ga);
  check("marker: remembered device -> no device in the answer, settle with null marker", st === 200 && !("device" in d) && se.p_new_marker_hash === null && se.p_ok === true && se.p_person === "Zz Boss", [d, se]);
  // a marker the database does not know: same status and same keys as no marker
  const other = "ab".repeat(32);
  const w2 = world();
  const [stA, dA] = await w2.post({ action: "unlock", passcode: "boss-code", device: other });
  const w3 = world();
  const [stB, dB] = await w3.post({ action: "unlock", passcode: "boss-code" });
  check("marker: unknown marker and no marker give the same status and keys", stA === stB && Object.keys(dA).sort().join() === Object.keys(dB).sort().join() && gateOf(w2).p_device === sha(other), [dA, dB]);
  const [stC, dC] = await w2.post({ action: "unlock", passcode: "nope", device: other });
  const [stD, dD] = await w3.post({ action: "unlock", passcode: "nope" });
  check("marker: wrong passcode with unknown marker and with none are identical", stC === 401 && stD === 401 && JSON.stringify(dC) === JSON.stringify(dD), [dC, dD]);
  // malformed device values
  for (const [label, bad] of [["abc", "abc"], ["63 characters", "a".repeat(63)], ["65 characters", "a".repeat(65)], ["non-hex", "g".repeat(64)], ["a number", 12345], ["an object", { x: 1 }], ["an array", ["a"]], ["null", null], ["64 hex with a space", "a".repeat(63) + " "]]) {
    const wb = world();
    const [sb, db_] = await wb.post({ action: "unlock", passcode: "boss-code", device: bad });
    check("marker: malformed device (" + label + ") -> p_device null, no error, new marker given", sb === 200 && gateOf(wb).p_device === null && HEX64.test(db_.device), [sb, db_]);
  }
  // the device scope
  w = world(); w.gate = { allowed: false, scope: "device" };
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code", device: other });
  check("gate: scope device -> 429 with the address message, no lookup, no marker", st === 429 && d.error === "Too many wrong passcodes. Try again in 15 minutes." && w.asked.length === 0 && !("device" in d) && w.records.length === 0, d);
  // wrong passcode
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "nope" });
  se = settleOf(w);
  check("settle: wrong passcode -> p_ok false, null person, label and marker; no device in the 401", st === 401 && se.p_ok === false && se.p_person === null && se.p_label === null && se.p_new_marker_hash === null && !("device" in d), [d, se]);
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "gone-code" });
  se = settleOf(w);
  check("settle: a switched-off login is a wrong passcode for settle too", st === 401 && se.p_person === null && se.p_new_marker_hash === null, se);
  // a race: the database did not accept the new marker
  w = world(); w.newDevice = false;
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("settle: new_device false although a marker was sent -> no device returned, sign-in still works", st === 200 && !("device" in d) && HEX64.test(d.token) && settleOf(w).p_new_marker_hash !== null, d);
  // the rights are read BEFORE the try is settled, so a failed read never leaves a new device (and its notice) behind
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  { const iT = w.rpc.findIndex((r) => r.fn === "hub_tools"), iS = w.rpc.findIndex((r) => r.fn === "ses_settle");
    check("order: a right passcode reads the rights before settling the try", st === 200 && iT >= 0 && iS > iT, w.rpc.map((r) => r.fn)); }
  w = world(); w.toolsFail = true;
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  { const ss = w.rpc.filter((r) => r.fn === "ses_settle");
    check("rights read fails after a right passcode: no settle offers a new marker, no device is remembered",
      st >= 500 && ss.every((r) => r.args.p_new_marker_hash === null) && w.devices.size === 0 && !("device" in d), [st, d, ss]);
    check("rights read fails after a right passcode: the try is settled once, as right (not left reserved as wrong), no session",
      ss.length === 1 && ss[0].args.p_ok === true && ss[0].args.p_person === "Zz Boss" && ss[0].args.p_try === w.tries[0].id && w.tries[0].ok === true && w.sessions.length === 0, [ss, w.tries]); }
  // a wrong passcode never reads the rights
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "nope" });
  check("order: a wrong passcode does not read the rights", st === 401 && !w.rpc.some((r) => r.fn === "hub_tools"), w.rpc.map((r) => r.fn));
  // the label comes from the user-agent
  w = world();
  await w.raw("POST", { origin: OURS, "content-type": "application/json", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" }, JSON.stringify({ action: "unlock", passcode: "boss-code" }));
  check("settle: p_label is the device label from the user-agent", settleOf(w).p_label === "Windows, Chrome", settleOf(w));
  // nothing about the marker is logged
  { const logged = []; const wl = world(); /* console.error is a no-op stand-in; make sure the source never logs the marker */
    check("marker: the source never writes the device or its hash to a log", !/console\.(log|error|warn|info)\([^)]*(device|marker)/i.test(fs.readFileSync(path.join(__dirname, "..", "api", "index.ts"), "utf8"))); }
  // deviceLabel table (the function is reached through a tiny export added by the test harness)
  const label = vm.runInNewContext(js + "\n;deviceLabel", { Deno: { env: { get: (k) => ({ SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "k" })[k] }, serve() {} }, crypto: globalThis.crypto, TextEncoder, URL, Response, Request, console, Uint8Array, module: { exports: {} }, exports: {} });
  const UA = {
    win: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15",
    ipad: "Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
    iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
    android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
    firefox: "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
  };
  const LBL = [["Windows Chrome", UA.win, "Windows, Chrome"], ["macOS Safari", UA.mac, "macOS, Safari"], ["iPad Safari", UA.ipad, "iPad, Safari"], ["iPhone Safari", UA.iphone, "iPhone, Safari"],
    ["Android Chrome", UA.android, "Android, Chrome"], ["Edge", UA.edge, "Windows, Edge"], ["Firefox", UA.firefox, "Linux, Firefox"], ["empty", "", "Unknown, Unknown"], ["null", null, "Unknown, Unknown"]];
  for (const [n, ua, want] of LBL) check("deviceLabel: " + n, label(ua) === want, label(ua));
  check("deviceLabel: a 500-character string is at most 60 characters", label("x".repeat(500)).length <= 60 && label("Windows Chrome/1 " + "y".repeat(500)).length <= 60, label("x".repeat(500)));
  // ---- the tool table and announcements
  w = world(); w.news = [{ id: 7, published_at: "2026-12-01T00:00:00Z", title: { en: "Zz title", ru: "Zz заголовок" }, body: { en: "b", ru: "б" } }];
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("registry: unlock returns the seven tools as the database gave them", st === 200 && Array.isArray(d.registry) && d.registry.length === 7 && JSON.stringify(d.registry) === JSON.stringify(REGISTRY), d.registry);
  check("news: unlock returns the unseen announcements for the person", JSON.stringify(d.news) === JSON.stringify(w.news) && w.rpc.some((r) => r.fn === "news_unseen" && r.args.p_name === "Zz Boss"), d.news);
  check("registry: the old answer fields are still there", d.name === "Zz Boss" && d.tools.registry === true && typeof d.notices_unread === "number" && /^[0-9a-f]{64}$/.test(d.token), Object.keys(d));
  const rtk = d.token;
  [st, d] = await w.post({ action: "me", token: rtk });
  check("registry: me returns the tools", st === 200 && d.registry.length === 7 && d.tools.registry === true && !("sales" in d.tools), d);
  w.rpc.length = 0;
  [st, d] = await w.post({ action: "open", token: rtk, tool: "sales" }, "203.0.113.7");
  let oo = w.rpc.filter((r) => r.fn === "hub_open").pop();
  check("registry: open with the old label is allowed and passed on as sent", st === 200 && d.allowed === true && oo.args.p_tool === "sales" && oo.args.p_name === "Zz Boss", [d, oo]);
  [st, d] = await w.post({ action: "open", token: rtk, tool: "registry" });
  oo = w.rpc.filter((r) => r.fn === "hub_open").pop();
  check("registry: open with the new id is allowed and passed on as sent", st === 200 && d.allowed === true && oo.args.p_tool === "registry", [d, oo]);
  w.rpc.length = 0;
  [st, d] = await w.post({ action: "open", token: rtk, tool: "board" });
  check("registry: open with something that is not a tool is 400 and nothing is logged", st === 400 && d.error === "That is not a tool." && !w.rpc.some((r) => r.fn === "hub_open"), d);
  [st, d] = await w.post({ action: "open", token: rtk, tool: "home" });
  check("registry: home is not a tool to open", st === 400, d);
  w.rpc.length = 0;
  await w.post({ action: "me", token: rtk }); await w.post({ action: "open", token: rtk, tool: "perf" });
  check("registry: me and open after sign-in do not read the table again", w.rpc.filter((r) => r.fn === "hub_registry").length === 0, w.rpc.map((r) => r.fn));
  { const wc = world();
    await wc.post({ action: "unlock", passcode: "boss-code" }); const tkc = wc.sessions[0].token;
    await wc.post({ action: "me", token: tkc }); wc.clockSkew = 59000; await wc.post({ action: "me", token: tkc });
    const n1 = wc.rpc.filter((r) => r.fn === "hub_registry").length;
    wc.clockSkew = 61000; await wc.post({ action: "me", token: tkc });
    const n2 = wc.rpc.filter((r) => r.fn === "hub_registry").length;
    check("registry: read again after 60 seconds, not before", n1 === 1 && n2 === 2, [n1, n2]); }
  // a failed registry read: me and open carry on; a failure is not kept
  { const wf = world(); wf.registryFail = true; wf.sessions.push({ token: "f".repeat(64), display_name: "Zz Boss", expires_at: new Date(Date.now() + 3600e3).toISOString(), shared: true });
    [st, d] = await wf.post({ action: "me", token: "f".repeat(64) });
    check("registry fails at me: 200 with name, tools, notices_unread and no registry field", st === 200 && d.name === "Zz Boss" && d.tools.registry === true && typeof d.notices_unread === "number" && !("registry" in d), d);
    [st, d] = await wf.post({ action: "open", token: "f".repeat(64), tool: "sales" });
    check("registry fails at open: a known label is allowed as hub_open says", st === 200 && d.allowed === true && wf.rpc.some((r) => r.fn === "hub_open" && r.args.p_tool === "sales"), d);
    [st, d] = await wf.post({ action: "open", token: "f".repeat(64), tool: "board" });
    check("registry fails at open: an unknown label gets 400 That is not a tool. from hub_open's own refusal", st === 400 && d.error === "That is not a tool.", d);
    wf.registryFail = false;
    [st, d] = await wf.post({ action: "me", token: "f".repeat(64) });
    check("registry: a failed read is not kept, the next call reads again and returns the table", st === 200 && Array.isArray(d.registry) && d.registry.length === 7 && wf.rpc.filter((r) => r.fn === "hub_registry").length === 4, d); }
  { const wm = world(); wm.registryFail = false; const orig = REGISTRY.slice();
    REGISTRY.push(null, "junk", { id: 5 });
    try {
      await wm.post({ action: "unlock", passcode: "boss-code" });
      [st, d] = await wm.post({ action: "open", token: wm.sessions[0].token, tool: "sales" });
      check("registry: a null or malformed entry does not break open", st === 200 && d.allowed === true, d);
    } finally { REGISTRY.length = 0; orig.forEach((x) => REGISTRY.push(x)); } }
  // seen
  w.rpc.length = 0;
  [st, d] = await w.post({ action: "seen", token: rtk, ids: [1, 2] });
  check("seen: [1,2] marks them for the session's person", st === 200 && d.ok === true && w.seen.length === 1 && w.seen[0].p_name === "Zz Boss" && JSON.stringify(w.seen[0].p_ids) === "[1,2]", [d, w.seen]);
  w.seen.length = 0;
  for (const [label, ids] of [["a string in the list", ["x"]], ["21 ids", Array.from({ length: 21 }, (_, i) => i + 1)], ["zero", [0]], ["a negative", [-1]], ["a fraction", [1.5]], ["a numeric string", ["1"]], ["not a list", "1"], ["missing", undefined], ["null", null], ["an object", { 0: 1 }], ["a huge number", [1e300]]]) {
    [st, d] = await w.post({ action: "seen", token: rtk, ids });
    check("seen: " + label + " -> 400", st === 400 && w.seen.length === 0, [st, d]);
  }
  [st, d] = await w.post({ action: "seen", token: rtk, ids: Array.from({ length: 20 }, (_, i) => i + 1) });
  check("seen: exactly 20 ids are fine", st === 200 && w.seen.length === 1 && w.seen[0].p_ids.length === 20, [st, d]);
  w.seen.length = 0;
  [st, d] = await w.post({ action: "seen", ids: [1] });
  check("seen: no session -> 401", st === 401 && w.seen.length === 0, d);
  [st, d] = await w.post({ action: "seen", token: "x".repeat(64), ids: [1] });
  check("seen: an unknown token -> 401", st === 401 && w.seen.length === 0, d);
  [st, d] = await w.post({ action: "seen", ids: ["x"] });
  check("seen: no session and bad ids -> 401", st === 401, d);
  // news: the recent list
  { const list = [{ id: 9, published_at: "2026-12-02T00:00:00Z", title: { en: "Zz a", ru: "Zz а" }, body: { en: "b", ru: "б" }, seen: true }];
    w.recent = list; w.rpc.length = 0;
    [st, d] = await w.post({ action: "news", token: rtk });
    check("news: with a session returns the list for the session's person", st === 200 && JSON.stringify(d.news) === JSON.stringify(list) && w.rpc.some((r) => r.fn === "news_recent" && r.args.p_name === "Zz Boss"), [st, d]);
    w.rpc.length = 0;
    [st, d] = await w.post({ action: "news" });
    check("news: no session -> 401, nothing read", st === 401 && !w.rpc.some((r) => r.fn === "news_recent"), [st, d]);
    [st, d] = await w.post({ action: "news", token: "x".repeat(64) });
    check("news: an unknown token -> 401", st === 401, [st, d]);
    w.recentFail = true;
    [st, d] = await w.post({ action: "news", token: rtk });
    check("news: a failing read -> 200 with an empty list", st === 200 && Array.isArray(d.news) && d.news.length === 0, [st, d]);
    w.recentFail = false; }
  // failures
  w = world(); w.registryFail = true;
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  { const ss = w.rpc.filter((r) => r.fn === "ses_settle");
    check("registry read fails after a right passcode: unlock still succeeds: token, tools and news are returned, registry is absent, the try is settled once as right, a device is made as usual",
      st === 200 && /^[0-9a-f]{64}$/.test(d.token) && d.tools && d.tools.registry === true && Array.isArray(d.news) && !("registry" in d) && ss.length === 1 && ss[0].args.p_ok === true && w.devices.size === 1 && typeof d.device === "string" && w.sessions.length === 1, [st, d, ss]); }
  w = world(); w.newsFail = true;
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" });
  check("news: a failing announcement read does not stop sign-in; news is empty", st === 200 && Array.isArray(d.news) && d.news.length === 0 && d.registry.length === 7, d);
  w = world();
  [st, d] = await w.post({ action: "unlock", passcode: "nope" });
  check("registry: a wrong passcode reads neither the tools nor the announcements", st === 401 && !w.rpc.some((r) => r.fn === "hub_registry" || r.fn === "news_unseen"), w.rpc.map((r) => r.fn));
  const r = await w.handler(new Request("https://x/", { method: "GET" }));
  check("only POST", r.status === 405);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
