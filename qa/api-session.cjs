// Checks that every tool service uses the shared sign-in block the same way, without Deno or a database: each service
// is compiled with esbuild and run in Node against a stand-in for PostgREST. The database rules themselves (ses_check
// and the rest) are tested in SQL (db/tests/ses_*.sql); what is checked here is each service's own wiring: it asks the
// database for the session, with its own tool name, refuses pages that are not ours before reading anything, says the
// two refusal sentences it always said, and no longer has a passcode entrance.
//
// Run from the repository root:  NODE_PATH=/opt/npm-tools/node_modules node qa/api-session.cjs
//
// Services whose change is not done yet are marked `pending: true`: they are listed and reported as
// "SKIP (second half)", and do not fail the run. Whoever changes a service flips its flag.
const esbuild = require("esbuild");
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");

// ---------------------------------------------------------------------------------------------------- the table
// name       what the service is called in the report
// file       its source, from the repository root
// tool       the tool name it passes to ses_check (p_tool)
// probe      a read action that needs a session (the body is merged with the token)
// reaches    the database path it must reach once the session is valid (the person's rights, or the function that reads)
// notValid   the sentence for "session not valid" (also: no token at all)
// expired    the sentence for "session expired"
// originOnly true: the service has no sessions (crm-import); only the page-origin rule is checked
// rights     a person whose board_users row lacks a right is refused an action needing it, even with a valid session:
//            [{ body, user (columns overridden), error (regexp for the 403 sentence), ok (the database path only a success reaches) }]
// decides    "db": no board_users read; the database function decides from the actor name it is given (actorKey is that argument,
//            noAccess the sentence its refusal carries)
// pending    true: not changed yet (second half of the task)
const NOT_VALID = "That session is not valid. Enter your passcode again.";
const EXPIRED = "Your session has expired. Enter your passcode again.";
const SERVICES = [
  { name: "access", file: "access/src/api/index.ts", tool: "access", probe: { action: "snapshot" }, reaches: "rpc/acc_snapshot", notValid: NOT_VALID, expired: EXPIRED, decides: "db", actorKey: "p_actor", noAccess: "This account does not have access to the Access tool." },
  { name: "tasks", file: "tasks/src/api/index.ts", tool: "tasks", probe: { action: "snapshot" }, reaches: "rpc/tsk_snapshot", notValid: NOT_VALID, expired: EXPIRED, decides: "db", actorKey: "p_user", noAccess: "This account does not have access to the task tracker." },
  { name: "perf", file: "performance/src/api/index.ts", tool: "performance", probe: { action: "ping" }, reaches: "board_users", notValid: NOT_VALID, expired: EXPIRED, rights: [{ body: { action: "save_month", month: "2026-10", inputs: {} }, user: { can_edit_performance: false }, error: /cannot edit Performance/, ok: "rpc/perf_save_month" }, { body: { action: "mark_ticket", month: "2026-10", ticket_id: "00000000-0000-4000-8000-000000000000", mark: {} }, user: { can_edit_performance: false }, error: /cannot edit Performance/, ok: "rpc/perf_mark_ticket" }, { body: { action: "save_payout", month: "2026-10", seller: "Zz Ann", programme_counts: {}, paid_uzs: null }, user: { can_edit_performance: false }, error: /cannot edit Performance/, ok: "rpc/perf_save_payout" }] },
  { name: "crm-cockpit", file: "crm/src/api-cockpit/index.ts", tool: "crm", probe: { action: "cockpit" }, reaches: "board_users", notValid: NOT_VALID, expired: EXPIRED },
  { name: "crm-import", file: "crm/src/import-api/index.ts", originOnly: true },
  { name: "sales", file: "registry/src/api/index.ts", tool: "registry", probe: { action: "ping" }, reaches: "board_users", notValid: NOT_VALID, expired: EXPIRED, rights: [{ body: { action: "void", ticket_id: "00000000-0000-4000-8000-000000000000", reason: "Zz" }, user: { can_void_sales: false }, error: /cannot void sales/, ok: "rpc/pos_void_ticket" }, { body: { action: "set_mode", mode: "training" }, user: { can_manage_till: false }, error: /cannot manage the till/, ok: "rpc/pos_set_mode" }] },
  { name: "stock", file: "inventory/src/api/index.ts", tool: "inventory", probe: { action: "ping" }, reaches: "board_users", notValid: NOT_VALID, expired: EXPIRED, rights: [{ body: { action: "edit_state", piece_id: "00000000-0000-4000-8000-000000000000", state: "in_stock", note: "Zz" }, user: { can_edit_stock: false }, error: /cannot edit stock records/, ok: "rpc/ops_edit_state" }, { body: { action: "cost", piece_id: "00000000-0000-4000-8000-000000000000" }, user: { can_view_cost: false }, error: /cannot see cost/, ok: "rpc/stk_piece_cost" }] },
  { name: "catalogue", file: "catalogue/src/api/index.ts", tool: "catalogue", probe: { action: "ping" }, reaches: "board_users", notValid: NOT_VALID, expired: EXPIRED, rights: [{ body: { action: "reports_list" }, user: { can_manage_catalogue: false }, error: /Only the catalogue owner/, ok: "cat_reports" }] },
  { name: "assistant", file: "catalogue/src/api/assistant.ts", tool: "catalogue", probe: { action: "status" }, reaches: "rpc/ast_status", notValid: NOT_VALID, expired: EXPIRED, decides: "db", actorKey: "p_actor", noAccess: "This account does not have access to the assistant." },
  { name: "crm", file: "crm/src/api/index.ts", tool: "crm", probe: { action: "ping" }, reaches: "board_users", notValid: NOT_VALID, expired: EXPIRED, rights: [{ body: { action: "add_note", id: "DLD-0001", note: "Zz" }, user: { can_edit_crm: false }, error: /can view client records but not change them/, ok: "rpc/crm_add_note" }, { body: { action: "export" }, user: { can_export_crm: false }, error: /cannot download client lists/, ok: "rpc/crm_export_record" }] },
  { name: "labels-api", file: "labels/src/api/index.ts", tool: "labels", probe: { action: "start" }, reaches: "rpc/lbl_start", notValid: NOT_VALID, expired: EXPIRED, decides: "db", actorKey: "p_actor", noAccess: "This account does not have access to Labels." },
];
const HOME = { name: "home", file: "home/api/index.ts" };

// ---------------------------------------------------------------------------------------------------- helpers
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  -> " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const OURS = "https://alexdelardi.github.io";
const FOREIGN = "https://evil.example";
const TOKEN = "a".repeat(64);
const BEGIN = "// ===== BEGIN shared sign-in block";
const END = "// ===== END shared sign-in block =====";

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
// Imports are dropped; a sibling module the file imports by relative path (catalogue's filter-v2.ts, the assistant's three) is put in front of it.
const compile = (f) => {
  let src = read(f), pre = "";
  for (const m of src.matchAll(/^import [^\n]*from "(\.\/[^"]+)";$/gm)) pre += fs.readFileSync(path.join(ROOT, path.dirname(f), m[1]), "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "") + "\n";
  return esbuild.transformSync(pre + src.replace(/^import .*$/gm, ""), { loader: "ts", format: "cjs" }).code;
};
function blockOf(f) {
  const t = read(f), a = t.indexOf(BEGIN), b = t.indexOf(END);
  return a < 0 || b < a ? null : t.slice(a, b + END.length);
}

// A stand-in database. Every request is logged; ses_check answers from w.check (default: a valid session).
// board_users honours the query like PostgREST: name=eq.<x> filters by name, active=is.true drops switched-off people, and a
// request without active=is.true gets them too. Database functions that are handed an actor/user name refuse (P0001) a name
// that is not an active person, as the real ones do.
const RIGHTS_ALL = { can_view_crm: true, can_view_performance: true, can_edit_performance: true, crm_rep_label: "Zz", can_view_all_cockpits: false,
  can_view_sales: true, can_post_sales: true, can_void_sales: true, can_manage_till: true, can_view_stock: true, can_manage_stock: true, can_edit_stock: true, can_view_cost: true,
  can_view_catalogue: true, can_manage_catalogue: true, can_edit_crm: true, can_import_crm: true, can_export_crm: true };
const RIGHTS_NONE = Object.fromEntries(Object.keys(RIGHTS_ALL).map((k) => [k, k === "crm_rep_label" ? "Zz" : false]));
const personRow = (name, over, base) => Object.assign({ id: "00000000-0000-4000-8000-" + Buffer.from(name).toString("hex").padEnd(12, "0").slice(0, 12), name, active: true }, base || RIGHTS_ALL, over);
function world(js) {
  const w = { reqs: [], check: null, user: null, handler: null, noAccess: "Zz: no access", people: null,
    answers: { "rpc/crm_export_rows": [] } };
  w.people = [personRow("Zz Person", null)];
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => (body === undefined ? "" : JSON.stringify(body)) });
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), p = u.pathname.replace("/rest/v1/", "");
    const body = init.body ? JSON.parse(init.body) : null;
    w.reqs.push({ p, method: init.method || "GET", body, query: decodeURIComponent(u.search), name: u.searchParams.get("name"), active: u.searchParams.get("active") });
    if (init.headers.apikey !== "service-key") return res(401, { message: "no key" });
    if (p === "rpc/ses_check") return res(200, w.check || { ok: true, name: "Zz Person", expires_at: new Date(Date.now() + 3600e3).toISOString() });
    if (p.startsWith("rpc/")) {
      const who = body && (body.p_actor !== undefined ? body.p_actor : body.p_user);
      if (who !== undefined && !w.people.some((r) => r.name === who && r.active)) return res(400, { code: "P0001", message: w.noAccess });
      if (w.errors && p in w.errors) return res(400, w.errors[p]);
      return res(200, p in w.answers ? w.answers[p] : {});
    }
    if (p.startsWith("board_users")) {
      let rows = w.people.map((r, i) => (i === 0 && w.user ? Object.assign({}, r, w.user) : r));
      const nm = u.searchParams.get("name");
      if (nm && nm.startsWith("eq.")) rows = rows.filter((r) => r.name === nm.slice(3));
      if (u.searchParams.get("active") === "is.true") rows = rows.filter((r) => r.active === true);
      return res(200, rows);
    }
    // a client's card (crm-api): w.card is the record; what stands beside it is empty
    if (w.card && p === "crm_clients") return res(200, [w.card]);
    if (w.card && ["crm_lines", "crm_telegram_chats", "crm_missed_demand", "crm_contacts", "crm_personal", "crm_important_dates"].includes(p)) return res(200, []);
    if (p === "crm_import_tokens" || p.startsWith("cat_import_runs") || p.startsWith("crm_clients") || p.startsWith("cat_reports")) return res(200, []);
    if (p.startsWith("crm_queue")) return res(200, w.queue || [{ client_id: "DLD-0001" }]);
    if (p === "crm_value_mappings" || p === "crm_events") return res(200, []);
    if (p === "crm_sales_reps") return res(200, []);
    // wave 5, slice 5.3b: the one list of sellers and every spelling of a seller (sales-api, crm-api, crm-cockpit);
    // w.sellers holds the rows of acc_sellers as { person_id, name, label, active }; the columns asked for in select= are
    // answered; an active=is.true and a label=lt.<x> filter are honoured (byte order is enough for the invented labels)
    if (p === "acc_sellers") {
      let rows = (w.sellers || []).filter((r) => u.searchParams.get("active") !== "is.true" || r.active);
      const pid = u.searchParams.get("person_id");
      if (pid && pid.startsWith("eq.")) rows = rows.filter((r) => r.person_id === pid.slice(3));
      const lt = u.searchParams.get("label");
      if (lt && lt.startsWith("lt.")) rows = rows.filter((r) => r.label < lt.slice(3));
      const cols = (u.searchParams.get("select") || "label").split(",");
      return res(200, rows.slice().sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
        .map((r) => Object.fromEntries(cols.map((c) => [c, r[c] === undefined ? null : r[c]]))));
    }
    if (p === "acc_seller_names") return res(200, w.sellerNames || []);
    if (p.startsWith("pos_settings")) return res(200, [{ mode: "training", go_live_date: null, vat_pct: 12, cash_notice_uzs: 0, shop_address: "", main_ticket_no: "till" }]);
    return res(404, { message: "unexpected path " + p });
  };
  const env = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-key", ACCESS_PASSCODE_KEY: "a-long-enough-test-secret-0123456789" };
  vm.runInNewContext(js, { Deno: { env: { get: (k) => env[k] }, serve: (h) => { w.handler = h; } }, fetch: w.fetch, crypto: globalThis.crypto, TextEncoder, TextDecoder, URL, Response, Request,
    btoa, atob, console: { error() {} }, Uint8Array, Uint32Array, Intl, Date, module: { exports: {} }, exports: {} });
  // origin: undefined = ours, null = none, a string = that origin
  w.post = async (body, origin) => {
    const headers = { "content-type": "application/json" };
    if (origin !== null) headers.origin = origin || OURS;
    const r = await w.handler(new Request("https://x/functions/v1/svc", { method: "POST", headers, body: JSON.stringify(body) }));
    w.last = r; return [r.status, await r.json()];
  };
  w.options = async (origin) => { const r = await w.handler(new Request("https://x/", { method: "OPTIONS", headers: { origin } })); w.last = r; return r; };
  return w;
}

