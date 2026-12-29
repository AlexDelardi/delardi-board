// Checks for labels-api (labels/src/api/index.ts) without Deno or a database: the function is compiled with esbuild
// and run in Node against a stand-in for PostgREST. What is checked here is the function's own work: the session, the
// shapes it lets through, the exact arguments that reach each database function, and how refusals and faults travel.
// The rules themselves are in the database and are tested there (db/tests/lbl_t2_labels_tool.sql); the shared sign-in
// block is checked for every service in qa/api-session.cjs. The contract is api/README.md.
// Run from anywhere:  NODE_PATH=/opt/npm-tools/node_modules node labels/src/qa/api.test.cjs   (qa/run-all.sh runs this)
const esbuild = require("esbuild");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), vm = require("vm");

let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const js = esbuild.transformSync(fs.readFileSync(path.join(__dirname, "..", "api", "index.ts"), "utf8").replace(/^import .*$/m, ""), { loader: "ts", format: "cjs" }).code;

const OURS = "https://alexdelardi.github.io", FOREIGN = "https://evil.example";
const NOT_VALID = "That session is not valid. Enter your passcode again.";
const EXPIRED = "Your session has expired. Enter your passcode again.";
const NO_ACCESS = "This account does not have access to Labels.";
const GENERAL = "Something went wrong on the server.";
const PRICE = "Each piece needs price_uzs: a whole number from 0, or null when it has no price.";

// A stand-in database: sessions by token, ses_check over them, and a scripted answer for each lbl_* function.
// w.reqs is every request that reached it, w.checks the bodies of ses_check, w.rpc the calls of any other function
// ({ fn, args }) and w.raw their bodies as they were sent.
const made = [];
function world(env, key = "service-key") {
  const w = { errors: [], sessions: [], reqs: [], checks: [], rpc: [], raw: [], script: {}, handler: null, last: null };
  made.push(w);
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
  w.fetch = async (url, init = {}) => {
    const p = new URL(url).pathname.replace("/rest/v1/", ""), body = init.body ? JSON.parse(init.body) : null;
    w.reqs.push({ p, method: init.method || "GET" });
    if (init.headers.apikey !== key) return res(401, { message: "no key" });
    if (p === "rpc/ses_check") {
      w.checks.push(body);
      const s = w.sessions.find((x) => x.token === body.p_token);
      if (!s) return res(200, { ok: false, reason: "unknown" });
      if (s.idle) return res(200, { ok: false, reason: "idle" });
      if (Date.parse(s.expires_at) <= Date.now()) return res(200, { ok: false, reason: "expired" });
      return res(200, { ok: true, name: s.display_name, expires_at: s.expires_at });
    }
    if (p.startsWith("rpc/")) {
      const fn = p.slice(4); w.rpc.push({ fn, args: body }); w.raw.push(init.body);
      const s = w.script[fn], out = typeof s === "function" ? s(body) : s;
      // __refuse: the database raised; P0001 (a plain raise exception) unless another code is given. __raw: an answer
      // that is not PostgREST's at all.
      if (out && out.__raw) return res(out.__raw[0], out.__raw[1]);
      if (out && out.__refuse) return res(400, { code: out.code || "P0001", message: out.__refuse, details: out.details || null, hint: out.hint || null });
      return res(200, out === undefined ? null : out);
    }
    if (p === "board_users") return res(200, [{ name: "x" }]);
    return res(404, { message: "unknown path " + p });
  };
  const log = (...a) => w.errors.push(a.join(" "));
  const sandbox = { Deno: { env: { get: (k) => env[k] }, serve: (h) => { w.handler = h; } }, fetch: w.fetch, crypto: globalThis.crypto, TextEncoder, TextDecoder, URL, Response, Request,
    console: { error: log, log, warn: log, info: log }, module: { exports: {} }, exports: {} };
  vm.runInNewContext(js, sandbox);
  // origin: left out = our page, null = no Origin header (a script, not a browser page), a string = that page.
  // A body that is a string is sent as it is.
  w.send = async (method, body, origin) => {
    const headers = { "content-type": "application/json" };
    if (origin !== null) headers.origin = origin || OURS;
    w.last = await w.handler(new Request("https://x/functions/v1/labels-api", { method, headers, body: body === undefined || typeof body === "string" ? body : JSON.stringify(body) }));
    return w.last;
  };
  w.post = async (body, origin) => { const r = await w.send("POST", body, origin); return [r.status, await r.json()]; };
  // a live session, as the single sign-in would have made it
  w.login = (over) => { const token = crypto.randomBytes(32).toString("hex"); w.sessions.push({ token, display_name: "Zz Printer", expires_at: new Date(Date.now() + 3600e3).toISOString(), ...over }); return token; };
  return w;
}
// Each body is sent with a live session. All must be 400 with that sentence and nothing else, and no database function
// may be asked.
async function refused(w, token, bodies, sentence) {
  const n = w.rpc.length, out = [];
  for (const b of bodies) out.push(await w.post({ token, ...b }));
  return { ok: out.length > 0 && out.every(([st, d]) => st === 400 && same(d, { error: sentence })) && w.rpc.length === n, out: out.map(([st, d]) => [st, d.error]) };
}

