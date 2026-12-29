// What the Labels checks share (qa/test.js runs them): the browser with the stand-in for labels-api (qa/mock.js), the count
// of the checks, and the page's most used moves.
const fs = require("fs");
const path = require("path");
const mock = require("./mock");

const HTML_FILE = path.join(__dirname, "..", "..", "index.html");
const PAGE_URL = "https://alexdelardi.github.io/delardi-board/labels/";
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/labels-api";
const HUB_API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/hub-api", HOME = "https://alexdelardi.github.io/delardi-board/";
const SHOTS = process.env.SHOTS || "";
const BUILT = fs.readFileSync(HTML_FILE, "utf8");

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail) {
  (ok ? pass++ : fail++);
  results.push((ok ? "PASS " : "FAIL ") + name + (detail !== undefined && !ok ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""));
}
// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
// opts: pass (whose session), query, now (the browser's date stands still there), touch, lang, login: false, keep (the
//   stand-in's data stays), wait: false (the list is not waited for: it is not to come), net[action]: how the next call goes:
//   "abort" (never reaches the service), "lost" (the service does it and its answer never arrives), "refused" (an error 500,
//   nothing done), "401", a number (ms late), { ms, then: "abort" | "lost" | "refused" } (the same, ms late),
//   { say: [status, sentence] }, { foreign: text, status } (an answer that is not the
//   service's, which hears nothing: the sign-in page of a public Wi-Fi); an array is used up one call after the other,
//   anything else goes for every call. It is given back as net, so a check can change it on the way. The chosen pieces read
//   by their ids go by net.pieces and not by net.list, which is the screen's own list.
//   hub: true (the single sign-in is on, as in production: the shared session is seeded, hub-api says yes to everything, and
//   the home page is an empty page of the same address, so the tab keeps its storage; signInAgain below comes back from it).
async function setup(browser, viewport, opts = {}) {
  if (opts.keep !== true) mock.reset();
  const ctx = await browser.newContext({ viewport, locale: "en-GB", hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], foreign = [], net = Object.assign({}, opts.net);
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  // The single sign-in (ui/hub.js) is off here: the page starts from a session seeded in the tab (login below), and every
  // call to kitHubGate (the tool is locked: the home page takes over) is written down in window.__gates.
  // With hub: true it is on.
  const html = recordGates(opts.hub ? BUILT : BUILT.replace("<head>", "<head><script>window.__HUB_OFF = true;</script>"));
  await page.route("**/*", async (r) => {
    const u = r.request().url();
    if (u.startsWith("data:")) return r.continue();
    if (u.startsWith(PAGE_URL)) return r.fulfill({ status: 200, contentType: "text/html", body: html });
    if (u === API) return serve(r, JSON.parse(r.request().postData() || "{}"));
    if (opts.hub && u === HUB_API) return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" });
    if (opts.hub && u.split(/[?#]/)[0] === HOME) return r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Home</title>" });
    foreign.push(u);
    return r.fulfill({ status: 404, body: "" });
  });
  async function serve(r, body) {
    const answer = (status, data) => r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) }).catch(() => { /* the page is gone */ });
    const late = (ms) => (ms ? new Promise((res) => setTimeout(res, ms)) : null);
    mock.posted.push(JSON.parse(JSON.stringify(body)));              // as the page posted it, whatever becomes of it
    let how = net[body.action === "list" && body.filter && body.filter.pieces ? "pieces" : body.action];
    if (Array.isArray(how)) how = how.shift();                       // one call after the other
    const then = how && typeof how === "object" ? how.then : typeof how === "string" ? how : null, ms = typeof how === "number" ? how : (how && how.ms) || 0;
    if (then === "abort") { await late(ms); return r.abort(); }
    if (then === "lost") { mock.handle(body); await late(ms); return r.abort(); }
    if (then === "refused") { await late(ms); return answer(500, { error: "Something went wrong on the server." }); }
    if (then === "401") { await late(ms); return answer(401, { error: "Your session has expired. Enter your passcode again." }); }
    if (how && how.say) { await late(ms); return answer(how.say[0], { error: how.say[1] }); }
    if (how && how.foreign !== undefined) { await late(ms); return r.fulfill({ status: how.status || 200, contentType: "text/html", headers: { "Access-Control-Allow-Origin": "*" }, body: how.foreign }).catch(() => { /* the page is gone */ }); }
    // The service answers at once and the answer is slow on its way: one that lands late is older than one that landed before it.
    const [status, data] = mock.handle(body);
    await late(ms || mock.delay[body.action]);
    return answer(status, data);
  }
  if (opts.hub) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); localStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, [HUB_KEY, hubSession(opts.pass || "demo")]);
  else if (opts.login !== false) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); sessionStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, [SESSION_KEY, sessionFor(opts.pass || "demo", opts.now)]);
  if (opts.lang) await page.addInitScript((l) => { try { localStorage.setItem("delardi_lang", l); } catch (e) { /* ignore */ } }, opts.lang);
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
  await page.goto(PAGE_URL + (opts.query === undefined ? "?season=off" : opts.query));
  if (opts.login !== false && opts.wait !== false) await loaded(page);
  return { ctx, page, errors, foreign, net };
}
// A session for this passcode's person, as the home page would have handed it over: put in the tab once, so a reload
// after a lock does not bring it back.
const SESSION_KEY = "labels_session";
function sessionFor(pass, at) {
  const d = mock.signIn(pass, at);
  return JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at });
}
// The shared session of the single sign-in (ui/hub.js), for a page opened with hub: true, and the way back from the home page.
const HUB_KEY = "delardi_session";
const hubSession = (pass) => JSON.stringify(Object.assign(JSON.parse(sessionFor(pass)), { tools: { labels: true } }));
async function signInAgain(page, pass = "demo") {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [HUB_KEY, hubSession(pass)]);
  await page.goto(PAGE_URL + "?season=off");
}
// Signs in again after the page was locked: the home page's job in production, here a fresh session and a reload.
async function login(page, pass = "demo") {
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor(pass)]);
  await page.reload();
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
// The page stands: the start and a list have come, nothing is on its way and no search waits for its 300 ms.
const loaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && !!S.start && !!S.list && !S.loading && !qTimer && !!document.querySelector("#pieces tbody"));
// The same once whatever was asked for has been answered, well or badly.
const still = (page) => page.waitForFunction(() => typeof S !== "undefined" && !S.loading && !qTimer);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const callsOf = (a) => mock.calls.filter((c) => c.action === a);
// The calls the page posted, whether or not they reached the service (callsOf: those it heard).
const postedOf = (a) => mock.posted.filter((c) => c.action === a);
const lastFilter = () => { const c = callsOf("list").pop(); return c ? JSON.stringify(c.filter) : "no list was asked for"; };
// The rows on screen: of each its cells' words by column. And one column of all rows.
const COLS = ["brand", "article", "serial", "name", "price", "arrived", "state", "tag"];
const rowsOf = (page) => page.$$eval("#pieces tbody tr[data-id]", (trs, cols) => trs.map((tr) => Object.fromEntries([["id", tr.getAttribute("data-id")], ["picked", tr.querySelector(".c-pick input").checked]]
  .concat(cols.map((c) => [c, tr.querySelector(".c-" + c).textContent.replace(/\s+/g, " ").trim()])))), COLS);
const column = async (page, c) => (await rowsOf(page)).map((r) => r[c]);
const words = (page, sel) => page.$eval(sel, (n) => n.textContent.replace(/\s+/g, " ").trim()).catch(() => null);
const toastText = (page) => page.textContent("#toast");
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
// The language is chosen in the menu (the bar has no EN / RU): open it, choose, close it.
async function chooseLang(page, l) {
  await openMenu(page);
  await page.click(`#kit-menu [data-kit-key="lang:${l}"]`);
  await page.waitForFunction((l) => document.documentElement.lang === l, l);
  await closeMenu(page);
}
async function shot(page, name, full) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: !!full });
}

const counts = () => ({ pass, fail });
module.exports = {
  fs, path, mock, HTML_FILE, PAGE_URL, API, SHOTS, BUILT, results, check, recordGates, setup, SESSION_KEY, sessionFor, login, HOME, signInAgain, gates, handedOver, loaded, still,
  noHScroll, callsOf, postedOf, lastFilter, COLS, rowsOf, column, words, toastText, barParts, barTitle, openMenu, closeMenu, chooseLang, shot, counts,
};
