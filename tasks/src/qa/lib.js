// What the Task tracker's checks share (qa/test.js runs them): the browser with the stand-in for tasks-api (qa/mock.js), the
// count of the checks, and the page's most used moves.
const fs = require("fs");
const path = require("path");
const mock = require("./mock");

const HTML_FILE = path.join(__dirname, "..", "..", "index.html");
const PAGE_URL = "https://alexdelardi.github.io/delardi-board/tasks/";
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/tasks-api";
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
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
// opts: pass (whose session), hash, query, now (the browser's date stands still there), clock (the browser's date starts there
//   and goes on; page.clock.fastForward moves it, with the timers), touch, lang, login: false, keep (the
//   stand-in's data stays), net[action]: how the next call goes: "abort" (never reaches the service), "lost" (done, but the
//     answer is lost), "refused" (an error 500, nothing done), "401", a number (ms late), { ms, then: "abort" | "lost" |
//     "refused" } (the same, ms late), { say: [status, sentence] }, { foreign: text, status } (an answer that is not the
//     service's, which hears nothing: the sign-in page of a public Wi-Fi), { first: fn } (called just before the service works, for
//     what somebody else does at that moment); an array is used up one call after the other, anything else goes for every
//     call. It is given back as net, so a test can change it on the way.
async function setup(browser, viewport, opts = {}) {
  if (opts.keep !== true) mock.reset();
  const ctx = await browser.newContext({ viewport, locale: "en-GB", hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], foreign = [], net = Object.assign({}, opts.net);
  const traffic = { now: 0, max: 0 };                                  // how many requests that change something are on their way at once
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
      const body = JSON.parse(r.request().postData() || "{}"), writes = ["save", "comment", "tick", "archive"].includes(body.action);
      if (writes) { traffic.now++; traffic.max = Math.max(traffic.max, traffic.now); }
      try { await serve(r, body); } finally { if (writes) traffic.now--; }
      return;
    }
    foreign.push(u);
    return r.fulfill({ status: 404, body: "" });
  });
  async function serve(r, body) {
    const answer = (status, data) => r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) }).catch(() => { /* the page is gone */ });
    const late = (ms) => (ms ? new Promise((res) => setTimeout(res, ms)) : null);
    let how = net[body.action];
    if (Array.isArray(how)) how = how.shift();                       // one call after the other
    const then = how && typeof how === "object" ? how.then : typeof how === "string" ? how : null, ms = typeof how === "number" ? how : (how && how.ms) || 0;
    if (then === "abort") { await late(ms); return r.abort(); }
    if (then === "refused") { await late(ms); return answer(500, { error: "Something went wrong on the server." }); }
    if (then === "401") { await late(ms); return answer(401, { error: "Your session has expired. Enter your passcode again." }); }
    if (how && how.say) { await late(ms); return answer(how.say[0], { error: how.say[1] }); }
    if (how && how.foreign !== undefined) { await late(ms); return r.fulfill({ status: how.status || 200, contentType: "text/html", headers: { "Access-Control-Allow-Origin": "*" }, body: how.foreign }).catch(() => { /* the page is gone */ }); }
    if (how && how.first) how.first();
    // The server answers at once and the answer is slow on its way: what it says is the task as it stood when the
    // request arrived, so an answer that lands late may be older than one that landed before it.
    const [status, data] = mock.handle(body);
    await late(ms || mock.delay[body.action]);
    if (then === "lost") return r.abort();
    return answer(status, data);
  }
  if (opts.login !== false) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); sessionStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, [SESSION_KEY, sessionFor(opts.pass || "demo", opts.now || opts.clock)]);
  if (opts.lang) await page.addInitScript((l) => { try { localStorage.setItem("delardi_lang", l); } catch (e) { /* ignore */ } }, opts.lang);
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
  if (opts.clock) { await page.clock.install({ time: new Date(opts.clock) }); }
  await page.goto(PAGE_URL + (opts.query === undefined ? "?season=off" : opts.query) + (opts.hash || ""));
  if (opts.login !== false) await loaded(page);
  return { ctx, page, errors, foreign, net, traffic };
}
// A session for this passcode's person, as the home page would have handed it over: put in the tab once, so a reload
// after a lock does not bring it back.
const SESSION_KEY = "tasks_session";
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
const titles = (page, sel) => page.$$eval(sel + " .task-title", (ns) => ns.map((n) => n.textContent));
const callsOf = (a) => mock.calls.filter((c) => c.action === a);
const toastText = (page) => page.textContent("#toast");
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
// Somebody else at work on another screen: the same service, their own session. → the answer
function other(pass, action, body) {
  const [status, data] = mock.handle(Object.assign({ action, token: mock.signIn(pass).token }, body));
  mock.calls.pop();                                                    // not one of the page's calls
  if (status !== 200) throw new Error("the other person was refused: " + data.error);
  return data;
}
const taskOf = (title) => mock.tasks.find((t) => t.title === title);
const stayed = (page) => page.$$eval("#toast-stay p", (n) => n.map((x) => x.textContent));      // the messages that stay until they are closed
const toastOn = (page) => page.evaluate(() => { const t = document.querySelector("#toast"); return t.classList.contains("show") ? t.textContent : ""; });      // the passing word that is up
// The undo bar (ui/undo.js): what it says, once it has said it. And: a press with the mouse on the middle of something, then a
// second one at the same place after gap ms, whatever stands there by then.
const undoText = async (page) => { await page.waitForFunction(() => (document.querySelector(".kit-undo-text") || {}).textContent); return page.textContent(".kit-undo-text"); };
async function doubleTap(page, sel, gap) {
  await page.locator(sel).first().scrollIntoViewIfNeeded();
  const b = await page.locator(sel).first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.click(x, y); await page.waitForTimeout(gap); await page.mouse.click(x, y);
}
// An open task is there to be read (title: which one); Edit, in its head, brings the form.
const reading = (page, title) => page.waitForFunction((t) => S.panel && S.panel.task && !S.panel.busy && (!t || S.panel.task.title === t) && document.querySelector("#task-read"), title || null);
const edit = async (page) => { await page.click("#panel-edit"); await page.waitForSelector("#task-form"); };
// The same by the task's title, wherever its row stands: opened to be read, or with its form.
const readTitle = async (page, title) => { await page.evaluate((t) => { openTask(S.doc.tasks.find((x) => x.title === t).task_id); }, title); await reading(page, title); };
const openTitle = async (page, title) => { await readTitle(page, title); await edit(page); };
// The question when two people changed the same field: its title, what it says, and each field with theirs and mine
const clash = async (page) => { await page.waitForSelector("#clash"); return page.evaluate(() => { const t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim(), d = document.querySelector("#clash").closest(".kit-dlg");
  return { title: t(d.querySelector(".kit-dlg-title")), says: t(d.querySelector(".kit-calm")), rows: [...d.querySelectorAll("#clash > div")].map((r) => [t(r.querySelector("dt")), t(r.querySelector(".theirs")), t(r.querySelector(".mine"))]),
    buttons: [...d.querySelectorAll(".kit-dlg-actions button")].map(t) }; }); };
