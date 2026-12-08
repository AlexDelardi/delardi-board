// Checks for the task tracker's page against qa/mock.js, a stand-in for tasks-api.
// Run from tasks/src after a build:  python3 build.py && node qa/test.js
const { chromium } = require("playwright");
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
      return r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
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

(async () => {
  const browser = await chromium.launch();
  const run = async (name, fn) => {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, e.message.split("\n")[0]); }
  };

  await run("gate", async () => {
    const out = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("gate: nothing behind a missing session, and the page hands over to the home page's sign-in", (await out.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(out.page)).join() === "tasks");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await out.page.$("#gate")) && !(await out.page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await out.ctx.close();
    const none = await setup(browser, { width: 1024, height: 768 }, { pass: "none", login: false });
    await login(none.page, "none");
    await none.page.waitForFunction(() => (window.__gates || []).length > 0);
    check("gate: a login with no ribbon is sent to the home page, which tells it", (await none.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(none.page)).join() === "tasks");
    await none.ctx.close();
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    check("gate: the tracker opens on My tasks", (await page.textContent("h1.title")) === "My tasks" && (await page.getAttribute("#tab-my", "aria-current")) === "page");
    check("gate: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("gate: 1024 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("gate: the header names the tool (full name at 1024 px) and the person", (await barTitle(page)) === "Task Manager" && (await page.textContent("header.kit-head [data-part=person]")) === "Zz Tessa Boss");
    check("gate: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    check("gate: the tab title and the nav are the full name", await page.title() === "Delardi Task Manager" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Task Manager");
    await openMenu(page);
    check("gate: the menu lists the registry's tools, Tasks as the current one", await page.evaluate(() => { const c = document.querySelector("#kit-menu [data-part=tools] [aria-current=page]"); return !!c && c.textContent === "Tasks" && [...document.querySelectorAll("#kit-menu [data-part=tools] li")].map((l) => l.textContent.trim()).join() === "Registry,Inventory,CRM,Catalogue,Tasks,Performance,Access"; }));
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    const tabsNow = () => page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.getAttribute("href")).join());
    check("gate: the menu's sections are the tabs, My tasks current", /^My tasks( \(\d+\))?=#\/my\*,Team=#\/team,Done=#\/done(,Inbox( \(\d+\))?=#\/inbox)?$/.test(await secs()) &&
      (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.getAttribute("href")).join())) === (await tabsNow()), await secs() + " / " + await tabsNow());
    await page.click("#kit-menu [data-part=sections] a[href='#/team']");
    await page.waitForFunction(() => location.hash === "#/team");
    await openMenu(page);
    check("gate: a section chosen in the menu is shown, and marked next time", /Team=#\/team\*/.test(await secs()) && (await page.getAttribute("#tab-team", "aria-current")) === "page", await secs());
    await closeMenu(page);
    await page.evaluate(() => { location.hash = "#/my"; });
    await page.waitForFunction(() => (document.querySelector("h1.title") || {}).textContent === "My tasks");
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("gate: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(150);
    check("gate: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("gate: the short name on a phone (390 px)", (await barTitle(page)) === "Tasks");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`gate: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(150);
    await page.evaluate(() => setLang("ru"));
    check("gate: Russian, Менеджер задач in the bar and the tab", (await barTitle(page)) === "Менеджер задач" && await page.title() === "Delardi Менеджер задач", await page.title());
    await page.evaluate(() => setLang("en"));
    await openMenu(page);
    await page.evaluate(() => lockDown());
    check("gate: lock closes the menu and takes it out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    check("gate: no requests leave for anywhere but the API", foreign.length === 0, foreign);
    check("gate: no script errors", errors.length === 0, errors);
    await shot(page, "t01-my-desktop");
    await ctx.close();
  });

  await run("my tasks", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    const groups = await page.$$eval("ul.tasks[data-group]", (us) => us.map((u) => [u.getAttribute("data-group"), u.children.length]));
    check("my: tasks fall into overdue, today, this week, later and no date", JSON.stringify(groups) === JSON.stringify([["overdue", 1], ["today", 1], ["week", 2], ["later", 1], ["none", 1]]), groups);
    check("my: a task I help with is mine too, and names its owner", (await titles(page, "ul[data-group=week]")).includes("Collect the repaired bracelet")
      && (await page.textContent("ul[data-group=week] .task:has-text('Collect the repaired') .who")) === "Zz Lena Lead + Zz Rita Rep");
    check("my: done tasks and other people's are not listed", !(await titles(page, "#screen-my")).some((t) => /Old finished|Count the showcase|VIP evening/.test(t)));
    check("my: the tab counts my open tasks", (await page.textContent("#tab-my .count")) === "6");
    const row = "ul[data-group=overdue] .task";
    const meta = await page.textContent(row + " .task-meta");
    check("my: an overdue task shows its scope, priority, due day, checklist progress, comments and client", /CRM/.test(meta) && /High/.test(meta) && /due/.test(meta) && /1 of 2/.test(meta) && /1 comment/.test(meta) && /Zz Amira Stone/.test(meta), meta);
    const paint = await page.evaluate(() => { const c = (n) => getComputedStyle(n); const row = document.querySelector("ul[data-group=today] .task"), late = document.querySelector("ul[data-group=overdue] .task");
      return { page: c(document.body).backgroundColor, card: c(row).backgroundColor, edge: c(row).borderLeftColor, late: c(late).borderLeftColor, gap: parseFloat(c(row.parentElement).rowGap) }; });
    check("my: tasks are white cards on a tinted page, set apart from each other", paint.page === "rgb(238, 241, 247)" && paint.card === "rgb(255, 255, 255)" && paint.gap >= 8, paint);
    check("my: a late task's edge is the alert colour, an ordinary one's is not", paint.late === "rgb(140, 47, 47)" && paint.edge !== paint.late, paint);
    check("my: an overdue date is marked late", await page.$eval(row + " .due", (n) => n.classList.contains("late")));
    check("my: today's task reads 'due today'", /due today/.test(await page.textContent("ul[data-group=today] .task-meta")));
    check("my: a floor-only login has no ribbon switch and no inbox", !(await page.$("#ribbon-switch")) && !(await page.$("#tab-inbox")));
    // done from the row
    await page.click(row + " .quick");
    await page.waitForFunction(() => !document.querySelector("ul[data-group=overdue]"));
    check("my: Mark done takes the task off the list and says so", (await toastText(page)) === "Done." && (await page.textContent("#tab-my .count")) === "5");
    check("my: one request, the status alone", JSON.stringify(callsOf("save")[0].task) === JSON.stringify({ task_id: mock.tasks[0].task_id, status: "done" }), callsOf("save")[0]);
    await go(page, "#/done");
    check("done: the finished task is there, newest first, struck through", (await titles(page, "#screen-done"))[0] === "Call back about the ring size" && await page.$eval("#screen-done .task", (n) => n.classList.contains("is-done")));
    await page.click("#screen-done .task .quick");
    await page.waitForFunction(() => document.querySelectorAll("#screen-done .task").length === 1);
    check("done: Reopen puts it back", (await toastText(page)) === "Reopened." && mock.tasks[0].status === "todo");
    check("my tasks: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("new task", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    await page.click("#new-task");
    await page.waitForSelector("#task-form");
    check("new: the panel opens on an empty form, mine by default", (await page.inputValue("#t-title")) === "" && (await page.inputValue("#t-owner")) === "Zz Rita Rep");
    check("new: the scopes are the floor's five", JSON.stringify(await page.$$eval("#t-scope option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Operations", "CRM", "Brand", "Aftersales", "Sales"]));
    check("new: without the manage right the owner list is me alone", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["Zz Rita Rep"]));
    check("new: no sensitive box and no archive on the floor", !(await page.$("#t-sensitive")) && !(await page.$("#panel-archive")));
    await page.click("#panel-save");
    check("new: a task needs a title", (await page.textContent("#panel-err")) === "Give the task a title." && callsOf("save").length === 0);
    await page.fill("#t-title", "Wrap the anniversary gift");
    await page.selectOption("#t-scope", "5");
    await page.fill("#t-due", mock.day(1));
    await page.click("#t-priority [data-v=high]");
    await page.fill("#t-notes", "Gold ribbon");
    await page.fill("#t-step", "Find the box"); await page.keyboard.press("Enter");
    await page.fill("#t-step", "Write the card"); await page.click("#t-step-add");
    check("new: steps are added by Enter or the button, and the title typed so far is kept", (await page.$$eval(".steps .step", (s) => s.length)) === 2 && (await page.inputValue("#t-title")) === "Wrap the anniversary gift");
    await page.fill("#t-client-q", "stone");
    await page.waitForSelector("#t-found .found-pick");
    check("new: client search offers the matches", (await page.$$eval("#t-found .found-pick", (b) => b.length)) === 2);
    await page.click("#t-found .found-pick >> nth=0");
    check("new: a picked client becomes a chip linking to the CRM card", (await page.getAttribute(".chips .chip a", "href")) === "../crm/#ZZC-0001" && (await page.textContent(".chips .chip a")) === "Zz Amira Stone");
    await page.fill("#t-piece", "ZZ-REF-1");
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    const sent = callsOf("save")[0].task;
    check("new: one save carries the whole task", sent.title === "Wrap the anniversary gift" && sent.scope_id === 5 && sent.owner === "Zz Rita Rep" && sent.due_on === mock.day(1) && sent.priority === "high" && sent.status === "todo"
      && sent.notes === "Gold ribbon" && sent.piece_ref === "ZZ-REF-1" && JSON.stringify(sent.clients) === '["ZZC-0001"]' && sent.checklist.length === 2 && !("task_id" in sent) && !("sensitive" in sent), sent);
    check("new: the task is in my list, under this week", (await toastText(page)) === "Task added." && (await titles(page, "ul[data-group=week]")).includes("Wrap the anniversary gift"));
    // leaving a changed form asks first
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    await page.fill("#t-title", "Half written");
    await page.click("#panel-close");
    const li = await cfInfo(page);
    check("new: the question is the kit's unsaved question, Leave on a primary button, Stay focused", li.n === 1 && li.title === "Leave without saving?" &&
      li.text.includes("What you typed is not saved.") && li.ok === "Leave" && li.primary && !li.danger && li.cancel === "Stay" && li.focus && li.rows.length === 0, li);
    await no(page);
    check("new: closing a changed form asks, and 'Stay' keeps it", !!(await page.$("#task-form")) && (await page.inputValue("#t-title")) === "Half written");
    await page.keyboard.press("Escape"); await page.waitForSelector(CF); await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("new: 'Leave' closes it without saving", callsOf("save").length === 1);
    check("new task: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("edit", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    await page.click("ul[data-group=overdue] .task-open");
    await page.waitForSelector("#task-form");
    check("edit: the panel shows the task as it is", (await page.inputValue("#t-title")) === "Call back about the ring size" && (await page.inputValue("#t-scope")) === "2"
      && (await page.getAttribute("#t-priority [data-v=high]", "aria-pressed")) === "true" && (await page.getAttribute("#t-status [data-v=todo]", "aria-pressed")) === "true");
    check("edit: Save waits for a change", await page.isDisabled("#panel-save"));
    check("edit: comments and history are there", (await page.textContent(".comment-list .comment p")) === "She prefers a call after six" && !!(await page.$("#t-history")));
    // a tick goes at once
    await page.check(".steps .step >> nth=1 >> input");
    await page.waitForFunction(() => document.querySelectorAll(".steps .step.ticked").length === 2);
    check("edit: ticking a step is saved at once, by itself", callsOf("tick").length === 1 && callsOf("tick")[0].done === true && callsOf("save").length === 0 && await page.isDisabled("#panel-save"));
    // a comment goes at once
    await page.fill("#t-comment", "Called, no answer");
    await page.click("#t-comment-send");
    await page.waitForFunction(() => document.querySelectorAll(".comment-list .comment").length === 2);
    check("edit: a comment is added with its author", /Zz Rita Rep/.test(await page.textContent(".comment-list .comment >> nth=1")) && (await page.inputValue("#t-comment")) === "");
    // a change through Save
    await page.click("#t-status [data-v=waiting]");
    await page.fill("#t-helper", "Zz Nina New");
    check("edit: Save wakes on a change", !(await page.isDisabled("#panel-save")));
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    const sent = callsOf("save")[0].task;
    check("edit: the save names the task and carries the form", sent.task_id === mock.tasks[0].task_id && sent.status === "waiting" && sent.helper === "Zz Nina New" && (await toastText(page)) === "Saved.");
    check("edit: the row shows the new status, the tick and both comments", /Waiting/.test(await page.textContent("ul[data-group=overdue] .task-meta")) && /2 of 2/.test(await page.textContent("ul[data-group=overdue] .task-meta"))
      && /2 comments/.test(await page.textContent("ul[data-group=overdue] .task-meta")));
    // a refusal from the server is shown as said, and the form stays
    await go(page, "#/team");
    await page.click(".col[data-scope=operations] .task:has-text('Count the showcase') .task-open");
    await page.waitForSelector("#task-form");
    check("edit: someone else's task opens with its owner shown and me as the only other choice", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["Zz Lena Lead", "Zz Rita Rep"]));
    await page.selectOption("#t-owner", "Zz Rita Rep"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("edit: anyone may take a task for themselves", mock.tasks.find((t) => t.title === "Count the showcase stock").owner === "Zz Rita Rep");
    // piece link
    await go(page, "#/my");
    await page.click(".task:has-text('Send the watch quote') .task-open"); await page.waitForSelector("#task-form");
    check("edit: a piece reference links to the Catalogue", (await page.getAttribute("#t-piece-link", "href")) === "../catalogue/#/list?q=ZZ-REF-9");
    mock.failNext = "save";
    await page.fill("#t-notes", "x"); await page.click("#panel-save");
    await page.waitForFunction(() => { const e = document.querySelector("#panel-err"); return e && !e.hidden; });
    check("edit: a failed save says so and keeps the form", (await page.textContent("#panel-err")) === "Something went wrong on the server." && (await page.inputValue("#t-notes")) === "x" && !(await page.isDisabled("#panel-save")));
    check("edit: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("manager", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead" });
    await go(page, "#/team");
    check("team: one column per scope, in order, with counts", JSON.stringify(await page.$$eval(".col", (cs) => cs.map((c) => [c.getAttribute("data-scope"), c.querySelectorAll(".task").length])))
      === JSON.stringify([["operations", 2], ["crm", 1], ["brand", 1], ["aftersales", 2], ["sales", 2]]));
    check("team: the columns sit side by side on a desktop", await page.evaluate(() => { const c = [...document.querySelectorAll(".col")].map((x) => x.getBoundingClientRect()); return c.every((r, i) => i === 0 || (Math.abs(r.top - c[0].top) < 2 && r.left > c[i - 1].left)); }));
    check("team: done tasks are not on the board", !(await titles(page, "#cols")).includes("Old finished floor task"));
    await page.selectOption("#f-owner", "Zz Rita Rep");
    check("team: the owner filter includes tasks she helps with", (await titles(page, "#cols")).length === 6 && (await titles(page, "#cols")).includes("Collect the repaired bracelet"));
    await page.selectOption("#f-status", "waiting");
    check("team: the status filter narrows it", JSON.stringify(await titles(page, "#cols")) === JSON.stringify(["Collect the repaired bracelet"]));
    await page.selectOption("#f-status", "open"); await page.selectOption("#f-owner", ""); await page.selectOption("#f-pri", "high");
    check("team: the priority filter", (await titles(page, "#cols")).length === 2);
    await page.selectOption("#f-pri", "");
    await page.fill("#f-q", "showcase");
    check("team: search narrows as you type and keeps the cursor", JSON.stringify(await titles(page, "#cols")) === JSON.stringify(["Count the showcase stock"]) && await page.evaluate(() => document.activeElement.id === "f-q"));
    await page.fill("#f-q", "zzzz");
    check("team: nothing found is said in words", (await page.textContent("#team-empty")) === "Nothing matches these filters.");
    await page.fill("#f-q", "");
    // a manager gives a task to someone else, and archives
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("manager: the owner list is everyone on the floor, and nobody", JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["", "Zz Lena Lead", "Zz Nina New", "Zz Rita Rep", "Zz Tessa Boss"]));
    await page.fill("#t-title", "Unpack the delivery"); await page.selectOption("#t-owner", "Zz Nina New"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("manager: a task given to someone else lands on the team board, not in my list", mock.tasks.some((t) => t.title === "Unpack the delivery" && t.owner === "Zz Nina New") && (await titles(page, "#cols")).includes("Unpack the delivery"));
    await page.click(".task:has-text('Unpack the delivery') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive");
    const ai = await cfInfo(page);
    check("manager: archive asks on the kit's confirm, same words, Archive on a primary button, Cancel focused", ai.n === 1 && ai.title === "Archive this task?" &&
      ai.text.includes("It leaves every list. It is kept, and a manager can restore it.") && ai.ok === "Archive" && ai.primary && !ai.danger && ai.cancel === "Cancel" && ai.focus && ai.rows.length === 0, ai);
    await no(page);
    check("manager: Cancel archives nothing and keeps the panel", callsOf("archive").length === 0 && !!(await page.$("#panel-archive")) && !mock.tasks.find((t) => t.title === "Unpack the delivery").archived);
    await page.click("#panel-archive"); await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("manager: archiving asks first, then the task leaves every list", (await toastText(page)) === "Archived." && !(await titles(page, "#cols")).includes("Unpack the delivery") && mock.tasks.find((t) => t.title === "Unpack the delivery").archived);
    check("manager: no script errors", errors.length === 0, errors);
    await shot(page, "t02-team-desktop");
    await ctx.close();
  });

  await run("drag", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead" });
    const colTitles = (slug) => titles(page, `.col[data-scope="${slug}"]`);
    const count = (slug) => page.textContent(`.col[data-scope="${slug}"] .col-title .count`);
    const card = (title) => page.locator(`#cols .task:has-text("${title}")`);
    const col = (slug) => page.locator(`.col[data-scope="${slug}"]`);
    check("drag: my own list is not draggable", (await page.$$eval("#screen-my .task", (ts) => ts.filter((t) => t.draggable).length)) === 0);
    await go(page, "#/team");
    check("drag: every card on the Team board can be picked up", await page.$$eval("#cols .task", (ts) => ts.length === 8 && ts.every((t) => t.draggable)));
    check("drag: the board says how to move a card", (await page.textContent("#drag-hint")) === "Drag a card to another column to change its scope.");
    await card("Learn the new collection").dragTo(col("sales"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("Moved"));
    check("drag: a card dropped on another column moves there", (await colTitles("sales")).includes("Learn the new collection") && !(await colTitles("brand")).includes("Learn the new collection"));
    check("drag: both counts follow", (await count("sales")) === "3" && (await count("brand")) === "0");
    check("drag: it is said in words", (await toastText(page)) === "Moved to Sales.");
    const sent = callsOf("save").slice(-1)[0];
    check("drag: only the scope is sent to the server", JSON.stringify(Object.keys(sent.task).sort()) === JSON.stringify(["scope_id", "task_id"]) && sent.task.scope_id === 5);
    check("drag: the server has it", mock.tasks.find((t) => t.title === "Learn the new collection").scope_id === 5);
    // onto a card in the target column works as well as onto the empty part
    await card("Learn the new collection").dragTo(card("Polish the window display"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to Operations.");
    check("drag: dropping onto a card of the column counts as the column", (await colTitles("operations")).includes("Learn the new collection"));
    // an empty column takes a card
    await card("Learn the new collection").dragTo(col("brand"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to Brand.");
    check("drag: an empty column takes a card", JSON.stringify(await colTitles("brand")) === JSON.stringify(["Learn the new collection"]));
    // the same column: nothing happens
    const before = callsOf("save").length;
    await card("Learn the new collection").dragTo(col("brand"));
    await page.waitForTimeout(150);
    check("drag: dropping a card where it already is saves nothing", callsOf("save").length === before);
    check("drag: no column is left marked after a drop", (await page.$$(".col.is-over, .task.is-dragging")).length === 0);
    // the server refuses: the card stays, and it is said
    mock.failNext = "save";
    await card("Learn the new collection").dragTo(col("crm"));
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err") || document.querySelector("#toast").textContent.includes("wrong"));
    check("drag: a failed move leaves the card where it was", (await colTitles("brand")).includes("Learn the new collection") && !(await colTitles("crm")).includes("Learn the new collection"));
    // filters stay on after a move
    await page.selectOption("#f-owner", "Zz Rita Rep");
    await card("Check the strap order").dragTo(col("crm"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to CRM.");
    check("drag: the filters stay as they were after a move", (await page.inputValue("#f-owner")) === "Zz Rita Rep" && (await colTitles("crm")).includes("Check the strap order") && !(await titles(page, "#cols")).includes("Count the showcase stock"));
    // opening a card by click still works
    await card("Check the strap order").locator(".task-open").click(); await page.waitForSelector("#task-form");
    check("drag: a click still opens the card, on its new scope", (await page.inputValue("#t-scope")) === "2");
    check("drag: no script errors", errors.length === 0, errors);
    await shot(page, "t09-team-drag");
    await ctx.close();
  });
  await run("drag rep", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" });
    await go(page, "#/team");
    await page.locator('#cols .task:has-text("Count the showcase stock")').dragTo(page.locator('.col[data-scope="sales"]'));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Moved to Sales.");
    check("drag: anyone on the ribbon may move a card, as in the task form", mock.tasks.find((t) => t.title === "Count the showcase stock").scope_id === 5);
    check("drag rep: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("crm right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "fresh" });
    await go(page, "#/team");
    const meta = await page.textContent(".task:has-text('Call back about the ring') .task-meta");
    check("no CRM access: a tag says a client is attached, without the name", /Client attached/.test(meta) && !/Amira/.test(meta), meta);
    check("no CRM access: two clients are counted, not named", /2 clients attached/.test(await page.textContent(".task:has-text('Collect the repaired') .task-meta")));
    await page.click(".task:has-text('Call back about the ring') .task-open"); await page.waitForSelector("#task-form");
    check("no CRM access: the panel has no client search and explains why", !(await page.$("#t-client-q")) && /CRM access/.test(await page.textContent("#t-clients")));
    await page.fill("#t-notes", "seen"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("no CRM access: a save leaves the tags alone", !("clients" in callsOf("save")[0].task) && mock.tasks[0].clients.length === 1);
    check("crm right: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("ribbons", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("ribbons: a login with both gets the switch, on Shop floor first", (await page.getAttribute("#ribbon-switch [data-ribbon=floor]", "aria-pressed")) === "true" && !(await page.$("#tab-inbox")));
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    check("ribbons: Backoffice shows its own tasks and the Inbox tab with its count", (await titles(page, "#screen-my")).includes("Review the incentive scheme") && !(await titles(page, "#screen-my")).includes("Prepare the VIP evening list")
      && (await page.textContent("#tab-inbox .count")) === "2");
    await go(page, "#/team");
    check("ribbons: Backoffice has its four scopes", JSON.stringify(await page.$$eval(".col-title", (hs) => hs.map((h) => h.firstChild.textContent))) === JSON.stringify(["Marketing", "Retail", "Operations", "Company Steering"]));
    check("ribbons: a sensitive task is marked for those who may see it", /Sensitive/.test(await page.textContent(".task:has-text('Owner salary review') .task-meta")));
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("ribbons: a new Backoffice task offers the sensitive box and Backoffice people", !!(await page.$("#t-sensitive")) && JSON.stringify(await page.$$eval("#t-owner option", (os) => os.map((o) => o.value))) === JSON.stringify(["", "Zz Boris Back", "Zz Tessa Boss"]));
    await page.fill("#t-title", "Private thing"); await page.check("#t-sensitive"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("ribbons: sensitive goes with the save", callsOf("save")[0].task.sensitive === true && callsOf("save")[0].task.scope_id === 11);
    await page.click(".task:has-text('Review the incentive') .task-open"); await page.waitForSelector("#task-form");
    check("ribbons: a task carried from the Board says so in both languages and has no link to a page that is gone", (await page.textContent(".from-board")).trim() === "From the Weekly Board." && !(await page.$(".from-board a")) && !(await page.$('a[href*="board"]')) && !/Open the Weekly Board|earlier history is there|\.\.\/board\//.test(BUILT)
      && (await page.evaluate(() => { return RU["From the Weekly Board."] === "Перенесено с еженедельной доски."; })), await page.textContent(".from-board"));
    await page.click("#panel-close");
    await page.reload(); await loaded(page);
    check("ribbons: the ribbon is remembered for the session", (await page.getAttribute("#ribbon-switch [data-ribbon=backoffice]", "aria-pressed")) === "true");
    check("ribbons: no script errors", errors.length === 0, errors);
    await shot(page, "t03-backoffice-team");
    await ctx.close();
    // backoffice without the sensitive right
    const b = await setup(browser, { width: 1024, height: 768 }, { pass: "back" });
    await go(b.page, "#/team");
    check("ribbons: a Backoffice-only login sees no floor tasks, no switch, no sensitive task, no inbox", !(await b.page.$("#ribbon-switch")) && !(await b.page.$("#tab-inbox"))
      && JSON.stringify((await titles(b.page, "#cols")).sort()) === JSON.stringify(["Plan the gifting campaign", "Review the incentive scheme"]));
    await b.ctx.close();
  });

  await run("inbox", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    await page.click("#tab-inbox");
    await page.waitForSelector(".sug");
    check("inbox: the waiting suggestions are listed with where they came from", (await page.$$eval(".sug", (s) => s.length)) === 2 && /email · Incentive thread/.test(await page.textContent(".sug >> nth=0")) && /call · Weekly call/.test(await page.textContent(".sug >> nth=1")));
    check("inbox: one about a task already here says it adds a comment", (await page.textContent(".sug >> nth=0 >> .sug-target")) === "Adds a comment to: Review the incentive scheme" && (await page.textContent(".sug >> nth=0 >> .accept")) === "Add as a comment");
    await page.click(".sug >> nth=0 >> .accept");
    await page.waitForFunction(() => document.querySelectorAll(".sug").length === 1);
    check("inbox: accepted as a comment, and the count drops", (await toastText(page)) === "Added as a comment." && (await page.textContent("#tab-inbox .count")) === "1" && callsOf("inbox_decide")[0].scope_id === null);
    await page.selectOption(".sug select", "13");
    await page.click(".sug .accept");
    await page.waitForSelector("#inbox-empty");
    check("inbox: a new one becomes a task in the scope chosen", callsOf("inbox_decide")[1].scope_id === 13 && mock.tasks.some((t) => t.title === "Ask about a spring event" && t.scope_id === 13) && (await toastText(page)) === "Added as a task.");
    check("inbox: an empty inbox says so, and the tab loses its count", (await page.textContent("#inbox-empty")) === "The inbox is empty." && !(await page.$("#tab-inbox .count")));
    await go(page, "#/my");
    check("inbox: the new task is in my list", (await titles(page, "#screen-my")).includes("Ask about a spring event"));
    await page.click("#ribbon-switch [data-ribbon=floor]"); await go(page, "#/inbox");
    await page.waitForFunction(() => location.hash === "#/my" || !document.querySelector("#tab-inbox"));
    check("inbox: it belongs to Backoffice only", !(await page.$("#tab-inbox")));
    check("inbox: no script errors", errors.length === 0, errors);
    await ctx.close();
    const d = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inbox" });
    await d.page.click("#ribbon-switch [data-ribbon=backoffice]"); await go(d.page, "#/inbox"); await d.page.waitForSelector(".sug");
    await d.page.click(".sug >> nth=1 >> .dismiss");
    await d.page.waitForFunction(() => document.querySelectorAll(".sug").length === 1);
    check("inbox: dismiss removes it without making a task", (await toastText(d.page)) === "Dismissed." && callsOf("inbox_decide")[0].accept === false && !mock.tasks.some((t) => t.title === "Ask about a spring event"));
    await d.ctx.close();
  });

  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", lang: "ru" });
    check("ru: the screen, tabs and groups are in Russian", (await page.textContent("h1.title")) === "Мои задачи" && /Команда/.test(await page.textContent("#tab-team")) && /Просрочено/.test(await page.textContent("h2[data-group=overdue]")));
    const meta = await page.textContent("ul[data-group=overdue] .task-meta");
    check("ru: a row reads in Russian, with Russian plurals", /Высокий/.test(meta) && /1 из 2/.test(meta) && /1 комментарий/.test(meta), meta);
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("ru: the form and its scopes are in Russian", JSON.stringify(await page.$$eval("#t-scope option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Операции", "CRM", "Бренды", "Сервис", "Продажи"])
      && (await page.textContent("#panel-save")) === "Добавить задачу");
    await page.click("#panel-save");
    check("ru: its refusals too", (await page.textContent("#panel-err")) === "Укажите название задачи.");
    await page.click("#panel-close");
    await chooseLang(page, "en");
    check("ru: switching back to English redraws the screen", (await page.textContent("h1.title")) === "My tasks");
    check("russian: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  for (const [w, h, label] of [[390, 780, "phone 390"], [360, 720, "phone 360"], [820, 1180, "iPad portrait"], [1024, 768, "iPad landscape"]]) {
    await run("layout " + label, async () => {
      const phone = w < 600;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true });
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map((x) => (x.textContent || x.id || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *, #task-panel *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      check(label + ": My tasks does not scroll sideways", await noHScroll(page));
      check(label + ": everything to tap on My tasks is 44 px", (await small("#app button, #app a.kit-tab, #app .task-open")).length === 0, await small("#app button, #app a.kit-tab, #app .task-open"));
      check(label + ": no text under 11 px", (await tiny()).length === 0, await tiny());
      if (phone) {
        check(label + ": the header is one slim row with a menu button", (await barParts(page)) === "brand,title,burger" && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
        check(label + ": the ribbon switch sits under the tabs, across the width", await page.$eval("#ribbon-bar .ribbon-switch", (n) => n.getBoundingClientRect().width > window.innerWidth * 0.8));
        await openMenu(page);
        check(label + ": the menu holds the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
          /Zz Tessa Boss/.test(await page.textContent("#kit-menu [data-part=person]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")));
        await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);
        check(label + ": the menu is a panel from the right edge and the header keeps its height", await page.$eval("#kit-menu .kit-shell-panel", (m) => { const r = m.getBoundingClientRect(); return r.left >= window.innerWidth * 0.1 && r.top === 0 && Math.round(r.bottom) === window.innerHeight; })
          && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
        check(label + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, await small("#kit-menu button, #kit-menu a"));
        await page.click('#kit-menu [data-kit-key="close"]');
        check(label + ": its close button closes it", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      } else {
        check(label + ": the header holds wordmark, rule, full name, " + (w >= 900 ? "person, " : "") + "Lock and the burger", (await barParts(page)) === (w >= 900 ? "brand,rule,title,person,lock,burger" : "brand,rule,title,lock,burger") &&
          (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
      }
      await go(page, "#/team");
      check(label + ": Team does not scroll sideways", await noHScroll(page));
      check(label + ": Team stacks the scopes as lists", await page.evaluate(() => { const c = [...document.querySelectorAll(".col")].map((x) => x.getBoundingClientRect()); return c.every((r, i) => i === 0 || r.top > c[i - 1].top); }));
      check(label + ": Team's filters and buttons are 44 px", (await small("#screen-team select, #screen-team input, #screen-team button")).length === 0, await small("#screen-team select, #screen-team input, #screen-team button"));
      await shot(page, "t10-team-" + w);
      await page.click(".task:has-text('Call back about the ring') .task-open"); await page.waitForSelector("#task-form");
      check(label + ": the task panel fits the screen", await page.$eval("#task-panel .panel", (n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1; }));
      check(label + ": everything to tap in the panel is 44 px", (await small("#task-panel button, #task-panel input:not([type=checkbox]), #task-panel select, #task-panel textarea, #task-panel .step-l")).length === 0,
        await small("#task-panel button, #task-panel input:not([type=checkbox]), #task-panel select, #task-panel textarea, #task-panel .step-l"));
      check(label + ": no text under 11 px in the panel", (await tiny()).length === 0, await tiny());
      await shot(page, "t11-panel-" + w);
      await page.click("#panel-close");
      await go(page, "#/my");
      await shot(page, "t12-my-" + w);
      check(label + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }

  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" });
    await loaded(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("tasks: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=tasks", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" }));
    await loaded(page);
    await page.evaluate(() => { history.replaceState(null, "", "#/piece/zz1"); lockDown(); });
    await handedOver(page);
    check("tasks: the idle lock and a refused session keep the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=tasks#at=%23%2Fpiece%2Fzz1", await page.evaluate(() => window.__targets));
    await ctx.close();
  });

  await run("session", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    await page.click("ul[data-group=overdue] .task-open"); await page.waitForSelector("#task-form");
    await page.evaluate(() => lockNow());            // the idle lock, or a lock from another tab: the panel is open at that moment
    check("lock: the page hands over to the home page", (await gates(page)).join() === "tasks");
    check("lock: nothing of the tasks stays on screen or in memory", (await page.$eval("#app", (a) => a.children.length)) === 0 && !(await page.$("#task-panel")) && await page.evaluate(() => S.doc === null && S.panel === null && S.token === null));
    await login(page, "rep"); await loaded(page);
    mock.expire();
    await page.click("ul[data-group=today] .quick");
    await page.waitForFunction(() => (window.__gates || []).length > 0);
    check("session: an expired session ends at the home page's sign-in, nothing left behind", (await gates(page)).join() === "tasks" && (await page.$eval("#app", (a) => a.children.length)) === 0 && await page.evaluate(() => S.token === null));
    check("session: no script errors", errors.length === 0, errors);
    await ctx.close();
    // a right taken away mid-session
    const r = await setup(browser, { width: 1024, height: 768 }, { pass: "fresh" });
    mock.revoke("fresh");
    await r.page.reload();
    await r.page.waitForFunction(() => (window.__gates || []).length > 0);
    check("session: a login that lost its ribbons is locked out and handed to the home page, which tells it", (await gates(r.page)).join() === "tasks" && (await r.page.$eval("#app", (a) => a.children.length)) === 0);
    mock.restore("fresh", true, false);
    await r.ctx.close();
    // …and the same when it happens between two taps, with a task open
    for (const act of ["quick", "comment", "save"]) {
      mock.reset();
      const q = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true });
      if (act !== "quick") { await q.page.click("ul[data-group=overdue] .task-open"); await q.page.waitForSelector("#task-form"); }
      mock.revoke("rep");
      if (act === "quick") await q.page.click("ul[data-group=today] .quick");
      if (act === "comment") { await q.page.fill("#t-comment", "x"); await q.page.click("#t-comment-send"); }
      if (act === "save") { await q.page.fill("#t-notes", "x"); await q.page.click("#panel-save"); }
      await q.page.waitForFunction(() => (window.__gates || []).length > 0);
      check("session: access taken away mid-session locks the page on the next " + act + ", with nothing left behind",
        (await gates(q.page)).join() === "tasks" && (await q.page.$eval("#app", (a) => a.children.length)) === 0 && !(await q.page.$("#task-panel")) && await q.page.evaluate(() => S.doc === null && S.panel === null));
      mock.restore("rep", true, false);
      await q.ctx.close();
    }
    // a failed load can be tried again
    mock.reset();
    const f = await setup(browser, { width: 1024, height: 768 }, { login: false });
    mock.failNext = "snapshot";
    await login(f.page, "rep");
    await f.page.waitForSelector("#doc-err");
    check("load: a failed load says so and offers Try again", /Something went wrong/.test(await f.page.textContent("#doc-err")));
    await f.page.click("#doc-err .btn"); await loaded(f.page);
    check("load: trying again loads the tasks", (await titles(f.page, "#screen-my")).length === 6);
    await f.ctx.close();
  });

  await run("season", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2031-12-10T08:00:00Z" });
    check("season: in December the tracker wears the band and a mark", await page.evaluate(() => document.documentElement.classList.contains("season-christmas")) && !!(await page.$(".season-mark")));
    check("season: the mark does not cover the New task button", await page.evaluate(() => { const m = document.querySelector(".season-mark").getBoundingClientRect(), b = document.querySelector("#new-task").getBoundingClientRect(); return m.right <= b.left || m.left >= b.right || m.bottom <= b.top || m.top >= b.bottom; }));
    check("season: no script errors", errors.length === 0, errors);
    await shot(page, "t20-season");
    await ctx.close();
    const off = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2031-06-10T08:00:00Z" });
    check("season: out of season there is none", !(await off.page.$(".season-mark")) && !(await off.page.evaluate(() => document.documentElement.classList.contains("season-christmas"))));
    await off.ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone; lock while one is open cancels it; Russian.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "lead" });
    await go(page, "#/team");
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    await page.fill("#t-title", "Zz archive probe"); await page.selectOption("#t-owner", "Zz Nina New"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    await page.click(".task:has-text('Zz archive probe') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive");
    await page.waitForSelector(CF);
    await page.evaluate(() => lockDown());
    await page.waitForTimeout(400);
    check("kit confirm: lock while it is open closes it as Cancel, nothing is archived", !(await page.$(CF)) && callsOf("archive").length === 0 && !mock.tasks.find((t) => t.title === "Zz archive probe").archived);
    await login(page, "lead");
    await loaded(page);
    await go(page, "#/team");
    await page.evaluate(() => setLang("ru"));
    await page.click(".task:has-text('Zz archive probe') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive");
    const ru = await cfInfo(page);
    const want = await page.evaluate(() => [tr("Archive this task?"), tr("Archive")]);
    check("kit confirm (RU): archive in Russian, Отмена beside the verb", ru.title === want[0] && ru.ok === want[1] && ru.cancel === "Отмена" && /[а-я]/.test(ru.ok) && /[а-я]/.test(ru.title), { ru, want });
    await no(page);
    await page.fill("#t-title", "Zz изменено");
    await page.click("#panel-close");
    const lv = await cfInfo(page);
    const lw = ["Закрыть без сохранения?", "Закрыть", "Остаться"];
    check("kit confirm (RU): leave without saving in Russian", lv.title === lw[0] && lv.ok === lw[1] && lv.cancel === lw[2] && /[а-я]/.test(lv.cancel), { lv, lw });
    await no(page);
    check("kit confirm: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ---- unsaved typing (ui/unsaved.js): the task form with a changed value asks once on every way out
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    // the panel's scrim covers the bar: a click is sent to the element itself, as Enter on it with the keyboard would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const open = async () => { await page.click("ul[data-group=overdue] .task-open"); await page.waitForSelector("#task-form"); };
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    await open();
    check("unsaved: nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await tap("#tab-team"); await page.waitForTimeout(150);
    check("unsaved: nothing typed: a tab goes at once", (await confirms()) === 0 && (await page.evaluate(() => location.hash)) === "#/team");
    await go(page, "#/my");
    if (!(await page.$("#task-form"))) await open();
    const was = await page.inputValue("#t-title");
    await page.fill("#t-title", was + " Zz");
    check("unsaved: a changed title: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#t-title", was);
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#t-title", "Zz typed");
    await page.focus("#t-title");
    // the tool's tab: asks once (a double tap gives one question); Stay keeps the text, the focus and the address
    await page.evaluate(() => { const a = document.querySelector("#tab-team"); a.click(); a.click(); });
    const q1 = await cfInfo(page);
    check("unsaved: a tab asks once, with the kit's question", kitQ(q1) && (await confirms()) === 1, q1);
    await no(page);
    check("unsaved: Stay on a tab keeps the text, the focus and the address", (await page.inputValue("#t-title")) === "Zz typed" && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "t-title" && (await page.evaluate(() => location.hash)) === "#/my");
    // the wordmark, a tool in the burger, a section in the burger, Lock: each asks once; Stay stays
    for (const [name, how] of [["the wordmark", async () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]'); }],
      ["Lock", async () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once", kitQ(q), q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the text and the place", (await page.inputValue("#t-title")) === "Zz typed" && (await page.evaluate(() => location.hash)) === "#/my" && (await gates(page)).length === 0);
    }
    // opening another task asks too
    await page.evaluate(() => { openTask(tasksHere().find((t) => t.task_id !== S.panel.task.task_id).task_id); });
    check("unsaved: opening another task asks once", kitQ(await cfInfo(page)));
    await no(page);
    check("unsaved: Stay keeps the task being typed in", (await page.inputValue("#t-title")) === "Zz typed");
    // the panel's own ways out: the scrim, Close, Escape; each asks once, Stay keeps the panel and the text
    for (const [name, how] of [["the scrim", () => page.click(".panel-scrim", { position: { x: 10, y: 10 } })], ["Close", () => page.click("#panel-close")],
      ["Escape", async () => { await page.focus("#t-title"); await page.keyboard.press("Escape"); }]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the panel and the text", !!(await page.$("#task-panel")) && (await page.inputValue("#t-title")) === "Zz typed");
    }
    // Leave on a section: the typing is dropped, the panel closes, the section shows; nothing is saved
    await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]');
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/team");
    await page.waitForTimeout(100);
    check("unsaved: Leave on a section goes there and drops the typing", !(await page.$("#task-panel")) && callsOf("save").length === 0 && (await confirms()) === 0);
    check("unsaved: after Leave nothing is dirty", (await unloadPrevented()) === false);
    // Leave on a tab
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed");
    await tap("#tab-done"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/done");
    await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there and drops the typing", !(await page.$("#task-panel")) && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Leave on the scrim: the panel closes, nothing is saved
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed");
    await page.click(".panel-scrim", { position: { x: 10, y: 10 } }); await cfInfo(page); await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("unsaved: Leave on the scrim closes the panel and saves nothing", callsOf("save").length === 0 && (await unloadPrevented()) === false && (await confirms()) === 0);
    // the browser's Back: Stay keeps address and history; Leave goes back where Back would have gone, in one Back
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the text", afterStay.hash === before.hash && afterStay.len === before.len && (await page.inputValue("#t-title")) === "Zz typed", { before, afterStay });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/done");
    await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone and drops the typing", !(await page.$("#task-panel")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a change made by a click alone (a Priority button): Back asks all the same
    await go(page, "#/my");
    await open();
    const prio = () => page.$eval("#t-priority [aria-pressed=true]", (n) => n.getAttribute("data-v"));
    const prio0 = await prio();
    await page.click("#t-priority [aria-pressed=false]");
    await page.waitForFunction((v) => { const n = document.querySelector("#t-priority [aria-pressed=true]"); return n && n.getAttribute("data-v") !== v; }, prio0);
    check("unsaved: a Priority button (a click alone) makes the task dirty", (await unloadPrevented()) === true);
    // the guard step is added a moment after the click (a timer); wait for it, as a person would be slower than that
    await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    const beforePrio = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: after a Priority button, Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterPrio = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back after a Priority button keeps the address, the history and the choice", afterPrio.hash === beforePrio.hash && afterPrio.len === beforePrio.len && (await prio()) !== prio0, { beforePrio, afterPrio });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/done");
    await page.waitForTimeout(150);
    check("unsaved: Leave on Back after a Priority button goes back, closes the panel, saves nothing", !(await page.$("#task-panel")) && (await confirms()) === 0 && (await unloadPrevented()) === false && callsOf("save").length === 0);
    // after a save nothing asks; after a failed save it still asks
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz failed save");
    mock.failNext = "save";
    await page.click("#panel-save");
    await page.waitForSelector("#panel-err:not([hidden])");
    check("unsaved: after a failed save it is still dirty", (await unloadPrevented()) === true);
    await tap("#tab-team");
    check("unsaved: after a failed save a tab still asks", kitQ(await cfInfo(page)));
    await no(page);
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await tap("#tab-team"); await page.waitForTimeout(150);
    check("unsaved: after a save a tab goes at once", (await confirms()) === 0 && (await page.evaluate(() => location.hash)) === "#/team");
    // Leave on Lock: locked, nothing saved
    await go(page, "#/my");
    await open(); await page.fill("#t-title", "Zz typed");
    const saves = callsOf("save").length;
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    check("unsaved: Leave on Lock locks and saves nothing", callsOf("save").length === saves && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await browser.close();
  console.log(results.join("\n"));
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