const ENV = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
const BATCH = "0a1b2c3d-0000-4000-8000-00000000abcd";
const P1 = "11111111-2222-4333-8444-555555555555", P2 = "99999999-2222-4333-8444-555555555555";
const piece = (over) => ({ piece_id: P1, tag_code: "200000000011", price_uzs: 2500000, ...over });
// one request of each action that needs a session, in a shape the service lets through
const ACTIONS = [{ action: "start" }, { action: "list", filter: {} }, { action: "record", batch: BATCH, layout: "tag_58x31", pieces: [piece()] }];
const each = async (w, extra) => { const out = []; for (const a of ACTIONS) out.push(await w.post({ ...a, ...extra })); return out; };

(async () => {
  // ---- the door: health, pages that are not ours, methods, bodies
  let w = world(ENV), st, d, r, n, bad, outs;
  [st, d] = await w.post({ action: "health" }, null);
  check("health: answers without a token after one read of the database, and says which kind of key it runs with", st === 200 && same(d, { ok: true, key: "legacy" }) && same(w.reqs, [{ p: "board_users", method: "GET" }]), [st, d, w.reqs]);
  const ws = world({ ...ENV, SUPABASE_SECRET_KEYS: JSON.stringify({ default: "zz-secret-key" }) }, "zz-secret-key");
  [st, d] = await ws.post({ action: "health" }, null);
  check("health with a secret key: says \"secret\", never the key", st === 200 && same(d, { ok: true, key: "secret" }), [st, d]);

  const token = w.login();
  n = w.reqs.length;
  [st, d] = await w.post({ action: "start", token }, FOREIGN);
  check("a page that is not ours: 403 before anything is read, and the answer does not name it", st === 403 && same(d, { error: "Open the tools from the Delardi tools page." }) && w.reqs.length === n && !w.last.headers.get("access-control-allow-origin"), [st, d]);
  r = await w.send("OPTIONS", undefined, FOREIGN);
  check("a page that is not ours gets no answer to its preflight either", r.status === 403 && !r.headers.get("access-control-allow-origin") && w.reqs.length === n, r.status);
  r = await w.send("OPTIONS");
  check("our page's preflight is answered and names that page, not *", r.status === 200 && r.headers.get("access-control-allow-origin") === OURS && w.reqs.length === n, [r.status, r.headers.get("access-control-allow-origin")]);
  r = await w.send("GET");
  check("any method but POST: 405", r.status === 405 && same(await r.json(), { error: "Use POST." }) && w.reqs.length === n, r.status);
  outs = [];
  for (const raw of ["not json", "[1,2]", "null", "\"start\"", "7"]) { r = await w.send("POST", raw); outs.push([r.status, (await r.json()).error]); }
  check("a body that is not JSON, or not a JSON object: 400, nothing is read", same(outs, [[400, "Body must be JSON."]].concat(Array(4).fill([400, "Body must be a JSON object."]))) && w.reqs.length === n, outs);

  // ---- sessions
  w = world(ENV);
  outs = await each(w);
  check("no token: 401 with the not-valid sentence for start, list and record, and the database is not asked at all", outs.every(([x, b]) => x === 401 && same(b, { error: NOT_VALID })) && w.reqs.length === 0, outs);
  [st, d] = await w.post({ action: "start", token: "short" });
  check("a token too short to be one: the same, and the database is not asked", st === 401 && d.error === NOT_VALID && w.reqs.length === 0, [st, d]);
  outs = [await w.post({ action: "list" }), await w.post({ action: "record", batch: "zz", layout: "zz", pieces: [] })];
  check("a wrong shape without a session: 401 all the same, the session comes first", outs.every(([x, b]) => x === 401 && same(b, { error: NOT_VALID })) && w.reqs.length === 0, outs);
  outs = await each(w, { token: "u".repeat(64) });
  check("an unknown token: 401 with the not-valid sentence; the database was asked about it for the tool \"labels\", and for nothing else",
    outs.every(([x, b]) => x === 401 && same(b, { error: NOT_VALID })) && w.checks.length === 3 && w.checks.every((c) => same(c, { p_token: "u".repeat(64), p_tool: "labels" })) && w.rpc.length === 0, [outs, w.checks]);
  outs = await each(w, { token: w.login({ expires_at: new Date(Date.now() - 1000).toISOString() }) });
  check("an expired session: 401 with the expired sentence for start, list and record", outs.every(([x, b]) => x === 401 && same(b, { error: EXPIRED })) && w.rpc.length === 0, outs);
  outs = await each(w, { token: w.login({ idle: true }) });
  check("a session idle too long: the same sentence", outs.every(([x, b]) => x === 401 && same(b, { error: EXPIRED })) && w.rpc.length === 0, outs);

  // ---- start
  w = world(ENV);
  const t = w.login(), asked = () => w.rpc.at(-1);
  const START = { me: { name: "Zz Printer" }, counts: { in_store: 7, no_tag: 3, price_changed: 1 }, brands: [{ brand: "Zz Brand", n: 7, no_tag: 3 }],
    arrivals: [{ key: "Zz Brand|2026-12-24", brand: "Zz Brand", arrived: "2026-12-24", n: 7, no_tag: 3 }] };
  w.script.lbl_start = START;
  [st, d] = await w.post({ action: "start", token: t, p_actor: "Zz Other", actor: "Zz Other", name: "Zz Other", filter: { which: "all" } });
  check("start: lbl_start is asked in the session's name, whatever the body says, and with nothing else", st === 200 && w.rpc.length === 1 && same(asked(), { fn: "lbl_start", args: { p_actor: "Zz Printer" } }), w.rpc);
  check("start: the database's answer as it is", same(d, START), d);
  check("start: the session was checked first, for the tool \"labels\"", same(w.reqs.map((q) => q.p), ["rpc/ses_check", "rpc/lbl_start"]) && same(w.checks, [{ p_token: t, p_tool: "labels" }]), w.reqs);

  // ---- list
  const LIST = { total: 1, pieces: [{ piece_id: P1, tag_code: "200000000011", brand: "Zz Brand", price_uzs: 2500000, tag: "none", last: null, prints: 0 }] };
  const FULL = { which: "price_changed", brand: "Zz Brand", arrival: "Zz Brand|2026-12-24", q: "zz-1" };
  w.script.lbl_list = LIST;
  [st, d] = await w.post({ action: "list", token: t, filter: { page: 2, ...FULL, states: ["sold"], limit: 9999, p_actor: "Zz Other" }, p_actor: "Zz Other", p: { which: "all" }, which: "all" });
  check("list: lbl_list is asked in the session's name with the four keys of the filter, and nothing else of it or of the body", st === 200 && same(asked(), { fn: "lbl_list", args: { p_actor: "Zz Printer", p: FULL } }), asked());
  check("list: the database's answer as it is", same(d, LIST), d);
  outs = [];
  for (const which of ["no_tag", "price_changed", "all"]) { [st] = await w.post({ action: "list", token: t, filter: { which } }); outs.push([st, asked().args.p]); }
  check("list: each of the three words for which goes through", same(outs, [[200, { which: "no_tag" }], [200, { which: "price_changed" }], [200, { which: "all" }]]), outs);
  [st, d] = await w.post({ action: "list", token: t, filter: {} });
  check("list: an empty filter is passed on empty", st === 200 && same(asked(), { fn: "lbl_list", args: { p_actor: "Zz Printer", p: {} } }), asked());
  [st, d] = await w.post({ action: "list", token: t, filter: { q: "  2000 0000 0011 " } });
  check("list: q is passed on as typed, spaces and all; a key that is not sent is not passed on", st === 200 && same(asked().args.p, { q: "  2000 0000 0011 " }), asked());
  [st, d] = await w.post({ action: "list", token: t, filter: { brand: "", arrival: "Zz Brand|", q: "" } });
  check("list: an empty text and an arrival without a date go through as they are", st === 200 && same(asked().args.p, { brand: "", arrival: "Zz Brand|", q: "" }), asked());
  [st, d] = await w.post({ action: "list", token: t, filter: { brand: "b".repeat(120), arrival: "a".repeat(120), q: "q".repeat(80) } });
  check("list: 120 characters of brand and of arrival and 80 of q are allowed", st === 200 && same(asked().args.p, { brand: "b".repeat(120), arrival: "a".repeat(120), q: "q".repeat(80) }), [st, d]);
  [st, d] = await w.post({ action: "list", token: t, filter: { brand: "Zz\u0000 Brand", arrival: "Zz Brand|\u0000", q: "zz\u0000-1" } });
  check("list: NUL characters are dropped, nothing else of a text is changed", st === 200 && same(asked().args.p, { brand: "Zz Brand", arrival: "Zz Brand|", q: "zz-1" }), asked());

  bad = await refused(w, t, [undefined, null, "all", 7, true, [], [{ which: "all" }]].map((filter) => ({ action: "list", filter })), "filter must be an object.");
  check("list: a filter that is absent or not an object: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, ["sold", "", "ALL", " all", "all ", "no_tag,all", 7, null, true, ["all"], { all: 1 }].map((which) => ({ action: "list", filter: { which } })), "which must be no_tag, price_changed or all.");
  check("list: a which that is none of the three words: 400, the database is not asked", bad.ok, bad.out);
  for (const [k, max] of [["brand", 120], ["arrival", 120], ["q", 80]]) {
    bad = await refused(w, t, [7, null, true, ["Zz"], { a: 1 }, "z".repeat(max + 1)].map((v) => ({ action: "list", filter: { ...FULL, [k]: v } })), `${k} must be text of at most ${max} characters.`);
    check(`list: ${k} that is not text, or is longer than ${max} characters: 400, the database is not asked`, bad.ok, bad.out);
  }
  // the pieces named by their ids
  [st, d] = await w.post({ action: "list", token: t, filter: { pieces: [P2.toUpperCase(), P1] } });
  check("list: pieces goes through as the key pieces of p, in the order sent and in lower case", st === 200 && same(asked(), { fn: "lbl_list", args: { p_actor: "Zz Printer", p: { pieces: [P2, P1] } } }) && same(d, LIST), asked());
  [st, d] = await w.post({ action: "list", token: t, filter: { ...FULL, pieces: [P1] } });
  check("list: pieces beside the other four keys: all five are passed on", st === 200 && same(asked().args.p, { ...FULL, pieces: [P1] }), asked());
  const ids = (k) => Array.from({ length: k }, (_, i) => P1.slice(0, 24) + String(i).padStart(12, "0"));
  [st, d] = await w.post({ action: "list", token: t, filter: { pieces: ids(500) } });
  check("list: 500 pieces are allowed, and all of them are passed on", st === 200 && same(asked().args.p, { pieces: ids(500) }), [st, d]);
  bad = await refused(w, t, [null, "", P1, 7, true, { 0: P1 }, [], ids(501)].map((pieces) => ({ action: "list", filter: { pieces } })), "A read takes 1 to 500 pieces.");
  check("list: pieces that is not an array, is empty or has more than 500: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, [null, "", "zz", 7, true, [P1], { piece_id: P1 }, P1 + "0", " " + P1, P1 + "\n", P1.replace(/-/g, "")].map((x) => ({ action: "list", filter: { pieces: [P2, x] } })), "That is not a valid piece reference.");
  check("list: one element of pieces that is no UUID in text: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, [{ which: "sold" }].map((o) => ({ action: "list", filter: { ...o, pieces: [P1] } })), "which must be no_tag, price_changed or all.");
  check("list: with pieces the other keys keep their rules", bad.ok, bad.out);

  // ---- record
  const RECORD = { recorded: 2, pieces: LIST.pieces };
  const good = (over) => ({ action: "record", batch: BATCH, layout: "tag_58x31", pieces: [piece()], ...over });
  w.script.lbl_record = RECORD;
  [st, d] = await w.post({ token: t, ...good({ batch: BATCH.toUpperCase(), layout: "dumbbell_56x13", p_actor: "Zz Other", printed_by: "Zz Other", reprint: false, p_batch: P2,
    pieces: [{ brand: "Zz Brand", piece_id: P1.toUpperCase(), serial: "ZZ-1", tag_code: "200000000011", reprint: false, price_uzs: 2500000, printed_by: "Zz Other", store_id: 2 },
      { price_uzs: null, tag_code: "200000000028", piece_id: P2 }] }) });
  check("record: lbl_record is asked in the session's name with the batch, the layout and, of each piece, its three keys and nothing else",
    st === 200 && same(asked(), { fn: "lbl_record", args: { p_actor: "Zz Printer", p_batch: BATCH, p_layout: "dumbbell_56x13",
      p_pieces: [{ piece_id: P1, tag_code: "200000000011", price_uzs: 2500000 }, { piece_id: P2, tag_code: "200000000028", price_uzs: null }] } }), asked());
  check("record: the database's answer as it is", same(d, RECORD), d);
  [st, d] = await w.post({ token: t, ...good() });
  check("record: the other layout goes through too", st === 200 && asked().args.p_layout === "tag_58x31", asked());
  [st, d] = await w.post({ token: t, ...good({ pieces: [piece({ price_uzs: 0 }), piece({ piece_id: P2, price_uzs: 9007199254740991 })] }) });
  check("record: a price of 0 and the largest whole number go through, digit for digit", st === 200 && w.raw.at(-1).includes('"price_uzs":0}') && w.raw.at(-1).includes('"price_uzs":9007199254740991}'), w.raw.at(-1));
  const many = (k) => Array.from({ length: k }, (_, i) => piece({ piece_id: P1.slice(0, 24) + String(i).padStart(12, "0") }));
  [st, d] = await w.post({ token: t, ...good({ pieces: many(500) }) });
  check("record: 500 pieces are allowed, and all of them are passed on", st === 200 && asked().args.p_pieces.length === 500 && same(asked().args.p_pieces, many(500)), [st, d]);

  // price_uzs: null is a piece with no price. A key that is left out is a wrong shape: the database would store "no
  // price" for it, and the record would say what the paper does not.
  n = w.rpc.length;
  [st, d] = await w.post({ token: t, ...good({ pieces: [{ piece_id: P1, tag_code: "200000000011" }] }) });
  check("record: a piece without the key price_uzs: 400, the database is not asked", st === 400 && same(d, { error: PRICE }) && w.rpc.length === n, [st, d]);
  [st, d] = await w.post({ token: t, ...good({ pieces: [piece(), piece({ piece_id: P2, price_uzs: null }), { piece_id: P2, tag_code: "200000000028" }] }) });
  check("record: one piece without the key among pieces that have it: 400, nothing of the batch reaches the database", st === 400 && same(d, { error: PRICE }) && w.rpc.length === n, [st, d]);
  [st, d] = await w.post({ token: t, ...good({ pieces: [{ piece_id: P1, tag_code: "200000000011", price_uzs: null }] }) });
  check("record: price_uzs null goes through as null, the key kept", st === 200 && w.rpc.length === n + 1 && w.raw.at(-1).includes('"price_uzs":null}') && same(asked().args.p_pieces, [{ piece_id: P1, tag_code: "200000000011", price_uzs: null }]), w.raw.at(-1));
  bad = await refused(w, t, [-1, 1.5, "100", "", true, false, {}, [5], 9007199254740992, 1e300].map((price_uzs) => good({ pieces: [piece(), piece({ piece_id: P2, price_uzs })] })), PRICE);
  check("record: a price below zero, not whole, above the largest whole number or not a number: 400, the database is not asked", bad.ok, bad.out);

  bad = await refused(w, t, [undefined, null, "", "zz", BATCH + "0", BATCH.slice(1), " " + BATCH, BATCH + "\n", BATCH.replace(/-/g, ""), 7, [BATCH], { id: BATCH }].map((batch) => good({ batch })), "That is not a valid batch reference.");
  check("record: a batch that is absent or not a UUID: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, [undefined, null, "", "tag", "TAG_58X31", "tag_58x31 ", "tag_58x31,dumbbell_56x13", 7, ["tag_58x31"]].map((layout) => good({ layout })), "That is not a tag layout.");
  check("record: a layout that is absent or neither of the two: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, [undefined, null, "x", 7, {}, { 0: piece(), length: 1 }, [], many(501)].map((pieces) => good({ pieces })), "A batch takes 1 to 500 tags.");
  check("record: pieces that are absent, not a list, none or 501: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, [null, "x", 7, true, [piece()]].map((x) => good({ pieces: [piece(), x] })), "A piece must be an object.");
  check("record: a piece that is not an object: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, [undefined, null, "", "zz", P1 + "0", " " + P1, 7, [P1]].map((piece_id) => good({ pieces: [piece(), piece({ piece_id })] })), "That is not a valid piece reference.");
  check("record: a piece_id that is absent or not a UUID: 400, the database is not asked", bad.ok, bad.out);
  bad = await refused(w, t, [undefined, null, "", "20000000001", "2000000000111", "2000 0000 0011", "20000000001a", " 200000000011", "200000000011\n", "２０００００００００１１", 200000000011, ["200000000011"]]
    .map((tag_code) => good({ pieces: [piece(), piece({ tag_code })] })), "A tag code is 12 digits.");
  check("record: a tag_code that is absent or not text of exactly 12 digits: 400, the database is not asked", bad.ok, bad.out);

  // ---- refusals and faults from the database
  const STALE = "A piece in this batch is not on file with that code. Load the list again.";
  for (const fn of ["lbl_start", "lbl_list", "lbl_record"]) w.script[fn] = { __refuse: NO_ACCESS };
  outs = await each(w, { token: t });
  check("a right taken away, or never given: the database's refusal becomes 403 for start, list and record, so the page locks", outs.every(([x, b]) => x === 403 && same(b, { error: NO_ACCESS })), outs);
  w.script.lbl_start = { __refuse: "Zz: start says no." }; w.script.lbl_list = { __refuse: "Zz: list says no." }; w.script.lbl_record = { __refuse: STALE };
  outs = await each(w, { token: t });
  check("any other refusal of the database: 409 with its sentence, word for word", same(outs, [[409, { error: "Zz: start says no." }], [409, { error: "Zz: list says no." }], [409, { error: STALE }]]), outs);
  // not a refusal: anything that is not SQLSTATE P0001. What the database said must not reach the caller.
  const FAULT = { __refuse: "invalid input syntax for type bigint: \"Zz value\"", code: "22P02", details: "Zz private detail of a row", hint: "Zz hint" };
  for (const fn of ["lbl_start", "lbl_list", "lbl_record"]) w.script[fn] = FAULT;
  w.errors.length = 0;
  outs = await each(w, { token: t });
  check("a failure that is not a refusal: 500 with the general sentence and nothing else, for start, list and record", outs.every(([x, b]) => x === 500 && same(b, { error: GENERAL })), outs);
  check("... the answer holds none of what the database said", !/bigint|Zz|private|hint|22P02/.test(JSON.stringify(outs)), outs);
  check("... the detail is in the function's log, once for each", w.errors.length === 3 && w.errors.every((e) => /^labels-api failure:/.test(e) && e.includes("Zz private detail of a row")), w.errors);
  w.script.lbl_start = { __refuse: NO_ACCESS, code: "42501" };
  [st, d] = await w.post({ action: "start", token: t });
  check("the no-access sentence under another SQLSTATE is a failure too, not a refusal", st === 500 && same(d, { error: GENERAL }), [st, d]);
  w.script.lbl_list = { __raw: [502, "<html>Zz gateway</html>"] };
  [st, d] = await w.post({ action: "list", token: t, filter: {} });
  check("an answer that is not the database's at all: 500 with the general sentence", st === 500 && same(d, { error: GENERAL }), [st, d]);
  w.script.lbl_record = () => { throw new Error("Zz connection lost to db.test"); };
  [st, d] = await w.post({ token: t, ...good() });
  check("a database that cannot be reached: 500 with the general sentence", st === 500 && same(d, { error: GENERAL }), [st, d]);

  // ---- nothing else is offered
  n = w.rpc.length; outs = [];
  for (const action of ["me", "rows", "lbl_me", "lbl_rows", "lbl_start", "unlock", "ping", "snapshot", "START", "", null, undefined, 7]) outs.push(await w.post({ ...good(), filter: {}, action, token: t }));
  check("an unknown action: 400, and no database function is asked; lbl_me and lbl_rows are offered under no name", outs.every(([x, b]) => x === 400 && /^Unknown action/.test(b.error)) && w.rpc.length === n, outs);
  [st, d] = await w.post({ action: "rows" });
  check("an unknown action without a session: 401, as any action", st === 401 && d.error === NOT_VALID, [st, d]);
  const fns = [...new Set(made.flatMap((x) => x.rpc.map((q) => q.fn)))].sort();
  check("over the whole run three database functions were asked and no other", same(fns, ["lbl_list", "lbl_record", "lbl_start"]), fns);
  const named = [...new Set([...js.matchAll(/["'`]((?:lbl|ses)_\w+)["'`]/g)].map((m) => m[1]))].sort();
  check("the source names those three and ses_check as functions to call, and no other", same(named, ["lbl_list", "lbl_record", "lbl_start", "ses_check"]), named);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