// Its answer: the button is pressed, and that question is gone (another one may stand there by then).
const answer = async (page, label) => { await page.waitForTimeout(350); const d = await page.$("#clash"); await page.click(`.kit-dlg-actions button:text-is("${label}")`); await page.waitForFunction((n) => !n.isConnected, d); };
// The archive: its rows, once it is there; and whether the focus is on this one.
const archRows = (page) => page.$$eval("#archive-list .task", (ns) => ns.map((n) => n.querySelector(".task-title").textContent));
const archList = (page) => page.waitForFunction(() => document.querySelector("#archive-list, #archive-empty, #archive-err"));
const focusIs = (page, sel) => page.evaluate((s) => !!document.activeElement && document.activeElement === document.querySelector(s), sel);

const counts = () => ({ pass, fail });
module.exports = {
  fs, path, mock, HTML_FILE, PAGE_URL, API, SHOTS, BUILT, CF, yes, no, cfInfo, rowsAre, results, check, recordGates,
  setup, SESSION_KEY, sessionFor, login, gates, handedOver, loaded, noHScroll, titles, callsOf, toastText, go,
  barParts, barTitle, openMenu, closeMenu, chooseLang, shot, archRows, archList, focusIs, counts,
  other, taskOf, stayed, toastOn, undoText, doubleTap, reading, edit, readTitle, openTitle, clash, answer,
};
