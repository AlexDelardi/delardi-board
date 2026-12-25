// What the Performance page's checks share (qa/test.js runs them): the browser with the stand-in for perf-api (qa/mock.js),
// the count of the checks, and the page's most used moves.
const fs = require("fs");
const path = require("path");
const mock = require("./mock");

const HTML_FILE = path.join(__dirname, "..", "..", "index.html");
const PAGE_URL = "https://alexdelardi.github.io/delardi-board/performance/";
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/perf-api";
const SHOTS = process.env.SHOTS || "";

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail) {
  (ok ? pass++ : fail++);
  results.push((ok ? "PASS " : "FAIL ") + name + (detail !== undefined && !ok ? "  → " + detail : ""));
}
const BUILT = fs.readFileSync(HTML_FILE, "utf8");
const norm = (s) => String(s || "").replace(/[\s  ]+/g, " ").trim();

// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
// opts: pass (whose session), hash, query, now (the browser's date), wait (what is waited for), login: false, keepMock,
//   net[action]: how the next call goes: "abort" (never reaches the service), "lost" (done, but the answer is lost), "500", "401",
//     "refused" (an error 500 with nothing done: "500" does the work and loses it on the way back), a number (ms late),
//     { ms, then: "abort", "500" (both done, and the answer lost), "never" (does not reach the service) or "refused" }, { say: [status, sentence] } (refused in these words); an array is used up one call after the other. It is given back as net, so a
//     test can change it on the way;
//   patch[action]: (data, body) => data, an answer of the stand-in changed.
// NOW: the stand-in's own day, 17 October 2031, unless a test sets another: its last month is the running one.
const NOW = "2031-10-17T08:00:00Z";
async function setup(browser, viewport, opts = {}) {
  if (!opts.keepMock) mock.reset();
  const ctx = await browser.newContext({ viewport, locale: "en-GB", acceptDownloads: false });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], foreign = [], net = Object.assign({}, opts.net);
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  // The single sign-in (ui/hub.js) is off here: the page starts from a session seeded in the tab (login below), and every
  // call to kitHubGate (the tool is locked: the home page takes over) is written down in window.__gates.
  const html = recordGates(BUILT.replace("<head>", "<head><script>window.__HUB_OFF = true;</script>"));
  await page.route("**/*", async (r) => {
    const u = r.request().url();
    if (u.startsWith("data:")) return r.continue();
    if (u.startsWith(PAGE_URL)) return r.fulfill({ status: 200, contentType: "text/html", body: html });
    if (u === API) {
      const body = JSON.parse(r.request().postData() || "{}");
      const answer = (status, data) => r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) }).catch(() => { /* the page is gone */ });
      let how = net[body.action];
      if (Array.isArray(how)) how = how.shift();                       // one call after the other
      if (how === "abort") return r.abort();
      if (how && how.then === "never") { await new Promise((res) => setTimeout(res, how.ms)); return r.abort(); }
      if (how === "refused" || (how && how.then === "refused")) { if (how.ms) await new Promise((res) => setTimeout(res, how.ms)); return answer(500, { error: "Something went wrong on the server." }); }
      if (how && how.say) return answer(how.say[0], { error: how.say[1] });
      if (typeof how === "string" && how !== "lost") return answer(Number(how), { error: how === "401" ? "Your session has expired. Enter your passcode again." : "Something went wrong on the server." });
      const [status, data] = mock.handle(body);
      const ms = (typeof how === "number" ? how : how && how.ms) || mock.delay[body.action];
      if (ms) await new Promise((res) => setTimeout(res, ms));
      if (how === "lost" || (how && how.then === "abort")) return r.abort();
      if (how && how.then) return answer(Number(how.then), { error: "Something went wrong on the server." });
      return answer(status, status === 200 && opts.patch && opts.patch[body.action] ? opts.patch[body.action](JSON.parse(JSON.stringify(data)), body) : data);
    }
    foreign.push(u);
    return r.fulfill({ status: 404, body: "" });
  });
  // The seasonal decoration follows the calendar. Every test runs with it switched off by the address, so the suite
  // reads the same all year; the season's own tests set the browser's date (opts.now) and leave the address alone.
  if (opts.login !== false) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); sessionStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, [SESSION_KEY, sessionFor(opts.pass || "demo", opts.now || NOW)]);
  await page.clock.setFixedTime(new Date(opts.now || NOW));
  await page.goto(PAGE_URL + (opts.query === undefined ? "?season=off" : opts.query) + (opts.hash || ""));
  if (opts.login !== false) await (opts.wait || loaded)(page);
  return { ctx, page, errors, foreign, net };
}
// A session for this passcode's person, as the home page would have handed it over: put in the tab once, so a reload
// after a lock does not bring it back.
const SESSION_KEY = "perf_session";
function sessionFor(pass, at) {
  const d = mock.signIn(pass, at);
  return JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at });
}
// Signs in again after the page was locked: the home page's job in production, here a fresh session and a reload.
async function login(page, pass = "demo") {
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor(pass, NOW)]);
  await page.reload();
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
const loaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && S.doc && !S.busy && document.querySelector("main .screen"));
// Nothing slides sideways: not the page, and no table is wider than the room its frame gives it.
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll("main .tbl")].filter((t) => t.getClientRects().length).every((t) => {
  const p = t.parentElement, cs = getComputedStyle(p), r = p.getBoundingClientRect();
  return t.getBoundingClientRect().right <= r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight) + 1; }));