// ---------------------------------------------------------------------------------------------------- the checks
function sessionChecks(s, js) {
  const n = s.name + ": ";
  let w = world(js), st, d;
  const probe = (extra) => Object.assign({}, s.probe, { token: TOKEN }, extra);

  [st, d] = [0, 0];
  return (async () => {
    [st, d] = await w.post({ action: "health" }, null);
    check(n + "health with no origin answers 200", st === 200 && d.ok === true, [st, d]);

    w = world(js);
    [st, d] = await w.post(probe(), FOREIGN);
    check(n + "a foreign origin is refused with 403 before any database call", st === 403 && w.reqs.length === 0 && !w.last.headers.get("access-control-allow-origin"), [st, d, w.reqs.length]);
    check(n + "the refusal still says Vary: Origin", w.last.headers.get("vary") === "Origin");
    let r = await w.options(FOREIGN);
    check(n + "OPTIONS from a foreign origin is refused", r.status === 403 && !r.headers.get("access-control-allow-origin") && w.reqs.length === 0, r.status);
    r = await w.options(OURS);
    check(n + "OPTIONS from our page names that page, not *", r.status === 200 && r.headers.get("access-control-allow-origin") === OURS && r.headers.get("vary") === "Origin", [r.status, r.headers.get("access-control-allow-origin")]);

    w = world(js);
    [st, d] = await w.post(probe({ token: undefined }));
    check(n + "no token: 401 not-valid sentence, the database is not asked", st === 401 && d.error === s.notValid && w.reqs.length === 0, [st, d]);

    for (const [reason, msg] of [["idle", s.expired], ["expired", s.expired], ["unknown", s.notValid]]) {
      w = world(js); w.check = { ok: false, reason };
      [st, d] = await w.post(probe());
      check(n + "session " + reason + ": 401 with its own sentence", st === 401 && d.error === msg, [st, d]);
    }

    w = world(js);
    [st, d] = await w.post(probe());
    const sc = w.reqs.findIndex((q) => q.p === "rpc/ses_check");
    const reach = w.reqs.findIndex((q, i) => i > sc && q.p === s.reaches);
    check(n + "a valid session is checked for tool '" + s.tool + "' with its token, then reaches " + s.reaches,
      st === 200 && sc === 0 && w.reqs[sc].body.p_tool === s.tool && w.reqs[sc].body.p_token === TOKEN && reach > sc, [st, d, w.reqs.map((q) => q.p)]);
    check(n + "the answer to our page names that page and says Vary: Origin", w.last.headers.get("access-control-allow-origin") === OURS && w.last.headers.get("vary") === "Origin");
    check(n + "no session table is read or written", w.reqs.every((q) => q.p !== "editor_sessions" && q.p !== "auth_attempts"), w.reqs.map((q) => q.p));

    // The person behind the session: switched off, no row at all, and the name ses_check returned.
    const OTHER = "Zz Other", live = () => ({ ok: true, name: OTHER, expires_at: new Date(Date.now() + 3600e3).toISOString() });
    if (s.decides === "db") {
      // No board_users read here: the database function decides from the actor name it is handed, and its refusal must reach the caller.
      w = world(js); w.noAccess = s.noAccess; w.people[0].active = false;
      [st, d] = await w.post(probe());
      check(n + "a valid session whose person is switched off: the database's refusal reaches the caller as 403", st === 403 && d.error === s.noAccess, [st, d]);
      w = world(js); w.noAccess = s.noAccess; w.people = [personRow(OTHER)];
      [st, d] = await w.post(probe());
      check(n + "a valid session whose name has no people row: refused with 403", st === 403 && d.error === s.noAccess, [st, d]);
      w = world(js); w.check = live(); w.people = [personRow("Zz Person", { active: false }), personRow(OTHER)];
      [st, d] = await w.post(probe());
      const call = w.reqs.find((q) => q.p === s.reaches);
      check(n + "the database function is handed the name ses_check returned (" + s.actorKey + ")", st === 200 && !!call && call.body[s.actorKey] === OTHER, [st, d, call && call.body]);
    } else {
      const allowed = (q) => q.p === "rpc/ses_check" || q.p.startsWith("board_users");
      w = world(js); w.people[0].active = false;
      [st, d] = await w.post(probe());
      check(n + "a valid session whose person is switched off: 403, nothing else is done", st === 403 && w.reqs.every(allowed) && w.reqs.some((q) => q.p.startsWith("board_users")), [st, d, w.reqs.map((q) => q.p)]);
      w = world(js); w.people = [personRow(OTHER)];
      [st, d] = await w.post(probe());
      check(n + "a valid session whose name has no people row: 403, nothing else is done", st === 403 && w.reqs.every(allowed), [st, d, w.reqs.map((q) => q.p)]);
      w = world(js); w.check = live(); w.people = [personRow("Zz Person", null, RIGHTS_NONE), personRow(OTHER)];
      [st, d] = await w.post(probe());
      check(n + "the rights are read for the name ses_check returned, active people only", st === 200 && w.reqs.some((q) => q.p.startsWith("board_users") && q.name === "eq." + OTHER && q.active === "is.true"), [st, d, w.reqs.map((q) => [q.p, q.name, q.active])]);
    }

    for (const r of s.rights || []) {
      // The shared session has every flag true, so a right must come from the person's board_users row.
      const col = Object.keys(r.user)[0];
      w = world(js); w.user = r.user;
      [st, d] = await w.post(Object.assign({ token: TOKEN }, r.body));
      check(n + "a valid session does not give a right the board_users row lacks (" + col + ") for " + r.body.action, st === 403 && r.error.test(d.error) && !w.reqs.some((q) => q.p === r.ok), [st, d, w.reqs.map((q) => q.p)]);
      w = world(js);
      [st, d] = await w.post(Object.assign({ token: TOKEN }, r.body));
      check(n + "the same " + r.body.action + " is carried out when the row has the right (reaches " + r.ok + ")", st !== 403 && w.reqs.some((q) => q.p === r.ok), [st, d, w.reqs.map((q) => q.p)]);
    }

    if (s.name === "sales") {
      // Ticket search by client name: the database is told from the person's CURRENT can_view_crm whether the client's name
      // may be matched; the request body cannot say so, and without the right no name or raw client text comes back.
      const row = { ticket_id: "00000000-0000-4000-8000-000000000001", ticket_no: "ZZ-1", client_id: "DLD-0001", client_name: "Zz Name", client_raw: "Zz raw", walk_in: false };
      const call = (q) => q.p === "rpc/pos_ticket_find";
      for (const crm of [false, true]) {
        w = world(js); w.user = { can_view_crm: crm }; w.answers["rpc/pos_ticket_find"] = { count: 1, rows: [row] };
        [st, d] = await w.post({ token: TOKEN, action: "tickets", filters: { q: "Zz Name", p_match_client: !crm, match_client: !crm } });
        const c = w.reqs.filter(call), txt = JSON.stringify(d);
        check(n + "tickets " + (crm ? "with" : "without") + " the CRM right: the database call carries p_match_client " + crm + ", whatever the body says", st === 200 && c.length === 1 && c[0].body.p_match_client === crm && !w.reqs.some((q) => q.p === "rpc/pos_ticket_list"), [st, d, c.map((q) => q.body)]);
        check(n + "tickets " + (crm ? "with" : "without") + " the CRM right: " + (crm ? "the client name is there" : "no client_name and no client_raw in the answer"),
          crm ? d.rows[0].client_name === "Zz Name" : st === 200 && !("client_name" in d.rows[0]) && !("client_raw" in d.rows[0]) && !/Zz Name|Zz raw/.test(txt), [st, d]);
      }
      w = world(js); w.user = { can_view_sales: false };
      [st, d] = await w.post({ token: TOKEN, action: "tickets", filters: { q: "Zz" } });
      check(n + "tickets without the view right: refused as before, no ticket search", st === 403 && /cannot look up sales/.test(d.error) && !w.reqs.some(call), [st, d]);

      // Wave 4.2a: above 40% only "Manage the till" posts (suspend is not limited); above 10% a reason, passed on to the database.
      const PIECE = "00000000-0000-4000-8000-0000000000a1";
      const sale = (pct, reason) => ({ walk_in: true, seller: "Zz Rep", discount_reason: reason, lines: [{ piece_id: PIECE, price_uzs: 1000, discount_pct: pct }],
        payments: [{ method: "cash", amount: 1000 }] });
      const posted = () => w.reqs.filter((q) => q.p === "rpc/pos_post_sale");
      w = world(js); w.user = { can_manage_till: false };
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: sale(40.0001, "Zz why") });
      check(n + "post above 40% without Manage the till: 403 with the sentence, the database is not asked", st === 403 && /Only the administrator can post a discount above 40%/.test(d.error) && posted().length === 0, [st, d]);
      w = world(js); w.user = { can_manage_till: false };
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: sale(40, "Zz why") });
      check(n + "post at exactly 40% without Manage the till: passed on, with the reason", st === 200 && posted().length === 1 && posted()[0].body.p.discount_reason === "Zz why", [st, d]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: sale(55, "  Zz why  ") });
      check(n + "post above 40% with Manage the till: passed on, the reason trimmed, the price as sent", st === 200 && posted().length === 1 && posted()[0].body.p.discount_reason === "Zz why" && posted()[0].body.p.lines[0].price_uzs === 1000, [st, d]);
      w = world(js); w.user = { can_manage_till: false };
      [st, d] = await w.post({ token: TOKEN, action: "suspend", expect_mode: "training", sale: sale(55, "Zz why") });
      check(n + "suspend above 40% without Manage the till: allowed, the reason kept", st === 200 && w.reqs.some((q) => q.p === "rpc/pos_suspend" && q.body.p.discount_reason === "Zz why"), [st, d]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: sale(10.5, "   ") });
      check(n + "post above 10% with no reason: 400 with the sentence, the database is not asked", st === 400 && /needs a reason/.test(d.error) && posted().length === 0, [st, d]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: sale(12, "z".repeat(501)) });
      check(n + "a reason above 500 characters: 400", st === 400 && /too long/.test(d.error) && posted().length === 0, [st, d]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: sale(12, 5) });
      check(n + "a reason that is not text: 400", st === 400 && /must be text/.test(d.error), [st, d]);
      w = world(js); w.answers["rpc/pos_ticket_detail"] = { ticket: { ticket_id: PIECE, discount_reason: "Zz why", receipt_text: "Zz" }, lines: [], payments: [] };
      [st, d] = await w.post({ token: TOKEN, action: "ticket", ticket_id: PIECE });
      check(n + "a ticket carries its discount reason", st === 200 && d.ticket.discount_reason === "Zz why", [st, d]);

      // Wave 4.2b: the new client is held with the sale and made by the post; it needs the CRM view and edit rights.
      const nc = { name: "  Zz New Person ", phone: "+998 90 000 00 01", gender: "F", owner: "Zz Rep", how_met: "Walk-in", note: "Zz", colour: "no", force: true };
      const withNew = (extra) => Object.assign(sale(0, null), { walk_in: false, new_client: nc }, extra || {});
      for (const [user, what] of [[{ can_edit_crm: false }, "without the CRM edit right"], [{ can_view_crm: false }, "without the CRM view right"]]) {
        w = world(js); w.user = user;
        [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: withNew() });
        check(n + "post with a new client " + what + ": 403, the database is not asked", st === 403 && /cannot add clients/.test(d.error) && posted().length === 0, [st, d]);
        w = world(js); w.user = user;
        [st, d] = await w.post({ token: TOKEN, action: "suspend", expect_mode: "training", sale: withNew() });
        check(n + "suspend with a new client " + what + ": 403, the database is not asked", st === 403 && /cannot add clients/.test(d.error) && !w.reqs.some((q) => q.p === "rpc/pos_suspend"), [st, d]);
      }
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: withNew() });
      const pn = posted()[0] && posted()[0].body.p.new_client;
      check(n + "post with a new client and both rights: passed on with only the form's fields, trimmed, force kept",
        st === 200 && JSON.stringify(pn) === JSON.stringify({ name: "Zz New Person", phone: "+998 90 000 00 01", gender: "F", owner: "Zz Rep", how_met: "Walk-in", note: "Zz", force: true }), [st, pn]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "suspend", expect_mode: "training", sale: withNew() });
      check(n + "suspend keeps the new client's form", st === 200 && w.reqs.some((q) => q.p === "rpc/pos_suspend" && q.body.p.new_client && q.body.p.new_client.name === "Zz New Person"), [st, d]);
      // a resumed sale suspended again with no client and no new_client key (a person without the right never gets the
      // form back): passed on WITHOUT the key, so pos_suspend keeps the form it holds; new_client null is passed as null
      for (const [user, what] of [[{ can_edit_crm: false }, "without the CRM edit right"], [{ can_view_crm: false }, "without the CRM view right"]]) {
        w = world(js); w.user = user;
        const resumed = Object.assign(sale(0, null), { walk_in: false, draft_id: 7 });
        delete resumed.new_client;
        [st, d] = await w.post({ token: TOKEN, action: "suspend", expect_mode: "training", sale: resumed });
        const q = w.reqs.find((x) => x.p === "rpc/pos_suspend");
        check(n + "re-suspend with no new_client key " + what + ": passed on without the key", st === 200 && q && !("new_client" in q.body.p) && q.body.p.draft_id === 7, [st, d, q && q.body.p]);
        w = world(js); w.user = user;
        [st, d] = await w.post({ token: TOKEN, action: "suspend", expect_mode: "training", sale: Object.assign(sale(0, null), { walk_in: false, draft_id: 7, new_client: null }) });
        const q2 = w.reqs.find((x) => x.p === "rpc/pos_suspend");
        check(n + "re-suspend with new_client null " + what + ": passed on as null", st === 200 && q2 && q2.body.p.new_client === null, [st, d]);
      }
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: withNew({ new_client: { phone: "+998" } }) });
      check(n + "a new client without a name: 400", st === 400 && /Write the client's name/.test(d.error) && posted().length === 0, [st, d]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: withNew({ new_client: { name: "Zz Abc", dob: "14.03.1988" } }) });
      check(n + "a new client's date not as YYYY-MM-DD: 400", st === 400 && /YYYY-MM-DD/.test(d.error), [st, d]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: withNew({ new_client: "Zz" }) });
      check(n + "a new client that is not an object: 400", st === 400 && /new_client must be an object/.test(d.error), [st, d]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "post", expect_mode: "training", sale: sale(0, null) });
      check(n + "a sale with no new client sends new_client null", st === 200 && posted()[0].body.p.new_client === null, [st, d]);
      w = world(js); w.user = { can_edit_crm: false };
      [st, d] = await w.post({ token: TOKEN, action: "ping" });
      check(n + "ping says crm_edit", st === 200 && d.rights.crm_edit === false && d.rights.crm === true, [st, d]);

      // Wave 6, slice 6.4: post_once posts under the page's one-time reference with the checks of post; post_check asks about it.
      const REF = "0a1b2c3d-0000-4000-8000-00000000abcd", TID = "00000000-0000-4000-8000-0000000000f1";
      const fromDb = { state: "posted", post_ref: REF, repeated: false, status: "posted", ticket_id: TID, ticket_no: "D-000001", display_no: "D-000001", colibri_no: null,
        mode: "live", total: 1000, cash_notice: false, new_client_id: null };
      const once = () => w.reqs.filter((q) => q.p === "rpc/pos_post_once"), checks = () => w.reqs.filter((q) => q.p === "rpc/pos_post_check");
      const reaches = () => w.reqs.some((q) => /^rpc\/pos_/.test(q.p));
      w = world(js); w.answers["rpc/pos_post_once"] = Object.assign({ digest: "zz", client_name: "Zz Name" }, fromDb);
      [st, d] = await w.post({ token: TOKEN, action: "post_once", post_ref: REF.toUpperCase(), expect_mode: "live", sale: sale(0, null), p_actor: "Zz Other", actor: "Zz Other", name: "Zz Other" });
      check(n + "post_once: posts under the reference, the actor from the session whatever the body says, never through pos_post_sale",
        st === 200 && once().length === 1 && once()[0].body.p_ref === REF && once()[0].body.p_actor === "Zz Person" && Object.keys(once()[0].body).sort().join() === "p,p_actor,p_ref"
          && !("post_ref" in once()[0].body.p) && posted().length === 0, [st, d, once().map((q) => q.body)]);
      check(n + "post_once: the answer holds the named fields only", JSON.stringify(d) === JSON.stringify(fromDb), d);
      w = world(js); w.answers["rpc/pos_post_once"] = Object.assign({}, fromDb, { repeated: true, status: "void" });
      [st, d] = await w.post({ token: TOKEN, action: "post_once", post_ref: REF, expect_mode: "live", sale: sale(0, null) });
      check(n + "post_once asked again: repeated, with the ticket's state now", st === 200 && d.repeated === true && d.status === "void" && d.ticket_no === "D-000001", [st, d]);
      for (const [bad, what] of [[undefined, "missing"], [null, "null"], ["", "empty"], ["zz", "malformed"], [REF + "0", "too long"], [REF.slice(0, 35), "too short"], [5, "a number"], [[REF], "a list"]]) {
        for (const action of ["post_once", "post_check"]) {
          w = world(js);
          [st, d] = await w.post({ token: TOKEN, action, post_ref: bad, expect_mode: "live", sale: sale(0, null) });
          check(n + action + " with a reference that is " + what + ": 400, the database is not asked", st === 400 && /not a valid posting reference/.test(d.error) && !reaches(), [st, d]);
        }
      }
      // every sale that post refuses or passes on, post_once refuses or passes on in the same words and with the same content
      const cases = [["no sale", {}, null], ["no pieces", { sale: { lines: [] } }, null], ["no mode", { sale: sale(0, null), expect_mode: undefined }, null], ["a wrong mode", { sale: sale(0, null), expect_mode: "zz" }, null],
        ["above 40% without Manage the till", { sale: sale(41, "Zz why") }, { can_manage_till: false }], ["above 40% with it", { sale: sale(41, " Zz why ") }, null], ["above 10% with no reason", { sale: sale(11, " ") }, null],
        ["a client without the Clients right", { sale: Object.assign(sale(0, null), { walk_in: false, client_id: "DLD-0001" }) }, { can_view_crm: false }], ["a new client without the edit right", { sale: withNew() }, { can_edit_crm: false }],
        ["a new client", { sale: withNew() }, null], ["a bad payment list", { sale: Object.assign(sale(0, null), { payments: "zz" }) }, null], ["a suspended sale", { sale: Object.assign(sale(0, null), { draft_id: 7, extra: "zz" }) }, null],
        ["no post right", { sale: sale(0, null) }, { can_post_sales: false }]];
      for (const [what, extra, user] of cases) {
        const got = [];
        for (const action of ["post", "post_once"]) {
          w = world(js); w.user = user; w.answers["rpc/pos_post_once"] = fromDb; w.answers["rpc/pos_post_sale"] = { ticket_no: "D-000001" };
          [st, d] = await w.post(Object.assign({ token: TOKEN, action, post_ref: REF, expect_mode: "live" }, extra));
          const q = w.reqs.find((x) => /^rpc\/pos_/.test(x.p));
          got.push(JSON.stringify([st, d.error, q && q.body.p]));
        }
        check(n + "post and post_once treat alike: " + what, got[0] === got[1], got);
      }
      w = world(js); w.answers["rpc/pos_post_once"] = { state: "refused", post_ref: REF, message: "piece ZZ.1 is not in stock" };
      [st, d] = await w.post({ token: TOKEN, action: "post_once", post_ref: REF, expect_mode: "live", sale: sale(0, null) });
      check(n + "post_once refused by the sale's checks: 409 with the sentence word for word, as post", st === 409 && JSON.stringify(d) === JSON.stringify({ error: "piece ZZ.1 is not in stock" }), [st, d]);
      w = world(js); w.errors = { "rpc/pos_post_once": { code: "P0001", message: "This attempt was closed as not posted. Post the sale again." } };
      [st, d] = await w.post({ token: TOKEN, action: "post_once", post_ref: REF, expect_mode: "live", sale: sale(0, null) });
      check(n + "post_once under a closed reference: 409 with the sentence", st === 409 && /closed as not posted/.test(d.error), [st, d]);
      for (const code of ["57014", "55P03", "22004"]) for (const fn of ["post_once", "post_check"]) {
        w = world(js); w.errors = { ["rpc/pos_" + fn]: { code, message: "Zz private detail" } };
        [st, d] = await w.post({ token: TOKEN, action: fn, post_ref: REF, expect_mode: "live", sale: sale(0, null) });
        check(n + fn + " when the database fails (" + code + "): 500, no state, no detail", st === 500 && !("state" in d) && !/private/.test(JSON.stringify(d)), [st, d]);
      }
      for (const answer of [null, {}, { state: "zz" }, { ticket_no: "D-000001" }]) for (const fn of ["post_once", "post_check"]) {
        w = world(js); w.answers["rpc/pos_" + fn] = answer;
        [st, d] = await w.post({ token: TOKEN, action: fn, post_ref: REF, expect_mode: "live", sale: sale(0, null) });
        check(n + fn + " with an answer it does not know (" + JSON.stringify(answer) + "): 500, never a state", st === 500 && !("state" in d), [st, d]);
      }
      w = world(js); w.answers["rpc/pos_post_sale"] = { ticket_id: TID, ticket_no: "D-000001", zz: 1 };
      [st, d] = await w.post({ token: TOKEN, action: "post", post_ref: REF, expect_mode: "live", sale: sale(0, null) });
      check(n + "post for a page of before: pos_post_sale as today, its answer as it is, a reference is not looked at",
        st === 200 && d.zz === 1 && posted().length === 1 && Object.keys(posted()[0].body).sort().join() === "p,p_actor" && !("post_ref" in posted()[0].body.p) && once().length === 0, [st, d]);

      const theirs = { state: "posted", mine: false, ticket_id: TID, ticket_no: "D-000001", display_no: "D-000001", mode: "live", total: 1000, status: "posted" };
      for (const [what, user, manage] of [["post right only", { can_manage_till: false }, false], ["Manage the till only", { can_post_sales: false }, true], ["both", null, true]]) {
        w = world(js); w.user = user; w.answers["rpc/pos_post_check"] = Object.assign({}, theirs, { mine: true, digest: "zz" });
        [st, d] = await w.post({ token: TOKEN, action: "post_check", post_ref: REF, p_manage: !manage, manage: !manage, p_actor: "Zz Other" });
        const c = checks()[0];
        check(n + "post_check with " + what + ": the person and Manage the till (" + manage + ") from the session, whatever the body says",
          st === 200 && c && c.body.p_actor === "Zz Person" && c.body.p_manage === manage && c.body.p_ref === REF && Object.keys(c.body).length === 3, [st, d, c && c.body]);
        check(n + "post_check with " + what + ", the own attempt: the named fields only", JSON.stringify(d) === JSON.stringify(Object.assign({}, theirs, { mine: true })), d);
        // someone else's: even if the database sent the ticket
        w = world(js); w.user = user; w.answers["rpc/pos_post_check"] = theirs;
        [st, d] = await w.post({ token: TOKEN, action: "post_check", post_ref: REF, p_manage: true, mine: true });
        check(n + "post_check with " + what + ", another person's sale: " + (manage ? "with the ticket" : "no number, no total"),
          st === 200 && JSON.stringify(d) === JSON.stringify(manage ? theirs : { state: "posted", mine: false }), [st, d]);
      }
      w = world(js); w.user = { can_post_sales: false, can_manage_till: false };
      [st, d] = await w.post({ token: TOKEN, action: "post_check", post_ref: REF });
      check(n + "post_check with neither right: 403, the database is not asked", st === 403 && /cannot make sales/.test(d.error) && checks().length === 0, [st, d]);
      for (const state of ["running", "not_posted"]) {
        w = world(js); w.answers["rpc/pos_post_check"] = { state, ticket_no: "D-000001" };
        [st, d] = await w.post({ token: TOKEN, action: "post_check", post_ref: REF });
        check(n + "post_check " + state + ": a normal answer with the state alone", st === 200 && JSON.stringify(d) === JSON.stringify({ state }), [st, d]);
      }

      // The list of suspended sales: pos_drafts_view, told the CRM view right as read now; without it no name, no form.
      const drow = { draft_id: 1, created_by: "Zz Person", client_id: "DLD-0001", client_name: "Zz Name", new_client: { name: "Zz Form" }, has_new_client: true, lines: [] };
      for (const crm of [false, true]) {
        w = world(js); w.user = { can_view_crm: crm }; w.answers["rpc/pos_drafts_view"] = [drow];
        [st, d] = await w.post({ token: TOKEN, action: "drafts", p_with_clients: true });
        const c = w.reqs.filter((q) => q.p === "rpc/pos_drafts_view");
        check(n + "drafts " + (crm ? "with" : "without") + " the CRM right: pos_drafts_view with p_with_clients " + crm + ", whatever the body says",
          st === 200 && c.length === 1 && c[0].body.p_with_clients === crm && c[0].body.p_mode === "training" && !w.reqs.some((q) => q.p === "rpc/pos_drafts_list"), [st, c.map((q) => q.body)]);
        check(n + "drafts " + (crm ? "with" : "without") + " the CRM right: " + (crm ? "name and form come out" : "no name and no form, even if the database sent them"),
          crm ? d.drafts[0].client_name === "Zz Name" && d.drafts[0].new_client.name === "Zz Form"
            : !("client_name" in d.drafts[0]) && !("new_client" in d.drafts[0]) && d.drafts[0].has_new_client === true && !/Zz Name|Zz Form/.test(JSON.stringify(d)), [st, d]);
      }

      // Wave 5, slice 5.3b: the sellers from acc_sellers (switched on) with the store in its sorted place; the labels the
      // database answers (seller_label) go out, a name with no label is "Unassigned"; the ticket filter passes the label on;
      // who entered a sale shows by the label acc_seller_names gives that spelling.
      w = world(js); w.sellers = [{ label: "Zz Ann", active: true }, { label: "Zz Tom", active: true }, { label: "Zz Off", active: false }];
      [st, d] = await w.post({ token: TOKEN, action: "reference" });
      check(n + "reference: the switched-on sellers and the store, sorted, no read of crm_sales_reps",
        st === 200 && JSON.stringify(d.sellers) === JSON.stringify(["Shared (store)", "Zz Ann", "Zz Tom"]) && !w.reqs.some((q) => q.p === "crm_sales_reps"), [st, d]);
      w = world(js); w.sellers = [{ label: "Sa", active: true }, { label: "Sz", active: true }];
      [st, d] = await w.post({ token: TOKEN, action: "reference" });
      check(n + "reference: the store between the labels the database sorts around it", st === 200 && JSON.stringify(d.sellers) === JSON.stringify(["Sa", "Shared (store)", "Sz"]), [st, d]);
      w = world(js); w.answers["rpc/pos_ticket_find"] = { count: 3, rows: [
        { ticket_id: PIECE, seller: "Zz Ann Full", seller_label: "Zz Ann" }, { ticket_id: PIECE, seller: "Unassigned", seller_label: "Shared (store)" },
        { ticket_id: PIECE, seller: "Zz Gone", seller_label: null }] };
      [st, d] = await w.post({ token: TOKEN, action: "tickets", filters: { seller: "Zz Ann" } });
      const tf = w.reqs.find((q) => q.p === "rpc/pos_ticket_find");
      check(n + "tickets: the seller filter passes the label on; rows show the database's label, no seller_label key",
        st === 200 && tf && tf.body.p.seller === "Zz Ann" && d.rows.map((r) => r.seller).join("|") === "Zz Ann|Shared (store)|Unassigned"
          && d.rows.every((r) => !("seller_label" in r)) && !w.reqs.some((q) => q.p === "crm_sales_reps"), [st, d, tf && tf.body]);
      w = world(js); w.sellerNames = [{ spelling: "zz person", label: "Zz P" }];
      w.answers["rpc/pos_ticket_detail"] = { ticket: { ticket_id: PIECE, seller: "Zz Ann Full", seller_label: "Zz Ann", entered_by: "Zz Person", receipt_text: "Zz" },
        lines: [{ line_id: PIECE, seller: null, seller_label: null }, { line_id: PIECE, seller: "Zz Bee Full", seller_label: "Zz Bee" }], payments: [] };
      [st, d] = await w.post({ token: TOKEN, action: "ticket", ticket_id: PIECE });
      check(n + "ticket: the labels the database answers, the actor by acc_seller_names, no seller_label key",
        st === 200 && d.ticket.seller === "Zz Ann" && d.ticket.entered_by === "Zz P" && d.lines[0].seller === null && d.lines[1].seller === "Zz Bee"
          && !("seller_label" in d.ticket) && !("seller_label" in d.lines[1]), [st, d]);

      // Backlog 17: the ticket opens with the post right alone (the CRM's "Ticket" button); not with neither right.
      const doc = { ticket: { ticket_id: PIECE, client_id: "DLD-0001", note: "Zz sale of a regular", receipt_text: "Client: Zz Name" }, lines: [], payments: [], client_name: "Zz Name" };
      w = world(js); w.user = { can_view_sales: false, can_post_sales: true, can_view_crm: true }; w.answers["rpc/pos_ticket_detail"] = doc;
      [st, d] = await w.post({ token: TOKEN, action: "ticket", ticket_id: PIECE });
      check(n + "ticket with the post right alone: opens", st === 200 && d.ticket.ticket_id === PIECE, [st, d]);
      w = world(js); w.user = { can_view_sales: false, can_post_sales: true }; w.answers["rpc/pos_ticket_by_line"] = PIECE;
      [st, d] = await w.post({ token: TOKEN, action: "ticket_by_line", line_id: PIECE });
      check(n + "ticket_by_line with the post right alone: answers", st === 200 && d.ticket_id === PIECE, [st, d]);
      w = world(js); w.user = { can_view_sales: false, can_post_sales: false, can_void_sales: true }; w.answers["rpc/pos_ticket_detail"] = doc;
      [st, d] = await w.post({ token: TOKEN, action: "ticket", ticket_id: PIECE });
      check(n + "ticket with neither the view nor the post right: 403", st === 403 && !w.reqs.some((q) => q.p === "rpc/pos_ticket_detail"), [st, d]);
      // A ticket's note only with the CRM view right
      for (const crm of [false, true]) {
        w = world(js); w.user = { can_view_crm: crm }; w.answers["rpc/pos_ticket_detail"] = JSON.parse(JSON.stringify(doc));
        [st, d] = await w.post({ token: TOKEN, action: "ticket", ticket_id: PIECE });
        check(n + "ticket " + (crm ? "with" : "without") + " the CRM right: " + (crm ? "the note comes out" : "no note"),
          st === 200 && (crm ? d.ticket.note === "Zz sale of a regular" : !("note" in d.ticket) && !/regular/.test(JSON.stringify(d))), [st, d]);
      }
    }

    if (s.name === "crm") {
      // Wave 5, slice 5.3b (crm-api v16): the sellers from acc_sellers (switched on or not) with the store in its sorted
      // place; owners by the labels crm_queue reads from the person links; the owner filters by owner_id and owner_kind;
      // an owner assigned by label; a contact stored under the person's name. The old seller list is never read.
      const ANN = "00000000-0000-4000-8000-0000000000a1", OFF = "00000000-0000-4000-8000-0000000000a2";
      const sellers = [{ person_id: ANN, name: "Zz Ann Full", label: "Zz Ann", active: true }, { person_id: OFF, name: "Zz Off Full", label: "Zz Off", active: false },
        { person_id: "00000000-0000-4000-8000-0000000000a3", name: "Zz Bea Full", label: "Zz Bea", active: true }];
      const names = [{ spelling: "zz ann full", person_id: ANN, label: "Zz Ann" }, { spelling: "zz ann", person_id: ANN, label: "Zz Ann" },
        { spelling: "zz ann colibri", person_id: ANN, label: "Zz Ann" }, { spelling: "zz off", person_id: OFF, label: "Zz Off" }];
      const noOldList = (w) => !w.reqs.some((q) => q.p === "crm_sales_reps" || q.p === "crm_rep_aliases");
      w = world(js); w.sellers = sellers;
      [st, d] = await w.post({ token: TOKEN, action: "reference" });
      check(n + "reference: the sellers (a former one too, marked) and the store in its sorted place, no read of the old list",
        st === 200 && JSON.stringify(d.sales_reps) === JSON.stringify([{ label: "Shared (store)", active: true },
          { label: "Zz Ann", active: true }, { label: "Zz Bea", active: true }, { label: "Zz Off", active: false }]) && noOldList(w), [st, d.sales_reps]);
      w = world(js); w.sellers = sellers; w.sellerNames = names;
      w.queue = [{ client_owner: "Zz Ann Colibri", owner_label: "Zz Ann", owner_kind: "named" }, { client_owner: "Unassigned", owner_label: "Shared (store)", owner_kind: "store" },
        { client_owner: "Zz Gone", owner_label: null, owner_kind: "left" }];
      [st, d] = await w.post({ token: TOKEN, action: "facets", column: "owner" });
      const fq = w.reqs.find((q) => q.p === "crm_queue");
      check(n + "facets: owners by the label crm_queue gives, a name with none is Unassigned",
        st === 200 && d.values.map((v) => v.value).sort().join("|") === "Shared (store)|Unassigned|Zz Ann" && /select=client_owner,owner_label/.test(fq.query) && noOldList(w), [st, d, fq && fq.query]);
      w = world(js); w.sellers = sellers; w.sellerNames = names; w.queue = [];
      [st, d] = await w.post({ token: TOKEN, action: "facets", column: "status", owners: ["zz ann", "Shared (store)", "Zz Nobody"], owner_status: "orphaned" });
      const oq = w.reqs.find((q) => q.p === "crm_queue");
      check(n + "the owner filters: the person's link and the store's kind; owner status by kind",
        st === 200 && oq.query.includes("or=(owner_kind.eq.store,owner_id.in.(" + ANN + "))") && oq.query.includes("owner_kind=eq.left") && !/client_owner=/.test(oq.query), [st, oq && oq.query]);
      w = world(js); w.sellers = sellers; w.sellerNames = names;
      [st, d] = await w.post({ token: TOKEN, action: "assign_owner", id: "DLD-0001", owner: "Zz Ann" });
      const ao = w.reqs.find((q) => q.p === "rpc/crm_assign_owner");
      check(n + "assign_owner: the label goes to the database, which picks the person", ao && ao.body.p_owner === "Zz Ann" && noOldList(w), [st, d, ao && ao.body]);
      for (const [by, want] of [["me", "Zz Person"], ["Zz Ann", "Zz Ann Full"]]) {
        w = world(js); w.sellers = sellers; w.sellerNames = names;
        [st, d] = await w.post({ token: TOKEN, action: "contact_add", id: "DLD-0001", on: "2026-10-01", channel: "call", by });
        const ca = w.reqs.find((q) => q.p === "rpc/crm_contact_add");
        check(n + "contact_add by " + by + ": stored under the person's name", ca && ca.body.p_by === want, [st, d, ca && ca.body]);
      }
      w = world(js); w.sellers = sellers; w.sellerNames = names;
      [st, d] = await w.post({ token: TOKEN, action: "contact_add", id: "DLD-0001", on: "2026-10-01", channel: "call", by: "Zz Off" });
      check(n + "contact_add by a seller who has left: refused, nothing written", st === 409 && !w.reqs.some((q) => q.p === "rpc/crm_contact_add"), [st, d]);
      // v18: the pieces reserved for the client come with the card, who reserved each by label
      w = world(js); w.sellers = sellers; w.sellerNames = names; w.card = { client_id: "DLD-0001", record_type: "client" };
      const hold = (by, more) => ({ piece_id: "00000000-0000-4000-8000-0000000000b1", brand: "Zz", serial: "ZZ-1", by, ...more });
      w.answers["rpc/crm_client_reservations"] = { now: [hold("Zz Ann Colibri", { until: "2026-12-29", note: "Zz", price_uzs: 5 })], before: [hold(null, { ended: "bought", ticket_no: "T-1" })] };
      [st, d] = await w.post({ token: TOKEN, action: "client", id: "DLD-0001" });
      const cr = w.reqs.find((q) => q.p === "rpc/crm_client_reservations");
      check(n + "client: the reservations of that client, who reserved by label", st === 200 && cr && cr.body.p_id === "DLD-0001" && JSON.stringify(d.reservations) === JSON.stringify({
        now: [hold("Zz Ann", { until: "2026-12-29", note: "Zz", price_uzs: 5 })], before: [hold(null, { ended: "bought", ticket_no: "T-1" })] }), [st, d && d.reservations, d && d.error]);
      // the export: crm_export_rows gives the owner's stored name (as for v15); v16 labels it with crm_queue's owner_label
      w = world(js); w.sellers = sellers; w.sellerNames = names;
      w.queue = [{ client_id: "DLD-0001", client_owner: "Zz Ann Colibri", owner_label: "Zz Ann", owner_kind: "named" },
        { client_id: "DLD-0002", client_owner: "Unassigned", owner_label: "Shared (store)", owner_kind: "store" },
        { client_id: "DLD-0003", client_owner: "Zz Gone", owner_label: null, owner_kind: "left" }, { client_id: "DLD-0004", client_owner: null, owner_label: null, owner_kind: "store" }];
      w.answers["rpc/crm_export_rows"] = [{ client_id: "DLD-0001", client_owner: "Zz Ann Colibri", last_contact_by: "Zz Ann Colibri" },
        { client_id: "DLD-0002", client_owner: "Unassigned" }, { client_id: "DLD-0003", client_owner: "Zz Gone" }, { client_id: "DLD-0004", client_owner: null }];
      [st, d] = await w.post({ token: TOKEN, action: "export" });
      check(n + "export: the owners by crm_queue's label (a name with none: Unassigned), the actor by label, no source name",
        st === 200 && d.rows.map((r) => String(r.client_owner)).join("|") === "Zz Ann|Shared (store)|Unassigned|null" && d.rows[0].last_contact_by === "Zz Ann"
          && !/Colibri/.test(JSON.stringify(d.rows)) && /select=client_id,client_owner,owner_label,owner_kind/.test(w.reqs.find((q) => q.p === "crm_queue").query) && noOldList(w), [st, d.rows]);
      // "My clients": the login's own label in acc_sellers (by person; the name when there is no sales rep name), only
      // while it sells and is switched on; board_users.crm_rep_label alone makes no one a rep.
      const me = personRow("Zz Person").id;
      for (const action of ["ping", "reference"]) {
        w = world(js); w.user = { crm_rep_label: null }; w.sellers = [{ person_id: me, name: "Zz Person", label: "Zz Person", active: true }];
        [st, d] = await w.post({ token: TOKEN, action });
        check(n + action + ": a seller with no sales rep name is their own rep, by their name", st === 200 && d.my_rep === "Zz Person", [st, d.my_rep]);
        w = world(js); w.user = { crm_rep_label: "Zz Label" }; w.sellers = [{ person_id: me, name: "Zz Person", label: "Zz Label", active: false }];
        [st, d] = await w.post({ token: TOKEN, action });
        check(n + action + ": a sales rep name with no Sells (not a switched-on seller) is no rep", st === 200 && d.my_rep === null, [st, d.my_rep]);
      }
    }
    if (s.name === "crm-cockpit") {
      // Wave 5, slice 5.3b: the reps to pick from are the switched-on sellers (acc_sellers) and the store, sorted.
      w = world(js); w.user = { can_view_all_cockpits: true };
      w.sellers = [{ label: "Zz Ann", active: true }, { label: "Zz Off", active: false }, { label: "Sa", active: true }];
      [st, d] = await w.post({ token: TOKEN, action: "cockpit" });
      check(n + "the picker: the switched-on sellers and the store, sorted, no read of the old list",
        st === 200 && JSON.stringify(d.reps) === JSON.stringify(["Sa", "Shared (store)", "Zz Ann"]) && !w.reqs.some((q) => q.p === "crm_sales_reps"), [st, d]);
      // The rep a login is: its own label in acc_sellers (by person; the name when there is no sales rep name), only while
      // it sells and is switched on; board_users.crm_rep_label alone makes no one a rep.
      const me = personRow("Zz Person").id;
      const cockpitRep = (w) => { const c = w.reqs.find((q) => q.p === "rpc/crm_cockpit"); return c ? c.body.p_rep : undefined; };
      w = world(js); w.user = { crm_rep_label: null }; w.sellers = [{ person_id: me, name: "Zz Person", label: "Zz Person", active: true }];
      [st, d] = await w.post({ token: TOKEN, action: "cockpit" });
      check(n + "a seller with no sales rep name opens their own cockpit, by their name",
        st === 200 && d.own === "Zz Person" && cockpitRep(w) === "Zz Person" && w.reqs.some((q) => q.p === "acc_sellers" && q.query.includes("person_id=eq." + me)), [st, d, cockpitRep(w)]);
      w = world(js); w.user = { crm_rep_label: null }; w.sellers = [{ person_id: me, name: "Zz Person", label: "Zz Person", active: true }];
      [st, d] = await w.post({ token: TOKEN, action: "cockpit", rep: "zz person" });
      check(n + "a seller with no sales rep name may ask for their own cockpit by name", st === 200 && d.own === "Zz Person" && cockpitRep(w) === "Zz Person", [st, d]);
      w = world(js); w.user = { crm_rep_label: "Zz Label" }; w.sellers = [{ person_id: me, name: "Zz Person", label: "Zz Label", active: false }];
      [st, d] = await w.post({ token: TOKEN, action: "cockpit" });
      check(n + "a sales rep name with no Sells (not a switched-on seller): no cockpit", st === 200 && d.rep === null && d.own === null && cockpitRep(w) === undefined, [st, d]);
      w = world(js); w.user = { crm_rep_label: "Zz Label" }; w.sellers = [];
      [st, d] = await w.post({ token: TOKEN, action: "cockpit", rep: "Zz Label" });
      check(n + "a sales rep name with no Sells: asking for it is refused", st === 409 && cockpitRep(w) === undefined, [st, d]);
    }
    if (s.name === "perf") {
      // The edit right: refused before any database call of the action (no write, no read of targets); view alone does not give it.
      for (const body of [{ action: "save_month", month: "2026-10", inputs: {} }, { action: "mark_ticket", month: "2026-10", ticket_id: "00000000-0000-4000-8000-000000000000", mark: {} }, { action: "save_payout", month: "2026-10", seller: "Zz Ann", programme_counts: { zz: 1 }, paid_uzs: 5 }]) {
        w = world(js); w.user = { can_edit_performance: false };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + " without the edit right: 403 with the sentence, and no call after the rights read", st === 403 && d.error === "This account cannot edit Performance." && w.reqs.every((q) => q.p === "rpc/ses_check" || q.p.startsWith("board_users")), [st, d, w.reqs.map((q) => q.p)]);
        w = world(js); w.user = { can_view_performance: false, can_edit_performance: true };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + " with the edit right but no view: the no-access sentence", st === 403 && /does not have access to Performance/.test(d.error), [st, d]);
      }
      // The database refuses too (the right taken away between the service's read and the write): the same sentence and 403.
      for (const [body, fn] of [[{ action: "save_month", month: "2026-10", inputs: {} }, "rpc/perf_save_month"], [{ action: "mark_ticket", month: "2026-10", ticket_id: "00000000-0000-4000-8000-000000000000", mark: {} }, "rpc/perf_mark_ticket"], [{ action: "save_payout", month: "2026-10", seller: "Zz Ann" }, "rpc/perf_save_payout"]]) {
        w = world(js); w.errors = { [fn]: { code: "P0001", message: "This account cannot edit Performance." } };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + " refused by the database for the edit right: 403 with the same sentence", st === 403 && d.error === "This account cannot edit Performance.", [st, d]);
      }
      w = world(js); w.errors = { "rpc/perf_save_month": { code: "P0001", message: "A figure cannot be below zero." } };
      [st, d] = await w.post({ token: TOKEN, action: "save_month", month: "2026-10", inputs: {} });
      check(n + "other database refusals stay 409 with their sentence", st === 409 && d.error === "A figure cannot be below zero.", [st, d]);
      // The target split (wave 4.1): rows are {person_id, share_pct, commission, eligible}; left out, the key is not sent at all.
      const PID = "00000000-0000-4000-8000-00000000000a", PID2 = "00000000-0000-4000-8000-00000000000b";
      const sent = (w2, fn) => { const q = w2.reqs.filter((x) => x.p === fn).pop(); return q ? (typeof q.body === "string" ? JSON.parse(q.body) : q.body) : null; };
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "save_month", month: "2026-10", inputs: { plan_uzs: 100, sellers: [{ person_id: PID.toUpperCase(), share_pct: 62.25, commission: false, seller: "Zz typed", plan_uzs: 5, paid_uzs: 9, programme_counts: { zz: 1 } }, { person_id: PID2, share_pct: 37.75 }] } });
      let pj = sent(w, "rpc/perf_save_month");
      check(n + "save_month passes the split as person, share and the two ticks, and nothing else of a row", st === 200 && pj && pj.p_actor === "Zz Person"
        && JSON.stringify(pj.p.sellers) === JSON.stringify([{ person_id: PID, share_pct: 62.25, commission: false, eligible: true }, { person_id: PID2, share_pct: 37.75, commission: true, eligible: true }]), [st, d, pj]);
      w = world(js);
      await w.post({ token: TOKEN, action: "save_month", month: "2026-10", inputs: { plan_uzs: 100 } });
      pj = sent(w, "rpc/perf_save_month");
      check(n + "save_month without a split sends no sellers key (the split on file stays)", pj && !("sellers" in pj.p) && pj.p.plan_uzs === 100, pj);
      w = world(js);
      await w.post({ token: TOKEN, action: "save_month", month: "2026-10", inputs: { plan_uzs: 100, sellers: [] } });
      pj = sent(w, "rpc/perf_save_month");
      check(n + "save_month with an empty split sends an empty list", pj && Array.isArray(pj.p.sellers) && pj.p.sellers.length === 0, pj);
      for (const [row, why] of [[{ seller: "Zz Ann", plan_uzs: 5 }, "the old row shape"], [{ person_id: "nope", share_pct: 50 }, "a person that is not a reference"], [{ person_id: PID, share_pct: 0 }, "a zero share"],
        [{ person_id: PID, share_pct: 100.5 }, "a share above 100"], [{ person_id: PID, share_pct: 33.333 }, "three decimals"], [{ person_id: PID, share_pct: "50" }, "a share as text"], [{ person_id: PID }, "no share"], ["Zz Ann", "a row that is not an object"]]) {
        w = world(js);
        [st, d] = await w.post({ token: TOKEN, action: "save_month", month: "2026-10", inputs: { plan_uzs: 100, sellers: [row] } });
        check(n + "save_month refuses " + why + " with 400 and writes nothing", st === 400 && !w.reqs.some((q) => q.p === "rpc/perf_save_month"), [st, d]);
      }
      w = world(js); w.errors = { "rpc/perf_save_month": { code: "P0001", message: "Shares must add up to 100%." } };
      [st, d] = await w.post({ token: TOKEN, action: "save_month", month: "2026-10", inputs: { plan_uzs: 100, sellers: [{ person_id: PID, share_pct: 80 }] } });
      check(n + "the database's refusal of a split under 100% comes back as 409 with its sentence", st === 409 && d.error === "Shares must add up to 100%.", [st, d]);
      // save_payout: one person's counts and "Paid"
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "save_payout", month: "2026-10", seller: " Zz Ann ", programme_counts: { focus: 2, newc: null, two: "" }, paid_uzs: 700000 });
      pj = sent(w, "rpc/perf_save_payout");
      check(n + "save_payout passes month, seller, the typed counts and the paid amount", st === 200 && pj && pj.p_actor === "Zz Person"
        && JSON.stringify(pj.p) === JSON.stringify({ month: "2026-10-01", seller: "Zz Ann", programme_counts: { focus: 2 }, paid_uzs: 700000 }), [st, d, pj]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "save_payout", month: "2026-10", seller: "Zz Ann", paid_uzs: 5 });
      pj = sent(w, "rpc/perf_save_payout");
      check(n + "save_payout with only the paid amount passes no counts (the counts on file stay)", st === 200 && pj && JSON.stringify(pj.p) === JSON.stringify({ month: "2026-10-01", seller: "Zz Ann", paid_uzs: 5 }), [st, d, pj]);
      w = world(js);
      [st, d] = await w.post({ token: TOKEN, action: "save_payout", month: "2026-10", seller: "Zz Ann", programme_counts: { focus: 1 } });
      pj = sent(w, "rpc/perf_save_payout");
      check(n + "save_payout with only counts passes no paid amount (the amount on file stays)", st === 200 && pj && JSON.stringify(pj.p) === JSON.stringify({ month: "2026-10-01", seller: "Zz Ann", programme_counts: { focus: 1 } }), [st, d, pj]);
      for (const [extra, why] of [[{ seller: "" }, "no seller"], [{ paid_uzs: -1 }, "a negative amount"], [{ paid_uzs: "5" }, "an amount as text"], [{ programme_counts: { focus: 1.5 } }, "a count that is not whole"],
        [{ programme_counts: { focus: 10000 } }, "a count too large"], [{ programme_counts: [1] }, "counts that are not an object"], [{ month: "soon" }, "a bad month"]]) {
        w = world(js);
        [st, d] = await w.post(Object.assign({ token: TOKEN, action: "save_payout", month: "2026-10", seller: "Zz Ann", programme_counts: {}, paid_uzs: null }, extra));
        check(n + "save_payout refuses " + why + " with 400 and writes nothing", st === 400 && !w.reqs.some((q) => q.p === "rpc/perf_save_payout"), [st, d]);
      }
      w = world(js);
      await w.post({ action: "ping", token: TOKEN });
      const reads = w.reqs.filter((q) => q.p.startsWith("board_users"));
      check(n + "the rights come in ONE read of board_users", reads.length === 1 && /select=can_view_performance,can_edit_performance,can_view_my_performance,can_view_manager_kpis$/.test(reads[0].query), reads.map((q) => q.query));
      for (const [user, want] of [[{ can_edit_performance: false }, false], [{ can_edit_performance: true }, true]]) {
        w = world(js); w.user = user;
        [st, d] = await w.post({ action: "ping", token: TOKEN });
        check(n + "ping tells can_edit " + want, st === 200 && d.ok === true && d.can_edit === want && d.name === "Zz Person", [st, d]);
      }
      w = world(js); w.user = { can_edit_performance: false };
      [st, d] = await w.post({ action: "month", token: TOKEN, month: "2026-10" });
      check(n + "a view-only person still reads the month", st === 200, [st, d]);

      // ---- "My performance" (wave 4.1): its own right, one action, and the tabs the person may see
      const MY_ONLY = { can_view_performance: false, can_edit_performance: false, can_view_my_performance: true, can_view_manager_kpis: false };
      const dbCalls = (w2) => w2.reqs.filter((q) => q.p.startsWith("rpc/") && q.p !== "rpc/ses_check").map((q) => q.p);
      for (const [user, tabs] of [
        [{ can_view_my_performance: false, can_view_manager_kpis: false }, { view: true, edit: true, my: false, managers: false }],
        [{ can_view_my_performance: true, can_view_manager_kpis: true }, { view: true, edit: true, my: true, managers: true }],
        [{ can_edit_performance: false, can_view_my_performance: true }, { view: true, edit: false, my: true, managers: false }],
        [MY_ONLY, { view: false, edit: false, my: true, managers: false }],
        // rows the table check forbids, in case one is ever stored: edit and the managers' right count for nothing without view
        [{ can_view_performance: false, can_edit_performance: true, can_view_my_performance: true, can_view_manager_kpis: true }, { view: false, edit: false, my: true, managers: false }]]) {
        w = world(js); w.user = user;
        [st, d] = await w.post({ action: "ping", token: TOKEN });
        check(n + "ping tells the tabs " + JSON.stringify(tabs), st === 200 && JSON.stringify(d.tabs) === JSON.stringify(tabs) && d.can_edit === tabs.edit && d.name === "Zz Person", [st, d]);
      }
      w = world(js); w.user = { can_view_performance: false, can_edit_performance: false };
      [st, d] = await w.post({ action: "ping", token: TOKEN });
      check(n + "ping with neither right: the no-access sentence", st === 403 && d.error === "This account does not have access to Performance.", [st, d]);
      // a holder of "My performance" alone is refused on every other action, before any database function is called
      for (const body of [{ action: "month", month: "2026-10" }, { action: "year", year: 2026 }, { action: "brands", month: "2026-10" }, { action: "brands", year: 2026 }, { action: "span" },
        { action: "save_month", month: "2026-10", inputs: { plan_uzs: 1 } }, { action: "save_payout", month: "2026-10", seller: "Zz Ann", paid_uzs: 5 },
        { action: "mark_ticket", month: "2026-10", ticket_id: "00000000-0000-4000-8000-000000000000", mark: { basis: "trade" } }]) {
        w = world(js); w.user = MY_ONLY;
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + "My performance alone: " + body.action + (body.year && body.action === "brands" ? " (year)" : "") + " is refused with the no-access sentence and no database function runs",
          st === 403 && d.error === "This account does not have access to Performance." && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
      }
      w = world(js); w.user = MY_ONLY;
      [st, d] = await w.post({ token: TOKEN, action: "usage" });
      check(n + "My performance alone: usage is not an action of this service", st === 400 && /^Unknown action/.test(d.error) && dbCalls(w).length === 0, [st, d]);
      // my: only the right; the person is the session's, whatever the page sends
      w = world(js); w.user = MY_ONLY; w.answers["rpc/perf_my"] = { state: "ok", name: "Zz Person" };
      [st, d] = await w.post({ token: TOKEN, action: "my", month: "2026-10", seller: "Zz Other", name: "Zz Other", p_actor: "Zz Other", actor: "Zz Other", person_id: PID, p_as: PID, store_id: 2 });
      pj = sent(w, "rpc/perf_my");
      check(n + "my: the database is asked for the signed-in person and the month, and nothing else the page sent", st === 200 && d.state === "ok"
        && JSON.stringify(pj) === JSON.stringify({ p_actor: "Zz Person", p_month: "2026-10-01", p_as: null }) && dbCalls(w).join() === "rpc/perf_my", [st, d, pj, dbCalls(w)]);
      w = world(js); w.user = MY_ONLY;
      await w.post({ token: TOKEN, action: "my" });
      pj = sent(w, "rpc/perf_my");
      check(n + "my without a month: the database picks the current one", pj && pj.p_month === null && pj.p_as === null, pj);
      w = world(js); w.user = MY_ONLY;
      [st, d] = await w.post({ token: TOKEN, action: "my", month: "soon" });
      check(n + "my with a bad month: 400, nothing asked", st === 400 && dbCalls(w).length === 0, [st, d]);
      for (const [user, why] of [[{ can_view_my_performance: false }, "sees and edits Performance but has no My performance"], [{ can_view_performance: false, can_edit_performance: false, can_view_my_performance: false }, "has no right at all"]]) {
        w = world(js); w.user = user;
        [st, d] = await w.post({ token: TOKEN, action: "my", month: "2026-10" });
        check(n + "my is refused for a person who " + why, st === 403 && d.error === "This account does not have access to My performance." && dbCalls(w).length === 0, [st, d]);
      }
      // "View as": the edit right only
      for (const [user, why] of [[MY_ONLY, "My performance alone"], [{ can_edit_performance: false, can_view_my_performance: true }, "view without edit"]]) {
        w = world(js); w.user = user;
        [st, d] = await w.post({ token: TOKEN, action: "my", month: "2026-10", as: PID });
        check(n + "my with View as is refused for " + why + ", and the database is not asked", st === 403 && d.error === "This account cannot look at another person's figures." && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
      }
      w = world(js); w.user = { can_view_my_performance: true };
      [st, d] = await w.post({ token: TOKEN, action: "my", month: "2026-10", as: PID.toUpperCase() });
      pj = sent(w, "rpc/perf_my");
      check(n + "my with View as for an editor: the person's id is passed on", st === 200 && JSON.stringify(pj) === JSON.stringify({ p_actor: "Zz Person", p_month: "2026-10-01", p_as: PID }), [st, d, pj]);
      w = world(js); w.user = { can_view_my_performance: true };
      [st, d] = await w.post({ token: TOKEN, action: "my", month: "2026-10", as: "Zz Ann" });
      check(n + "my with View as that is not a person's id (a name): 400, nothing asked", st === 400 && dbCalls(w).length === 0, [st, d]);
      for (const msg of ["This account does not have access to My performance.", "This account cannot look at another person's figures."]) {
        w = world(js); w.user = { can_view_my_performance: true }; w.errors = { "rpc/perf_my": { code: "P0001", message: msg } };
        [st, d] = await w.post({ token: TOKEN, action: "my", month: "2026-10", as: PID });
        check(n + "my refused by the database (the right taken away meanwhile): 403 with the same sentence", st === 403 && d.error === msg, [st, d]);
      }
      w = world(js); w.user = { can_view_my_performance: true }; w.errors = { "rpc/perf_my": { code: "P0001", message: "That person is not on the list of salespeople." } };
      [st, d] = await w.post({ token: TOKEN, action: "my", month: "2026-10", as: PID });
      check(n + "my: another database refusal stays 409 with its sentence", st === 409 && d.error === "That person is not on the list of salespeople.", [st, d]);

      // ---- The managers' scorecards (wave 4.1): their own right; seeing or editing Performance does not open them
      const NO_MGR = "This account does not have access to the managers' KPIs.";
      const MGR = { can_view_manager_kpis: true };
      const CARD = { month: "2026-10", person_id: PID.toUpperCase(), card_id: 12, currency: " EUR ", start_date: "2026-10-09", end_date: null, stores: [1, 2], note: " Zz note ", bonus: 700, paid: 300, zz_extra: 1,
        lines: [{ kind: "store_target", label: " Zz store ", weight_pct: 40, config: { amount: 999, zz: 1, steps: [{ from_pct: 80, pays_pct: 50, zz: 1 }, { from_pct: 100, pays_pct: 100 }] } },
          { kind: "discount", weight_pct: 20, config: { amount: 140, max_pct: 6.5, target: 9 } },
          { kind: "recaptured", label: "Zz back", label_ru: "Зз", weight_pct: 15, config: { amount: 95, target: 4, count: "new", from: "2026-10-09", to: "", actual_manual: 7 } },
          { kind: "new_clients", weight_pct: 15, config: { target: 3 } },
          { kind: "manual", label: "Zz hand", weight_pct: 10, config: { amount: 60, target: 2, from: "2026-10-09", actual_manual: 1 } }] };
      const mgrActions = [[{ action: "managers", month: "2026-10" }, "rpc/perf_managers"], [{ action: "save_manager_card", card: CARD }, "rpc/perf_save_manager_card"], [{ action: "delete_manager_card", card_id: 12 }, "rpc/perf_delete_manager_card"]];
      for (const [body, fn] of mgrActions) {
        for (const [user, why] of [[{ can_view_manager_kpis: false }, "sees and edits Performance but has no Managers' KPIs"], [MY_ONLY, "has My performance alone"],
          [{ can_view_performance: false, can_edit_performance: true, can_view_manager_kpis: true }, "has the right stored without view"], [{ can_view_performance: false, can_edit_performance: false, can_view_manager_kpis: false }, "has no right at all"]]) {
          w = world(js); w.user = user;
          [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
          check(n + body.action + " is refused with 403 for a person who " + why + ", and no database function runs", st === 403 && d.error === NO_MGR && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
        }
        w = world(js); w.user = MGR;
        [st, d] = await w.post(Object.assign({ token: TOKEN, p_actor: "Zz Other", actor: "Zz Other" }, body));
        pj = sent(w, fn);
        check(n + body.action + " with the right reaches " + fn + " as the signed-in person", st === 200 && pj && pj.p_actor === "Zz Person" && dbCalls(w).join() === fn, [st, d, dbCalls(w)]);
        w = world(js); w.user = MGR; w.errors = { [fn]: { code: "P0001", message: NO_MGR } };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + " refused by the database for the right: 403 with the same sentence", st === 403 && d.error === NO_MGR, [st, d]);
        w = world(js); w.user = MGR; w.errors = { [fn]: { code: "P0001", message: "That card was not found. Open the month again." } };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + ": another database refusal stays 409 with its sentence", st === 409 && d.error === "That card was not found. Open the month again.", [st, d]);
      }
      w = world(js); w.user = MGR;
      await w.post({ token: TOKEN, action: "managers", month: "2026-10" });
      check(n + "managers passes the month", JSON.stringify(sent(w, "rpc/perf_managers")) === JSON.stringify({ p_actor: "Zz Person", p_month: "2026-10-01" }), sent(w, "rpc/perf_managers"));
      w = world(js); w.user = MGR;
      await w.post({ token: TOKEN, action: "managers" });
      check(n + "managers without a month: the database picks the current one", sent(w, "rpc/perf_managers").p_month === null, sent(w, "rpc/perf_managers"));
      w = world(js); w.user = MGR;
      [st, d] = await w.post({ token: TOKEN, action: "managers", month: "soon" });
      check(n + "managers with a bad month: 400, nothing asked", st === 400 && dbCalls(w).length === 0, [st, d]);
      w = world(js); w.user = MGR;
      await w.post({ token: TOKEN, action: "save_manager_card", card: CARD });
      pj = sent(w, "rpc/perf_save_manager_card");
      check(n + "save_manager_card passes the card with its bonus, each line with its weight and only the settings of its rule", pj && JSON.stringify(pj.p) === JSON.stringify({
        month: "2026-10-01", person_id: PID, currency: "EUR", start_date: "2026-10-09", end_date: null, note: "Zz note", bonus: 700, paid: 300,
        lines: [{ kind: "store_target", label: "Zz store", label_ru: null, weight_pct: 40, config: { steps: [{ from_pct: 80, pays_pct: 50 }, { from_pct: 100, pays_pct: 100 }] } },
          { kind: "discount", label: null, label_ru: null, weight_pct: 20, config: { max_pct: 6.5 } },
          { kind: "recaptured", label: "Zz back", label_ru: "Зз", weight_pct: 15, config: { target: 4, from: "2026-10-09", to: null } },
          { kind: "new_clients", label: null, label_ru: null, weight_pct: 15, config: { target: 3, from: null, to: null } },
          { kind: "manual", label: "Zz hand", label_ru: null, weight_pct: 10, config: { target: 2, actual_manual: 1 } }],
        card_id: 12, stores: [1, 2] }), pj && pj.p);
      w = world(js); w.user = MGR;
      await w.post({ token: TOKEN, action: "save_manager_card", card: { month: "2026-10", person_id: PID, lines: [] } });
      pj = sent(w, "rpc/perf_save_manager_card");
      check(n + "save_manager_card for a new card with no lines sends no card_id and no stores", pj && !("card_id" in pj.p) && !("stores" in pj.p) && Array.isArray(pj.p.lines) && pj.p.lines.length === 0 && pj.p.paid === null && pj.p.bonus === null, pj && pj.p);
      const line = (o) => Object.assign({}, CARD, { lines: [o] });
      for (const [card, why] of [[null, "no card"], [[CARD], "a card that is not an object"], [Object.assign({}, CARD, { person_id: "Zz Ann" }), "a person that is not a reference"], [Object.assign({}, CARD, { month: "soon" }), "a bad month"],
        [Object.assign({}, CARD, { card_id: "12" }), "a card reference as text"], [Object.assign({}, CARD, { card_id: 0 }), "a card reference of zero"], [Object.assign({}, CARD, { lines: null }), "no lines"],
        [Object.assign({}, CARD, { lines: Array(9).fill(CARD.lines[1]) }), "nine lines"], [Object.assign({}, CARD, { start_date: "9 Oct" }), "a first day that is not a date"],
        [Object.assign({}, CARD, { stores: [] }), "no store"], [Object.assign({}, CARD, { stores: ["1"] }), "a store as text"], [Object.assign({}, CARD, { paid: -1 }), "a negative paid amount"], [Object.assign({}, CARD, { paid: "300" }), "a paid amount as text"],
        [Object.assign({}, CARD, { note: "z".repeat(501) }), "a note that is too long"], [line("Zz"), "a line that is not an object"], [line({ kind: "bonus", weight_pct: 100, config: {} }), "an unknown rule"],
        [line({ kind: "sellout", weight_pct: 100, config: { bands: [{ from: 0.8, pays: 1 }] } }), "the old sell-out kind"], [line({ kind: "kpi", label: "Zz", weight_pct: 100, config: { amount: 5, target: 1, count: "new" } }), "the old KPI kind"],
        [line({ kind: "store_target", weight_pct: 100, config: {} }), "a store target without steps"], [line({ kind: "store_target", weight_pct: 100, config: { steps: [{ from_pct: "80", pays_pct: 50 }] } }), "a step as text"],
        [line({ kind: "store_target", weight_pct: 100, config: { steps: [{ from_pct: 80, pays_pct: 101 }] } }), "a step paying above 100%"],
        [line({ kind: "store_target", weight_pct: 100, config: { steps: [{ from_pct: 70, pays_pct: 10 }, { from_pct: 80, pays_pct: 20 }, { from_pct: 90, pays_pct: 30 }, { from_pct: 100, pays_pct: 40 }] } }), "four steps"],
        [line({ kind: "discount", weight_pct: 100, config: { max_pct: 101 } }), "a discount above 100"], [line({ kind: "discount", weight_pct: 100, config: [] }), "settings that are not an object"],
        [line({ kind: "discount", weight_pct: 101, config: { max_pct: 5 } }), "a weight above 100"], [line({ kind: "discount", weight_pct: "50", config: { max_pct: 5 } }), "a weight as text"],
        [line({ kind: "discount", weight_pct: -1, config: { max_pct: 5 } }), "a negative weight"], [Object.assign({}, CARD, { bonus: -1 }), "a negative bonus"], [Object.assign({}, CARD, { bonus: 10.5 }), "a bonus that is not whole"],
        [Object.assign({}, CARD, { bonus: "700" }), "a bonus as text"],
        [line({ kind: "new_clients", weight_pct: 100, config: { target: 1, from: "soon" } }), "a date that is not a date"],
        [line({ kind: "recaptured", weight_pct: 100, config: { target: 1.5 } }), "a target that is not whole"], [line({ kind: "manual", label: "Zz", weight_pct: 100, config: { target: 1, actual_manual: -1 } }), "a negative result typed"]]) {
        w = world(js); w.user = MGR;
        [st, d] = await w.post({ token: TOKEN, action: "save_manager_card", card });
        check(n + "save_manager_card refuses " + why + " with 400 and writes nothing", st === 400 && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
      }
      w = world(js); w.user = MGR;
      await w.post({ token: TOKEN, action: "delete_manager_card", card_id: 12 });
      check(n + "delete_manager_card passes the card's reference", JSON.stringify(sent(w, "rpc/perf_delete_manager_card")) === JSON.stringify({ p_card: 12, p_actor: "Zz Person" }), sent(w, "rpc/perf_delete_manager_card"));
      for (const bad of ["12", 0, 1.5, null, undefined]) {
        w = world(js); w.user = MGR;
        [st, d] = await w.post({ token: TOKEN, action: "delete_manager_card", card_id: bad });
        check(n + "delete_manager_card refuses the reference " + JSON.stringify(bad) + " with 400 and deletes nothing", st === 400 && dbCalls(w).length === 0, [st, d]);
      }

      // ---- "Whose sale it is" (wave 4.1): the rules are read with See Performance and changed only with Edit Performance
      const RULE = { kind: "note", pattern: "  zzwords  ", basis: " staff ", note: " Zz why ", person_id: PID, zz_extra: 1 };
      const SRULE = { kind: "seller", pattern: "zzsold bee", person_id: PID.toUpperCase(), basis: "founder", note: "Zz", seller: "Zz Typed" };
      const ruleActions = [[{ action: "rules" }, "rpc/perf_rules", false], [{ action: "rule_add", rule: RULE }, "rpc/perf_rule_add", true], [{ action: "rule_remove", list: "basis", id: 7 }, "rpc/perf_rule_remove", true]];
      for (const [body, fn, needsEdit] of ruleActions) {
        for (const [user, why] of [[MY_ONLY, "has My performance alone"], [{ can_view_performance: false, can_edit_performance: true }, "has the edit right stored without view"], [{ can_view_performance: false, can_edit_performance: false }, "has no right at all"]]) {
          w = world(js); w.user = user;
          [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
          check(n + body.action + " is refused with the no-access sentence for a person who " + why + ", and no database function runs", st === 403 && d.error === "This account does not have access to Performance." && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
        }
        w = world(js); w.user = { can_edit_performance: false };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        if (needsEdit) check(n + body.action + " without the edit right: 403 with the sentence, and no database function runs", st === 403 && d.error === "This account cannot edit Performance." && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
        else check(n + body.action + " with See Performance alone: answered", st === 200 && dbCalls(w).join() === fn, [st, d, dbCalls(w)]);
        w = world(js);
        [st, d] = await w.post(Object.assign({ token: TOKEN, p_actor: "Zz Other", actor: "Zz Other" }, body));
        pj = sent(w, fn);
        check(n + body.action + " with the right reaches " + fn + " as the signed-in person", st === 200 && pj && pj.p_actor === "Zz Person" && dbCalls(w).join() === fn, [st, d, dbCalls(w)]);
        w = world(js); w.errors = { [fn]: { code: "P0001", message: "This account cannot edit Performance." } };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + " refused by the database for the edit right: 403 with the same sentence", st === 403 && d.error === "This account cannot edit Performance.", [st, d]);
        w = world(js); w.errors = { [fn]: { code: "P0001", message: "There is already a rule for that." } };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + ": another database refusal stays 409 with its sentence", st === 409 && d.error === "There is already a rule for that.", [st, d]);
      }
      w = world(js);
      await w.post({ token: TOKEN, action: "rules", month: "2026-10", store_id: 2 });
      check(n + "rules passes nothing but the person", JSON.stringify(sent(w, "rpc/perf_rules")) === JSON.stringify({ p_actor: "Zz Person" }), sent(w, "rpc/perf_rules"));
      w = world(js);
      await w.post({ token: TOKEN, action: "rule_add", rule: RULE });
      pj = sent(w, "rpc/perf_rule_add");
      check(n + "rule_add (words in the note) passes kind, words, basis and reason, trimmed, and nothing else", pj && JSON.stringify(pj.p) === JSON.stringify({ kind: "note", pattern: "zzwords", basis: "staff", note: "Zz why" }), pj && pj.p);
      w = world(js);
      await w.post({ token: TOKEN, action: "rule_add", rule: SRULE });
      pj = sent(w, "rpc/perf_rule_add");
      check(n + "rule_add (seller) passes the words and the person's id, never a seller name the page typed", pj && JSON.stringify(pj.p) === JSON.stringify({ kind: "seller", pattern: "zzsold bee", person_id: PID }), pj && pj.p);
      for (const [rule, why] of [[null, "no rule"], [[RULE], "a rule that is not an object"], [Object.assign({}, RULE, { kind: "gift" }), "an unknown kind"], [Object.assign({}, RULE, { kind: null }), "no kind"],
        [Object.assign({}, RULE, { pattern: "z".repeat(81) }), "words that are too long"], [Object.assign({}, RULE, { note: "z".repeat(201) }), "a reason that is too long"],
        [Object.assign({}, SRULE, { person_id: "Zz Bee" }), "a seller that is a name, not a person's id"], [Object.assign({}, SRULE, { person_id: null }), "a seller rule without a person"]]) {
        w = world(js);
        [st, d] = await w.post({ token: TOKEN, action: "rule_add", rule });
        check(n + "rule_add refuses " + why + " with 400 and writes nothing", st === 400 && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
      }
      w = world(js);
      await w.post({ token: TOKEN, action: "rule_remove", list: "seller", id: 7, kind: "basis" });
      check(n + "rule_remove passes the list and the rule's reference", JSON.stringify(sent(w, "rpc/perf_rule_remove")) === JSON.stringify({ p_kind: "seller", p_id: 7, p_actor: "Zz Person" }), sent(w, "rpc/perf_rule_remove"));
      for (const [list, id, why] of [["note", 7, "an unknown list"], [null, 7, "no list"], ["basis", "7", "a reference as text"], ["basis", 0, "a reference of zero"], ["basis", 1.5, "a reference that is not whole"], ["basis", null, "no reference"]]) {
        w = world(js);
        [st, d] = await w.post({ token: TOKEN, action: "rule_remove", list, id });
        check(n + "rule_remove refuses " + why + " with 400 and removes nothing", st === 400 && dbCalls(w).length === 0, [st, d]);
      }

      // ---- "Correct ticket" (wave 4.1): the month document carries the earlier sellers (perf_earlier_sellers) for the seller list
      const EARLIER = [{ seller: "Zz Left Lately", name: "Zz Left Lately" }];
      const monthActions = [[{ action: "month", month: "2026-10" }, "rpc/perf_month"], [{ action: "mark_ticket", month: "2026-10", ticket_id: "00000000-0000-4000-8000-000000000000", mark: { seller: "Zz Left Lately" } }, "rpc/perf_mark_ticket"],
        [{ action: "save_month", month: "2026-10", inputs: {} }, "rpc/perf_save_month"], [{ action: "save_payout", month: "2026-10", seller: "Zz Ann", paid_uzs: null }, "rpc/perf_save_payout"]];
      for (const [body, fn] of monthActions) {
        w = world(js); w.answers["rpc/perf_earlier_sellers"] = EARLIER; w.answers["rpc/perf_month"] = { month: "2026-10-01", tickets: [] }; w.answers["rpc/perf_save_month"] = { month: "2026-10-01", tickets: [] }; w.answers["rpc/perf_save_payout"] = { month: "2026-10-01", tickets: [] };
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + ": the month document carries the earlier sellers, read with no actor and no store from the page", st === 200 && d.month === "2026-10-01" && JSON.stringify(d.earlier_sellers) === JSON.stringify(EARLIER)
          && dbCalls(w).includes(fn) && JSON.stringify(sent(w, "rpc/perf_earlier_sellers")) === "{}", [st, d, dbCalls(w)]);
        w = world(js); w.user = MY_ONLY;
        [st, d] = await w.post(Object.assign({ token: TOKEN }, body));
        check(n + body.action + ": a holder of My performance alone gets 403 and no earlier seller is read", st === 403 && dbCalls(w).length === 0, [st, d, dbCalls(w)]);
      }
      w = world(js); w.answers["rpc/perf_earlier_sellers"] = null;
      [st, d] = await w.post({ token: TOKEN, action: "month", month: "2026-10" });
      check(n + "month: no earlier seller is an empty list", st === 200 && Array.isArray(d.earlier_sellers) && d.earlier_sellers.length === 0, [st, d]);
      w = world(js); w.errors = { "rpc/perf_mark_ticket": { code: "P0001", message: "Choose the seller from the list." } };
      [st, d] = await w.post(Object.assign({ token: TOKEN }, monthActions[1][0]));
      check(n + "mark_ticket: a seller the database does not know is 409 with its sentence, and the month is not read", st === 409 && d.error === "Choose the seller from the list." && !dbCalls(w).includes("rpc/perf_month"), [st, d, dbCalls(w)]);
      w = world(js);
      await w.post({ token: TOKEN, action: "mark_ticket", month: "2026-10", ticket_id: "00000000-0000-4000-8000-000000000000", mark: { seller: "  Zz Left Lately  " } });
      check(n + "mark_ticket passes the seller trimmed, as chosen", sent(w, "rpc/perf_mark_ticket").p.seller === "Zz Left Lately", sent(w, "rpc/perf_mark_ticket"));
    }

    w = world(js);
    [st, d] = await w.post({ action: "unlock", passcode: "anything", token: TOKEN });
    check(n + "unlock is an unknown action: 400, no session made", st === 400 && /^Unknown action/.test(d.error) && w.reqs.every((q) => q.p !== "editor_sessions" && q.p !== "auth_attempts"), [st, d]);

    check(n + "the code has no auth_attempts and no session lookup by token", !/auth_attempts/.test(js) && !/editor_sessions\?token=eq\./.test(js) && !/"Access-Control-Allow-Origin":\s*"\*"/.test(js));
  })();
}

