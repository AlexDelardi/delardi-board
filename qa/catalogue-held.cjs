// The catalogue service and held pieces (damaged, reserved, booked out; 22 Dec 2026), without Deno or a database: the real
// index.ts and filter-v2.ts, compiled with esbuild and run in Node against a stand-in for PostgREST. What is checked: the
// service never says why a piece is held unless the request asked for it (`held_reasons: true`, staff's page), whatever the
// action; `held` itself; the filter's new word; and that the question reaches the database's filter. The counting is the
// database's (db/tests/cat_t7_held.sql), the words are the page's (catalogue/src/qa/test.js).
// And one card per design (folds, 24 Dec 2026): asked and not asked, what a sister lends, and who may see its buyers.
//
// And Reserved and Marketing (25 Dec 2026): the pieces one by one for staff's page only, a client's name only for people who may
// see clients, and the label's change with the database's refusal passed on as 409. The rules are cat_t12_piece_states.sql's.
//
// Run from the repository root:  NODE_PATH=/opt/npm-tools/node_modules node qa/catalogue-held.cjs
const esbuild = require("esbuild");
const fs = require("fs"), path = require("path"), vm = require("vm");
const API = path.join(__dirname, "..", "catalogue/src/api");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { ok ? pass++ : fail++; if (!ok) console.log("FAIL " + name + (detail === undefined ? "" : "  -> " + JSON.stringify(detail))); };
const TOKEN = "a".repeat(64), OURS = "https://alexdelardi.github.io";

const src = fs.readFileSync(path.join(API, "filter-v2.ts"), "utf8").replace(/^export /gm, "") + "\n"
  + fs.readFileSync(path.join(API, "index.ts"), "utf8").replace(/^import .*$/gm, "");
const js = esbuild.transformSync(src, { loader: "ts", format: "cjs" }).code;

// invented rows, as the tables hold them; PostgREST returns the columns a request selects and nothing else
const row = (id, over) => ({ model_id: id, article: id, brand: "Zz", category: "jewellery", hidden: false, in_stock: false, qty_stock: 0, qty_transit: 0, to_order: false,
  qty_damaged: 0, qty_reserved: 0, qty_booked_out: 0, missing_crucial: [], ...over });
const T = {
  cat_models: [row("DMG", { qty_damaged: 1, variant_count: 2 }), row("RSV", { qty_reserved: 2 }), row("BKD", { qty_booked_out: 1 }), row("OUT"), row("STK", { in_stock: true, qty_stock: 1, qty_damaged: 1, variant_count: 2 }),
    row("TRN", { qty_transit: 1, qty_reserved: 1 }), row("ORD", { to_order: true, qty_damaged: 1 })],
  cat_variants: [["DMG-A", "DMG", { qty_damaged: 1 }], ["DMG-B", "DMG", {}], ["RSV-A", "RSV", { qty_reserved: 2 }], ["STK-A", "STK", { in_stock: true }], ["STK-B", "STK", { qty_damaged: 1 }]]
    .map(([variant_id, model_id, over]) => ({ ...row(model_id, over), variant_id, colour_code: variant_id.slice(-1) })),
  cat_links: ["RSV", "BKD", "OUT"].map((id, i) => ({ model_id: "DMG", linked_model_id: id, kind: "related", rank: i })),
  cat_reports: [{ id: 1, model_id: "DMG", variant_id: null, status: "open", message: "Zz" }],
};
// invented folds: DMG, STK and RSV are one design
const FOLD = { fold_id: 5, design_no: "ZZ-5", versions: ["DMG", "STK", "RSV"].map((id) => { const m = T.cat_models.find((x) => x.model_id === id);
  return { model_id: id, article: id, variant_id: id + "-A", gold: "WG", carat: 1, in_stock: m.in_stock, qty_transit: m.qty_transit, to_order: m.to_order, qty_damaged: m.qty_damaged, qty_reserved: m.qty_reserved, qty_booked_out: m.qty_booked_out }; }) };
