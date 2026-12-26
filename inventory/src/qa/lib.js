// What every screen's checks share (qa/test.js runs them): the page opened on the built file against qa/mock.js, a stand-in
// for stock-api, a session, and small readers of the page. Chromium through Playwright, as registry/src/qa/test.js does.
const fs = require("fs");
const path = require("path");
const mock = require("./mock");

const HTML_FILE = path.join(__dirname, "..", "..", "index.html");   // inventory/index.html, written by build.py
const ROOT = "https://alexdelardi.github.io/delardi-board/";
const PAGE_URL = ROOT + "inventory/";
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/stock-api";
const API_HOST = new URL(API).origin;
const SHOTS = process.env.SHOTS || "";
const BUILT = fs.readFileSync(HTML_FILE, "utf8");   // a folder to save screenshots in, if set

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail) {
  (ok ? pass++ : fail++);
  results.push((ok ? "PASS " : "FAIL ") + name + (detail !== undefined && !ok ? "  → " + detail : ""));
}
const norm = (s) => String(s || "").replace(/[\s  ]+/g, " ").trim();
// The kit's confirm (ui/confirm.js): the box is .kit-confirm, Cancel [data-kit-cancel], the confirming button [data-kit-ok].
// The confirming button ignores a click for its first 300 ms (a double tap does nothing), so a yes waits past that.
const CF = ".kit-confirm";
async function yes(page) { await page.waitForSelector(CF + " [data-kit-ok]"); await page.waitForTimeout(350); await page.click(CF + " [data-kit-ok]"); }
async function no(page) { await page.waitForSelector(CF + " [data-kit-cancel]"); await page.click(CF + " [data-kit-cancel]"); await page.waitForSelector(CF, { state: "detached" }); }
// What the open confirm says and how: its title, text, buttons, focus and its list of changes ([label, was, becomes]).
async function cfInfo(page) {
  await page.waitForSelector(CF);
  return page.evaluate(() => {
    const d = document.querySelector(".kit-confirm"), ok = d.querySelector("[data-kit-ok]"), c = d.querySelector("[data-kit-cancel]");
    const t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim();
    return { n: document.querySelectorAll(".kit-confirm").length, title: t(d.querySelector(".kit-dlg-title")), text: t(d), ok: t(ok), cancel: t(c),
      danger: ok.classList.contains("danger"), primary: ok.classList.contains("primary"), focus: document.activeElement === c,
      rows: [...d.querySelectorAll(".kit-change")].map((r) => [t(r.querySelector(".kit-change-lbl")), t(r.querySelector(".kit-change-was")), t(r.querySelector(".kit-change-new"))]) };
  });
}
const rowsAre = (i, rows) => JSON.stringify(i.rows) === JSON.stringify(rows);
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const nb = (s) => s.replace(/ /g, "\u00a0");                         // a sum as the page writes it: its spaces do not break

// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
async function setup(browser, viewport, opts = {}) {
  mock.reset();
  const ctx = await browser.newContext({ viewport, locale: "en-GB",
    ...(opts.touch ? { hasTouch: true, isMobile: true } : {}), ...(opts.dsf ? { deviceScaleFactor: opts.dsf } : {}) });
  // closing a context with a call still on its way can let that call past the routes: the pages are first sent to
  // about:blank, which cancels whatever they still had in flight
  const closeCtx = ctx.close.bind(ctx);
  ctx.close = async () => { for (const p of ctx.pages()) await p.goto("about:blank").catch(() => {}); return closeCtx(); };
  // every call to the API's host must be answered by the routes below; one that is not (it went on to the network, and
  // so to the refusing proxy) is written down in unrouted. A call cancelled by its page (ERR_ABORTED) never left.
  const routed = new WeakSet();
  const outside = (q, how) => { if (q.url().startsWith(API_HOST) && !routed.has(q) && how !== "net::ERR_ABORTED") unrouted.push(q.method() + " " + q.url() + " " + how); };
  ctx.on("requestfinished", (q) => outside(q, "finished"));
  ctx.on("requestfailed", (q) => outside(q, (q.failure() || {}).errorText));
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  // The single sign-in (ui/hub.js) is off here: the page starts from a session seeded in the tab (login below), and every
  // call to kitHubGate (the tool is locked: the home page takes over) is written down in window.__gates.
  const html = recordGates(BUILT.replace("<head>", "<head><script>window.__HUB_OFF = true;</script>"));
  // Nothing but the page and the API: anything else the page asks for fails the run.
  const foreign = [], pics = [];
  await ctx.route("**/*", async (r) => {
    const u = r.request().url();
    routed.add(r.request());
    if (u.startsWith("data:")) return r.continue();
    if (u.startsWith(PAGE_URL)) return r.fulfill({ status: 200, contentType: "text/html", body: html });
    if (u === API) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "*", "Access-Control-Max-Age": "86400" }, body: "ok" });
      const [status, data] = mock.handle(JSON.parse(r.request().postData() || "{}"));
      const hold = mock.delay[JSON.parse(r.request().postData() || "{}").action];
      if (hold) await new Promise((res) => setTimeout(res, hold));
      return r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
    }
    // a design's photo comes from the photo bucket (photo_base): a 1 x 1 picture, counted apart
    if (u.startsWith(mock.PHOTO_BASE)) { pics.push(u); return r.fulfill({ status: 200, contentType: "image/png", body: PIXEL }); }
    foreign.push(u);
    return r.fulfill({ status: 404, body: "" });
  });
  if (opts.login !== false) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); sessionStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, [SESSION_KEY, sessionFor(opts.pass || "demo")]);
  if (opts.clock) await page.clock.install();
  await page.goto(PAGE_URL + (opts.hash || ""));
  return { ctx, page, errors, foreign, pics, mine: (q) => routed.add(q) };   // mine: a call that a check answers with a route of its own
}
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
// A session for this passcode's person, as the home page would have handed it over: put in the tab once, so a reload
// after a lock does not bring it back.
const SESSION_KEY = "stock_session";
function sessionFor(pass) {
  const d = mock.signIn(pass);
  return JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, rights: d.rights });
}
// Signs in again after the page was locked: the home page's job in production, here a fresh session and a reload.
async function login(page, pass = "demo") {
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor(pass)]);
  await page.reload();
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
// Wait until the list has drawn the answer to the latest request.
async function settled(page) {
  await page.waitForFunction(() => typeof S !== "undefined" && S.list && !S.listBusy && document.querySelector("#rows"));
}
const rowCount = (page) => page.$$eval("#rows tr.prow", (ns) => ns.length);
const colText = (page, i) => page.$$eval("#rows tr.prow", (ns, i) => ns.map((n) => n.children[i].textContent.trim()), i);
// tags and state words (in the given scope) whose text breaks onto a second line
// A state word or a tag that takes two lines: the lines its text runs over, whatever boxes stand around it.
const wrappedTags = (page, scope) => page.evaluate((sc) => [...document.querySelectorAll(sc + " .tag, " + sc + " .state")].map((t) => {
  const r = document.createRange(), w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), tops = new Set();
  while (w.nextNode()) { r.selectNodeContents(w.currentNode); [...r.getClientRects()].forEach((b) => tops.add(Math.round(b.top))); }
  return { text: t.textContent.trim(), lines: tops.size, h: Math.round(t.getBoundingClientRect().height) };
}).filter((t) => t.lines !== 1 || t.h > 30).map((t) => t.text + ":" + t.h + "/" + t.lines), scope);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const listCalls = () => mock.calls.filter((c) => c.action === "list");
// The kit's top bar and menu (ui/shell.js). barParts: the bar's visible parts, in order; barTitle: the name it shows.
const barParts = (page) => page.evaluate(() => [...document.querySelectorAll("header.kit-head [data-part]")]
  .filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== "hidden").map((n) => n.getAttribute("data-part")).join());
const barTitle = (page) => page.evaluate(() => [...document.querySelectorAll("header.kit-head [data-part=title] > span")]
  .filter((n) => n.getClientRects().length).map((n) => n.textContent).join());