function originOnlyChecks(s, js) {
  const n = s.name + ": ";
  return (async () => {
    let w = world(js), st, d;
    [st, d] = await w.post({ action: "health" }, null);
    check(n + "health with no origin answers 200", st === 200 && d.ok === true, [st, d]);
    w = world(js);
    [st, d] = await w.post({ action: "health" }, FOREIGN);
    check(n + "a foreign origin is refused with 403 before any database call", st === 403 && w.reqs.length === 0 && !w.last.headers.get("access-control-allow-origin"), [st, d, w.reqs.length]);
    [st, d] = await w.post({ import_key: "k".repeat(40), source: "x", chats: [{}] }, FOREIGN);
    check(n + "a foreign origin with a load is refused too, nothing claimed", st === 403 && w.reqs.length === 0, [st, d]);
    let r = await w.options(FOREIGN);
    check(n + "OPTIONS from a foreign origin is refused", r.status === 403 && !r.headers.get("access-control-allow-origin"), r.status);
    r = await w.options(OURS);
    check(n + "OPTIONS from our page names that page, not *", r.status === 200 && r.headers.get("access-control-allow-origin") === OURS && r.headers.get("vary") === "Origin", [r.status]);
    w = world(js);
    [st, d] = await w.post({ import_key: "short", source: "x", chats: [{}] }, null);
    check(n + "no origin with a bad key: 401 as before", st === 401 && /one-time key/.test(d.error), [st, d]);
    w = world(js);
    [st, d] = await w.post({ import_key: "k".repeat(40), source: "x", chats: [{}] }, null);
    check(n + "no origin with an unknown key: 401, the claim was tried", st === 401 && /not valid/.test(d.error) && w.reqs.some((q) => q.p.startsWith("crm_import_tokens")), [st, d]);
    // Follow-up 5.5: the Colibri ticket load is switched off. The whole request is refused, its key is not claimed.
    w = world(js);
    [st, d] = await w.post({ import_key: "k".repeat(40), source: "x", chats: [{}], tickets: { tickets: [{}] } }, null);
    check(n + "a ticket load is refused with 410, nothing claimed and nothing loaded", st === 410 && /switched off: sales are posted through the Cash Registry/.test(d.error) && w.reqs.length === 0, [st, d, w.reqs.length]);
    check(n + "the service no longer names the ticket loader as a call", !/rpc\("ops_load_tickets"/.test(read(s.file)), "");
    // The three pieces of the shared block that this file has (it has no str/rpc/messages for the whole block).
    const home = blockOf(HOME.file) || "";
    const own = read(s.file);
    const pieces = [/const ALLOWED_ORIGINS[^\n]*\n/, /function originOf\(req: Request\)[\s\S]*?\n}\n/, /function corsFor\(req: Request\)[\s\S]*?\n}\n/].map((re) => (home.match(re) || [""])[0]);
    check(n + "ALLOWED_ORIGINS, originOf and corsFor are the block's text, byte for byte", pieces.every((p) => p.length > 20 && own.includes(p)), pieces.map((p) => p.length));
  })();
}

(async () => {
  const homeBlock = blockOf(HOME.file);
  check("home: the shared block is there", !!homeBlock && homeBlock.length > 500);
  for (const s of SERVICES) {
    if (s.pending) { console.log("SKIP (second half) " + s.name + "  (" + s.file + ")"); continue; }
    const own = blockOf(s.file);
    if (!s.originOnly) check(s.name + ": the shared sign-in block is identical to home's", own !== null && own === homeBlock, own === null ? "no block markers" : "text differs");
    let js;
    try { js = compile(s.file); } catch (e) { check(s.name + ": compiles", false, String(e.message).split("\n")[0]); continue; }
    try { await (s.originOnly ? originOnlyChecks(s, js) : sessionChecks(s, js)); }
    catch (e) { check(s.name + ": runs", false, String(e && e.message || e).split("\n")[0]); }
  }
  const pending = SERVICES.filter((s) => s.pending).length;
  console.log(`\n${pass} passed, ${fail} failed, ${pending} skipped (second half)`);
  process.exit(fail ? 1 : 0);
})();