T.cat_attributes = [["DMG-A", "metal", "gold"], ["STK-A", "setting", "pave"], ["RSV-A", "setting", "prong"], ["STK-A", "total_stone_carat", "2"], ["RSV-A", "collection", "Zz line"]].map(([variant_id, key, value]) => ({ variant_id, key, value, value_num: null, flag: "confirmed" }));
const PID = (n) => "00000000-0000-4000-8000-00000000000" + n;
const pieceRow = (n, variant_id, state, over) => ({ piece_id: PID(n), variant_id, serial: "Zz" + n, size: "5" + n, state, state_since: "2026-12-25T10:00:00.123456+00:00", hold_until: null, hold_client_id: null, state_note: null, ...over });
T.ops_pieces = [pieceRow(1, "STK-A", "in_stock"), pieceRow(2, "STK-A", "reserved", { hold_until: "2026-12-28", hold_client_id: "DLD-0001", state_note: "Zz note" }), pieceRow(3, "STK-A", "booked_out", { state_note: "Zz shoot" }),
  pieceRow(4, "STK-B", "damaged", { state_note: "Zz scratch" }), pieceRow(5, "STK-A", "sold", { state_note: "Zz sold" }), pieceRow(6, "STK-A", "in_transit")];
T.crm_queue = [{ client_id: "DLD-0001", display_name: "Zz Client" }];
let folded = true, seesClients = true, reserves = {}, refusal = null;
let handler, reqs = [];
const ctx = vm.createContext({
  Request, Response, Headers, TextEncoder, TextDecoder, URL, URLSearchParams, AbortSignal, crypto, setTimeout, clearTimeout, console: { error: (...a) => reqs.push(["error", a.join(" ")]), log() {} },
  Deno: { env: { get: (k) => (k === "CATALOGUE_FILTER_V2_ENABLED" ? "true" : "https://synthetic.invalid") }, serve: (f) => { handler = f; } },
  fetch: async (url, init = {}) => {
    const u = new URL(String(url)), name = u.pathname.replace(/^\/rest\/v1\//, "");
    reqs.push([name + u.search, init.body ? JSON.parse(init.body) : null]);
    const json = (x, h) => new Response(JSON.stringify(x), { status: 200, headers: h });
    if (name === "rpc/ses_check") return json({ ok: true, name: "Zz", expires_at: "2099-01-01T00:00:00Z" });
    if (name === "rpc/cat_reference") return json({ brands: [], ...(folded === null ? {} : { folds: folded }) });
    if (name === "rpc/cat_fold_versions") return json(Object.fromEntries(JSON.parse(init.body).p_models.filter((id) => folded && ["DMG", "STK", "RSV"].includes(id)).map((id) => [id, FOLD])));
    if (name === "rpc/cat_model_buyers") return json([{ id: 1, client_name: "Zz Own Buyer", qty: 1 }]);
    if (name === "rpc/cat_buyers_of") return json([{ id: 2, client_name: "Zz Sister Buyer", qty: 2, variant_id: "STK-A" }, { id: 3, client_name: "Zz Sister Buyer", qty: -2, refund: true, variant_id: "STK-A" }]);
    if (name === "rpc/cat_set_piece_state") return refusal ? new Response(JSON.stringify(refusal), { status: 400 }) : new Response(null, { status: 204 });
    if (name.startsWith("rpc/")) return json(name === "rpc/cat_filter_v2" ? { total: 0, facets: [], rows: [] } : []);
    if (name === "board_users") return json([{ name: "Zz", active: true, can_view_catalogue: true, can_manage_catalogue: true, can_view_crm: seesClients, ...reserves }]);
    const p = u.searchParams, list = (k) => { const m = (p.get(k) || "").match(/^in\.\((.*)\)$/); return m ? m[1].split(",").map((x) => decodeURIComponent(x.replace(/"/g, ""))) : null; };
    let rows = (T[name] || []).filter((r) => ["model_id", "variant_id", "key", "state", "client_id"].every((k) => {
      const eq = (p.get(k) || "").match(/^eq\.(.*)$/), inn = list(k); return (!eq || r[k] === eq[1]) && (!inn || inn.includes(r[k])); }));
    const cols = (p.get("select") || "").split(",");
    rows = rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] === undefined ? null : r[c]])));
    return json(rows, { "content-range": "0-" + rows.length + "/" + rows.length });
  },
});
vm.runInContext(js, ctx, { filename: "catalogue-api" });
const ask = async (body) => {
  reqs = [];
  const res = await handler(new Request("https://synthetic.invalid", { method: "POST", headers: { "content-type": "application/json", origin: OURS }, body: JSON.stringify({ token: TOKEN, ...body }) }));
  const text = await res.text();
  return { status: res.status, text, d: JSON.parse(text), reqs };
};
const WHY = /qty_damaged|qty_reserved|qty_booked_out|damaged|reserved|booked/i;

