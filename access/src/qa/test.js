// Checks for the Access page against qa/mock.js, a stand-in for access-api.
// Run from access/src after a build:  python3 build.py && node qa/test.js
const { chromium } = require("playwright");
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

(async () => {
  const browser = await chromium.launch();
  const run = async (name, fn) => {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, e.message.split("\n")[0] + " @ " + ((e.stack || "").split("\n").find((l) => /qa\/test\.js/.test(l)) || "").trim().slice(-40)); }
  };
  const person = (n) => mock.people.find((p) => p.name === n);
  const openCard = async (page, n) => { await page.click(`.person:has(.person-name:text-is("${n}")) .person-open`); await page.waitForSelector("#person-panel"); };

  await run("gate", async () => {
    const out = await setup(browser, { width: 1280, height: 800 }, { login: false });
    check("gate: nothing behind a missing session, and the page hands over to the home page's sign-in", (await out.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(out.page)).join() === "access");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await out.page.$("#gate")) && !(await out.page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await login(out.page, "rep"); await handedOver(out.page);
    check("gate: a login without the access right is handed to the home page, which tells it, and sees nothing", (await out.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(out.page)).join() === "access");
    await out.ctx.close();
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    check("gate: the access manager comes in on People", (await page.textContent(".screen .title")) === "People" && (await page.getAttribute("#tab-people", "aria-current")) === "page");
    check("gate: five tabs for someone with the login log, Devices and Notices beside the others", JSON.stringify(await page.$$eval(".kit-tab", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["People", "Rights", "Devices", "Notices", "Logins"]));
    check("gate: the page talks to its own API only", foreign.length === 0, foreign);
    check("gate: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("people", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("people: the active people, in order, each a card", JSON.stringify(await names(page, "#people-on")) === JSON.stringify(["Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New", "Zz Peter Peek"]));
    const lena = await page.textContent('.person:has(.person-name:text-is("Zz Lena Lead"))');
    check("people: a card says the role, the rep name, the last sign-in and how many rights", /Head of Sales/.test(lena) && /Sales rep: Zz Lena L\./.test(lena) && /Last sign-in 2 Mar 2031/.test(lena) && /9 of 25 rights/.test(lena), lena);
    check("people: it says whether the passcode can be looked up", /Passcode set earlier/.test(lena) && /Passcode can be looked up/.test(await page.textContent('.person:has(.person-name:text-is("Zz Rita Rep"))')));
    check("people: my own card is marked", /This is you\./.test(await page.textContent('.person:has(.person-name:text-is("Zz Tessa Boss"))')) && !/This is you/.test(lena));
    check("people: no sign-in is said, not left blank", /No sign-in on record/.test(await page.textContent('.person:has(.person-name:text-is("Zz Nina New"))')));
    check("people: switched-off and test logins are folded away, counted", (await page.textContent("#people-off summary")) === "Switched off (2)" && !(await page.isVisible('#people-off .person')));
    await page.click("#people-off summary");
    check("people: opened, they are listed and marked", JSON.stringify(await names(page, "#people-off")) === JSON.stringify(["Zz Gone Gary", "Claude QA"]) && /Test login/.test(await page.textContent('#people-off .person:has(.person-name:text-is("Claude QA"))')));
    check("people: no passcode is anywhere on the page", !(await page.content()).includes("opal4821"));

    // change the role and the rep name
    await openCard(page, "Zz Nina New");
    check("panel: opens on the person, Save waits for a change", (await page.textContent("#panel-title")) === "Zz Nina New" && await page.isDisabled("#panel-save") && (await page.inputValue("#p-role")) === "Sales Rep");
    await page.fill("#p-role", "Senior Sales Rep"); await page.fill("#p-rep", "Zz Nina N.");
    await page.click("#panel-save");
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    await page.waitForFunction(() => /Senior Sales Rep/.test([...document.querySelectorAll(".person")].filter((n) => /Zz Nina New/.test(n.textContent)).map((n) => n.textContent).join()), null, { timeout: 3000 }).catch(() => 0);   // "Saved." comes before the fresh list is drawn; a list that never follows fails below
    const sent = callsOf("save_person").slice(-1)[0].person;
    check("panel: only the role, the rep name and Sells are sent", JSON.stringify(Object.keys(sent).sort()) === JSON.stringify(["person_id", "rep", "role", "sells"]) && sent.role === "Senior Sales Rep" && sent.sells === false);
    check("panel: saved, and the card behind follows", person("Zz Nina New").rep === "Zz Nina N." && /Senior Sales Rep/.test(await page.textContent('.person:has(.person-name:text-is("Zz Nina New"))')) && await page.isDisabled("#panel-save"));
    check("panel: a link goes to this person's rights", /2 of 25 rights/.test(await page.textContent("#panel-rights")));
    // a refusal is shown in the panel
    mock.failNext = "save_person";
    await page.fill("#p-role", "Other"); await page.click("#panel-save");
    await page.waitForSelector("#panel-err:not([hidden])");
    check("panel: a failed save says so and keeps what was typed", (await page.textContent("#panel-err")) === "Something went wrong on the server." && (await page.inputValue("#p-role")) === "Other" && person("Zz Nina New").role === "Senior Sales Rep");
    // with the kit's menu open over it, Escape closes the menu only
    await page.evaluate(() => kitShellOpen()); await page.waitForSelector("#kit-menu");
    await page.keyboard.press("Escape");
    check("panel: Escape with the kit menu open closes the menu, not the panel", !(await page.$("#kit-menu")) && !!(await page.$("#person-panel")));
    await page.keyboard.press("Escape");
    await yes(page);                               // what was typed is not saved: Leave
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("panel: Escape closes it", !(await page.$("#person-panel")));

    // switch off, with a question first
    await openCard(page, "Zz Nina New");
    await page.click("#panel-switch"); await page.waitForSelector(CF);
    check("switch off: asks first, in plain words", /Switch Zz Nina New off\?/.test(await page.textContent(CF)) && /signed out at once/.test(await page.textContent(CF)));
    const so = await cfInfo(page);
    check("switch off: the kit's confirm, Switch off on a danger button, Cancel focused", so.n === 1 && so.title === "Switch Zz Nina New off?" && so.ok === "Switch off" && so.danger && so.cancel === "Cancel" && so.focus, so);
    check("switch off: the list of changes: her state, switched on → switched off", rowsAre(so, [["Access", "switched on", "switched off"]]), so.rows);
    await no(page);
    check("switch off: No leaves her on", person("Zz Nina New").active && !!(await page.$("#person-panel")));
    await page.click("#panel-switch"); await yes(page);
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("switch off: she leaves the active list and is counted below", !(await names(page, "#people-on")).includes("Zz Nina New") && (await page.textContent("#people-off summary")) === "Switched off (3)" && !person("Zz Nina New").active && (await toastText(page)) === "Zz Nina New is switched off.");
    check("switch off: no open tasks, so the old question; asked for the counts first, then sent through switch_off with no taker, never through save_person",
      !so.text.includes("Who takes") && so.rows.length === 1 && callsOf("tasks_of").length === 2 && callsOf("tasks_of").every((c) => c.person_id === person("Zz Nina New").person_id && !("take_id" in c))
      && callsOf("switch_off").length === 1 && callsOf("switch_off")[0].person_id === person("Zz Nina New").person_id && !("take_id" in callsOf("switch_off")[0]) && !callsOf("save_person").some((c) => c.person && "active" in c.person), mock.calls.slice(-4));
    await page.click("#people-off summary"); await openCard(page, "Zz Nina New");
    check("switch on: the same card offers to switch her back on", (await page.textContent("#panel-switch")) === "Switch on" && (await page.textContent("#p-state")) === "Switched off");
    await page.click("#panel-switch");
    const sn = await cfInfo(page);
    check("switch on: the kit's confirm, same words, Switch on on a primary button, the list switched off → switched on", sn.title === "Switch Zz Nina New on?" && sn.ok === "Switch on" && sn.primary && !sn.danger && sn.focus &&
      sn.text.includes("They can sign in again with their passcode and the rights they had.") && rowsAre(sn, [["Access", "switched off", "switched on"]]), sn);
    await no(page);
    check("switch on: Cancel leaves her off", !person("Zz Nina New").active && !!(await page.$("#person-panel")));
    await page.click("#panel-switch"); await yes(page);
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("switch on: back in the active list with her rights", (await names(page, "#people-on")).includes("Zz Nina New") && person("Zz Nina New").rights.can_view_catalogue);
    check("switch on: still through save_person, and no hand-over button for a switched-off person with no tasks", callsOf("save_person").filter((c) => c.person && c.person.active === true).length === 1 && callsOf("switch_off").length === 1);
    await openCard(page, "Zz Tessa Boss");
    check("my own card: no way to switch myself off", !(await page.$("#panel-switch")) && /This is you\./.test(await page.textContent("#person-panel")));
    await page.click("#panel-close");
    check("people: no script errors", errors.length === 0, errors);
    await shot(page, "a01-people");
    await ctx.close();
  });

  await run("add", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#add-person"); await page.waitForSelector("#person-form");
    check("add: name, role, rep name and whose rights to start from", !!(await page.$("#p-name")) && !!(await page.$("#p-role")) && !!(await page.$("#p-rep")) && JSON.stringify(await page.$$eval("#p-copy option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Nobody: no rights", "Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New", "Zz Peter Peek"]));
    check("add: it says the name is for good and a passcode is made", /cannot be changed later/.test(await page.textContent("#person-form")) && /A passcode is generated/.test(await page.textContent("#person-form")));
    await page.click("#panel-save");
    check("add: no name, no call", (await page.textContent("#panel-err")) === "Give the person a name." && callsOf("save_person").length === 0 && (await page.getAttribute("#p-name", "aria-invalid")) === "true");
    await page.fill("#p-name", "zz lena lead"); await page.click("#panel-save");
    await page.waitForFunction(() => /already a person/.test(document.querySelector("#panel-err").textContent));
    check("add: a name already taken is refused by the server, in its words", !mock.people.some((p) => p.name === "zz lena lead"));
    await page.fill("#p-name", "Zz Omar Fresh"); await page.fill("#p-role", "Sales Rep"); await page.selectOption("#p-copy", { label: "Zz Rita Rep" });
    await page.click("#panel-save");
    await page.waitForFunction(() => /given one by one/.test(document.querySelector("#panel-err").textContent));
    check("add: the rights of another person are not copied: refused by the server, in its words, and nobody is added", (await page.textContent("#panel-err")) === "Rights are given one by one. Add the person without them." && !person("Zz Omar Fresh") && !(await page.$("#code-dialog")));
    await page.selectOption("#p-copy", { label: "Nobody: no rights" });
    await page.click("#panel-save");
    await page.waitForSelector("#code-dialog");
    const code = await page.textContent("#code-out");
    check("add: the passcode is shown once, to hand over", /^[a-z]+\d{4}$/.test(code) && mock.codes[person("Zz Omar Fresh").person_id] === code && /Passcode for Zz Omar Fresh/.test(await page.textContent("#code-dialog")), code);
    check("add: the person is in the list, with no right", (await names(page, "#people-on")).includes("Zz Omar Fresh") && /0 of 25 rights/.test(await page.textContent('.person:has(.person-name:text-is("Zz Omar Fresh"))')) && Object.values(person("Zz Omar Fresh").rights).every((v) => !v));
    check("add: the panel is closed behind the passcode", !(await page.$("#person-panel")));
    await page.click("#code-ok");
    check("add: closed, the passcode is nowhere on the page", !(await page.$("#code-dialog")) && !(await page.content()).includes(code) && !(await page.evaluate((c) => JSON.stringify(S).includes(c), code)));
    check("add: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("passcode", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openCard(page, "Zz Lena Lead");
    check("passcode (set earlier): it says it cannot be shown, and offers only a new one", /set before this tool and cannot be shown/.test(await page.textContent("#pass-state")) && !(await page.$("#pass-show")) && !!(await page.$("#pass-new")));
    await page.click("#pass-new"); await page.waitForSelector(CF);
    check("new passcode: asks first and says what it does", /A new passcode for Zz Lena Lead\?/.test(await page.textContent(CF)) && /stops working at once/.test(await page.textContent(CF)));
    const np = await cfInfo(page);
    check("new passcode: the kit's confirm, Issue it on a primary button, Cancel focused, no list", np.ok === "Issue it" && np.primary && np.focus && np.rows.length === 0, np);
    await no(page);
    check("new passcode: No changes nothing", callsOf("new_passcode").length === 0);
    await page.click("#pass-new"); await yes(page);
    await page.waitForSelector("#code-dialog");
    const code = await page.textContent("#code-out");
    check("new passcode: shown to hand over", /^[a-z]+\d{4}$/.test(code) && mock.codes[person("Zz Lena Lead").person_id] === code && /New passcode for Zz Lena Lead/.test(await page.textContent("#code-dialog")), code);
    await page.click("#code-out-copy");
    check("new passcode: Copy puts it on the clipboard", (await page.evaluate(() => navigator.clipboard.readText())) === code && (await toastText(page)) === "Copied.");
    await page.click("#code-ok");
    check("new passcode: the card now says it can be looked up", /It can be looked up here; each look is recorded/.test(await page.textContent("#pass-state")) && !!(await page.$("#pass-show")));
    const views = () => mock.history.filter((h) => h.action === "passcode_view").length;
    check("show: nothing is fetched until asked", callsOf("show_passcode").length === 0 && views() === 0);
    await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    check("show: the passcode appears, and the look is recorded", (await page.textContent("#pass-out")) === code && views() === 1 && (await page.textContent("#pass-show")) === "Hide");
    await page.click("#pass-show");
    check("show: Hide takes it off the screen and out of the page", !(await page.$("#pass-out")) && !(await page.content()).includes(code) && !(await page.evaluate((c) => JSON.stringify(S).includes(c), code)));
    await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    check("show: each look is asked for and recorded again", views() === 2);
    await page.click("#panel-close");
    check("show: closing the card drops it", !(await page.content()).includes(code));
    // a refusal
    await openCard(page, "Zz Rita Rep");
    mock.failNext = "show_passcode";
    await page.click("#pass-show");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("show: a failure is said and nothing is shown", !(await page.$("#pass-out")) && (await page.isEnabled("#pass-show")));
    await page.click("#panel-close");
    // no key on the server
    mock.keyReady = false;
    await page.reload(); await loaded(page);
    check("no key: the page says passcodes cannot be issued yet", /passcode key is not set up/.test(await page.textContent("#no-key")));
    await openCard(page, "Zz Peter Peek"); await page.click("#pass-new"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("no key: asking for one says why, and shows none", /passcode key is not set up/.test(await toastText(page)) && !(await page.$("#code-dialog")));
    check("passcode: no script errors", errors.length === 0, errors);
    await shot(page, "a02-passcode");
    await ctx.close();
  });

  await run("passcode own and late", async () => {
    // one's own: the session ends with the old passcode, and the new one must still be readable
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Tessa Boss");
    await page.click("#pass-new"); await yes(page);
    await page.waitForSelector("#code-dialog");
    const snaps = callsOf("snapshot").length;
    await page.waitForTimeout(400);
    const own = await page.textContent("#code-out");
    check("own passcode: it stays on screen, and the page asks the server for nothing", /^[a-z]+\d{4}$/.test(own) && !!(await page.$("#code-dialog")) && !(await gates(page)).length && callsOf("snapshot").length === snaps, own);
    check("own passcode: it says they are signed out and must note it", /your own passcode/.test(await page.textContent("#code-note")));
    await page.click("#code-ok");
    await handedOver(page);
    check("own passcode: the hand-over says why with the fixed flag, so the home page can say it", (await page.evaluate(() => window.__whys)).join() === "passcode");
    check("own passcode: closing hands over to the home page's sign-in", (await gates(page)).join() === "access" && !(await page.content()).includes(own) && (await page.$eval("#app", (a) => a.children.length)) === 0);
    check("own passcode: no errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // an answer that arrives after the page was locked
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Lena Lead");
    mock.delay.new_passcode = 500;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    delete mock.delay.new_passcode;
    const late = mock.codes[person("Zz Lena Lead").person_id];
    check("late answer: a new passcode that arrives after Lock is not shown", !!late && !(await page.$("#code-dialog")) && (await gates(page)).join() === "access" && !(await page.content()).includes(late));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await page.click("#add-person"); await page.waitForSelector("#person-panel");
    await page.fill("#p-name", "Zz Late Lara");
    mock.delay.save_person = 500;
    await page.click("#panel-save");
    await page.waitForTimeout(100);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    delete mock.delay.save_person;
    const lara = mock.people.find((x) => x.name === "Zz Late Lara");
    check("late answer: a new person's passcode that arrives after Lock is not shown", !!lara && !(await page.$("#code-dialog")) && !(await page.content()).includes(mock.codes[lara.person_id]));
    await ctx.close();
  });

  // U1-4: one's own new passcode. The box closes only on purpose; a lost or unreadable answer is said, never retried.
  // An answer that comes while a dialog of the kit is open (6.2, GPT review P1, P2), by touch.
  await run("late passcode", async () => {
    const top = (page, sel) => page.evaluate((sel) => {
      const b = document.querySelector(sel); if (!b) return "not there";
      const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return b.closest("[inert]") ? "inert" : at === b || b.contains(at) ? "itself" : at ? at.id || at.className || at.tagName : "nothing"; }, sel);
    const usable = (page) => page.evaluate(() => [...document.querySelectorAll("body > .modal-wrap, body > .kit-dlg-wrap, body > .panel-wrap, body > #app")].filter((n) => !n.inert).map((n) => n.id || n.className).join());
    const help = async (page) => { await page.tap(".kit-burger"); await page.waitForSelector("#kit-menu"); await page.tap('[data-kit-key="help"]'); await page.waitForSelector(".kit-dlg"); };
    const issue = async (page, name) => { await openCard(page, name); mock.delay.new_passcode = 1500; await page.tap("#pass-new"); await yes(page); await page.waitForSelector(CF, { state: "detached" }); await page.tap("#panel-close"); };
    for (const vp of [{ width: 390, height: 844 }, { width: 1024, height: 768 }]) for (const over of ["Help", "the menu"]) {
      const L = "late own passcode over " + over + " " + vp.width + ": ";
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      await issue(page, "Zz Tessa Boss");
      if (over === "Help") await help(page); else { await page.tap(".kit-burger"); await page.waitForSelector("#kit-menu"); }
      await page.waitForSelector("#code-dialog"); delete mock.delay.new_passcode;
      await page.waitForTimeout(100);
      check(L + "the box is on top and its button can be pressed", (await top(page, "#code-ok")) === "itself" && (await top(page, "#code-out")) === "itself", [await top(page, "#code-ok"), await top(page, "#code-out")]);
      check(L + "it is the one usable layer: " + over + " is gone, the page stays shut", (await usable(page)) === "code-dialog" && !(await page.$(".kit-dlg, #kit-menu")), await usable(page));
      await page.evaluate(() => renderAll());
      check(L + "a redraw behind it does not free the page", (await usable(page)) === "code-dialog", await usable(page));
      const code = await page.textContent("#code-out");
      check(L + "the passcode can be read", /^[a-z]+\d{4}$/.test(code) && !(await gates(page)).length, code);
      await page.tap("#code-ok", { timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(100);
      check(L + "its button hands over to the sign-in", (await gates(page)).join() === "access" && !(await page.$("#code-dialog")), await gates(page));
      check(L + "no script errors", errors.length === 0, errors);
      await ctx.close();
    }
    // the box for another person, and "the answer was lost" for one's own: under Help until it is closed, then usable
    for (const [name, who, id, press, lost] of [["another's passcode", "Zz Lena Lead", "code-dialog", "#code-ok", null], ["own answer lost", "Zz Tessa Boss", "pass-unknown", "#pass-unknown-ok", "garble"]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
      if (lost) mock.lost.new_passcode = lost;
      await issue(page, who); await help(page);
      await page.waitForSelector("#" + id, { state: "attached" }); delete mock.delay.new_passcode; await page.waitForTimeout(100);
      check("late box, " + name + ": Help stays on top, the one usable layer", (await usable(page)) === "kit-dlg-wrap" && (await top(page, ".kit-dlg .btn")) === "itself", [await usable(page), await top(page, ".kit-dlg .btn")]);
      await page.tap(".kit-dlg .btn"); await page.waitForSelector(".kit-dlg", { state: "detached" });
      check("late box, " + name + ": Help closed, its button works", (await top(page, press)) === "itself", await top(page, press));
      if (lost) check("late box, " + name + ": the focus is on its button", await page.waitForFunction((s) => document.activeElement === document.querySelector(s), press, { timeout: 1000 }).then(() => true, () => false));   // a frame after Help is gone (kitDlgAfter's timer)
      await page.tap(press); await page.waitForSelector("#" + id, { state: "detached" });
      check("late box, " + name + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("own passcode box", async () => {
    const OWN_CF = { en: "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box.",
      ru: "Ваш текущий код сразу перестанет работать, и вы выйдете из системы везде. Запишите новый код, прежде чем закрыть следующее окно." };
    const BACK = { en: "I have noted it. Back to sign-in", ru: "Код записан. Вернуться ко входу" };
    const UNSURE = { en: "The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps.",
      ru: "Код мог уже смениться. Ваш прежний код может больше не работать. Если не получается войти, воспользуйтесь шагами восстановления администратора." };
    const inBox = (page) => page.evaluate(() => { const d = document.querySelector("#code-dialog"); return !!d && d.contains(document.activeElement); });
    const focusId = (page) => page.evaluate(() => document.activeElement && document.activeElement.id);
    // nothing of the code anywhere: the page, the script's state, either storage
    const traceless = (page, code) => page.evaluate((c) => !document.documentElement.outerHTML.includes(c) && !JSON.stringify(typeof S === "undefined" ? {} : S).includes(c)
      && ![localStorage, sessionStorage].some((st) => Object.keys(st).some((k) => String(st.getItem(k)).includes(c))), code);
    const openOwn = async (page) => { await openCard(page, "Zz Tessa Boss"); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); return page.textContent("#code-out"); };

    for (const lang of ["en", "ru"]) {
      const ru = lang === "ru";
      let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang });
      // the confirm before the change, for one's own code
      await openCard(page, "Zz Tessa Boss");
      await page.click("#pass-new");
      let i = await cfInfo(page);
      check(lang + " own confirm: it says you are signed out and must note the new one", i.text.includes(OWN_CF[lang]) && !i.text.includes(ru ? "человек выйдет" : "they are signed out"), i.text);
      await no(page);
      check(lang + " own confirm: Cancel changes nothing and frees the button", callsOf("new_passcode").length === 0 && await page.isEnabled("#pass-new"));
      await page.click("#panel-close");
      // someone else's confirm keeps its words
      await openCard(page, "Zz Lena Lead");
      await page.click("#pass-new");
      i = await cfInfo(page);
      check(lang + " other's confirm: unchanged", i.text.includes(ru ? "Текущий код сразу перестанет работать, человек выйдет из системы везде." : "The current passcode stops working at once and they are signed out everywhere.") && !i.text.includes(OWN_CF[lang]), i.text);
      await no(page);
      await page.click("#panel-close");
      // the own box
      const code = await openOwn(page);
      const b = await page.evaluate(() => { const k = document.querySelector("#code-ok"), r = k.getBoundingClientRect(); return { text: k.textContent, h: r.height, w: r.width, fits: r.right <= innerWidth }; });
      check(lang + " own box: no ×, one button with its words, at least 44 px", !(await page.$("#code-dialog-close")) && b.text === BACK[lang] && b.h >= 44 && b.fits && (await page.$$("#code-dialog .modal-foot button")).length === 1, b);
      check(lang + " own box: focus starts on the button", (await focusId(page)) === "code-ok");
      await page.mouse.click(10, 10);                                 // the scrim
      await page.waitForTimeout(150);
      check(lang + " own box: a tap on the scrim does nothing, focus stays on the button", !!(await page.$("#code-dialog")) && !(await gates(page)).length && (await focusId(page)) === "code-ok", await focusId(page));
      // the rest of the page is out of reach: every other child of body inert and hidden from screen readers
      const rest = await page.evaluate(() => [...document.body.children].filter((n) => n.id !== "code-dialog" && !["SCRIPT", "STYLE", "TEMPLATE"].includes(n.tagName))
        .filter((n) => !n.inert || n.getAttribute("aria-hidden") !== "true").map((n) => n.id || n.className || n.tagName));
      check(lang + " own box: everything else on the page is inert and hidden", rest.length === 0, rest);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      check(lang + " own box: Escape does nothing, and the panel behind stays", !!(await page.$("#code-dialog")) && !!(await page.$("#person-panel")) && !(await gates(page)).length);
      let stays = true;
      for (let n = 0; n < 5; n++) { await page.keyboard.press("Tab"); stays = stays && await inBox(page); }
      for (let n = 0; n < 5; n++) { await page.keyboard.press("Shift+Tab"); stays = stays && await inBox(page); }
      check(lang + " own box: Tab and Shift+Tab stay in the box", stays);
      await page.evaluate(() => document.querySelector("#p-role") && document.querySelector("#p-role").focus());
      check(lang + " own box: focus cannot be put behind it", await inBox(page));
      check(lang + " own box: the page asked the server for nothing more", callsOf("new_passcode").length === 1 && !(await gates(page)).length);
      await page.focus("#code-ok");
      await page.keyboard.press("Enter");
      await handedOver(page);
      check(lang + " own box: Enter on the button locks and hands over, with the passcode flag", (await gates(page)).join() === "access" && (await page.evaluate(() => window.__whys)).join() === "passcode" && !(await page.$("#code-dialog")));
      check(lang + " own box: nothing of the code is left on the page or in storage", await traceless(page, code));
      check(lang + " own box: no script errors", errors.length === 0, errors);
      await ctx.close();
      // Space, on a phone
      ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { lang, touch: true }));
      const code2 = await openOwn(page);
      const fits = await page.evaluate(() => { const k = document.querySelector("#code-ok").getBoundingClientRect(); return k.right <= innerWidth && k.height >= 44 && document.documentElement.scrollWidth <= innerWidth + 1; });
      check(lang + " own box (phone): the button fits and is tall enough", fits);
      await page.keyboard.press("Space");
      await handedOver(page);
      check(lang + " own box: Space on the button locks too", (await gates(page)).join() === "access" && await traceless(page, code2));
      await ctx.close();
      // a change that went through, its answer lost, then one whose answer cannot be read
      for (const how of ["drop", "garble", "504"]) {
        ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang }));
        await openCard(page, "Zz Tessa Boss");
        const before = mock.codes[person("Zz Tessa Boss").person_id];
        mock.lost.new_passcode = how;
        await page.click("#pass-new"); await yes(page);
        await page.waitForSelector("#pass-unknown");
        await page.waitForTimeout(300);
        const txt = await page.textContent("#pass-unknown");
        const now = mock.codes[person("Zz Tessa Boss").person_id];
        check(lang + " own, answer " + how + ": the page says the change may have gone through and what to do", txt.includes(UNSURE[lang]), txt);
        check(lang + " own, answer " + how + ": no code is shown and none is issued again", !!now && now !== before && callsOf("new_passcode").length === 1 && !(await page.$("#code-dialog")) && !(await page.content()).includes(now));
        await page.click("#pass-unknown .modal-foot button");
        await page.waitForTimeout(300);
        check(lang + " own, answer " + how + ": closing it issues nothing", callsOf("new_passcode").length === 1 && !(await page.$("#pass-unknown")));
        check(lang + " own, answer " + how + ": no script errors", errors.length === 0, errors);
        await ctx.close();
      }
    }

    // a second press while the change is running
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Lena Lead");
    mock.delay.new_passcode = 600;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    check("busy: the button is off while the change is running", await page.isDisabled("#pass-new"));
    await page.evaluate(() => { newPasscode(); document.querySelector("#pass-new").click(); });
    await page.waitForTimeout(150);
    check("busy: a second press asks nothing and sends nothing", !(await page.$(CF)) && callsOf("new_passcode").length === 1);
    await page.waitForSelector("#code-dialog");
    delete mock.delay.new_passcode;
    check("busy: one passcode issued", callsOf("new_passcode").length === 1);
    // another person's box still closes as today: × here, then the scrim, then Escape
    await page.click("#code-dialog-close");
    check("other's box: the × closes it, the page stays", !(await page.$("#code-dialog")) && !(await gates(page)).length && !!(await page.$("#person-panel")) && await page.isEnabled("#pass-new"));
    await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog");
    check("other's box: the button still reads Close", (await page.textContent("#code-ok")) === "Close");
    await page.click("#code-dialog .modal-scrim", { position: { x: 5, y: 5 } });
    check("other's box: the scrim closes it, the page stays", !(await page.$("#code-dialog")) && !(await gates(page)).length);
    // someone else's answer lost: said, the card is read again, nothing issued by itself
    mock.lost.new_passcode = "garble";
    await page.click("#pass-new"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast.show.err"));
    check("other's answer unreadable: said in a toast, no box, nothing issued again", /may have gone through/.test(await toastText(page)) && !(await page.$("#code-dialog")) && callsOf("new_passcode").length === 3 && await page.isEnabled("#pass-new"), await toastText(page));
    check("busy: no script errors", errors.length === 0, errors);
    await ctx.close();

    // a second press after the card was closed and opened again while the change is running
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Lena Lead");
    mock.delay.new_passcode = 800;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.click("#panel-close");
    await page.waitForFunction(() => !document.querySelector("#person-panel"));
    await openCard(page, "Zz Lena Lead");
    check("busy, card reopened: the button is still off", await page.isDisabled("#pass-new"));
    await page.evaluate(() => { newPasscode(); document.querySelector("#pass-new").click(); });
    await page.waitForTimeout(150);
    check("busy, card reopened: a second press asks nothing and sends nothing", !(await page.$(CF)) && callsOf("new_passcode").length === 1);
    await page.waitForSelector("#code-dialog");
    delete mock.delay.new_passcode;
    check("busy, card reopened: one passcode issued, the button is on again", callsOf("new_passcode").length === 1 && await page.isEnabled("#pass-new"));
    await page.click("#code-dialog-close");
    // someone else's answer lost on the way: the connection is said, and that the change may have gone through
    mock.lost.new_passcode = "drop";
    await page.click("#pass-new"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast.show.err"));
    const lostSaid = await toastText(page);
    check("other's answer lost: the connection, and that the change may have gone through", /No connection/.test(lostSaid) && lostSaid.includes("The change may have gone through. Look at their card before you issue another.") && !(await page.$("#code-dialog")) && callsOf("new_passcode").length === 2 && await page.isEnabled("#pass-new"), lostSaid);
    check("busy, card reopened: no script errors", errors.length === 0, errors);
    await ctx.close();

    // the idle lock while the own box is open (an iPad)
    ({ ctx, page, errors } = await setup(browser, { width: 820, height: 1180 }, { touch: true, now: "2031-03-03T06:00:00Z" }));
    let code = await openOwn(page);
    await page.clock.setFixedTime(new Date("2031-03-03T06:16:00Z"));
    await page.evaluate(() => idleCheck());
    await handedOver(page);
    check("idle: the idle lock closes the own box and hands over", !(await page.$("#code-dialog")) && (await gates(page)).join() === "access" && await traceless(page, code));
    const after = await page.evaluate(() => ({ app: document.querySelector("#app").inert, others: [...document.body.children].filter((n) => n.id !== "app" && n.inert).map((n) => n.id || n.className || n.tagName) }));
    check("idle: the locked page stays inert behind, everything else is given back", after.app === true && after.others.length === 0, after);
    check("idle: a scroll counts as being here", await page.evaluate(() => { lastActive = 0; document.body.dispatchEvent(new Event("scroll")); return lastActive > 0; }));
    await ctx.close();

    // a late answer: after a lock, and after another sign-in in the same page
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Tessa Boss");
    mock.delay.new_passcode = 500;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    let late = mock.codes[person("Zz Tessa Boss").person_id];
    check("late own answer after Lock: nothing shown, nothing said, nothing kept", !(await page.$("#code-dialog")) && !(await page.$("#pass-unknown")) && await traceless(page, late));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Tessa Boss");
    mock.delay.new_passcode = 500;
    mock.lost.new_passcode = "drop";
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.evaluate((t) => { S.token = t; }, mock.signIn("nolog").token);   // signed in afresh while the answer was on its way
    await page.waitForTimeout(800);
    delete mock.delay.new_passcode;
    check("late lost answer after another sign-in: not said to the new session", !(await page.$("#pass-unknown")) && !(await page.$("#code-dialog")));
    await ctx.close();

    // with the single sign-in on: a lock in another tab, and the shared idle check, close the own box
    let h = await setupHub(browser, { width: 1280, height: 800 });
    code = await openOwn(h.page);
    // the dead session is not asked after while the code is on show: a touch would answer 401 and take the box away
    await h.page.evaluate(() => { localStorage.setItem("delardi_last_touch", String(Date.now() - 6 * 60000)); kitHubTouchAt = 0; kitHubTick = 0; });
    await h.page.click("#code-dialog .modal-body", { position: { x: 5, y: 5 } });
    await h.page.waitForTimeout(300);
    check("hub: a touch of the box does not ask the server after the ended session", !h.hub.includes("touch") && !!(await h.page.$("#code-dialog")), h.hub);
    const other = await h.ctx.newPage();
    await other.goto(HOME + "blank.html");
    await other.evaluate(() => localStorage.removeItem("delardi_session"));     // locked in another tab
    await h.page.waitForFunction(() => !document.querySelector("#code-dialog"));
    check("hub: a lock in another tab closes the own box, nothing of the code left", h.homes.length > 0 && await traceless(h.page, code) && await h.page.evaluate(() => S.locked && S.token === null), h.homes);
    check("hub: no script errors", h.errors.length === 0, h.errors);
    await h.ctx.close();
    h = await setupHub(browser, { width: 1280, height: 800 });
    code = await openOwn(h.page);
    await h.page.evaluate(() => { localStorage.setItem("delardi_last_active", String(Date.now() - 31 * 60000)); kitHubIdleCheck(); });
    await h.page.waitForFunction(() => !document.querySelector("#code-dialog"));
    check("hub: the shared idle lock closes the own box, nothing of the code left", h.homes.some((u) => /why=idle/.test(u)) && await traceless(h.page, code), h.homes);
    await h.ctx.close();
  });

  await run("rights", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 });
    await go(page, "#/rights"); await page.waitForSelector("#matrix");
    check("rights: a column per active person, a row per right, grouped by tool", JSON.stringify(await page.$$eval("#matrix thead th.r-person", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New", "Zz Peter Peek"])
      && (await page.$$("#matrix tbody tr[data-right]")).length === 25 && JSON.stringify(await page.$$eval("#matrix tr.r-group", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["CRM", "Catalogue", "Cash Registry", "Inventory Management", "Performance Dashboard", "Task Manager", "Access Management"]));
    check("rights: each row says what the right allows", /Open the CRM: client list, client cards, phone numbers\./.test(await page.textContent('#matrix tr[data-right="can_view_crm"] th')));
    const cell = (n, k) => `.cell[data-person="${person(n).person_id}"][data-right="${k}"]`;
    check("rights: the cells show what each person has", (await page.getAttribute(cell("Zz Lena Lead", "can_manage_stock"), "aria-pressed")) === "true" && (await page.getAttribute(cell("Zz Rita Rep", "can_view_stock"), "aria-pressed")) === "false"
      && (await page.getAttribute(cell("Zz Rita Rep", "can_view_stock"), "aria-label")) === "Zz Rita Rep: See stock");
    check("rights: the retired Board has no row, and someone who still holds it in the database shows normally", !/can_view_board|retired Board/.test(BUILT) && !(await page.$('#matrix tr[data-right="can_view_board"]')) && !/Old Weekly Board|retired Board/.test(await page.textContent("#matrix")) && (await page.$$eval("#matrix thead th.r-person", (ts) => ts.length)) === 5 && (await page.getAttribute(cell("Zz Rita Rep", "can_view_crm"), "aria-pressed")) === "true" && errors.length === 0, errors);
    check("rights: Suggestions inbox (the Tasks inbox is gone) has no row though the snapshot still sends the key and people still hold it; it is not counted",
      mock.RIGHTS.includes("can_view_email_suggestions") && person("Zz Tessa Boss").rights.can_view_email_suggestions === true && !(await page.$('[data-right="can_view_email_suggestions"]'))
      && !/Suggestions inbox|Task suggestions drafted/.test(await page.textContent("#rights-host")), await page.textContent("#rights-host"));
    check("rights: every cell is a 44 px target", await page.$$eval("#matrix .cell", (cs) => cs.length === 125 && cs.every((c) => { const r = c.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })));
    check("rights: the Stock group has the Edit stock records row, after Manage stock", /Editor mode on the piece sheet/.test(await page.textContent('#matrix tr[data-right="can_edit_stock"] th')) && JSON.stringify(await page.$$eval('#matrix tbody tr[data-right]', (rs) => rs.map((r) => r.dataset.right).filter((k) => /_stock$/.test(k)))) === JSON.stringify(["can_view_stock", "can_manage_stock", "can_edit_stock"]) && /Edit stock records/.test(await page.getAttribute(cell("Zz Rita Rep", "can_edit_stock"), "aria-label")));
    check("rights: Edit stock records is disabled while Manage stock is off, with the hint", await page.isDisabled(cell("Zz Rita Rep", "can_edit_stock")) && (await page.getAttribute(cell("Zz Rita Rep", "can_edit_stock"), "title")) === 'Needs "Manage stock".' && await page.isEnabled(cell("Zz Lena Lead", "can_edit_stock")));
    const editCalls = callsOf("set_right").length;
    await page.click(cell("Zz Rita Rep", "can_edit_stock"), { force: true, timeout: 1500 }).catch(() => {});
    check("rights: a tap on the disabled box sends nothing", callsOf("set_right").length === editCalls && !person("Zz Rita Rep").rights.can_edit_stock);
    await page.click(cell("Zz Lena Lead", "can_edit_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: Edit stock records is on.");
    check("rights: toggling Edit stock records sends can_edit_stock", callsOf("set_right").slice(-1)[0].right === "can_edit_stock" && person("Zz Lena Lead").rights.can_edit_stock === true);
    await page.click(cell("Zz Lena Lead", "can_manage_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: Manage stock is off.");
    check("rights: Manage stock off shows both boxes off, from the server's answer, and the edit box is disabled", (await page.getAttribute(cell("Zz Lena Lead", "can_manage_stock"), "aria-pressed")) === "false" && (await page.getAttribute(cell("Zz Lena Lead", "can_edit_stock"), "aria-pressed")) === "false" && await page.isDisabled(cell("Zz Lena Lead", "can_edit_stock")) && !person("Zz Lena Lead").rights.can_edit_stock);
    await page.waitForFunction(() => /Edit stock records: off/.test(document.querySelector("#history").textContent));
    await page.click(cell("Zz Lena Lead", "can_manage_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: Manage stock is on.");
    check("rights: Manage stock back on leaves Edit stock records off", (await page.getAttribute(cell("Zz Lena Lead", "can_edit_stock"), "aria-pressed")) === "false" && await page.isEnabled(cell("Zz Lena Lead", "can_edit_stock")));
    await page.click(cell("Zz Rita Rep", "can_view_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: See stock is on.");
    const sent = callsOf("set_right").slice(-1)[0];
    check("rights: a tap switches it on at once", sent.right === "can_view_stock" && sent.on === true && sent.person_id === person("Zz Rita Rep").person_id && person("Zz Rita Rep").rights.can_view_stock && (await page.getAttribute(cell("Zz Rita Rep", "can_view_stock"), "aria-pressed")) === "true");
    await page.waitForFunction(() => { const h = document.querySelector("#history"); return !!h && /See stock: on/.test(h.textContent); });
    check("rights: the change is at the top of the history", /Zz Tessa Boss/.test(await page.textContent("#history .h-line")) && /Zz Rita Rep/.test(await page.textContent("#history .h-line")) && /See stock: on/.test(await page.textContent("#history .h-line")));
    await page.click(cell("Zz Rita Rep", "can_view_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: See stock is off.");
    check("rights: a second tap switches it off", !person("Zz Rita Rep").rights.can_view_stock);
    check("rights: my own access to this tool cannot be tapped away", await page.isDisabled(cell("Zz Tessa Boss", "can_manage_access")) && /cannot remove your own access/.test(await page.getAttribute(cell("Zz Tessa Boss", "can_manage_access"), "title")) && await page.isEnabled(cell("Zz Peter Peek", "can_manage_access")) && await page.isEnabled(cell("Zz Tessa Boss", "can_view_logins")));
    mock.failNext = "set_right";
    await page.click(cell("Zz Nina New", "can_view_crm"));
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("rights: a failed switch says so and the cell stays as it was", (await page.getAttribute(cell("Zz Nina New", "can_view_crm"), "aria-pressed")) === "false" && !person("Zz Nina New").rights.can_view_crm && await page.isEnabled(cell("Zz Nina New", "can_view_crm")));
    mock.delay.set_right = 400;
    await page.click(cell("Zz Nina New", "can_view_crm"));
    check("rights: while one switch is being saved it cannot be tapped again", await page.isDisabled(cell("Zz Nina New", "can_view_crm")) && await page.isEnabled(cell("Zz Nina New", "can_edit_crm")));
    await page.waitForFunction(() => /is on\./.test(document.querySelector("#toast").textContent));
    delete mock.delay.set_right;
    check("rights: switched-off people have no column", !(await page.textContent("#matrix thead")).includes("Zz Gone Gary"));
    const hist = await page.$$eval("#history .h-line", (ls) => ls.map((l) => l.textContent));
    check("rights: the history reads in words — rights, roles, passcodes", hist.some((t) => /Manage stock: on/.test(t)) && hist.some((t) => /Role: empty → Sales Rep/.test(t)) && hist.some((t) => /new passcode/.test(t)) && hist.every((t) => /\d{1,2} Mar 2031, \d\d:\d\d/.test(t)), hist.slice(0, 4));
    // from a person's card
    await go(page, "#/people"); await openCard(page, "Zz Peter Peek"); await page.click("#panel-rights");
    await page.waitForSelector("#matrix");
    check("rights: the card's link lands on Rights", (await page.getAttribute("#tab-rights", "aria-current")) === "page" && !(await page.$("#person-panel")));
    check("rights: no script errors", errors.length === 0, errors);
    await shot(page, "a03-rights");
    await ctx.close();
  });

  await run("rights narrow", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await go(page, "#/rights"); await page.waitForSelector("#who");
    check("rights (phone): one person at a time, chosen from a list", !(await page.$("#matrix")) && JSON.stringify(await page.$$eval("#who option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Zz Tessa Boss · Retail Director", "Zz Lena Lead · Head of Sales", "Zz Rita Rep · Sales Rep", "Zz Nina New · Sales Rep", "Zz Peter Peek · Managing Partner"]));
    await page.selectOption("#who", { label: "Zz Rita Rep · Sales Rep" });
    check("rights (phone): every right is a row with its words and On or Off", (await page.$$("#rights-host .cell.row")).length === 25 && /See clients/.test(await page.textContent('.cell.row[data-right="can_view_crm"]')) && /On$/.test((await page.textContent('.cell.row[data-right="can_view_crm"]')).trim()) && /Off$/.test((await page.textContent('.cell.row[data-right="can_view_stock"]')).trim()));
    await page.click('.cell.row[data-right="can_view_stock"]');
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: See stock is on.");
    check("rights (phone): a tap switches it, and the person stays chosen", person("Zz Rita Rep").rights.can_view_stock && (await page.$eval("#who", (s) => s.options[s.selectedIndex].textContent)) === "Zz Rita Rep · Sales Rep" && /On$/.test((await page.textContent('.cell.row[data-right="can_view_stock"]')).trim()));
    await page.selectOption("#who", { label: "Zz Tessa Boss · Retail Director" });
    check("rights (phone): my own access row cannot be tapped", await page.isDisabled('.cell.row[data-right="can_manage_access"]'));
    check("rights (phone): no script errors", errors.length === 0, errors);
    await shot(page, "a04-rights-phone");
    await ctx.close();
  });

  await run("logins", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("logins: nothing is asked for before the tab is opened", callsOf("logins").length === 0);
    await go(page, "#/logins"); await page.waitForSelector("#usage");
    check("logins: thirty days first", callsOf("logins").slice(-1)[0].days === 30 && (await page.inputValue("#l-days")) === "30");
    check("logins: a row per person, a column per tool", JSON.stringify(await page.$$eval("#usage thead th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Person", "Last sign-in", "Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Total"])
      && JSON.stringify(await page.$$eval("#usage tbody th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New"]));
    const row = (n) => page.$$eval(`#usage tr[data-who="${n}"] td`, (ts) => ts.map((t) => t.textContent));
    check("logins: counts per tool, the last sign-in with its tool, the total", JSON.stringify(await row("Zz Lena Lead")) === JSON.stringify(["2 Mar 2031 · Inventory", "—", "3", "2", "—", "—", "—", "5"]), await row("Zz Lena Lead"));
    check("logins: someone who never signed in is said so", (await row("Zz Nina New"))[0] === "never" && (await row("Zz Nina New")).slice(-1)[0] === "0");
    check("logins: a tool the person has no right to is greyed", await page.$eval('#usage tr[data-who="Zz Lena Lead"] td[data-tool="performance"]', (t) => t.classList.contains("no-right")) && !(await page.$eval('#usage tr[data-who="Zz Lena Lead"] td[data-tool="inventory"]', (t) => t.classList.contains("no-right"))));
    check("logins: the latest sign-ins, newest first, with this tool's own", JSON.stringify(await page.$$eval("#recent tbody tr", (rs) => rs.slice(0, 2).map((r) => [...r.children].slice(1).map((c) => c.textContent).join("/")))) === JSON.stringify(["Zz Tessa Boss/Performance", "Zz Tessa Boss/Access"]) && /3 Mar 2031, 10:10/.test(await page.textContent("#recent tbody tr")));
    check("logins: old rows filed under the retired Board, or any tool the page does not know, are listed by name and break nothing", JSON.stringify(await page.$$eval("#recent tbody tr", (rs) => rs.slice(-2).map((r) => r.lastElementChild.textContent))) === JSON.stringify(["Old Weekly Board", "zz-gone"]) && errors.length === 0, errors);
    check("logins: it says since when and that test logins are left out", /The log starts on 20 Feb 2031\. Test logins are left out\./.test(await page.textContent("#screen-logins")));
    await page.selectOption("#l-days", "90"); await page.waitForFunction(() => S.logins && !S.logins.busy && S.logins.days === 90);
    check("logins: another period is asked for", callsOf("logins").slice(-1)[0].days === 90);
    mock.failNext = "logins";
    await page.selectOption("#l-days", "7"); await page.waitForSelector("#logins-err");
    check("logins: a failure is said, with a way to try again", /Something went wrong/.test(await page.textContent("#logins-err")));
    await page.click("#logins-err button"); await page.waitForSelector("#usage");
    check("logins: trying again works", callsOf("logins").slice(-1)[0].days === 7);
    check("logins: no script errors", errors.length === 0, errors);
    await shot(page, "a05-logins");
    await ctx.close();
    // without the right
    const b = await setup(browser, { width: 1280, height: 800 }, { pass: "nolog", hash: "#/logins" });
    await b.page.waitForFunction(() => location.hash === "#/people");
    check("logins: without its right there is no tab, and the address leads back to People", JSON.stringify(await b.page.$$eval(".kit-tab", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["People", "Rights", "Devices", "Notices"]) && callsOf("logins").length === 0);
    await b.ctx.close();
  });

  await run("devices", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#tab-devices");
    await page.waitForSelector("#devices");
    check("devices: reached from the tabs, with its own address", (await page.getAttribute("#tab-devices", "aria-current")) === "page" && (await page.evaluate(() => location.hash)) === "#/devices" && (await page.textContent(".screen .title")) === "Devices");
    check("devices: the columns", JSON.stringify(await page.$$eval("#devices thead th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Name", "What the browser says", "First signed in by", "People", "First seen", "Last used", ""]));
    const row = (id) => `#devices tr[data-id="${id}"]`;
    const r11 = await page.textContent(row(11));
    check("devices: a row says name, label, first signed in by, people, first seen and last used in the page's date format", /Counter iPad/.test(r11) && /Safari on iPad/.test(r11) && /Zz Tessa Boss/.test(r11) && /Zz Tessa Boss, Zz Rita Rep/.test(r11) && /10 Feb 2031/.test(r11) && /3 Mar 2031/.test(r11), r11);
    check("devices: no name shows a quiet mark; no creator and no people show dashes", /Not named/.test(await page.textContent(row(12) + " .dev-name")) && (await page.textContent(row(13) + " td:nth-child(3)")) === "—" && (await page.textContent(row(13) + " td:nth-child(4)")) === "—");
    check("devices: in the order the database gave", JSON.stringify(await page.$$eval("#devices tbody tr", (rs) => rs.map((r) => r.dataset.id))) === JSON.stringify(["11", "12", "13"]));
    // rename: click, type, Enter
    await page.click(row(12) + " .dev-name");
    check("devices rename: a click opens a field with the current name", await page.isVisible(row(12) + " input.dev-input") && (await page.inputValue(row(12) + " input.dev-input")) === "");
    await page.fill(row(12) + " input.dev-input", "Reception PC");
    await page.press(row(12) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /Reception PC/.test(document.querySelector('#devices tr[data-id="12"]').textContent));
    await page.waitForFunction(() => true); await page.waitForTimeout(200);
    const rn = callsOf("device_rename").slice(-1)[0];
    check("devices rename: Enter saves, sending id and name, and the list is read again", rn.id === 12 && rn.name === "Reception PC" && callsOf("devices").length >= 2 && mock.devices.find((d) => d.id === 12).name === "Reception PC");
    // Escape cancels
    const before = callsOf("device_rename").length;
    await page.click(row(12) + " .dev-edit");
    await page.fill(row(12) + " input.dev-input", "Nope");
    await page.press(row(12) + " input.dev-input", "Escape");
    check("devices rename: Escape cancels and sends nothing", callsOf("device_rename").length === before && !(await page.$(row(12) + " input.dev-input")) && /Reception PC/.test(await page.textContent(row(12))));
    // blur saves
    await page.click(row(13) + " .dev-name");
    await page.fill(row(13) + " input.dev-input", "Stockroom Mac");
    await page.click("h1.title");
    await page.waitForFunction(() => /Stockroom Mac/.test(document.querySelector('#devices tr[data-id="13"]').textContent));
    check("devices rename: leaving the field saves", mock.devices.find((d) => d.id === 13).name === "Stockroom Mac");
    // unchanged blur sends nothing
    const b2 = callsOf("device_rename").length;
    await page.click(row(13) + " .dev-name"); await page.click("h1.title"); await page.waitForTimeout(120);
    check("devices rename: leaving it unchanged sends nothing", callsOf("device_rename").length === b2);
    // empty clears to the label
    await page.click(row(11) + " .dev-name");
    await page.fill(row(11) + " input.dev-input", "");
    await page.press(row(11) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /Not named/.test(document.querySelector('#devices tr[data-id="11"] .dev-name').textContent));
    check("devices rename: an empty name is sent and clears it", callsOf("device_rename").slice(-1)[0].name === "" && mock.devices.find((d) => d.id === 11).name === null);
    await page.waitForTimeout(300);   // the list read that follows a rename
    // a refusal
    mock.devices.splice(mock.devices.findIndex((d) => d.id === 13), 1);
    await page.click(row(13) + " .dev-name");
    await page.fill(row(13) + " input.dev-input", "Late");
    await page.press(row(13) + " input.dev-input", "Enter");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    await page.waitForFunction(() => !document.querySelector('#devices tr[data-id="13"]'));
    check("devices rename: a refusal is shown as the page's ordinary error and the list is read again", /not on the list/.test(await toastText(page)) && !(await page.$(row(13))));
    // markup in a name is text
    await page.click(row(12) + " .dev-name");
    await page.fill(row(12) + " input.dev-input", "<img src=x onerror=window.__xss=1>");
    await page.press(row(12) + " input.dev-input", "Enter");
    await page.waitForFunction(() => /img src/.test(document.querySelector('#devices tr[data-id="12"] .dev-name').textContent));
    await page.waitForTimeout(150);
    check("devices: a name that looks like markup is shown as text and runs nothing", (await page.textContent(row(12) + " .dev-name")) === "<img src=x onerror=window.__xss=1>" && (await page.$$(row(12) + " img")).length === 0 && !(await page.evaluate(() => window.__xss)));
    // forget: cancel, then confirm
    const f0 = callsOf("device_forget").length;
    await page.click(row(11) + " .dev-forget");
    const fg = await cfInfo(page);
    check("devices forget: the kit's confirm, Forget on a danger button, Cancel focused, no list", fg.ok === "Forget" && fg.danger && fg.focus && fg.rows.length === 0, fg);
    check("devices forget: a question names the device by its label when it has no name, and says what happens", /^Forget Safari on iPad \(#11\)\?/.test(await page.textContent(".kit-confirm .kit-dlg-title")) && /Its next sign-in will count as a new device\./.test(await page.textContent(CF)), await page.textContent(CF));
    await no(page);
    check("devices forget: Cancel sends nothing and the row stays", callsOf("device_forget").length === f0 && !!(await page.$(row(11))));
    await page.click(row(12) + " .dev-forget");
    await page.waitForSelector(CF);
    check("devices forget: a device with a name is named by it, as text", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Forget <img src=x onerror=window.__xss=1> (#12)?" && (await page.$$(CF + " img")).length === 0);
    await yes(page);
    await page.waitForFunction(() => !document.querySelector('#devices tr[data-id="12"]'));
    check("devices forget: Yes sends the id and the list is read again", callsOf("device_forget").slice(-1)[0].id === 12 && !mock.devices.some((d) => d.id === 12));
    for (const id of [11]) { await page.click(row(id) + " .dev-forget"); await yes(page); await page.waitForFunction((i) => !document.querySelector('#devices tr[data-id="' + i + '"]'), id); }
    check("devices: an empty list says so", (await page.textContent("#devices-empty")) === "No remembered devices yet. A device appears here after its next sign-in." && !(await page.$("#devices")));
    check("devices: no script errors and nothing foreign", errors.length === 0 && foreign.length === 0, [errors, foreign]);
    await ctx.close();
  });

  await run("device numbers and pause kinds", async () => {
    // a pause notice names the device by its number; the Devices row and the Forget question show the same number
    mock.reset();
    mock.notices.unshift({ id: 901, created_at: "2031-03-03T06:00:00Z", kind: "signin_pause_device", body: "5 wrong passcodes on one remembered device (#12); that device is paused for 15 minutes.", ip: null, person: null, read: false });
    mock.notices.unshift({ id: 902, created_at: "2031-03-03T06:01:00Z", kind: "signin_pause_person", body: "40 wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.", ip: "198.51.100.7", person: "Zz Lena Lead", read: false });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices");
    const body = await page.textContent('#notices > li[data-id="901"]');
    const num = (body.match(/\(#(\d+)\)/) || [])[1];
    check("numbers: the pause notice carries a device number", num === "12", body);
    check("kinds: the across-devices pause has its own words", /Sign-in paused \(one person's new devices\)/.test(await page.textContent('#notices > li[data-id="902"] .tag.line')) && /Sign-in paused \(one device\)/.test(await page.textContent('#notices > li[data-id="901"] .tag.line')));
    await page.selectOption("#n-kind", "signin_pause_person");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 1);
    check("kinds: the filter asks for the across-devices kind on its own", callsOf("notices").slice(-1)[0].kind === "signin_pause_person" && !!(await page.$('#notices > li[data-id="902"]')));
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    check("numbers: the matching Devices row shows #" + num, (await page.textContent('#devices tr[data-id="' + num + '"] .dev-num')) === "#" + num
      && JSON.stringify(await page.$$eval("#devices tbody .dev-num", (xs) => xs.map((x) => x.textContent))) === JSON.stringify(["#11", "#12", "#13"]));
    await page.click('#devices tr[data-id="12"] .dev-forget');
    await page.waitForSelector(CF);
    check("numbers: the Forget question names the number too", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Forget Chrome on Windows (#12)?", await page.textContent(".kit-confirm .kit-dlg-title"));
    await no(page);
    check("numbers: no script errors", errors.length === 0, errors);
    await ctx.close();
    const ru = await setup(browser, { width: 1280, height: 800 }, { keep: true, lang: "ru", hash: "#/devices" });
    await ru.page.waitForSelector("#devices");
    check("numbers (Russian): the row shows the number", (await ru.page.textContent('#devices tr[data-id="12"] .dev-num')) === "#12");
    await ru.page.click('#devices tr[data-id="12"] .dev-forget');
    await ru.page.waitForSelector(CF);
    check("numbers (Russian): the Forget question names the number", (await ru.page.textContent(".kit-confirm .kit-dlg-title")) === "Забыть: Chrome on Windows (#12)?", await ru.page.textContent(".kit-confirm .kit-dlg-title"));
    await no(ru.page);
    await go(ru.page, "#/notices"); await ru.page.waitForSelector("#notices");
    check("kinds (Russian): the across-devices pause in Russian", /Вход приостановлен \(новые устройства одного человека\)/.test(await ru.page.textContent('#notices > li[data-id="902"] .tag.line')));
    await ru.ctx.close();
  });

  await run("devices failing", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/devices" });
    await page.waitForSelector("#devices");
    mock.failNext = "device_forget";
    await page.click('#devices tr[data-id="11"] .dev-forget'); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("devices forget: a failure says so and the row stays", /Something went wrong/.test(await toastText(page)) && !!(await page.$('#devices tr[data-id="11"]')));
    await ctx.close();
    mock.reset(); mock.failNext = "devices";
    const p2 = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/devices" });
    await p2.page.waitForSelector("#devices-err");
    check("devices: a list that cannot be read says so, with Try again", /Something went wrong/.test(await p2.page.textContent("#devices-err")));
    await p2.page.click("#devices-err button");
    await p2.page.waitForSelector("#devices");
    check("devices: Try again reads it", (await p2.page.$$("#devices tbody tr")).length === 3);
    await p2.ctx.close();
  });

  // Devices at a phone width and at a desktop width: the name is never split inside a word when it can sit on one line,
  // number, name and Edit share a line, the page itself never scrolls sideways, and a long value stays in its own cell.
  await run("devices layout", async () => {
    const SHORT = "Neo 16", SPACED = "Zz counter tablet by the fitting room1", SOLID = "ZzAAAAAAAAAABBBBBBBBBBCCCCCCCCCCDDDDDDDD";
    const PEOPLE = ["Zz Person One", "Zz Person Two", "Zz Person Three", "Zz Person Four", "Zz Person Five", "Zz Person Six"];
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      const tag = "devices layout " + w + ": ";
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { hash: "#/devices", touch: w < 600 });
      await page.waitForSelector("#devices");
      mock.devices[0].name = SHORT; mock.devices[1].name = SPACED; mock.devices[2].name = SOLID; mock.devices[2].people = PEOPLE;
      await page.evaluate(() => { location.hash = "#/people"; }); await page.waitForTimeout(60);
      await page.evaluate(() => { location.hash = "#/devices"; });
      await page.click("#tab-devices"); await page.waitForTimeout(50);
      await page.waitForFunction(() => /Neo 16/.test(document.querySelector("#devices").textContent));
      const geo = (id) => page.evaluate((i) => {
        const r = document.querySelector('#devices tr[data-id="' + i + '"]');
        const box = (e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, h: b.height }; };
        const nm = r.querySelector(".dev-name"), cs = getComputedStyle(nm), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
        const range = document.createRange(); range.selectNodeContents(nm);
        return { num: box(r.querySelector(".dev-num")), name: box(nm), edit: box(r.querySelector(".dev-edit")), lh, lines: Math.round(range.getBoundingClientRect().height / lh),
          cell: box(r.querySelector("td")), label: box(r.querySelector("td:nth-child(2)")), wrap: box(document.querySelector(".table-wrap")),
          spill: nm.scrollWidth - nm.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth };
      }, id);
      const a = await geo(11), b = await geo(12), c = await geo(13);
      check(tag + "a short name is one line (not split inside a word)", a.name.h <= 1.6 * a.lh && a.lines === 1, a);
      check(tag + "number, name and Edit sit on one line", Math.abs(a.num.t - a.name.t) < a.lh && a.edit.t < a.name.b && a.edit.b > a.name.t && a.num.r <= a.name.l + 1, a);
      check(tag + "a 40-character name with spaces takes at most 3 lines and stays in its cell", b.lines <= 3 && b.name.r <= b.cell.r + 1 && b.edit.r <= b.cell.r + 1, b);
      check(tag + "a 40-character name without spaces stays in its cell", c.name.r <= c.cell.r + 1 && c.edit.r <= c.cell.r + 1 && c.lines <= 6 && c.spill <= 1, c);
      check(tag + "the page body does not scroll sideways", a.page <= 0 && b.page <= 0 && c.page <= 0, [a.page, b.page, c.page]);
      if (w >= 1000) check(tag + "the name sits level with the other cells of its row", Math.abs((a.name.t + a.name.b) / 2 - (a.label.t + a.label.b) / 2) <= 6, a);
      else check(tag + "the table scrolls inside its own box, the first column stays in view", (await page.evaluate(() => { const w = document.querySelector(".table-wrap"); return w.scrollWidth > w.clientWidth; })), a);
      // the tap area: 44 px high around the one-line look, and a tap 20 px above or below the middle lands on the control
      const tap = await page.evaluate(() => {
        const out = {};
        for (const cls of ["dev-edit", "dev-name"]) {
          const e = document.querySelector('#devices tr[data-id="11"] .' + cls), r = e.getBoundingClientRect(), cy = (r.top + r.bottom) / 2, cx = (r.left + r.right) / 2;
          const hit = (y) => { const x = document.elementFromPoint(cx, y); return !!x && x.closest("." + cls) === e; };
          out[cls] = { hitsAbove: hit(cy - 20), hitsBelow: hit(cy + 20), middle: hit(cy) };
        }
        return out;
      });
      check(tag + "Edit and the name keep a 44 px tap area (a tap 20 px above and below lands on them)", Object.values(tap).every((x) => x.hitsAbove && x.hitsBelow && x.middle), tap);
      // the edit state: the field fits the cell
      await page.click('#devices tr[data-id="13"] .dev-name');
      const inp = await page.evaluate(() => { const i = document.querySelector('#devices tr[data-id="13"] input.dev-input'), td = i.closest("td"), x = i.getBoundingClientRect(), t = td.getBoundingClientRect(); return { w: x.width, l: x.left, r: x.right, tl: t.left, tr: t.right, sw: document.documentElement.scrollWidth - innerWidth }; });
      check(tag + "the edit field fits its cell and is wide enough to read", inp.w >= 120 && inp.r <= inp.tr + 1 && inp.l >= inp.tl - 1 && inp.sw <= 0, inp);
      if (process.env.SHOT5) {
        const dir = process.env.SHOT5, nm = w < 600 ? "390" : "1280";
        await page.screenshot({ path: dir + "/slice3-task5-devices-" + nm + (w < 600 ? "-edit" : "") + ".png" });
        await page.keyboard.press("Escape"); await page.waitForTimeout(60);
        if (w < 600) await page.screenshot({ path: dir + "/slice3-task5-devices-390.png" });
      }
      check(tag + "no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // Russian at a phone width: whole words stay whole, nothing sideways, Edit can be tapped
  await run("devices layout ru", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { lang: "ru", hash: "#/devices", touch: true });
    await page.waitForSelector("#devices");
    mock.devices[0].name = "Zz Neo 16"; mock.devices[1].name = null;
    await page.evaluate(() => { location.hash = "#/people"; }); await page.waitForTimeout(60);
    await page.click("#tab-devices"); await page.waitForSelector("#devices");
    for (const [id, words] of [[11, 3], [12, 2]]) {
      const g = await page.evaluate((i) => {
        const r = document.querySelector('#devices tr[data-id="' + i + '"]'), nm = r.querySelector(".dev-name"), ed = r.querySelector(".dev-edit");
        const lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)); };
        const b = ed.getBoundingClientRect(), cy = (b.top + b.bottom) / 2, cx = (b.left + b.right) / 2, h = (y) => { const x = document.elementFromPoint(cx, y); return !!x && x.closest(".dev-edit") === ed; };
        return { name: nm.textContent, nameLines: lines(nm), edit: ed.textContent, editLines: lines(ed), spill: nm.scrollWidth - nm.clientWidth, tapUp: h(cy - 20), tapDown: h(cy + 20), page: document.documentElement.scrollWidth - innerWidth };
      }, id);
      check("devices layout ru 390: device " + id + " keeps whole words (" + g.name + ")", g.nameLines <= words && g.editLines === 1 && g.spill <= 1 && g.edit === "Изменить", g);
      check("devices layout ru 390: device " + id + ": Edit is tappable and the page does not scroll sideways", g.tapUp && g.tapDown && g.page <= 0, g);
    }
    check("devices layout ru 390: the unnamed device shows the placeholder", (await page.textContent('#devices tr[data-id="12"] .dev-name')) === "Без названия");
    if (process.env.SHOT5) await page.screenshot({ path: process.env.SHOT5 + "/slice3-task5-devices-390-ru.png" });
    check("devices layout ru 390: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("notices", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#tab-notices");
    await page.waitForSelector("#notices");
    check("notices: reached from the tabs, with its own address", (await page.getAttribute("#tab-notices", "aria-current")) === "page" && (await page.evaluate(() => location.hash)) === "#/notices" && (await page.textContent(".screen .title")) === "Notices");
    const ids = await page.$$eval("#notices > li", (ls) => ls.map((l) => Number(l.dataset.id)));
    check("notices: newest first", JSON.stringify(ids) === JSON.stringify(mock.notices.map((n) => n.id)) && ids.length === 6, ids);
    const li = (id) => `#notices > li[data-id="${id}"]`;
    const nid = (kind) => mock.notices.find((n) => n.kind === kind).id;
    check("notices: a row has its time, kind in words, text, person and address", /1 Mar 2031/.test(await page.textContent(li(nid("new_device")))) && /New device/.test(await page.textContent(li(nid("new_device")))) && /A new device signed in: Safari on iPad\./.test(await page.textContent(li(nid("new_device")))) && /Zz Rita Rep/.test(await page.textContent(li(nid("new_device")))) && /198\.51\.100\.4/.test(await page.textContent(li(nid("new_device")))));
    check("notices: kinds read in words, an unknown one shows its raw key", /Administrator recovery/.test(await page.textContent(li(nid("admin_recovery")) + " .tag.line")) && /Sign-in paused \(one address\)/.test(await page.textContent(li(nid("signin_pause_address")) + " .tag.line")) && (await page.textContent(li(nid("future_kind_x")) + " .tag.line")) === "future_kind_x");
    const unread = mock.notices.filter((n) => !n.read).length;
    check("notices: unread rows are marked, read ones are not, and the count is shown", (await page.$$("#notices > li.is-unread")).length === unread && !(await page.$(li(nid("admin_recovery")) + ".is-unread")) && /4/.test(await page.textContent("#notices-unread")) , unread);
    check("notices: the markup in a notice is text", (await page.$$("#notices img, #notices b")).length === 0 && /<b>Pause<\/b> cleared <img src=x/.test(await page.textContent(li(nid("signin_pause_cleared")))) && !(await page.evaluate(() => window.__xss)));
    // opening one marks it read
    const r0 = callsOf("notices_read").length;
    await page.click(li(nid("new_device")) + " .person-open");
    await page.waitForFunction((i) => !document.querySelector('#notices > li[data-id="' + i + '"]').classList.contains("is-unread"), nid("new_device"));
    const rc = callsOf("notices_read").slice(-1)[0];
    check("notices: opening a row marks that one read, by its id", callsOf("notices_read").length === r0 + 1 && JSON.stringify(rc.ids) === JSON.stringify([nid("new_device")]) && mock.notices.find((n) => n.kind === "new_device").read && mock.notices.filter((n) => !n.read).length === unread - 1);
    await page.click(li(nid("new_device")) + " .person-open"); await page.waitForTimeout(120);
    check("notices: opening a read row sends nothing", callsOf("notices_read").length === r0 + 1);
    // filter
    await page.selectOption("#n-kind", "device_forgotten");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 1);
    check("notices: the kind filter asks the service for that kind", callsOf("notices").slice(-1)[0].kind === "device_forgotten" && /Device forgotten/.test(await page.textContent("#notices")));
    check("notices: the filter offers every kind in words", JSON.stringify(await page.$$eval("#n-kind option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["All kinds", "Sign-in paused (one address)", "Sign-in paused (unknown senders)", "Sign-in paused (one device)", "Sign-in paused (one person's new devices)", "New device", "Device forgotten", "Administrator recovery", "Pause cleared", "CRM export", "Discount above 10%"]));
    // a CRM download leaves a notice of its own kind (crm_export_record, wave 3.4): it reads in words, in both languages
    check("notices: a CRM export reads as such, in English and in Russian", await page.evaluate(() => {
      const en = kindLabel("crm_export"); setLang("ru"); const ru = kindLabel("crm_export"); setLang("en");
      return en === "CRM export" && ru === "Выгрузка CRM";
    }));
    // a till sale with a discount above 10% leaves a notice of its own kind (pos_post_sale, wave 4.2a)
    check("notices: a discount above 10% reads as such, in English and in Russian", await page.evaluate(() => {
      const en = kindLabel("discount"); setLang("ru"); const ru = kindLabel("discount"); setLang("en");
      return en === "Discount above 10%" && ru === "Скидка больше 10%";
    }));
    await page.selectOption("#n-kind", "new_device");
    await page.waitForFunction(() => /A new device signed in/.test(document.querySelector("#notices").textContent));
    await page.selectOption("#n-kind", "signin_pause_device");
    await page.waitForSelector("#notices-empty");
    check("notices: a kind with nothing says so", (await page.textContent("#notices-empty")) === "No notices.");
    await page.selectOption("#n-kind", "");
    await page.waitForSelector("#notices");
    // mark all
    const unreadNow = mock.notices.filter((n) => !n.read).length;
    check("notices: Mark all as read is there while some are unread", unreadNow > 0 && await page.isEnabled("#notices-all"));
    const listedUnread = mock.notices.filter((n) => !n.read).map((n) => n.id);
    const nr0 = callsOf("notices_read").length;
    await page.dblclick("#notices-all");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 0);
    await page.waitForTimeout(150);
    check("notices: a double click on Mark these as read sends one request", callsOf("notices_read").length === nr0 + 1);
    const all = callsOf("notices_read").slice(-1)[0];
    check("notices: Mark these as read sends exactly the unread ids that were listed, never a null list, and everything listed is read", Array.isArray(all.ids) && JSON.stringify([...all.ids].sort()) === JSON.stringify(listedUnread.sort()) && mock.notices.every((n) => n.read) && await page.isDisabled("#notices-all") && /Mark these as read/.test(await page.textContent("#notices-all")));
    check("notices: no script errors", errors.length === 0, errors);
    await shot(page, "a05-notices");
    await ctx.close();
  });

  await run("notices failing", async () => {
    mock.reset(); mock.failNext = "notices";
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices-err");
    await page.click("#notices-err button");
    await page.waitForSelector("#notices");
    check("notices: a list that cannot be read says so, and Try again reads it", (await page.$$("#notices > li")).length === 6);
    mock.failNext = "notices_read";
    await page.click('#notices > li.is-unread .person-open');
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 4);
    check("notices: a failed mark says so, and the list read again shows the row unread", mock.notices.filter((n) => !n.read).length === 4);
    await ctx.close();
  });

  await run("guarded rights", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 }, { hash: "#/rights" });
    await page.waitForSelector("#matrix");
    const cell = (n, k) => `.cell[data-person="${person(n).person_id}"][data-right="${k}"]`;
    check("rights: Refund a sale is gone", !(await page.$('#matrix tr[data-right="can_refund_sales"]')) && !/Refund a sale/.test(await page.textContent("#matrix")));
    check("rights: Edit Performance is directly under See Performance, with its hint", JSON.stringify(await page.$$eval('#matrix tbody tr[data-right]', (rs) => rs.map((r) => r.dataset.right).filter((k) => /performance|kpis/.test(k)))) === JSON.stringify(["can_view_performance", "can_edit_performance", "can_view_manager_kpis", "can_view_my_performance"]) && /Edit Performance/.test(await page.textContent('#matrix tr[data-right="can_edit_performance"] th')) && /Change targets and mark tickets\./.test(await page.textContent('#matrix tr[data-right="can_edit_performance"] th'))
      && (await page.$eval('#matrix tr[data-right="can_view_performance"]', (r) => r.nextElementSibling.dataset.right)) === "can_edit_performance");
    // the five ask first
    const guarded = [["can_view_cost", "See cost and margin"], ["can_export_crm", "Export to Excel"], ["can_void_sales", "Void a sale"], ["can_manage_access", "Manage access"], ["can_edit_performance", "Edit Performance"],
      ["can_view_manager_kpis", "Managers' KPIs"], ["can_view_my_performance", "My performance"]];
    // give: Zz Peter Peek has can_view_performance already, Zz Lena Lead does not -> use Zz Peter Peek for edit performance
    let n = callsOf("set_right").length;
    await page.click(cell("Zz Lena Lead", "can_view_cost"));
    const gv = await cfInfo(page);
    check("guarded: the kit's confirm, Give the right on a primary button, Cancel focused, the right Off → On", gv.ok === "Give the right" && gv.primary && !gv.danger && gv.focus &&
      rowsAre(gv, [["See cost and margin", "Off", "On"]]), gv);
    check("guarded: giving a sensitive right asks first, naming the person and the right", (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Give Zz Lena Lead the right "See cost and margin"?' && callsOf("set_right").length === n);
    await no(page);
    check("guarded: Cancel sends nothing and the switch stays off", callsOf("set_right").length === n && (await page.getAttribute(cell("Zz Lena Lead", "can_view_cost"), "aria-pressed")) === "false" && !person("Zz Lena Lead").rights.can_view_cost && !(await page.$(CF)));
    await page.click(cell("Zz Lena Lead", "can_view_cost")); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: See cost and margin is on.");
    check("guarded: Yes gives it", person("Zz Lena Lead").rights.can_view_cost === true && callsOf("set_right").length === n + 1 && (await page.getAttribute(cell("Zz Lena Lead", "can_view_cost"), "aria-pressed")) === "true");
    await page.click(cell("Zz Lena Lead", "can_view_cost"));
    const tk = await cfInfo(page);
    check("guarded: taking away, Take the right away on a danger button, the right On → Off", tk.ok === "Take the right away" && tk.danger && tk.focus && rowsAre(tk, [["See cost and margin", "On", "Off"]]), tk);
    check("guarded: taking one away asks first, in its own words", (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take the right "See cost and margin" from Zz Lena Lead?');
    await no(page);
    check("guarded: Cancel keeps it on", person("Zz Lena Lead").rights.can_view_cost === true && (await page.getAttribute(cell("Zz Lena Lead", "can_view_cost"), "aria-pressed")) === "true");
    await page.click(cell("Zz Lena Lead", "can_view_cost")); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: See cost and margin is off.");
    check("guarded: Yes takes it away", person("Zz Lena Lead").rights.can_view_cost === false);
    // the others: nothing asked
    n = callsOf("set_right").length;
    await page.click(cell("Zz Nina New", "can_view_crm"));
    await page.waitForFunction(() => /Zz Nina New: See clients is on/.test(document.querySelector("#toast").textContent));
    check("guarded: an ordinary right is switched at once, no question", !(await page.$(CF)) && callsOf("set_right").length === n + 1 && person("Zz Nina New").rights.can_view_crm);
    // each of the five asks
    const asked = [];
    for (const [k, l] of guarded) {
      const who = k === "can_manage_access" ? "Zz Nina New" : k === "can_edit_performance" || k === "can_view_manager_kpis" ? "Zz Peter Peek" : "Zz Rita Rep";
      if (person(who).rights[k]) continue;
      await page.click(cell(who, k));
      await page.waitForSelector(CF);
      asked.push((await page.textContent(".kit-confirm .kit-dlg-title")) === `Give ${who} the right "${l}"?`);
      await no(page);
    }
    check("guarded: all seven sensitive rights ask first, the two new Performance rights among them", asked.length === 7 && asked.every(Boolean), asked);
    // a database refusal: edit performance without view
    await page.click(cell("Zz Lena Lead", "can_edit_performance")); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("guarded: a refusal from the database is shown as it is said, and the switch is back as it was", (await toastText(page)) === "Give the right to see Performance first." && (await page.getAttribute(cell("Zz Lena Lead", "can_edit_performance"), "aria-pressed")) === "false" && !person("Zz Lena Lead").rights.can_edit_performance && await page.isEnabled(cell("Zz Lena Lead", "can_edit_performance")));
    // my own access: still not tappable
    check("guarded: my own access to this tool is still not tappable", await page.isDisabled(cell("Zz Tessa Boss", "can_manage_access")));
    // switching See Performance off for someone who has Edit Performance asks first, naming both; Cancel changes nothing
    await page.click(cell("Zz Peter Peek", "can_edit_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: Edit Performance is on/.test(document.querySelector("#toast").textContent));
    let c0 = callsOf("set_right").length;
    await page.click(cell("Zz Peter Peek", "can_view_performance"));
    const cs = await cfInfo(page);
    check("cascade: the kit's confirm, Take both away on a danger button, both rights On → Off", cs.ok === "Take both away" && cs.danger && cs.focus &&
      rowsAre(cs, [["See Performance", "On", "Off"], ["Edit Performance", "On", "Off"]]), cs);
    check("cascade: See Performance off for a person with Edit asks first, naming both rights",
      (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take "See Performance" from Zz Peter Peek? "Edit Performance" goes too.' && /"Edit Performance" needs "See Performance"\./.test(await page.textContent(CF)) && callsOf("set_right").length === c0, await page.textContent(CF));
    await no(page);
    check("cascade: Cancel sends nothing; both stay on", callsOf("set_right").length === c0 && person("Zz Peter Peek").rights.can_view_performance && person("Zz Peter Peek").rights.can_edit_performance && (await page.getAttribute(cell("Zz Peter Peek", "can_view_performance"), "aria-pressed")) === "true");
    await page.click(cell("Zz Peter Peek", "can_view_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is off/.test(document.querySelector("#toast").textContent));
    check("cascade: Yes switches See off, and Edit goes with it", callsOf("set_right").length === c0 + 1 && !person("Zz Peter Peek").rights.can_view_performance && !person("Zz Peter Peek").rights.can_edit_performance
      && (await page.getAttribute(cell("Zz Peter Peek", "can_edit_performance"), "aria-pressed")) === "false");
    // without Edit, See Performance is an ordinary switch: no question
    c0 = callsOf("set_right").length;
    await page.click(cell("Zz Peter Peek", "can_view_performance"));
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is on/.test(document.querySelector("#toast").textContent));
    await page.click(cell("Zz Peter Peek", "can_view_performance"));
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is off/.test(document.querySelector("#toast").textContent));
    check("cascade: without Edit, See Performance switches at once both ways", !(await page.$(CF)) && callsOf("set_right").length === c0 + 2);
    // the two new Performance rights: their words; "Managers' KPIs" needs See Performance and goes off with it; "My performance" stands alone
    check("rights: Managers' KPIs and My performance follow, each with its hint", /Managers' KPIs/.test(await page.textContent('#matrix tr[data-right="can_view_manager_kpis"] th')) && /See and edit the managers' scorecards\./.test(await page.textContent('#matrix tr[data-right="can_view_manager_kpis"] th'))
      && /My performance/.test(await page.textContent('#matrix tr[data-right="can_view_my_performance"] th')) && /See own target, sales and programmes\./.test(await page.textContent('#matrix tr[data-right="can_view_my_performance"] th')));
    await page.click(cell("Zz Peter Peek", "can_view_manager_kpis")); await yes(page);
    await page.waitForFunction(() => /Give the right to see Performance first\./.test(document.querySelector("#toast").textContent));
    check("managers: refused without See Performance, in the database's words, and the switch stays off", !person("Zz Peter Peek").rights.can_view_manager_kpis && (await page.getAttribute(cell("Zz Peter Peek", "can_view_manager_kpis"), "aria-pressed")) === "false");
    await page.click(cell("Zz Peter Peek", "can_view_my_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: My performance is on/.test(document.querySelector("#toast").textContent));
    check("my performance: given without See Performance", person("Zz Peter Peek").rights.can_view_my_performance && !person("Zz Peter Peek").rights.can_view_performance);
    await page.click(cell("Zz Peter Peek", "can_view_performance"));
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is on/.test(document.querySelector("#toast").textContent));
    await page.click(cell("Zz Peter Peek", "can_view_manager_kpis")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: Managers' KPIs is on/.test(document.querySelector("#toast").textContent));
    c0 = callsOf("set_right").length;
    await page.click(cell("Zz Peter Peek", "can_view_performance"));
    const cm = await cfInfo(page);
    check("cascade (managers): See Performance off asks first, naming Managers' KPIs", cm.ok === "Take both away" && cm.danger && rowsAre(cm, [["See Performance", "On", "Off"], ["Managers' KPIs", "On", "Off"]])
      && (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take "See Performance" from Zz Peter Peek? "Managers\' KPIs" goes too.' && callsOf("set_right").length === c0, cm);
    await no(page);
    await page.click(cell("Zz Peter Peek", "can_edit_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: Edit Performance is on/.test(document.querySelector("#toast").textContent));
    c0 = callsOf("set_right").length;
    await page.click(cell("Zz Peter Peek", "can_view_performance"));
    const c3 = await cfInfo(page);
    check("cascade (all three): the question names both rights that go, and lists the three changes", c3.ok === "Take all three away" && c3.danger && c3.focus
      && rowsAre(c3, [["See Performance", "On", "Off"], ["Edit Performance", "On", "Off"], ["Managers' KPIs", "On", "Off"]])
      && (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take "See Performance" from Zz Peter Peek? "Edit Performance" and "Managers\' KPIs" go too.'
      && /"Edit Performance" and "Managers' KPIs" need "See Performance"\./.test(await page.textContent(CF)), c3);
    await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is off/.test(document.querySelector("#toast").textContent));
    check("cascade (all three): one request; Edit and Managers' KPIs go, My performance stays", callsOf("set_right").length === c0 + 1 && !person("Zz Peter Peek").rights.can_view_performance && !person("Zz Peter Peek").rights.can_edit_performance
      && !person("Zz Peter Peek").rights.can_view_manager_kpis && person("Zz Peter Peek").rights.can_view_my_performance
      && (await page.getAttribute(cell("Zz Peter Peek", "can_view_manager_kpis"), "aria-pressed")) === "false" && (await page.getAttribute(cell("Zz Peter Peek", "can_view_my_performance"), "aria-pressed")) === "true");
    // narrow: the list asks too
    check("guarded: no script errors", errors.length === 0, errors);
    await ctx.close();
    const ph = await setup(browser, { width: 390, height: 844 }, { hash: "#/rights", touch: true });
    await ph.page.waitForSelector("#who");
    await ph.page.selectOption("#who", person("Zz Rita Rep").person_id);
    const m0 = callsOf("set_right").length;
    await ph.page.click('.cell.row[data-right="can_void_sales"]');
    await ph.page.waitForSelector(CF);
    check("guarded (phone): the list asks too, and Cancel sends nothing", /^Give Zz Rita Rep the right "Void a sale"\?$/.test(await ph.page.textContent(".kit-confirm .kit-dlg-title")) && (await no(ph.page), callsOf("set_right").length === m0) && /Off$/.test((await ph.page.textContent('.cell.row[data-right="can_void_sales"]')).trim()));
    await ph.ctx.close();
  });

  await run("new screens in Russian and on small screens", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang: "ru", hash: "#/devices" });
    await page.waitForSelector("#devices");
    const eng = (t) => /[A-Za-z]{3,}/.test(t.replace(/Safari|iPad|Chrome|Windows|Mac|Zz Tessa Boss|Zz Rita Rep|Zz Lena Lead|Counter|Back office/g, ""));
    check("russian devices: title, columns, buttons are Russian", (await page.textContent(".screen .title")) === "Устройства" && !eng((await page.$$eval("#devices thead th", (ts) => ts.map((t) => t.textContent))).join(" ") + await page.textContent("#devices .dev-forget")), await page.$$eval("#devices thead th", (ts) => ts.map((t) => t.textContent)));
    check("russian devices: a date", /10 фев 2031/.test(await page.textContent('#devices tr[data-id="11"]')));
    await page.click('#devices tr[data-id="11"] .dev-forget');
    await page.waitForSelector(CF);
    check("russian devices: the forget question", /^Забыть: Counter iPad \(#11\)\?/.test(await page.textContent(".kit-confirm .kit-dlg-title")) && /Следующий вход с него будет считаться новым устройством\./.test(await page.textContent(CF)));
    await no(page);
    await go(page, "#/notices"); await page.waitForSelector("#notices");
    const t = await page.textContent(".screen");
    check("russian notices: kinds and controls are Russian", (await page.textContent(".screen .title")) === "Уведомления" && /Новое устройство/.test(t) && /Устройство забыто/.test(t) && /Отметить эти как прочитанные/.test(t) && !/New device/.test(t.replace(/A new device signed in/, "")));
    await page.click('#notices > li.is-unread .person-open'); await page.waitForTimeout(100);
    await go(page, "#/rights"); await page.waitForSelector("#matrix");
    await page.click(`.cell[data-person="${person("Zz Lena Lead").person_id}"][data-right="can_void_sales"]`);
    await page.waitForSelector(CF);
    const rg = await cfInfo(page);
    check("russian guarded: Отмена and the list of changes in Russian", rg.cancel === "Отмена" && rowsAre(rg, [["Отменять продажу", "Выкл", "Вкл"]]), rg);
    check("russian guarded: the question is Russian", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Дать: Zz Lena Lead — право «Отменять продажу»?" && /Дать/.test(await page.textContent(CF + " [data-kit-ok]")), await page.textContent(".kit-confirm .kit-dlg-title"));
    await no(page);
    await page.click(`.cell[data-person="${person("Zz Tessa Boss").person_id}"][data-right="can_view_performance"]`);
    await page.waitForSelector(CF);
    check("russian cascade: the question names both rights in Russian", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Забрать право «Видеть показатели»: Zz Tessa Boss? Права «Редактировать показатели» и «KPI руководителей» уйдут тоже." && /Права «Редактировать показатели» и «KPI руководителей» требуют права «Видеть показатели»\./.test(await page.textContent(CF)) && /Забрать все три/.test(await page.textContent(CF)), await page.textContent(CF));
    await no(page);
    check("russian: the new right is in Russian", /Редактировать показатели/.test(await page.textContent('#matrix tr[data-right="can_edit_performance"] th')) && /Менять цели и отмечать чеки\./.test(await page.textContent('#matrix tr[data-right="can_edit_performance"] th')));
    check("russian: no script errors", errors.length === 0, errors);
    await ctx.close();
    for (const [w, h, label] of [[390, 844, "phone"], [820, 1180, "iPad"]]) {
      const o = await setup(browser, { width: w, height: h }, { lang: "ru", hash: "#/devices" });
      await o.page.waitForSelector("#devices");
      const a = await noHScroll(o.page);
      await go(o.page, "#/notices"); await o.page.waitForSelector("#notices");
      check("layout " + label + ": Devices and Notices do not scroll the page sideways", a && await noHScroll(o.page));
      await o.ctx.close();
    }
  });

  await run("fix round 1: notices", async () => {
    mock.reset();
    for (let i = 0; i < 120; i++) mock.notices.push({ id: 1000 + i, created_at: "2031-02-01T06:00:00Z", kind: "new_device", body: "Old notice " + i, ip: null, person: null, read: i % 2 === 0 });
    mock.notices.push({ id: 5000, created_at: "2031-02-02T06:00:00Z", kind: null, body: null, ip: null, person: null, read: true });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices");
    check("notices: 100 rows asked and 100 given → the line and the control appear", (await page.$$("#notices > li")).length === 100 && /^Showing the latest 100\.$/.test(await page.textContent("#notices-more-note")) && !!(await page.$("#notices-older")));
    const unreadAll = mock.notices.filter((n) => !n.read).length;
    const listedIds = await page.$$eval("#notices > li.is-unread", (ls) => ls.map((l) => Number(l.dataset.id)));
    await page.click("#notices-all");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 0);
    const sent = callsOf("notices_read").slice(-1)[0];
    check("notices: Mark these as read sends only the listed unread ids; the unread left stays above zero and is shown", JSON.stringify([...sent.ids].sort()) === JSON.stringify(listedIds.sort()) && sent.ids.length < unreadAll && mock.notices.filter((n) => !n.read).length === unreadAll - listedIds.length && mock.notices.filter((n) => !n.read).length > 0, [sent.ids.length, unreadAll]);
    await page.waitForFunction((n) => new RegExp("Unread: " + n).test(document.querySelector("#notices-unread").textContent), unreadAll - listedIds.length);
    await page.click("#notices-older");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 127);
    check("notices: Show older asks for 200; with 127 rows there is no line and no control", callsOf("notices").slice(-1)[0].limit === 200 && !(await page.$("#notices-more-note")) && !(await page.$("#notices-older")));
    check("notices: a null body and a null kind show no 'null'", !/null/.test(await page.textContent("#notices")));
    check("notices: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
    for (let i = 0; i < 200; i++) mock.notices.push({ id: 1000 + i, created_at: "2031-02-01T06:00:00Z", kind: "new_device", body: "Old " + i, ip: null, person: null, read: true });
    const o = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await o.page.waitForSelector("#notices");
    await o.page.click("#notices-older");
    await o.page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 200);
    check("notices: at 200 the line says older ones are not shown and there is no control", /^Showing the latest 200\. Older notices are not shown\.$/.test(await o.page.textContent("#notices-more-note")) && !(await o.page.$("#notices-older")));
    await o.ctx.close();
    mock.reset();
    const s6 = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await s6.page.waitForSelector("#notices");
    check("notices: 6 rows → no line and no control", !(await s6.page.$("#notices-more-note")) && !(await s6.page.$("#notices-older")));
    await s6.ctx.close();
  });

  await run("fix round 1: re-read on entering", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    await go(page, "#/people");
    mock.devices.push({ id: 14, name: "Added later", label: "x", people: [], created_by: null, first_seen_at: "2031-03-01T00:00:00Z", last_used_at: "2031-03-01T00:00:00Z" });
    mock.notices.unshift({ id: 99, created_at: "2031-03-04T00:00:00Z", kind: "new_device", body: "Fresh", ip: null, person: null, read: false });
    await go(page, "#/devices");
    await page.waitForSelector('#devices tr[data-id="14"]');
    await go(page, "#/notices");
    await page.waitForSelector('#notices > li[data-id="99"]');
    check("entering a tab again reads it again", callsOf("devices").length === 2 && callsOf("notices").length === 1);
    const n0 = callsOf("devices").length;
    await page.evaluate(() => { location.hash = "#/people"; location.hash = "#/devices"; location.hash = "#/people"; location.hash = "#/devices"; });
    await page.waitForSelector("#devices"); await page.waitForTimeout(200);
    check("entering twice quickly: the screen ends up right, no script errors", (await page.$$("#devices tbody tr")).length === 4 && callsOf("devices").length >= n0 + 1);
    mock.delay.devices = 300;
    await go(page, "#/people"); await go(page, "#/devices");
    check("entering shows the loading state while it reads", !!(await page.$("#screen-devices [role=status]")));
    delete mock.delay.devices;
    await ctx.close();
  });

  await run("fix round 1: rename and double clicks", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/devices" });
    await page.waitForSelector("#devices");
    const row = (id) => `#devices tr[data-id="${id}"]`;
    mock.delay.device_rename = 500;
    await page.click(row(12) + " .dev-name");
    await page.fill(row(12) + " input.dev-input", "Quick name");
    await page.press(row(12) + " input.dev-input", "Enter");
    check("rename: the row shows the new name at once, before the service answers", /Quick name/.test(await page.textContent(row(12) + " .dev-name")));
    await page.click(row(11) + " .dev-name");
    await page.fill(row(11) + " input.dev-input", "Typing");
    await page.waitForFunction(() => /Quick name/.test(document.querySelector('#devices tr[data-id="12"]').textContent));
    await page.waitForTimeout(700);
    check("rename: saving one row does not close an edit begun on another, nor lose what was typed", (await page.inputValue(row(11) + " input.dev-input")) === "Typing");
    await page.press(row(11) + " input.dev-input", "Escape");
    delete mock.delay.device_rename;
    // refusal falls back
    mock.devices.splice(mock.devices.findIndex((d) => d.id === 13), 1);
    await page.click(row(13) + " .dev-name");
    await page.fill(row(13) + " input.dev-input", "Ghost");
    await page.press(row(13) + " input.dev-input", "Enter");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("rename: a refusal shows the message", /not on the list/.test(await toastText(page)));
    // double click on Forget's confirm
    const f0 = callsOf("device_forget").length;
    await page.click(row(11) + " .dev-forget");
    await page.waitForSelector(CF + " [data-kit-ok]");
    await page.waitForTimeout(350);                  // past the confirming button's first 300 ms
    await page.dblclick(CF + " [data-kit-ok]");
    await page.waitForFunction(() => !document.querySelector('#devices tr[data-id="11"]'));
    await page.waitForTimeout(150);
    check("forget: a double click on Confirm sends one request", callsOf("device_forget").length === f0 + 1);
    await ctx.close();
    const g = await setup(browser, { width: 1440, height: 900 }, { hash: "#/rights" });
    await g.page.waitForSelector("#matrix");
    const c0 = callsOf("set_right").length;
    await g.page.click(`.cell[data-person="${person("Zz Lena Lead").person_id}"][data-right="can_view_cost"]`);
    await g.page.waitForSelector(CF + " [data-kit-ok]");
    await g.page.waitForTimeout(350);
    await g.page.dblclick(CF + " [data-kit-ok]");
    await g.page.waitForFunction(() => /is on\./.test(document.querySelector("#toast").textContent));
    await g.page.waitForTimeout(150);
    check("guarded: a double click on Confirm sends one request", callsOf("set_right").length === c0 + 1);
    await g.ctx.close();
  });

  await run("name", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("name: the bar, the tab title and the nav say Access Management", (await barTitle(page)) === "Access Management" && await page.title() === "Delardi Access Management" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Access Management");
    check("name: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("name: 1280 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger" && (await page.textContent("header.kit-head [data-part=person]")) === "Zz Tessa Boss", await barParts(page));
    check("name: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    await openMenu(page);
    check("name: the menu lists the registry's tools, Access marked", JSON.stringify(await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()))) === JSON.stringify(["Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Access"])
      && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Access");
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("menu: this tool's sections are its tabs, People current", (await secs()) === "People=#/people*,Rights=#/rights,Devices=#/devices,Notices=#/notices,Logins=#/logins", await secs());
    await page.click("#kit-menu [data-part=sections] a[href='#/rights']");
    await page.waitForSelector("#matrix");
    await openMenu(page);
    check("menu: a section chosen in it is shown, and marked next time", /Rights=#\/rights\*/.test(await secs()) && (await page.getAttribute(".kit-tab[href='#/rights']", "aria-current")) === "page", await secs());
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("menu: lock closes the menu and takes it out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    await login(page, "demo"); await loaded(page);
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("name: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`name: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(150);
    check("name: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Access");
    check("name: a retired or unknown tool label is shown as it is, the old Board by its old name", await page.evaluate(() => loginToolName("board") === "Old Weekly Board" && loginToolName("zz-gone") === "zz-gone" && loginToolName("sales") === "Registry" && loginToolName("perf") === "Performance"));
    check("name: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang: "ru" });
    check("russian: the tabs and the title", JSON.stringify(await page.$$eval(".kit-tab", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Люди", "Права", "Устройства", "Уведомления", "Входы"]) && (await barTitle(page)) === "Управление доступом" && (await page.title()) === "Delardi Управление доступом");
    check("russian: a card", /Продавец: Zz Lena L\./.test(await page.textContent('.person:has(.person-name:text-is("Zz Lena Lead"))')) && /Последний вход 2 мар 2031/.test(await page.textContent('.person:has(.person-name:text-is("Zz Lena Lead"))')));
    check("russian: the service's last-administrator message has its Russian pair", (await page.evaluate(() => tr("This is the last administrator. Give the right to someone else first."))) === "Это последний администратор. Сначала передайте право другому.", await page.evaluate(() => tr("This is the last administrator. Give the right to someone else first.")));
    await go(page, "#/rights"); await page.waitForSelector("#matrix");
    const left = await page.$$eval("#matrix tbody th", (ts) => ts.flatMap((t) => [...t.querySelectorAll(".r-name, .r-what")].map((n) => n.textContent)).filter((x) => /^[A-Za-z]/.test(x) && !/^(Colibri|CRM|Excel|KPI)/.test(x)));
    check("russian: every right and what it allows is in Russian", left.length === 0, left);
    check("russian: the groups too", JSON.stringify(await page.$$eval("#matrix tr.r-group", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Клиенты", "Каталог", "Касса", "Склад", "Панель показателей", "Менеджер задач", "Управление доступом"]));
    await page.click(`.cell[data-person="${person("Zz Rita Rep").person_id}"][data-right="can_view_stock"]`);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: «Видеть склад» включено.");
    await page.waitForFunction(() => { const h = document.querySelector("#history .h-line"); return !!h && /Видеть склад: вкл/.test(h.textContent); });
    check("russian: the history line", /Zz Tessa Boss/.test(await page.textContent("#history .h-line")));
    check("russian: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  for (const [w, h, label] of [[390, 844, "phone 390"], [360, 720, "phone 360"], [820, 1180, "iPad portrait"], [1024, 768, "iPad landscape"]]) {
    await run("layout " + label, async () => {
      const phone = w < 600;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true, lang: w === 360 ? "ru" : "en" });
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((x) => (x.id || x.textContent || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *, #person-panel *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      const cut = () => page.$$eval("#main *", (ns) => ns.filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && !n.closest(".table-wrap"); }).map((n) => (n.className || n.tagName) + " " + n.textContent.trim().slice(0, 16)).slice(0, 4));
      const TAPS = "#app button, #app a.kit-tab, #app select, #app summary";
      for (const [hash, name, wait] of [["#/people", "People", "#people-on"], ["#/rights", "Rights", "#rights-host > *"], ["#/logins", "Logins", "#usage"]]) {
        await go(page, hash); await page.waitForSelector(wait);
        check(label + ": " + name + " does not scroll sideways, nothing cut off", await noHScroll(page) && (await cut()).length === 0, (await cut()).join(" | "));
        check(label + ": everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        check(label + ": no text under 11 px on " + name, (await tiny()).length === 0, (await tiny()).join());
        await shot(page, "a10-" + name.toLowerCase() + "-" + w);
      }
      if (phone) {
        check(label + ": the header is one slim row with a menu button", (await barParts(page)) === "brand,title,burger" && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
        await openMenu(page);
        check(label + ": the menu is the side panel with the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
          /Zz Tessa Boss/.test(await page.textContent("#kit-menu [data-part=person]")) && !!(await page.$("#kit-menu [data-part=lock]")));
        check(label + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, (await small("#kit-menu button, #kit-menu a")).join());
        await page.click('#kit-menu [data-kit-key="close"]');
        check(label + ": its close button closes it", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
        check(label + ": the usage table scrolls in its own box with the names in place", await page.evaluate(async () => { const w = document.querySelector("#usage").closest(".table-wrap"); const c = () => document.querySelector("#usage tbody th").getBoundingClientRect().left; const a = c(); w.scrollLeft = 150; await new Promise((r) => requestAnimationFrame(r)); const ok = w.scrollLeft > 50 && Math.abs(c() - a) < 1.5; w.scrollLeft = 0; return ok; }));
      } else {
        check(label + ": the header holds wordmark, rule, full name, " + (w >= 900 ? "person, " : "") + "Lock and the burger", (await barParts(page)) === (w >= 900 ? "brand,rule,title,person,lock,burger" : "brand,rule,title,lock,burger") &&
          (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
      }
      if (w >= 900) {
        await go(page, "#/rights"); await page.waitForSelector("#matrix");
        check(label + ": the matrix scrolls inside its own box and the rights' names stay in place", await page.evaluate(async () => { const w = document.querySelector("#matrix-wrap"); const c = () => document.querySelector("#matrix tbody th.r-right").getBoundingClientRect().left; const a = c(); w.scrollLeft = 120; await new Promise((r) => requestAnimationFrame(r)); const moved = w.scrollLeft; const ok = moved === 0 || Math.abs(c() - a) < 1.5; w.scrollLeft = 0; return ok; }));
      }
      await go(page, "#/people");
      await page.click('.person:has(.person-name:text-is("Zz Rita Rep")) .person-open'); await page.waitForSelector("#person-panel");
      check(label + ": the person panel fits the screen", await page.evaluate(() => { const n = document.querySelector("#person-panel .panel"); const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1; }));
      check(label + ": everything to tap in the panel is 44 px", (await small("#person-panel button, #person-panel input, #person-panel a.btn")).length === 0, (await small("#person-panel button, #person-panel input, #person-panel a.btn")).join());
      await shot(page, "a11-panel-" + w);
      check(label + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }

  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await loaded(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("access: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=access", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await loaded(page);
    await page.evaluate(() => { history.replaceState(null, "", "#/piece/zz1"); lockDown(); });
    await handedOver(page);
    check("access: the idle lock and a refused session keep the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=access#at=%23%2Fpiece%2Fzz1", await page.evaluate(() => window.__targets));
    await ctx.close();
  });

  await run("session", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Rita Rep"); await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    await page.evaluate(() => lockDown());   // the idle lock strikes with a card open and a passcode on show
    await handedOver(page);
    check("lock: the page hands over to the home page, and nothing is left — no people, no panel, no passcode", (await page.$eval("#app", (a) => a.children.length)) === 0 && !(await page.$("#person-panel")) && !(await page.content()).includes("opal4821") && await page.evaluate(() => S.doc === null && S.panel === null && S.token === null));
    await login(page, "demo"); await loaded(page);
    await page.click("header.kit-head [data-part=lock]"); await handedOver(page);
    check("lock: the Lock button locks", (await page.$eval("#app", (a) => a.children.length)) === 0 && (await toastText(page)) === "Locked.");
    await login(page, "demo"); await loaded(page);
    await page.reload(); await loaded(page);
    check("session: a reload in the same tab stays signed in", !(await gates(page)).length && (await names(page, "#people-on")).length === 5);
    mock.expire();
    await go(page, "#/rights"); await page.reload();
    await handedOver(page);
    check("session: one that is no longer good ends at the home page's sign-in, nothing left behind", (await gates(page)).join() === "access" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    await login(page, "demo"); await loaded(page);
    // the right is taken away while the page is open
    mock.people.find((p) => p.name === "Zz Tessa Boss").rights.can_manage_access = false;
    await go(page, "#/rights"); await page.waitForSelector("#matrix");
    await page.click(`.cell[data-right="can_view_stock"]:not([aria-pressed="true"])`);
    await handedOver(page);
    check("session: access taken away mid-session locks the page and hands over", (await gates(page)).join() === "access" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    check("session: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("idle", async () => {
    const { ctx, page } = await setup(browser, { width: 820, height: 1180 }, { touch: true, now: "2031-03-03T06:00:00Z" });
    await page.clock.setFixedTime(new Date("2031-03-03T06:16:00Z"));
    await page.evaluate(() => idleCheck());
    await handedOver(page);
    check("idle: an iPad left for 15 minutes is locked and handed to the home page's sign-in", (await gates(page)).join() === "access" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    await ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone; lock while one is open cancels it, nothing is sent.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Nina New");
    await page.click("#panel-switch"); await page.waitForSelector(CF);
    const n0 = callsOf("save_person").length + callsOf("switch_off").length;
    await page.evaluate(() => lockDown());
    await page.waitForTimeout(400);
    check("kit confirm: lock while it is open closes it as Cancel, nothing is sent", !(await page.$(CF)) && callsOf("save_person").length + callsOf("switch_off").length === n0 && person("Zz Nina New").active);
    check("kit confirm: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ---- unsaved typing (ui/unsaved.js): the person form with a changed value, and a device name being typed
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    // the panel's scrim covers the bar: a click is sent to the element itself, as Enter on it with the keyboard would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    const hash = () => page.evaluate(() => location.hash);
    await go(page, "#/people");
    await openCard(page, "Zz Nina New");
    check("unsaved: nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await page.click("#panel-close");
    await page.waitForTimeout(100);
    check("unsaved: nothing typed: Close closes at once", (await confirms()) === 0 && !(await page.$("#person-panel")));
    await openCard(page, "Zz Nina New");
    await page.fill("#p-role", "Zz typed");
    check("unsaved: a changed role: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#p-role", "Sales Rep");
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#p-role", "Zz typed");
    await page.focus("#p-role");
    // the panel's own ways out: Close, Escape, the scrim, another person, See rights
    for (const [name, how] of [["Close", () => page.click("#panel-close")], ["Escape", () => page.keyboard.press("Escape")],
      ["the scrim", () => page.mouse.click(40, 400)],
      ["another person", () => page.evaluate(() => { openPerson(allPeople().find((x) => x.name === "Zz Rita Rep").person_id); })],
      ["See rights", () => tap("#panel-rights")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once, with the kit's question", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the text, the focus and the panel", (await page.inputValue("#p-role")) === "Zz typed" && (await page.textContent("#panel-title")) === "Zz Nina New"
        && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "p-role" && (await hash()) === "#/people");
    }
    // the bar: a tab (two fast taps, one question), the wordmark, a tool and a section in the burger, Lock
    for (const [name, how] of [["a tab", () => page.evaluate(() => { const a = document.querySelector("#tab-rights"); a.click(); a.click(); })],
      ["the wordmark", () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]'); }],
      ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the text and the place", (await page.inputValue("#p-role")) === "Zz typed" && (await hash()) === "#/people" && (await gates(page)).length === 0);
    }
    // Leave on a tab: the typing is dropped, the panel closes, the tab shows, nothing is sent
    const saves = callsOf("save_person").length;
    await tap("#tab-rights"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/rights"); await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there and drops the typing", !(await page.$("#person-panel")) && callsOf("save_person").length === saves && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Leave on Close
    await go(page, "#/people");
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz typed");
    await page.click("#panel-close"); await cfInfo(page); await yes(page);
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("unsaved: Leave on Close closes and saves nothing", callsOf("save_person").length === saves && (await unloadPrevented()) === false);
    // adding: a typed name counts
    await page.click("#add-person"); await page.waitForSelector("#p-name");
    await page.fill("#p-name", "Zz New");
    await page.click("#panel-close");
    check("unsaved: a name typed in Add asks on Close", kitQ(await cfInfo(page)));
    await yes(page); await page.waitForSelector("#person-panel", { state: "detached" });
    // the browser's Back: Stay keeps address and history; Leave goes back where one Back would have gone
    await go(page, "#/rights"); await go(page, "#/people");
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz typed"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the text", afterStay.hash === before.hash && afterStay.len === before.len && (await page.inputValue("#p-role")) === "Zz typed", { before, afterStay });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/rights"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone and drops the typing", !(await page.$("#person-panel")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a failed save still asks; a saved one does not
    await go(page, "#/people");
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz failed");
    mock.failNext = "save_person";
    await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])");
    check("unsaved: after a failed save it is still dirty", (await unloadPrevented()) === true);
    await page.click("#panel-close");
    check("unsaved: after a failed save Close still asks", kitQ(await cfInfo(page)));
    await no(page);
    await page.click("#panel-save");
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await tap("#tab-rights"); await page.waitForTimeout(150);
    check("unsaved: after a save a tab goes at once", (await confirms()) === 0 && (await hash()) === "#/rights");
    await page.click("#panel-close"); await page.waitForSelector("#person-panel", { state: "detached" });
    // a device name being typed
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    const row = (id) => `#devices tr[data-id="${id}"]`;
    await page.click(row(12) + " .dev-name");
    await page.waitForSelector(row(12) + " input.dev-input");
    check("unsaved: a device name opened, nothing typed: not dirty", (await unloadPrevented()) === false);
    await page.fill(row(12) + " input.dev-input", "Zz desk");
    check("unsaved: a device name typed: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.evaluate(() => { const a = document.querySelector("#tab-people"); a.click(); a.click(); });
    check("unsaved: a device name typed: a tab asks once", kitQ(await cfInfo(page)));
    await no(page);
    check("unsaved: Stay keeps the device name being typed, and its focus", (await page.inputValue(row(12) + " input.dev-input")) === "Zz desk" && (await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("dev-input"))) && (await hash()) === "#/devices");
    await tap("header.kit-head [data-part=lock]");
    check("unsaved: a device name typed: Lock asks once", kitQ(await cfInfo(page)));
    await no(page);
    const renames = callsOf("device_rename").length;
    await tap("#tab-people"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/people"); await page.waitForTimeout(150);
    check("unsaved: Leave drops the device name, sends nothing", callsOf("device_rename").length === renames && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Back with a device name typed
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    await page.click(row(12) + " .dev-name"); await page.fill(row(12) + " input.dev-input", "Zz desk"); await page.waitForTimeout(50);
    await page.goBack().catch(() => {});
    check("unsaved: a device name typed: Back asks once", kitQ(await cfInfo(page)));
    await yes(page);
    await page.waitForFunction(() => location.hash === "#/people"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back drops the device name and goes back", callsOf("device_rename").length === renames && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // Leave on Lock with the person form typed: locked, nothing saved
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz typed");
    const s2 = callsOf("save_person").length;
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    check("unsaved: Leave on Lock locks and saves nothing", callsOf("save_person").length === s2 && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A person made without a passcode (a former seller, slice 5.3a): the card and the panel say so, and switching them
  // on is refused until a passcode is issued.
  await run("no passcode", async () => {
    for (const lang of ["en", "ru"]) {
      const ru = lang === "ru";
      mock.reset();
      const gary = person("Zz Gone Gary");
      gary.passcode = "none"; gary.passcode_set_at = null;
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, lang });
      await page.click("#people-off summary");
      const card = await page.textContent('#people-off .person:has(.person-name:text-is("Zz Gone Gary"))');
      check(lang + " no passcode: the card says so", card.includes(ru ? "Нет кода" : "No passcode") && !card.includes(ru ? "Код задан ранее" : "Passcode set earlier"), card);
      check(lang + " no passcode: the other cards are as before", (await page.textContent('#people-off .person:has(.person-name:text-is("Claude QA"))')).includes(ru ? "Код задан ранее" : "Passcode set earlier"));
      await openCard(page, "Zz Gone Gary");
      const st = await page.textContent("#pass-state");
      check(lang + " no passcode: the panel says one is issued before switching on, offers New passcode, no Show",
        st === (ru ? "У этого человека нет кода. Выдайте код, прежде чем включать его." : "This person has no passcode. Issue one before switching them on.") && !!(await page.$("#pass-new")) && !(await page.$("#pass-show")), st);
      await page.click("#panel-switch");
      await yes(page);
      await page.waitForFunction(() => document.querySelector("#toast.show.err"));
      const t = await page.textContent("#toast");
      check(lang + " no passcode: switching on is refused with the sentence, and they stay off", t === (ru ? "Сначала выдайте код." : "Issue a passcode first.") && !person("Zz Gone Gary").active && !!(await page.$("#person-panel")), t);
      check(lang + " no passcode: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // Open tasks on switch-off: the counts are asked first; with tasks the question also asks who takes them.
  await run("hand-over", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    const id = (n) => person(n).person_id;
    const pick = () => page.evaluate(() => {
      const d = document.querySelector(".kit-confirm"), sel = d.querySelector("select.kit-choice-sel"), note = d.querySelector(".kit-confirm-note");
      return { label: sel ? sel.closest("label").querySelector(".kit-choice-lbl").textContent : null, value: sel ? sel.value : null, opts: sel ? [...sel.options].map((o) => o.textContent) : null,
        okOff: d.querySelector("[data-kit-ok]").disabled, focusSel: document.activeElement === sel, note: note && !note.hidden ? note.textContent : "" };
    });
    const choose = async (v) => { await page.selectOption(CF + " .kit-choice-sel", v); await page.waitForTimeout(80); };
    const gone = () => page.waitForSelector("#person-panel", { state: "detached" });
    const OFF = "They are signed out at once and cannot sign in.";
    // a card in the folded "Switched off" list: unfolded first when a redraw has folded it again
    const openOff = async (pg, n) => { if (!(await pg.evaluate(() => document.querySelector("#people-off").open))) await pg.click("#people-off summary"); await openCard(pg, n); };

    // tasks: the pick list, required
    await openCard(page, "Zz Rita Rep");
    await page.click("#panel-switch");
    let i = await cfInfo(page), k = await pick();
    check("hand-over: a person with open tasks gets the same question with a pick list", i.title === "Switch Zz Rita Rep off?" && i.text.includes(OFF) && i.ok === "Switch off" && i.danger && k.label === "Who takes their open tasks?", { i, k });
    check("hand-over: the list offers the active people with a Tasks right, in the page's order, then Leave unassigned; not the person, not people without the right, not switched-off ones",
      JSON.stringify(k.opts) === JSON.stringify(["Choose…", "Zz Tessa Boss", "Zz Lena Lead", "Zz Nina New", "Leave unassigned"]), k.opts);
    check("hand-over: nothing is chosen, the button is disabled, focus is on the list", k.value === "" && k.okOff && k.focusSel, k);
    check("hand-over: the changes before a choice: access, the open tasks in her name, the helper tasks", rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (5)", "", "Zz Rita Rep"], ["Helper on 2 tasks", "", "removed"]]), i.rows);
    await page.waitForTimeout(350);
    await page.evaluate(() => document.querySelector(".kit-confirm [data-kit-ok]").click());
    check("hand-over: without a choice nothing is sent", !!(await page.$(CF)) && callsOf("switch_off").length === 0 && person("Zz Rita Rep").active);
    // a taker who cannot see some of them
    await choose(id("Zz Lena Lead"));
    i = await cfInfo(page); k = await pick();
    check("hand-over: a choice enables the button and names the taker in the changes", !k.okOff && rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (5)", "Zz Rita Rep", "Zz Lena Lead"], ["Helper on 2 tasks", "", "removed"]]), i.rows);
    check("hand-over: the counts are asked again with the taker, and what she cannot see is said quietly", k.note === "Zz Lena Lead cannot see 2 of them; those are left unassigned."
      && callsOf("tasks_of").slice(-1)[0].take_id === id("Zz Lena Lead") && callsOf("tasks_of").slice(-1)[0].person_id === id("Zz Rita Rep"), { k, c: callsOf("tasks_of") });
    await choose(id("Zz Tessa Boss"));
    k = await pick();
    check("hand-over: a taker who sees them all gets no such line", k.note === "" && callsOf("tasks_of").slice(-1)[0].take_id === id("Zz Tessa Boss"), k);
    const n1 = callsOf("tasks_of").length;
    await choose("none");
    i = await cfInfo(page); k = await pick();
    check("hand-over: Leave unassigned asks nothing more and shows 'unassigned'", k.note === "" && !k.okOff && callsOf("tasks_of").length === n1 && rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (5)", "Zz Rita Rep", "unassigned"], ["Helper on 2 tasks", "", "removed"]]), i.rows);
    await no(page);
    check("hand-over: Cancel after a choice changes nothing", callsOf("switch_off").length === 0 && person("Zz Rita Rep").active && mock.tasks.filter((t) => t.owner === "Zz Rita Rep").length === 7 && !!(await page.$("#person-panel")));
    // the taker path: what is sent, what is said
    await page.click("#panel-switch"); await cfInfo(page);
    await choose(id("Zz Lena Lead"));
    await yes(page); await gone();
    let c = callsOf("switch_off");
    check("hand-over: the switch-off is sent once, with the person and the taker", c.length === 1 && c[0].person_id === id("Zz Rita Rep") && c[0].take_id === id("Zz Lena Lead") && !person("Zz Rita Rep").active, c);
    check("hand-over: the toast counts what moved and what was left", (await toastText(page)) === "Zz Rita Rep is switched off. 3 tasks moved to Zz Lena Lead, 2 left unassigned.", await toastText(page));
    check("hand-over: she is in the switched-off list", !(await names(page, "#people-on")).includes("Zz Rita Rep") && (await page.textContent("#people-off summary")) === "Switched off (3)");
    // one task: singular, and the taker list no longer offers the person just switched off
    await openCard(page, "Zz Lena Lead");
    await page.click("#panel-switch");
    i = await cfInfo(page); k = await pick();
    check("hand-over: one helper task is singular; a switched-off person is not offered", JSON.stringify(k.opts) === JSON.stringify(["Choose…", "Zz Tessa Boss", "Zz Nina New", "Leave unassigned"])
      && rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (4)", "", "Zz Lena Lead"]]), { i: i.rows, k });
    await no(page);
    await page.click("#panel-close"); await gone();
    // the unassigned path
    mock.reset(); await login(page); await loaded(page);
    await openCard(page, "Zz Rita Rep");
    await page.click("#panel-switch"); await cfInfo(page);
    await choose("none");
    await yes(page); await gone();
    c = callsOf("switch_off");
    check("hand-over: Leave unassigned sends no taker", c.length === 1 && c[0].person_id === id("Zz Rita Rep") && !("take_id" in c[0]) && mock.tasks.filter((t) => t.owner === "Zz Rita Rep" && t.status === "open" && !t.archived).length === 0, c);
    check("hand-over: the toast says how many are left unassigned", (await toastText(page)) === "Zz Rita Rep is switched off. 5 tasks left unassigned.", await toastText(page));
    // one task moved: singular
    await openCard(page, "Zz Lena Lead");
    await page.click("#panel-switch");
    i = await cfInfo(page);
    check("hand-over: the list says what is hers now: one open task, one helper task", rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (1)", "", "Zz Lena Lead"], ["Helper on 1 task", "", "removed"]]), i.rows);
    await choose(id("Zz Nina New"));
    await yes(page); await gone();
    check("hand-over: one task moved is singular", (await toastText(page)) === "Zz Lena Lead is switched off. 1 task moved to Zz Nina New.", await toastText(page));
    // helper only: no pick list
    await openCard(page, "Zz Peter Peek");
    await page.click("#panel-switch");
    i = await cfInfo(page);
    check("hand-over: a person who only helps gets no pick list, and the list says the helper is removed", !(await page.$(CF + " select")) && i.focus && rowsAre(i, [["Access", "switched on", "switched off"], ["Helper on 1 task", "", "removed"]]), i);
    await yes(page); await gone();
    c = callsOf("switch_off");
    check("hand-over: ... sent with no taker; the plain toast", c.length === 3 && !("take_id" in c[2]) && (await toastText(page)) === "Zz Peter Peek is switched off." && mock.tasks.every((t) => t.helper !== "Zz Peter Peek"), c);
    check("hand-over: every switch-off went through switch_off, none through save_person", !callsOf("save_person").some((x) => x.person && "active" in x.person));

    // the error paths: the counts cannot be read; the switch-off is refused
    mock.reset(); await login(page); await loaded(page);
    await openCard(page, "Zz Rita Rep");
    mock.failNext = "tasks_of";
    await page.click("#panel-switch");
    await page.waitForFunction(() => document.querySelector("#toast.show.err"));
    check("hand-over: when the counts cannot be read the error is shown and nothing is asked or switched", !(await page.$(CF)) && (await toastText(page)) === "Something went wrong on the server." && callsOf("switch_off").length === 0 && person("Zz Rita Rep").active && !!(await page.$("#person-panel")));
    await page.click("#panel-switch"); await cfInfo(page);
    await choose(id("Zz Lena Lead"));
    person("Zz Lena Lead").active = false;            // switched off by someone else meanwhile
    await yes(page);
    await page.waitForFunction(() => /cannot take tasks/.test(document.querySelector("#toast").textContent));
    check("hand-over: a refusal is shown as said, and the person stays on, panel open", (await toastText(page)) === "That person is switched off and cannot take tasks. Choose someone else." && person("Zz Rita Rep").active
      && mock.tasks.filter((t) => t.owner === "Zz Rita Rep").length === 7 && !!(await page.$("#person-panel")) && (await page.textContent("#panel-switch")) === "Switch off");
    person("Zz Lena Lead").active = true;
    await page.click("#panel-switch"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    mock.failNext = "tasks_of";
    await choose(id("Zz Lena Lead"));
    k = await pick();
    check("hand-over: when the taker's count cannot be read the line is simply not shown, and the choice stands", k.note === "" && !k.okOff && k.value === id("Zz Lena Lead"), k);
    await no(page);
    await page.click("#panel-close"); await gone();

    // a person who is already off, with tasks still in his name
    await page.click("#people-off summary");
    await openCard(page, "Zz Gone Gary");
    await page.waitForSelector("#panel-handover");
    check("already off: his panel asks for the counts and offers a quiet button beside Switch on", (await page.textContent("#panel-handover")) === "Hand over open tasks" && (await page.getAttribute("#panel-handover", "class")) === "btn quiet"
      && (await page.textContent("#panel-switch")) === "Switch on" && callsOf("tasks_of").slice(-1)[0].person_id === id("Zz Gone Gary"));
    const hb = await page.evaluate(() => { const r = document.querySelector("#panel-handover").getBoundingClientRect(); return r.height; });
    check("already off: the button is at least 44 px high", hb >= 43.5, hb);
    await page.click("#panel-handover");
    i = await cfInfo(page); k = await pick();
    check("already off: the same pick-list question under its own title, not a danger button, no Access row", i.title === "Hand over Zz Gone Gary's open tasks?" && i.ok === "Hand over" && i.primary && !i.danger && k.okOff && k.label === "Who takes their open tasks?"
      && rowsAre(i, [["Open tasks (2)", "", "Zz Gone Gary"], ["Helper on 1 task", "", "removed"]]), { i, k });
    await choose(id("Zz Nina New"));
    const s0 = callsOf("switch_off").length;
    await yes(page); await gone();
    c = callsOf("switch_off");
    check("already off: it calls switch_off with the taker; he stays off; the toast says what moved", c.length === s0 + 1 && c[c.length - 1].person_id === id("Zz Gone Gary") && c[c.length - 1].take_id === id("Zz Nina New") && !person("Zz Gone Gary").active
      && (await toastText(page)) === "2 tasks moved to Zz Nina New." && mock.tasks.filter((t) => t.owner === "Zz Nina New").length === 2, { c, t: await toastText(page) });
    await page.waitForTimeout(150);
    await openOff(page, "Zz Gone Gary");
    await page.waitForTimeout(150);
    check("already off: with nothing left in his name the button is gone", !(await page.$("#panel-handover")) && !!(await page.$("#panel-switch")));
    await page.click("#panel-close"); await gone();
    await openOff(page, "Claude QA");
    await page.waitForTimeout(150);
    check("already off: no button for a person with no tasks", !(await page.$("#panel-handover")));
    await page.click("#panel-close"); await gone();
    // the question failing: no button, no error
    mock.reset(); await login(page); await loaded(page);
    mock.failNext = "tasks_of";
    await page.click("#people-off summary");
    await openCard(page, "Zz Gone Gary");
    await page.waitForTimeout(200);
    check("already off: when the counts cannot be read there is no button and no error", !(await page.$("#panel-handover")) && !(await page.$("#toast.show")) && callsOf("tasks_of").length === 1);
    await page.click("#panel-close"); await gone();
    // an active person's panel does not ask
    const t0 = callsOf("tasks_of").length;
    await openCard(page, "Zz Nina New"); await page.waitForTimeout(100);
    check("already off: an active person's panel asks nothing and has no such button", callsOf("tasks_of").length === t0 && !(await page.$("#panel-handover")));
    await page.click("#panel-close"); await gone();

    // nothing moved: "0 tasks moved to" is never said, only the rest
    mock.reset(); await login(page); await loaded(page);
    for (const t of mock.tasks) if (t.owner === "Zz Gone Gary") t.ribbon = "backoffice";      // Zz Nina New sees the shop floor only
    await openOff(page, "Zz Gone Gary"); await page.waitForSelector("#panel-handover");
    await page.click("#panel-handover"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    await yes(page); await gone();
    check("already off: a taker who gets none of them: no '0 tasks moved', only what was left", (await toastText(page)) === "2 tasks left unassigned." && callsOf("switch_off").slice(-1)[0].take_id === id("Zz Nina New"), await toastText(page));
    // nothing at all happened (the tasks were closed meanwhile): the toast is never empty
    mock.reset(); await login(page); await loaded(page);
    await openOff(page, "Zz Gone Gary"); await page.waitForSelector("#panel-handover");
    await page.click("#panel-handover"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    for (const t of mock.tasks) { if (t.owner === "Zz Gone Gary") t.status = "done"; if (t.helper === "Zz Gone Gary") t.helper = null; }
    await yes(page); await gone();
    check("already off: nothing moved, left or cleared: the toast says there are no open tasks left", (await toastText(page)) === "Zz Gone Gary has no open tasks left.", await toastText(page));

    // the two buttons are disabled from the click until the whole flow has ended
    mock.reset(); await login(page); await loaded(page);
    await openOff(page, "Zz Gone Gary"); await page.waitForSelector("#panel-handover");
    const offs = () => page.evaluate(() => ["#panel-switch", "#panel-handover"].map((q) => { const b = document.querySelector(q); return b ? b.disabled : null; }).join());
    const tap2 = (q) => page.evaluate((q) => document.querySelector(q).click(), q);
    const n = callsOf("tasks_of").length;
    mock.delay.tasks_of = 300;
    await page.click("#panel-handover");
    const w1 = await offs();
    await tap2("#panel-handover"); await tap2("#panel-switch");
    await cfInfo(page);
    check("busy: both buttons are disabled while the counts are read, and a second tap starts nothing", w1 === "true,true" && callsOf("tasks_of").length === n + 1 && (await page.$$(CF)).length === 1, { w1, n: callsOf("tasks_of").length - n });
    check("busy: still disabled while the question is open", (await offs()) === "true,true");
    await no(page);
    check("busy: Cancel enables both again, focus back on the button that was pressed", (await offs()) === "false,false" && (await page.evaluate(() => document.activeElement.id)) === "panel-handover", { o: await offs(), a: await page.evaluate(() => document.activeElement.id) });
    mock.delay.tasks_of = 0;
    await page.click("#panel-handover"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    mock.delay.switch_off = 300; mock.failNext = "switch_off";
    await yes(page);
    const w2 = await offs();
    await tap2("#panel-handover");
    await page.waitForFunction(() => document.querySelector("#toast.show.err"));
    check("busy: disabled while switch_off is on its way; an error enables both again, nothing was sent twice", w2 === "true,true" && (await offs()) === "false,false" && callsOf("switch_off").length === 1 && !!(await page.$("#person-panel")), { w2, o: await offs(), c: callsOf("switch_off").length });
    mock.delay.switch_off = 0;
    await page.click("#panel-switch"); await cfInfo(page);
    const w3 = await offs();
    await no(page);
    check("busy: Switch on locks both the same way, and Cancel enables them", w3 === "true,true" && (await offs()) === "false,false" && !person("Zz Gone Gary").active, { w3, o: await offs() });
    mock.delay.tasks_of = 300;
    await page.click("#panel-close"); await gone();
    await openCard(page, "Zz Nina New");
    await page.click("#panel-switch");
    const w4 = await page.evaluate(() => document.querySelector("#panel-switch").disabled);
    await cfInfo(page); await no(page);
    check("busy: Switch off is disabled from the click, enabled after Cancel", w4 === true && (await page.evaluate(() => document.querySelector("#panel-switch").disabled)) === false && person("Zz Nina New").active, w4);
    mock.delay.tasks_of = 0;
    check("hand-over: no script errors", errors.length === 0, errors);
    await ctx.close();

    // Russian: the words and the plural forms (1, 2-4, 5+)
    const r = await setup(browser, { width: 390, height: 844 }, { lang: "ru", touch: true });
    const rp = r.page;
    const ruChoose = async (v) => { await rp.selectOption(CF + " .kit-choice-sel", v); await rp.waitForTimeout(80); };
    const ruGone = () => rp.waitForSelector("#person-panel", { state: "detached" });
    const ruPick = () => rp.evaluate(() => { const d = document.querySelector(".kit-confirm"), sel = d.querySelector("select"), note = d.querySelector(".kit-confirm-note");
      return { label: d.querySelector(".kit-choice-lbl").textContent, opts: [...sel.options].map((o) => o.textContent), note: note.hidden ? "" : note.textContent, h: sel.getBoundingClientRect().height }; });
    await openCard(rp, "Zz Rita Rep");
    await rp.tap("#panel-switch");
    i = await cfInfo(rp); k = await ruPick();
    check("ru: the question, the pick list and its entries", i.title === "Отключить: Zz Rita Rep?" && k.label === "Кому передать открытые задачи?" && k.h >= 43.5
      && JSON.stringify(k.opts) === JSON.stringify(["Выберите…", "Zz Tessa Boss", "Zz Lena Lead", "Zz Nina New", "Оставить без ответственного"]), { i, k });
    check("ru: the changes", rowsAre(i, [["Доступ", "включён", "отключён"], ["Открытые задачи (5)", "", "Zz Rita Rep"], ["Помощник в 2 задачах", "", "снят"]]), i.rows);
    check("ru: the box fits the phone", await noHScroll(rp));
    await ruChoose(id("Zz Lena Lead"));
    k = await ruPick(); i = await cfInfo(rp);
    check("ru: the quiet line and the taker row", k.note === "Zz Lena Lead не видит 2 из них: такие останутся без ответственного." && i.rows[1].join("|") === "Открытые задачи (5)|Zz Rita Rep|Zz Lena Lead", { k, rows: i.rows });
    await ruChoose("none");
    i = await cfInfo(rp);
    check("ru: unassigned in the changes", i.rows[1][2] === "без ответственного", i.rows);
    await ruChoose(id("Zz Lena Lead"));
    await yes(rp); await ruGone();
    check("ru: toast, 3 moved (2-4 form) and 2 left", (await toastText(rp)) === "Zz Rita Rep: отключён. 3 задачи переданы: Zz Lena Lead, 2 остались без ответственного.", await toastText(rp));
    await openCard(rp, "Zz Lena Lead");
    await rp.tap("#panel-switch");
    i = await cfInfo(rp);
    check("ru: 4 open tasks, no helper row", rowsAre(i, [["Доступ", "включён", "отключён"], ["Открытые задачи (4)", "", "Zz Lena Lead"]]), i.rows);
    await no(rp); await rp.tap("#panel-close"); await ruGone();
    mock.reset(); await login(rp); await loaded(rp);
    await openCard(rp, "Zz Rita Rep"); await rp.tap("#panel-switch"); await cfInfo(rp);
    await ruChoose(id("Zz Tessa Boss"));
    await yes(rp); await ruGone();
    check("ru: toast, 5 moved (5+ form)", (await toastText(rp)) === "Zz Rita Rep: отключён. 5 задач передано: Zz Tessa Boss.", await toastText(rp));
    await openCard(rp, "Zz Lena Lead"); await rp.tap("#panel-switch");
    i = await cfInfo(rp);
    check("ru: one helper task (the 1 form)", i.rows[2] && i.rows[2].join("|") === "Помощник в 1 задаче||снят", i.rows);
    await ruChoose(id("Zz Nina New"));
    await yes(rp); await ruGone();
    check("ru: toast, 1 moved (the 1 form)", (await toastText(rp)) === "Zz Lena Lead: отключён. 1 задача передана: Zz Nina New.", await toastText(rp));
    mock.reset(); await login(rp); await loaded(rp);
    await openCard(rp, "Zz Rita Rep"); await rp.tap("#panel-switch"); await cfInfo(rp);
    await ruChoose("none");
    await yes(rp); await ruGone();
    check("ru: toast, 5 left unassigned", (await toastText(rp)) === "Zz Rita Rep: отключён. 5 задач осталось без ответственного.", await toastText(rp));
    await rp.tap("#people-off summary");
    await openCard(rp, "Zz Gone Gary");
    await rp.waitForSelector("#panel-handover");
    check("ru: the hand-over button", (await rp.textContent("#panel-handover")) === "Передать открытые задачи");
    await rp.tap("#panel-handover");
    i = await cfInfo(rp);
    check("ru: the hand-over question", i.title === "Передать открытые задачи: Zz Gone Gary?" && i.ok === "Передать" && i.text.includes("Человек отключён, а эти задачи всё ещё числятся за ним."), i);
    await ruChoose("none");
    await yes(rp); await ruGone();
    check("ru: toast, 2 left (2-4 form), no first sentence for a person already off", (await toastText(rp)) === "2 задачи остались без ответственного.", await toastText(rp));
    mock.reset(); await login(rp); await loaded(rp);
    await rp.tap("#people-off summary");
    await openCard(rp, "Zz Gone Gary"); await rp.waitForSelector("#panel-handover");
    await rp.tap("#panel-handover"); await cfInfo(rp);
    await ruChoose(id("Zz Nina New"));
    for (const t of mock.tasks) { if (t.owner === "Zz Gone Gary") t.status = "done"; if (t.helper === "Zz Gone Gary") t.helper = null; }
    await yes(rp); await ruGone();
    check("ru: toast when nothing was left to hand over", (await toastText(rp)) === "Zz Gone Gary: открытых задач не осталось.", await toastText(rp));
    check("ru: no script errors", r.errors.length === 0, r.errors);
    await r.ctx.close();
  });

  // Sells (wave 5 slice 5.3b): a tick in the person panel, in the look of a right, saved with the form and logged.
  await run("sells", async () => {
    for (const lang of ["en", "ru"]) {
      const ru = lang === "ru";
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang });
      await openCard(page, "Zz Rita Rep");
      const tick = async () => page.evaluate(() => { const b = document.querySelector("#p-sells"), r = b.getBoundingClientRect(), cs = getComputedStyle(b);
        return { pressed: b.getAttribute("aria-pressed"), tag: b.querySelector(".tag").textContent, name: b.querySelector(".row-name").textContent, h: r.height, radius: cs.borderRadius, shadow: cs.boxShadow, inForm: !!b.closest("#person-form") }; });
      let t = await tick();
      check(lang + " sells: a tick in the panel's form, on for a seller, in the look of a right (44 px, square, no shadow)",
        t.inForm && t.pressed === "true" && t.tag === (ru ? "Вкл" : "On") && t.name === (ru ? "Продаёт" : "Sells") && t.h >= 44 && /^0px/.test(t.radius) && t.shadow === "none", t);
      await page.click("#panel-close");
      await openCard(page, "Zz Nina New");
      t = await tick();
      check(lang + " sells: off for a person who does not sell; Save waits", t.pressed === "false" && t.tag === (ru ? "Выкл" : "Off") && await page.isDisabled("#panel-save"), t);
      await page.click("#p-sells");
      t = await tick();
      check(lang + " sells: a tap ticks it and enables Save, nothing sent yet", t.pressed === "true" && t.tag === (ru ? "Вкл" : "On") && await page.isEnabled("#panel-save") && !callsOf("save_person").length, t);
      await page.click("#panel-save");
      await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show") && !document.querySelector("#toast").classList.contains("err"));
      const sent = callsOf("save_person").slice(-1)[0].person;
      check(lang + " sells: saved as sells with the form", sent.sells === true && sent.person_id === person("Zz Nina New").person_id && person("Zz Nina New").sells === true && (await tick()).pressed === "true" && await page.isDisabled("#panel-save"), sent);
      // a label another seller has: the database's refusal, in the panel, in the page's language
      await page.fill("#p-rep", "zz rita r.");
      await page.click("#panel-save");
      await page.waitForSelector("#panel-err:not([hidden])");
      check(lang + " sells: another seller's sales rep name is refused, in words", (await page.textContent("#panel-err")) === (ru ? "Такое имя продавца уже есть у кого-то другого." : "Someone else already has that sales rep name.") && person("Zz Nina New").rep === null);
      await page.fill("#p-rep", "Shared (store)");
      await page.click("#panel-save");
      await page.waitForFunction((w) => document.querySelector("#panel-err").textContent === w, ru ? "Это имя магазина. Продавцу нужно своё имя." : "That sales rep name is the store's. A seller needs a name of their own.");
      // untick, then the label goes through (not selling: the name is the person's own business)
      await page.click("#p-sells");
      await page.click("#panel-save");
      await page.waitForFunction(() => !document.querySelector("#panel-save").textContent.includes("…") && document.querySelector("#panel-err").hidden);
      check(lang + " sells: unticked, saved", person("Zz Nina New").sells === false && person("Zz Nina New").rep === "Shared (store)", person("Zz Nina New"));
      await page.click("#panel-close");
      // the history says it
      await go(page, "#/rights"); await page.waitForSelector("#history .h-line");
      const lines = await page.$$eval('#history .h-line[data-action="profile"] .h-what', (ns) => ns.map((n) => n.textContent));
      check(lang + " sells: the history lines read sensibly", lines.includes(ru ? "Продаёт: вкл" : "Sells: on") && lines.includes(ru ? "Продаёт: выкл" : "Sells: off"), lines);
      // a new person who sells
      await go(page, "#/people"); await page.waitForSelector("#add-person");
      await page.click("#add-person"); await page.waitForSelector("#p-sells");
      check(lang + " sells: the add form has the tick, off", (await tick()).pressed === "false");
      await page.fill("#p-name", "Zz Sam Seller"); await page.click("#p-sells");
      await page.click("#panel-save");
      await page.waitForSelector("#code-dialog");
      check(lang + " sells: added as a seller", callsOf("save_person").slice(-1)[0].person.sells === true && person("Zz Sam Seller").sells === true);
      await page.click("#code-ok");
      check(lang + " sells: no script errors", errors.length === 0, errors);
      await shot(page, "a20-sells-" + lang);
      await ctx.close();
    }
  });

  await browser.close();
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