const cells = (page, sel) => page.$$eval(sel, (rs) => rs.map((r) => [...r.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())));
const callsOf = (a) => mock.calls.filter((c) => c.action === a);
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
// The kit's confirm: what it says (title, the rows of what changes, the confirming verb), and pressing either button.
// The confirming button ignores a click for its first 300 ms.
const confirmInfo = async (page) => { await page.waitForSelector(".kit-confirm"); return page.evaluate(() => { const d = document.querySelector(".kit-confirm"), t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim();
  return { title: t(d.querySelector(".kit-dlg-title")), ok: t(d.querySelector("[data-kit-ok]")), body: t(d.querySelector(".kit-calm")),
    // rows: what changes; after: what comes out of it (a payout's estimate and what is paid over or under it)
    ...Object.fromEntries([["rows", (n) => !n.closest(".inc-after")], ["after", (n) => !!n.closest(".inc-after")]].map(([k, keep]) => [k, [...d.querySelectorAll(".kit-change")].filter(keep).map((r) => t(r.querySelector(".kit-change-lbl")) + ": " + (r.querySelector(".kit-change-was") ? t(r.querySelector(".kit-change-was")) + " → " : "") + t(r.querySelector(".kit-change-new")))])) }; }); };
const confirmOk = async (page) => { await page.waitForSelector(".kit-confirm [data-kit-ok]"); await page.waitForTimeout(350); await page.click(".kit-confirm [data-kit-ok]"); await page.waitForSelector(".kit-confirm", { state: "detached" }); };
const confirmCancel = async (page) => { await page.waitForSelector(".kit-confirm [data-kit-cancel]"); await page.click(".kit-confirm [data-kit-cancel]"); await page.waitForSelector(".kit-confirm", { state: "detached" }); };
async function shot(page, name, full) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: !!full });
}

// so'm or dollars, chosen in the menu
async function setCurrency(page, c) {
  await openMenu(page);
  await page.click(`#kit-menu [data-cur=${c}]`);
  await closeMenu(page);
}
// Inputs for someone who may only look: nothing to type, press or choose below the title (the month itself is chosen beside it)
const figuresOnly = (page) => page.$$eval("#screen-inputs :is(input, button, select, textarea, form)", (ns) => ns.filter((n) => !n.closest(".month-picker")).length === 0);
const focusOn = (page) => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? "nothing" : a.id ? "#" + a.id : a.getAttribute("class") ? "." + a.getAttribute("class").split(" ")[0] : a.tagName; });
// the screen the address names, without the period that follows it ("#/month" of "#/month/2031-10")
const addrOf = (page) => page.evaluate(() => location.hash.replace(/\/\d{4}(-\d\d)?$/, ""));
const addrIs = (page, a) => page.waitForFunction((x) => location.hash.replace(/\/\d{4}(-\d\d)?$/, "") === x, a);
const toastOn = (page) => page.evaluate(() => { const t = document.querySelector("#toast"); return t.classList.contains("show") ? t.textContent : ""; });      // the passing word that is up
const stayed = (page) => page.$$eval("#toast-stay p", (n) => n.map((x) => x.textContent));      // the messages that stay until they are closed
const asks = (page) => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
// My performance has drawn its person; the tabs with a star at the open one
const myLoaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.my && S.my.doc && !S.my.busy && document.querySelector("#my-screen #my-name"));
const tabsOf = (page) => page.$$eval(".kit-tabs .kit-tab", (ts) => ts.map((t) => t.textContent + (t.getAttribute("aria-current") === "page" ? "*" : "")).join());
const myText = (page, sel) => page.$eval(sel, (n) => n.textContent.replace(/[\s  ]+/g, " ").trim());

const counts = () => ({ pass, fail });
module.exports = {
  NOW,
  fs, path, mock, HTML_FILE, PAGE_URL, API, SHOTS, results, check, BUILT, norm, recordGates, setup, SESSION_KEY,
  sessionFor, login, gates, handedOver, loaded, noHScroll, cells, callsOf, barParts, barTitle, openMenu, closeMenu,
  chooseLang, confirmInfo, confirmOk, confirmCancel, shot,
  setCurrency, figuresOnly, focusOn, addrOf, addrIs, toastOn, stayed, asks, myLoaded, tabsOf, myText, counts,
};
