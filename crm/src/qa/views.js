// The CRM's checks, the Cockpit and Insights in the look of guideline v4 (slice 6.5b): every figure as it was, frames and
// kit tables at every width, the house colours, marks a finger can hit, every press that opens a list.
// Run by qa/test.js: node qa/test.js views
// qa/views-figures.json holds every text with a figure on both screens, taken from the page as it was before the new look
// (cbfd5bf), on the whole stand-in (mock.handleFull). It is evidence, not a snapshot to refresh: WRITE_FIGURES=<file> writes
// what the built page shows to another file, to compare.
const { fs, path, mock, check, setup, norm } = require("./lib");

const FIGURES = path.join(__dirname, "views-figures.json");
const VIEWS = [["cockpit", { pass: "rep" }], ["insights", {}]];
const HOST = { cockpit: "#cockpit-host", insights: "#ins-host" };

// The page on the whole stand-in: more dates, clients and charts than a day in the shop has.
async function full(browser, viewport, opts) {
  const s = await setup(browser, viewport, { ...opts, login: false });
  await s.page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", (route) => {
    const body = JSON.parse(route.request().postData() || "{}"), [status, data] = mock.handleFull(body);
    s.calls.push(body);
    route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
  });
  await s.page.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }, ["crm_session", JSON.stringify(mock.signIn(opts.pass || "demo"))]);
  await s.page.reload();
  await s.page.waitForSelector(HOST[opts.view] + "[aria-busy=false] .icard");
  return s;
}
const speak = async (page, view, lang) => { await page.evaluate((l) => setLang(l), lang); await page.waitForSelector(HOST[view] + "[aria-busy=false] .icard"); };

// Every text of the screen, by the card it is in: a figure keeps its card, its row and its column. Reads the page before the
// new look and after it alike.
const texts = (page, host) => page.evaluate((host) => {
  const n = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const leaves = (el) => { const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (n(w.currentNode.data)) out.push(n(w.currentNode.data)); return out; };
  const all = (el) => n(leaves(el).join(" ")), out = {};
  const put = (where, what) => { (out[where] ??= []).push(what); };
  for (const t of document.querySelectorAll(host + " .stat")) put("figures", ["label", "val", "sub"].map((c) => all(t.querySelector("." + c) || document.createElement("i"))).join(" | "));
  for (const p of document.querySelectorAll(host + " .ins-meta")) put("figures", all(p).replace(/, \d\d:\d\d$/, ""));   // the hour is the reader's own
  for (const c of document.querySelectorAll(host + " .icard")) {
    const card = all(c.querySelector("h3"));
    for (const p of c.querySelectorAll(".isub, .lede, .note, .banner, .ck-more, .ih4, .pairs li, .btn, option, .empty-line")) put(card, "said: " + all(p));
    for (const m of c.querySelectorAll("[data-tip-v]")) if (!m.querySelector("[data-tip-v]")) put(card, "mark: " + n(m.dataset.tipL) + " = " + m.dataset.tipV.split("\n").map(n).join(" / "));
    for (const m of c.querySelectorAll(".heat, .tot")) put(card, "cell: " + m.getAttribute("aria-label") + " = " + all(m));
    for (const m of c.querySelectorAll(".hbar")) put(card, "bar: " + leaves(m).join(" = "));
    for (const g of c.querySelectorAll(".cols")) { const names = [...g.querySelectorAll(".xaxis span, .xl")]; [...g.querySelectorAll(".col")].forEach((m, i) => put(card, "column: " + all(names[i]) + " = " + all(m.querySelector(".cap")))); }
    for (const t of c.querySelectorAll("table")) {
      if (t.querySelector(".heat")) continue;
      const heads = [...t.tHead.rows[0].cells].map(all);
      for (const r of t.tBodies[0].rows) {
        const cells = [...r.cells], lead = cells.find((x) => x.querySelector(".nm, .sn") && x.scope === "row") || cells.find((x) => x.querySelector(".sn")) || (cells.length > 2 && cells.find((x) => x.querySelector(".id"))) || cells[0];
        const rank = cells.find((x) => heads[x.cellIndex] === "#"), own = lead.querySelector(".rank");
        const name = (rank ? all(rank) + " " : "") + all(lead), of = heads[lead.cellIndex];
        for (const x of cells) if (x !== lead && x !== rank) put(card, "row: " + of + " " + name + ": " + heads[x.cellIndex] + " = " + all(x));
        if (own && !/^\d+$/.test(all(own))) put(card, "a rank that is no number: " + all(own));
      }
    }
  }
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}, host);

module.exports = async (run, browser) => {
  // ---------------------------------------------------------------- 1. the figures
  await run("views 1: every figure as it was", async () => {
    const now = {};
    for (const [view, opts] of VIEWS) {
      const { ctx, page } = await full(browser, { width: 1280, height: 900 }, { ...opts, view });
      now[view] = {};
      for (const lang of ["en", "ru"]) { await speak(page, view, lang); now[view][lang] = await texts(page, HOST[view]); }
      await ctx.close();
    }
    if (process.env.WRITE_FIGURES) return fs.writeFileSync(process.env.WRITE_FIGURES, JSON.stringify(now, null, 0).replace(/("[^"]*":\[)|(",)(?=")/g, "$1$2\n") + "\n");
    const was = JSON.parse(fs.readFileSync(FIGURES, "utf8"));
    for (const [view] of VIEWS) for (const lang of ["en", "ru"]) {
      const a = was[view][lang], b = now[view][lang], gone = [];
      for (const [card, list] of Object.entries(a)) { const left = [...(b[card] || [])]; for (const x of list) { const i = left.indexOf(x); if (i < 0) gone.push(card + " › " + x); else left.splice(i, 1); } }
      const n = Object.values(a).flat().length;
      check(`${view}, ${lang}: every figure reads as before, in its own card, row and column (${n} texts)`, n > 100 && !gone.length, gone.length + " gone: " + gone.slice(0, 4).join(" || "));
    }
  });
};
