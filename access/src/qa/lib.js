// What the Access page's checks share (qa/test.js runs them): the browser with the stand-in for access-api (qa/mock.js), the
// count of the checks, and the page's most used moves.
const fs = require("fs");
const path = require("path");
const mock = require("./mock");

const HTML_FILE = path.join(__dirname, "..", "..", "index.html");
const PAGE_URL = "https://alexdelardi.github.io/delardi-board/access/";
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/access-api";
const SHOTS = process.env.SHOTS || "";
const BUILT = fs.readFileSync(HTML_FILE, "utf8");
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

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail) {
  (ok ? pass++ : fail++);
  results.push((ok ? "PASS " : "FAIL ") + name + (detail !== undefined && !ok ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""));
}
// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why)); (window.__whys = window.__whys || []).push(why);");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
async function setup(browser, viewport, opts = {}) {
  if (opts.keep !== true) mock.reset();
  const ctx = await browser.newContext({ viewport, locale: "en-GB", hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], foreign = [];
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
      const [status, data] = mock.handle(body);
      if (mock.delay[body.action]) await new Promise((res) => setTimeout(res, mock.delay[body.action]));
      return answer(r, body.action, status, data);
    }
    foreign.push(u);
    return r.fulfill({ status: 404, body: "" });
  });
  if (opts.login !== false) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); sessionStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, [SESSION_KEY, sessionFor(opts.pass || "demo", opts.now)]);
  if (opts.lang) await page.addInitScript((l) => { try { localStorage.setItem("delardi_lang", l); } catch (e) { /* ignore */ } }, opts.lang);
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
  await page.goto(PAGE_URL + (opts.query === undefined ? "?season=off" : opts.query) + (opts.hash || ""));
  if (opts.login !== false) await loaded(page);
  return { ctx, page, errors, foreign };
}
// The stand-in's answer, as sent; or, when mock.lost names the action (once), lost on the way (drop), unreadable (garble)
// or a gateway's 504 after the change was made ("504").
function answer(r, action, status, data) {
  const how = mock.lost[action];
  if (how) {
    delete mock.lost[action];
    if (how === "drop") return r.abort("connectionreset");
    if (how === "504") return r.fulfill({ status: 504, contentType: "text/html", headers: { "Access-Control-Allow-Origin": "*" }, body: "<html><body>Gateway timeout</body></html>" });
    return r.fulfill({ status: 200, contentType: "text/html", headers: { "Access-Control-Allow-Origin": "*" }, body: "<html><body>Bad gateway</body></html>" });
  }
  return r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
}
// The page with the single sign-in on (ui/hub.js), for the locks that come from it: another tab, and its idle check on
// every device. The shared session is seeded once; hub-api answers {} (touch: 401, the session is over); the home page
// answers 204, so the browser stays on this page and what is left of it can be read after the hand-over.
const HOME = "https://alexdelardi.github.io/delardi-board/";
const HUB_API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/hub-api";
async function setupHub(browser, viewport) {
  mock.reset();
  const ctx = await browser.newContext({ viewport, locale: "en-GB" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], hub = [], homes = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  const html = recordGates(BUILT);
  await ctx.route("**/*", async (r) => {
    const u = r.request().url();
    if (u.startsWith("data:")) return r.continue();
    if (u.startsWith(PAGE_URL)) return r.fulfill({ status: 200, contentType: "text/html", body: html });
    if (u === API) {
      const body = JSON.parse(r.request().postData() || "{}");
      const [status, data] = mock.handle(body);
      if (mock.delay[body.action]) await new Promise((res) => setTimeout(res, mock.delay[body.action]));
      return answer(r, body.action, status, data);
    }
    if (u === HUB_API) {
      const body = JSON.parse(r.request().postData() || "{}");
      hub.push(body.action);
      return r.fulfill({ status: body.action === "touch" ? 401 : 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" });
    }
    if (u === HOME + "blank.html") return r.fulfill({ status: 200, contentType: "text/html", body: "<html><body></body></html>" });
    if (u.startsWith(HOME)) { homes.push(u); return r.fulfill({ status: 204, body: "" }); }
    return r.fulfill({ status: 404, body: "" });
  });
  const d = mock.signIn("demo");
  await page.addInitScript((v) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); localStorage.setItem("delardi_session", v); } } catch (e) { /* ignore */ } },
    JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: { access: true } }));
  await page.goto(PAGE_URL + "?season=off");
  await loaded(page);
  return { ctx, page, errors, hub, homes };
}
// A session for this passcode's person, as the home page would have handed it over: put in the tab once, so a reload
// after a lock does not bring it back.
const SESSION_KEY = "access_session";
function sessionFor(pass, at) {
  const d = mock.signIn(pass, at);
  return JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at });
}
// Signs in again after the page was locked: the home page's job in production, here a fresh session and a reload.
async function login(page, pass = "demo") {
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor(pass)]);
  await page.reload();
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
const loaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && S.doc && document.querySelector("main .screen"));
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const names = (page, sel) => page.$$eval(sel + " .person-name", (ns) => ns.map((n) => n.textContent));
const callsOf = (a) => mock.calls.filter((c) => c.action === a);
// What the page said last: the passing word while it stands (a refusal puts it away), else the refusal that stays until it is closed.
const stayText = (page) => page.evaluate(() => { const l = document.querySelector("#toast-stay > :last-child p"); return l ? l.textContent : ""; });
const toastText = async (page) => ((await page.$("#toast.show")) ? "" : await stayText(page)) || page.textContent("#toast");
async function go(page, hash) { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(60); }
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
async function shot(page, name, full) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: !!full });
}
const person = (n) => mock.people.find((p) => p.name === n);
// Chooses a person on the screen that stands there (People or Rights): in the list from 720 px, in the picker below. A list that
// a new reading is just drawing again gets the click on its next row.
async function choose(page, n) {
  const id = person(n).person_id;
  if (await page.evaluate((id) => location.hash.endsWith("/" + id), id)) return id;
  if (await page.isVisible("#who")) await page.selectOption("#who", id); else await page.click(`#who-list li[data-id="${id}"] .person-open`);
  await page.waitForFunction((id) => location.hash.endsWith("/" + id), id);
  return id;
}
const openCard = async (page, n) => { await choose(page, n); await page.waitForFunction((n) => { const t = document.querySelector("#panel-title"); return !!t && t.textContent === n; }, n); };
// A right of a person on Rights: chooses the person first → the selector of its row.
const cell = async (page, n, k) => { const id = await choose(page, n), sel = `.cell[data-person="${id}"][data-right="${k}"]`; await page.waitForSelector(sel); return sel; };

const counts = () => ({ pass, fail });
module.exports = {
  results, counts,
  fs, path, mock, HTML_FILE, PAGE_URL, API, SHOTS, BUILT, CF, yes, no, cfInfo, rowsAre, check, recordGates, setup, answer, HOME, HUB_API, setupHub,
  SESSION_KEY, sessionFor, login, gates, handedOver, loaded, noHScroll, names, callsOf, toastText, stayText, go, barParts, barTitle, openMenu, closeMenu, chooseLang, shot, person, choose, openCard, cell,
};
