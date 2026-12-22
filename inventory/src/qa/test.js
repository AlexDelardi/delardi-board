// Checks for the Stock page against qa/mock.js, a stand-in for stock-api.
// Run from inventory/src after a build:  python3 build.py && node qa/test.js
// Chromium through Playwright, as registry/src/qa/test.js does.
const { chromium } = require("playwright");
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
  return { ctx, page, errors, foreign, pics };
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
// tags (in the given scope) whose text breaks onto a second line
const wrappedTags = (page, scope) => page.evaluate((sc) => [...document.querySelectorAll(sc + " .tag")].filter((t) => {
  const r = document.createRange(); r.selectNodeContents(t);
  return r.getClientRects().length > 1 || t.getBoundingClientRect().height > 30;
}).map((t) => t.textContent.trim() + ":" + Math.round(t.getBoundingClientRect().height) + "/" + (() => { const r = document.createRange(); r.selectNodeContents(t); return r.getClientRects().length; })()), scope);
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
const WORDS = { in_stock: "In stock", reserved: "Reserved", booked_out: "Booked out", in_transit: "In transit",
  damaged: "Damaged", not_received: "Not received", sold: "Sold" };
const WORDS_RU = { in_stock: "В наличии", reserved: "Резерв", booked_out: "Выдано", in_transit: "В пути",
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

(async () => {
  const sink = await sinkProxy();
  const browser = await chromium.launch({ proxy: { server: "http://127.0.0.1:" + sink.address().port } });
  const run = async (name, fn) => {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;   // ONLY=piece node qa/test.js runs the matching groups
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, e.message.split("\n")[0]); }
  };

  // ------------------------------------------------------------ the gate
  await run("gate", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("page: translate=no on <html> and the google notranslate meta", await page.evaluate(() =>
      document.documentElement.getAttribute("translate") === "no" &&
      !!document.querySelector('meta[name="google"][content="notranslate"]')));
    check("page: viewport meta and a favicon", await page.evaluate(() =>
      !!document.querySelector('meta[name="viewport"]') && /^data:image\/png/.test(document.querySelector('link[rel="icon"]').href)));
    check("gate: nothing behind the card before a passcode", await page.evaluate(() =>
      document.querySelector("#app").textContent.trim() === "" && !document.querySelector("#rows")));
    check("gate: no session: the page hands over to the home page's sign-in", (await gates(page)).join() === "inventory");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await page.$("#gate")) && !(await page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await login(page, "none");
    await handedOver(page);
    check("gate: a login without view is handed to the home page too, which tells it, and nothing is drawn", (await gates(page)).join() === "inventory" && await page.evaluate(() => S.token === null && document.querySelector("#app").textContent.trim() === "" && !document.querySelector("#rows")));
    await login(page, "demo");
    await settled(page);
    check("gate: a session opens the pieces list", (await rowCount(page)) === 50);
    check("gate: the token is kept in sessionStorage", await page.evaluate(() => !!sessionStorage.getItem("stock_session")));
    check("gate: #app is not inert once unlocked", await page.evaluate(() => document.querySelector("#app").inert === false));
    // a reload keeps the session (ping)
    await page.reload();
    await settled(page);
    check("gate: a reload keeps the session", !(await gates(page)).length && (await rowCount(page)) === 50);
    check("gate: no request leaves for anything but stock-api", foreign.length === 0, foreign.join(" "));
    check("gate: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------------- the header
  await run("header", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    check("header: wordmark (vector) linking to the landing page", await page.evaluate(() => {
      const a = document.querySelector(".kit-head a.kit-brand");
      return !!a && a.getAttribute("href") === "../" && /^data:image\/svg\+xml/.test(a.querySelector("img").src);
    }));
    check("header: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("header: 1024 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("header: the full name and the person", (await barTitle(page)) === "Inventory Management" && (await page.textContent("header.kit-head [data-part=person]")) === "Stock Manager");
    check("header: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    await openMenu(page);
    const items = await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()));
    const current = await page.$$eval("#kit-menu [data-part=tools] [aria-current=page]", (ns) => ns.map((n) => n.textContent.trim()));
    check("menu: the registry's tools, Inventory current (not a link)", items.join() === "Registry,Inventory,CRM,Catalogue,Tasks,Performance,Access" &&
      current.join() === "Inventory" && !(await page.$("#kit-menu a[href='../inventory/']")), items.join() + " / " + current.join());
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("menu: this tool's sections are its tabs, Pieces current", (await secs()) === "Pieces=#/pieces*,Review=#/review,Colibri=#/colibri,Import=#/import", await secs());
    await page.click("#kit-menu [data-part=sections] a[href='#/review']");
    await page.waitForFunction(() => location.hash === "#/review");
    await openMenu(page);
    check("menu: a section chosen in it is shown, and marked next time", (await secs()) === "Pieces=#/pieces,Review=#/review*,Colibri=#/colibri,Import=#/import", await secs());
    check("menu: EN/RU in the menu, EN pressed", await page.evaluate(() =>
      [...document.querySelectorAll("#kit-menu .kit-lang .kit-hbtn")].map((b) => b.textContent + ":" + b.getAttribute("aria-pressed")).join() === "EN:true,RU:false"));
    await closeMenu(page);
    await page.evaluate(() => { location.hash = "#/pieces"; });
    await settled(page);
    check("name: the tab title is the full name, the nav is named by it", await page.title() === "Delardi Inventory Management" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Inventory Management");
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(100);
    check("header: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(100);
    check("header: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Inventory");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`header: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(100);
    // tabs
    const tabs = await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim() + (n.getAttribute("aria-current") === "page" ? "*" : "")));
    check("tabs: Pieces (current), Review with its count, and Import for a login that can change stock", tabs.join() === "Pieces*,Review (5),Colibri (5),Import", tabs.join());
    check("routes: the default is #/pieces", await page.evaluate(() => route().name === "pieces"));
    await page.click(".kit-tabs .kit-tab >> text=Review");
    await page.waitForSelector("#screen-review");
    check("routes: #/review shows the review screen, Review current", /#\/review$/.test(page.url()) &&
      /^Review/.test(norm(await page.textContent(".kit-tabs .kit-tab[aria-current=page]"))));
    await page.click(".kit-tabs .kit-tab >> text=Pieces");
    await settled(page);
    check("routes: back to #/pieces shows the list", /#\/pieces$/.test(page.url()) && (await rowCount(page)) === 50);
    await page.evaluate(() => { location.hash = "#/nowhere"; });
    await page.waitForTimeout(100);
    await settled(page);
    check("routes: an unknown route shows the list", await page.evaluate(() => route().name === "pieces") && (await rowCount(page)) === 50);
    check("header: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------- the list, paging
  await run("list", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const exp = mock.expectList({});
    check("list: 50 rows on page 1", (await rowCount(page)) === 50);
    const heads = await page.$$eval(".tbl thead th", (ns) => ns.map((n) => n.textContent.replace(/[↕↑↓▾]/g, "").trim()));   // without the sort arrow and the checklist ▾
    check("list: the columns", heads.join("|") === "Serial|Brand|Reference / Model|Size|State|Arrived|Price", heads.join("|"));
    check("list: a kit table", await page.evaluate(() => !!document.querySelector("table.tbl #rows")));
    const serials = await colText(page, 0);
    check("list: rows in the API's order", serials.join() === exp.rows.map((r) => r.serial).join());
    const first = exp.rows[0];
    const cells = await page.$$eval("#rows tr.prow:first-child td", (ns) => ns.map((n) => n.textContent.trim()));
    check("list: reference on line 1, model on line 2 (small)", await page.evaluate(() => {
      const td = document.querySelector("#rows tr.prow td.ref");
      return !!td.querySelector(".ref-a") && !!td.querySelector(".ref-m.small");
    }) && cells[2].startsWith(first.article) && cells[2].endsWith(first.model_name), cells[2]);
    check("list: price right-aligned, grouped by spaces", cells[6] === money(first.price_uzs) &&
      await page.$eval("#rows tr.prow td:last-child", (n) => n.classList.contains("r")), cells[6]);
    check("list: Arrived is the arrival date", await page.evaluate((iso) => fmtDate(iso), first.arrived) === cells[5] &&
      /^\d{1,2} [A-Z][a-z]{2} 202\d$/.test(cells[5]), cells[5]);
    const arr = await page.$$eval("#rows tr.prow", (rs) => rs.map((r) => { const c = r.querySelector("td.since"); return [r.querySelector("td").textContent.trim(), c.textContent.trim(), c.className, c.title]; }));
    const yearOnly = mock.pieces.filter((p) => !p.arrived && p.arrived_year).map((p) => p.serial), none = mock.pieces.filter((p) => !p.arrived && !p.arrived_year).map((p) => p.serial);
    check("list: without an arrival document the year shows, marked as an estimate",
      arr.filter((a) => yearOnly.includes(a[0])).length > 0 && arr.filter((a) => yearOnly.includes(a[0])).every((a) => a[1] === "≈ 2025" && /\best\b/.test(a[2]) && /Estimated/.test(a[3])),
      JSON.stringify(arr.filter((a) => yearOnly.includes(a[0])).slice(0, 2)));
    check("list: no arrival at all is a dash", arr.filter((a) => none.includes(a[0])).every((a) => a[1] === "—"), JSON.stringify(arr.filter((a) => none.includes(a[0]))));
    check("list: the state is a tag", await page.$eval("#rows tr.prow td.st .tag", (n) => n.textContent.trim()) === WORDS[first.state]);
    check("pager: Page 1 of 2, Previous disabled", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 2" &&
      await page.$eval("#pg-prev", (b) => b.disabled) && !(await page.$eval("#pg-next", (b) => b.disabled)));
    check("pager: the count of pieces", /60 pieces/.test(await page.textContent("#pager")));
    await page.click("#pg-next");
    await page.waitForFunction(() => S.page === 2 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 10);
    check("pager: page 2 has the other 10", (await rowCount(page)) === 10 &&
      (await colText(page, 0)).join() === mock.expectList({ page: 2 }).rows.map((r) => r.serial).join());
    check("pager: Page 2 of 2, Next disabled", norm(await page.textContent("#pager .pg-n")) === "Page 2 of 2" &&
      await page.$eval("#pg-next", (b) => b.disabled));
    check("pager: page 2 was asked of the API", listCalls().some((c) => c.filters && c.filters.page === 2));
    await page.click("#pg-prev");
    await page.waitForFunction(() => S.page === 1 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("pager: Previous goes back to page 1", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 2" &&
      await page.$eval("#pg-prev", (b) => b.disabled) && (await colText(page, 0)).join() === mock.expectList({ page: 1 }).rows.map((r) => r.serial).join());
    // unpriced
    const unpricedSerial = mock.pieces.find((p) => p.price_uzs === null && p.state === "in_stock").serial;
    const idx = (await colText(page, 0)).indexOf(unpricedSerial);
    check("list: an unpriced piece shows —", idx >= 0 && (await colText(page, 6))[idx] === "—", String(idx));
    // the row opens the piece
    await page.click("#rows tr.prow:nth-child(2)");
    await page.waitForFunction((id) => location.hash === "#/piece/" + id && S.pc && S.pc.id === id, exp.rows[1].piece_id).catch(() => {});
    check("row: a click opens the piece's page (#/piece/<id>)", await page.evaluate((id) => location.hash === "#/piece/" + id && S.pc && S.pc.id === id, exp.rows[1].piece_id));
    await back(page);
    await settled(page);
    await page.focus("#rows tr.prow:nth-child(3)");
    await page.keyboard.press("Enter");
    await page.waitForFunction((id) => S.pc && S.pc.id === id, exp.rows[2].piece_id).catch(() => {});
    check("row: Enter on a focused row opens it too", await page.evaluate((id) => location.hash === "#/piece/" + id && S.pc && S.pc.id === id, exp.rows[2].piece_id));
    await back(page);
    await settled(page);
    check("row: rows are focusable", await page.$eval("#rows tr.prow", (n) => n.tabIndex === 0));
    check("list: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // -------------------------------------------------------------- totals
  await run("totals", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const exp = mock.expectList({});
    const by = Object.fromEntries(exp.totals.map((t) => [t.state, t]));
    const cards = await page.$$eval("#totals .tot", (ns) => ns.map((n) => ({ state: n.dataset.state, text: n.textContent.replace(/\s+/g, " ").trim(),
      pressed: n.getAttribute("aria-pressed") })));
    check("totals: one card per state, in the set order", cards.map((c) => c.state).join() === ORDER.filter((s) => by[s]).join(),
      cards.map((c) => c.state).join());
    let allRight = true, bad = "";
    for (const c of cards) {
      const t = by[c.state];
      const want = [WORDS[c.state], t.pieces + (t.pieces === 1 ? " piece" : " pieces"), money(t.value) + " so'm"];
      if (!want.every((w) => c.text.includes(w))) { allRight = false; bad = c.text + " ≠ " + want.join(" / "); }
      if (t.unpriced > 0 !== c.text.includes(t.unpriced + " without price")) { allRight = false; bad = c.text; }
    }
    check("totals: each card has the state word, pieces and value in so'm, and N without price", allRight, bad);
    check("totals: the cards are buttons, none pressed", cards.every((c) => c.pressed === "false") &&
      await page.$$eval("#totals .tot", (ns) => ns.every((n) => n.tagName === "BUTTON")));
    // click a card → that state only
    await page.click("#totals .tot[data-state=reserved]");
    await page.waitForFunction(() => S.filters.state === "reserved" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 5);
    const st = await page.$$eval("#rows td.st .tag", (ns) => ns.map((n) => n.textContent.trim()));
    check("totals: clicking a card filters the list by its state", st.length === 5 && st.every((s) => s === "Reserved"), st.join());
    check("totals: the API was asked for that state", (listCalls().pop().filters || {}).states.join() === "reserved");
    check("totals: the state select follows the card", (await page.$eval("#f-state", (s) => s.value)) === "reserved");
    const act = await page.$eval("#totals .tot[data-state=reserved]", (n) => { const c = getComputedStyle(n);
      return { p: n.getAttribute("aria-pressed"), w: c.outlineWidth, s: c.outlineStyle, c: c.outlineColor }; });
    check("totals: the active card has a 2px navy outline", act.p === "true" && act.w === "2px" && act.s === "solid" && act.c === "rgb(8, 41, 102)", JSON.stringify(act));
    check("totals: every card stays (totals ignore the state filter)", (await page.$$("#totals .tot")).length === cards.length);
    check("pager: one page for the filtered set", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 1");
    await page.click("#totals .tot[data-state=reserved]");
    await page.waitForFunction(() => S.filters.state === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("totals: clicking it again clears the filter", (await page.$eval("#f-state", (s) => s.value)) === "" &&
      (await page.$eval("#totals .tot[data-state=reserved]", (n) => n.getAttribute("aria-pressed"))) === "false");
    // the state select
    await page.selectOption("#f-state", "sold");
    await page.waitForFunction(() => S.filters.state === "sold" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 8);
    check("filters: the state select filters and presses its card",
      (await page.$eval("#totals .tot[data-state=sold]", (n) => n.getAttribute("aria-pressed"))) === "true");
    const opts = await page.$$eval("#f-state option", (ns) => ns.map((n) => n.textContent.trim()));
    check("filters: the state select has All and the seven states", opts.join() === ["All states"].concat(ORDER.map((s) => WORDS[s])).join(), opts.join());
    check("totals: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("totals: money never breaks inside the number", async () => {
    for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
      const { ctx, page, errors } = await setup(browser, vp);
      await settled(page);
      const m = await page.$$eval("#totals .tot", (ns) => ns.map((n) => {
        const a = n.querySelector(".t-amt"), r = n.getBoundingClientRect(), l = n.querySelector(".lbl").getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(a).lineHeight) || 0;
        return { state: n.dataset.state, oneLine: !!a && a.getBoundingClientRect().height <= lh + 1, top: Math.round(l.top - r.top), h: Math.round(r.height), rowTop: Math.round(r.top),
          noWrapCss: getComputedStyle(a).whiteSpace, text: n.querySelector(".t-v").textContent };
      }));
      check(`totals ${vp.width}: every amount sits on one line`, m.length > 0 && m.every((c) => c.oneLine), JSON.stringify(m.filter((c) => !c.oneLine)));
      check(`totals ${vp.width}: the number never wraps (white-space: nowrap)`, m.every((c) => c.noWrapCss === "nowrap"));
      check(`totals ${vp.width}: the amount reads "<number> so'm"`, m.every((c) => /^\d{1,3}( \d{3})* so'm$/.test(c.text.replace(/\s+/g, " ").trim())), m.map((c) => c.text).join("|"));
      const rows = {};
      for (const c of m) (rows[c.rowTop] = rows[c.rowTop] || []).push(c);
      check(`totals ${vp.width}: cards in a row have equal height and contents start at the top`, Object.values(rows).every((r) => r.every((c) => c.h === r[0].h && c.top === r[0].top)), JSON.stringify(rows));
      check(`totals ${vp.width}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // ------------------------------------------------------------- filters
  await run("filters", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    // search, debounced
    const before = listCalls().length;
    await page.type("#f-q", "ZZ.00.10007", { delay: 20 });
    await page.waitForFunction(() => S.filters.q === "ZZ.00.10007" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 1);
    check("search: by serial finds one piece", (await colText(page, 0)).join() === "ZZ.00.10007");
    check("search: debounced — one request for the whole word", listCalls().length - before === 1, String(listCalls().length - before));
    check("search: the focus stays in the box", await page.evaluate(() => document.activeElement && document.activeElement.id === "f-q"));
    check("search: totals follow the search", (await page.$$("#totals .tot")).length === 1);
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.filters.q === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    await page.fill("#f-q", "no such thing anywhere");
    await page.waitForFunction(() => !S.listBusy && S.list.count === 0 && !!document.querySelector("#rows .empty"));
    check("search: no match says so", /No pieces match/.test(await page.textContent("#rows")));
    check("search: no match leaves no cards and Page 1 of 1", (await page.$$("#totals .tot")).length === 0 &&
      norm(await page.textContent("#pager .pg-n")) === "Page 1 of 1");
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.filters.q === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    // brand
    const brands = await page.$$eval("#f-brand option", (ns) => ns.map((n) => n.textContent.trim()));
    check("filters: the brand select lists the facets", brands.join() === "All brands,Zz Atelier,Zz Jeweller,Zz Watchmaker", brands.join());
    await page.selectOption("#f-brand", "Zz Watchmaker");
    await page.waitForFunction(() => S.filters.brand === "Zz Watchmaker" && !S.listBusy);
    const bcol = await colText(page, 1);
    check("filters: brand filters the rows", bcol.length === mock.expectList({ brand: "Zz Watchmaker" }).count && bcol.every((b) => b === "Zz Watchmaker"), bcol.length);
    await page.selectOption("#f-brand", "");
    await page.waitForFunction(() => S.filters.brand === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    // category
    const cats = await page.$$eval("#f-cat option", (ns) => ns.map((n) => n.value + "=" + n.textContent.trim()));
    check("filters: categories humanised", cats.includes("bracelet_element=Bracelet element") && cats.includes("ring=Ring") && cats[0] === "=All categories", cats.join());
    await page.selectOption("#f-cat", "bracelet_element");
    await page.waitForFunction(() => S.filters.category === "bracelet_element" && !S.listBusy);
    check("filters: category filters the rows", (await rowCount(page)) === mock.expectList({ category: "bracelet_element" }).count &&
      (listCalls().pop().filters || {}).category === "bracelet_element");
    await page.selectOption("#f-cat", "");
    await page.waitForFunction(() => S.filters.category === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    // price
    await page.fill("#f-min", "20 000 000");
    await page.fill("#f-max", "40000000");
    await page.waitForFunction(() => S.filters.price_min === 20000000 && S.filters.price_max === 40000000 && !S.listBusy);
    const exp = mock.expectList({ price_min: 20000000, price_max: 40000000 });
    const prices = (await colText(page, 6)).map((p) => Number(p.replace(/\D/g, "")));
    check("filters: price from/to filters the rows", prices.length === Math.min(50, exp.count) && prices.every((p) => p >= 20000000 && p <= 40000000),
      prices.length + " vs " + exp.count);
    const last = listCalls().pop().filters || {};
    check("filters: price bounds go to the API as whole numbers", last.price_min === 20000000 && last.price_max === 40000000, JSON.stringify(last));
    await page.fill("#f-min", "abc");
    await page.waitForTimeout(400);
    check("filters: a price that is not a number is marked, and nothing is asked", await page.$eval("#f-min", (n) => n.getAttribute("aria-invalid")) === "true" &&
      (listCalls().pop().filters || {}).price_min === 20000000);
    await page.fill("#f-min", "");
    await page.fill("#f-max", "");
    await page.waitForFunction(() => S.filters.price_min === null && S.filters.price_max === null && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("filters: clearing the prices clears the filter", await page.$eval("#f-min", (n) => !n.hasAttribute("aria-invalid")));
    // a filter change goes back to page 1
    await page.click("#pg-next");
    await page.waitForFunction(() => S.page === 2 && !S.listBusy);
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.filters.brand === "Zz Jeweller" && !S.listBusy);
    check("filters: a change goes back to page 1", await page.evaluate(() => S.page === 1) && (listCalls().pop().filters || {}).page === 1);
    check("filters: kept in S only (not in the URL or storage)", /#\/pieces$|\/inventory\/$/.test(page.url()) &&
      await page.evaluate(() => !/Jeweller/.test(JSON.stringify(Object.assign({}, sessionStorage, localStorage)))));
    check("filters: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("pager: the last row of the last page leaves", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    mock.pieces.splice(51);                           // 51 pieces: page 2 holds one
    await settled(page);
    await page.evaluate(() => loadList());
    await page.waitForFunction(() => !S.listBusy && /51 pieces/.test(document.querySelector("#pager").textContent));
    await page.click("#pg-next");
    await page.waitForFunction(() => S.page === 2 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 1);
    mock.pieces.pop();                                // a change moves it out: 50 pieces, one page
    const calls0 = listCalls().length;
    await page.evaluate(() => loadList());
    await page.waitForFunction(() => S.page === 1 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50, null, { timeout: 4000 }).catch(() => {});
    const asked = listCalls().slice(calls0).map((c) => c.filters.page).join();
    check("pager: an empty page past the end falls back to the last page, rows shown", (await rowCount(page)) === 50 && await page.evaluate(() => S.page === 1), asked);
    check("pager: it asked page 2, then page 1, once", asked === "2,1", asked);
    check("pager: Page 1 of 1, no empty-state text", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 1" && !/No pieces match/.test(await page.textContent("#rows")));
    check("pager: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("pieces without a catalogue model", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const bare = (n, brand) => ({ piece_id: "00000000-0000-4000-8000-00000000099" + n, serial: "ZZ.00.9900" + n, barcode: null, brand,
      article: null, collection: null, model_name: null, colour: null, size: null, category: null, state: "in_stock",
      state_since: new Date(Date.now() - 86400000).toISOString(), price_uzs: null, hold_client_id: null, hold_until: null,
      state_note: null, shipped_on: null, first_seen_at: new Date().toISOString(), model: null });
    const withBrand = bare("1", "Zz Watchmaker"), nothing = bare("2", null);
    mock.pieces.push(withBrand, nothing);
    await settled(page);
    await page.fill("#f-q", "ZZ.00.9900");
    await page.waitForFunction(() => document.querySelectorAll("#rows tr.prow").length === 2 && !S.listBusy);
    const cellsOf = (id) => page.$$eval(`#rows tr[data-id="${id}"] td`, (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    const a = await cellsOf(withBrand.piece_id), b = await cellsOf(nothing.piece_id);
    check("no model: the row shows — for reference, size, price; the serial and the state stay", a[0] === withBrand.serial && a[1] === "Zz Watchmaker" && a[2] === "—" && a[3] === "—" && a[4] === "In stock" && a[6] === "—", a.join("|"));
    check("no model, no brand: the brand cell shows —", b[0] === nothing.serial && b[1] === "—" && b[2] === "—", b.join("|"));
    await page.click(`#rows tr[data-id="${withBrand.piece_id}"]`);
    await page.waitForSelector("#pc-title");
    check("no model: the page opens, the title is the brand", norm(await page.textContent("#pc-title")) === "Zz Watchmaker" && (await page.textContent("#pc-facts")).includes(withBrand.serial));
    await back(page);
    await page.click(`#rows tr[data-id="${nothing.piece_id}"]`);
    await page.waitForSelector("#pc-title");
    check("no model, no brand: the page title falls back to the serial", norm(await page.textContent("#pc-title")) === nothing.serial, norm(await page.textContent("#pc-title")));
    const facts = norm(await page.textContent("#pc-facts"));
    check("no model: the empty facts show —, no 'null' or 'undefined' on screen", !/null|undefined/.test(await page.textContent("#piece-page")) && /Reference—/.test(facts) && /Price—/.test(facts), facts);
    check("no model: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------- long names, widths
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    await run("widths " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp);
      await settled(page);
      const ok = await page.evaluate((name) => {
        const td = [...document.querySelectorAll("#rows td.ref")].find((n) => n.textContent.includes(name));
        if (!td) return "missing";
        const m = td.querySelector(".ref-m");
        const lh = parseFloat(getComputedStyle(m).lineHeight) || 18;
        return m.getBoundingClientRect().height > lh * 1.5 ? "wraps" : "one line " + m.getBoundingClientRect().height;
      }, mock.LONG_NAME);
      check(`widths ${vp.width}×${vp.height}: the 60-character model name wraps`, ok === "wraps", ok);
      check(`widths ${vp.width}×${vp.height}: no sideways scroll`, await noHScroll(page));
      const tagsEvery = async (lang) => {
        const bad = [];
        for (const st of ["", "in_stock", "reserved", "booked_out", "in_transit", "damaged", "not_received", "sold"]) {
          await page.selectOption("#f-state", st);
          await page.waitForFunction((x) => S.filters.state === x && !S.listBusy, st);
          bad.push(...(await wrappedTags(page, "#rows td.st")));
        }
        check(`widths ${vp.width}×${vp.height} ${lang}: state tags in the list stay on one line`, bad.length === 0, bad.join());
        check(`widths ${vp.width}×${vp.height} ${lang}: still no sideways scroll`, await noHScroll(page));
        await page.selectOption("#f-state", "");
        await page.waitForFunction(() => S.filters.state === "" && !S.listBusy);
      };
      await tagsEvery("EN");
      await openMenu(page);
      check(`widths ${vp.width}×${vp.height}: no sideways scroll with the menu open`, await noHScroll(page));
      await closeMenu(page);
      await chooseLang(page, "ru");
      await settled(page);
      check(`widths ${vp.width}×${vp.height}: no sideways scroll in RU`, await noHScroll(page));
      await tagsEvery("RU");
      const small = await page.evaluate(() => [...document.querySelectorAll("#main button, #main select, #main input")]
        .filter((n) => { const r = n.getBoundingClientRect(); return r.width && (r.height < 43.5); }).map((n) => n.id || n.className));
      check(`widths ${vp.width}×${vp.height}: controls are 44 px targets`, small.length === 0, small.join());
      check(`widths ${vp.width}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // ------------------------------------------------------------------ RU
  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await page.selectOption("#f-brand", "Zz Atelier");
    await page.waitForFunction(() => S.filters.brand === "Zz Atelier" && !S.listBusy);
    await chooseLang(page, "ru");
    await settled(page);
    check("RU: the html lang is ru", await page.evaluate(() => document.documentElement.lang === "ru"));
    check("RU: header Склад, Заблокировать, the menu Инструменты", (await barTitle(page)) === "Склад" && (await page.title()) === "Delardi Склад" &&
      norm(await page.textContent("header.kit-head [data-part=lock]")) === "Заблокировать" &&
      await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); b.click(); const t = document.querySelector("#kit-menu [data-part=tools] .kit-p-lbl").textContent; kitMenuClose(); return t === "Инструменты" && b.getAttribute("aria-label") === "Меню"; }));
    const tabs = await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim()));
    check("RU: tabs Изделия / Проверка / Импорт", tabs.join() === "Изделия,Проверка (5),Colibri (5),Импорт", tabs.join());
    const heads = await page.$$eval(".tbl thead th", (ns) => ns.map((n) => n.textContent.replace(/[↕↑↓▾]/g, "").trim()));   // without the sort arrow and the checklist ▾
    check("RU: the column heads", heads.join("|") === "Серийный №|Бренд|Артикул / Модель|Размер|Статус|Поступило|Цена", heads.join("|"));
    const opts = await page.$$eval("#f-state option", (ns) => ns.map((n) => n.textContent.trim()));
    check("RU: state words", opts.join() === ["Все статусы"].concat(ORDER.map((s) => WORDS_RU[s])).join(), opts.join());
    const cats = await page.$$eval("#f-cat option", (ns) => ns.map((n) => n.value + "=" + n.textContent.trim()));
    const RU_CATS = { ring: "Кольцо", watch: "Часы", necklace: "Колье", earrings: "Серьги", bracelet: "Браслет", strap: "Ремешок",
      clasp: "Застёжка", bracelet_element: "Элемент браслета", cufflinks: "Запонки" };
    check("RU: category words", cats[0] === "=Все категории" && cats.slice(1).every((c) => { const [k, w] = c.split("="); return RU_CATS[k] === w; }), cats.join());
    check("RU: the brand filter is kept across the switch", (await page.$eval("#f-brand", (s) => s.value)) === "Zz Atelier" &&
      (await page.$$eval("#f-brand option", (ns) => ns[0].textContent.trim())) === "Все бренды");
    const card = norm(await page.textContent("#totals .tot[data-state=in_stock]"));
    check("RU: a totals card in Russian (сум, изделий)", /В наличии/.test(card) && /сум/.test(card) && /издели/.test(card), card);
    check("RU: dates in Russian months", /^\d{1,2} (янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек) 202\d$/.test((await colText(page, 5))[0]), (await colText(page, 5))[0]);
    check("RU: the pager", /^Страница 1 из 1$/.test(norm(await page.textContent("#pager .pg-n"))) &&
      norm(await page.textContent("#pg-prev")) === "Назад" && norm(await page.textContent("#pg-next")) === "Далее");
    check("RU: the filter labels", await page.evaluate(() => [...document.querySelectorAll(".filters .lbl")].map((n) => n.textContent.trim()).join()) ===
      "Поиск,Статус,Бренд,Категория,Цена от,Цена до");
    check("RU: the title", await page.evaluate(() => document.title === "Delardi Склад"));
    check("RU: fmtDate and money", await page.evaluate(() => fmtDate("2026-11-16T09:05:00Z") === "16 ноя 2026" &&
      fmtDate("2026-11-16T20:30:00Z") === "17 ноя 2026" && fmtMoney(31500000) === "31 500 000 сум"));
    await chooseLang(page, "en");
    await settled(page);
    check("EN: fmtDate and money", await page.evaluate(() => fmtDate("2026-11-16T09:05:00Z") === "16 Nov 2026" && fmtMoney(31500000) === "31 500 000 so'm"));
    check("lang: kept for the next visit (shared key)", await page.evaluate(() => localStorage.getItem("delardi_lang") === "en"));
    check("RU: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------- hooks for Tasks 4–6
  await run("hooks", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const tags = await page.evaluate(() => Object.keys(STATE_WORDS).map((s) => { const t = stateTag(s); return s + ":" + t.className + ":" + t.textContent; }));
    check("hooks: STATE_WORDS has the seven states and training's In transfer", tags.length === 8 && tags[7] === "in_transfer:tag info:In transfer", tags.join());
    tags.pop();
    check("hooks: stateTag gives the G1 tags", tags.join() === [
      "in_stock:tag act:In stock", "reserved:tag line:Reserved", "booked_out:tag line:Booked out", "in_transit:tag info:In transit",
      "damaged:tag alert:Damaged", "not_received:tag alert:Not received", "sold:tag done:Sold"].join(), tags.join());
    check("hooks: openPiece, renderList, S are globals", await page.evaluate(() => typeof openPiece === "function" &&
      typeof renderList === "function" && typeof S === "object" && typeof api === "function" && typeof kitConfirm === "function"));
    check("hooks: S.rights from the session", await page.evaluate(() => S.rights.view && S.rights.manage && S.rights.crm));
    check("hooks: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // -------------------------------------------------------------- the lock
  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("inventory: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=inventory", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await settled(page);
    // a real piece's page (#/piece/<id>), opened from the list, then the idle lock (lockDown)
    const pid = await page.$eval("#rows tr.prow:nth-child(4)", (n) => n.getAttribute("data-piece"));
    await page.click("#rows tr.prow:nth-child(4)");
    await page.waitForSelector("#piece-page #pc-title");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("inventory: the idle lock and a refused session keep the place (the piece's page)", (await page.evaluate(() => window.__targets.at(-1))) === "next=inventory#at=" + encodeURIComponent("#/piece/" + pid), await page.evaluate(() => window.__targets));
    check("lock: the address stays on the piece, nothing of it is on screen", await page.evaluate((i) => location.hash === "#/piece/" + i && !document.querySelector("#pc-title"), pid));
    await login(page);
    await page.waitForFunction((i) => S.pc && S.pc.id === i && S.pc.d && document.querySelector("#pc-title"), pid);
    check("lock: signing in again opens the same piece's page", await page.evaluate((i) => location.hash === "#/piece/" + i && !S.locked, pid));
    await ctx.close();
  });

  await run("lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.filters.brand === "Zz Jeweller" && !S.listBusy);
    await openMenu(page);
    await page.evaluate(() => {
      document.body.appendChild(Object.assign(document.createElement("div"), { className: "modal-wrap" }));
    });
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());   // the dialog's scrim covers the header
    await handedOver(page);
    check("lock: Lock says so and hands over to the home page", /Locked/.test(await page.textContent("#toast")) && (await gates(page)).join() === "inventory");
    check("lock: the menu is closed and taken out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    check("lock: dialogs are removed", !(await page.$(".modal-wrap")));
    const foc = await page.evaluate(() => { const b = document.querySelector(".kit-head .kit-burger"); if (b) b.focus();
      return { inert: document.querySelector("#app").inert === true, focused: !!b && document.activeElement === b }; });
    check("lock: #app is inert, Tab cannot reach the header", foc.inert && !foc.focused, JSON.stringify(foc));
    check("lock: the session is dropped", await page.evaluate(() => !sessionStorage.getItem("stock_session") && S.token === null));
    await login(page);
    await settled(page);
    check("lock: signing in again opens the list, and #app is usable", await page.evaluate(() => document.querySelector("#app").inert === false && S.locked === false));
    // a lost session (401) locks the page
    mock.expireAll();
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.locked);
    check("lock: a 401 from the API locks the page and hands over to the home page", (await gates(page)).join() === "inventory" && await page.evaluate(() => S.token === null));
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("idle lock", async () => {
    const { ctx, page } = await setup(browser, { width: 768, height: 1024 }, { touch: true, clock: true });
    await settled(page);
    await page.clock.fastForward(16 * 60 * 1000);
    await page.waitForFunction(() => S.locked, null, { timeout: 5000 });
    check("idle: a touch device locks after 15 minutes without use, and hands over to the home page", (await gates(page)).join() === "inventory");
    await ctx.close();
  });

  await run("view only", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(page);
    check("view only: the list opens for a view-only login", (await rowCount(page)) === 50 && await page.evaluate(() => !S.rights.manage));
    check("view only: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------ the piece page
  const setCalls = () => mock.calls.filter((c) => c.action === "set_state");
  const pieceOf = (state, pred) => mock.pieces.find((p) => p.state === state && (!pred || pred(p)));
  const onPage1 = (p) => mock.expectList({}).rows.some((r) => r.piece_id === p.piece_id);
  // leave: something is typed in Editor mode, so opening another piece asks first (ui/unsaved.js), answered Leave
  const openId = async (page, id, leave) => {
    await page.evaluate((i) => { openPiece(i); }, id);
    if (leave) await yes(page);
    await page.waitForFunction((i) => S.pc && S.pc.id === i && S.pc.d && document.querySelector("#piece-page #pc-title"), id);
  };
  const stateIn = (page) => page.$eval("#piece-page .pc-state .tag", (n) => n.textContent.trim());
  const actionLabels = (page) => page.$$eval("#pc-actions button", (ns) => ns.map((n) => n.textContent.trim()));

  await run("piece page: layout, history, links", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const first = await page.$eval("#rows tr.prow", (n) => n.getAttribute("data-id"));
    await page.click("#rows tr.prow");
    await page.waitForSelector("#piece-page #pc-title");
    const fp = mock.pieces.find((p) => p.piece_id === first);
    check("page: a row click opens the piece's page, no side panel", await page.evaluate((id) => location.hash === "#/piece/" + id && !document.querySelector(".panel-wrap, .panel-scrim") && !document.querySelector("#rows"), first));
    const w = await page.$eval("#piece-page", (n) => [Math.round(n.getBoundingClientRect().width), document.querySelector("#main").clientWidth]);
    check("page: full width of the screen (1024 less the margins)", w[0] === w[1] - 48, String(w));
    check("page: the title is Brand · Model", norm(await page.textContent("#pc-title")) === fp.brand + " · " + fp.model_name, norm(await page.textContent("#pc-title")));
    check("page: the title is the page's h1, Palatino, not bold", await page.$eval("#pc-title", (n) => n.tagName === "H1" && /Palatino/.test(getComputedStyle(n).fontFamily) && Number(getComputedStyle(n).fontWeight) < 600));
    check("page: state tag and since date", await stateIn(page) === WORDS[fp.state] &&
      /^since \d{1,2} [A-Z][a-z]{2} 2026$/.test(norm(await page.textContent("#piece-page .pc-state .since"))), norm(await page.textContent("#piece-page .pc-state")));
    const facts = norm(await page.textContent("#pc-facts"));
    check("page: facts have serial, barcode, reference and price", facts.includes(fp.serial) && facts.includes(fp.barcode) &&
      facts.includes(fp.article) && facts.includes(money(fp.price_uzs) + " so'm"), facts);
    check("page: facts have collection, category word, metal, stones, first seen", /Collection\s*\S/.test(facts) && /Category\s*(Ring|Watch|Necklace|Earrings|Bracelet|Strap|Clasp|Bracelet element|Cufflinks)/.test(facts) &&
      /Metal\s*White gold/.test(facts) && /Stones/.test(facts) && /First seen\s*\d{1,2} [A-Z][a-z]{2} 2026/.test(facts), facts);
    // unpriced piece shows a dash
    const un = pieceOf("in_stock", (p) => p.price_uzs === null);
    await openId(page, un.piece_id);
    check("page: an unpriced piece shows — for the price", /Price\s*—/.test(norm(await page.textContent("#pc-facts"))));
    // a sold piece: history newest first, ticket links, sales
    const sp = pieceOf("sold");
    await openId(page, sp.piece_id);
    const hist = await page.$$eval("#pc-history li", (ns) => ns.map((n) => n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim()));
    check("history: events newest first (Sold, then First load)", hist.length === 2 && /Sold/.test(hist[0]) && /First load/.test(hist[1]), hist.join(" || "));
    check("history: from → to, actor, date and time", /In stock → Sold/.test(hist[0]) && /Stock Manager/.test(hist[1]) && /\d{1,2} [A-Z][a-z]{2} 2026,? \d{2}:\d{2}/.test(hist[0]), hist[0]);
    const link = await page.$eval("#pc-history li a", (a) => ({ href: a.getAttribute("href"), text: a.textContent.trim() }));
    const tid = "30000000-0000-4000-8000-0000000000" + sp.serial.slice(-2);
    check("history: a sold piece links to ../registry/#/ticket/<id>", link.href === "../registry/#/ticket/" + tid && link.text === "Ticket D-0000" + sp.serial.slice(-2), JSON.stringify(link));
    const sales = await page.$$eval("#pc-sales li", (ns) => ns.map((n) => ({ t: n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim(), href: n.querySelector("a") && n.querySelector("a").getAttribute("href"), tags: [...n.querySelectorAll(".tag")].map((x) => x.textContent.trim()) })));
    check("sales: ticket link, date, net so'm, source", sales.length === 2 && sales[0].href === "../registry/#/ticket/" + tid && /Till/.test(sales[0].t) &&
      sales[0].t.includes(money(sp.price_uzs) + " so'm") && /\d{1,2} [A-Z][a-z]{2} 2026/.test(sales[0].t), JSON.stringify(sales[0]));
    check("sales: a void ticket carries a Void tag, training source", sales[1].tags.includes("Void") && /Training/.test(sales[1].t) && !sales[0].tags.includes("Void"), JSON.stringify(sales[1]));
    // Who bought it: every client purchase of this design, newest first, as in the Catalogue
    const bl = await page.$$eval("#pc-buyer-list li", (ns) => ns.map((n) => ({ t: n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim(), cls: n.className,
      client: n.querySelector("a.b-client") && n.querySelector("a.b-client").getAttribute("href"), ticket: n.querySelector("a.ev-ticket") && n.querySelector("a.ev-ticket").getAttribute("href") })));
    check("buyers: a section with the count across the design", /Sold 7 times/.test(norm(await page.textContent("#pc-buyers"))) && /this design, all colours/.test(norm(await page.textContent("#pc-buyers"))), norm(await page.textContent("#pc-buyers")));
    check("buyers: five shown first, newest first, the return on its own line", bl.length === 5 && /Return/.test(bl[0].t) && /Zz Test Client One/.test(bl[1].t) && /Zz Test Owner Family/.test(bl[2].t), JSON.stringify(bl.map((x) => x.t)));
    check("buyers: the client opens in CRM, the ticket in the Registry", bl[1].client === "../crm/#CL-T-1" && bl[1].ticket === "../registry/#/ticket/40000000-0000-4000-8000-000000000001", JSON.stringify(bl[1]));
    check("buyers: the line for this very piece is marked, with size, serial and seller", /mine/.test(bl[1].cls) && /This piece/.test(bl[1].t) && /size 54/.test(bl[1].t) && bl[1].t.includes(sp.serial) && /Seller A\./.test(bl[1].t), bl[1].t);
    check("buyers: a related party and a quantity are marked", /Related party/.test(bl[2].t) && /2 pcs/.test(bl[2].t), bl[2].t);
    await page.click("#pc-buyers-more");
    check("buyers: Show all lists every line", (await page.$$("#pc-buyer-list li")).length === 7);
    // Codex (PR #11): a refund line is labelled and shown negative, never as another sale
    const rfp = mock.pieces[3];
    await openId(page, rfp.piece_id);
    const fs2 = await page.$$eval("#pc-sales li", (ns) => ns.map((n) => ({ t: n.textContent.replace(/[\s\u00a0\u202f]+/g, " ").trim(), tags: [...n.querySelectorAll(".tag")].map((x) => x.textContent.trim()) })));
    check("sales: a refund line carries a Refund tag and a negative amount", fs2.length === 2 && fs2[1].tags.includes("Refund") && /[−-]12 000 000 so'm/.test(fs2[1].t)
      && !fs2[0].tags.includes("Refund") && /(^|[^−-])12 000 000 so'm/.test(fs2[0].t), JSON.stringify(fs2));
    await openId(page, mock.pieces[12].piece_id);
    check("reviews: an open review shows the import's note", norm(await page.textContent("#pc-reviews")).includes("Ticket D-000777 line 1"), norm(await page.textContent("#pc-reviews")));
    // open reviews
    const rp = mock.pieces[0];
    await openId(page, rp.piece_id);
    const rv = norm(await page.textContent("#pc-reviews"));
    check("reviews: open review kind word and raised date", /Missing from the stock export/.test(rv) && /\d{1,2} [A-Z][a-z]{2} 2026/.test(rv), rv);
    // leaving: a page has no × and no scrim, and Escape does not leave it; Back goes to where it was opened from
    check("page: no × close button and no scrim", !(await page.$("#piece-close")) && !(await page.$(".panel-scrim")));
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("page: Escape does not leave the page", await page.evaluate((id) => location.hash === "#/piece/" + id && !!document.querySelector("#pc-title"), rp.piece_id));
    const prev = mock.pieces[12].piece_id;
    await page.click("#piece-back");
    await page.waitForFunction((i) => S.pc && S.pc.id === i && S.pc.d, prev);
    check("page: Back goes back one step (here the piece opened before)", await page.evaluate((i) => location.hash === "#/piece/" + i, prev));
    check("page: no request leaves for anything but stock-api", foreign.length === 0, foreign.join(" "));
    check("page: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Colibri format, origin and cost", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const full = mock.pieces[0], part = mock.pieces[1], bare = mock.pieces[2];
    const tabs = () => page.$$eval("#pc-tabs [role=tab]", (ns) => ns.map((n) => n.textContent.trim() + (n.getAttribute("aria-selected") === "true" ? "*" : "")));
    const facts = (sel) => page.$$eval(sel + " .pc-fact", (ns) => Object.fromEntries(ns.map((n) => [n.querySelector("dt").textContent.trim(), n.querySelector("dd").textContent.replace(/[\s  ]+/g, " ").trim()])));
    const calls = (a) => mock.calls.filter((c) => c.action === a).length;
    await openId(page, full.piece_id);
    check("tabs: Overview is selected; Colibri format and Origin & cost follow", (await tabs()).join() === "Overview*,Colibri format,Origin & cost", (await tabs()).join());
    check("tabs: nothing extra is asked for until a tab is opened", calls("origin") === 0 && calls("cost") === 0);
    await page.click("#pc-tab-colibri");
    await page.waitForSelector("#pc-colibri .pc-fact");
    let f = await facts("#pc-colibri");
    const keys = Object.keys(f);
    check("colibri: Colibri's own headings, in Colibri's order", keys[0] === "Бренд" && keys[1] === "Линия продукции" && keys[2] === "Артикул" && keys[3] === "Серийный номер"
      && keys.indexOf("Штрих Код") > keys.indexOf("Цена продажи, долл") && keys.includes("Путь для сайта"), keys.slice(0, 6).join());
    check("colibri: values as Colibri has them, zero included", f["Штрих Код"] === "6000000000017" && f["НДС"] === "0" && f["Коэф-т 1"] === "2.31" && f["Отправлять в ККМ"] === "Нет", JSON.stringify(f).slice(0, 300));
    check("colibri: a column Colibri left empty reads TBD", f["СФ номер"] === "TBD" && f["Бух-код"] === "TBD");
    check("colibri: a column we do not know yet is still shown, at the end", keys[keys.length - 1] === "Склад (старое поле)" && f["Склад (старое поле)"] === "A1", keys.slice(-2).join());
    check("colibri: says it is Colibri's data and which file", /Colibri/.test(norm(await page.textContent("#pc-colibri-note"))) && /T2 receipt export\.xlsx/.test(await page.textContent("#pc-colibri-note")));
    check("colibri: the overview blocks are not on this tab", !(await page.$("#pc-history")) && !(await page.$("#pc-actions")));
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-origin .pc-fact");
    f = await facts("#pc-origin");
    check("origin: supplier, contract, invoice, arrival", f["Supplier"] === "T2 Supplier SpA" && f["Contract"] === "No. T2-01" && f["Supplier invoice"] === "INV-77"
      && /1 Oct 2026/.test(f["Invoice date"]) && /14 Oct 2026/.test(f["Arrival date"]) && f["Currency"] === "EUR", JSON.stringify(f));
    check("origin: unknown values read TBD", f["Customs declaration"] === "TBD" && f["ИКПУ"] === "TBD" && f["HS code"] === "7113190000", JSON.stringify(f));
    const codes = await page.$$eval("#pc-codes li", (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    check("origin: codes with their kind; a retired one is marked", codes.length === 2 && /6000000000017/.test(codes[0]) && /Colibri barcode/.test(codes[0]) && !/Retired/.test(codes[0])
      && /ERA-OLD-1/.test(codes[1]) && /Era barcode/.test(codes[1]) && /Retired/.test(codes[1]), codes.join(" | "));
    f = await facts("#pc-cost");
    const net = Math.round(full.price_uzs / 1.12);
    check("cost: invoice price with its currency, the landed-cost parts and landed cost", f["Invoice price"] === "743.11 EUR" && f["Invoice value"] === "6 500 000 so'm"
      && f["VAT paid at customs"] === "130 000 so'm" && f["Landed cost"] === "6 665 000 so'm", JSON.stringify(f));
    check("cost: shelf price, price without VAT and the estimated margin", f["Shelf price"] === money(full.price_uzs) + " so'm" && f["Price without VAT (12%)"] === money(net) + " so'm"
      && f["Estimated margin"].startsWith(money(net - 6665000) + " so'm") && /%/.test(f["Estimated margin"]), JSON.stringify(f));
    check("cost: says the cost is estimated", (await page.$eval("#pc-cost-quality", (n) => n.textContent.trim())) === "Estimated");
    check("tabs: each block is asked for once", calls("origin") === 1 && calls("cost") === 1, calls("origin") + "/" + calls("cost"));
    await page.click("#pc-tab-overview");
    check("tabs: back on Overview the history is there again", !!(await page.$("#pc-history")) && !(await page.$("#pc-origin")));
    // a piece with a Colibri record only
    await openId(page, part.piece_id);
    check("tabs: another piece opens on Overview", (await tabs())[0] === "Overview*");
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-origin .pc-fact");
    f = await facts("#pc-origin");
    check("origin: nothing recorded reads TBD throughout", Object.values(f).every((v) => v === "TBD") && Object.keys(f).length >= 9, JSON.stringify(f));
    check("origin: no codes reads TBD", norm(await page.textContent("#pc-codes")) === "TBD");
    f = await facts("#pc-cost");
    check("cost: unknown cost is TBD, margin too; the shelf price is still shown", f["Landed cost"] === "TBD" && f["Estimated margin"] === "TBD" && f["Invoice price"] === "TBD"
      && (await page.$eval("#pc-cost-quality", (n) => n.textContent.trim())) === "TBD", JSON.stringify(f));
    // a piece with no Colibri record
    await openId(page, bare.piece_id);
    await page.click("#pc-tab-colibri");
    await page.waitForSelector("#pc-colibri-none");
    check("colibri: no record says so and shows no columns", /No Colibri record/.test(await page.textContent("#pc-colibri-none")) && !(await page.$("#pc-colibri .pc-fact")));
    // Russian
    await page.evaluate(() => setLang("ru"));
    check("ru: tab names", (await tabs()).join() === "Обзор,Формат Colibri*,Происхождение и себестоимость", (await tabs()).join());
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-cost .pc-fact");
    f = await facts("#pc-origin");
    check("ru: origin labels and TBD", "Поставщик" in f && "Дата прихода" in f && "Код ТН ВЭД" in f && f["Поставщик"] === "TBD", Object.keys(f).join());
    f = await facts("#pc-cost");
    check("ru: cost labels", "Себестоимость с расходами" in f && "Оценочная маржа" in f && "Цена на полке" in f, Object.keys(f).join());
    await page.evaluate(() => setLang("en"));
    check("enrichment: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the cost right: no cost block, and cost is never asked for
    for (const pass of ["look", "nocrm"]) {
      const t = await setup(browser, { width: 1024, height: 768 }, { pass });
      await settled(t.page);
      await openId(t.page, full.piece_id);
      await t.page.click("#pc-tab-origin");
      await t.page.waitForSelector("#pc-origin .pc-fact");
      check("cost: hidden without the cost right (" + pass + ")", !(await t.page.$("#pc-cost")) && !/Landed|margin|6 665 000/i.test(await t.page.textContent("#piece-page"))
        && (await t.page.$eval("#pc-tab-origin", (n) => n.textContent.trim())) === "Origin");
      await t.page.click("#pc-tab-colibri");
      await t.page.waitForSelector("#pc-colibri .pc-fact");
      const ck = await t.page.$$eval("#pc-colibri .pc-fact dt", (ns) => ns.map((n) => n.textContent.trim()));
      check("colibri: purchase-price columns are not shown without the cost right (" + pass + ")", !ck.some((k) => /инвойса|Инв\. цена|Коэф|Цена в СФ/.test(k)) && ck.includes("Рек. цена, долл") && ck.includes("Штрих Код")
        && !/983\.15|875|2\.31/.test(await t.page.textContent("#pc-colibri")), ck.join());
      check("cost: never requested without the cost right (" + pass + ")", calls("cost") === 0 && calls("origin") === 1);
      const og = mock.handle({ action: "origin", token: mock.signIn(pass).token, piece_id: full.piece_id })[1];
      check("colibri: nor sent by the API (" + pass + ")", !("Инв. цена, долл" in og.colibri.data) && !("Коэф-т 1" in og.colibri.data) && "Цена продажи, долл" in og.colibri.data);
      await t.ctx.close();
    }
    // the mock refuses cost to a login without the right, as the API does
    const tk = mock.signIn("look").token;
    const refused = mock.handle({ action: "cost", token: tk, piece_id: full.piece_id });
    check("cost: the API refuses cost without the right", refused[0] === 403 && /cannot see cost/.test(refused[1].error), JSON.stringify(refused));
    // a failed load shows a notice with a way to try again
    const t = await setup(browser, { width: 1024, height: 768 });
    await settled(t.page);
    await openId(t.page, full.piece_id);
    mock.failNext = "origin";
    await t.page.click("#pc-tab-colibri");
    await t.page.waitForSelector("#pc-more-err");
    check("load failure: a notice, no columns", !(await t.page.$("#pc-colibri .pc-fact")) && /Could not load/.test(await t.page.textContent("#pc-more-err")));
    await t.page.click("#pc-more-retry");
    await t.page.waitForSelector("#pc-colibri .pc-fact");
    check("load failure: Try again loads it", !(await t.page.$("#pc-more-err")));
    await t.ctx.close();
  });

  await run("import guide: what to fill and how", async () => {
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await settled(page);
    await page.click("#tab-import");
    await page.waitForSelector("#imp-guide");
    check("guide: open before any file is chosen", await page.$eval("#imp-guide", (d) => d.open === true));
    const steps = await page.$$eval("#imp-guide-steps > li", (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    const guideRules = norm(await page.textContent("#imp-guide-rules"));
    const rules0 = guideRules;
    check("guide: says what is read from Colibri's own columns, with their letters",
      /Цена продажи, долл \(S\) sets the shelf price/.test(guideRules) && /× 12 500/.test(guideRules) && /Код цвета \(J\) or Наименование цвета \(I\) picks the colour/.test(guideRules)
      && /Размер \(K\) and Штрих Код \(T\) are taken when a piece is created/.test(guideRules), guideRules.slice(-420));
    check("guide: five numbered steps", steps.length === 5, String(steps.length));
    check("guide: the three required cells are named by their headings", /Бренд/.test(steps[1]) && /Артикул/.test(steps[1]) && /Серийный номер/.test(steps[1]), steps[1]);
    check("guide: says which rows add a piece to Stock and which wait for Colibri", /Colibri/.test(steps[3]) && /adds it to Stock when its design is already in the Catalogue/.test(steps[3]) && /waits/.test(steps[3]), steps[3]);
    const cols = await page.$$eval("#imp-guide-cols tbody tr", (rs) => rs.map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, " ").trim())));
    const ours = await page.evaluate(() => UPLOAD_OURS.map((c) => c[0]));
    check("guide: one row for each of our 24 columns, in file order, with its letter", cols.length === 24 && cols.map((c) => c[1]).join("|") === ours.join("|")
      && cols[0][0] === "AL" && cols[18][0] === "BD" && cols[19][1] === "Статус" && cols[23][0] === "BI", cols.map((c) => c[0] + " " + c[1]).join("|"));
    check("guide: says what a status means, that a row without a serial needs its shipment, and that a new design needs a category",
      /В пути/.test(rules0) && /Поставка/.test(rules0) && /serial/i.test(rules0) && /Категория/.test(rules0) && /created/.test(rules0), rules0);
    check("guide: every column says what to write and gives an example", cols.every((c) => c.length === 4 && c[2].length > 8 && c[3].length > 0), JSON.stringify(cols.find((c) => !(c.length === 4 && c[2].length > 8 && c[3].length > 0))));
    check("guide: the formats the server checks are stated", /10 digits/.test(cols[0][2]) && /17 digits/.test(cols[1][2]) && /date/i.test(cols[5][2]) && /date/i.test(cols[7][2]));
    const rules = norm(await page.textContent("#imp-guide-rules"));
    check("guide: the rules: TBD, never overwrites, one error stops the file", /TBD/.test(rules) && /never overwrit/i.test(rules) && /nothing is loaded/i.test(rules), rules);
    check("guide 768: no sideways scroll", await noHScroll(page));
    await shot(page, "g01-import-guide");
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-rows");
    check("guide: folded away once a file is previewed, still there to open", await page.$eval("#imp-guide", (d) => d.open === false));
    await page.click("#imp-guide > summary");
    check("guide: opens again on a click, and the preview stays", await page.evaluate(() => document.querySelector("#imp-guide").open && !!document.querySelector("#imp-rows")));
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Как заполнить/.test(document.querySelector("#imp-guide > summary").textContent));
    const ru = await page.$$eval("#imp-guide-cols tbody tr", (rs) => rs.map((r) => r.cells[2].textContent.trim()));
    check("guide RU: the steps and every column note are in Russian", ru.length === 24 && ru.every((t) => /[а-яё]/i.test(t)) && /Скачайте/.test(await page.textContent("#imp-guide-steps")), ru.find((t) => !/[а-яё]/i.test(t)));
    check("guide: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("import: upload file with preview", async () => {
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await settled(page);
    const tabs = () => page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim()));
    check("import: a tab for a login that can change stock", (await tabs()).join() === "Pieces,Review (5),Colibri (5),Import", (await tabs()).join());
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    check("import: says what the file is; nothing previewed yet", /A–AK/.test(await page.textContent("#imp-help")) && !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")));
    // the template: Colibri's 37 headings in order, then ours; and the page reads its own file back
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#imp-template")]);
    const tpl = path.join(require("os").tmpdir(), "stock-template-" + process.pid + ".xlsx");
    await dl.saveAs(tpl);
    check("template: file name", dl.suggestedFilename() === "Delardi_upload_template_v1.xlsx", dl.suggestedFilename());
    const head = await page.evaluate(async (b64) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return (await kitXlsxRead(u.buffer))[0]; }, fs.readFileSync(tpl).toString("base64"));
    check("template: 37 Colibri headings then 24 of ours", head.length === 61 && head[0] === "Бренд" && head[3] === "Серийный номер" && head[19] === "Штрих Код" && head[36] === "Путь для сайта"
      && head[37] === "Код ТН ВЭД" && head[38] === "ИКПУ" && head[44] === "Дата прихода" && head[55] === "Магазин", head.length + " " + head.slice(35, 40).join("|"));
    check("template: Статус, Поставка, Дата отгрузки, Название модели, Коллекция after the existing ones", head.slice(56).join("|") === "Статус|Поставка|Дата отгрузки|Название модели|Коллекция", head.slice(56).join("|"));
    const z = require("child_process").spawnSync("python3", ["-m", "zipfile", "-t", tpl], { encoding: "utf8" });
    check("template: a valid workbook archive", z.status === 0, (z.stderr || z.stdout || "").trim());
    // a good file
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-rows");
    const sent = mock.calls.filter((c) => c.action === "import").pop();
    check("preview: asked as a preview, with the file name", sent.apply === false && sent.file_name === "upload_ok.xlsx" && sent.rows.length === 3, JSON.stringify({ a: sent.apply, n: sent.rows.length }));
    const r0 = sent.rows[0];
    check("read: row numbers are the sheet's; the empty row is skipped", sent.rows.map((r) => r.row).join() === "2,4,5");
    check("read: Colibri cells by heading, numbers as numbers, zero kept, blanks left out", r0.colibri["Бренд"] === "Zz Atelier" && r0.colibri["Цена оригинального инвойса"] === 875.5
      && r0.colibri["Коэф-т 1"] === 2.31 && r0.colibri["НДС"] === 0 && !("Состав" in r0.colibri) && Object.keys(r0.colibri).length === 9, JSON.stringify(r0.colibri));
    check("read: our columns by key; a date cell and a typed 14.10.2026 both become 2026-10-14; TBD passes through", r0.extra.hs_code === "7113190000" && r0.extra.ikpu === "TBD"
      && r0.extra.invoice_date === "2026-10-01" && r0.extra.arrival_date === "2026-10-14" && r0.extra.metal_purity === "750" && r0.extra.name_uz === "Uzuk"
      && sent.rows[2].extra.arrival_date === "2026-10-14" && !("store" in r0.extra), JSON.stringify(r0.extra));
    const cards = () => page.$$eval("#imp-summary .imp-card", (ns) => ns.map((n) => n.querySelector(".lbl").textContent.trim() + "=" + n.querySelector(".tc-n").textContent.trim()).join());
    check("preview: the four counts", (await cards()) === "Will update=2,No change=0,Waiting for the piece=1,Errors=0", await cards());
    const rows = () => page.$$eval("#imp-rows tbody tr", (ns) => ns.map((n) => ({ cls: n.className, cells: [...n.children].slice(0, 4).map((c) => c.textContent.trim()), tag: n.querySelector(".tag").textContent.trim(),
      msgs: [...n.querySelectorAll(".imp-msg")].map((m) => m.textContent.trim()) })));
    let rs = await rows();
    check("preview: one line per row with its sheet row, serial, brand and reference", rs.length === 3 && rs[0].cells.join("|") === "2|ZZ.00.10001|Zz Atelier|ZZ-AT-0100" && rs[2].cells[0] === "5", JSON.stringify(rs[0].cells));
    check("preview: what an update changes, in words", rs[0].tag === "Will update" && rs[0].msgs[0] === "9 Colibri fields · arrival document: new · brand barcode · HS code · item details", rs[0].msgs.join(" / "));
    check("preview: a value that differs from the one on file is reported, not overwritten", rs[1].msgs.some((m) => m === "Supplier differs from the arrival document on file (Older Supplier); kept."), rs[1].msgs.join(" / "));
    check("preview: a serial not in stock waits", rs[2].tag === "Waiting for the piece" && /kept and applied when the piece arrives from Colibri/.test(rs[2].msgs[0]));
    check("preview: the button says how many rows load", (await page.textContent("#imp-apply")).trim() === "Load 3 rows");
    // a row's serial opens the piece
    await page.click("#imp-rows tbody tr:first-child .linklike");
    await page.waitForSelector("#pc-title");
    const impId = mock.pieces.find((x) => x.serial === "ZZ.00.10001").piece_id;
    check("preview: the serial opens the piece's page", /ZZ\.00\.10001/.test(await page.textContent("#piece-page")) && await page.evaluate((i) => location.hash === "#/piece/" + i, impId));
    await back(page);
    check("preview: Back comes back to the import as it was, the serial focused", await page.evaluate((i) => location.hash === "#/import" && document.querySelectorAll("#imp-rows tbody tr").length === 3
      && document.activeElement === document.querySelector('#imp-rows [data-piece="' + i + '"]'), impId));
    // Russian
    await page.evaluate(() => setLang("ru"));
    await page.waitForSelector("#imp-rows");
    rs = await rows();
    check("ru: tab, counts, result words", (await tabs())[3] === "Импорт" && /Будет обновлено=2/.test(await cards()) && rs[0].tag === "Будет обновлено" && /полей Colibri: 9/.test(rs[0].msgs[0])
      && (await page.textContent("#imp-apply")).trim() === "Загрузить строк: 3", rs[0].msgs[0]);
    await page.evaluate(() => setLang("en"));
    // load
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-done");
    const ap = mock.calls.filter((c) => c.action === "import").pop();
    check("load: the same rows are sent with apply", ap.apply === true && ap.rows.length === 3 && ap.file_name === "upload_ok.xlsx");
    check("load: says what happened; the preview is gone", (await page.textContent("#imp-done")).trim() === "Loaded: 2 updated, 1 waiting for their pieces." && !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")));
    await page.waitForSelector("#imp-waiting-rows tbody tr");
    check("load: the waiting rows are announced with a way to check", /Rows from earlier files waiting for their pieces: 1/.test(await page.textContent("#imp-waiting")) && !!(await page.$("#imp-check")));
    // the waiting rows are listed: which piece, from which file, loaded by whom
    const wait = await page.$$eval("#imp-waiting-rows tbody tr", (rs) => rs.map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, " ").trim())));
    const pend = ap.rows.find((r) => !mock.pieces.some((q) => q.serial.toUpperCase() === String(r.colibri["Серийный номер"]).toUpperCase()));
    check("waiting: one row with brand, serial, reference, file and who loaded it", wait.length === 1 && wait[0][0] === pend.colibri["Бренд"] && wait[0][1] === pend.colibri["Серийный номер"]
      && wait[0][2] === pend.colibri["Артикул"] && wait[0][3] === "upload_ok.xlsx" && /Stock Manager/.test(wait[0][4]) && wait[0][5] === "Remove", JSON.stringify(wait));
    // Check now when nothing has arrived says so, instead of "applied to 0"
    await page.click("#imp-check");
    await page.waitForFunction(() => /Checked/.test((document.querySelector("#imp-done") || {}).textContent || ""));
    check("waiting: Check now with nothing arrived says none is in stock yet", (await page.textContent("#imp-done")).trim() === "Checked: none of the waiting pieces is in stock yet." && (await page.$$("#imp-waiting-rows tbody tr")).length === 1);
    // a row loaded by mistake can be removed
    await page.click("#imp-waiting-rows .imp-remove");
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("waiting: Remove asks first and names the piece", (await page.textContent(CF)).includes(String(pend.colibri["Серийный номер"])));
    const wi = await cfInfo(page);
    check("waiting: the kit's confirm, Remove on a primary button as before, Cancel focused", /^Remove the waiting row for /.test(wi.title) && wi.ok === "Remove" && wi.primary && wi.focus &&
      /will not be applied when the piece arrives\. Nothing in stock changes\./.test(wi.text), JSON.stringify(wi));
    await no(page);
    check("waiting: Cancel removes nothing", mock.calls.filter((c) => c.action === "import_remove").length === 0 && (await page.$$("#imp-waiting-rows tbody tr")).length === 1);
    await page.click("#imp-waiting-rows .imp-remove");
    await page.waitForSelector(CF + " [data-kit-ok]");
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#imp-waiting"));
    const rm = mock.calls.filter((c) => c.action === "import_remove").pop();
    check("waiting: Remove sends the row's keys and the block goes", rm && typeof rm.brand_key === "string" && rm.serial_key === String(pend.colibri["Серийный номер"]).toUpperCase()
      && /Removed/.test(await page.textContent("#imp-done")), JSON.stringify(rm));
    // put it back for the checks below
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-waiting-rows tbody tr");
    // the same file again: nothing to load
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-rows");
    check("again: already on file, and no Load button", (await cards()) === "Will update=0,No change=2,Waiting for the piece=1,Errors=0" && (await page.textContent("#imp-apply")).trim() === "Load 1 rows");
    // a file with errors cannot be loaded
    await page.setInputFiles("#imp-file", FX("upload_errors.xlsx"));
    await page.waitForSelector("#imp-blocked");
    rs = await rows();
    check("errors: counted, and no Load button", /Errors=5/.test(await cards()) && !(await page.$("#imp-apply")) && /Nothing is loaded while a row is in error/.test(await page.textContent("#imp-blocked")), await cards());
    check("errors: a serial twice in the file (case and brand spelling ignored)", rs[0].msgs.join() === "This serial number is in the file more than once." && rs[1].msgs.join() === rs[0].msgs.join());
    check("errors: a serial that is already on another reference", rs[2].msgs.join() === "This serial number is already on a piece with another reference (ZZ-AT-0100).", rs[2].msgs.join());
    check("errors: HS code and date formats", rs[3].msgs.join("|") === "HS code must be 10 digits.|Arrival date: not a date. Write it as 14.10.2026.", rs[3].msgs.join("|"));
    check("errors: a row without brand, serial or reference", rs[4].msgs.join("|") === "No brand.|No serial number.|No reference." && rs[4].cells.slice(1).join() === "—,—,—", rs[4].msgs.join("|"));
    check("errors: the rows are marked", rs.every((r) => r.tag === "Error" && /imp-error/.test(r.cls)));
    // wrong files
    await page.setInputFiles("#imp-file", FX("upload_wrong_headings.xlsx"));
    await page.waitForSelector("#imp-err");
    check("wrong headings: names the missing Colibri headings, asks the server nothing", (await page.textContent("#imp-err")).trim() === "These Colibri headings are missing: Артикул, Серийный номер" && !(await page.$("#imp-rows")));
    const before = mock.calls.filter((c) => c.action === "import").length;
    await page.setInputFiles("#imp-file", FX("not_a_workbook.xlsx"));
    await page.waitForFunction(() => /must be an \.xlsx/.test((document.querySelector("#imp-err") || {}).textContent || ""));
    check("not a workbook: says so", mock.calls.filter((c) => c.action === "import").length === before);
    // a server failure on load keeps the preview
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    mock.failNext = "import";
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-err");
    check("load failure: the error shows and the preview stays for another try", !!(await page.$("#imp-rows")) && !!(await page.$("#imp-apply")) && !(await page.$("#imp-done")));
    // Codex on #18: an answer for an earlier file never replaces the current one
    mock.delay.import = 900;
    await page.setInputFiles("#imp-file", FX("upload_errors.xlsx"));
    await page.waitForFunction(() => /Checking/.test((document.querySelector("#imp-busy") || {}).textContent || ""));
    await page.waitForTimeout(150);                 // the first file's request is out and held
    mock.delay.import = 0;
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.waitForTimeout(1200);
    check("stale answer: the later file's preview stays", (await page.textContent("#imp-file-name")).trim() === "File: upload_ok.xlsx" && !(await page.$("#imp-blocked")) && /Errors=0/.test(await cards()), await cards());
    delete mock.delay.import;
    // Codex on #18: a lock clears the file and its preview
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("lock: nothing of the file is left behind the card", !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")));
    await login(page, "demo");
    await page.waitForSelector("#imp-template");
    check("lock: the next person finds no file, no preview and no Load", !(await page.$("#imp-rows")) && !(await page.$("#imp-apply")) && !(await page.$("#imp-file-name")));
    // the piece page shows what the file said about the item
    await openId(page, mock.pieces[0].piece_id);
    await page.click("#pc-tab-origin");
    await page.waitForSelector("#pc-details .pc-fact");
    const det = await page.$$eval("#pc-details .pc-fact", (ns) => ns.map((n) => n.querySelector("dt").textContent.trim() + "=" + n.querySelector("dd").textContent.trim()).join());
    check("piece: item details from the upload file", det === "Category=Ring,Metal=White gold,Metal purity=750,Name (Uzbek)=Uzuk", det);
    check("import: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the manage right: no tab, no screen, and the API refuses
    const t = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(t.page);
    check("rights: no Import tab without the manage right", !(await t.page.$("#tab-import")));
    await t.page.evaluate(() => { location.hash = "#/import"; });
    await t.page.waitForTimeout(300);
    check("rights: the address alone opens the list, not the import", !(await t.page.$("#screen-import")) && !!(await t.page.$("#rows")));
    const tk = mock.signIn("look").token;
    const refused = mock.handle({ action: "import", token: tk, rows: [{ row: 2, colibri: {}, extra: {} }], apply: true });
    check("rights: the API refuses an import without the manage right", refused[0] === 403, JSON.stringify(refused));
    await t.ctx.close();
  });

  await run("piece page: rights and hold block", async () => {
    // view only: no buttons
    let t = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(t.page);
    await openId(t.page, pieceOf("in_stock").piece_id);
    check("rights: without manage there are no change buttons", (await actionLabels(t.page)).length === 0);
    const rsv = pieceOf("reserved", (p) => p.hold_client_id === "DLD-9001");
    await openId(t.page, rsv.piece_id);
    const hold = norm(await t.page.textContent("#pc-hold"));
    check("hold: without crm the client reference is shown", hold.includes("DLD-9001") && !hold.includes("Соколова") && /1 Dec 2026/.test(hold), hold);
    await openId(t.page, pieceOf("sold").piece_id);
    const bx = norm(await t.page.textContent("#pc-buyers"));
    check("buyers: without crm only the count, no names", /Sold 7 times/.test(bx) && !/Zz Test Client One/.test(bx) && !(await t.page.$("#pc-buyer-list")), bx);
    await t.ctx.close();
    // manage, no crm: buttons yes, reference
    t = await setup(browser, { width: 1024, height: 768 }, { pass: "nocrm" });
    await settled(t.page);
    await openId(t.page, rsv.piece_id);
    check("hold: manage without crm still shows the reference", norm(await t.page.textContent("#pc-hold")).includes("DLD-9001") && (await actionLabels(t.page)).length === 1);
    await t.ctx.close();
    // manage + crm
    t = await setup(browser, { width: 1024, height: 768 });
    await settled(t.page);
    await openId(t.page, rsv.piece_id);
    const h2 = norm(await t.page.textContent("#pc-hold"));
    check("hold: with crm the client name is shown", h2.includes("Zz Соколова Мария Андреевна") && /1 Dec 2026/.test(h2), h2);
    check("rights: a reserved piece offers Back in stock only", (await actionLabels(t.page)).join() === "Back in stock", (await actionLabels(t.page)).join());
    await openId(t.page, pieceOf("in_stock").piece_id);
    check("rights: an in-stock piece offers Reserve / Book out / Damaged", (await actionLabels(t.page)).join() === "Reserve,Book out,Damaged", (await actionLabels(t.page)).join());
    await openId(t.page, pieceOf("in_transit").piece_id);
    check("rights: an in-transit piece offers no change", (await actionLabels(t.page)).length === 0);
    await openId(t.page, pieceOf("damaged").piece_id);
    check("hold: a damaged piece shows its note", /Clasp bent/.test(norm(await t.page.textContent("#pc-hold"))) && (await actionLabels(t.page)).join() === "Back in stock");
    const bo = pieceOf("booked_out");
    await openId(t.page, bo.piece_id);
    check("hold: a booked-out piece shows client, note", /On approval at the client's home/.test(norm(await t.page.textContent("#pc-hold"))));
    await t.ctx.close();
  });

  await run("piece page: state changes", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const piece = mock.pieces.filter((p) => p.state === "in_stock" && onPage1(p))[0];
    const cardN = async (s) => { const n = await page.$(`#totals .tot[data-state="${s}"] .t-n`); return n ? Number((await n.textContent()).match(/\d+/)[0]) : 0; };
    const before = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved"), booked_out: await cardN("booked_out") };
    await openId(page, piece.piece_id);
    // Book out with an empty note is refused on the page
    await page.click('#pc-actions button[data-act="booked_out"]');
    await page.waitForSelector("#pc-form");
    const n0 = setCalls().length;
    await page.click("#pf-submit");
    check("book out: an empty note is refused on the page", /Write who has it and why\./.test(await page.textContent("#pf-err")) &&
      !(await page.$(CF)) && setCalls().length === n0);
    check("book out: the note field is marked invalid", await page.$eval("#pf-note", (n) => n.getAttribute("aria-invalid")) === "true");
    await page.click("#pf-cancel");
    check("form: Cancel closes the form, the page stays", !(await page.$("#pc-form")) && !!(await page.$("#piece-page")));
    // Damaged: empty note refused
    await page.click('#pc-actions button[data-act="damaged"]');
    await page.click("#pf-submit");
    check("damaged: an empty note is refused on the page", /Write what is wrong\./.test(await page.textContent("#pf-err")) && setCalls().length === n0);
    await page.click("#pf-cancel");
    // Reserve with a client and an until date
    await page.click('#pc-actions button[data-act="reserved"]');
    check("reserve: the form has client, until and note, all optional", (await page.$("#pf-client")) && (await page.$("#pf-until")) && (await page.$("#pf-note")) &&
      await page.$eval("#pf-client", (n) => n.maxLength === 20 && !n.required));
    await page.fill("#pf-client", "DLD-9001");
    await page.fill("#pf-until", "2026-12-24");
    await page.click("#pf-submit");
    const ri = await cfInfo(page);
    check("reserve: the kit's confirm, Reserve on a primary button, Cancel focused, client and until as lines", ri.n === 1 && ri.ok === "Reserve" && ri.primary && !ri.danger && ri.cancel === "Cancel" && ri.focus &&
      ri.text.includes("Client: DLD-9001") && ri.text.includes("Until: 24 Dec 2026"), JSON.stringify(ri));
    check("reserve: the list of changes: the serial, the status In stock → Reserved", rowsAre(ri, [["Serial number", "", piece.serial], ["Status", "In stock", "Reserved"]]), JSON.stringify(ri.rows));
    check("reserve: a confirm names the piece", norm(await page.textContent(".kit-confirm .kit-dlg-title")) === "Reserve " + piece.serial + "?", norm(await page.textContent(".kit-confirm .kit-dlg-title")));
    await no(page);
    check("reserve: No in the confirm sends nothing and keeps the form", setCalls().length === n0 && !!(await page.$("#pc-form")));
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-form") && /Reserved/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    const sc = setCalls().pop();
    check("reserve: set_state carries state, client and until", sc.state === "reserved" && sc.client_id === "DLD-9001" && sc.until === "2026-12-24" && sc.piece_id === piece.piece_id, JSON.stringify(sc));
    check("reserve: the page redraws from the answer (client name, until)", /Zz Соколова Мария Андреевна/.test(norm(await page.textContent("#pc-hold"))) &&
      /24 Dec 2026/.test(norm(await page.textContent("#pc-hold"))) && (await actionLabels(page)).join() === "Back in stock");
    check("reserve: the history gained a Reserved event with the actor", /In stock → Reserved/.test(norm(await page.textContent("#pc-history li"))) &&
      /Stock Manager/.test(norm(await page.textContent("#pc-history li"))));
    check("reserve: a toast says so", /Reserved/.test(await page.textContent("#toast")) && await page.$eval("#toast", (t) => t.classList.contains("show")));
    await back(page);
    await settled(page);
    check("reserve: back on the list, the row tag follows", await page.$eval(`#rows tr[data-id="${piece.piece_id}"] .tag`, (n) => n.textContent.trim()) === "Reserved");
    const after = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved") };
    check("reserve: the totals follow (in stock −1, reserved +1)", after.in_stock === before.in_stock - 1 && after.reserved === before.reserved + 1, JSON.stringify([before, after]));
    await openId(page, piece.piece_id);
    // Back in stock
    await page.click('#pc-actions button[data-act="in_stock"]');
    check("back in stock: the form has an optional note only", !(await page.$("#pf-client")) && !!(await page.$("#pf-note")));
    await page.fill("#pf-note", "Client declined");
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    check("back in stock: confirm names the piece", /ZZ\.00\.\d+/.test(norm(await page.textContent(".kit-confirm .kit-dlg-title"))) && norm(await page.textContent(".kit-confirm .kit-dlg-title")).includes(piece.serial));
    await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .tag").textContent) && !document.querySelector("#pc-form"));
    check("back in stock: the page is In stock again, the note went along", setCalls().pop().note === "Client declined" && (await actionLabels(page)).join() === "Reserve,Book out,Damaged");
    // Book out with a note, no client, no date
    await page.click('#pc-actions button[data-act="booked_out"]');
    await page.fill("#pf-note", "Showing to Zz Invented Client Two");
    await page.click("#pf-submit");
    await yes(page);
    await page.waitForFunction(() => /Booked out/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    const bc = setCalls().pop();
    check("book out: client and until are empty, the note is sent", bc.state === "booked_out" && !bc.client_id && !bc.until && bc.note === "Showing to Zz Invented Client Two", JSON.stringify(bc));
    // 409: an unknown client from the database
    await page.click('#pc-actions button[data-act="in_stock"]');
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.fill("#pf-client", "DLD-9999");
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#pf-err") && !document.querySelector("#pf-err").hidden && document.querySelector("#pf-err").textContent);
    check("409: the database sentence is shown in the form, verbatim", norm(await page.textContent("#pf-err")) === "No client with that reference.", norm(await page.textContent("#pf-err")));
    check("409 RU: «Клиента с таким номером нет.»", await page.evaluate(() => RU["No client with that reference."] === "Клиента с таким номером нет."));
    check("409: the piece stays In stock after the refusal", mock.pieces.find((p) => p.piece_id === piece.piece_id).state === "in_stock");
    // a lower-case reference that exists is accepted and stored upper-case
    await page.fill("#pf-client", "dld-9001");
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .tag").textContent) && !document.querySelector("#pc-form"));
    check("lower-case client: accepted, stored upper-case", mock.pieces.find((p) => p.piece_id === piece.piece_id).hold_client_id === "DLD-9001", String(mock.pieces.find((p) => p.piece_id === piece.piece_id).hold_client_id));
    await page.click('#pc-actions button[data-act="in_stock"]');
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .tag").textContent) && !document.querySelector("#pc-form"));
    // 409: the piece was sold meanwhile
    const other = mock.pieces.filter((p) => p.state === "in_stock" && onPage1(p) && p.piece_id !== piece.piece_id)[0];
    await openId(page, other.piece_id);
    await page.click('#pc-actions button[data-act="damaged"]');
    await page.fill("#pf-note", "Scratch on the case");
    mock.sellNow(other.piece_id);
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => /Sold/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("409: the piece is reloaded and shows Sold, no change buttons", (await actionLabels(page)).length === 0 && !(await page.$("#pc-form")));
    check("409: the refusal sentence is on screen in the notice", norm(await page.textContent("#pc-notice")) === "state sold → damaged is not allowed", norm(await page.textContent("#pc-notice")));
    await toList(page);
    await settled(page);
    check("409: the list row follows to Sold", await page.$eval(`#rows tr[data-id="${other.piece_id}"] .tag`, (n) => n.textContent.trim()) === "Sold");
    check("changes: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: 403 on set_state", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const piece = pieceOf("in_stock");
    await openId(page, piece.piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.setRight("demo", "manage", false);               // the right is taken away meanwhile
    await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#pf-err") && document.querySelector("#pf-err").textContent);
    check("403: the sentence is shown in the form", /Your account cannot change stock\./.test(await page.textContent("#pf-err")));
    check("403: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: in flight", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const cardN = async (s) => { const n = await page.$(`#totals .tot[data-state="${s}"] .t-n`); return n ? Number((await n.textContent()).match(/\d+/)[0]) : 0; };
    const waitSent = async (n) => { for (let k = 0; k < 40 && setCalls().length === n; k++) await page.waitForTimeout(50); };
    const pcs = mock.pieces.filter((p) => p.state === "in_stock" && onPage1(p));
    const startReserve = async (piece) => {
      await openId(page, piece.piece_id);
      await page.click('#pc-actions button[data-act="reserved"]');
      mock.delay.set_state = 600;
      const n = setCalls().length;
      await page.click("#pf-submit");
      await page.waitForSelector(CF);
      return n;
    };
    const before = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved") };
    // two quick submits: one confirm, one request
    await openId(page, pcs[0].piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.delay.set_state = 600;
    const n0 = setCalls().length;
    await page.evaluate(() => { const b = document.querySelector("#pf-submit"); b.click(); b.click(); });
    await page.waitForSelector(CF);
    check("submit: a second submit while the confirm is open opens no second confirm", (await page.$$(CF)).length === 1);
    await yes(page);
    await waitSent(n0);
    check("submit: two quick submits send one set_state", setCalls().length === n0 + 1);
    // Back in flight is ignored
    await page.click("#piece-back");
    await page.waitForTimeout(100);
    check("back: the page's Back is ignored while the request is in flight", !!(await page.$("#piece-page #pc-title")) && await page.evaluate((i) => location.hash === "#/piece/" + i, pcs[0].piece_id));
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("in flight: the answer redraws the page and the toast shows", /Reserved/.test(await page.textContent("#toast")));
    await back(page);
    await settled(page);
    check("in flight: back on the list, row and totals follow", await page.$eval(`#rows tr[data-id="${pcs[0].piece_id}"] .tag`, (n) => n.textContent.trim()) === "Reserved" &&
      (await cardN("reserved")) === before.reserved + 1 && (await cardN("in_stock")) === before.in_stock - 1);
    // the page left another way (the browser's Back) while in flight: still toast and refresh
    const b2 = { in_stock: await cardN("in_stock"), reserved: await cardN("reserved") };
    const n1 = await startReserve(pcs[1]);
    await yes(page);
    await waitSent(n1);
    await page.evaluate(() => history.back());
    await page.waitForSelector("#rows");
    await page.evaluate(() => { document.querySelector("#toast").textContent = ""; });
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#toast").textContent));
    await page.waitForFunction(() => !S.listBusy);
    check("closed in flight: the toast shows and the list refreshes", !(await page.$("#piece-page")) &&
      await page.$eval(`#rows tr[data-id="${pcs[1].piece_id}"] .tag`, (n) => n.textContent.trim()) === "Reserved" &&
      (await cardN("reserved")) === b2.reserved + 1 && (await cardN("in_stock")) === b2.in_stock - 1);
    delete mock.delay.set_state;
    check("in flight: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("api timeout", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const lim = (v) => page.evaluate((x) => { window.__API_TIMEOUT_MS = x; return apiLimit(); }, v);
    check("timeout clamp: the override can only shorten the 20 s limit",
      (await lim(400)) === 400 && (await lim(999999)) === 20000 && (await lim(0)) === 20000 && (await lim(-5)) === 20000 && (await lim("abc")) === 20000 && (await lim(undefined)) === 20000 && (await lim(19999)) === 19999);
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 400; });
    mock.delay.facets = 1500;
    let t0 = Date.now();
    let m = await page.evaluate(async () => { try { await api("facets"); return "no error"; } catch (e) { return e.message + "|" + e.status; } });
    check("timeout: a hung request throws the sentence after the limit, not after the answer", m.startsWith("The server did not answer. Try again.") && Date.now() - t0 < 1400, m + " " + (Date.now() - t0));
    await chooseLang(page, "ru");
    m = await page.evaluate(async () => { try { await api("facets"); return "no error"; } catch (e) { return e.message; } });
    check("timeout RU: «Сервер не ответил. Попробуйте ещё раз.»", m === "Сервер не ответил. Попробуйте ещё раз.", m);
    await chooseLang(page, "en");
    mock.delay.facets = 0;
    // a busy panel is released: the error shows, the panel can be closed
    const piece = mock.pieces.find((q) => q.state === "in_stock" && q.price_uzs !== null);
    await page.fill("#f-q", piece.serial);
    await page.waitForFunction((id) => document.querySelector(`#rows tr[data-id="${id}"]`), piece.piece_id);
    await page.click(`#rows tr[data-id="${piece.piece_id}"]`);
    await page.waitForSelector("#piece-page");
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.delay.set_state = 1500;
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    await yes(page);
    await page.waitForFunction(() => /The server did not answer/.test((document.querySelector("#pf-err") || {}).textContent || ""), null, { timeout: 1200 });
    const busyErr = norm(await page.textContent("#pf-err"));
    const submitFree = await page.$eval("#pf-submit", (n) => !n.disabled);
    await page.click("#piece-back");
    await page.waitForFunction(() => !document.querySelector("#piece-page"), null, { timeout: 1500 });
    check("timeout: the page shows the sentence, the form is free again, and Back leaves it", busyErr === "The server did not answer. Try again." && submitFree && !(await page.$("#piece-page")), busyErr + " " + submitFree);
    mock.delay.set_state = 0;
    check("timeout: no script errors", errors.length === 0, errors.join(" | "));
    await page.waitForTimeout(1300);
    await ctx.close();
  });

  await run("piece page: voided sale reason", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await openId(page, mock.pieces[1].piece_id);
    const en = norm(await page.textContent("#pc-history li"));
    check("history: a void reason reads Sale voided — <text> in English", /Sold → In stock/.test(en) && /Sale voided — Wrong size entered/.test(en) && !/void:/i.test(en), en);
    await page.evaluate(() => setLang("ru"));
    const ru = norm(await page.textContent("#pc-history li"));
    check("history: and in Russian", /Продажа аннулирована — Wrong size entered/.test(ru) && !/void/i.test(ru), ru);
    check("void reason: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await openId(page, pieceOf("in_stock").piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.waitForSelector("#pc-form");
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click()).catch(() => page.evaluate(() => lockNow()));
    await handedOver(page);
    check("lock: the piece and its form are gone from the page, the address stays", !(await page.$("#piece-page *")) && !(await page.$("#pc-form")) && !(await page.$(".panel-wrap"))
      && await page.evaluate(() => /^#\/piece\//.test(location.hash)));
    check("lock: #app is inert", await page.evaluate(() => document.querySelector("#app").inert === true && !S.pc));
    // signing in again lands on the list here (the address is put back to it)
    const relog = async () => { await login(page); await page.evaluate(() => { if (location.hash !== "#/pieces") location.hash = "#/pieces"; }); await settled(page); };
    // lock while a confirm is open: it goes as Cancel, nothing is sent
    await relog();
    await openId(page, pieceOf("in_stock").piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    const sentBefore = setCalls().length;
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    await page.evaluate(() => lockNow());
    await handedOver(page);
    await page.waitForTimeout(400);
    check("lock: an open confirm is closed as Cancel and nothing is sent", !(await page.$(CF)) && setCalls().length === sentBefore && await page.evaluate(() => S.locked));
    // a late answer after lock draws nothing
    await relog();
    await page.evaluate((id) => { openPiece(id); lockNow(); }, pieceOf("in_stock").piece_id);
    await page.waitForTimeout(400);
    check("lock: a late piece answer draws nothing", !(await page.$("#pc-title")) && !(await page.$(".panel-wrap")) && await page.evaluate(() => S.locked && document.querySelector("#app").inert));
    // a late set_state answer after lock draws nothing: lock while the request is really in flight
    await relog();
    const pc = pieceOf("in_stock");
    await openId(page, pc.piece_id);
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.delay.set_state = 600;
    const sent = setCalls().length;
    await page.click("#pf-submit");
    await yes(page);
    for (let k = 0; k < 40 && setCalls().length === sent; k++) await page.waitForTimeout(50);
    check("lock: the set_state request was sent", setCalls().length === sent + 1);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(900);
    check("lock: a late set_state answer draws nothing (no page, no toast, no list)", !(await page.$(".panel-wrap")) && !(await page.$(CF)) &&
      !/Reserved/.test(await page.textContent("#toast")) && await page.evaluate(() => S.locked && S.list === null && S.pc === null && document.querySelector("#app").inert));
    delete mock.delay.set_state;
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("lock clears the list, facets and price timers", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const n = listCalls().length;
    // typed and locked in the same task, so the debounces are certainly still pending
    await page.evaluate(() => {
      for (const [id, v] of [["f-min", "20000000"], ["f-q", "ZZ"]]) {
        const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true }));
      }
      lockNow();
    });
    await handedOver(page);
    check("lock: S.list, S.listError and S.facets are cleared", await page.evaluate(() => S.list === null && S.listError === null && S.facets === null));
    await page.waitForTimeout(600);
    check("lock: a pending price or search debounce asks nothing", listCalls().length === n, listCalls().length + " vs " + n);
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: RU and widths", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await chooseLang(page, "ru");
    await settled(page);
    const sp = pieceOf("sold");
    await openId(page, sp.piece_id);
    const facts = norm(await page.textContent("#pc-facts"));
    check("RU: fact labels and prices in сум", /Серийный №/.test(facts) && /Штрихкод/.test(facts) && /Артикул/.test(facts) && facts.includes(money(sp.price_uzs) + " сум"), facts);
    const hist = norm(await page.textContent("#pc-history"));
    check("RU: history in Russian (reason word, state words)", /Первичная загрузка/.test(hist) && /Продано/.test(hist) && /В наличии → Продано/.test(hist), hist);
    check("RU: ticket link and Void tag", /Чек D-0000/.test(norm(await page.textContent("#pc-history li a"))) && /Аннулирован/.test(norm(await page.textContent("#pc-sales"))) &&
      /Учебный/.test(norm(await page.textContent("#pc-sales"))));
    const ins = pieceOf("in_stock");
    await openId(page, ins.piece_id);
    check("RU: the action buttons", (await actionLabels(page)).join() === "Резервировать,Выдать,Повреждено", (await actionLabels(page)).join());
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.fill("#pf-client", "DLD-9001");
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    check("RU: the confirm", norm(await page.textContent(".kit-confirm .kit-dlg-title")) === "Резервировать " + ins.serial + "?", norm(await page.textContent(".kit-confirm .kit-dlg-title")));
    const rui = await cfInfo(page);
    check("RU: the confirm's verb, Отмена and the list of changes in Russian", rui.ok === "Резервировать" && rui.cancel === "Отмена" &&
      rowsAre(rui, [["Серийный номер", "", ins.serial], ["Статус", "В наличии", "Резерв"]]), JSON.stringify(rui));
    await no(page);
    await page.click("#pf-cancel");
    await page.click('#pc-actions button[data-act="booked_out"]');
    await page.click("#pf-submit");
    check("RU: the empty-note refusal", /Напишите, у кого изделие и зачем\./.test(await page.textContent("#pf-err")));
    await page.evaluate(() => setLang("en"));
    await page.waitForFunction(() => document.documentElement.lang === "en");
    check("lang: switching with the page open redraws it in English", /Serial/.test(norm(await page.textContent("#pc-facts"))));
    check("RU: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const vp of [{ width: 768, height: 1024 }, { width: 500, height: 800 }]) {
    await run("piece page widths " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp);
      await settled(page);
      await chooseLang(page, "ru");
      await settled(page);
      const sp = pieceOf("sold");
      await openId(page, sp.piece_id);
      const w = await pageFits(page);
      check(`piece page ${vp.width}: the full width of the screen`, w.fits, JSON.stringify(w));
      const pageOk = () => noHScroll(page);
      check(`piece page ${vp.width}: no sideways scroll`, (await pageOk()) && await page.$eval("#piece-page", (n) => n.scrollWidth <= n.clientWidth + 1));
      const long = pieceOf("in_stock", (p) => p.model_name === mock.LONG_NAME);
      if (long) {
        await openId(page, long.piece_id);
        check(`piece page ${vp.width}: the 60-character model name does not scroll sideways`, await page.$eval("#piece-page", (n) => n.scrollWidth <= n.clientWidth + 1));
      }
      await openId(page, pieceOf("in_stock").piece_id);
      await page.click('#pc-actions button[data-act="reserved"]');
      const small = await page.evaluate(() => [...document.querySelectorAll("#piece-page button, #piece-page input, #piece-page textarea")]
        .filter((n) => { const r = n.getBoundingClientRect(); return r.width && r.height < 43.5; }).map((n) => n.id || n.className));
      check(`piece page ${vp.width}: controls are 44 px targets`, small.length === 0, small.join());
      check(`piece page ${vp.width}: no sideways scroll with the form open`, (await pageOk()) && await page.$eval("#piece-page", (n) => n.scrollWidth <= n.clientWidth + 1));
      check(`piece page ${vp.width}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // ------------------------------------------------- the piece page (Wave 3 slice 3)
  await run("piece page: address, Back, refresh, focus", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const focusedPiece = () => page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-piece"));
    // a filter and a scroll on the list
    const h0 = await page.evaluate(() => location.hash);    // the list's address ("" or #/pieces)
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.filters.brand === "Zz Jeweller" && !S.listBusy);
    const n = await rowCount(page);
    const pick = Math.min(12, n);
    const pid = await page.$eval(`#rows tr.prow:nth-child(${pick})`, (r) => r.getAttribute("data-piece"));
    await page.$eval(`#rows tr.prow:nth-child(${pick})`, (r) => r.scrollIntoView({ block: "center" }));
    const y0 = await page.evaluate(() => Math.round(window.scrollY));
    check("setup: the list is scrolled", y0 > 100 && n >= 12, y0 + " / " + n);
    await page.click(`#rows tr.prow:nth-child(${pick}) td.brand`);
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, pid);
    check("open: the address is #/piece/<id>", await page.evaluate((i) => location.hash === "#/piece/" + encodeURIComponent(i), pid));
    check("open: the page starts at the top, its heading focused", await page.evaluate(() => window.scrollY === 0 && document.activeElement === document.querySelector("#pc-title")));
    const bb = await page.$eval("#piece-back", (b) => ({ t: b.textContent.trim(), h: b.getBoundingClientRect().height, top: b.getBoundingClientRect().top }));
    check("page: a Back button at the top, 44 px", bb.t === "←Back" && bb.h >= 44 && bb.top < 200, JSON.stringify(bb));
    check("page: no tab is marked current on a piece's page", !(await page.$(".kit-tabs .kit-tab[aria-current=page]")));
    // Back (the button): the list as it was
    await back(page);
    await settled(page);
    const st = await page.evaluate(() => ({ hash: location.hash, brand: S.filters.brand, sel: document.querySelector("#f-brand").value, y: Math.round(window.scrollY) }));
    check("back: the list with its filter", st.hash === h0 && st.brand === "Zz Jeweller" && st.sel === "Zz Jeweller", JSON.stringify(st));
    check("back: the list's scroll is back", Math.abs(st.y - y0) <= 2, st.y + " vs " + y0);
    check("back: the row that was opened has the focus, also after the list's reload", (await focusedPiece()) === pid, await focusedPiece());
    // the browser's Back does the same
    await page.keyboard.press("Enter");
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, pid);
    await page.goBack();
    await page.waitForSelector("#rows tr.prow");
    await settled(page);
    const st2 = await page.evaluate(() => ({ hash: location.hash, brand: S.filters.brand, y: Math.round(window.scrollY) }));
    check("browser back: the list with its filter and scroll", st2.hash === h0 && st2.brand === "Zz Jeweller" && Math.abs(st2.y - y0) <= 2, JSON.stringify(st2) + " " + y0);
    check("browser back: the row has the focus", (await focusedPiece()) === pid, await focusedPiece());
    // Forward comes back to the page
    await page.goForward();
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, pid);
    check("browser forward: the piece's page again", await page.evaluate((i) => location.hash === "#/piece/" + i, pid));
    // a refresh opens the same piece; Back then goes to the list
    await page.reload();
    await page.waitForFunction((i) => typeof S !== "undefined" && S.pc && S.pc.d && S.pc.id === i && document.querySelector("#pc-title"), pid);
    check("refresh: the same piece's page", await page.evaluate((i) => location.hash === "#/piece/" + i && !document.querySelector("#rows"), pid));
    await back(page);
    await settled(page);
    check("refresh, then Back: the list (#/pieces)", await page.evaluate(() => location.hash === "#/pieces") && (await rowCount(page)) > 0);
    // an unknown piece, and an address that is no piece at all
    const missing = "00000000-0000-4000-8000-999999999999";
    await page.evaluate((m) => { location.hash = "#/piece/" + m; }, missing);
    // #pc-heading is there while the answer is on its way too ("Piece", "Loading…"): the answer itself is waited for
    await page.waitForFunction((m) => S.pc && S.pc.id === m && S.pc.missing && document.querySelector("#pc-heading"), missing);
    check("unknown: «This piece was not found.» with Back, nothing else", norm(await page.textContent("#pc-heading")) === "This piece was not found." && !!(await page.$("#piece-back"))
      && !(await page.$("#pc-facts")) && !(await page.$("#pc-editor-switch")) && !(await page.$("#piece-page [role=alert]")));
    check("unknown: the heading has the focus", await page.evaluate(() => document.activeElement === document.querySelector("#pc-heading")));
    const pc0 = mock.calls.filter((c) => c.action === "piece").length;
    await page.evaluate(() => { location.hash = "#/piece/zz1"; });
    await page.waitForFunction(() => S.pc && S.pc.id === "zz1" && document.querySelector("#pc-heading"));
    check("not a piece reference: not found, and nothing is asked", norm(await page.textContent("#pc-heading")) === "This piece was not found." && mock.calls.filter((c) => c.action === "piece").length === pc0);
    await chooseLang(page, "ru");
    check("unknown RU: «Изделие не найдено.», «Назад»", norm(await page.textContent("#pc-heading")) === "Изделие не найдено." && norm(await page.textContent("#piece-back")) === "←Назад");
    await back(page);
    check("unknown, Back: the screen before (here the unknown piece's page)", await page.evaluate((m) => location.hash === "#/piece/" + m || location.hash === "#/pieces", missing));
    await chooseLang(page, "en");
    check("piece page: the new strings have their Russian pairs", await page.evaluate(() => RU["Back"] === "Назад" && RU["This piece was not found."] === "Изделие не найдено."));
    check("piece page: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: a link, Colibri and the layouts", async () => {
    const sp = pieceOf("sold");
    // opened from a sent link: the piece, and Back goes to the list
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/piece/" + sp.piece_id });
    await page.waitForFunction((i) => typeof S !== "undefined" && S.pc && S.pc.d && S.pc.id === i, sp.piece_id);
    check("link: #/piece/<id> opens that piece", norm(await page.textContent("#pc-title")) === sp.brand + " · " + sp.model_name);
    // 1280: two columns, the history to the right of the facts
    const cols = async () => page.evaluate(() => { const m = document.querySelector(".pc-main").getBoundingClientRect(), s = document.querySelector(".pc-side").getBoundingClientRect();
      return { side: s.left > m.right - 1 && Math.abs(s.top - m.top) < 2, below: s.top >= m.bottom - 1, m: Math.round(m.width), s: Math.round(s.width) }; });
    let c = await cols();
    check("1280: two columns (the piece, then its history, sales and buyers to the right)", c.side && !!(await page.$(".pc-side #pc-history")) && !!(await page.$(".pc-main #pc-facts")), JSON.stringify(c));
    check("1280: the page is the screen's width up to 1200 px", (await pageFits(page)).fits, JSON.stringify(await pageFits(page)));
    await back(page);
    await settled(page);
    check("link, Back: the list", await page.evaluate(() => location.hash === "#/pieces") && (await rowCount(page)) === 50);
    // from the Colibri differences: Back comes back to them, the piece's button focused
    await page.click("#tab-colibri");
    await page.waitForSelector("#df-rows .rv-piece");
    const did = await page.$eval("#df-rows tr.drow:nth-child(2) .rv-piece", (b) => b.getAttribute("data-piece"));
    await page.click("#df-rows tr.drow:nth-child(2) .rv-piece");
    await page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i, did);
    check("colibri: the serial opens the piece's page", await page.evaluate((i) => location.hash === "#/piece/" + i, did));
    await back(page);
    await page.waitForSelector("#df-rows");
    await page.waitForTimeout(300);
    check("colibri: Back comes back to the differences, the piece's button focused", await page.evaluate((i) => location.hash === "#/colibri" && document.activeElement && document.activeElement.getAttribute("data-piece") === i, did));
    check("link and colibri: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // iPad 1024 × 768 and a phone 390 × 844, in Russian
    for (const vp of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
      ({ ctx, page, errors } = await setup(browser, vp, vp.width < 600 ? { touch: true } : {}));
      await settled(page);
      await chooseLang(page, "ru");
      await settled(page);
      await openId(page, sp.piece_id);
      c = await cols();
      const L = "piece page " + vp.width + " RU";
      if (vp.width >= 1024) check(L + ": two columns", c.side, JSON.stringify(c));
      else check(L + ": one column, the history under the facts", c.below, JSON.stringify(c));
      check(L + ": full width, no sideways scroll", (await pageFits(page)).fits && await noHScroll(page), JSON.stringify(await pageFits(page)));
      const small = await page.evaluate(() => [...document.querySelectorAll("#piece-page button, #piece-page [role=tab], #piece-page a.ev-ticket")]
        .filter((n) => n.matches("button, [role=tab]") && n.getClientRects().length && n.getBoundingClientRect().height < 43.5).map((n) => n.id || n.className));
      check(L + ": everything to tap is 44 px", small.length === 0, small.join());
      check(L + ": Назад and the Russian facts", norm(await page.textContent("#piece-back")) === "←Назад" && /Серийный №/.test(await page.textContent("#pc-facts")));
      check(L + ": the heading is focused on opening", await page.evaluate(() => document.activeElement === document.querySelector("#pc-title")));
      await back(page);
      await settled(page);
      check(L + ": Back to the list", await page.evaluate(() => /^(#\/pieces)?$/.test(location.hash)));
      check(L + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("piece page: each page's own opener, typed address, slow load", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const pieceOn = (i) => page.waitForFunction((i) => S.pc && S.pc.d && S.pc.id === i && document.querySelector("#pc-title"), i);
    // list → A → Review → B → Back (to Review) → the browser's Back (to A) → A's Back: one step back, to the list
    const h0 = await page.evaluate(() => location.hash);
    const a = await page.$eval("#rows tr.prow:nth-child(3)", (r) => r.getAttribute("data-piece"));
    await page.click("#rows tr.prow:nth-child(3) td.brand");
    await pieceOn(a);
    await page.click("#tab-review");
    await page.waitForSelector("#rv-rows .rv-piece");
    const b = await page.$eval("#rv-rows tr.rrow:nth-child(2) .rv-piece", (n) => n.getAttribute("data-piece"));
    await page.click("#rv-rows tr.rrow:nth-child(2) .rv-piece");
    await pieceOn(b);
    await back(page);
    await page.waitForSelector("#rv-rows");
    check("history: B's Back goes to Review", await page.evaluate(() => location.hash === "#/review"));
    await page.goBack();
    await pieceOn(a);
    const len = await page.evaluate(() => history.length);
    await back(page);
    await settled(page);
    await page.waitForTimeout(150);
    const st = await page.evaluate(() => ({ hash: location.hash, len: history.length, f: document.activeElement && document.activeElement.getAttribute("data-piece") }));
    check("history: after the browser's Back to A, A's Back steps back to the list (no new entry), its row focused", st.hash === h0 && st.len === len && st.f === a, JSON.stringify(st) + " " + h0 + " " + len);
    await page.goForward();
    await pieceOn(a);
    check("history: Forward again: A, with its opener still in its own entry", await page.evaluate((i) => !!(history.state && history.state.pcFrom) && S.pieceFrom && S.pieceFrom.id === i, a));
    // an upper-case id is the same piece, and Back still finds its opener
    await page.evaluate(() => { history.back(); });
    await settled(page);
    const up = a.toUpperCase();
    await page.evaluate((u) => { location.hash = "#/piece/" + u; }, up);
    await pieceOn(a);
    check("upper case: #/piece/<UPPER-CASE id> opens the piece (its id lower-cased)", await page.evaluate((i) => S.pc.id === i, a));
    await back(page);
    await settled(page);
    // a typed address with something typed in Editor mode: the question; Stay keeps all, Leave goes on
    const tp = pieceOf("in_stock", (p) => p.barcode && p.size);
    await openId(page, tp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 9");
    await page.waitForTimeout(50);
    await page.evaluate(() => { location.hash = "#/review"; });
    const q = await cfInfo(page);
    check("typed address: asks the kit's question, the piece's address is back", q.title === "Leave without saving?" && await page.evaluate((i) => location.hash === "#/piece/" + i, tp.piece_id), q);
    await no(page);
    await page.waitForTimeout(100);
    check("typed address: Stay keeps the piece, Editor mode and the typing", (await page.inputValue("#pe-size")) === "Zz 9" && await page.evaluate((i) => location.hash === "#/piece/" + i && S.pc && S.pc.id === i && !document.querySelector("#rv-rows"), tp.piece_id));
    await page.evaluate(() => { location.hash = "#/review"; });
    await cfInfo(page); await yes(page);
    await page.waitForSelector("#rv-rows");
    check("typed address: Leave goes to the typed address and drops the piece", await page.evaluate(() => location.hash === "#/review" && !S.pc && !document.querySelector("#piece-page")));
    await page.evaluate(() => { S.editor = false; });
    // a slow piece: the person tabs to Back while it loads; the piece's arrival leaves the focus there
    await toList(page);
    await settled(page);
    mock.delay.piece = 700;
    const c = await page.$eval("#rows tr.prow:nth-child(4)", (r) => r.getAttribute("data-piece"));
    await page.click("#rows tr.prow:nth-child(4) td.brand");
    await page.waitForSelector("#pc-heading");
    check("slow load: the loading heading takes the focus first", await page.evaluate(() => document.activeElement === document.querySelector("#pc-heading")));
    check("slow load: the heading shows no focus ring", await page.evaluate(() => getComputedStyle(document.querySelector("#pc-heading")).outlineStyle === "none"));
    await page.keyboard.press("Shift+Tab");
    const moved = await page.evaluate(() => document.activeElement && document.activeElement.id);
    await pieceOn(c);
    check("slow load: tabbed back to the header during the load, the focus stays there once the piece comes", ["piece-back", "pc-editor-switch"].includes(moved) && await page.evaluate((m) => document.activeElement && document.activeElement.id === m, moved), moved);
    mock.delay.piece = 0;
    // 390: Back and the Editor switch on one row, "Piece <serial>" under them
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    const g = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect();
      const bk = r("#piece-back"), sw = r("#pc-editor-switch"), lb = r("#pc-label"), hd = r(".pc-head");
      return { row: Math.abs(bk.top - sw.top) < 2, right: Math.abs(sw.right - hd.right) < 2, below: lb.top >= bk.bottom - 1 }; });
    check("390: Back and the Editor switch share the first row (the switch at the right), the label under them", g.row && g.right && g.below, JSON.stringify(g));
    check("piece page history: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------- the review queue
  const KIND_EN = { missing_from_export: "Missing from the stock export", serial_reused: "Serial number reused", ticket_conflict: "Sale conflicts with stock",
    overdue_in_transit: "Overdue in transit", dropped_from_incoming: "Dropped from incoming" };
  const KIND_RU = { missing_from_export: "Нет в выгрузке остатков", serial_reused: "Серийный номер повторно", ticket_conflict: "Продажа противоречит остаткам",
    overdue_in_transit: "Задерживается в пути", dropped_from_incoming: "Выпало из поступлений" };
  const ANS_EN = { sold: "Sold", damaged: "Damaged", booked_out: "Booked out", still_in_stock: "Still in stock", still_in_transit: "Still in transit", not_delivered: "Not delivered" };
  const ANS_RU = { sold: "Продано", damaged: "Повреждено", booked_out: "Выдано", still_in_stock: "Есть в наличии", still_in_transit: "Всё ещё в пути", not_delivered: "Не поставлено" };
  const KIND_ANS = { missing_from_export: ["sold", "damaged", "booked_out", "still_in_stock"], serial_reused: ["sold", "damaged", "booked_out", "still_in_stock"],
    ticket_conflict: ["sold", "damaged", "booked_out", "still_in_stock"], overdue_in_transit: ["still_in_transit", "not_delivered"], dropped_from_incoming: ["still_in_transit", "not_delivered"] };
  const resolveCalls = () => mock.calls.filter((c) => c.action === "resolve");
  const rvRows = (page) => page.$$eval("#rv-rows tr.rrow", (ns) => ns.map((n) => ({ id: n.getAttribute("data-review"), cells: [...n.children].map((c) => (c.querySelector(".rk-word") || c).textContent.replace(/[\s  ]+/g, " ").trim()),
    note: n.querySelector(".rv-note") ? n.querySelector(".rv-note").textContent.trim() : null,
    answers: [...n.querySelectorAll("button[data-answer]")].map((b) => b.getAttribute("data-answer") + ":" + b.textContent.trim()) })));
  const rvTab = (page) => page.$eval("#tab-review", (n) => n.textContent.trim());
  const openReview = async (page) => { await page.click("#tab-review"); await page.waitForSelector("#rv-rows tr.rrow, #rv-empty"); };

  await run("review queue", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    check("review: the tab shows the count of open items right after login", (await rvTab(page)) === "Review (5)", await rvTab(page));
    await openReview(page);
    const rows = await rvRows(page);
    check("review: five rows, oldest first, one of each kind", rows.length === 5 && rows.map((r) => r.cells[0]).join("|") === Object.values(KIND_EN).join("|"), rows.map((r) => r.cells[0]).join("|"));
    const r1 = rows[0];
    const p0 = mock.pieces[0];
    check("review: a row lists the serial, Brand · Model, the state tag and the raised date",
      r1.cells[1].includes(p0.serial) && r1.cells[1].includes(p0.brand + " · " + p0.model_name) && r1.cells[2] === "In stock" && /^\d{1,2} [A-Z][a-z]{2} 2026$/.test(r1.cells[3]), JSON.stringify(r1.cells));
    // Codex (PR #11): the diagnostic note the import wrote is shown with the review, before anyone closes it
    check("review: the import's note is shown under the kind; none where there is none",
      rows[2].note === mock.reviews[2].note && rows[1].note === "Seen twice in the export" && rows[0].note === null, JSON.stringify(rows.map((r) => r.note)));
    check("review: the headings are Kind, Piece, State, Raised, Answer", (await page.$$eval("#rv-table thead th", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Kind,Piece,State,Raised,Answer");
    const kinds = Object.keys(KIND_EN);
    check("review: each row offers exactly its kind's answers, in words", rows.every((r, i) => r.answers.join() === KIND_ANS[kinds[i]].map((a) => a + ":" + ANS_EN[a]).join()), JSON.stringify(rows.map((r) => r.answers)));
    check("review: the answer buttons are 44 px targets", await page.$$eval("#rv-rows button", (ns) => ns.every((n) => n.getBoundingClientRect().height >= 43.5)));
    // the piece opens its page; Back comes back to the queue, the piece's button focused
    await page.click(`#rv-rows tr.rrow[data-review="1"] .rv-piece`);
    await page.waitForSelector("#piece-page #pc-title");
    check("review: clicking the piece opens the piece's page", (await page.textContent("#pc-label")).includes(p0.serial) && await page.evaluate((i) => location.hash === "#/piece/" + i, p0.piece_id));
    await back(page);
    await page.waitForSelector("#rv-rows");
    check("review: Back comes back to the queue, the piece's button focused", await page.evaluate(() => location.hash === "#/review" && document.activeElement === document.querySelector('#rv-rows tr.rrow[data-review="1"] .rv-piece')));
    // an answer opens the note field; Cancel closes it
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="still_in_stock"]');
    await page.waitForSelector("#rv-form");
    check("review: an answer opens a note field and Confirm under the row", !!(await page.$("#rv-note")) && /Confirm/.test(await page.textContent("#rv-confirm")));
    await page.click("#rv-cancel");
    check("review: Cancel closes it without a request", !(await page.$("#rv-form")) && resolveCalls().length === 0);
    // resolve with a note
    await page.click('#rv-rows tr.rrow[data-review="2"] button[data-answer="damaged"]');
    await page.fill("#rv-note", "Clasp found bent");
    await page.click("#rv-confirm");
    await page.waitForSelector(CF);
    check("review: Confirm asks \"Close this review?\"", /Close this review\?/.test(await page.textContent(CF)));
    const rvi = await cfInfo(page);
    check("review: the kit's confirm, same lines, Confirm on a primary button, Cancel focused, no list", rvi.title === "Close this review?" && rvi.ok === "Confirm" && rvi.primary && rvi.focus &&
      rvi.text.includes("Answer: Damaged") && rvi.text.includes("Clasp found bent") && rvi.rows.length === 0, JSON.stringify(rvi));
    await no(page);
    check("review: Cancel in the confirm sends nothing and keeps the answer form", resolveCalls().length === 0 && !!(await page.$("#rv-note")) && (await page.inputValue("#rv-note")) === "Clasp found bent");
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 4);
    const c = resolveCalls();
    check("review: resolve is sent with the review, the answer and the note", c.length === 1 && c[0].review_id === 2 && c[0].resolution === "damaged" && c[0].note === "Clasp found bent", JSON.stringify(c));
    check("review: the row is gone and the count drops", !(await page.$('tr.rrow[data-review="2"]')) && (await rvTab(page)) === "Review (4)", await rvTab(page));
    check("review: toast \"Review closed.\"", /Review closed\./.test(await page.textContent("#toast")));
    check("review: the resolution changed the piece (damaged) in the mock", mock.pieces[5].state === "damaged");
    // the list shows it too
    const before = listCalls().length;
    await page.click("#tab-pieces");
    await settled(page);
    check("review: the list is refreshed after a resolve", listCalls().length > before && /Damaged/.test(await page.textContent("#totals")));
    // 409 keeps the row
    await openReview(page);
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="sold"]');
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForSelector(".rv-err:not([hidden])");
    check("review: a 409 shows the database sentence verbatim under the row", norm(await page.textContent(".rv-err")) === "state in_stock → sold is not allowed", await page.textContent(".rv-err"));
    check("review: and keeps the row and the count", (await rvRows(page)).length === 4 && (await rvTab(page)) === "Review (4)");
    check("review: and reloads the reviews", mock.calls.filter((x) => x.action === "reviews").length >= 4);
    // in-transit kinds
    await page.click('#rv-rows tr.rrow[data-review="4"] button[data-answer="not_delivered"]');
    await page.fill("#rv-note", "Supplier confirms it did not ship");
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 3);
    check("review: Not delivered closes an overdue-in-transit item", mock.pieces[40].state === "not_received" && (await rvTab(page)) === "Review (3)");
    // the piece's page lists its open review; once resolved, the page no longer does
    await page.click('#rv-rows tr.rrow[data-review="3"] .rv-piece');
    await page.waitForSelector("#pc-title");
    check("review: the piece's page lists the review", /Sale conflicts with stock/.test(await page.textContent("#pc-reviews")));
    const p3 = await page.evaluate(() => S.pc.id);
    await back(page);
    await page.click('#rv-rows tr.rrow[data-review="3"] button[data-answer="still_in_stock"]');
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 2);
    await openId(page, p3);
    check("review: the piece's page after a resolve has no open review left", !(await page.$("#pc-reviews")) && !!(await page.$("#pc-title")));
    check("review: no script errors, no foreign requests", errors.length === 0 && foreign.length === 0, errors.concat(foreign).join(" | "));
    await ctx.close();
  });

  await run("review queue mock mirrors the database", async () => {
    mock.reset();
    const tok = mock.signIn("demo").token;
    const call = (b) => mock.handle(Object.assign({ action: "resolve", token: tok }, b));
    mock.reviews[0].status = "resolved";
    const closed = call({ review_id: 1, resolution: "nonsense" });
    check("mock: a closed review with a bad answer says \"is not open\" first", closed[0] === 409 && closed[1].error === "review 1 is not open", JSON.stringify(closed));
    const bad = call({ review_id: 4, resolution: "sold" });
    check("mock: an answer not allowed for the kind names the kind", bad[0] === 409 && bad[1].error === "resolution sold is not allowed for overdue_in_transit", JSON.stringify(bad));
    const unk = call({ review_id: 4, resolution: "nonsense" });
    check("mock: an unknown word falls out of the per-kind check", unk[1].error === "resolution nonsense is not allowed for overdue_in_transit", JSON.stringify(unk));
  });

  await run("review queue focus and double submit", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await openReview(page);
    const active = () => page.evaluate(() => { const a = document.activeElement; return a === document.body ? "body" : (a.closest("tr.rrow") ? a.closest("tr.rrow").getAttribute("data-review") : "") + ":" + (a.getAttribute("data-answer") || a.id); });
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="sold"]');
    await page.click("#rv-cancel");
    check("review focus: Cancel returns to that row's answer button", (await active()) === "1:sold", await active());
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="sold"]');
    await page.click("#rv-confirm");
    await no(page);
    check("review focus: a declined confirmation returns to the note field", (await active()) === ":rv-note", await active());
    await page.click("#rv-cancel");
    // double click on Confirm while the request is held
    mock.delay.resolve = 500;
    await page.click('#rv-rows tr.rrow[data-review="5"] button[data-answer="still_in_transit"]');
    const rcount = () => mock.calls.filter((x) => x.action === "reviews").length;
    const rc0 = rcount();
    const draws = () => page.$eval("#rv-host", (n) => Number(n.getAttribute("data-draws")));
    const d0 = await draws();
    await page.click("#rv-confirm");
    await yes(page);
    await page.$eval("#rv-confirm", (n) => { n.click(); n.click(); }).catch(() => {});
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 4);
    // the reload after the resolve has been asked for (calls rise) and its answer drawn (busy, success, reload = 3 draws)
    await page.waitForFunction((n) => Number(document.querySelector("#rv-host").getAttribute("data-draws")) >= n, d0 + 3);
    check("review: the reviews are reloaded after a resolve", rcount() > rc0);
    check("review: a double click on Confirm sends one resolve", resolveCalls().length === 1, String(resolveCalls().length));
    const a = await active();
    check("review focus: after a resolve it lands on the next row's first answer", a === "4:still_in_transit", a);
    delete mock.delay.resolve;
    for (const id of [4, 3, 2, 1]) {
      const first = await page.$eval(`#rv-rows tr.rrow[data-review="${id}"]`, (r) => { const b = r.querySelectorAll("button[data-answer]"); return b[b.length - (b.length > 2 ? 1 : 2)].getAttribute("data-answer"); });
      await page.click(`#rv-rows tr.rrow[data-review="${id}"] button[data-answer="${first}"]`);
      await page.click("#rv-confirm");
      await yes(page);
      await page.waitForFunction((n) => document.querySelectorAll("#rv-rows tr.rrow").length === n, id - 1).catch(() => {});
      if (id === 1) await page.waitForSelector("#rv-empty");
    }
    check("review focus: with the list empty it lands on the tab", await page.evaluate(() => document.activeElement.id === "tab-review"));
    check("review focus: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("review queue focus after a piece's page", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await openReview(page);
    await page.click('#rv-rows tr.rrow[data-review="2"] .rv-piece');
    await page.waitForSelector("#piece-page #pc-title");
    check("review focus: the piece's page has the focus on its heading", await page.evaluate(() => document.activeElement === document.querySelector("#pc-title")));
    // the browser's Back: the queue as it was, and the piece's button keeps the focus through the queue's reload
    const r0 = mock.calls.filter((x) => x.action === "reviews").length;
    await page.goBack();
    await page.waitForSelector("#rv-rows");
    await page.waitForTimeout(300);
    check("review focus: browser Back to the queue, the piece's button focused after the reload", mock.calls.filter((x) => x.action === "reviews").length > r0 &&
      await page.evaluate(() => location.hash === "#/review" && document.activeElement === document.querySelector('#rv-rows tr.rrow[data-review="2"] .rv-piece')));
    check("review focus (piece page): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("review queue empty and without manage", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "look" });
    await settled(page);
    check("review (view only): the count is there", (await rvTab(page)) === "Review (5)");
    await openReview(page);
    const rows = await rvRows(page);
    check("review (view only): the list, no Answer column and no buttons", rows.length === 5 && !(await page.$("#rv-rows button[data-answer]")) &&
      (await page.$$eval("#rv-table thead th", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Kind,Piece,State,Raised");
    check("review (view only): the piece still opens its page", await (async () => { await page.click("#rv-rows tr.rrow .rv-piece"); await page.waitForSelector("#pc-title"); return true; })());
    await back(page);
    await ctx.close();
    // empty
    const t = await setup(browser, { width: 1280, height: 800 });
    await settled(t.page);                           // the start-up must be over before the page is loaded again (a reload in the middle of it was the flaky wait)
    mock.reviews.forEach((r) => { r.status = "resolved"; });
    await t.page.reload();
    await t.page.waitForSelector("#rows");
    check("review (empty): the tab shows just Review", (await rvTab(t.page)) === "Review");
    await openReview(t.page);
    check("review (empty): \"No open reviews.\" in the serif line", await t.page.$eval("#rv-empty", (n) => /No open reviews\./.test(n.textContent) && /Palatino/.test(getComputedStyle(n).fontFamily)));
    await t.ctx.close();
    check("review (empty): no script errors", errors.length === 0 && t.errors.length === 0, errors.concat(t.errors).join(" | "));
  });

  // ---------------------------------------------------------------- the place on the page survives a start (a return from the home page)
  await run("start on the address hash", async () => {
    // a valid route is kept, an unknown or empty one is the pieces list; a route the person lacks the right for stays guarded
    for (const [hash, shown, label] of [["#/import", "#screen-import", "Import"], ["#/review", "#screen-review", "Review"], ["#/colibri", "#screen-colibri", "Colibri"]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash });
      await page.waitForSelector(".kit-tabs");
      await page.waitForTimeout(300);
      const kept = await page.evaluate(() => location.hash);
      check("start: " + hash + " is kept and its screen is shown (" + label + ")", kept === hash && (await page.$(shown)) !== null && !(await page.$("#rows")), kept);
      check("start: " + hash + " no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // after a hand-over the person signs in again and the page starts again on the same address
    {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 });
      await settled(page);
      await page.evaluate(() => { location.hash = "#/import"; });
      await page.waitForSelector("#screen-import");
      await login(page);
      await page.waitForSelector("#screen-import");
      check("hand-over: coming back from signing in returns to #/import, not #/pieces", (await page.evaluate(() => location.hash)) === "#/import");
      await ctx.close();
    }
    for (const hash of ["#/nowhere", "#/", "#/Import", "#/pieces/zz", "#garbage", ""]) {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash });
      await settled(page);
      const h = await page.evaluate(() => location.hash);
      check("start: '" + hash + "' (unknown or empty) is the pieces list", (await rowCount(page)) === 50 && /^(#\/pieces(\/zz)?|)$/.test(h) && (await page.evaluate(() => route().name)) === "pieces", h);
      await ctx.close();
    }
    {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/nowhere" });
      await settled(page);
      check("start: an unknown address is replaced by #/pieces", (await page.evaluate(() => location.hash)) === "#/pieces");
      await ctx.close();
    }
    // guarded as before: a login without the manage right opening #/import or #/colibri gets the list and no such tab
    for (const hash of ["#/import", "#/colibri"]) {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash, login: false });
      await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor("look")]);
      await page.reload(); await settled(page);
      const tabs = await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim()).join());
      check("start: " + hash + " without the manage right is still the list, no Import or Colibri tab", (await rowCount(page)) === 50 && !(await page.$("#screen-import")) && !/Import|Colibri/.test(tabs), tabs);
      await ctx.close();
    }
    // Training has the pieces screen only, whatever the address says
    {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 });
      await settled(page);
      await page.evaluate(() => { sessionStorage.setItem("stock_training", "1"); location.hash = "#/import"; });
      await page.reload(); await page.waitForSelector("#rows");
      check("start: in Training an address of another screen shows the pieces list", !(await page.$("#screen-import")) && (await page.evaluate(() => route().name)) === "pieces");
      await ctx.close();
    }
  });

  // a value the server leaves empty is the page's own dash in the import result, never the word "null"
  await run("import: no null in the result", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    await page.evaluate(() => {
      S.imp.file = "zz.xlsx";
      S.imp.res = { summary: { update: 1, same: 0, pending: 0, error: 0, create: 2, to_order: 1 }, rows: [
        { row: 2, status: "update", piece_id: "p1", serial: "ZZ1", brand: "Zz Brand", article: "ZZ-1", price: { old: null, new: 5000 }, arrives: false,
          changes: { colibri_new: 0, colibri_changed: 0, details: 0, receipt: null, brand_code: false, hs_code: false, ikpu: false },
          warnings: [{ code: "hs_differs", on_file: null }, { code: "ikpu_differs", on_file: undefined }, { code: "receipt_differs", field: "supplier", on_file: null }] },
        { row: 3, status: "create", serial: null, brand: null, article: null, new_brand: true, new_design: true, price_uzs: null, state: "in_transit", serial_pending: true },
        { row: 4, status: "order", serial: "", brand: null, article: "ZZ-4", new_brand: true, order_price_uzs: null, order_sizes: null },
        { row: 5, status: "error", serial: "ZZ5", brand: "Zz Brand", article: "ZZ-5", errors: [{ code: "serial_other_reference", on_file: null }] },
      ] };
      S.imp.rows = [];
      importRedraw();
    });
    await page.waitForSelector("#imp-rows");
    const txt = await page.$eval("#screen-import", (n) => n.textContent);
    check("import result: a missing value never prints as \"null\" or \"undefined\"", !/null|undefined/.test(txt), (txt.match(/.{20}(null|undefined).{20}/) || [""])[0]);
    const warn = await page.$$eval("#imp-rows .imp-msg", (ns) => ns.map((n) => n.textContent));
    check("import result: the empty value is the dash the page uses for empty cells", warn.some((m) => /differs from the one on file \(—\)/.test(m)), warn.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------------------- upload creates pieces and sets prices (one register)
  await run("import: new pieces and prices", async () => {
    mock.reset();
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    const n0 = mock.pieces.length, old0 = mock.pieces[0].price_uzs;
    await page.setInputFiles("#imp-file", FX("upload_new.xlsx"));
    await page.waitForSelector("#imp-rows");
    const cards = await page.$$eval("#imp-summary .imp-card", (ns) => ns.map((n) => n.querySelector(".lbl").textContent.trim() + "=" + n.querySelector(".tc-n").textContent.trim()).join());
    check("new: a New pieces count joins the others", cards === "New pieces=1,Will update=2,No change=0,Waiting for the piece=0,Errors=0", cards);
    const rs = await page.$$eval("#imp-rows tbody tr", (ns) => ns.map((n) => ({ cls: n.className, tag: n.querySelector(".tag").textContent.trim(), msgs: [...n.querySelectorAll(".imp-msg")].map((m) => m.textContent.trim()) })));
    const shelf = await page.evaluate(() => fmtUZS(Math.round(2124.5 * 12500)));
    check("new: the row of a new serial says the piece will be added, with its price at the shelf rate", rs[2].tag === "New piece" && rs[2].cls === "imp-create"
      && rs[2].msgs[0] === "Will be added to Stock." && rs[2].msgs[1] === "Retail price " + shelf + ".", JSON.stringify(rs[2]));
    const was = await page.evaluate((n) => fmtUZS(n), old0), now = await page.evaluate(() => fmtUZS(8000 * 12500));
    check("new: a held piece with another price shows old → new first", rs[0].tag === "Will update" && rs[0].msgs[0] === "Retail price " + was + " → " + now + ".", JSON.stringify(rs[0].msgs));
    check("new: a row with no price says nothing about price", !rs[1].msgs.some((m) => /Retail price/.test(m)));
    check("new: the button counts the new piece", (await page.textContent("#imp-apply")).trim() === "Load 3 rows");
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-done");
    check("new: says what happened, the added piece first", (await page.textContent("#imp-done")).trim() === "Loaded: 1 added, 2 updated, 0 waiting for their pieces.", await page.textContent("#imp-done"));
    const added = mock.pieces.find((p) => p.serial === "ZZ.NEW.99001");
    check("new: the piece is in Stock with its price, and the held piece is repriced", mock.pieces.length === n0 + 1 && added && added.state === "in_stock" && added.price_uzs === 26556250 && mock.pieces[0].price_uzs === 100000000,
      JSON.stringify({ n: mock.pieces.length - n0, p: added && added.price_uzs, r: mock.pieces[0].price_uzs }));
    await page.evaluate(() => setLang("ru"));
    await page.setInputFiles("#imp-file", FX("upload_new.xlsx"));
    await page.waitForSelector("#imp-rows");
    check("new RU: nothing left to add or reprice the second time", !(await page.$("#imp-n-create")) && !/Розничная цена/.test(await page.textContent("#imp-rows")));
    await ctx.close();
    check("new: no script errors", errors.length === 0, errors.join(" | "));

    const bad = mock.handle({ action: "import", token: mock.signIn("demo").token, file_name: "x.xlsx",
      rows: [{ row: 2, colibri: { "Бренд": "Zz Atelier", "Артикул": "ZZ-AT-0100", "Серийный номер": "ZZ.NEW.99002", "Цена продажи, долл": "abc" }, extra: {} }] })[1];
    check("new: a price that is not a number is an error line", bad.rows[0].status === "error" && bad.rows[0].errors.some((e) => e.code === "bad_price"));
  });

  // ---------------------------------------------------------------- Colibri differences (one register)
  await run("colibri differences", async () => {
    mock.reset();
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await settled(page);
    const dfTab = () => page.$eval("#tab-colibri", (n) => n.textContent.trim());
    const drawn = async () => { const n = await page.$eval("#df-host", (h) => h.getAttribute("data-draws")); return n; };
    const afterDraw = async (act) => { const before = await drawn(); await act(); await page.waitForFunction((b) => { const h = document.querySelector("#df-host"); return h && h.getAttribute("data-draws") !== b && !S.df.busy; }, before); };
    const rows = () => page.$$eval("#df-rows tr.drow", (ns) => ns.map((n) => ({ id: n.getAttribute("data-diff"), serial: n.querySelector(".serial").textContent, field: n.querySelector(".df-fld").textContent,
      ours: n.querySelector(".dv.ours .dv-val").textContent, col: n.querySelector(".dv.col .dv-val").textContent })));
    await page.waitForFunction(() => /\(5\)/.test(document.querySelector("#tab-colibri").textContent));
    check("colibri: the tab carries the open count", (await dfTab()) === "Colibri (5)", await dfTab());
    await page.click("#tab-colibri");
    await page.waitForSelector("#df-rows tr.drow");
    let rs = await rows();
    const heads = await page.$$eval("#df-table thead th", (ns) => ns.map((n) => n.textContent.trim()).filter(Boolean));
    check("colibri: columns Piece, Field, Ours, Colibri, Load, Answer", heads.join() === "Piece,Field,Ours,Colibri,Load,Answer", heads.join());
    check("colibri: five open lines, two on one piece", rs.length === 5 && rs.filter((r) => r.serial === mock.pieces[2].serial).length === 2, JSON.stringify(rs));
    const priceRow = rs.find((r) => r.field === "Price" && r.serial === mock.pieces[2].serial);
    const listPrice = await page.evaluate((n) => fmtUZS(n), mock.pieces[2].price_uzs);
    check("colibri: a price is shown as prices are elsewhere in Stock", priceRow && priceRow.ours === listPrice && /\D/.test(priceRow.ours), JSON.stringify(priceRow));
    check("colibri: count line says 5 open", /5 open/.test(await page.textContent("#df-count")));

    // keep ours on one line: no question, the line goes, the count drops
    const calls0 = mock.calls.filter((c) => c.action === "diff_decide").length;
    await afterDraw(() => page.click('#df-rows tr.drow[data-diff="' + priceRow.id + '"] .df-keep'));
    rs = await rows();
    const last = mock.calls.filter((c) => c.action === "diff_decide").pop();
    check("colibri: Keep ours removes the line without a question", rs.length === 4 && !rs.some((r) => r.id === priceRow.id) && !(await page.$(CF + " [data-kit-ok]")), JSON.stringify(rs));
    check("colibri: one call, by id, take false", mock.calls.filter((c) => c.action === "diff_decide").length === calls0 + 1 && last.take === false && last.ids.join() === priceRow.id, JSON.stringify(last));
    check("colibri: the tab count follows", (await dfTab()) === "Colibri (4)", await dfTab());
    check("colibri: the piece keeps its price", mock.pieces[2].price_uzs === Number(mock.diffs.find((d) => String(d.diff_id) === priceRow.id).ours));

    // take Colibri's on one line: the piece changes, the toast says so
    const sizeRow = rs.find((r) => r.field === "Size");
    await afterDraw(() => page.click('#df-rows tr.drow[data-diff="' + sizeRow.id + '"] .df-take'));
    check("colibri: Take Colibri's changes the piece", mock.pieces[2].size === "53" && (await rows()).length === 3);
    check("colibri: toast Updated from Colibri.", /Updated from Colibri\./.test(await page.textContent(".toast, #toast")));

    // two ticked lines, kept in one call
    rs = await rows();
    await page.check('#df-rows input[data-diff="' + rs[0].id + '"]');
    await page.check('#df-rows input[data-diff="' + rs[1].id + '"]');
    check("colibri: the bar counts the ticked lines and offers the two answers for them", /2 selected/.test(await page.textContent("#df-count")) && !!(await page.$("#df-keep-sel")) && !(await page.$("#df-keep-all")));
    await afterDraw(() => page.click("#df-keep-sel"));
    const two = mock.calls.filter((c) => c.action === "diff_decide").pop();
    check("colibri: both ticked lines decided in one call with ids", two.ids.length === 2 && two.take === false && !two.filters && (await rows()).length === 1, JSON.stringify(two));
    await ctx.close();
    check("colibri: no script errors", errors.length === 0, errors.join(" | "));

    // everything the filters show, after a question
    mock.reset();
    const t = await setup(browser, { width: 1280, height: 900 });
    await settled(t.page); await t.page.click("#tab-colibri");
    await t.page.waitForSelector("#df-rows tr.drow");
    const before = await t.page.$eval("#df-host", (h) => h.getAttribute("data-draws"));
    await t.page.selectOption("#df-field", "price");
    await t.page.waitForFunction((b) => document.querySelector("#df-host").getAttribute("data-draws") !== b && document.querySelectorAll("#df-rows tr.drow").length === 2, before);
    check("colibri: the Field filter leaves the price lines", (await t.page.$$eval("#df-rows .df-fld", (ns) => ns.map((n) => n.textContent))).join() === "Price,Price");
    const shown = await t.page.$$eval("#df-rows tr.drow", (ns) => ns.map((n) => [n.querySelector(".serial").textContent + " · " + n.querySelector(".df-fld").textContent,
      n.querySelector(".dv.ours .dv-val").textContent, n.querySelector(".dv.col .dv-val").textContent]));
    const d0 = mock.calls.filter((c) => c.action === "diff_decide").length;
    await t.page.click("#df-take-all");
    const tki = await cfInfo(t.page);
    check("colibri: take all shown asks on the kit's confirm, Take Colibri's on a primary button, Cancel focused", tki.title === "Take Colibri's value on all 2 shown?" && tki.ok === "Take Colibri's" &&
      tki.primary && tki.focus && tki.text.includes("The pieces change at once. Their history keeps the old values."), JSON.stringify(tki));
    check("colibri: take's list of changes: each line, ours → Colibri's", JSON.stringify(tki.rows) === JSON.stringify(shown.map((r) => r.map((x) => x.replace(/\s+/g, " ").trim()))), JSON.stringify([tki.rows, shown]));
    await no(t.page);
    check("colibri: Cancel sends nothing", mock.calls.filter((c) => c.action === "diff_decide").length === d0 && (await t.page.$$("#df-rows tr.drow")).length === 2);
    await t.page.click("#df-keep-all");
    await t.page.waitForFunction(() => /Keep our value on all 2 shown\?/.test(document.body.textContent));
    check("colibri: all shown asks first, with the number", true);
    const kpi = await cfInfo(t.page);
    check("colibri: keep all shown, Keep ours on a primary button, plain (nothing on the piece changes)", kpi.ok === "Keep ours" && kpi.primary && kpi.focus && kpi.rows.length === 0 &&
      kpi.text.includes("Colibri will not raise these values again."), JSON.stringify(kpi));
    await yes(t.page);
    await t.page.waitForFunction(() => document.querySelectorAll("#df-rows tr.drow").length === 3 && !document.querySelector("#df-field").value);
    check("colibri: with the filter's last line gone, the list is back to everything open", true);
    const all = mock.calls.filter((c) => c.action === "diff_decide").pop();
    check("colibri: all shown sends the filters, not ids", all && all.filters && all.filters.field === "price" && all.ids === undefined && all.take === false, JSON.stringify(all));
    check("colibri: the other three lines are still open", mock.diffs.filter((d) => d.status === "open").length === 3 && mock.diffs.filter((d) => d.status === "kept").length === 2);
    await t.ctx.close();
    check("colibri (all shown): no script errors", t.errors.length === 0, t.errors.join(" | "));

    // no manage right: no tab, and the address shows the pieces
    const v = await setup(browser, { width: 1280, height: 900 }, { pass: "look" });
    await settled(v.page); await v.page.evaluate(() => { location.hash = "#/colibri"; }); await v.page.waitForTimeout(300);
    check("colibri: no tab and no screen without the manage right", !(await v.page.$("#tab-colibri")) && !(await v.page.$("#screen-colibri")) && !!(await v.page.$("#rows")));
    const vt = mock.signIn("look").token;
    check("colibri: the API refuses a viewer", mock.handle({ action: "diffs", token: vt })[0] === 403 && mock.handle({ action: "diff_decide", token: vt, take: false, ids: [1] })[0] === 403);
    await v.ctx.close();

    // empty
    const e = await setup(browser, { width: 1280, height: 900 });
    mock.diffs.forEach((d) => { d.status = "kept"; });
    await e.page.reload();
    await e.page.waitForSelector("#rows");
    await e.page.click("#tab-colibri");
    await e.page.waitForSelector("#df-empty");
    check("colibri (empty): the tab shows no count and the screen says they agree", (await e.page.$eval("#tab-colibri", (n) => n.textContent.trim())) === "Colibri"
      && /No differences\. Colibri and Stock agree\./.test(await e.page.textContent("#df-empty")));
    await e.ctx.close();

    // RU and phone
    mock.reset();
    const ph = await setup(browser, { width: 390, height: 844 });
    await settled(ph.page); await ph.page.evaluate(() => { location.hash = "#/colibri"; });
    await ph.page.waitForSelector("#df-rows tr.drow");
    const fit = await ph.page.evaluate(() => {
      const row = document.querySelector("#df-rows tr.drow"), k = row.querySelector(".df-keep").getBoundingClientRect(), t = row.querySelector(".df-take").getBoundingClientRect();
      return { noScroll: document.documentElement.scrollWidth <= window.innerWidth, inView: k.left >= 0 && t.right <= window.innerWidth, tall: k.height >= 44 && t.height >= 44,
        labels: getComputedStyle(row.querySelector(".dv-lbl")).display !== "none" };
    });
    check("colibri phone: a line is a card, both answers reachable, values labelled, no sideways scroll", fit.noScroll && fit.inView && fit.tall && fit.labels, JSON.stringify(fit));
    await ph.page.evaluate(() => setLang("ru"));
    await ph.page.waitForSelector("#df-rows tr.drow");
    check("colibri RU: answers in Russian", (await ph.page.textContent("#df-rows .df-keep")) === "Оставить наше" && (await ph.page.textContent("#df-rows .df-take")) === "Взять из Colibri");
    await ph.ctx.close();
    check("colibri phone: no script errors", ph.errors.length === 0, ph.errors.join(" | "));
  });

  await run("review queue RU, lock, widths", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await settled(page);
    await chooseLang(page, "ru");
    await openReview(page);
    check("review RU: the tab", (await rvTab(page)) === "Проверка (5)", await rvTab(page));
    const rows = await rvRows(page);
    const kinds = Object.keys(KIND_RU);
    check("review RU: kind words and answer words", rows.every((r, i) => r.cells[0] === KIND_RU[kinds[i]] && r.answers.join() === KIND_ANS[kinds[i]].map((a) => a + ":" + ANS_RU[a]).join()), JSON.stringify(rows.map((r) => [r.cells[0], r.answers])));
    check("review RU: the date and state in Russian", /^\d{1,2} (янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек) 2026$/.test(rows[0].cells[3]) && rows[0].cells[2] === "В наличии", JSON.stringify(rows[0].cells));
    check("review RU: headings", (await page.$$eval("#rv-table thead th", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Вид,Изделие,Статус,Поднято,Ответ");
    check("review 768 RU: state tags stay on one line", (await wrappedTags(page, "#rv-rows")).length === 0, (await wrappedTags(page, "#rv-rows")).join());
    check("review 768: no sideways scroll", await noHScroll(page) && await page.$eval(".tbl-wrap", (n) => n.scrollWidth <= n.clientWidth + 1));
    check("review 768: controls are 44 px targets", await page.$$eval("#rv-rows button", (ns) => ns.every((n) => n.getBoundingClientRect().height >= 43.5)));
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="booked_out"]');
    await page.fill("#rv-note", "x");
    await page.click("#rv-confirm");
    await page.waitForSelector(CF);
    check("review RU: the confirmation asks «Закрыть проверку?»", /Закрыть проверку\?/.test(await page.textContent(CF)));
    check("review 768 RU: no sideways scroll with the form open", await noHScroll(page));
    // a late answer after the lock draws nothing
    mock.delay.resolve = 600;
    await yes(page);
    await page.waitForTimeout(150);
    await page.click(".kit-head .kit-hbtn >> text=Заблокировать");
    await handedOver(page);
    await page.waitForTimeout(900);
    check("review lock: a late answer draws nothing and keeps nothing", await page.evaluate(() => S.locked && S.rv === null && S.reviewCount === null && !document.querySelector("#rv-rows") && !document.querySelector(".kit-confirm")));
    check("review 768: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ export to .xlsx
  // A stored ZIP: walk the local file headers (no inflate needed) and return { name: text }.
  const unzip = (buf) => {
    const out = {};
    for (let o = 0; buf.readUInt32LE(o) === 0x04034b50;) {
      const method = buf.readUInt16LE(o + 8), size = buf.readUInt32LE(o + 22);
      const nl = buf.readUInt16LE(o + 26), xl = buf.readUInt16LE(o + 28);
      const name = buf.toString("utf8", o + 30, o + 30 + nl);
      if (method !== 0) throw new Error("not stored: " + name);
      out[name] = buf.toString("utf8", o + 30 + nl + xl, o + 30 + nl + xl + size);
      o += 30 + nl + xl + size;
    }
    return out;
  };
  const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  // → [ { A: {t, s, v, text}, B: … } ] one object per row, keyed by column letter
  const sheetRows = (xml) => [...xml.matchAll(/<row r="(\d+)">([\s\S]*?)<\/row>/g)].map((m) => {
    const cells = {};
    for (const c of m[2].matchAll(/<c r="([A-Z]+)\d+"((?: [a-z]+="[^"]*")*)>([\s\S]*?)<\/c>/g)) {
      const attr = (n) => (new RegExp(" " + n + '="([^"]*)"').exec(c[2]) || [])[1];
      const v = /<v>(.*?)<\/v>/.exec(c[3]), t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3]);
      cells[c[1]] = { t: attr("t"), s: attr("s"), v: v ? v[1] : null, text: t ? unxml(t[1]) : null };
    }
    return cells;
  });
  const tashkentToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const download = async (page) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-btn")]);
    const file = await dl.path();
    const z = require("child_process").spawnSync("python3", ["-m", "zipfile", "-t", file], { encoding: "utf8" });
    check("export: python3 -m zipfile -t accepts the downloaded file", z.status === 0, (z.stderr || z.stdout || "").trim());
    return { name: dl.suggestedFilename(), parts: unzip(fs.readFileSync(file)) };
  };
  const EXPORT_EN = ["Serial", "Barcode", "Brand", "Reference", "Model", "Collection", "Category", "Size", "State", "Arrived", "Price, so'm"];
  const EXPORT_RU = ["Серийный №", "Штрихкод", "Бренд", "Артикул", "Модель", "Коллекция", "Категория", "Размер", "Статус", "Поступило", "Цена, сум"];

  await run("kitXlsx unit", async () => {
    const vm = require("vm");
    const src = fs.readFileSync(path.join(__dirname, "..", "..", "..", "ui", "xlsx.js"), "utf8");
    const ctx = vm.createContext({ Blob, TextEncoder, Uint8Array, Uint32Array, DataView, Date, Math, String, isFinite });
    const kitXlsx = vm.runInContext(src + "\n;kitXlsx", ctx);
    const blob = kitXlsx("A/B:" + "x".repeat(40), [{ title: "Name", key: "n" }, { title: "Qty", key: "q", type: "number" }, { title: "Day", key: "d", type: "date" }],
      [{ n: "a & <b>", q: 5, d: "2026-11-16" }, { n: "c", q: null, d: "" }]);
    const buf = Buffer.from(await blob.arrayBuffer());
    check("kitXlsx: a Blob with the xlsx MIME type", blob.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    check("kitXlsx: the bytes start with PK\\x03\\x04", buf.readUInt32LE(0) === 0x04034b50);
    const parts = unzip(buf);
    check("kitXlsx: [Content_Types].xml and xl/workbook.xml are in it", !!parts["[Content_Types].xml"] && !!parts["xl/workbook.xml"] && !!parts["xl/worksheets/sheet1.xml"]);
    check("kitXlsx: the sheet name loses forbidden characters and is cut to 31", /<sheet name="A B x{27}" /.test(parts["xl/workbook.xml"]), parts["xl/workbook.xml"]);
    const rows = sheetRows(parts["xl/worksheets/sheet1.xml"]);
    check("kitXlsx: heading row, then the data rows", rows.length === 3 && rows[0].A.text === "Name" && rows[1].A.text === "a & <b>");
    check("kitXlsx: number cell numeric, date cell a serial, empties left out", rows[1].B.v === "5" && !rows[1].B.t && rows[1].C.v === "46342" && !rows[2].B && !rows[2].C, JSON.stringify(rows[1]));
    // numeric strings in a number column, control characters, and tabs / newlines
    const b2 = kitXlsx("N", [{ title: "T", key: "t" }, { title: "Q", key: "q", type: "number" }],
      [{ t: "x\u0001y\u0008z\u001f", q: "31500000" }, { t: "a\nb\tc", q: "12.5" }, { t: "n", q: "abc" }, { t: "m", q: " 7 " }, { t: "k", q: "1e3" }, { t: "j", q: "-4" }]);
    const x2 = unzip(Buffer.from(await b2.arrayBuffer()))["xl/worksheets/sheet1.xml"];
    const r2 = sheetRows(x2);
    check("kitXlsx: a numeric string in a number column is a number cell", r2[1].B && !r2[1].B.t && r2[1].B.v === "31500000" && r2[2].B.v === "12.5" && r2[6].B.v === "-4", JSON.stringify(r2[1]));
    check("kitXlsx: a non-numeric or odd string in a number column leaves the cell empty", !r2[3].B && !r2[4].B && !r2[5].B, JSON.stringify([r2[3], r2[4], r2[5]]));
    check("kitXlsx: control characters never reach the sheet XML", !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x2) && r2[1].A.text === "xyz", JSON.stringify(r2[1].A));
    check("kitXlsx: newline and tab survive", r2[2].A.text === "a\nb\tc", JSON.stringify(r2[2].A));
    check("kitXlsx: no tool words in the writer", !/crm|client|colibri|\btr\(|console\./i.test(src));
  });

  await run("export", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    check("export: the button sits in the header row, top right, reading Download .xlsx", await page.evaluate(() => {
      const b = document.querySelector("#export-btn"), f = document.querySelector(".filters");
      return !!b && b.textContent.trim() === "Download .xlsx" && b.getBoundingClientRect().bottom <= f.getBoundingClientRect().top + 1
        && b.getBoundingClientRect().right > window.innerWidth / 2;
    }));
    // whole list, nothing filtered
    let r = await download(page);
    check("export: the file is Delardi_stock_<Tashkent date>.xlsx", r.name === `Delardi_stock_${tashkentToday()}.xlsx`, r.name);
    check("export: it holds [Content_Types].xml, xl/workbook.xml and sheet1.xml", !!r.parts["[Content_Types].xml"] && !!r.parts["xl/workbook.xml"] && !!r.parts["xl/worksheets/sheet1.xml"]);
    check("export: the sheet is called Stock", /<sheet name="Stock" /.test(r.parts["xl/workbook.xml"]));
    let rows = sheetRows(r.parts["xl/worksheets/sheet1.xml"]);
    const cols = "ABCDEFGHIJK".split("");
    check("export: the header row (EN)", cols.map((c) => rows[0][c] && rows[0][c].text).join("|") === EXPORT_EN.join("|"), JSON.stringify(rows[0]));
    check("export: no header says cost, margin or себестоимость", !rows[0].L && !/cost|margin|себестоим|purchase|landed/i.test(Object.values(rows[0]).map((c) => c.text).join(" ")));
    check("export: no cost key in the sheet at all", !/cost|margin|себестоим/i.test(r.parts["xl/worksheets/sheet1.xml"]));
    check("export: every page of the list is in it", rows.length - 1 === mock.pieces.length, rows.length - 1 + " vs " + mock.pieces.length);
    const first = mock.pieces.find((p) => p.price_uzs !== null);
    const idx = rows.findIndex((x) => x.A && x.A.text === first.serial);
    check("export: a priced piece has a numeric price cell", rows[idx].K && !rows[idx].K.t && rows[idx].K.v === String(first.price_uzs), JSON.stringify(rows[idx].K));
    const unpSerial = mock.pieces.find((p) => p.price_uzs === null).serial;
    const unp = rows.findIndex((x) => x.A && x.A.text === unpSerial);
    check("export: an unpriced piece has an empty price cell", unp > 0 && !!rows[unp].A && !rows[unp].K, JSON.stringify(rows[unp]));
    check("export: Since is a date cell, State and Category are words", rows[idx].J && !rows[idx].J.t && /^\d{5}$/.test(rows[idx].J.v) && rows[idx].I.text === WORDS[first.state] && rows[idx].G.text === categoryOf(first.category), JSON.stringify(rows[idx]));
    check("export: the button is enabled again and a toast says Saved", await page.$eval("#export-btn", (b) => !b.disabled && b.textContent.trim() === "Download .xlsx")
      && (await page.textContent("#toast")).trim() === `Saved: ${r.name}`);

    // filtered to a state: one row per filtered piece, same filters as the screen
    await page.selectOption("#f-state", "reserved");
    await settled(page);
    await page.waitForFunction(() => S.list.rows.every((x) => x.state === "reserved"));
    const want = mock.pieces.filter((p) => p.state === "reserved");
    r = await download(page);
    rows = sheetRows(r.parts["xl/worksheets/sheet1.xml"]);
    check("export: filtered to Reserved gives one row per reserved piece", rows.length - 1 === want.length && want.length > 0 && rows.slice(1).every((x) => x.I.text === "Reserved"), rows.length - 1 + " vs " + want.length);
    const ex = mock.calls.filter((c) => c.action === "export").pop();
    check("export: it asked stock-api for the same filters", ex && JSON.stringify(ex.filters.states) === '["reserved"]', JSON.stringify(ex && ex.filters));

    // preparing: disabled and worded
    mock.delay.export = 700;
    await page.click("#export-btn");
    check("export: while preparing the button is disabled and says Preparing the file…", await page.$eval("#export-btn", (b) => b.disabled && /Preparing the file…/.test(b.textContent)));
    await page.waitForEvent("download");
    mock.delay.export = 0;
    await page.waitForFunction(() => !document.querySelector("#export-btn").disabled);

    // nothing to export
    await page.selectOption("#f-state", "");
    await page.fill("#f-q", "zzzznomatch");
    await page.waitForFunction(() => S.list && !S.listBusy && S.list.rows.length === 0);
    await page.click("#export-btn");
    await page.waitForFunction(() => /Nothing to download/.test(document.querySelector("#toast").textContent));
    check("export: nothing to export says so", (await page.textContent("#toast")).trim() === "Nothing to download: no piece matches these filters." && await page.$eval("#toast", (t) => !t.classList.contains("err")));
    check("export: nothing to export leaves the button enabled", await page.$eval("#export-btn", (b) => !b.disabled));
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.list && !S.listBusy && S.list.rows.length > 0);

    // 409
    const extra = mock.pieces.slice(0, 1)[0];
    for (let i = 0; i < 5001; i++) mock.pieces.push({ ...extra, piece_id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0") });
    await page.click("#export-btn");
    await page.waitForFunction(() => /too many rows/.test(document.querySelector("#toast").textContent));
    const sentence = await page.textContent("#toast");
    check("export: 409 shows the server sentence in an error toast", /^too many rows to export \(\d+\); narrow the filters$/.test(sentence.trim()) && await page.$eval("#toast", (t) => t.classList.contains("err")), sentence);
    check("export: 409 keeps the button enabled", await page.$eval("#export-btn", (b) => !b.disabled && b.textContent.trim() === "Download .xlsx"));
    mock.pieces.length -= 5001;

    check("export: no foreign request (blob: is local), no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
    await ctx.close();
  });

  await run("export RU", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await chooseLang(page, "ru");
    check("export RU: the button reads Скачать .xlsx", (await page.textContent("#export-btn")).trim() === "Скачать .xlsx");
    await page.selectOption("#f-state", "sold");
    await settled(page);
    await page.waitForFunction(() => S.list.rows.every((x) => x.state === "sold"));
    const r = await download(page);
    const rows = sheetRows(r.parts["xl/worksheets/sheet1.xml"]);
    check("export RU: headers in Russian", "ABCDEFGHIJK".split("").map((c) => rows[0][c] && rows[0][c].text).join("|") === EXPORT_RU.join("|"), JSON.stringify(rows[0]));
    check("export RU: sheet «Склад», state in Russian", /<sheet name="Склад" /.test(r.parts["xl/workbook.xml"]) && rows[1].I.text === "Продано");
    check("export RU: no cost header", !/себестоим|cost|margin/i.test(Object.values(rows[0]).map((c) => c.text).join(" ")));
    check("export RU: toast Сохранено", (await page.textContent("#toast")).trim() === `Сохранено: ${r.name}`);
    await page.selectOption("#f-state", "");
    await page.fill("#f-q", "zzzznomatch");
    await page.waitForFunction(() => S.list && !S.listBusy && S.list.rows.length === 0);
    await page.click("#export-btn");
    await page.waitForFunction(() => /Скачивать нечего/.test(document.querySelector("#toast").textContent));
    check("export RU: nothing-to-download toast", (await page.textContent("#toast")).trim() === "Скачивать нечего: под фильтры не подходит ни одно изделие.");
    check("export RU: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------ screens (SHOTS)
  // Seven screenshots when SHOTS is set; the no-sideways-scroll check on every screen always runs.
  await run("screens", async () => {
    const quiet = (page) => page.waitForFunction(() => { const t = document.querySelector("#toast"); return !t || !t.classList.contains("show"); }, null, { timeout: 10000 });
    const snap = async (page, name, label) => {
      await quiet(page);
      await page.waitForTimeout(500);   // the toast fades out
      check(`screens: ${label} has no sideways scroll`, await noHScroll(page));
      await shot(page, name);
    };
    const pc = mock.pieces.find((q) => q.state === "in_stock" && q.price_uzs !== null);
    {
      const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
      await settled(page);
      await snap(page, "s01-list", "list 1024");
      await page.fill("#f-q", pc.serial);
      await page.waitForFunction((id) => document.querySelector(`#rows tr[data-id="${id}"]`) && !S.listBusy, pc.piece_id);
      await openId(page, pc.piece_id);
      await snap(page, "s02-piece", "piece 1024");
      await page.click('#pc-actions button[data-act="reserved"]');
      await page.fill("#pf-client", "DLD-9001");
      await page.fill("#pf-until", "2026-11-23");
      await page.fill("#pf-note", "Invented client, asked to hold until Monday.");
      await snap(page, "s03-change", "Reserve form 1024");
      await page.click("#pf-cancel");
      await back(page);
      await page.evaluate(() => { location.hash = "#/review"; });
      await page.waitForSelector("#review-list, .review, #rv-list, main", { timeout: 5000 });
      await page.waitForFunction(() => /#\/review$/.test(location.href) && !document.querySelector("#rows"));
      await page.waitForTimeout(300);
      await snap(page, "s04-review", "review 1024");
      await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
      await handedOver(page);
      await snap(page, "s05-lock", "lock 1024");
      check("screens: no foreign request, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
      await ctx.close();
    }
    {
      const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
      await settled(page);
      await snap(page, "s06-list-portrait", "list 768");
      await openId(page, pc.piece_id);
      await snap(page, "s07-piece-portrait", "piece 768");
      check("screens: portrait no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // ------------------------------------------------------------ training mode
  const trainOn = async (page) => {
    await page.click("#train-toggle");
    await page.waitForFunction(() => S.training && S.list && !S.listBusy && document.querySelector("#train-band") && document.querySelectorAll("#rows tr.prow").length > 0);
  };
  const trainId = (n) => "00000000-0000-4000-9000-" + String(n).padStart(12, "0");
  const callsOf = (name) => mock.calls.filter((c) => c.action === name);
  const confirmYes = async (page) => { await page.waitForSelector(CF + " [data-kit-ok]"); await yes(page); };

  await run("training: switch, list, stores", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    check("training: the header has a Training switch, off", await page.$eval("#train-toggle", (b) => b.textContent.trim() === "Training" && b.getAttribute("aria-pressed") === "false"));
    check("training: no band and no store filter in real stock", await page.evaluate(() => !document.querySelector("#train-band") && !document.querySelector("#f-store")));
    check("training: real stock never offers the state In transfer", !(await page.$$eval("#f-state option", (ns) => ns.map((n) => n.value))).includes("in_transfer"));
    await page.selectOption("#f-brand", "Zz Atelier");
    await settled(page);
    const before = mock.calls.length;
    await trainOn(page);
    const after = mock.calls.slice(before).map((c) => c.action);
    check("training: switching on asks train_facets and train_list, nothing real", after.includes("train_facets") && after.includes("train_list") && after.every((a) => /^train_/.test(a)), after.join(","));
    check("training: the switch is pressed and the band says what this is", await page.evaluate(() =>
      document.querySelector("#train-toggle").getAttribute("aria-pressed") === "true" && /TRAINING/.test(document.querySelector("#train-band").textContent)
      && /made-up pieces/i.test(document.querySelector("#train-band").textContent)));
    check("training: the twelve made-up pieces, filters cleared", (await rowCount(page)) === 12 && (await page.$eval("#f-brand", (n) => n.value)) === "");
    check("training: every row shows its store", (await page.$$eval("#rows td.store", (ns) => ns.map((n) => n.textContent.trim()))).filter((t) => /^Training store [AB]$/.test(t)).length === 12);
    check("training: brands are the training brands", (await page.$$eval("#f-brand option", (ns) => ns.map((n) => n.value))).join("|") === "|Training Jeweller|Training Watchmaker");
    const states = await page.$$eval("#f-state option", (ns) => ns.map((n) => n.value));
    check("training: states are the five training states", states.join("|") === "|in_stock|reserved|booked_out|damaged|in_transfer", states.join("|"));
    check("training: only the Pieces tab, no export", await page.evaluate(() => !!document.querySelector("#tab-pieces") && !document.querySelector("#tab-review") && !document.querySelector("#tab-import") && !document.querySelector("#export-btn")));
    check("training: Reset button for a manager", !!(await page.$("#train-reset")));
    check("training: one totals card, 12 pieces", norm(await page.textContent("#totals")).includes("12 pieces") && (await page.$$("#totals .tot")).length === 1);
    await page.selectOption("#f-store", "TRN-B");
    await page.waitForFunction(() => !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 4);
    const last = callsOf("train_list").pop();
    check("training: the store filter is sent as the store's code", last.filters.store === "TRN-B" && (await rowCount(page)) === 4, JSON.stringify(last.filters));
    await page.evaluate(() => { location.hash = "#/review"; });
    await page.waitForTimeout(150);
    check("training: #/review shows the training pieces, not the review queue", await page.evaluate(() => !!document.querySelector("#rows") && !document.querySelector("#rv-host")));
    check("training: fits 1024 without sideways scroll", await noHScroll(page));
    await shot(page, "t01-training-list");
    // off again: back to real stock
    const b2 = mock.calls.length;
    await page.click("#train-toggle");
    await page.waitForFunction(() => !S.training && S.list && !S.listBusy && !document.querySelector("#train-band") && document.querySelectorAll("#rows tr.prow").length === 50);
    const off = mock.calls.slice(b2).map((c) => c.action);
    check("training: switching off asks the real facets and list", off.includes("facets") && off.includes("list") && !off.some((a) => /^train_/.test(a)), off.join(","));
    check("training: off → tabs and export are back, store filter gone", await page.evaluate(() => !!document.querySelector("#tab-review") && !!document.querySelector("#tab-import") && !!document.querySelector("#export-btn") && !document.querySelector("#f-store")));
    check("training: no real piece was asked to change", callsOf("set_state").length === 0 && callsOf("resolve").length === 0 && callsOf("import").length === 0);
    check("training: no foreign request, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
    await ctx.close();
  });

  await run("training: transfer, receive, cancel, reserve", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await trainOn(page);
    await settled(page); await page.waitForTimeout(300);   // the training list has been asked for and drawn
    const b0 = mock.calls.length;
    await openId(page, trainId(1));
    check("training piece: asked through train_piece, no tabs, no origin or cost", callsOf("train_piece").length === 1 && !(await page.$("#pc-tabs"))
      && mock.calls.slice(b0).every((c) => c.action === "train_piece"), mock.calls.slice(b0).map((c) => c.action).join());
    check("training piece: the Store fact", /Store\s*Training store A/.test(norm(await page.textContent("#pc-facts"))), norm(await page.textContent("#pc-facts")));
    check("training piece: actions are Reserve, Book out, Damaged, Transfer", (await actionLabels(page)).join("|") === "Reserve|Book out|Damaged|Transfer", (await actionLabels(page)).join("|"));
    await page.click('#pc-actions button[data-act="transfer"]');
    const opts = await page.$$eval("#pf-store option", (ns) => ns.map((n) => n.value + ":" + n.textContent.trim()));
    check("transfer: only the other store can be chosen", opts.join("|") === "TRN-B:Training store B", opts.join("|"));
    await page.fill("#pf-note", "For the weekend event");
    await page.click("#pf-submit");
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("transfer: the confirmation names the piece and the store", /TRN-0001/.test(await page.textContent(CF)) && /Training store B/.test(await page.textContent(CF)));
    const tri = await cfInfo(page);
    check("transfer: the kit's confirm, Transfer's verb, the note as a line, Cancel focused", tri.title === "Send TRN-0001 to Training store B?" && tri.ok === (await page.evaluate(() => tr(ACTION_LABEL.transfer))) &&
      tri.primary && tri.focus && tri.text.includes("For the weekend event"), JSON.stringify(tri));
    check("transfer: the list of changes: the serial, the status In stock → In transfer", rowsAre(tri, [["Serial number", "", "TRN-0001"], ["Status", "In stock", "In transfer"]]), JSON.stringify(tri.rows));
    await no(page);
    check("transfer: Cancel sends nothing and keeps the form", callsOf("train_send").length === 0 && !!(await page.$("#pc-form")));
    await page.click("#pf-submit");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "In transfer");
    const send = callsOf("train_send").pop();
    check("transfer: train_send with the piece, the store code and the note", send && send.piece_id === trainId(1) && send.to_store === "TRN-B" && send.note === "For the weekend event", JSON.stringify(send));
    const hold = norm(await page.textContent("#pc-hold"));
    check("transfer: the page shows from, to and the note", /From\s*Training store A/.test(hold) && /To\s*Training store B/.test(hold) && /For the weekend event/.test(hold), hold);
    check("transfer: in transfer → Receive and Cancel transfer", (await actionLabels(page)).join("|") === "Receive|Cancel transfer", (await actionLabels(page)).join("|"));
    await back(page);
    await page.waitForFunction(() => !S.listBusy && [...document.querySelectorAll("#rows tr.prow")].some((r) => /→/.test(r.querySelector("td.store").textContent)));
    check("transfer: the list row shows where it is going", norm(await page.$eval('#rows tr[data-id="' + trainId(1) + '"] td.store', (n) => n.textContent)) === "Training store A → Training store B");
    check("transfer: a totals card for In transfer", norm(await page.textContent('#totals .tot[data-state="in_transfer"]')).includes("1 piece"));
    await openId(page, trainId(1));
    check("transfer: history says Sent with the stores", /Sent to another store/.test(norm(await page.textContent("#pc-history li"))) && /Training store A → Training store B/.test(norm(await page.textContent("#pc-history li"))), norm(await page.textContent("#pc-history li")));
    await shot(page, "t02-training-transfer");
    // receive
    await page.click('#pc-actions button[data-act="receive"]');
    await page.click("#pf-submit");
    const rci = await cfInfo(page);
    check("receive: the list of changes: the serial, the status In transfer → In stock, the store A → B", rowsAre(rci, [["Serial number", "", "TRN-0001"], ["Status", "In transfer", "In stock"], ["Store", "Training store A", "Training store B"]]), JSON.stringify(rci.rows));
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "In stock");
    check("receive: train_receive, and the piece is in the other store", callsOf("train_receive").length === 1 && /Store\s*Training store B/.test(norm(await page.textContent("#pc-facts"))) && !(await page.$("#pc-hold")));
    check("receive: history says Received", /Received/.test(norm(await page.textContent("#pc-history li"))));
    // send it back and call it back
    await page.click('#pc-actions button[data-act="transfer"]');
    check("transfer back: now only store A can be chosen", (await page.$$eval("#pf-store option", (ns) => ns.map((n) => n.value))).join("|") === "TRN-A");
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "In transfer");
    await page.click('#pc-actions button[data-act="cancel_transfer"]');
    await page.fill("#pf-note", "Sent by mistake");
    await page.click("#pf-submit");
    const cti = await cfInfo(page);
    check("cancel transfer: same lines, the list of changes In transfer → In stock", cti.text.includes("It goes back to stock in Training store B.") && cti.text.includes("Sent by mistake") &&
      rowsAre(cti, [["Serial number", "", "TRN-0001"], ["Status", "In transfer", "In stock"]]), JSON.stringify(cti));
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "In stock");
    const cancel = callsOf("train_cancel").pop();
    check("cancel: train_cancel with the note, the piece stays where it was", cancel && cancel.note === "Sent by mistake" && /Store\s*Training store B/.test(norm(await page.textContent("#pc-facts"))));
    // received by the other store behind the page's back: the refusal is shown and the panel catches up
    await page.click('#pc-actions button[data-act="transfer"]');
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "In transfer");
    mock.trainReceiveNow(trainId(1));
    await page.click('#pc-actions button[data-act="receive"]');
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#pc-notice") && document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "In stock");
    check("receive refused: the notice says why and the page shows the piece as it is", /not in transfer/.test(await page.textContent("#pc-notice")) && !(await page.$("#pc-form")));
    // the ordinary changes go to the training actions
    await back(page);
    await openId(page, trainId(2));
    await page.click('#pc-actions button[data-act="reserved"]');
    await page.fill("#pf-client", "DLD-9001");
    await page.click("#pf-submit");
    await confirmYes(page);
    await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "Reserved");
    check("training reserve: train_set_state, never set_state", callsOf("train_set_state").length === 1 && callsOf("set_state").length === 0 && callsOf("piece").length === 0);
    check("training reserve: a reserved piece cannot be transferred", (await actionLabels(page)).join("|") === "Back in stock");
    check("training: the real pieces are as they were", mock.pieces.filter((x) => x.state === "in_stock").length === 30 && mock.pieces.filter((x) => x.state === "reserved").length === 5);
    // reset
    await page.$eval("#train-reset", (b) => b.click());      // the panel's scrim covers it for a pointer; a keyboard still reaches it
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("reset: asks first, and says it only touches training", /training/i.test(await page.textContent(CF)));
    const rsi = await cfInfo(page);
    check("reset: the kit's confirm, same words, Reset on a primary button, Cancel focused", rsi.title === "Reset the training data?" && rsi.ok === "Reset" && rsi.primary && rsi.focus &&
      rsi.text.includes("Every training piece goes back to how it started. Real stock is not touched."), JSON.stringify(rsi));
    await no(page);
    check("reset: Cancel sends nothing", callsOf("train_reset").length === 0);
    await page.$eval("#train-reset", (b) => b.click());
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#piece-page") && !S.listBusy && document.querySelectorAll('#totals .tot').length === 1);
    check("reset: train_reset, page closed, twelve pieces in stock again", callsOf("train_reset").length === 1 && norm(await page.textContent("#totals")).includes("12 pieces")
      && mock.trainPieces.every((x) => x.state === "in_stock"));
    check("training actions: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("training: viewer, reload, lock, RU, stale answers", async () => {
    {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
      await settled(page);
      await trainOn(page);
      check("training viewer: sees the pieces, no Reset", (await rowCount(page)) === 12 && !(await page.$("#train-reset")));
      await openId(page, trainId(3));
      check("training viewer: no actions; the piece has its own address in Training too", !(await page.$("#pc-actions")) && await page.evaluate((i) => location.hash === "#/piece/" + i && S.training, trainId(3)));
      await back(page);
      check("training viewer: Back comes back to the training list", await page.evaluate(() => /^(#\/pieces)?$/.test(location.hash) && S.training && document.querySelectorAll("#rows tr.prow").length === 12));
      // a reload keeps the mode
      await page.reload();
      await page.waitForFunction(() => typeof S !== "undefined" && S.training && S.list && !S.listBusy && document.querySelector("#train-band"));
      check("training: a reload stays in training", (await rowCount(page)) === 12);
      // the lock leaves nothing behind, and unlocking comes back to training
      await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
      await handedOver(page);
      check("training lock: nothing kept behind the card", await page.evaluate(() => S.list === null && S.facets === null));
      await login(page, "look");
      await page.waitForFunction(() => S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 12);
      check("training: after unlocking it is still training", !!(await page.$("#train-band")) && !!(await page.$("#f-store")));
      // locked, then reloaded before unlocking: the mode is still Training after the passcode
      await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
      await handedOver(page);
      await page.reload();
      await login(page, "look");
      await page.waitForFunction(() => typeof S !== "undefined" && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length > 0);
      check("training: lock, reload, unlock stays in training", await page.evaluate(() => S.training && !!document.querySelector("#train-band") && document.querySelectorAll("#rows tr.prow").length === 12));
      check("training viewer: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    {
      const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
      await settled(page);
      await chooseLang(page, "ru");
      await settled(page);
      await trainOn(page);
      const band = norm(await page.textContent("#train-band"));
      check("training RU: the band and the switch are in Russian", /ОБУЧЕНИЕ/.test(band) && /вымышленные/i.test(band) && (await page.$eval("#train-toggle", (b) => b.textContent.trim())) === "Обучение", band);
      await openId(page, trainId(1));
      await page.click('#pc-actions button[data-act="transfer"]');
      await page.click("#pf-submit");
      await confirmYes(page);
      await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .tag").textContent.trim() === "В перемещении");
      check("training RU: actions in Russian", (await actionLabels(page)).join("|") === "Принять|Отменить перемещение", (await actionLabels(page)).join("|"));
      check("training RU: no tag wraps on the page", (await wrappedTags(page, "#piece-page")).length === 0);
      await back(page);
      await settled(page);
      check("training RU 768: no sideways scroll, no tag wraps in the list", (await noHScroll(page)) && (await wrappedTags(page, "#rows")).length === 0);
      await shot(page, "t03-training-ru-portrait");
      check("training RU: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    {
      // a training list answer that arrives after the switch back must not be drawn over real stock
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      await settled(page);
      await trainOn(page);
      mock.delay.train_list = 500;
      await page.selectOption("#f-store", "TRN-B");
      await page.click("#train-toggle");
      await page.waitForFunction(() => !S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
      await page.waitForTimeout(700);
      check("training stale: a late training answer is not drawn over real stock", (await rowCount(page)) === 50 && !(await colText(page, 0)).some((t) => /^TRN-/.test(t)));
      // and a piece page opened in training closes with the switch
      delete mock.delay.train_list;
      await trainOn(page);
      await openId(page, trainId(4));
      await page.$eval("#train-toggle", (b) => b.click());
      await page.waitForFunction(() => !S.training && !document.querySelector("#piece-page"));
      check("training: the open piece closes when the mode changes", !(await page.$("#piece-page")));
      check("training stale: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });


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
    msgs: [...n.querySelectorAll(".imp-msg")].map((m) => m.textContent.trim()) })));

  await run("import: status, in transit, new designs", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    // only Бренд, Артикул and Статус = В пути: sent, though its serial cell is empty (the heading is there)
    await page.setInputFiles("#imp-file", await makeUpload(page, "transit_bare.xlsx", [{ "Бренд": "Zz Atelier", "Артикул": "ZZ-AT-0101", "Статус": "В пути" }]));
    await page.waitForSelector("#imp-rows");
    let sent = mock.calls.filter((c) => c.action === "import").pop();
    check("transit: a row with only brand, reference and В пути is sent, without a serial", !(await page.$("#imp-err")) && sent && sent.rows.length === 1
      && sent.rows[0].extra.status === "В пути" && !("Серийный номер" in sent.rows[0].colibri) && sent.rows[0].colibri["Артикул"] === "ZZ-AT-0101", JSON.stringify(sent && sent.rows));
    let rs = await impRows(page);
    check("transit: without a shipment the row says what is missing", rs[0].tags[0] === "Error" && rs[0].msgs.join() === "A piece in transit without a serial number needs its shipment (Поставка).", rs[0].msgs.join("|"));

    // a full file: a new design of a new brand in transit without a serial, and a piece in transit that arrives
    const tp = mock.pieces.find((q) => q.state === "in_transit");
    const file = await makeUpload(page, "transit_full.xlsx", [
      { "Бренд": "Zz Newhouse", "Артикул": "ZZ-NH-0001", "Статус": "В пути", "Поставка": "ZZ-SHIP-0001", "Дата отгрузки": "20.11.2026", "Категория": "кольцо",
        "Название модели": "Zz Orbit ring", "Коллекция": "Zz Orbit", "Цена продажи, долл": 1000 },
      { "Бренд": tp.brand, "Артикул": tp.article, "Серийный номер": tp.serial }]);
    await page.setInputFiles("#imp-file", file);
    await page.waitForFunction(() => /transit_full/.test((document.querySelector("#imp-file-name") || {}).textContent || ""));
    sent = mock.calls.filter((c) => c.action === "import").pop();
    const x0 = sent.rows[0].extra;
    check("read: status, shipment, shipping date (as a date), model name and collection go to the server", x0.status === "В пути" && x0.shipment === "ZZ-SHIP-0001" && x0.shipped_on === "2026-11-20"
      && x0.model_name === "Zz Orbit ring" && x0.collection === "Zz Orbit" && x0.category === "кольцо", JSON.stringify(x0));
    rs = await impRows(page);
    check("preview: a new design shows New design, after the row's status", rs[0].tags[0] === "New piece" && rs[0].tags.includes("New design") && rs[0].cls === "imp-create", JSON.stringify(rs[0]));
    check("preview: a new brand is a warning to check its spelling", rs[0].msgs.includes("New brand: Zz Newhouse. Check the spelling."), rs[0].msgs.join("|"));
    check("preview: the piece comes in transit, with a temporary number", rs[0].msgs.includes("Will be added to Stock, in transit.") && rs[0].msgs.includes("No serial number yet: it gets a temporary number until it arrives."), rs[0].msgs.join("|"));
    check("preview: a piece in transit in the file without a status arrives", rs[1].tags[0] === "Will update" && rs[1].msgs.includes("Arrived: the piece moves to In stock."), rs[1].msgs.join("|"));
    const line = norm(await page.textContent("#imp-summary-line"));
    check("summary: names the pieces in transit, the new designs and brands, and the arrivals", line === "In transit: 1 · New designs: 1 · New brands: 1 · Arriving: 1", line);
    // Russian
    await page.evaluate(() => setLang("ru"));
    await page.waitForSelector("#imp-rows");
    rs = await impRows(page);
    const lineRu = norm(await page.textContent("#imp-summary-line"));
    check("RU: the new design, the brand warning, the transit lines and the summary", rs[0].tags.includes("Новая модель") && rs[0].msgs.includes("Новый бренд: Zz Newhouse. Проверьте написание.")
      && rs[0].msgs.includes("Будет добавлено на Склад, в пути.") && rs[1].msgs.includes("Поступило: изделие переходит в «В наличии».")
      && lineRu === "В пути: 1 · Новые модели: 1 · Новые бренды: 1 · Поступают: 1", rs[0].msgs.join("|") + " / " + lineRu);
    await page.evaluate(() => setLang("en"));
    // load
    await page.click("#imp-apply");
    await yes(page);
    await page.waitForSelector("#imp-done");
    const made = mock.pieces.find((q) => q.article === "ZZ-NH-0001");
    check("load: the piece is in transit with a temporary serial, and the piece in transit arrived", made && made.state === "in_transit" && made.serial_pending && /^T-\d{6}$/.test(made.serial) && tp.state === "in_stock",
      JSON.stringify(made && { s: made.state, n: made.serial }));
    check("load: the message says what happened, with the summary", /^Loaded: 1 added, 1 updated, 0 waiting for their pieces\./.test(norm(await page.textContent("#imp-done"))) && /In transit: 1/.test(await page.textContent("#imp-done")), await page.textContent("#imp-done"));

    // statuses the file cannot use
    await page.setInputFiles("#imp-file", await makeUpload(page, "statuses.xlsx", [
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-AT-0100", "Серийный номер": "ZZ.ST.0002", "Статус": "Lost" },
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-ZZ-9999", "Статус": "В пути", "Поставка": "ZZ-SHIP-0002" },
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-ZZ-9998", "Статус": "В пути", "Поставка": "ZZ-SHIP-0002", "Категория": "brooch" },
      { "Бренд": "Zz Atelier", "Артикул": "ZZ-ZZ-9997", "Серийный номер": "ZZ.ST.0003" }]));
    await page.waitForSelector("#imp-blocked");
    rs = await impRows(page);
    check("errors: a status the page does not know", rs[0].msgs.join() === "Status: write «В наличии», «В пути», «Под заказ», «Снят с заказа» or leave it empty.", rs[0].msgs.join("|"));
    check("errors: a new design without a category", rs[1].msgs.join() === "The Catalogue does not have this design yet. Fill in the category (Категория) to create it.", rs[1].msgs.join("|"));
    check("errors: a category the Catalogue does not know", rs[2].msgs.join() === "The category is not one the Catalogue knows (ring, necklace, earrings, bracelet, cufflinks, watch, strap, clasp).", rs[2].msgs.join("|"));
    check("waiting: a row with a serial and no category says how to create the design", rs[3].tags[0] === "Waiting for the piece"
      && rs[3].msgs.join() === "The Catalogue does not have this design yet. Fill in the category to create it; without one the row is kept and applied when the piece arrives from Colibri.", rs[3].msgs.join("|"));
    // every new code has its words, in both languages
    const CODES = ["bad_status", "order_has_serial", "no_shipment", "design_needs_category", "bad_category", "design_exists", "design_id_taken", "no_design", "design_unclear", "colour_unclear", "temp_serial"];
    const words = await page.evaluate((codes) => { const out = {}; for (const l of ["en", "ru"]) { setLang(l); out[l] = codes.map((c) => IMPORT_ERR[c] ? IMPORT_ERR[c]({}) : null); } setLang("en");
      out.wait = ["no_design", "design_unclear", "colour_unclear", "bad_category", "design_exists", "design_id_taken"].map((c) => IMPORT_PENDING[c] || null); return out; }, CODES);
    check("codes: every new error code has an English text", words.en.every((t, i) => t && t !== CODES[i] && /[a-z]/i.test(t)), JSON.stringify(words.en));
    check("codes: and a Russian one", words.ru.every((t, i) => t && /[а-яё]/i.test(t) && t !== words.en[i]), JSON.stringify(words.ru));
    check("codes: the agreed English for the reference and status codes", words.en[1] === "A to-order row is a design, not a piece: leave the serial number empty."
      && words.en[5] === "This reference already exists under another spelling of the brand or reference. Check the row." && words.en[6] === "This reference is already used by another design. Check the row.", JSON.stringify(words.en));
    check("codes: a temporary number in the serial column says so", words.en[10] === "This is a temporary number, not a serial number. Leave the serial empty or enter the real one."
      && words.ru[10] === "Это временный номер, а не серийный. Оставьте серийный номер пустым или впишите настоящий.", JSON.stringify([words.en[10], words.ru[10]]));
    check("codes: every waiting reason has its words", words.wait.every(Boolean), JSON.stringify(words.wait));
    const ruWait = await page.evaluate(() => Object.values(IMPORT_PENDING).every((t) => Object.prototype.hasOwnProperty.call(RU, t)));
    check("codes: every waiting reason has a Russian pair", ruWait);
    check("import statuses: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- the upload: To order / Off order rows (catalogue to order, task 5)
  await run("import: to order, off order", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/import" });
    await page.waitForSelector("#imp-file", { state: "attached" });
    const known = mock.pieces[0];
    const file = await makeUpload(page, "to_order.xlsx", [
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Код цвета": "ZZ1", "Цена продажи, долл": 1000, "Размер": "52, 54" },
      { "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-0001", "Статус": "Под заказ", "Категория": "кольцо" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Снят с заказа", "Код цвета": "ZZ2" }]);
    await page.setInputFiles("#imp-file", file);
    await page.waitForSelector("#imp-rows");
    const sent = mock.calls.filter((c) => c.action === "import").pop();
    check("order: the status words are sent as typed, without a serial", sent.rows[0].extra.status === "Под заказ" && sent.rows[2].extra.status === "Снят с заказа" && !("Серийный номер" in sent.rows[0].colibri), JSON.stringify(sent.rows[0]));
    let rs = await impRows(page);
    check("order: a to-order row is tagged To order, with its price and sizes", rs[0].tags.join() === "To order" && rs[0].cls === "imp-order"
      && rs[0].msgs.includes("Order price 12 500 000 so'm.") && rs[0].msgs.includes("Sizes to order: 52, 54"), JSON.stringify(rs[0]));
    check("order: a new design is tagged New design, and a price left empty is Price on request", rs[1].tags.join() === "To order,New design" && rs[1].msgs.includes("Price on request")
      && rs[1].msgs.includes("New brand: Zz Orderhouse. Check the spelling.") && !rs[1].msgs.some((m) => /^Sizes to order/.test(m)), JSON.stringify(rs[1]));
    check("order: an off-order row is tagged Off order", rs[2].tags.join() === "Off order" && rs[2].cls === "imp-order_off", JSON.stringify(rs[2]));
    let line = norm(await page.textContent("#imp-summary-line"));
    check("order: the summary line shows To order and Off order", /(^| · )To order: 2 · Off order: 1( · |$)/.test(line), line);
    check("order: the file can be loaded", !!(await page.$("#imp-apply")) && !(await page.$("#imp-blocked")));
    await page.evaluate(() => setLang("ru"));
    await page.waitForSelector("#imp-rows");
    rs = await impRows(page);
    line = norm(await page.textContent("#imp-summary-line"));
    check("order RU: tags, price lines and summary", rs[0].tags.join() === "Под заказ" && rs[0].msgs.includes("Размеры под заказ: 52, 54") && rs[1].msgs.includes("Цена по запросу")
      && rs[2].tags.join() === "Снят с заказа" && /Под заказ: 2 · Снято с заказа: 1/.test(line), JSON.stringify(rs) + line);
    await page.evaluate(() => setLang("en"));
    // F7: a new design made by a to-order row is not marked new, and the preview says so
    await page.waitForSelector("#imp-rows"); rs = await impRows(page);
    check("F7: a new design to order says it is not marked new", rs[1].msgs.includes("The design will be created in the Catalogue, not marked new.") && !rs[1].msgs.some((m) => /marked new\.$/.test(m) && !/not marked/.test(m)), JSON.stringify(rs[1]));
    check("F7: the guide says designs created by to-order rows are not marked new", /Designs created by to-order rows are not marked new\./.test(await page.textContent("#imp-guide-rules")), await page.textContent("#imp-guide-rules"));
    // F7: a load of to-order rows only says what it did, not "0 updated, 0 waiting"
    await page.click("#imp-apply"); await yes(page); await page.waitForSelector("#imp-done");
    check("F7: an order-only load says Loaded and the to-order part only", norm(await page.textContent("#imp-done")) === "Loaded. New designs: 1 · New brands: 1 · To order: 2 · Off order: 1.", await page.textContent("#imp-done"));
    // F7: the same file again: the colours already marked are No change (as on the server)
    await page.setInputFiles("#imp-file", file); await page.waitForSelector("#imp-rows");
    rs = await impRows(page);
    check("F7: a to-order row already marked the same is No change", rs[0].tags.join() === "No change" && rs[1].tags.join() === "No change", JSON.stringify(rs.slice(0, 2)));
    // F7: a new design to order without a category is refused, as on the server
    await page.setInputFiles("#imp-file", await makeUpload(page, "to_order_nocat.xlsx", [{ "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-0002", "Статус": "Под заказ" }]));
    await page.waitForSelector("#imp-blocked");
    rs = await impRows(page);
    check("F7: a new design to order without a category is an error", rs[0].msgs.join() === "The Catalogue does not have this design yet. Fill in the category (Категория) to create it.", JSON.stringify(rs[0]));
    const f7 = await page.evaluate(() => { const ks = ["The design will be created in the Catalogue, not marked new.", "Loaded.",
      "A design the Catalogue does not have is created from the row and marked new. It needs the category ({c}); the model name ({m}) and collection ({k}) are taken when given. Designs created by to-order rows are not marked new."];
      return ks.filter((k) => !Object.prototype.hasOwnProperty.call(RU, k) || !/[а-яё]/i.test(RU[k])); });
    check("F7: the new words have their Russian pairs", f7.length === 0, f7.join("|"));
    await page.evaluate(() => setLang("ru"));
    check("F7 RU: the guide line in Russian", /Модели, созданные строками «Под заказ», не отмечаются как новые/.test(await page.textContent("#imp-guide-rules")), await page.textContent("#imp-guide-rules"));
    await page.evaluate(() => setLang("en"));

    // the errors
    await page.setInputFiles("#imp-file", await makeUpload(page, "to_order_bad.xlsx", [
      { "Бренд": known.brand, "Артикул": known.article, "Серийный номер": "ZZ.OR.0001", "Статус": "Под заказ" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Поставка": "ZZ-SHIP-0003", "Код цвета": "ZZ3" },
      { "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-9999", "Статус": "Снят с заказа" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Код цвета": "ZZ4" },
      { "Бренд": known.brand, "Артикул": known.article, "Статус": "Под заказ", "Код цвета": "ZZ4" }]));
    await page.waitForSelector("#imp-blocked");
    rs = await impRows(page);
    check("order errors: a serial on a to-order row", rs[0].msgs.join() === "A to-order row is a design, not a piece: leave the serial number empty.", rs[0].msgs.join("|"));
    check("order errors: a shipment on a to-order row", rs[1].msgs.join() === "A to-order row has no shipment.", rs[1].msgs.join("|"));
    check("order errors: off order for a design the Catalogue does not have", rs[2].msgs.join() === "This design is not in the Catalogue, so there is nothing to take off order.", rs[2].msgs.join("|"));
    check("order errors: one colour named twice", rs[3].msgs.join() === "This colour is named by more than one to-order row in the file." && rs[4].msgs.join() === rs[3].msgs.join(), rs[3].msgs.join("|"));
    const words = await page.evaluate(() => { const out = {}; for (const l of ["en", "ru"]) { setLang(l); out[l] = ["order_has_serial", "order_has_shipment", "order_not_found", "order_repeated"].map((c) => IMPORT_ERR[c] ? IMPORT_ERR[c]({}) : null); } setLang("en"); return out; });
    check("order errors: Russian pairs", words.ru.every((t, i) => t && /[а-яё]/i.test(t) && t !== words.en[i]) && words.ru[1] === "В строке «Под заказ» не бывает поставки.", JSON.stringify(words.ru));
    check("order errors: status_later is gone", await page.evaluate(() => !("status_later" in IMPORT_ERR)));

    // the guide
    const guide = await page.evaluate(() => ({ steps: document.querySelector("#imp-guide-steps").textContent, rules: document.querySelector("#imp-guide-rules").textContent, cols: document.querySelector("#imp-guide-cols").textContent }));
    check("guide: the status rule names the four values", ["«В наличии»", "«В пути»", "«Под заказ»", "«Снят с заказа»"].every((w) => guide.rules.includes(w)), guide.rules);
    check("guide: a to-order row is a design, not a piece", /to-order row \(«Под заказ»\) is a design, not a piece/.test(guide.rules) && /Price on request/.test(guide.rules) && /sizes that can be ordered/.test(guide.rules), guide.rules);
    check("guide: the serial may be empty for a piece in transit and for a to-order row", /Only a piece in transit and a to-order row may leave it empty\./.test(guide.steps), guide.steps);
    check("guide: nothing says To order is unavailable", !/not available yet/.test(guide.steps + guide.rules + guide.cols), guide.rules);
    check("guide: the status column describes all four", ["«Под заказ»", "«Снят с заказа»"].every((w) => guide.cols.includes(w)), guide.cols);
    await page.evaluate(() => setLang("ru"));
    const ru = await page.evaluate(() => document.querySelector("#imp-guide-rules").textContent + document.querySelector("#imp-guide-steps").textContent);
    check("guide RU: no English left in the order wording", /Снят с заказа/.test(ru) && /Цена по запросу/.test(ru) && !/to-order|not a piece/.test(ru), ru);
    await page.evaluate(() => setLang("en"));
    // at most 500 to-order rows a file (F2): the guide says so, and the server's refusal is shown
    check("guide: a file carries at most 500 to-order rows", /at most 500 to-order rows/.test(guide.rules), guide.rules);
    await page.evaluate(() => setLang("ru"));
    check("guide RU: the 500-row limit in Russian", /не больше 500 строк/.test(await page.textContent("#imp-guide-rules")), await page.textContent("#imp-guide-rules"));
    await page.evaluate(() => setLang("en"));
    await page.setInputFiles("#imp-file", await makeUpload(page, "to_order_many.xlsx", Array.from({ length: 501 }, (_, i) => (
      { "Бренд": "Zz Orderhouse", "Артикул": "ZZ-OR-" + String(i + 1).padStart(4, "0"), "Статус": "Под заказ", "Категория": "кольцо" }))));
    await page.waitForSelector("#imp-err");
    check("order: more than 500 to-order rows is refused with the server's words", (await page.textContent("#imp-err")) === "The file has more than 500 to-order rows. Split it.", await page.textContent("#imp-err"));
    const miss = await page.evaluate(() => ["To order", "Off order", "Price on request", "Sizes to order: {s}", "To order: {n}", "Off order: {n}"].filter((k) => !Object.prototype.hasOwnProperty.call(RU, k)));
    check("order: every new word has its Russian pair", miss.length === 0, miss.join("|"));
    check("order: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- Arrived: a piece in transit is in the boutique
  await run("piece page: Arrived", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const transit = mock.pieces.filter((q) => q.state === "in_transit");
    const tq = transit[0], tp = transit[1];
    Object.assign(tp, { serial: "T-000123", serial_pending: true });
    const arriveCalls = () => mock.calls.filter((c) => c.action === "arrive");
    // the list: "No serial yet", and the temporary number still finds it
    await page.fill("#f-q", "T-000123");
    await page.waitForFunction(() => S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 1 && /T-000123/.test(JSON.stringify(S.list.rows)));
    const cell = await page.$eval("#rows tr.prow td.serial", (n) => ({ t: n.textContent.trim(), title: n.title }));
    check("list: a piece without its serial shows No serial yet", cell.t === "No serial yet" && cell.title === "T-000123", JSON.stringify(cell));
    await page.fill("#f-q", "");
    await settled(page);
    // a piece in transit with its serial: Arrived, apart from the other changes
    await openId(page, tq.piece_id);
    check("arrived: a piece in transit offers Arrived to the manage right", (await page.$$eval("#pc-arrive button", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Arrived" && (await actionLabels(page)).length === 0);
    await page.click('#pc-arrive button[data-act="arrive"]');
    await page.waitForSelector("#pc-form");
    check("arrived: with a serial on file the form asks for none", !(await page.$("#pf-serial")));
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    check("arrived: a confirm names the piece", norm(await page.textContent(".kit-confirm .kit-dlg-title")) === "Mark " + tq.serial + " as arrived?", norm(await page.textContent(".kit-confirm .kit-dlg-title")));
    const ai = await cfInfo(page);
    check("arrived: the kit's confirm, Arrived on a primary button, Cancel focused", ai.ok === "Arrived" && ai.primary && ai.focus, JSON.stringify(ai));
    check("arrived: the list of changes: the serial, the status In transit → In stock", rowsAre(ai, [["Serial number", "", tq.serial], ["Status", "In transit", "In stock"]]), JSON.stringify(ai.rows));
    const nA = arriveCalls().length;
    await no(page);
    check("arrived: Cancel sends nothing and keeps the form", arriveCalls().length === nA && !!(await page.$("#pc-form")));
    await page.click("#pf-submit");
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-form") && /In stock/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    const a1 = arriveCalls().pop();
    check("arrived: sent with the piece and no serial; the page is redrawn as in stock", a1 && a1.piece_id === tq.piece_id && !("serial" in a1) && !(await page.$("#pc-arrive"))
      && (await actionLabels(page)).join() === "Reserve,Book out,Damaged", JSON.stringify(a1));
    check("arrived: its history starts with the arrival", /Arrived/.test(await page.textContent("#pc-history li:first-child")));
    // a piece without its serial: the form asks for it, refuses an empty one, says when it is taken
    await openId(page, tp.piece_id);
    check("page: the temporary number is shown as no serial yet", /No serial yet/.test(await page.textContent("#pc-facts")));
    await page.click('#pc-arrive button[data-act="arrive"]');
    await page.waitForSelector("#pf-serial");
    const n0 = arriveCalls().length;
    await page.click("#pf-submit");
    check("arrived: an empty serial is refused on the page", (await page.textContent("#pf-err")).trim() === "Enter the serial number." && arriveCalls().length === n0 && !(await page.$(CF))
      && await page.$eval("#pf-serial", (n) => n.getAttribute("aria-invalid") === "true"));
    await page.fill("#pf-serial", mock.pieces.find((q) => q.brand === tp.brand && q.state === "in_stock").serial);
    await page.click("#pf-submit");
    await page.waitForSelector(CF + " [data-kit-ok]");
    await yes(page);
    await page.waitForFunction(() => /already on another piece/.test((document.querySelector("#pf-err") || {}).textContent || ""));
    check("arrived: a serial already on file is refused in words, the form stays", (await page.textContent("#pf-err")).trim() === "This serial number is already on another piece." && !!(await page.$("#pf-serial")) && tp.state === "in_transit");
    await page.evaluate(() => setLang("ru"));
    await page.fill("#pf-serial", "");
    await page.click("#pf-submit");
    check("arrived RU: the button and the refusal", (await page.textContent("#pf-err")).trim() === "Введите серийный номер." && /Поступило/.test(await page.textContent("#pc-form h3")));
    await page.evaluate(() => setLang("en"));
    await page.fill("#pf-serial", "ZZ.ARR.55555");
    await page.click("#pf-submit");
    await page.waitForSelector(CF + " [data-kit-ok]");
    check("arrived: the confirm names the serial entered", /ZZ\.ARR\.55555/.test(await page.textContent(CF)));
    const at = await cfInfo(page);
    check("arrived: the serial entered is a row of the list", rowsAre(at, [["Serial number", "", "ZZ.ARR.55555"], ["Status", "In transit", "In stock"]]) && at.title === "Mark ZZ.ARR.55555 as arrived?", JSON.stringify(at));
    await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-form") && /In stock/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("arrived: the serial is sent and shown", arriveCalls().pop().serial === "ZZ.ARR.55555" && /ZZ\.ARR\.55555/.test(await page.textContent("#pc-facts")) && !/No serial yet/.test(await page.textContent("#pc-facts")));
    // the server's message for a refusal it did not name is shown as it is
    check("arrived: the database's words map", await page.evaluate(() => arriveError("serial needed") === "Enter the serial number." && arriveError("The piece is not in transit.") === "The piece is not in transit."));
    // training: no Arrived, even on a piece the training store says is in transit
    await toList(page);
    await trainOn(page);
    mock.trainPieces[0].state = "in_transit";
    await openId(page, mock.trainPieces[0].piece_id);
    check("training: no Arrived", !(await page.$("#pc-arrive")));
    check("arrived: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the manage right: no Arrived
    const t = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(t.page);
    await openId(t.page, mock.pieces.find((q) => q.state === "in_transit").piece_id);
    check("rights: no Arrived without the manage right", !(await t.page.$("#pc-arrive")));
    const tk = mock.signIn("look").token;
    check("rights: the API refuses arrive without the manage right", mock.handle({ action: "arrive", token: tk, piece_id: mock.pieces.find((q) => q.state === "in_transit").piece_id })[0] === 403);
    await t.ctx.close();
  });

  // ------------------------------------------- Editor mode: status by hand and field corrections
  await run("piece page: Editor mode", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const tp = pieceOf("in_stock", (p) => p.colour === "WG" && p.barcode);
    const other = pieceOf("in_stock", (p) => p !== tp && p.brand === tp.brand && p.colour === "RG" && p.price_uzs && p.barcode);
    await openId(page, tp.piece_id);
    check("editor: the switch shows with the edit right, off at the start", (await page.textContent("#pc-editor-switch")).trim() === "Editor mode" && !(await page.$("#pc-editor-band")) && !(await page.$("#pc-edit-state")) && !(await page.$("#pc-edit-fields")));
    check("editor: S.editor starts false", await page.evaluate(() => S.editor === false));
    await page.click("#pc-editor-switch");
    check("editor: on shows the band and both blocks", /Editor mode — changes are recorded under your name/.test(await page.textContent("#pc-editor-band")) && !!(await page.$("#pc-edit-state")) && !!(await page.$("#pc-edit-fields")));
    check("editor: the normal buttons stay", (await actionLabels(page)).join() === "Reserve,Book out,Damaged");
    check("editor: the statuses offered exclude the current one", (await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).join() === ",in_transit,reserved,booked_out,damaged,not_received");
    check("editor: the status words are the page's own", (await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Choose…,In transit,Reserved,Booked out,Damaged,Not received");
    // a status change needs a note
    let n0 = editCalls("edit_state").length;
    await page.selectOption("#pe-state", "damaged");
    await page.click("#pe-state-submit");
    check("editor status: no note shows the error and sends nothing", (await page.textContent("#pe-state-err")).trim() === "Write why the status is changed." && editCalls("edit_state").length === n0 && await page.$eval("#pe-note", (n) => n.getAttribute("aria-invalid") === "true"));
    await page.selectOption("#pe-state", "reserved");
    check("editor status: Reserved asks for the client and the date", !!(await page.$("#pe-client")) && !!(await page.$("#pe-until")));
    await page.selectOption("#pe-state", "damaged");
    check("editor status: Damaged asks for neither", !(await page.$("#pe-client")) && !(await page.$("#pe-until")));
    await page.fill("#pe-note", "Counted by hand");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    const c1 = editCalls("edit_state").pop();
    check("editor status: edit_state sent with the state and the note, the page redrawn from the answer", c1.piece_id === tp.piece_id && c1.state === "damaged" && c1.note === "Counted by hand" && !("client_id" in c1) && tp.state === "damaged"
      && /Counted by hand/.test(await page.textContent("#pc-history li:first-child")) && !!(await page.$("#pc-editor-band")), JSON.stringify(c1));
    check("editor status: the new status is not offered again, the old one is", (await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).includes("in_stock") && !(await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).includes("damaged"));
    await page.selectOption("#pe-state", "reserved");
    await page.fill("#pe-client", "dld-9001");
    await page.fill("#pe-until", "2026-12-24");
    await page.fill("#pe-note", "Held for the client");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    const c2 = editCalls("edit_state").pop();
    check("editor status: client and until are sent for Reserved", c2.client_id === "dld-9001" && c2.until === "2026-12-24", JSON.stringify(c2));
    // a refusal shows in its block
    await page.selectOption("#pe-state", "booked_out");
    await page.fill("#pe-client", "DLD-0000");
    await page.fill("#pe-note", "x");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /No client with that reference/.test((document.querySelector("#pe-state-err") || {}).textContent || ""));
    check("editor status: a 409 is shown in the Status block", !!(await page.$("#pc-edit-state #pe-state-err:not([hidden])")));
    // field corrections (the refused status is still typed: the question, answered Leave)
    await openId(page, other.piece_id, true);
    check("editor: the switch survives opening another piece", !!(await page.$("#pc-editor-band")) && !!(await page.$("#pc-edit-fields")));
    check("editor fields: the inputs start with the piece's values", await page.$eval("#pe-serial", (n) => n.value) === other.serial && await page.$eval("#pe-barcode", (n) => n.value) === other.barcode
      && await page.$eval("#pe-price", (n) => n.value) === String(other.price_uzs));
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length >= 3);
    check("editor fields: the colour select comes from edit_options, with the piece's colour chosen", editCalls("edit_options").length >= 1 && (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "White gold,Yellow gold,Rose gold"
      && await page.$eval("#pe-colour", (n) => n.value) === "ZV-" + other.colour);
    n0 = editCalls("edit_piece").length;
    await page.click("#pe-fields-submit");
    check("editor fields: nothing changed sends nothing and says so", editCalls("edit_piece").length === n0 && (await page.textContent("#pe-fields-err")).trim() === "Nothing to change.");
    await page.fill("#pe-barcode", "ZZ-NEW-BARCODE");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-NEW-BARCODE/.test(document.querySelector("#pc-facts").textContent));
    const c3 = editCalls("edit_piece").pop();
    check("editor fields: only the edited field is sent", JSON.stringify(c3.fields) === JSON.stringify({ barcode: "ZZ-NEW-BARCODE" }) && c3.piece_id === other.piece_id, JSON.stringify(c3));
    const line = norm(await page.textContent("#pc-history li:first-child"));
    check("history: the correction shows as a line with the person and date", /^.*Barcode: \d+ → ZZ-NEW-BARCODE/.test(line) && /Stock Manager/.test(line), line);
    check("history: the change line sits in the History list, merged by time", (await page.$$eval("#pc-history li", (ns) => ns.length)) === 2 && (await page.$$eval("#pc-history li.pc-change", (ns) => ns.length)) === 1 && /Barcode:/.test(await page.textContent("#pc-history li:first-child")) && !!(await page.$("#pc-changes")));
    check("history: a change that is not manual is not shown", await page.evaluate(() => { const d = JSON.parse(JSON.stringify(S.pc.d)); d.changes.push({ at: "2026-01-01T00:00:00Z", field: "price", old_value: "1", new_value: "2", source: "colibri", actor: null }); return historyNodes(d).length === 2; }));
    check("history: photo actions read as words, in both languages, with no arrow", await page.evaluate(() => {
      const d = JSON.parse(JSON.stringify(S.pc.d)); const at = "2026-01-02T00:00:00Z"; d.events = [];
      d.changes = [{ at, field: "photo", old_value: null, new_value: "added", source: "manual", actor: "ZZ Editor" },
        { at, field: "photo", old_value: null, new_value: "main", source: "manual", actor: "ZZ Editor" },
        { at, field: "photo", old_value: "removed", new_value: null, source: "manual", actor: "ZZ Editor" }];
      const t = () => historyNodes(d).map((n) => n.querySelector(".ev-move").textContent.trim());
      const en = t(); const was = LANG; LANG = "ru"; const ru = t(); LANG = was;
      return en.join("|") === "Photo added|Main photo changed|Photo removed" && ru.join("|") === "Фото добавлено|Главное фото изменено|Фото удалено";
    }));
    // empty clears; serial cannot be emptied; a number for the price; colour and a date
    await page.fill("#pe-barcode", "");
    await page.fill("#pe-serial", "");
    await page.fill("#pe-price", "7000.5");
    await page.click("#pe-fields-submit");
    check("editor fields: a price that is not a whole number is refused on the page", (await page.textContent("#pe-fields-err")).trim() === "The price must be a whole number of soums." && editCalls("edit_piece").pop() === c3);
    await page.fill("#pe-price", "7 000 000");
    await page.selectOption("#pe-colour", "ZV-YG");
    await page.fill("#pe-arrived", "2026-11-20");
    await page.click("#pe-fields-submit");
    if (Math.abs(7000000 - other.price_uzs) * 10 > other.price_uzs * 3) await yes(page);   // a change of more than 30% asks first
    await page.waitForFunction(() => /Yellow|YG/.test(document.querySelector("#pc-facts").textContent));
    const c4 = editCalls("edit_piece").pop();
    check("editor fields: an emptied input sends null, an emptied serial is not sent, the price is a number", JSON.stringify(c4.fields) === JSON.stringify({ barcode: null, price_uzs: 7000000, arrived_on: "2026-11-20", variant_id: "ZV-YG" }), JSON.stringify(c4.fields));
    check("history: price lines use the money format", /Price: .* → 7 000 000/.test(norm(await page.textContent("#pc-history"))) || /Price: .*7[\s ]000[\s ]000/.test(await page.textContent("#pc-history")));
    check("history: an empty new value shows as a dash", /Barcode: ZZ-NEW-BARCODE → —/.test(norm(await page.textContent("#pc-history"))));
    // a refusal of the serial uses the arrive wording
    const clash = pieceOf("in_stock", (p) => p !== other && p.brand === other.brand);
    await page.fill("#pe-serial", clash.serial);
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /already on another piece/.test((document.querySelector("#pe-fields-err") || {}).textContent || ""));
    check("editor fields: a 409 is shown in the Correct details block, in the page's words", (await page.textContent("#pe-fields-err")).trim() === "This serial number is already on another piece." && !!(await page.$("#pc-edit-fields #pe-fields-err:not([hidden])")));
    // design: search, pick, save
    await page.fill("#pe-serial", other.serial);
    await page.fill("#pe-design-q", "zz-");
    await page.click("#pe-design-go");
    await page.waitForSelector("#pe-design option[value^='ZM-']", { state: "attached" });
    check("editor design: the search asks edit_options with the text", editCalls("edit_options").pop().q === "zz-" && (await page.$$eval("#pe-design option[value^='ZM-']", (ns) => ns.length)) >= 2);
    const dsgs = (await page.$$eval("#pe-design option[value^='ZM-']", (ns) => ns.map((n) => n.value))).filter((v) => v !== other.model_id);
    const multi = dsgs.find((v) => !/[13579]$/.test(v)), single = dsgs.find((v) => /[13579]$/.test(v));
    await page.selectOption("#pe-design", multi);
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length === 4 && !document.querySelector("#pe-colour").disabled);
    check("editor design: a chosen design asks for its colours (edit_options with model_id) and fills the colour select", editCalls("edit_options").pop().model_id === multi
      && (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Choose the colour,White gold,Yellow gold,Rose gold" && await page.$eval("#pe-colour", (n) => n.value) === "");
    n0 = editCalls("edit_piece").length;
    await page.click("#pe-fields-submit");
    check("editor design: several colours and none chosen sends nothing and says so, in the block", editCalls("edit_piece").length === n0 && (await page.textContent("#pe-fields-err")).trim() === "Choose the colour." && !!(await page.$("#pc-edit-fields #pe-fields-err:not([hidden])")));
    await page.selectOption("#pe-design", single);
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length === 1 && !document.querySelector("#pe-colour").disabled);
    check("editor design: a design with one colour has it chosen", await page.$eval("#pe-colour", (n) => n.value) === "ZV-WG");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-EDT-NONE|ZZ-[A-Z]{2}-/.test(document.querySelector("#pc-facts").textContent) && !document.querySelector("#pe-design"));
    const c5 = editCalls("edit_piece").pop();
    check("editor design: model_id and variant_id are sent together, and the page is redrawn", c5.fields.model_id === single && c5.fields.variant_id === "ZV-WG" && Object.keys(c5.fields).length === 2 && other.model_id === single && other.variant_id === "ZV-WG", JSON.stringify(c5));
    check("history: the design and colour changes show the article and the colour code, not ids", /Design: ZZ-[A-Z]{2}-\d+ → ZZ-[A-Z]{2}-\d+/.test(await page.textContent("#pc-history")) && /Colour: [A-Z]{2} → [A-Z]{2}/.test(await page.textContent("#pc-history")) && !/ZV-|ZM-/.test(await page.textContent("#pc-history")), await page.textContent("#pc-history"));
    // a piece that is sold: three inputs, no Status block
    const sold = pieceOf("sold");
    await openId(page, sold.piece_id);
    check("editor sold: no Status block, and only barcode, size and colour", !(await page.$("#pc-edit-state")) && (await page.$$eval("#pc-edit-fields input, #pc-edit-fields select", (ns) => ns.map((n) => n.id))).join() === "pe-barcode,pe-size,pe-colour", (await page.$$eval("#pc-edit-fields input, #pc-edit-fields select", (ns) => ns.map((n) => n.id))).join());
    await page.fill("#pe-size", "ZZ-58");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-58/.test(document.querySelector("#pc-facts").textContent));
    check("editor sold: only the size is sent", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ size: "ZZ-58" }));
    check("editor: no script errors", errors.length === 0, errors.join(" | "));
    // switch off
    await page.click("#pc-editor-switch");
    check("editor: off removes the band and the blocks", !(await page.$("#pc-editor-band")) && !(await page.$("#pc-edit-state")) && !(await page.$("#pc-edit-fields")));
    await page.click("#pc-editor-switch");
    // Russian
    await page.evaluate(() => setLang("ru"));
    const ru = await page.evaluate(() => [document.querySelector("#pc-editor-switch").textContent, document.querySelector("#pc-editor-band").textContent, document.querySelector("#pc-edit-fields h3").textContent].join("|"));
    check("editor RU: the switch, the band and the block heading are in Russian", !/[A-Za-z]{4}/.test(ru), ru);
    await page.evaluate(() => setLang("en"));
    const src = fs.readFileSync(path.join(__dirname, "..", "editor.js"), "utf8");
    const words = [...new Set([...src.matchAll(/\btr\("([^"]+)"/g)].map((m) => m[1]))];
    const missing = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), words);
    const labels = await page.evaluate(() => Object.values(ED_FIELD).concat(Object.values(ED_CHANGE), ["Colour", "Design"]));
    const missing2 = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), labels);
    check("editor RU: every new English string has its Russian pair", words.length > 10 && missing.length === 0 && missing2.length === 0, missing.concat(missing2).join(" | "));
    await ctx.close();
    // a reload: off again, and nothing in storage
    const r = await setup(browser, { width: 1024, height: 768 });
    await settled(r.page);
    await openId(r.page, tp.piece_id);
    check("editor: after a reload it is off, and never stored", await r.page.evaluate(() => S.editor === false && !/editor/i.test(JSON.stringify(Object.entries(localStorage)) + JSON.stringify(Object.entries(sessionStorage)))) && !(await r.page.$("#pc-editor-band")));
    await r.ctx.close();
    // no edit right: no switch; training: no switch
    const t = await setup(browser, { width: 1024, height: 768 }, { pass: "nocrm" });
    await settled(t.page);
    await openId(t.page, tp.piece_id);
    check("editor rights: no switch without the edit right", !(await t.page.$("#pc-editor-switch")) && !(await t.page.$("#pc-edit-state")));
    check("editor rights: the API refuses the actions without the edit right", ["edit_state", "edit_piece", "edit_options"].every((a) => mock.handle({ action: a, token: mock.signIn("nocrm").token, piece_id: tp.piece_id, state: "damaged", note: "x", fields: { size: "1" } })[0] === 403));
    await t.ctx.close();
    const tr2 = await setup(browser, { width: 1024, height: 768 });
    await settled(tr2.page);
    await trainOn(tr2.page);
    await openId(tr2.page, mock.trainPieces[0].piece_id);
    check("editor rights: no switch in training", !(await tr2.page.$("#pc-editor-switch")));
    await tr2.ctx.close();
  });

  await run("piece page: Editor mode, arrival document", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const dp = pieceOf("in_stock", (p) => p.shipment && p.arrived && p.barcode);
    const np = pieceOf("in_stock", (p) => p !== dp && p.shipment && p.arrived && p.barcode);
    dp.arrival_doc = true;
    await openId(page, dp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pe-shipment");
    check("editor arrival: a piece with an arrival document shows no Arrival date field", !(await page.$("#pe-arrived")) && !!(await page.$("#pe-shipped")));
    await page.fill("#pe-shipment", "ZZ-SHIP-DOC");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-SHIP-DOC/.test(document.body.textContent));
    const c = editCalls("edit_piece").pop();
    check("editor arrival: a save sends the other fields and never arrived_on", !!c && c.piece_id === dp.piece_id && JSON.stringify(c.fields) === JSON.stringify({ shipment: "ZZ-SHIP-DOC" }));
    const refused = mock.handle({ action: "edit_piece", token: mock.signIn("demo").token, piece_id: dp.piece_id, fields: { arrived_on: "2026-01-05", size: "99" } });
    check("editor arrival: the server refuses it too, applying nothing", refused[0] === 409 && /arrival document/.test(JSON.stringify(refused[1])) && dp.size !== "99", JSON.stringify(refused));
    dp.arrival_doc = false;
    await openId(page, np.piece_id);
    await page.waitForSelector("#pe-shipment");
    check("editor arrival: a piece without one keeps the field", !!(await page.$("#pe-arrived")));
    check("editor arrival: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, current values", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const sp = pieceOf("in_stock", (p) => p.shipment && p.arrived && p.barcode);
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    check("editor values: the shipment and the arrival date come from the piece", await page.$eval("#pe-shipment", (n) => n.value) === sp.shipment && await page.$eval("#pe-arrived", (n) => n.value) === sp.arrived);
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    check("editor values: the colour is the piece's variant", await page.$eval("#pe-colour", (n) => n.value) === sp.variant_id);
    await page.fill("#pe-barcode", "ZZ-BC-1");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-BC-1/.test(document.querySelector("#pc-facts").textContent));
    check("editor values: an unchanged shipment, date and colour are not sent", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ barcode: "ZZ-BC-1" }));
    await page.fill("#pe-shipment", "");
    await page.fill("#pe-arrived", "");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => document.querySelector("#pe-shipment").value === "" && /Shipment: ZZ-SHIP/.test(document.querySelector("#pc-history").textContent));
    check("editor values: an emptied shipment and date are sent as null", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ shipment: null, arrived_on: null }) && sp.shipment === null);
    check("editor values: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, one request at a time", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const sp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.shipped_on === null);
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    // a slow edit_piece: the status button is disabled meanwhile; the status answer keeps what was typed in the other block
    mock.delay.edit_piece = 700;
    await page.fill("#pe-barcode", "ZZ-SLOW-1");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => document.querySelector("#pe-fields-submit").disabled);
    check("editor busy: while edit_piece is pending both buttons are disabled", await page.$eval("#pe-state-submit", (n) => n.disabled) && await page.$eval("#pe-fields-submit", (n) => n.disabled));
    const before = editCalls("edit_state").length;
    await page.evaluate(() => submitEditState());
    check("editor busy: a second request is not started", editCalls("edit_state").length === before);
    await page.waitForFunction(() => /ZZ-SLOW-1/.test(document.querySelector("#pc-facts").textContent));
    delete mock.delay.edit_piece;
    check("editor busy: the buttons are enabled again", !(await page.$eval("#pe-state-submit", (n) => n.disabled)) && !(await page.$eval("#pe-fields-submit", (n) => n.disabled)));
    await page.fill("#pe-size", "ZZ-S9");
    await page.selectOption("#pe-state", "damaged");
    await page.fill("#pe-note", "Chipped");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("editor busy: a status change leaves the unsaved details input alone", await page.$eval("#pe-size", (n) => n.value) === "ZZ-S9" && await page.$eval("#pe-barcode", (n) => n.value) === "ZZ-SLOW-1");
    // a refusal in the details block survives a successful status change
    await page.fill("#pe-serial", mock.pieces.find((q) => q !== sp && q.brand === sp.brand && q.state === "in_stock").serial);
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /already on another piece/.test((document.querySelector("#pe-fields-err") || {}).textContent || ""));
    await page.selectOption("#pe-state", "in_stock");
    await page.fill("#pe-note", "Fine again");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("editor busy: the other block keeps its error and its input", /already on another piece/.test(await page.textContent("#pe-fields-err")) && await page.$eval("#pe-size", (n) => n.value) === "ZZ-S9");
    check("editor busy: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- Editor mode: photos of the design colour
  await run("piece page: Editor mode, photos", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const calls = (a) => mock.calls.filter((c) => c.action === a);
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(200)]).toString("base64");
    const imgs = () => page.$$eval("#pc-photos li img", (ns) => ns.map((n) => n.getAttribute("src")));
    const ids = () => page.$$eval("#pc-photos li", (ns) => ns.map((n) => Number(n.getAttribute("data-photo"))));
    const err = async () => norm(await page.textContent("#pc-photos-err"));
    const stub = (extra) => page.evaluate(([w, extra]) => { window.__shrunk = 0; window.shrinkPhoto = async () => { window.__shrunk++; if (extra === "throw") throw new Error("bad"); return { full_b64: w, thumb_b64: w, width: 1200, height: 800 }; }; }, [WEBP, extra]);
    const png = (name, size) => ({ name, mimeType: "image/png", buffer: Buffer.alloc(size, 1) });
    // the real shrinkPhoto, in the browser: a 2000 x 1000 picture comes out 1200 x 600 and 400 x 200, both the same format; a small one is not enlarged
    const real = await page.evaluate(async () => {
      const make = async (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").fillRect(0, 0, w, h);
        return new File([await new Promise((r) => c.toBlob(r, "image/png"))], "x.png", { type: "image/png" }); };
      const dim = async (b64) => { const b = await createImageBitmap(await (await fetch("data:application/octet-stream;base64," + b64)).blob()); return [b.width, b.height]; };
      const big = await shrinkPhoto(await make(2000, 1000)), small = await shrinkPhoto(await make(300, 200));
      const head = (b64) => atob(b64.slice(0, 24));
      return { big: [big.width, big.height, await dim(big.full_b64), await dim(big.thumb_b64), head(big.full_b64).slice(8, 12), head(big.thumb_b64).slice(8, 12), /^data:/.test(big.full_b64)],
        small: [small.width, small.height, await dim(small.full_b64), await dim(small.thumb_b64)] };
    });
    check("photos: shrinkPhoto makes 1200 and 400 pictures, same format, no data: prefix", JSON.stringify(real.big) === JSON.stringify([1200, 600, [1200, 600], [400, 200], "WEBP", "WEBP", false]), JSON.stringify(real.big));
    check("photos: shrinkPhoto never enlarges a smaller picture", JSON.stringify(real.small) === JSON.stringify([300, 200, [300, 200], [300, 200]]), JSON.stringify(real.small));
    // a browser whose WebP toBlob gives null: both pictures come back as JPEG, and the next photo does not try WebP again
    const nowebp = await page.evaluate(async () => {
      const make = async (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").fillRect(0, 0, w, h);
        return new File([await new Promise((r) => c.toBlob(r, "image/png"))], "x.png", { type: "image/png" }); };
      const f = await make(900, 600);
      const orig = HTMLCanvasElement.prototype.toBlob, asked = [], sizes = [];
      HTMLCanvasElement.prototype.toBlob = function (cb, type, q) {
        asked.push(type);
        const c = this;
        if (type === "image/webp") return setTimeout(() => { sizes.push(c.width + "x" + c.height); cb(null); }, 0);
        return orig.call(this, (b) => { sizes.push(c.width + "x" + c.height); cb(b); }, type, q);
      };
      const freed = [];
      try {
        phWebp = null;
        const a = await shrinkPhoto(f), n1 = asked.length;
        const b = await shrinkPhoto(f);
        const head = (b64) => [...atob(b64.slice(0, 8))].slice(0, 3).map((ch) => ch.charCodeAt(0).toString(16)).join(" ");
        return { first: [head(a.full_b64), head(a.thumb_b64), a.width, a.height], asked1: asked.slice(0, n1), asked2: asked.slice(n1), webp: phWebp,
          second: [head(b.full_b64), head(b.thumb_b64)], sizes };
      } finally { HTMLCanvasElement.prototype.toBlob = orig; phWebp = null; }
    });
    check("photos: WebP toBlob gives null → both pictures are JPEG", JSON.stringify(nowebp.first) === JSON.stringify(["ff d8 ff", "ff d8 ff", 900, 600]), JSON.stringify(nowebp));
    check("photos: whether WebP is written is decided once: the next photo goes straight to JPEG", nowebp.asked1.filter((t) => t === "image/webp").length === 1
      && nowebp.asked2.length === 2 && nowebp.asked2.every((t) => t === "image/jpeg") && nowebp.webp === false, JSON.stringify(nowebp));
    // each canvas is emptied once its picture is out (iPad memory): the size seen by toBlob is the picture's, then 0 x 0
    const freedCanvas = await page.evaluate(async () => {
      const make = async (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").fillRect(0, 0, w, h);
        return new File([await new Promise((r) => c.toBlob(r, "image/png"))], "x.png", { type: "image/png" }); };
      const f = await make(500, 300);
      const orig = HTMLCanvasElement.prototype.toBlob, seen = [];
      HTMLCanvasElement.prototype.toBlob = function (cb, type, q) { const c = this; return orig.call(this, (b) => { cb(b); setTimeout(() => seen.push(c.width + "x" + c.height), 0); }, type, q); };
      try { await shrinkPhoto(f); await new Promise((r) => setTimeout(r, 20)); return seen; } finally { HTMLCanvasElement.prototype.toBlob = orig; }
    });
    check("photos: each canvas is set to 0 x 0 after its picture is exported", freedCanvas.length === 2 && freedCanvas.every((x) => x === "0x0"), JSON.stringify(freedCanvas));
    // a camera JPEG stored sideways with EXIF orientation 6 (made here, a few hundred bytes) comes out upright: taller than wide
    const exif = await page.evaluate(async () => {
      const c = document.createElement("canvas"); c.width = 40; c.height = 20;
      const g = c.getContext("2d"); g.fillStyle = "#c00"; g.fillRect(0, 0, 40, 20);
      const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", 0.5))).arrayBuffer());
      // APP1 "Exif": big-endian TIFF, one IFD entry, tag 0x0112 (Orientation), SHORT, 1 value: 6 (turn 90° clockwise)
      const app1 = [0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
        0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
      const bytes = new Uint8Array(jpg.length + app1.length);
      bytes.set(jpg.subarray(0, 2)); bytes.set(app1, 2); bytes.set(jpg.subarray(2), 2 + app1.length);
      const file = new File([bytes], "zz-turned.jpg", { type: "image/jpeg" });
      // what this browser does with EXIF on its own: an <img> of the file
      const url = URL.createObjectURL(file), img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      URL.revokeObjectURL(url);
      const out = await shrinkPhoto(file);
      return { size: bytes.length, img: [img.naturalWidth, img.naturalHeight], out: [out.width, out.height] };
    });
    if (exif.img[0] < exif.img[1]) {
      check("photos: a JPEG with EXIF orientation 6 comes out upright (width < height)", exif.out[0] < exif.out[1] && exif.size < 1000, JSON.stringify(exif));
    } else {
      check("photos: this test browser does not honour EXIF orientation, so the upright test cannot be expressed here", true, JSON.stringify(exif));
    }
    await stub();
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main");
    check("photos: no Photos block outside editor mode (the read-only strip asked once)", !(await page.$("#pc-photos")) && calls("photos").length === 1);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    const own = mock.photos.filter((x) => x.model_id === sp.model_id && x.variant_id === sp.variant_id).sort((a, b) => a.ord - b.ord);
    const all = mock.photos.filter((x) => x.model_id === sp.model_id && x.variant_id === null);
    check("photos: the block asks photos for the piece and lists the colour's photos, then the design's", calls("photos").length === 1 && calls("photos")[0].piece_id === sp.piece_id
      && (await ids()).join() === own.concat(all).map((x) => x.id).join(), (await ids()).join());
    check("photos: thumbnails are the thumb path under photo_base, lazy, empty alt", (await imgs())[0] === mock.PHOTO_BASE + own[0].path_thumb
      && await page.$$eval("#pc-photos li img", (ns) => ns.every((n) => n.getAttribute("loading") === "lazy" && n.getAttribute("alt") === "")));
    check("photos: the explaining line", /Photos belong to the design's colour: they show for every piece of this colour, in Stock, the Catalogue and Sales\./.test(await page.textContent("#pc-photos")));
    check("photos: the line that says what Main is", /The main photo is the one the lists show for this design\./.test(await page.textContent("#pc-photos")));
    check("photos: the first is Main (no Make main), the others offer Make main and Remove", norm(await page.textContent("#pc-photos li:nth-child(1) .ph-tag")) === "Main" && !(await page.$("#pc-photos li:nth-child(1) [data-photo-main]"))
      && !!(await page.$("#pc-photos li:nth-child(1) [data-photo-remove]")) && (await page.$$("#pc-photos [data-photo-main]")).length === 3 && (await page.$$("#pc-photos [data-photo-remove]")).length === 4);
    check("photos: a photo without a colour is labelled All colours, can be made main and removed", norm(await page.textContent("#pc-photos li:nth-child(4) .ph-tag")) === "All colours"
      && !!(await page.$("#pc-photos li:nth-child(4) [data-photo-main]")) && !!(await page.$("#pc-photos li:nth-child(4) [data-photo-remove]")));
    check("photos: Add photo is a file input that offers the camera and the library", await page.$eval("#pc-photo-add", (n) => n.type === "file" && n.getAttribute("accept") === "image/*" && !n.disabled) && /Add photo/.test(await page.textContent("#pc-photos")));
    await page.selectOption("#pe-state", "damaged");
    // a status chosen and not submitted: switching off asks (ui/unsaved.js), answered Leave
    await page.click("#pc-editor-switch"); await yes(page); await page.waitForFunction(() => !S.editor); await page.click("#pc-editor-switch");
    check("photos: a redraw and the mode switched off and on do not ask again", calls("photos").length === 1 && (await ids()).length === 4);
    // make main
    const third = own[2].id;
    await page.click(`#pc-photos [data-photo-main="${third}"]`); await yes(page);
    await page.waitForFunction((i) => document.querySelector("#pc-photos li").getAttribute("data-photo") === String(i), third);
    check("photos: Make main sends photo_main and redraws from the answer", calls("photo_main").pop().photo_id === third && calls("photo_main").pop().piece_id === sp.piece_id
      && norm(await page.textContent("#pc-photos li:nth-child(1) .ph-tag")) === "Main" && (await ids()).join() === [third, own[0].id, own[1].id, all[0].id].join(), (await ids()).join());
    // the new line is in the page's History without reopening it
    await page.waitForFunction(() => /Main photo changed/.test((document.querySelector("#pc-history") || {}).textContent || ""));
    check("photos: Make main puts 'Main photo changed' into History without reopening the page", (await page.$$eval("#pc-history li.pc-change", (ns) => ns.filter((n) => /Main photo changed/.test(n.textContent)).length)) === 1);
    const mainIds = () => page.$$eval("#pc-photos li", (ns) => ns.filter((n) => [...n.querySelectorAll(".ph-tag")].some((t) => t.textContent.trim() === "Main")).map((n) => Number(n.getAttribute("data-photo"))));
    const offers = () => page.$$eval("#pc-photos [data-photo-main]", (ns) => ns.map((n) => Number(n.getAttribute("data-photo-main"))));
    check("photos: the Main tag is on the photo whose thumb is main_thumb, and only there", (await mainIds()).join() === String(third) && mock.mainOf(sp.model_id) === own[2].path_thumb);
    // Make main on the lone All colours photo, which is not main: photo_main, and the tag moves to it; All colours stays
    await page.click(`#pc-photos [data-photo-main="${all[0].id}"]`); await yes(page);
    await page.waitForFunction((i) => [...document.querySelectorAll(`#pc-photos li[data-photo="${i}"] .ph-tag`)].some((t) => t.textContent.trim() === "Main"), all[0].id);
    check("photos: Make main on the All colours photo sends photo_main and the Main tag moves to it", calls("photo_main").pop().photo_id === all[0].id
      && (await mainIds()).join() === String(all[0].id) && mock.mainOf(sp.model_id) === all[0].path_thumb, (await mainIds()).join());
    check("photos: the main All colours photo keeps its All colours tag and has no Make main; the others offer it",
      (await page.$$eval(`#pc-photos li[data-photo="${all[0].id}"] .ph-tag`, (ns) => ns.map((n) => n.textContent.trim()).join())) === "Main,All colours"
      && (await offers()).join() === [third, own[0].id, own[1].id].join(), (await offers()).join());
    // remove: asks first
    await page.click(`#pc-photos [data-photo-remove="${own[0].id}"]`);
    const pi = await cfInfo(page);
    check("photos: Remove asks first, on the kit's confirm, and sends nothing", pi.n === 1 && pi.title === "Remove this photo?" && pi.text.includes("This cannot be undone.") && calls("photo_remove").length === 0, JSON.stringify(pi));
    check("photos: the question has Remove photo (danger) and Keep photo (focused)", pi.ok === "Remove photo" && pi.danger && pi.cancel === "Keep photo" && pi.focus && pi.rows.length === 0, JSON.stringify(pi));
    check("photos: the question for a colour photo has no All colours line", !/Shown for every colour of this design\./.test(pi.text));
    await no(page);
    check("photos: Keep photo closes the question and sends nothing", !(await page.$(CF)) && calls("photo_remove").length === 0 && (await ids()).length === 4);
    await page.click(`#pc-photos [data-photo-remove="${all[0].id}"]`);
    const pa = await cfInfo(page);
    check("photos: removing an All colours photo says it is shown for every colour", pa.title === "Remove this photo?" && pa.text.includes("This cannot be undone.") && pa.text.includes("Shown for every colour of this design."), JSON.stringify(pa));
    await page.keyboard.press("Escape");
    await page.waitForSelector(CF, { state: "detached" });
    check("photos: Escape is Keep photo: nothing sent", calls("photo_remove").length === 0 && (await ids()).length === 4);
    await page.click(`#pc-photos [data-photo-remove="${own[0].id}"]`);
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#pc-photos li").length === 3);
    check("photos: Remove photo sends photo_remove and redraws from the answer", calls("photo_remove").pop().photo_id === own[0].id && !(await ids()).includes(own[0].id) && !(await page.$(CF)));
    await page.waitForFunction(() => /Photo removed/.test((document.querySelector("#pc-history") || {}).textContent || ""));
    check("photos: Remove photo puts 'Photo removed' into History without reopening the page", (await page.$$eval("#pc-history li.pc-change", (ns) => ns.filter((n) => /Photo removed/.test(n.textContent)).length)) === 1);
    check("photos: removing a photo that is not main keeps the main", (await mainIds()).join() === String(all[0].id));
    // the viewer's copy follows a photo change: after saving a field (the Editor block starts afresh from that copy)
    // the photos are the ones the last answer gave, not an older list, and nothing is asked again
    {
      const before = (await ids()).length, asked = calls("photos").length;
      await page.evaluate(() => {
        const pc = S.pc, p = pc.d.piece, ph = pc.ed.ph;
        pc.vw = { key: p.model_id + "/" + p.variant_id, list: ph.list.slice(), base: ph.base, main: ph.main, loading: false, err: null };
        phTake(ph, { photos: ph.list.slice(1), main_thumb: ph.main, photo_base: ph.base });   // an answer with one photo fewer
        pc.ed = null; renderPiece();                                                           // what saving a field does
      });
      await page.waitForSelector("#pc-photos li"); await page.waitForTimeout(300);
      check("photos: after saving a field the photos are the latest, not an older list", (await ids()).length === before - 1 && calls("photos").length === asked, (await ids()).length + " / " + before);
    }
    // add
    mock.delay.photo_add = 500;
    await page.setInputFiles("#pc-photo-add", png("ZZ-shot.png", 5000));
    await page.waitForFunction(() => /Uploading…/.test(document.querySelector("#pc-photos").textContent));
    check("photos: while a photo uploads the button says Uploading… and every editor button is off", await page.$eval("#pc-photo-add", (n) => n.disabled)
      && await page.$eval("#pe-state-submit", (n) => n.disabled) && await page.$eval("#pe-fields-submit", (n) => n.disabled) && await page.$$eval("#pc-photos button", (ns) => ns.every((n) => n.disabled)));
    await page.waitForFunction(() => !/Uploading…/.test(document.querySelector("#pc-photos").textContent));
    delete mock.delay.photo_add;
    const add = calls("photo_add").pop();
    check("photos: adding a file shrinks it and sends photo_add with both pictures", await page.evaluate(() => window.__shrunk) === 1 && add.piece_id === sp.piece_id && add.full_b64 === WEBP && add.thumb_b64 === WEBP && add.width === 1200 && add.height === 800
      && (await ids()).length === 4, JSON.stringify(Object.keys(add)));
    await page.waitForFunction(() => /Photo added/.test((document.querySelector("#pc-history") || {}).textContent || ""));
    check("photos: adding a photo puts 'Photo added' into History without reopening the page", (await page.$$eval("#pc-history li.pc-change", (ns) => ns.filter((n) => /Photo added/.test(n.textContent)).length)) === 1);
    check("photos: the file input is reset so the same file can be chosen again", await page.$eval("#pc-photo-add", (n) => n.value === "" && !n.disabled));
    await page.setInputFiles("#pc-photo-add", png("ZZ-shot.png", 5000));
    await page.waitForFunction(() => document.querySelectorAll("#pc-photos li").length === 5);
    check("photos: the same file again adds again", calls("photo_add").length === 2);
    check("photos: adding keeps the main", (await mainIds()).join() === String(all[0].id));
    // photo_add has a longer limit than the 20 s of other calls
    const lim = await page.evaluate(async (w) => {
      const orig = window.api; let got = null;
      window.api = (a, b, o) => { if (a === "photo_add") got = o; return Promise.resolve({ photos: S.pc.ed.ph.list, main_thumb: S.pc.ed.ph.main, photo_base: S.pc.ed.ph.base }); };
      try {
        photoPicked(S.pc, { files: [new File([new Uint8Array(200)], "zz-lim.png", { type: "image/png" })], value: "x" });
        await new Promise((r) => setTimeout(r, 100));
      } finally { window.api = orig; }
      return [got && got.limit, apiLimit(60000), apiLimit()];
    }, WEBP);
    check("photos: photo_add is given 60 s (other calls keep 20 s)", JSON.stringify(lim) === JSON.stringify([60000, 60000, 20000]), JSON.stringify(lim));
    await page.waitForFunction(() => !S.pc.ed.busy);
    // the answer is lost (the page stops waiting), but the server stored the photo: the list is asked again quietly and shows it
    const nLost = (await ids()).length, pLost = calls("photos").length, aLost = calls("photo_add").length;
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 300; });
    mock.delay.photo_add = 900;
    await page.setInputFiles("#pc-photo-add", png("ZZ-shot.png", 5000));
    await page.waitForFunction((n) => document.querySelectorAll("#pc-photos li").length === n + 1, nLost);
    delete mock.delay.photo_add;
    await page.evaluate(() => { window.__API_TIMEOUT_MS = undefined; });
    check("photos: a lost photo_add answer reloads the list quietly and the stored photo appears once", calls("photo_add").length === aLost + 1 && calls("photos").length === pLost + 1
      && (await ids()).includes(mock.photos[mock.photos.length - 1].id), (await ids()).join());
    check("photos: the stored photo does not look failed: no error line", !(await page.$("#pc-photos #pc-photos-err:not([hidden])")) || (await err()) === "");
    await page.waitForTimeout(700);
    // not a photo
    const n0 = calls("photo_add").length, s0 = await page.evaluate(() => window.__shrunk);
    await page.setInputFiles("#pc-photo-add", { name: "ZZ-note.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.waitForFunction(() => /Choose a photo\./.test((document.querySelector("#pc-photos-err") || {}).textContent || ""));
    check("photos: a file that is not a picture says Choose a photo. and sends nothing", calls("photo_add").length === n0 && await page.evaluate(() => window.__shrunk) === s0 && await page.$eval("#pc-photo-add", (n) => n.value === ""));
    await page.setInputFiles("#pc-photo-add", png("ZZ-huge.png", 25 * 1024 * 1024 + 1));
    await page.waitForTimeout(300);
    check("photos: a file over 25 MB says Choose a photo. and sends nothing", calls("photo_add").length === n0 && await err() === "Choose a photo." && await page.evaluate(() => window.__shrunk) === s0);
    await stub("throw");
    await page.setInputFiles("#pc-photo-add", png("ZZ-broken.png", 5000));
    await page.waitForFunction(() => window.__shrunk === 1);
    check("photos: a picture the browser cannot read says Choose a photo. and sends nothing", calls("photo_add").length === n0 && await err() === "Choose a photo.");
    await stub();
    // a refusal in the block: the photo is gone behind the page's back
    const gone = (await ids())[1];
    mock.photos.splice(mock.photos.findIndex((x) => x.id === gone), 1);
    await page.click(`#pc-photos [data-photo-main="${gone}"]`); await yes(page);
    await page.waitForFunction(() => /That photo is not of this design\./.test((document.querySelector("#pc-photos-err") || {}).textContent || ""));
    await page.waitForFunction((g) => ![...document.querySelectorAll("#pc-photos li")].some((n) => n.getAttribute("data-photo") === String(g)), gone);
    check("photos: a 409 shows in the Photos block, and the list is asked again", !!(await page.$("#pc-photos #pc-photos-err:not([hidden])")) && calls("photos").length === 3);
    check("photos: no script errors so far", errors.length === 0, errors.join(" | "));
    // the limit of 12 to a colour
    await toList(page);
    mock.fillPhotos(sp.model_id, sp.variant_id, 12);
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos li img");
    check("photos: with 12 photos in the colour, Add photo is off and says why", await page.$eval("#pc-photo-add", (n) => n.disabled) && /This colour already has 12 photos\./.test(await page.textContent("#pc-photos")));
    mock.photos.splice(0, mock.photos.length, ...mock.photos.filter((x) => x.variant_id === null || x.ord <= 3));
    await toList(page);
    // the main is a photo of another colour of the design: no listed photo is Main, every one offers Make main
    const keep = mock.mainOf(sp.model_id);
    mock.setMain(sp.model_id, "ZZ/" + sp.model_id + "/OTHER/m-99-400.webp");
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos li img");
    check("photos: a main of another colour is not on the page: no Main tag, Make main on every photo", (await mainIds()).length === 0
      && (await offers()).length === (await ids()).length && (await ids()).length > 0, (await offers()).join());
    mock.setMain(sp.model_id, keep);
    await toList(page);
    // a failed load
    mock.failNext = "photos";
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos-retry");
    check("photos: a failed load shows an error line and Try again, not Loading… for good", !/Loading…/.test(await page.textContent("#pc-photos")) && !!(await page.$("#pc-photos-loaderr")) && norm(await page.textContent("#pc-photos-retry")) === "Try again");
    await page.click("#pc-photos-retry");
    await page.waitForSelector("#pc-photos li img");
    check("photos: Try again loads them", !(await page.$("#pc-photos-retry")) && (await ids()).length > 0);
    // a piece without a design
    const nd = mock.pieces.find((p) => p.state === "in_stock" && p !== sp && p.model_id !== sp.model_id);
    const model0 = nd.model_id; nd.model_id = null;
    const n1 = calls("photos").length;
    await toList(page);
    await openId(page, nd.piece_id);
    check("photos: a piece without a design says so and offers no controls", /This piece has no design in the Catalogue\./.test(await page.textContent("#pc-photos")) && !(await page.$("#pc-photo-add")) && calls("photos").length === n1);
    nd.model_id = model0;
    // a late answer for a page no longer open is dropped: the same piece is opened again and shows the newer list
    await toList(page);
    const a = sp, b = mock.pieces.find((p) => p.state === "in_stock" && p.model_id && p.variant_id && p.model_id !== sp.model_id);
    mock.delay.photos = 1500;
    await openId(page, a.piece_id);
    await page.waitForFunction(() => /Loading…/.test((document.querySelector("#pc-photos") || {}).textContent || ""));
    delete mock.delay.photos;
    const nOld = mock.photos.filter((x) => x.model_id === a.model_id && (x.variant_id === a.variant_id || x.variant_id === null)).length;
    mock.fillPhotos(a.model_id, a.variant_id, mock.photos.filter((x) => x.model_id === a.model_id && x.variant_id === a.variant_id).length + 1);
    await toList(page);
    await openId(page, a.piece_id);
    await page.waitForFunction((n) => document.querySelectorAll("#pc-photos li").length === n + 1, nOld);
    // someone is typing in the reopened page when the late answer comes: nothing is redrawn under them
    await page.focus("#pe-size");
    await page.keyboard.type("Z");
    const late0 = calls("photos").length;
    await page.waitForTimeout(1600);
    check("photos: a late answer for a page no longer open does not change what the reopened page shows", (await ids()).length === nOld + 1
      && calls("photos").length === late0, (await ids()).join());
    check("photos: … and does not redraw the reopened page (the field being typed in keeps the focus)",
      await page.evaluate(() => document.activeElement && document.activeElement.id === "pe-size"), await page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName)));
    // a design without photos says so (the size typed above is not saved: Back asks, answered Leave)
    await page.click("#piece-back"); await yes(page); await page.waitForFunction((i) => location.hash !== "#/piece/" + i, a.piece_id);
    await openId(page, b.piece_id);
    await page.waitForFunction(() => /No photos yet\./.test((document.querySelector("#pc-photos") || {}).textContent || ""));
    check("photos: a design without photos says No photos yet.", (await page.$$("#pc-photos li")).length === 0 && /No photos yet\./.test(await page.textContent("#pc-photos")));
    // Russian
    await page.evaluate(() => setLang("ru"));
    const ruText = await page.evaluate(() => document.querySelector("#pc-photos").textContent);
    check("photos RU: the block is in Russian", !/[A-Za-z]{4}/.test(ruText), ruText);
    await page.evaluate(() => setLang("en"));
    const src = fs.readFileSync(path.join(__dirname, "..", "photos.js"), "utf8");
    const words = [...new Set([...src.matchAll(/\btr\("([^"]+)"/g)].map((m) => m[1]))];
    const extra = ["This colour already has 12 photos.", "That photo is not of this design.", "This piece has no design in the Catalogue.", "The photo is missing its file.", "A photo is missing or too large.", "Photos must be WebP or JPEG, both the same."];
    const missing = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), words.concat(extra));
    check("photos RU: every new English string and refusal has its Russian pair", words.length > 8 && missing.length === 0, missing.join(" | "));
    check("photos: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- the design's photo for every viewer: list thumbnail, piece page strip
  await run("photos for every viewer: list and piece page", async () => {
    const { ctx, page, errors, foreign, pics } = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(page);
    const calls = (a) => mock.calls.filter((c) => c.action === a);
    // three pieces of page 1 with a colour: one whose colour has photos, one whose design has only a main photo, one with nothing
    const page1 = mock.expectList({}).rows.map((r) => mock.pieces.find((p) => p.piece_id === r.piece_id));
    const withColour = page1.filter((p) => p.model_id && p.variant_id);
    const pA = withColour[0];
    const pB = withColour.find((p) => p.model_id !== pA.model_id);
    const pC = withColour.find((p) => p.model_id !== pA.model_id && p.model_id !== pB.model_id);
    mock.fillPhotos(pA.model_id, pA.variant_id, 2);
    mock.setMain(pB.model_id, "ZZ/" + pB.model_id + "/main-400.webp");
    for (const x of [pB, pC]) for (const y of mock.photos.filter((f) => f.model_id === x.model_id)) mock.photos.splice(mock.photos.indexOf(y), 1);
    mock.setMain(pC.model_id, null);
    await page.evaluate(() => loadList());
    await page.waitForFunction((id) => !S.listBusy && !!document.querySelector(`#rows tr[data-id="${id}"] img.thumb`), pA.piece_id);
    const cell = (id) => page.$eval(`#rows tr[data-id="${id}"] td:first-child`, (td) => {
      const i = td.querySelector(".thumb");
      return i ? { tag: i.tagName, src: i.getAttribute("src"), lazy: i.getAttribute("loading"), alt: i.getAttribute("alt"), first: td.firstElementChild === i, hidden: i.getAttribute("aria-hidden") } : null;
    });
    const ownA = mock.photos.filter((x) => x.model_id === pA.model_id && x.variant_id === pA.variant_id).sort((a, b) => a.ord - b.ord);
    const a = await cell(pA.piece_id), b = await cell(pB.piece_id), c = await cell(pC.piece_id);
    check("list: the list answer carries photo_base and each row its thumb", (await page.evaluate(() => S.list.photo_base)) === mock.PHOTO_BASE
      && (await page.evaluate(() => S.list.rows.every((r) => "thumb" in r))));
    check("list: a piece whose colour has photos shows the first one's thumb under photo_base, at the start of the row", a && a.tag === "IMG" && a.first && a.src === mock.PHOTO_BASE + ownA[0].path_thumb, JSON.stringify(a));
    check("list: the thumbnail is lazy, with an empty alt", a && a.lazy === "lazy" && a.alt === "", JSON.stringify(a));
    check("list: a piece whose colour has none shows the design's main photo", b && b.tag === "IMG" && b.src === mock.PHOTO_BASE + "ZZ/" + pB.model_id + "/main-400.webp", JSON.stringify(b));
    // a file missing from the bucket: the row falls back to the placeholder (checked last on this row: it replaces the image)
    await page.$eval(`#rows tr[data-id="${pB.piece_id}"] img.thumb`, (im) => im.dispatchEvent(new Event("error")));
    check("list: a photo that does not load gives way to the placeholder", await page.$eval(`#rows tr[data-id="${pB.piece_id}"] td:first-child`, (td) => !td.querySelector("img") && !!td.querySelector("span.thumb.none")));
    check("list: a piece with no photo shows the neutral placeholder, hidden from screen readers", c && c.tag === "SPAN" && c.first && c.hidden === "true" && !c.src, JSON.stringify(c));
    check("list: every row has exactly one thumbnail or placeholder", await page.$$eval("#rows tr.prow", (rs) => rs.every((r) => r.querySelectorAll("td:first-child .thumb").length === 1)));
    check("list: the serial cell still reads only the serial", (await colText(page, 0)).every((t, i) => t === (page1[i].serial_pending ? "No serial yet" : page1[i].serial)), (await colText(page, 0)).slice(0, 3).join());
    check("list: no photo request is made for the list", calls("photos").length === 0);

    // the piece page, for a login that only sees Stock
    await openId(page, pA.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main img");
    const strip = () => page.$$eval("#pc-view-photos a", (ns) => ns.map((n) => ({ href: n.getAttribute("href"), target: n.getAttribute("target"), rel: n.getAttribute("rel"),
      main: n.classList.contains("phv-main"), src: n.querySelector("img").getAttribute("src"), lazy: n.querySelector("img").getAttribute("loading"), alt: n.querySelector("img").getAttribute("alt"),
      w: Math.round(n.querySelector("img").getBoundingClientRect().width), label: n.getAttribute("aria-label") })));
    const allA = mock.photos.filter((x) => x.model_id === pA.model_id && x.variant_id === null);
    let st = await strip();
    check("page: a viewer without Editor mode sees the photos, asked once with the existing photos action", calls("photos").length === 1 && calls("photos")[0].piece_id === pA.piece_id && !(await page.$("#pc-editor-switch")));
    check("page: the colour's photos, then the design's without a colour, the main one first",
      st.map((x) => x.src).join() === ownA.concat(allA).map((x) => mock.PHOTO_BASE + x.path_thumb).join() && st[0].main && st.slice(1).every((x) => !x.main), JSON.stringify(st.map((x) => x.src)));
    check("page: a tap opens the full picture in a new tab", st.every((x, i) => x.href === mock.PHOTO_BASE + ownA.concat(allA)[i].path_full && x.target === "_blank" && /noopener/.test(x.rel || "")), JSON.stringify(st));
    // a file missing from the bucket: a grey tile in its place (checked on the last photo, after the strip was read)
    await page.$eval("#pc-view-photos a:last-of-type img", (im) => im.dispatchEvent(new Event("error")));
    check("page: a photo that does not load gives way to a grey tile", await page.$eval("#pc-view-photos a:last-of-type", (a) => !a.querySelector("img") && !!a.querySelector("span.thumb.none")));
    check("page: the main photo is larger than the others", st.length > 1 && st.slice(1).every((x) => st[0].w > x.w * 1.5), st.map((x) => x.w).join());
    check("page: pictures are lazy with an empty alt, and each link says what it opens", st.every((x) => x.lazy === "lazy" && x.alt === "" && x.label === "Open the full photo"));
    check("page: the strip is on the overview, above the facts", await page.evaluate(() => { const v = document.querySelector("#pc-view-photos"), f = document.querySelector("#pc-facts");
      return !!(v && f && (v.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)); }));
    await page.evaluate(() => renderPiece());
    check("page: a redraw does not ask again", calls("photos").length === 1 && (await strip()).length === ownA.length + allA.length);
    check("page: the pictures come from photo_base, nothing else leaves", pics.length > 0 && foreign.length === 0, foreign.join(" "));
    // the main photo may be any of them: the design's main thumb goes first
    await toList(page);
    mock.setMain(pA.model_id, ownA[1].path_thumb);
    await openId(page, pA.piece_id);
    await page.waitForFunction((n) => document.querySelectorAll("#pc-view-photos a").length === n, ownA.length + allA.length);
    st = await strip();
    check("page: the photo whose thumb is main_thumb is shown first, the others keep their order",
      st[0].main && st[0].src === mock.PHOTO_BASE + ownA[1].path_thumb && st.slice(1).map((x) => x.src).join() === [ownA[0]].concat(ownA.slice(2), allA).map((x) => mock.PHOTO_BASE + x.path_thumb).join(), JSON.stringify(st.map((x) => x.src)));
    await toList(page);
    // no photo of the colour but a main photo of the design: that one, without a link to a full picture
    const n0 = calls("photos").length;
    await openId(page, pB.piece_id);
    await page.waitForSelector("#pc-view-photos img");
    check("page: a colour with no photo shows the design's main photo", calls("photos").length === n0 + 1
      && (await page.$eval("#pc-view-photos img", (n) => n.getAttribute("src"))) === mock.PHOTO_BASE + "ZZ/" + pB.model_id + "/main-400.webp");
    await toList(page);
    // nothing at all: the placeholder
    await openId(page, pC.piece_id);
    await page.waitForSelector("#pc-view-photos .thumb.none");
    check("page: a piece with no photo shows the placeholder, no picture", !(await page.$("#pc-view-photos img")) && /No photo/.test(await page.textContent("#pc-view-photos")));
    await toList(page);
    // a piece with no design colour: the placeholder, nothing asked
    const noDesign = page1.find((p) => !p.variant_id);
    const n1 = calls("photos").length;
    await openId(page, noDesign.piece_id);
    await page.waitForSelector("#pc-view-photos .thumb.none");
    check("page: a piece with no design colour shows the placeholder and asks nothing", calls("photos").length === n1);
    await toList(page);
    // Russian
    await page.evaluate(() => setLang("ru"));
    await openId(page, pA.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main");
    check("page RU: the link says Открыть фото целиком", (await page.$eval("#pc-view-photos a", (n) => n.getAttribute("aria-label"))) === "Открыть фото целиком");
    await toList(page);
    await openId(page, pC.piece_id);
    await page.waitForSelector("#pc-view-photos .thumb.none");
    check("page RU: the placeholder says Нет фото", /Нет фото/.test(await page.textContent("#pc-view-photos")));
    await toList(page);
    await page.evaluate(() => setLang("en"));
    check("photos for every viewer: the new strings have their Russian pairs", await page.evaluate(() => ["Open the full photo", "No photo"].every((w) => w in RU)));
    check("photos for every viewer: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("photos for every viewer: Editor mode and training", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const calls = (a) => mock.calls.filter((c) => c.action === a);
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main");
    const shown = () => page.evaluate(() => [!!document.querySelector("#pc-view-photos"), !!document.querySelector("#pc-photos")]);
    check("editor login, mode off: the read-only strip, no Photos block", JSON.stringify(await shown()) === "[true,false]");
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    check("editor mode on: only the Photos block, the strip is not duplicated", JSON.stringify(await shown()) === "[false,true]");
    check("editor mode on: the Photos block stays under the facts", await page.evaluate(() => !!(document.querySelector("#pc-facts").compareDocumentPosition(document.querySelector("#pc-photos")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    check("editor mode on: the photos already read are used, not asked again", calls("photos").length === 1);
    // a change in Editor mode shows in the strip once the mode is off
    const second = mock.photos.filter((x) => x.model_id === sp.model_id && x.variant_id === sp.variant_id).sort((a, b) => a.ord - b.ord)[1];
    await page.click(`#pc-photos [data-photo-main="${second.id}"]`); await yes(page);
    await page.waitForFunction((i) => document.querySelector("#pc-photos li").getAttribute("data-photo") === String(i), second.id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-view-photos a.phv-main");
    check("editor mode off again: the strip is back, with the new main photo first, nothing asked",
      JSON.stringify(await shown()) === "[true,false]" && (await page.$eval("#pc-view-photos a.phv-main img", (n) => n.getAttribute("src"))) === mock.PHOTO_BASE + second.path_thumb && calls("photos").length === 1);
    await toList(page);
    // training: no thumbnail, no strip, no photo request
    await page.click("#train-toggle"); await page.waitForSelector("#train-band"); await settled(page);
    check("training: the list rows have no thumbnail or placeholder", (await page.$$("#rows .thumb")).length === 0 && (await rowCount(page)) > 0);
    const n0 = calls("photos").length;
    const tid = await page.$eval("#rows tr.prow", (n) => n.getAttribute("data-id"));
    await openId(page, tid);
    await page.waitForTimeout(300);
    check("training: the page shows no photos and asks for none", !(await page.$("#pc-view-photos")) && !(await page.$("#pc-photos")) && calls("photos").length === n0);
    check("photos in Editor mode and training: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, options and dates", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const sp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.arrived);
    await openId(page, sp.piece_id);
    // edit_options fails: an error line and Try again, not Loading… for good
    mock.failNext = "edit_options";
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pe-opts-retry");
    check("editor options: a failure shows the error and Try again, and the select is not stuck on Loading…", /Could not load the colours and designs\./.test(await page.textContent("#pc-edit-fields")) && !/Loading…/.test(await page.$eval("#pe-colour", (n) => n.textContent)) && (await page.textContent("#pe-opts-retry")).trim() === "Try again");
    await page.click("#pe-opts-retry");
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length >= 3 && !document.querySelector("#pe-opts-retry"));
    check("editor options: Try again loads the colours", (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "White gold,Yellow gold,Rose gold");
    // a current colour that is not among the colours: a lead option for it, nothing sent
    await page.click("#pc-editor-switch");
    Object.assign(sp, { variant_id: "ZV-GONE", colour: "ZZ" });
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length >= 3 && !document.querySelector("#pe-colour").disabled);
    check("editor options: the current colour is shown when it is not among the colours", (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "ZZ,White gold,Yellow gold,Rose gold" && await page.$eval("#pe-colour", (n) => n.value) === "ZV-GONE");
    await page.fill("#pe-barcode", "ZZ-BC-2");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-BC-2/.test(document.querySelector("#pc-facts").textContent));
    check("editor options: what is shown is what is sent (the colour is not)", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ barcode: "ZZ-BC-2" }));
    // a partly typed date never clears the stored date
    check("editor dates: the arrival date starts as the stored one", await page.$eval("#pe-arrived", (n) => n.value) === sp.arrived);
    const n0 = editCalls("edit_piece").length;
    await page.click("#pe-arrived");
    await page.keyboard.press("Backspace");           // one segment of the date emptied: value "" with badInput
    const bad = await page.$eval("#pe-arrived", (n) => n.validity.badInput);
    await page.click("#pe-fields-submit");
    check("editor dates: a partly typed date is refused in the block and nothing is sent", bad && (await page.textContent("#pe-fields-err")).trim() === "That is not a real date." && editCalls("edit_piece").length === n0 && sp.arrived !== null, String(bad));
    await page.evaluate(() => setLang("ru"));
    check("editor dates RU: the refusal is in Russian", !/[A-Za-z]{4}/.test(await page.evaluate(() => { S.pc.ed.fx.err = null; return tr("That is not a real date."); })));
    await page.evaluate(() => setLang("en"));
    await page.fill("#pe-arrived", "2026-11-25");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /Arrival date: /.test(document.querySelector("#pc-history").textContent));
    check("editor dates: a real date is sent after the refusal", editCalls("edit_piece").pop().fields.arrived_on === "2026-11-25" && sp.arrived === "2026-11-25");
    check("editor options: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, review fixes", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const pieceCalls = () => mock.calls.filter((c) => c.action === "piece").length;
    const tp = pieceOf("in_stock", (p) => p.barcode && p.variant_id);
    await openId(page, tp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-edit-state");
    // the status select starts on Choose…; nothing chosen sends nothing
    check("editor review: the status select starts on an empty Choose…", await page.$eval("#pe-state", (n) => n.value) === ""
      && await page.$eval("#pe-state option:first-child", (n) => n.value === "" && n.textContent.trim() === "Choose…"));
    let n0 = editCalls("edit_state").length;
    await page.fill("#pe-note", "Counted again");
    await page.click("#pe-state-submit");
    check("editor review: Change status with nothing chosen says so in the block and sends nothing",
      (await page.textContent("#pe-state-err")).trim() === "Choose the status." && editCalls("edit_state").length === n0 && !!(await page.$("#pc-edit-state #pe-state-err:not([hidden])")));
    // the until date of a hold: a half-typed date is refused in the block
    await page.selectOption("#pe-state", "reserved");
    await page.fill("#pe-until", "2026-12-24");
    await page.click("#pe-until");
    await page.keyboard.press("Backspace");
    const bad = await page.$eval("#pe-until", (n) => n.validity.badInput);
    await page.fill("#pe-note", "Kept for a client");
    await page.click("#pe-state-submit");
    check("editor review: a half-typed until date is refused in the Status block and nothing is sent",
      bad && (await page.textContent("#pe-state-err")).trim() === "That is not a real date." && editCalls("edit_state").length === n0
      && await page.$eval("#pe-until", (n) => n.getAttribute("aria-invalid") === "true"), String(bad));
    await page.fill("#pe-until", "2026-12-24");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("editor review: a real until date is sent after the refusal", editCalls("edit_state").pop().until === "2026-12-24" && tp.state === "reserved");
    // a 409 of edit_state: the piece is asked again (the stale page is replaced) and the refusal stays in its block
    tp.state = "damaged";
    await page.selectOption("#pe-state", "damaged");
    await page.fill("#pe-note", "Chipped");
    let p0 = pieceCalls();
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("editor review: after a 409 of edit_state the piece is reloaded and the refusal stays in the Status block",
      pieceCalls() > p0 && (await page.textContent("#pe-state-err")).trim() === "The piece already has this status." && !!(await page.$("#pc-edit-state #pe-state-err:not([hidden])"))
      && !(await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).includes("damaged") && await page.$eval("#pe-state", (n) => n.value) === "");
    // in Russian, the database's sentence is shown in Russian
    await page.evaluate(() => setLang("ru"));
    tp.state = "in_transit";
    await page.selectOption("#pe-state", "in_transit");
    await page.fill("#pe-note", "x");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => S.pc && S.pc.d && S.pc.d.piece.state === "in_transit" && !document.querySelector("#pe-state-err").hidden);
    const ruErr = (await page.textContent("#pe-state-err")).trim();
    check("editor review RU: a refusal of the database is shown in Russian", ruErr === (await page.evaluate(() => RU["The piece already has this status."])) && !/[A-Za-z]{4}/.test(ruErr), ruErr);
    await page.evaluate(() => setLang("en"));
    // a 409 of edit_piece: reloaded too, the refusal stays in the Correct details block
    tp.state = "sold";
    n0 = editCalls("edit_piece").length;
    await page.fill("#pe-serial", "ZZ.REVIEW.1");
    p0 = pieceCalls();
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /Sold/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("editor review: after a 409 of edit_piece the piece is reloaded and the refusal stays in the Correct details block",
      editCalls("edit_piece").length === n0 + 1 && pieceCalls() > p0 && (await page.textContent("#pe-fields-err")).trim() === "A sold piece: only barcode, size and colour can be corrected."
      && !!(await page.$("#pc-edit-fields #pe-fields-err:not([hidden])")) && !(await page.$("#pc-edit-state")) && !(await page.$("#pe-serial")));
    // the database's editor sentences all have their Russian pair
    const dbWords = ["Your account cannot edit stock records.", "Write why the status is changed.", "A sale is made at the till.",
      "A sold piece changes only through its ticket.", "The piece already has this status.", "Unknown status.", "Nothing to change.",
      "The price must be a whole number of soums.", "That is not a real date.", "That colour is not a colour of this design.", "Choose the colour.",
      "Choose the design.", "That design was not found.", "That design belongs to another brand.", "A sold piece: only barcode, size and colour can be corrected.",
      "Another piece already carries this serial.", "Choose…", "Choose the status."];
    const noPair = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), dbWords);
    check("editor review RU: every editor sentence of the database has its Russian pair", noPair.length === 0, noPair.join(" | "));
    check("editor review: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- table tools: sort and column checklists
  await run("table tools: sort by a column", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const lastList = () => mock.calls.filter((c) => c.action === "list").pop();
    const sorts = await page.$$eval("table.pieces thead .th-sort", (ns) => ns.map((n) => n.dataset.sort));
    check("sort: every column but Size can be sorted", sorts.join() === "serial,brand,article,state,since,price", sorts.join());
    check("sort: nothing sorted at first, and nothing sent", !(await page.$("table.pieces thead th[aria-sort]")) && !("sort" in lastList().filters) && !(await page.$("#f-clear")));
    await page.click("#pg-next");
    await settled(page);
    await page.click('.th-sort[data-sort="serial"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="ascending"] .th-sort[data-sort="serial"]'));
    check("sort: a click sorts ascending, on the server, from page 1", lastList().filters.sort === "serial.asc" && lastList().filters.page === 1 && (await colText(page, 0))[0] === "ZZ.00.10001", JSON.stringify(lastList().filters));
    check("sort: the arrow shows the direction", (await page.$eval('.th-sort[data-sort="serial"] .arr', (n) => n.textContent)) === "↑");
    await page.click('.th-sort[data-sort="serial"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="descending"]'));
    check("sort: a second click reverses", lastList().filters.sort === "serial.desc" && (await colText(page, 0))[0] === "ZZ.00.10060");
    check("sort: the keyboard stays on the header after the redraw", await page.evaluate(() => document.activeElement && document.activeElement.dataset.sort === "serial"));
    await page.click('.th-sort[data-sort="price"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort] .th-sort[data-sort="price"]'));
    check("sort: Price and Since start with the largest", lastList().filters.sort === "price.desc" && (await colText(page, 0))[0] === "ZZ.00.10002" && (await page.$$("th[aria-sort]")).length === 1);
    check("sort: Clear filters appears", !!(await page.$("#f-clear")));
    // the download follows the sort
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-btn")]);
    await dl.path();
    check("sort: the download asks for the same order", mock.calls.filter((c) => c.action === "export").pop().filters.sort === "price.desc");
    await page.click("#f-clear");
    await page.waitForFunction(() => !S.listBusy && !document.querySelector("th[aria-sort]") && !document.querySelector("#f-clear"));
    check("sort: Clear filters goes back to the usual order", !("sort" in lastList().filters) && (await colText(page, 0))[0] === "ZZ.00.10001");
    check("sort: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("table tools: column checklists", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const lastList = () => mock.calls.filter((c) => c.action === "list").pop();
    const lastFacet = () => mock.calls.filter((c) => c.action === "facet").pop();
    const popRows = () => page.$$eval("#facet-pop .fp-list .fp-row", (ns) => ns.map((n) => n.querySelector(".fp-l").textContent.trim() + ":" + n.querySelector(".fp-n").textContent.trim() + ":" + (n.querySelector("input").checked ? "1" : "0")));
    const waitPop = () => page.waitForFunction(() => document.querySelector("#facet-pop [data-act=fp-apply]"));
    check("checklist: ▾ on Brand and State only", (await page.$$eval("table.pieces thead .th-filter", (ns) => ns.map((n) => n.dataset.facet))).join() === "brand,state");
    await page.selectOption("#f-state", "in_stock");
    await settled(page);
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    check("checklist: asks for the brand values under the other filters", lastFacet().column === "brand" && lastFacet().filters.states.join() === "in_stock" && !("page" in lastFacet().filters), JSON.stringify(lastFacet()));
    check("checklist: each value with its count, all ticked when there is no filter", (await popRows()).join("|") === "Zz Atelier:10:1|Zz Jeweller:10:1|Zz Watchmaker:10:1", (await popRows()).join("|"));
    check("checklist: a dialog named after the column, opened by its button", await page.evaluate(() => document.querySelector("#facet-pop").getAttribute("role") === "dialog"
      && /Brand/.test(document.querySelector("#facet-pop").getAttribute("aria-label")) && document.querySelector('.th-filter[data-facet="brand"]').getAttribute("aria-expanded") === "true"));
    await page.click("#facet-pop .fp-all input");
    check("checklist: Select all unticks everything, and Apply needs at least one", (await popRows()).every((r) => r.endsWith(":0")) && await page.$eval("#facet-pop [data-act=fp-apply]", (b) => b.disabled));
    await page.click('#facet-pop .fp-row[data-value="Zz Atelier"] input');
    await page.click('#facet-pop .fp-row[data-value="Zz Watchmaker"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !document.querySelector("#facet-pop") && !S.listBusy && document.querySelector('.th-filter[data-facet="brand"].on'));
    check("checklist: two brands are sent as a list, with the state still on", (lastList().filters.brands || []).join() === "Zz Atelier,Zz Watchmaker" && !("brand" in lastList().filters) && lastList().filters.states.join() === "in_stock", JSON.stringify(lastList().filters));
    check("checklist: only those brands are listed", [...new Set(await colText(page, 1))].join() === "Zz Atelier,Zz Watchmaker" && (await rowCount(page)) === 20);
    check("checklist: the Brand select says Several (2)", (await page.$eval("#f-brand", (n) => n.value + ":" + n.selectedOptions[0].textContent.trim())) === "__multi:Several (2)");
    check("checklist: the totals follow the brands", norm(await page.textContent('#totals .tot[data-state="in_stock"]')).includes("20 pieces"));
    // open again: the two are ticked; the state checklist counts under the brands
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    check("checklist: opens with what is chosen", (await popRows()).map((r) => r.slice(-1)).join("") === "101");
    await page.keyboard.press("Escape");
    check("checklist: Escape closes it and focus goes back to its button", await page.evaluate(() => !document.querySelector("#facet-pop") && document.activeElement.dataset.facet === "brand"));
    await page.click('.th-filter[data-facet="state"]');
    await waitPop();
    check("checklist: State counts are under the brands, not under the state filter", (await popRows()).slice(0, 2).join("|") === "In stock:20:1|Reserved:3:0" && lastFacet().filters.brands.length === 2, (await popRows()).join("|"));
    await page.click('#facet-pop .fp-row[data-value="reserved"] input');
    await shot(page, "f02-checklist-state", { fullPage: false });
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !document.querySelector("#facet-pop") && !S.listBusy && document.querySelector("#f-state").value === "__multi");
    check("checklist: two states → Several (2), sent as states", lastList().filters.states.join() === "in_stock,reserved" && (await rowCount(page)) === 23, JSON.stringify(lastList().filters));
    check("checklist: no totals card is pressed while several states are chosen", (await page.$$('#totals .tot[aria-pressed="true"]')).length === 0);
    // a totals card is one state: it replaces the several
    await page.click('#totals .tot[data-state="reserved"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-state").value === "reserved");
    check("checklist: a totals card replaces the several states with its one", lastList().filters.states.join() === "reserved" && !(await page.$('#f-state option[value="__multi"]')));
    // one value from a checklist is the select's own value
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click('#facet-pop .fp-row[data-value="Zz Atelier"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "Zz Watchmaker");
    check("checklist: one value left is the single filter", lastList().filters.brand === "Zz Watchmaker" && !("brands" in lastList().filters) && !(await page.$('#f-brand option[value="__multi"]')));
    // the select clears a checklist; Clear filter in the checklist clears the select
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click("#facet-pop [data-act=fp-clear]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "" && !document.querySelector('.th-filter[data-facet="brand"].on'));
    check("checklist: Clear filter takes the brand filter off", !("brand" in lastList().filters) && !("brands" in lastList().filters));
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click('#facet-pop .fp-row[data-value="Zz Jeweller"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "__multi");
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => !S.listBusy && !document.querySelector('#f-brand option[value="__multi"]'));
    check("checklist: choosing one brand in the select drops the several", lastList().filters.brand === "Zz Jeweller" && !("brands" in lastList().filters));
    // a click elsewhere closes; the download carries the lists
    await page.selectOption("#f-brand", "");
    await settled(page);
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click('#facet-pop .fp-row[data-value="Zz Jeweller"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "__multi");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-btn")]);
    await dl.path();
    check("checklist: the download asks for the same brands", (mock.calls.filter((c) => c.action === "export").pop().filters.brands || []).join() === "Zz Atelier,Zz Watchmaker");
    await page.click('.th-filter[data-facet="state"]');
    await waitPop();
    await page.mouse.click(5, 300);
    check("checklist: a click elsewhere closes it", !(await page.$("#facet-pop")));
    await page.click("#f-clear");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "" && document.querySelector("#f-state").value === "" && !document.querySelector(".th-filter.on"));
    check("checklist: Clear filters takes everything off", (await rowCount(page)) === 50 && Object.keys(lastList().filters).join() === "page");
    // an answer that arrives after the lock is not drawn
    mock.delay.facet = 400;
    await page.click('.th-filter[data-facet="brand"]');
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
    await handedOver(page);
    await page.waitForTimeout(600);
    check("checklist: the lock takes it away, and a late answer does not bring it back", !(await page.$("#facet-pop")) && await page.evaluate(() => S.facet === null));
    delete mock.delay.facet;
    check("checklist: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("table tools: training, RU, portrait", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await settled(page);
    await chooseLang(page, "ru");
    await settled(page);
    await page.click("#train-toggle");
    await page.waitForFunction(() => S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 12);
    check("training tools: Store can be sorted and has a checklist", (await page.$$eval("table.pieces thead .th-filter", (ns) => ns.map((n) => n.dataset.facet))).join() === "brand,store,state"
      && !!(await page.$('.th-sort[data-sort="store"]')));
    await page.click('.th-filter[data-facet="store"]');
    await page.waitForFunction(() => document.querySelector("#facet-pop [data-act=fp-apply]"));
    const f = mock.calls.filter((c) => c.action === "train_facet").pop();
    check("training tools: the values come from train_facet", f && f.column === "store" && mock.calls.filter((c) => c.action === "facet").length === 0);
    const rows = await page.$$eval("#facet-pop .fp-list .fp-row", (ns) => ns.map((n) => n.dataset.value + ":" + n.querySelector(".fp-l").textContent.trim() + ":" + n.querySelector(".fp-n").textContent.trim()));
    check("training tools: stores by name with counts", rows.join("|") === "TRN-A:Training store A:8|TRN-B:Training store B:4", rows.join("|"));
    check("tools RU: the checklist is in Russian and inside the screen", await page.evaluate(() => { const p = document.querySelector("#facet-pop"), r = p.getBoundingClientRect();
      return /Выбрать все/.test(p.textContent) && /Применить/.test(p.textContent) && r.left >= 0 && r.right <= window.innerWidth; }));
    await page.click('#facet-pop .fp-row[data-value="TRN-A"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 4);
    check("training tools: one store left is the Store select's value", (await page.$eval("#f-store", (n) => n.value)) === "TRN-B" && mock.calls.filter((c) => c.action === "train_list").pop().filters.store === "TRN-B");
    await page.click('.th-sort[data-sort="price"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="descending"]'));
    check("training tools: sorted through train_list", mock.calls.filter((c) => c.action === "train_list").pop().filters.sort === "price.desc" && (await colText(page, 0))[0] === "TRN-0011");
    check("tools RU 768: no sideways scroll, no tag wraps", (await noHScroll(page)) && (await wrappedTags(page, "#rows")).length === 0);
    await shot(page, "f01-table-tools-ru-portrait");
    // leaving training takes the sort and the checklists with it
    await page.click("#train-toggle");
    await page.waitForFunction(() => !S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("training tools: the mode switch clears sort and filters", !(await page.$("th[aria-sort]")) && !(await page.$("#f-clear")) && Object.keys(mock.calls.filter((c) => c.action === "list").pop().filters).join() === "page");
    check("training tools: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("kit css", async () => {
    const r = require("child_process").spawnSync(process.execPath, [path.join(__dirname, "..", "..", "..", "qa", "kit.cjs")], { encoding: "utf8" });
    check("kit: node qa/kit.cjs exits 0", r.status === 0, (r.stderr || r.stdout).trim().split("\n")[0]);
  });

  // Phones (guideline v2, section 4): one slim navy row with a menu button, the tabs pinned, tables that scroll in their own box.
  for (const [w, h] of [[390, 844], [360, 720]]) {
    await run("phone " + w, async () => {
      const L = "phone " + w;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true });
      await settled(page);
      const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((x) => (x.id || x.textContent || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      // nothing outside a table's own scrolling box may reach past the right edge
      const cut = () => page.$$eval("#main *", (ns) => ns.filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && !n.closest(".tbl-wrap, .table-wrap"); }).map((n) => (n.className || n.tagName) + " " + n.textContent.trim().slice(0, 16)).slice(0, 4));
      const TAPS = "#app button, #app a.kit-tab, #app select, #app input:not([type=hidden]):not([type=checkbox]):not([type=file]), #app summary";
      check(L + ": the header is one navy row of 56 px with a menu button", !!(await page.$("header.kit-head .kit-burger")) && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + ": the bar holds the wordmark, the short name and the burger only", (await barParts(page)) === "brand,title,burger" && (await barTitle(page)) === "Inventory", await barParts(page));
      check(L + ": tools, language and lock are not in the bar", !(await page.$(".kit-head .kit-lang")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.isVisible(".kit-head [data-part=lock]")));
      // the Training switch, 44 px, whole on the screen. Off: a row of its own right after the pinned block. On: the same row
      // inside the pinned block, under the tabs, so that what is pinned says it. The band comes after the block in both.
      const trainRow = () => page.evaluate(() => { const n = document.querySelector(".kit-tabs"), b = document.querySelector("#train-toggle"), r = b.getBoundingClientRect(), tb = document.querySelector("#train-band");
        const ts = [...n.querySelectorAll(".kit-tab")].map((t) => t.getBoundingClientRect());
        return { nav: Math.round(n.getBoundingClientRect().height), oneRow: ts.every((t) => t.top === ts[0].top && t.left >= 0 && t.right <= innerWidth && t.width >= 44 && t.height >= 44) && n.scrollWidth <= n.clientWidth && getComputedStyle(n).overflowX === "visible",
          own: b.parentElement.id === "train-bar" && document.querySelectorAll("#train-toggle, #train-bar").length === 2 && (S.training
            ? b.parentElement.previousElementSibling === n && !!tb && tb.previousElementSibling === n.closest(".kit-top")
            : !b.closest(".kit-top") && !tb && b.parentElement.previousElementSibling === document.querySelector("#app > .kit-top")),
          whole: r.height >= 44 && r.width >= 44 && r.left >= 0 && r.right <= innerWidth }; });
      const trainOk = (g) => g.nav <= 46 && g.oneRow && g.own && g.whole;
      let tg = await trainRow();
      check(L + ": the tabs are one row, the Training switch has its own row under the pinned part", trainOk(tg), JSON.stringify(tg));
      check(L + ": Pieces does not scroll sideways", await noH());
      check(L + ": nothing on Pieces is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
      check(L + ": everything to tap on Pieces is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      check(L + ": no text under 11 px on Pieces", (await tiny()).length === 0, (await tiny()).join());
      check(L + ": the totals are one per row, each with its pieces and value", await page.$$eval("#totals .tot", (ts) => ts.length >= 5 && ts.every((t, i) => i === 0 || t.getBoundingClientRect().top > ts[i - 1].getBoundingClientRect().top + 10) && ts.every((t) => /\d/.test(t.querySelector(".t-n").textContent) && t.querySelector(".t-amt").getBoundingClientRect().width > 0)));
      check(L + ": the totals take less room than the screen", await page.$eval("#totals", (n) => n.getBoundingClientRect().height < window.innerHeight * 0.62), String(await page.$eval("#totals", (n) => Math.round(n.getBoundingClientRect().height))));
      check(L + ": the table scrolls sideways inside its own box", await page.$eval(".tbl-wrap", (n) => n.scrollWidth > n.clientWidth + 20 && ["auto", "scroll"].includes(getComputedStyle(n).overflowX)));
      const stay = await page.evaluate(async () => { const w = document.querySelector(".tbl-wrap"); const c = () => document.querySelector("#rows tr.prow td").getBoundingClientRect().left; const a = c(); w.scrollLeft = 200; await new Promise((r) => requestAnimationFrame(r)); const b = c(); const last = document.querySelector("#rows tr.prow td:last-child").getBoundingClientRect(); const out = [a, b, w.scrollLeft, last.right, w.getBoundingClientRect().right]; w.scrollLeft = 0; return out; });
      check(L + ": scrolled sideways, the serial column stays in place", stay[2] > 100 && Math.abs(stay[0] - stay[1]) < 1.5, stay.join());
      check(L + ": the price column can be reached", await page.evaluate(() => { const w = document.querySelector(".tbl-wrap"); w.scrollLeft = 9999; const r = document.querySelector("#rows tr.prow td:last-child").getBoundingClientRect(); const ok = r.right <= w.getBoundingClientRect().right + 1; w.scrollLeft = 0; return ok; }));
      await shot(page, "p01-pieces-" + w);
      // the menu
      await page.fill("#f-q", "ZZ"); await settled(page);
      await openMenu(page);
      check(L + ": the menu holds the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
        /Stock Manager/.test(await page.textContent("#kit-menu [data-part=person]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")));
      check(L + ": the sections are listed, Pieces marked", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join())) === "Pieces*,Review,Colibri,Import");
      check(L + ": opening the menu keeps the search", (await page.inputValue("#f-q")) === "ZZ");
      await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);
      check(L + ": the menu is a panel from the right edge and the header keeps its height", await page.$eval("#kit-menu .kit-shell-panel", (m) => { const r = m.getBoundingClientRect(); return r.left >= window.innerWidth * 0.1 && r.top === 0 && Math.round(r.bottom) === window.innerHeight; })
        && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, (await small("#kit-menu button, #kit-menu a")).join());
      // keyboard focus stays in the panel: Shift+Tab from the close button and Tab past the last control wrap around
      await page.focus('#kit-menu [data-kit-key="close"]'); await page.keyboard.press("Shift+Tab");
      check(L + ": Shift+Tab from the close button stays in the menu", await page.evaluate(() => !!document.activeElement.closest("#kit-menu .kit-shell-panel")));
      for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
      check(L + ": Tab never leaves the menu", await page.evaluate(() => !!document.activeElement.closest("#kit-menu .kit-shell-panel")));
      await page.keyboard.press("Escape");
      check(L + ": Escape closes the menu and returns to its button", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      await page.fill("#f-q", ""); await settled(page);
      // pinned part
      const pin = await page.evaluate(() => { window.scrollTo(0, 500); const t = document.querySelector("#app > .top").getBoundingClientRect(); const o = [Math.round(Math.max(0, t.bottom)), window.innerHeight, window.scrollY, document.querySelector(".kit-head").getBoundingClientRect().bottom]; window.scrollTo(0, 0); return o; });
      check(L + ": scrolled, only the tab row stays pinned", pin[2] > 0 && pin[0] >= 44 && pin[0] <= 46 && pin[3] <= 1, pin.join());
      // a piece
      await page.click("#rows tr.prow td.ref"); await page.waitForSelector("#pc-title");
      // one step, with its own lookup: the page is redrawn when the piece's details arrive, and a handle taken a moment earlier would be measured detached
      const pc = await page.evaluate(() => { const n = document.querySelector("#piece-page"); const r = n.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), window.innerWidth, n.scrollWidth, n.clientWidth, document.documentElement.scrollWidth]; });
      const fit = await pageFits(page);
      check(L + ": the piece page is the full width of the screen and does not scroll sideways", fit.fits && pc[3] <= pc[4] + 1 && pc[5] <= pc[2] + 1, pc.join() + " " + JSON.stringify(fit));
      check(L + ": everything to tap on the piece card is 44 px", (await small("#piece-page button, #piece-page [role=tab]")).length === 0, (await small("#piece-page button, #piece-page [role=tab]")).join());
      await shot(page, "p02-piece-" + w);
      await back(page);
      for (const [hash, name] of [["#/review", "Review"], ["#/import", "Import"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(350);
        check(L + ": " + name + " does not scroll sideways", await noH());
        check(L + ": nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        check(L + ": everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        check(L + ": no text under 11 px on " + name, (await tiny()).length === 0, (await tiny()).join());
        if (name === "Review") check(L + ": each review is a card — state, date and answers on screen without sideways scrolling", await page.evaluate(() => { const w = document.querySelector("#rv-table").closest(".tbl-wrap"); const inside = [...document.querySelectorAll("#rv-table tr.rrow td, #rv-table .rv-ans")].every((n) => { const r = n.getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1; }); return w.scrollWidth <= w.clientWidth + 1 && inside && document.querySelectorAll("#rv-table .rv-ans").length > 0; }));
        await shot(page, "p03-" + name.toLowerCase() + "-" + w);
      }
      // Russian, and Training (one more filter, one more column)
      await chooseLang(page, "ru"); await page.waitForTimeout(250);
      tg = await trainRow();
      check(L + " RU: the header is still one row of 56 px, the tabs one row, the Training switch under them", !(await page.$("#kit-menu")) && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56 && trainOk(tg), JSON.stringify(tg));
      for (const [hash, name] of [["#/import", "Import"], ["#/review", "Review"], ["#/pieces", "Pieces"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(350);
        check(L + " RU: " + name + " does not scroll sideways", await noH());
        check(L + " RU: nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        check(L + " RU: everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      }
      await settled(page);
      await shot(page, "p04-ru-pieces-" + w);
      await page.focus("#train-toggle"); await page.keyboard.press("Enter"); await page.waitForSelector("#train-band"); await settled(page);
      tg = await trainRow();
      check(L + " RU Training: the pressed switch keeps its row, now in the pinned part under the tabs, the band after it, and the focus", trainOk(tg) && await page.evaluate(() => document.activeElement.id === "train-toggle" && document.activeElement.getAttribute("aria-pressed") === "true"), JSON.stringify(tg));
      check(L + " RU Training: Pieces does not scroll sideways, nothing cut off", await noH() && (await cut()).length === 0, (await cut()).join(" | "));
      check(L + " RU Training: everything to tap is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      const pinned = () => page.evaluate(() => { window.scrollTo(0, 500); const t = document.querySelector("#app > .top").getBoundingClientRect(), b = document.querySelector("#train-toggle"), r = b.getBoundingClientRect();
        const o = { bottom: t.bottom, y: window.scrollY, pressed: b.getAttribute("aria-pressed"), top: r.top, end: r.bottom, h: r.height, hit: r.top >= 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b, pin: parseFloat(document.documentElement.style.getPropertyValue("--kit-pin-h")) }; window.scrollTo(0, 0); return o; });
      const pinOn = (p) => p.y > 0 && p.bottom <= 90 && p.pressed === "true" && p.top >= 44 && p.end <= p.bottom && p.h >= 44 && p.hit && Math.abs(p.pin - p.bottom - 8) <= 1;
      let pinT = await pinned();
      check(L + " RU Training: scrolled, the tabs and the pressed switch stay, within 90 px, and the room above a focused control follows", pinOn(pinT), JSON.stringify(pinT));
      await chooseLang(page, "en"); await page.waitForTimeout(250);
      pinT = await pinned();
      check(L + " EN Training: the same", pinOn(pinT), JSON.stringify(pinT));
      await chooseLang(page, "ru"); await page.waitForTimeout(250);
      await shot(page, "p05-ru-training-" + w);
      await page.click("#train-toggle"); await page.waitForFunction(() => !S.training && !document.querySelector("#train-band")); await settled(page);
      tg = await trainRow(); pinT = await pinned();
      check(L + " RU: switched off, the switch is back in its row that scrolls away", tg.own && tg.whole && pinT.bottom <= 90 && pinT.end <= pinT.bottom && !pinT.hit, JSON.stringify([tg, pinT]));
      // long tabs: counts of two and three digits. Two rows at most, and within 90 px pinned, in both languages
      for (const lang of ["en", "ru"]) for (const [rv, df] of [[12, 34], [99, 100], [128, 999]]) {
        await chooseLang(page, lang); await page.waitForTimeout(150);
        const tabs = await page.evaluate(([rv, df]) => { S.reviewCount = rv; S.diffCount = df; redrawHeader(); const ts = [...document.querySelectorAll(".kit-tab")].map((t) => t.getBoundingClientRect());
          return { text: document.querySelector(".kit-tabs").textContent, rows: new Set(ts.map((r) => Math.round(r.top))).size, in: ts.every((r) => r.left >= 0 && r.right <= innerWidth), last: ts.length }; }, [rv, df]);
        const p = await pinned();
        check(L + " " + lang.toUpperCase() + ": the tabs with counts of " + rv + " and " + df + " take two rows at most, 90 px pinned", tabs.last === 4 && tabs.text.includes("(" + rv + ")") && tabs.text.includes("(" + df + ")") && tabs.rows <= 2 && tabs.in && p.y > 0 && p.bottom <= 90, JSON.stringify([tabs, p.bottom]));
      }
      // with the same counts, Training on: only Pieces is left, so the switch under it always fits
      await page.evaluate(() => document.querySelector("#train-toggle").click()); await page.waitForSelector("#train-band"); await settled(page);
      const one = await page.$$eval(".kit-tab", (ns) => ns.length); pinT = await pinned();
      check(L + " RU Training: Pieces is the only tab, whatever the counts were", one === 1 && pinOn(pinT), JSON.stringify([one, pinT]));
      check(L + ": no script errors", errors.length === 0, errors.join());
      await ctx.close();
    });
  }
  await run("phone to tablet", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await settled(page);
    await openMenu(page);
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(200);
    check("phone turned: the full bar comes back, the burger stays, one menu still open", (await barParts(page)) === "brand,rule,title,lock,burger" && (await barTitle(page)) === "Inventory Management" &&
      (await page.$$("#kit-menu")).length === 1, await barParts(page));
    check("phone turned: the Training switch is back in the tab row, once", await page.evaluate(() => !!document.querySelector(".kit-tabs-side #train-toggle") && !document.querySelector("#train-bar") && document.querySelectorAll("#train-toggle").length === 1));
    check("phone turned: the list is still there", (await rowCount(page)) > 0);
    check("phone turned: no script errors", errors.length === 0, errors.join());
    await ctx.close();
  });

  // Task 3.3-2: a hand price change of more than 30%, the Editor's Status block and an import's Load ask first, with
  // what changes (was → becomes). Task 3.3-3: Make main asks first too (its order cannot be put back exactly).
  await run("confirms: a price change of more than 30%", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const edits = () => mock.calls.filter((c) => c.action === "edit_piece");
    const pp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.price_uzs);
    pp.price_uzs = 10000000;
    await openId(page, pp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    const save = async (v) => { await page.fill("#pe-price", v); await page.click("#pe-fields-submit"); };
    const saved = (n) => page.waitForFunction((n) => S.pc && S.pc.d && S.pc.d.piece.price_uzs === n && S.pc.ed && !S.pc.ed.busy, n);
    let n0 = edits().length;
    await save("13 000 000");                                  // exactly +30%: no question
    await saved(13000000);
    check("price: exactly +30% saves at once, with no question", edits().length === n0 + 1 && edits().pop().fields.price_uzs === 13000000 && !(await page.$(CF)));
    n0 = edits().length;
    await save("16 913 000");                                  // +30.1%
    const i1 = await cfInfo(page);
    check("price: +30.1% asks first, nothing sent yet", edits().length === n0, String(edits().length - n0));
    check("price: the question names the change in %, signed (one decimal where a whole number would read 30), the Price row was → becomes in the page's money format, the verb on a primary button",
      i1.title === "Change the price by +30.1%?" && rowsAre(i1, [["Price", "13 000 000 so'm", "16 913 000 so'm"]]) && i1.ok === "Change the price" && i1.primary && !i1.danger && i1.focus && i1.cancel === "Cancel", JSON.stringify(i1));
    check("price: no reason is asked", !(await page.$(CF + " textarea, " + CF + " input, " + CF + " select")));
    await no(page);
    check("price: Cancel sends nothing and keeps what was typed", edits().length === n0 && await page.$eval("#pe-price", (n) => n.value) === "16 913 000" && await page.evaluate(() => !S.pc.ed.busy && !S.pc.ed.confirming));
    await page.click("#pe-fields-submit");
    await yes(page);
    await saved(16913000);
    check("price: the change sends edit_piece with the price once confirmed", edits().length === n0 + 1 && JSON.stringify(edits().pop().fields) === JSON.stringify({ price_uzs: 16913000 }));
    await save("10 993 450");                                  // −35%
    const i2 = await cfInfo(page);
    check("price: a decrease of more than 30% asks too, with a minus sign", i2.title === "Change the price by −35%?" && rowsAre(i2, [["Price", "16 913 000 so'm", "10 993 450 so'm"]]), JSON.stringify(i2));
    await yes(page);
    await saved(10993450);
    n0 = edits().length;
    await save("7 695 415");                                   // exactly −30%
    await saved(7695415);
    check("price: exactly −30% saves at once", edits().length === n0 + 1 && !(await page.$(CF)));
    check("price: the rule in numbers (bigPriceChange)", await page.evaluate(() => [bigPriceChange(100, 130), bigPriceChange(100, 131), bigPriceChange(100, 70), bigPriceChange(100, 69), bigPriceChange(0, 500), bigPriceChange(null, 500), bigPriceChange(100, null), bigPriceChange(1000, 1450)].join("|")) === "|+31||−31||||+45");
    check("price: a change the rule caught that would round to 30 shows one decimal, rounded up, never 30 (decimal comma in Russian)",
      await page.evaluate(() => { const en = [bigPriceChange(1000, 1301), bigPriceChange(1000, 699), bigPriceChange(10000, 13049), bigPriceChange(100000, 130001), bigPriceChange(1000, 1305)];
        LANG = "ru"; const ru = [bigPriceChange(1000, 1301), bigPriceChange(1000, 699)]; LANG = "en"; return en.concat(ru).join("|"); }) === "+30.1|−30.1|+30.5|+30.1|+31|+30,1|−30,1");
    // another field with the price: one question, then both sent
    n0 = edits().length;
    await page.fill("#pe-size", "ZZ-61");
    await save("20 000 000");
    await cfInfo(page); await yes(page);
    await saved(20000000);
    check("price: other fields typed with it go in the same save", edits().length === n0 + 1 && edits().pop().fields.size === "ZZ-61");
    // Russian
    await page.evaluate(() => setLang("ru"));
    await save("40 000 000");
    const ru = await cfInfo(page);
    check("price RU: the question, the row and the verb in Russian", ru.title === "Изменить цену на +100%?" && rowsAre(ru, [["Цена", "20 000 000 сум", "40 000 000 сум"]]) && ru.ok === "Изменить цену" && ru.cancel === "Отмена", JSON.stringify(ru));
    await no(page);
    await page.fill("#pe-price", "20 000 000");
    await page.evaluate(() => setLang("en"));
    check("price: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("confirms: the Editor's Status block", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const states = () => mock.calls.filter((c) => c.action === "edit_state");
    const sp = pieceOf("in_stock", (p) => p.barcode && p.variant_id);
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-edit-state");
    const n0 = states().length;
    await page.selectOption("#pe-state", "damaged");
    await page.fill("#pe-note", "ZZ chipped clasp");
    await page.click("#pe-state-submit");
    const i = await cfInfo(page);
    check("status: Change status asks first, with the Status row was → becomes in the page's words, the reason as a line, Change status on a primary button",
      i.title === "Change the status of " + sp.serial + "?" && rowsAre(i, [["Status", "In stock", "Damaged"]]) && /Reason: ZZ chipped clasp/.test(i.text) && i.ok === "Change status" && i.primary && !i.danger && i.focus, JSON.stringify(i));
    await no(page);
    check("status: Cancel sends nothing and keeps the choice and the reason", states().length === n0 && await page.$eval("#pe-state", (n) => n.value) === "damaged" && await page.$eval("#pe-note", (n) => n.value) === "ZZ chipped clasp" && sp.state === "in_stock");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    check("status: once confirmed edit_state is sent once", states().length === n0 + 1 && states().pop().state === "damaged" && states().pop().note === "ZZ chipped clasp");
    // a hold names its client and date too
    await page.selectOption("#pe-state", "reserved");
    await page.fill("#pe-client", "dld-9001");
    await page.fill("#pe-until", "2026-12-24");
    await page.fill("#pe-note", "ZZ held");
    await page.click("#pe-state-submit");
    const h = await cfInfo(page);
    check("status: a hold lists the client and the date before the reason", /Client: dld-9001/.test(h.text) && /Until: 24 Dec 2026/.test(h.text) && rowsAre(h, [["Status", "Damaged", "Reserved"]]), h.text);
    await no(page);
    // a second press while the question is open opens no second one
    await page.evaluate(() => { submitEditState(); submitEditState(); });
    await page.waitForSelector(CF);
    check("status: one question at a time", (await page.$$(CF)).length === 1 && (await cfInfo(page)).n === 1);
    await no(page);
    // Russian
    await page.evaluate(() => setLang("ru"));
    await page.selectOption("#pe-state", "in_stock");
    await page.fill("#pe-note", "ZZ ok");
    await page.click("#pe-state-submit");
    const ru = await cfInfo(page);
    check("status RU: the question, the row, the reason and the verb in Russian", ru.title === "Изменить статус " + sp.serial + "?" && rowsAre(ru, [["Статус", "Повреждено", "В наличии"]]) && /Причина: ZZ ok/.test(ru.text) && ru.ok === "Изменить статус", JSON.stringify(ru));
    await yes(page);
    await page.waitForFunction(() => /В наличии/.test(document.querySelector("#piece-page .pc-state .tag").textContent));
    await page.evaluate(() => setLang("en"));
    check("status: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("confirms: an import's Load", async () => {
    const FX = (n) => path.join(__dirname, "fixtures", n);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { dsf: SHOTS ? 2 : 0 });
    await settled(page);
    const applies = () => mock.calls.filter((c) => c.action === "import" && c.apply === true);
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    const i = await cfInfo(page);
    check("load: Load asks first, with the number of rows, the file and only the counts above 0",
      i.title === "Load 3 rows?" && rowsAre(i, [["Will update", "", "2"], ["Waiting for their piece", "", "1"]]) && /File: upload_ok\.xlsx/.test(i.text) && i.ok === "Load" && i.primary && !i.danger && i.focus, JSON.stringify(i));
    await no(page);
    check("load: Cancel loads nothing and leaves the preview as it was", applies().length === 0 && !!(await page.$("#imp-rows")) && (await page.textContent("#imp-apply")).trim() === "Load 3 rows" && !(await page.$("#imp-done")));
    // two presses: one question; a press while it is open adds nothing
    await page.evaluate(() => { importApply(); importApply(); });
    await page.waitForSelector(CF);
    check("load: one question at a time", (await cfInfo(page)).n === 1);
    await yes(page);
    await page.waitForSelector("#imp-done");
    check("load: once confirmed the rows are sent with apply, once", applies().length === 1 && applies()[0].rows.length === 3);
    // the browser's Back to the list while the question is open: a yes afterwards loads nothing
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    await page.waitForSelector(CF);
    await page.goBack();
    await page.waitForFunction(() => location.hash !== "#/import" && !document.querySelector("#screen-import"));
    if (await page.$(CF)) await yes(page);
    await page.waitForTimeout(200);
    check("load: a yes after the browser's Back left Import loads nothing", applies().length === 1 && !(await page.$(CF)), applies().length);
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    // the button and the question count the same rows (one helper)
    const cnt = await page.evaluate(() => [importToLoad({ update: 2, pending: 1 }), importToLoad({ update: 1, pending: 0, create: 2, to_order: 3, off_order: 4 })].join());
    check("load: importToLoad counts update, pending, new, to order and off order", cnt === "3,10", cnt);
    // the rows from a full summary: order, labels, zeros left out
    const all = await page.evaluate(() => importConfirmRows({ create: 2, arrived: 1, repriced: 3, new_designs: 1, new_colours: 2, new_brands: 1, to_order: 4, off_order: 0, pending: 0, update: 5, same: 7, error: 0 }).map((r) => r.label + "=" + r.becomes).join("|"));
    check("load: Will update first, then the other counts in order, those at 0, No change, arrivals and price changes left out", all === "Will update=5|New pieces=2|New designs=1|New colours=2|New brands=1|Marked to order=4", all);
    const ofs = await page.evaluate(() => { const s = { update: 5, arrived: 1, repriced: 3 }; const en = [importOfWhich(s), importOfWhich({ update: 2, arrived: 2, repriced: 0 }), importOfWhich({ update: 4, arrived: 0, repriced: 1 }), String(importOfWhich({ update: 3 }))];
      LANG = "ru"; const ru = [importOfWhich(s), importOfWhich({ update: 21, arrived: 21, repriced: 0 })]; LANG = "en"; return en.concat(ru).join("|"); });
    check("load: arrivals and price changes (part of Will update) are one \"of which\" line, in both languages", ofs === "Of which: 1 arrives, 3 change price.|Of which: 2 arrive.|Of which: 1 changes price.|null|Из них: 1 поступает, 3 меняют цену.|Из них: 21 поступает.", ofs);
    const ruAll = await page.evaluate(() => { LANG = "ru"; const r = importConfirmRows({ create: 1, arrived: 1, repriced: 1, new_designs: 1, new_colours: 1, new_brands: 1, to_order: 1, off_order: 1, pending: 1, update: 2 }).map((x) => x.label).join("|"); LANG = "en"; return r; });
    check("load RU: every label in Russian, Will update in the summary card's words", !/[A-Za-z]/.test(ruAll) && ruAll.split("|").length === 8 && ruAll.startsWith("Будет обновлено|"), ruAll);
    // on screen: Will update, the of-which line right under it, then the other rows
    await page.evaluate(() => { const s = { update: 5, arrived: 1, repriced: 3, create: 2, pending: 0, to_order: 0, off_order: 0 }; const p = importConfirmParts(s, "zz.xlsx");
      kitConfirm({ title: "ZZ", body: p.body, changes: p.changes, ok: "Load", lang: "en" }); });
    const om = await cfInfo(page);
    const order = await page.evaluate(() => [...document.querySelectorAll(".kit-confirm .kit-change-lbl, .kit-confirm .imp-of-which")].map((n) => n.textContent.trim()).join("|"));
    check("load: the of-which line sits right under Will update, quiet, before the other rows", rowsAre(om, [["Will update", "", "5"], ["New pieces", "", "2"]])
      && order === "Will update|Of which: 1 arrives, 3 change price.|New pieces" && /File: zz\.xlsx/.test(om.text) && await page.$eval(".kit-confirm .imp-of-which", (n) => n.classList.contains("kit-calm")), order);
    await no(page);
    const plur = await page.evaluate(() => { LANG = "ru"; const r = [1, 2, 5, 11, 21, 22, 25, 101].map((n) => tr("Load {r}?", { r: pl(n, "row") })).join("|"); LANG = "en"; return r + "|" + [1, 2].map((n) => tr("Load {r}?", { r: pl(n, "row") })).join("|"); });
    check("load: the title counts rows in both languages (Russian one, few, many)", plur === "Загрузить 1 строку?|Загрузить 2 строки?|Загрузить 5 строк?|Загрузить 11 строк?|Загрузить 21 строку?|Загрузить 22 строки?|Загрузить 25 строк?|Загрузить 101 строку?|Load 1 row?|Load 2 rows?", plur);
    // Russian, end to end (the same file again: the waiting row only)
    await page.evaluate(() => setLang("ru"));
    await page.setInputFiles("#imp-file", FX("upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    const ru = await cfInfo(page);
    check("load: a preview with no summary line prints no \"null\" in its place", !(await page.evaluate(() => [...document.querySelector("#screen-import").childNodes].some((n) => n.nodeType === 3 && /null/.test(n.textContent)))));
    check("load RU: the question in Russian", ru.title === "Загрузить 1 строку?" && rowsAre(ru, [["Ждут своего изделия", "", "1"]]) && ru.ok === "Загрузить" && ru.cancel === "Отмена" && /Файл: upload_ok\.xlsx/.test(ru.text), JSON.stringify(ru));
    await no(page);
    check("load RU: Cancel loads nothing", applies().length === 1);
    await page.evaluate(() => setLang("en"));
    check("load: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("confirms: Make main", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const mains = () => mock.calls.filter((c) => c.action === "photo_main");
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    const ids = () => page.$$eval("#pc-photos li", (ns) => ns.map((n) => Number(n.getAttribute("data-photo"))));
    const mainIds = () => page.$$eval("#pc-photos li", (ns) => ns.filter((n) => [...n.querySelectorAll(".ph-tag")].some((t) => /^(Main|Главное)$/.test(t.textContent.trim()))).map((n) => Number(n.getAttribute("data-photo"))));
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    const list0 = await ids(), prev = (await mainIds())[0];
    const at = list0.length - 1, other = list0[at];
    let n0 = mains().length;
    await page.click(`#pc-photos [data-photo-main="${other}"]`);
    const i = await cfInfo(page);
    check("make main: asks first, the main photo was → becomes by place, the line about the list cards, the verb on a primary button, nothing sent yet",
      i.title === "Make this the main photo?" && rowsAre(i, [["Main photo", "Photo " + (list0.indexOf(prev) + 1), "Photo " + (at + 1)]]) && /The list cards show the main photo\./.test(i.text)
      && i.ok === "Make main" && i.primary && !i.danger && i.focus && i.cancel === "Cancel" && mains().length === n0, JSON.stringify(i));
    await no(page);
    check("make main: Cancel sends nothing and changes nothing", mains().length === n0 && (await ids()).join() === list0.join() && (await mainIds()).join() === String(prev));
    await page.click(`#pc-photos [data-photo-main="${other}"]`);
    await yes(page);
    await page.waitForFunction((o) => [...document.querySelectorAll("#pc-photos li")].some((n) => n.getAttribute("data-photo") === String(o) && /Main/.test(n.textContent)) && !S.pc.ed.busy, other);
    check("make main: once confirmed, photo_main is sent once for the piece and the photo, and it is Main", mains().length === n0 + 1 && mains().pop().photo_id === other && mains()[mains().length - 1].piece_id === sp.piece_id && (await mainIds()).join() === String(other));
    check("make main: no undo bar", !(await page.$(".kit-undo")));
    // the design's main is a photo of another colour: it asks all the same, naming it so
    await page.evaluate(() => { S.pc.ed.ph.main = "zz-another-colour-thumb.webp"; renderPiece(); });
    const l1 = await ids();
    await page.click(`#pc-photos [data-photo-main="${l1[1]}"]`);
    const i2 = await cfInfo(page);
    check("make main: a main of another colour still asks, was \"Another colour's photo\"", rowsAre(i2, [["Main photo", "Another colour's photo", "Photo 2"]]), JSON.stringify(i2.rows));
    await no(page);
    // no main at all: only the new one
    await page.evaluate(() => { S.pc.ed.ph.main = null; renderPiece(); });
    await page.click(`#pc-photos [data-photo-main="${l1[1]}"]`);
    const i3 = await cfInfo(page);
    check("make main: no main yet → only the new one", rowsAre(i3, [["Main photo", "", "Photo 2"]]), JSON.stringify(i3.rows));
    await no(page);
    // the page left while the question is open: nothing is sent
    n0 = mains().length;
    await page.click(`#pc-photos [data-photo-main="${l1[1]}"]`);
    await page.waitForSelector(CF);
    await page.evaluate(() => { S.pc.ed = null; renderPiece(); });
    await page.waitForTimeout(50);
    if (await page.$(CF)) await yes(page);
    await page.waitForTimeout(150);
    check("make main: a yes after the editor started again sends nothing", mains().length === n0);
    // the browser's Back while a question is open: the page goes, and a yes afterwards sends nothing
    const removes = () => mock.calls.filter((c) => c.action === "photo_remove");
    for (const [what, sel, sent] of [["Make main", "data-photo-main", mains], ["Remove photo", "data-photo-remove", removes]]) {
      await toList(page);
      await openId(page, sp.piece_id);
      await page.waitForSelector("#pc-photos li img");
      const pid = (await ids())[1], before = sent().length;
      await page.click(`#pc-photos [${sel}="${pid}"]`);
      await page.waitForSelector(CF);
      await page.goBack();
      await page.waitForFunction(() => !S.pc && location.hash === "#/pieces");
      if (await page.$(CF)) await yes(page);
      await page.waitForTimeout(150);
      check("make main: " + what + " confirmed after the browser's Back left the page sends nothing", sent().length === before && !(await page.$(CF)), sent().length - before);
    }
    await toList(page);
    // Russian
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos li img");
    await page.evaluate(() => setLang("ru"));
    const l2 = await ids();
    await page.click(`#pc-photos [data-photo-main="${l2[2]}"]`);
    const ru = await cfInfo(page);
    check("make main RU: the question, the row, the line and the verb in Russian", ru.title === "Сделать это фото главным?" && rowsAre(ru, [["Главное фото", "Фото " + (l2.indexOf((await mainIds())[0]) + 1), "Фото 3"]])
      && /Карточки в списке показывают главное фото\./.test(ru.text) && ru.ok === "Сделать главным" && ru.cancel === "Отмена", JSON.stringify(ru));
    await no(page);
    await page.evaluate(() => setLang("en"));
    check("make main: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // the 1280 px screenshot of the Load question, in Russian, on a fresh file
  if (SHOTS) await run("confirms: screenshot 1280", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { dsf: 2 });
    await settled(page);
    await page.evaluate(() => setLang("ru"));
    await page.click("#tab-import");
    await page.waitForSelector("#screen-import");
    await page.setInputFiles("#imp-file", path.join(__dirname, "fixtures", "upload_ok.xlsx"));
    await page.waitForSelector("#imp-apply");
    await page.click("#imp-apply");
    await cfInfo(page); await page.waitForTimeout(400);
    await shot(page, "import-confirm-1280-ru");
    await ctx.close();
  });
  // the 390 px screenshot of the price question, in Russian
  if (SHOTS) await run("confirms: screenshot 390", async () => {
    const { ctx, page } = await setup(browser, { width: 390, height: 844 }, { touch: true, dsf: 2 });
    await settled(page);
    const pp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.price_uzs);
    pp.price_uzs = 31500000;
    await page.evaluate(() => setLang("ru"));
    await openId(page, pp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    await page.fill("#pe-price", "45 000 000");
    await page.click("#pe-fields-submit");
    await cfInfo(page); await page.waitForTimeout(400);
    await shot(page, "price-confirm-390-ru");
    await ctx.close();
  });

  // the 390 px screenshot of the Make main question, in Russian
  if (SHOTS) await run("confirms: screenshot make main 390", async () => {
    const { ctx, page } = await setup(browser, { width: 390, height: 844 }, { touch: true, dsf: 2 });
    await settled(page);
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    await page.evaluate(() => setLang("ru"));
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    const ids = await page.$$eval("#pc-photos [data-photo-main]", (ns) => ns.map((n) => n.getAttribute("data-photo-main")));
    await page.click(`#pc-photos [data-photo-main="${ids[ids.length - 1]}"]`);
    await cfInfo(page); await page.waitForTimeout(400);
    await shot(page, "make-main-390-ru");
    await ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone from the built page; the photo question's words in Russian.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm(") && !BUILT.includes("ph-ask"));
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const ru = await page.evaluate(() => { setLang("ru"); const r = [tr("Remove this photo?"), tr("This cannot be undone."), tr("Remove photo"), tr("Keep photo"), tr("Serial number"), tr("Status"), tr("Store")]; setLang("en"); return r; });
    check("kit confirm (RU): the photo question and the list's labels are Russian", ru.join("|") === "Удалить это фото?|Это нельзя отменить.|Удалить фото|Оставить фото|Серийный номер|Статус|Магазин", ru.join("|"));
    check("kit confirm: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---- unsaved typing (ui/unsaved.js): Editor mode with a changed field or a status chosen, not yet submitted
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    // the sheet's scrim covers the bar: a click is sent to the element itself, as Enter on it with the keyboard would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    const hash = () => page.evaluate(() => location.hash);
    const tp = pieceOf("in_stock", (p) => p.barcode && p.size);
    const other = pieceOf("in_stock", (p) => p !== tp);
    const edOn = async () => { await openId(page, tp.piece_id); if (!(await page.evaluate(() => S.editor))) await page.click("#pc-editor-switch"); await page.waitForSelector("#pe-size"); };
    await page.evaluate(() => { location.hash = "#/pieces"; }); await page.waitForTimeout(60);
    await edOn();
    check("unsaved: Editor mode, nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await page.click("#piece-back"); await page.waitForSelector("#piece-page", { state: "detached", timeout: 2000 }).catch(() => {});
    check("unsaved: Editor mode, nothing typed: Back leaves at once", (await confirms()) === 0 && !(await page.$("#piece-page")) && (await hash()) === "#/pieces");
    await edOn();
    const size0 = await page.inputValue("#pe-size");
    await page.fill("#pe-size", "Zz 1");
    check("unsaved: a changed field: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#pe-size", size0);
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.selectOption("#pe-state", "damaged");
    check("unsaved: a status chosen and not submitted: dirty", (await unloadPrevented()) === true);
    await page.selectOption("#pe-state", "");
    await page.fill("#pe-size", "Zz 1");
    await page.focus("#pe-size");
    // the page's ways out, the Editor switch, and the bar's
    for (const [name, how] of [["the page's Back", () => page.click("#piece-back")],
      ["Editor mode off", () => page.click("#pc-editor-switch")],
      ["another piece", () => page.evaluate((i) => { openPiece(i); }, other.piece_id)],
      ["a tab", () => page.evaluate(() => { const a = document.querySelector("#tab-review"); a.click(); a.click(); })],
      ["the wordmark", () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]'); }],
      ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once, with the kit's question", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the page, Editor mode, the text and the place", (await page.inputValue("#pe-size")) === "Zz 1" && !!(await page.$("#pc-editor-band"))
        && (await page.evaluate(() => S.pc && S.pc.id)) === tp.piece_id && (await hash()) === "#/piece/" + tp.piece_id && (await gates(page)).length === 0);
    }
    check("unsaved: Stay gives the focus back to the field", (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "pe-size");
    // Leave on Editor mode off: the mode goes off, the typing is dropped; on again, the field is as loaded
    await page.click("#pc-editor-switch"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-editor-band"));
    check("unsaved: Leave on Editor mode off switches it off and drops the typing", (await unloadPrevented()) === false && editCalls("edit_piece").length === 0);
    await page.click("#pc-editor-switch"); await page.waitForSelector("#pe-size");
    check("unsaved: on again, the field is as loaded", (await page.inputValue("#pe-size")) === size0);
    // Leave on a tab
    await page.fill("#pe-size", "Zz 1");
    await tap("#tab-review"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/review"); await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there, closes the page, sends nothing", !(await page.$("#piece-page")) && editCalls("edit_piece").length === 0 && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Leave on the page's Back
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");    // Editor mode stays on while other pieces are opened
    await page.fill("#pe-size", "Zz 1");
    await page.click("#piece-back"); await cfInfo(page); await yes(page);
    await page.waitForSelector("#piece-page", { state: "detached" });
    check("unsaved: Leave on the page's Back goes back to the list and sends nothing", editCalls("edit_piece").length === 0 && (await unloadPrevented()) === false && (await hash()) === "#/pieces");
    // the browser's Back
    await page.evaluate(() => { location.hash = "#/review"; }); await page.waitForTimeout(60);
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 2"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the text", afterStay.hash === before.hash && afterStay.len === before.len && (await page.inputValue("#pe-size")) === "Zz 2", { before, afterStay });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/pieces"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone (the list) and drops the typing", !(await page.$("#piece-page")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a design chosen (a search by its button, then the list), nothing typed in the fields: Back asks all the same
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-design-q", "zz-"); await page.click("#pe-design-go");
    await page.waitForSelector("#pe-design option[value^='ZM-']", { state: "attached" });
    check("unsaved: a design search alone is not dirty", (await unloadPrevented()) === false);
    const dsg = await page.$eval("#pe-design option[value^='ZM-']", (n) => n.value);
    await page.selectOption("#pe-design", dsg);
    await page.waitForFunction((v) => S.pc && S.pc.ed && S.pc.ed.fx.design === v, dsg);
    check("unsaved: a design chosen makes the piece dirty", (await unloadPrevented()) === true);
    const beforeD = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: after a design chosen, Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterD = await page.evaluate(() => ({ hash: location.hash, len: history.length, design: S.pc && S.pc.ed && S.pc.ed.fx.design }));
    check("unsaved: Stay on Back after a design keeps the address, the history and the design", afterD.hash === beforeD.hash && afterD.len === beforeD.len && afterD.design === dsg, { beforeD, afterD });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/pieces"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back after a design goes back, closes the piece, sends nothing", !(await page.$("#piece-page")) && (await confirms()) === 0 && (await unloadPrevented()) === false && editCalls("edit_piece").length === 0);
    // a refused save still asks; a saved one does not
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-price", "abc");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => !document.querySelector("#pe-fields-err").hidden);
    check("unsaved: after a refused save it is still dirty", (await unloadPrevented()) === true);
    await page.click("#piece-back");
    check("unsaved: after a refused save Back still asks", kitQ(await cfInfo(page)));
    await no(page);
    await page.fill("#pe-price", String(tp.price_uzs || ""));
    await page.fill("#pe-size", "Zz 3");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /Zz 3/.test(document.querySelector("#pc-facts").textContent));
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await page.click("#piece-back"); await page.waitForSelector("#piece-page", { state: "detached", timeout: 2000 }).catch(() => {});
    check("unsaved: after a save Back leaves at once (past the kit's guard step), to the list", (await confirms()) === 0 && !(await page.$("#piece-page")) && (await hash()) === "#/pieces");
    // Leave on Lock: locked, nothing sent
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 4");
    const n = editCalls("edit_piece").length;
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    check("unsaved: Leave on Lock locks and sends nothing", editCalls("edit_piece").length === n && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- links from a piece's page to another tool's page (ui/back.js)
  await run("cross-tool", async () => {
    const CRM = ROOT + "crm/", REG = ROOT + "registry/";
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
    // the other tools are a blank page under the same made-up address (the tab's sessionStorage is shared with it)
    for (const u of [CRM, REG]) await page.route(u + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" }));
    const markNow = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    const sp = pieceOf("sold");
    const reopened = () => page.waitForFunction((i) => typeof S !== "undefined" && S.pc && S.pc.id === i && S.pc.d && document.querySelector("#piece-page #pc-title"), sp.piece_id);
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-buyer-list a.b-client");
    let len = await page.evaluate(() => history.length);
    const clientHref = await page.$eval("#pc-buyer-list a.b-client", (a) => a.href);
    await page.click("#pc-buyer-list a.b-client"); await page.waitForURL(clientHref);
    let mark = await markNow();
    check("cross-tool: a buyer's link opens the CRM in the same tab and writes the mark (a piece)", clientHref.startsWith(CRM + "#") && !!mark && mark.from === "inventory" && mark.thing === "piece" && mark.to === clientHref && mark.len === len + 1, JSON.stringify(mark));
    await page.goBack(); await reopened();
    check("cross-tool: Back from the CRM shows the piece again", await page.evaluate((i) => location.hash === "#/piece/" + i, sp.piece_id));
    // the same link again: the step ahead is replaced, the history is no longer, and the mark still fits what the other page will see
    await page.click("#pc-buyer-list a.b-client"); await page.waitForURL(clientHref);
    mark = await markNow();
    const there = await page.evaluate(() => [history.length, document.referrer]);
    check("cross-tool: the same link a second time: the mark fits the page it opens (history no longer than it says, the page left named)", !!mark && mark.to === clientHref && there[0] === len + 1 && there[0] <= mark.len
      && mark.ref.endsWith("#/piece/" + sp.piece_id) && (!there[1] || there[1] === mark.ref.split("#")[0]), JSON.stringify([mark, there]));
    await page.goBack(); await reopened();
    len = await page.evaluate(() => history.length);
    const tkHref = await page.$eval("#pc-history li a.ev-ticket", (a) => a.href);
    await page.click("#pc-history li a.ev-ticket"); await page.waitForURL(tkHref);
    mark = await markNow();
    check("cross-tool: a ticket's link opens the Registry and writes the mark", tkHref.startsWith(REG + "#/ticket/") && !!mark && mark.thing === "piece" && mark.to === tkHref && mark.len === len + 1, JSON.stringify(mark));
    await page.goBack(); await reopened();
    // the piece's own Back is as before: nothing links to a piece from another tool
    check("cross-tool: the piece's own Back is the normal one", norm(await page.textContent("#piece-back")) === "←Back" || norm(await page.textContent("#piece-back")) === "← Back", await page.textContent("#piece-back"));
    // Editor mode with something typed: the question first; Stay keeps the piece and writes no mark
    await page.evaluate(() => sessionStorage.removeItem("delardi_back"));
    await page.click("#pc-editor-switch"); await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 9"); await page.waitForTimeout(50);
    await page.waitForSelector("#pc-history li a.ev-ticket");
    await page.click("#pc-history li a.ev-ticket");
    const q = await cfInfo(page);
    check("cross-tool: typing in Editor mode: the link asks the kit's question", q.title === "Leave without saving?", JSON.stringify(q));
    await no(page);
    check("cross-tool: Stay keeps the piece and the typing, with no mark", (await page.inputValue("#pe-size")) === "Zz 9" && (await markNow()) === null && await page.evaluate((i) => location.hash === "#/piece/" + i, sp.piece_id));
    await page.click("#pc-history li a.ev-ticket"); await cfInfo(page); await yes(page);
    await page.waitForURL(tkHref);
    check("cross-tool: Leave follows the link with the mark", ((await markNow()) || {}).to === tkHref);
    check("cross-tool: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await browser.close();
  if (leaks.length) console.log("network: the local proxy refused " + leaks.length + " connection(s) (speculative preconnects): " + [...new Set(leaks)].join(", "));
  check("network: every call to the API host was answered by the mock, none went to the network", unrouted.length === 0, unrouted.slice(0, 5).join(" | ") + " (" + unrouted.length + ")");
  sink.close();
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