async function openMenu(page) {
  await page.click("header.kit-head .kit-burger");
  await page.waitForSelector("#kit-menu");
}
async function closeMenu(page) {
  await page.click('#kit-menu [data-kit-key="close"]');
  await page.waitForSelector("#kit-menu", { state: "detached" });
}
// The language is chosen in the menu now (the bar has no EN / RU from 600 px): open it, choose, close it.
async function chooseLang(page, l) {
  await openMenu(page);
  await page.click(`#kit-menu [data-kit-key="lang:${l}"]`);
  await page.waitForFunction((l) => document.documentElement.lang === l, l);
  await closeMenu(page);
}
// The piece page's width against the room <main> gives (its padding taken off; .screen stops at 1200 px).
const pageFits = (page) => page.evaluate(() => { const n = document.querySelector("#piece-page"), m = document.querySelector("#main"), cs = getComputedStyle(m);
  const room = Math.min(1200, m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  return { w: Math.round(n.getBoundingClientRect().width), room: Math.round(room), fits: Math.abs(n.getBoundingClientRect().width - room) <= 1 }; });
// Straight to the list by its address (with nothing typed in Editor mode no question is asked).
async function toList(page) {
  await page.evaluate(() => { location.hash = "#/pieces"; });
  await page.waitForSelector("#rows");
}
// The piece page's Back (piece.js pieceBack): pressed, and the page gone (the screen it was opened from is back).
async function back(page) {
  await page.click("#piece-back");
  await page.waitForSelector("#piece-page", { state: "detached" });
}
async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: false });
}
const categoryOf = (k) => { const t = String(k).replace(/_/g, " ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const ORDER = ["in_stock", "reserved", "booked_out", "in_transit", "damaged", "not_received", "sold"];
const WORDS = { in_stock: "In stock", reserved: "Reserved", booked_out: "Marketing", in_transit: "In transit",
  damaged: "Damaged", not_received: "Not received", sold: "Sold" };
const WORDS_RU = { in_stock: "В наличии", reserved: "В резерве", booked_out: "Маркетинг", in_transit: "В пути",
  damaged: "Повреждено", not_received: "Не получено", sold: "Продано" };

// The browser's only proxy is this local one, which writes down and refuses every connection: nothing the browser opens
// past the routes (a request no route saw, or Chromium's own speculative preconnect to a host it has seen, which carries
// no request) leaves the machine. The last check: no API call went past the routes.
const leaks = [], unrouted = [];
function sinkProxy() {
  const http = require("http");
  const srv = http.createServer((q, r) => { leaks.push(q.method + " " + q.url); r.writeHead(502); r.end(); });
  srv.on("connect", (q, sock) => { leaks.push("CONNECT " + q.url); sock.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); });
  return new Promise((res) => srv.listen(0, "127.0.0.1", () => res(srv)));
}

const pieceOf = (state, pred) => mock.pieces.find((p) => p.state === state && (!pred || pred(p)));
// leave: something is typed in Editor mode, so opening another piece asks first (ui/unsaved.js), answered Leave
const openId = async (page, id, leave) => {
  await page.evaluate((i) => { openPiece(i); }, id);
  if (leave) await yes(page);
  await page.waitForFunction((i) => S.pc && S.pc.id === i && S.pc.d && document.querySelector("#piece-page #pc-title"), id);
};
const actionLabels = (page) => page.$$eval("#pc-actions button", (ns) => ns.map((n) => n.textContent.trim()));
// ------------------------------------------------------------ training mode
const trainOn = async (page) => {
  await page.click("#train-toggle");
  await page.waitForFunction(() => S.training && S.list && !S.listBusy && document.querySelector("#train-band") && document.querySelectorAll("#rows tr.prow").length > 0);
};
const trainId = (n) => "00000000-0000-4000-9000-" + String(n).padStart(12, "0");
const callsOf = (name) => mock.calls.filter((c) => c.action === name);
const confirmYes = async (page) => { await page.waitForSelector(CF + " [data-kit-ok]"); await yes(page); };

// ------------------------------------------- the upload: status, pieces in transit, new designs (stock upload statuses r1)
// A workbook made in the page from the template's headings: { heading: value } per row; the rest stays empty.
const makeUpload = async (page, name, rows) => {
  const b64 = await page.evaluate((rows) => new Promise((res) => {
    const heads = UPLOAD_COLIBRI.concat(UPLOAD_OURS.map((c) => c[0]));
    const cols = heads.map((title, i) => ({ title, key: "c" + i }));
    const data = rows.map((r) => Object.fromEntries(heads.map((h, i) => ["c" + i, h in r ? r[h] : ""])));
    const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(kitXlsx("Лист1", cols, data));
  }), rows);
  return { name, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(b64, "base64") };
};
const impRows = (page) => page.$$eval("#imp-rows tbody tr", (ns) => ns.map((n) => ({ cls: n.className, tags: [...n.querySelectorAll(".tag")].map((t) => t.textContent.trim()),
  msgs: [...n.querySelectorAll(".imp-msg")].map((m) => m.textContent.replace(/\s+/g, " ").trim()) })));

module.exports = { makeUpload, impRows, fs, path, mock, HTML_FILE, ROOT, PAGE_URL, API, API_HOST, SHOTS, BUILT, results, check, norm, CF, yes,
  no, cfInfo, rowsAre, money, nb, recordGates, setup, PIXEL, SESSION_KEY, sessionFor, login, gates, handedOver,
  settled, rowCount, colText, wrappedTags, noHScroll, listCalls, barParts, barTitle, openMenu, closeMenu,
  chooseLang, pageFits, toList, back, shot, categoryOf, ORDER, WORDS, WORDS_RU, leaks, unrouted, sinkProxy,
  pieceOf, openId, actionLabels, trainOn, trainId, callsOf, confirmYes,
  counts: () => ({ pass, fail }) };