(async () => {
  let r = await ask({ action: "reference" });
  check("the reference says the service knows the question", r.status === 200 && r.d.capabilities.held_reasons === true && r.d.capabilities.filter_version === 2, r.d);

  const ids = T.cat_models.map((m) => m.model_id);
  r = await ask({ action: "list", ids, limit: 40 });
  const by = (d) => Object.fromEntries(d.rows.map((m) => [m.model_id, m]));
  check("list, not asked: no reason anywhere in the answer", r.status === 200 && r.d.rows.length === 7 && !WHY.test(r.text), r.text.slice(0, 300));
  check("list, not asked: held says so, and only where nothing is in stock, in transit or to order",
    JSON.stringify(ids.map((i) => by(r.d)[i].held)) === JSON.stringify([true, true, true, false, false, false, false]), ids.map((i) => [i, by(r.d)[i].held]));
  check("list, not asked: a colour too", JSON.stringify(by(r.d).DMG.colours.map((c) => c.held)) === "[true,false]" && JSON.stringify(by(r.d).STK.colours.map((c) => c.held)) === "[false,true]", by(r.d).DMG.colours);
  check("list: a colour keeps the fields it had", ["variant_id", "colour_code", "in_stock", "qty_transit", "to_order"].every((k) => k in by(r.d).DMG.colours[0]) && !("model_id" in by(r.d).DMG.colours[0]), by(r.d).DMG.colours[0]);
  for (const v of ["true", 1, null, false, {}]) { r = await ask({ action: "list", ids, held_reasons: v }); check("list: held_reasons " + JSON.stringify(v) + " is not a yes", r.status === 200 && !WHY.test(r.text)); }
  r = await ask({ action: "list", ids, limit: 40, held_reasons: true });
  check("list, asked: the counts", by(r.d).DMG.qty_damaged === 1 && by(r.d).RSV.qty_reserved === 2 && by(r.d).BKD.qty_booked_out === 1 && by(r.d).DMG.colours[0].qty_damaged === 1 && by(r.d).DMG.held === true, by(r.d).DMG);

  r = await ask({ action: "model", model_id: "DMG" });
  check("model, not asked: no reason in the design, its colours or the related designs", r.status === 200 && r.d.variants.length === 2 && r.d.linked.length === 3 && !WHY.test(r.text), r.text.slice(0, 400));
  check("model, not asked: held", r.d.model.held === true && r.d.variants[0].held === true && r.d.variants[1].held === false && r.d.linked.map((x) => x.held).join() === "true,true,false", r.d.linked);
  r = await ask({ action: "model", model_id: "DMG", held_reasons: true });
  check("model, asked: the counts of each", r.d.model.qty_damaged === 1 && r.d.variants[0].qty_damaged === 1 && r.d.variants[1].qty_damaged === 0 && r.d.linked[0].qty_reserved === 2, r.d.model);
  r = await ask({ action: "reports_list", held_reasons: true });
  check("reports_list says nothing of it", r.status === 200 && r.d.rows.length === 1 && !WHY.test(r.text), r.text);

  const q = async (stock) => { const x = await ask({ action: "list", stock }); return [x.status, decodeURIComponent((x.reqs.find(([u]) => u.startsWith("cat_models?")) || [""])[0])]; };
  let [st, u] = await q("out");
  check("stock=out leaves the held out", st === 200 && ["qty_damaged=eq.0", "qty_reserved=eq.0", "qty_booked_out=eq.0", "in_stock=is.false"].every((k) => u.includes(k)), u);
  [st, u] = await q("held");
  check("stock=held asks for them", st === 200 && u.includes("or=(qty_damaged.gt.0,qty_reserved.gt.0,qty_booked_out.gt.0)") && u.includes("in_stock=is.false") && u.includes("qty_transit=eq.0") && u.includes("to_order=is.false"), u);

  const f = (extra, filters) => ask({ action: "facets", filter_version: 2, filters: filters || {}, ...extra });
  const sent = (x) => (x.reqs.find(([n]) => n === "rpc/cat_filter_v2") || [0, {}])[1].p_request;
  r = await f({}); check("facets, not asked: the database is told no", r.status === 200 && sent(r).held_reasons === false, sent(r));
  r = await f({ held_reasons: true }); check("facets, asked: the database is told yes", r.status === 200 && sent(r).held_reasons === true, sent(r));
  r = await f({ held_reasons: "true" }); check("facets: a question that is not yes or no is refused", r.status === 400 && !sent(r), r.d);
  r = await f({}, { availability: "held" }); check("facets: availability held is a choice", r.status === 200 && sent(r).filters.availability === "held", r.d);
  r = await ask({ action: "list", filter_version: 2, filters: { availability: "held" } }); check("list by filter: availability held is a choice", r.status === 200 && sent(r).filters.availability === "held", r.d);
  r = await f({}, { availability: "damaged" }); check("a reason is not a choice", r.status === 400, r.d);

  // ---- folds
  const asked = (x, n) => x.reqs.filter(([k]) => k === "rpc/" + n).map(([, b]) => b);
  for (const [db, want] of [[true, true], [false, false], [null, false]]) { folded = db; r = await ask({ action: "reference" }); check("reference: the database's switch " + db + " is what the page is told", r.d.capabilities.folds === want && !("folds" in r.d), r.d); }
  folded = true;
  r = await ask({ action: "list", ids, limit: 40 }); check("list, folds not asked: none, and the database is not asked", !/"fold"/.test(r.text) && !asked(r, "cat_fold_versions").length);
  for (const v of ["true", 1, null]) { r = await ask({ action: "list", ids, folds: v }); check("list: folds " + JSON.stringify(v) + " is not a yes", !/"fold"/.test(r.text)); }
  r = await ask({ action: "list", ids, limit: 40, folds: true });
  check("list, folds asked: with its rows, in one question", by(r.d).DMG.fold.versions.length === 3 && !by(r.d).OUT.fold && asked(r, "cat_fold_versions").length === 1, by(r.d).DMG);
  check("list: a sister that is held says so and never why", !WHY.test(r.text) && by(r.d).STK.fold.versions.map((v) => v.held).join() === "true,false,true", by(r.d).STK.fold);
  r = await ask({ action: "list", ids, limit: 40, folds: true, held_reasons: true }); check("list, both asked: the counts of a sister", by(r.d).STK.fold.versions[0].qty_damaged === 1);
  r = await ask({ action: "model", model_id: "DMG" }); check("model, folds not asked: as before", !/"fold|"borrow"/.test(r.text) && !asked(r, "cat_buyers_of").length);
  r = await ask({ action: "model", model_id: "DMG", folds: true });
  check("model, folds asked: its versions, and those of a related design", r.d.model.fold.design_no === "ZZ-5" && !!r.d.linked[0].fold && !r.d.linked[1].fold && !WHY.test(r.text), r.d.model);
  check("model: what a sister lends: the setting and the collection, never the carat", Object.keys(r.d.borrow).sort().join() === "collection,setting" && !("setting" in r.d.variants[0].attributes), r.d.borrow);
  check("model: the sisters' buyers, asked for the sisters only", r.d.buyers.length === 1 && r.d.fold_buyers.length === 2 && asked(r, "cat_buyers_of")[0].p_models.join() === "STK,RSV", asked(r, "cat_buyers_of"));
  seesClients = false; r = await ask({ action: "model", model_id: "DMG", folds: true }); seesClients = true;
  check("model, a login without client access: numbers and no names", r.d.buyers_count === 1 && r.d.fold_buyers_count === 2 && !/Zz (Own|Sister)/.test(r.text) && !("fold_buyers" in r.d), [r.d.buyers_count, r.d.fold_buyers_count]);
  r = await ask({ action: "model", model_id: "OUT", folds: true }); check("model without sisters: nothing of folds", r.status === 200 && !/"fold|"borrow"/.test(r.text));
  folded = false; r = await ask({ action: "model", model_id: "DMG", folds: true }); check("model, switched off meanwhile: as before", r.status === 200 && !/"fold|"borrow"/.test(r.text)); folded = true;
  r = await f({}); check("facets, not asked: the database is told no folds", sent(r).folds === false && sent(r).offered === false, sent(r));
  r = await f({ folds: true, offered: true }); check("facets, asked: folds and offered reach the database", sent(r).folds === true && sent(r).offered === true, sent(r));
  for (const k of ["folds", "offered"]) { r = await f({ [k]: "true" }); check("facets: " + k + " that is not yes or no is refused", r.status === 400 && !sent(r)); }

  // ---- Reserved and Marketing
  r = await ask({ action: "reference" }); check("reference: the service knows the pieces' labels", r.d.capabilities.piece_states === true && r.d.capabilities.piece_change === true);
  r = await ask({ action: "model", model_id: "STK", held_reasons: true });
  check("model, pieces not asked: as before", r.status === 200 && !/piece_states|can_reserve|Zz note|DLD-0001/.test(r.text) && !r.reqs.some(([n]) => n.startsWith("ops_pieces")), r.text.slice(0, 300));
  for (const v of ["true", 1, null]) { r = await ask({ action: "model", model_id: "STK", piece_states: v }); check("model: piece_states " + JSON.stringify(v) + " is not a yes", !/piece_states|can_reserve/.test(r.text)); }
  const pieces = (x, v) => x.d.variants.find((c) => c.variant_id === v).piece_states;
  r = await ask({ action: "model", model_id: "STK", piece_states: true });
  check("model, asked: in stock, reserved and lent, never sold or on its way", pieces(r, "STK-A").map((p) => p.serial + ":" + p.state).join() === "Zz1:in_stock,Zz2:reserved,Zz3:booked_out" && pieces(r, "STK-B").length === 1, pieces(r, "STK-A"));
  check("model, asked: a reserved piece says until when, for whom and why", JSON.stringify(pieces(r, "STK-A")[1]) === JSON.stringify({ piece_id: PID(2), serial: "Zz2", size: "52", state: "reserved", since: "2026-12-25T10:00:00.123456+00:00", until: "2026-12-28", client: "DLD-0001", note: "Zz note", client_name: "Zz Client" }), pieces(r, "STK-A")[1]);
  check("model, asked: the note of a damaged piece stays in Inventory", !/Zz scratch/.test(r.text) && JSON.stringify(Object.keys(pieces(r, "STK-B")[0])) === '["piece_id","serial","size","state","since"]', pieces(r, "STK-B"));
  seesClients = false; r = await ask({ action: "model", model_id: "STK", piece_states: true }); seesClients = true;
  check("model, a login without client access: the reference and no name, not even asked for", pieces(r, "STK-A")[1].client === "DLD-0001" && !/Zz Client|client_name/.test(r.text) && !r.reqs.some(([n]) => n.startsWith("crm_queue")));
  for (const [who, want] of [[{}, false], [{ can_reserve_pieces: true }, true], [{ can_manage_stock: true }, true], [{ can_reserve_pieces: false, can_manage_stock: false }, false]]) {
    reserves = who; r = await ask({ action: "model", model_id: "STK", piece_states: true }); check("model: can_reserve for " + JSON.stringify(who), r.d.can_reserve === want, r.d.can_reserve); }
  for (const who of [{}, { can_post_sales: false }, { can_reserve_pieces: true, can_manage_stock: true }, { can_post_sales: true }]) {
    reserves = who; r = await ask({ action: "model", model_id: "STK", piece_states: true }); check("model: can_sell for " + JSON.stringify(who), r.d.can_sell === (who.can_post_sales === true), r.d.can_sell); }
  r = await ask({ action: "model", model_id: "STK" }); check("model, pieces not asked: nothing of can_sell", !/can_sell/.test(r.text)); reserves = {};
  for (const k of ["damaged", "reserved", "marketing"]) {
    r = await f({ piece_states: true }, { availability: k }); check("filter: " + k + " is a choice for staff's page", r.status === 200 && sent(r).filters.availability === k && sent(r).piece_states === true, r.d);
    r = await f({}, { availability: k }); check("filter: " + k + " is refused to a page that did not ask", r.status === 400 && !sent(r), r.d); }
  r = await f({}); check("filter, not asked: the database is told no labels", sent(r).piece_states === false);
  r = await f({ piece_states: "true" }); check("filter: piece_states that is not yes or no is refused", r.status === 400);
  const set = (over) => ask({ action: "set_piece_state", piece_id: PID(1), from: "in_stock", since: "2026-12-25T10:00:00.123456+00:00", state: "reserved", until: "2026-12-28", client: " DLD-0001 ", note: " Zz ", ...over });
  r = await set({}); check("set: what reaches the database, in the signed-in person's name", r.status === 200 && r.d.ok && JSON.stringify(asked(r, "cat_set_piece_state")[0]) === JSON.stringify({ p_piece: PID(1), p_from: "in_stock", p_state: "reserved", p_actor: "Zz", p_note: "Zz", p_client: "DLD-0001", p_until: "2026-12-28", p_since: "2026-12-25T10:00:00.123456+00:00" }), asked(r, "cat_set_piece_state"));
  r = await set({ from: "reserved" }); check("set: a reservation changed", r.status === 200 && asked(r, "cat_set_piece_state")[0].p_from === "reserved" && asked(r, "cat_set_piece_state")[0].p_state === "reserved");
  r = await set({ until: "", client: "", note: "", actor: "Zz Other", p_actor: "Zz Other" }); check("set: nothing typed is nothing, and nobody signs for another", asked(r, "cat_set_piece_state")[0].p_until === null && asked(r, "cat_set_piece_state")[0].p_client === null && asked(r, "cat_set_piece_state")[0].p_note === null && asked(r, "cat_set_piece_state")[0].p_actor === "Zz");
  for (const over of [{ piece_id: "x" }, { piece_id: null }, { state: "damaged" }, { state: "sold" }, { state: undefined }, { from: "damaged" }, { from: undefined }, { until: "2026-06-31" }, { until: "2026-13-45" }, { until: "tomorrow" }, { since: "x" }]) {
    r = await set(over); check("set: refused before the database: " + JSON.stringify(over), r.status === 400 && !asked(r, "cat_set_piece_state").length, [r.status, r.d]); }
  refusal = { code: "P0001", message: "Your account cannot reserve or lend pieces." }; r = await set({}); check("set: the database's refusal, word for word, as 409 and never 403", r.status === 409 && r.d.error === refusal.message, [r.status, r.d]);
  refusal = { code: "23505", message: "Zz inner detail" }; r = await set({}); check("set: a fault is a 500 without its detail", r.status === 500 && !/Zz inner/.test(r.text), r.d); refusal = null;

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
