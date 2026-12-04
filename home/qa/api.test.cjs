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
const ALL = { sales: true, stock: true, crm: true, catalogue: true, tasks: true, perf: true, access: true, crm_edit: true, catalogue_manage: true };
function world() {
  const w = { users: [{ name: "Zz Boss", hash: sha("boss-code"), active: true }, { name: "Zz Rep", hash: sha("rep-code"), active: true }, { name: "Zz Gone", hash: sha("gone-code"), active: false }],
    tools: { "Zz Boss": ALL, "Zz Rep": Object.assign({}, ALL, { stock: false, perf: false, access: false }) }, sessions: [], rpc: [], handler: null, asked: [], reqs: [], gate: null, check: null, records: [], tries: [], calls: 0 };
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => (body === undefined ? "" : JSON.stringify(body)) });
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), p = u.pathname.replace("/rest/v1/", ""), q = u.searchParams, body = init.body ? JSON.parse(init.body) : null;
    w.calls++; w.reqs.push({ p, method: init.method || "GET", token: q.get("token") });
    if (init.headers.apikey !== "service-key") return res(401, { message: "no key" });
    if (p === "rpc/hub_tools") { w.rpc.push({ fn: "hub_tools", args: body }); return res(200, w.tools[body.p_name] || null); }
    if (p === "rpc/hub_open") { w.rpc.push({ fn: "hub_open", args: body }); return res(200, !!(w.tools[body.p_name] || {})[body.p_tool]); }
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
      return res(200, { allowed: true, try: t.id });
    }
    if (p === "rpc/ses_record") {
      w.rpc.push({ fn: "ses_record", args: body }); w.records.push(body);
      const t = w.tries.find((x) => x.id === body.p_try); if (t && body.p_ok) t.ok = true;
      return res(204);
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
  vm.runInNewContext(js, { Deno: { env: { get: (k) => env[k] }, serve: (h) => { w.handler = h; } }, fetch: w.fetch, crypto: globalThis.crypto, TextEncoder, TextDecoder, URL, Response, Request, console: { error() {} },
    Uint8Array, module: { exports: {} }, exports: {} });
  // every request carries an Origin the test chooses: ours by default, null for none
  w.post = async (body, ip, origin) => {
    const headers = { "content-type": "application/json", "x-forwarded-for": ip || "10.0.0.1" };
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
  [st, d] = await w.post({ action: "unlock", passcode: "rep-code" }, "10.0.0.9");
  const s0 = w.sessions[0] || {};
  check("unlock: any active login gets a session, with their tools", st === 200 && d.name === "Zz Rep" && /^[0-9a-f]{64}$/.test(d.token) && d.tools.sales === true && d.tools.stock === false, d);
  check("unlock: the session is shared, carries every tool's flag but the Board's, and the address", s0.shared === true && s0.ip === "10.0.0.9" && s0.can_view_board === false
    && ["can_use_sales", "can_use_stock", "can_use_perf", "can_use_tasks", "can_use_access", "can_view_crm", "can_edit_crm", "can_view_catalogue"].every((k) => s0[k] === true), s0);
  check("unlock: 8 hours", Math.abs(Date.parse(d.expires_at) - Date.now() - 8 * 3600e3) < 5000);
  const token = d.token;
  [st, d] = await w.post({ action: "me", token });
  check("me: name and tools as they stand now", st === 200 && d.name === "Zz Rep" && d.tools.crm === true && d.tools.access === false, d);
  w.tools["Zz Rep"].crm = false;
  [st, d] = await w.post({ action: "me", token });
  check("me: a right taken away shows at once", d.tools.crm === false, d);
  [st, d] = await w.post({ action: "open", token, tool: "sales" }, "10.0.0.7");
  const o = w.rpc.filter((r) => r.fn === "hub_open").pop();
  check("open: logged for the session's person with the address", st === 200 && d.allowed === true && o.args.p_name === "Zz Rep" && o.args.p_tool === "sales" && o.args.p_ip === "10.0.0.7", d);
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
  for (let i = 0; i < 10; i++) await w.post({ action: "unlock", passcode: "bad" + i }, "10.9.9.9");
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" }, "10.9.9.9");
  check("unlock: ten wrong tries from one address shut it, even for the right passcode", st === 429 && d.error === "Too many wrong passcodes. Try again in 15 minutes." && w.sessions.length === 0, d);
  [st, d] = await w.post({ action: "unlock", passcode: "boss-code" }, "10.9.9.8");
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
  check("unlock: the gate is asked first with the address, the session carries last_tool home and last_seen_at now", w.rpc[0].fn === "ses_gate" && w.rpc[0].args.p_ip === "10.0.0.1" && w.rpc[w.rpc.length - 1].fn !== "ses_gate" && w.sessions[0].last_tool === "home" && typeof w.sessions[0].last_seen_at === "string" && Math.abs(Date.now() - Date.parse(w.sessions[0].last_seen_at)) < 5000, w.rpc[0]);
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
    ["x-forwarded-for: junk after an address", { "x-forwarded-for": "1.2.3.4.evil" }, "unknown"],
    ["x-forwarded-for: number out of range", { "x-forwarded-for": "1.2.3.256" }, "unknown"],
    ["x-forwarded-for: 200 characters", { "x-forwarded-for": "a".repeat(200) }, "unknown"],
    ["no address headers", {}, "unknown"],
  ];
  for (const [name, h, want] of IPS) { const got = await ipSeen(h); check("address: " + name, got === want, got); }
  const r = await w.handler(new Request("https://x/", { method: "GET" }));
  check("only POST", r.status === 405);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
