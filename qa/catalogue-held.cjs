// The catalogue service and held pieces (damaged, reserved, booked out; 22 Dec 2026), without Deno or a database: the real
// index.ts and filter-v2.ts, compiled with esbuild and run in Node against a stand-in for PostgREST. What is checked: the
// service never says why a piece is held unless the request asked for it (`held_reasons: true`, staff's page), whatever the
// action; `held` itself; the filter's new word; and that the question reaches the database's filter. The counting is the
// database's (db/tests/cat_t7_held.sql), the words are the page's (catalogue/src/qa/test.js).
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
let handler, reqs = [];
const ctx = vm.createContext({
  Request, Response, Headers, TextEncoder, TextDecoder, URL, URLSearchParams, AbortSignal, crypto, setTimeout, clearTimeout, console: { error: (...a) => reqs.push(["error", a.join(" ")]), log() {} },
  Deno: { env: { get: (k) => (k === "CATALOGUE_FILTER_V2_ENABLED" ? "true" : "https://synthetic.invalid") }, serve: (f) => { handler = f; } },
  fetch: async (url, init = {}) => {
    const u = new URL(String(url)), name = u.pathname.replace(/^\/rest\/v1\//, "");
    reqs.push([name + u.search, init.body ? JSON.parse(init.body) : null]);
    const json = (x, h) => new Response(JSON.stringify(x), { status: 200, headers: h });
    if (name === "rpc/ses_check") return json({ ok: true, name: "Zz", expires_at: "2099-01-01T00:00:00Z" });
    if (name === "rpc/cat_reference") return json({ brands: [] });
    if (name.startsWith("rpc/")) return json(name === "rpc/cat_filter_v2" ? { total: 0, facets: [], rows: [] } : []);
    if (name === "board_users") return json([{ name: "Zz", active: true, can_view_catalogue: true, can_manage_catalogue: true, can_view_crm: true }]);
    const p = u.searchParams, list = (k) => { const m = (p.get(k) || "").match(/^in\.\((.*)\)$/); return m ? m[1].split(",").map((x) => decodeURIComponent(x.replace(/"/g, ""))) : null; };
    let rows = (T[name] || []).filter((r) => ["model_id", "variant_id"].every((k) => {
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

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
