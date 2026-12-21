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
      // The server answers at once and the answer is slow on its way: what it says is the task as it stood when the
      // request arrived, so an answer that lands late may be older than one that landed before it.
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
    check("gate: the menu's sections are the tabs, My tasks current", /^My tasks( \(\d+\))?=#\/my\*,Team=#\/team,Done=#\/done,Archive=#\/archive$/.test(await secs()) &&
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
    check("my: a floor-only login has no ribbon switch; without the manage right no Archive tab", !(await page.$("#ribbon-switch")) && !(await page.$("#tab-archive")));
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
    check("ribbons: a login with both gets the switch, on Shop floor first", (await page.getAttribute("#ribbon-switch [data-ribbon=floor]", "aria-pressed")) === "true");
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    check("ribbons: Backoffice shows its own tasks, and the same tabs as the floor", (await titles(page, "#screen-my")).includes("Review the incentive scheme") && !(await titles(page, "#screen-my")).includes("Prepare the VIP evening list")
      && (await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.id).join())) === "tab-my,tab-team,tab-done,tab-archive");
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
    check("ribbons: a Backoffice-only login sees no floor tasks, no switch, no sensitive task", !(await b.page.$("#ribbon-switch"))
      && JSON.stringify((await titles(b.page, "#cols")).sort()) === JSON.stringify(["Plan the gifting campaign", "Review the incentive scheme"]));
    await b.ctx.close();
  });

  // ---- the archive: managers only; Restore asks nothing (a "Neither" action: no confirm box, no undo bar)
  const seedArchive = () => {
    mock.reset();
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T05:00:00.000Z");
    mock.archive("Count the showcase stock", "Zz Tessa Boss", "2026-11-03T05:00:00.000Z").owner = null;
    mock.archive("Learn the new collection");                                   // archived with no line in its history
    mock.archive("Plan the gifting campaign", "Zz Tessa Boss", "2026-12-01T05:00:00.000Z");   // Backoffice
  };
  const archRows = (page) => page.$$eval("#archive-list .task", (ns) => ns.map((n) => n.querySelector(".task-title").textContent));
  const archList = (page) => page.waitForFunction(() => document.querySelector("#archive-list, #archive-empty, #archive-err"));
  const focusIs = (page, sel) => page.evaluate((s) => !!document.activeElement && document.activeElement === document.querySelector(s), sel);

  await run("archive rights", async () => {
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true });
    check("archive: no tab without the manage right", !(await page.$("#tab-archive")) && (await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.id).join())) === "tab-my,tab-team,tab-done");
    await openMenu(page);
    check("archive: nor a section in the menu", !/archive/i.test(await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.getAttribute("href")).join())));
    await closeMenu(page);
    await go(page, "#/archive");
    await page.waitForFunction(() => location.hash === "#/my");
    await page.waitForFunction(() => (document.querySelector("h1.title") || {}).textContent === "My tasks");
    check("archive: the address typed by a non-manager goes to My tasks, and the archive is never asked for", !(await page.$("#screen-archive")) && callsOf("archived").length === 0);
    const refused = await page.evaluate(() => api("archived").then(() => "let in", (e) => e.status + " " + e.message));
    check("archive: the service refuses a non-manager in words", refused === "409 Only a manager can see the archive.", refused);
    check("archive rights: no script errors", errors.length === 0, errors);
    await ctx.close();
    // the address opened directly, before the tasks have loaded
    seedArchive();
    const d = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true, hash: "#/archive" });
    await d.page.waitForFunction(() => location.hash === "#/my" && (document.querySelector("h1.title") || {}).textContent === "My tasks");
    check("archive: opened by its address, a non-manager lands on My tasks", callsOf("archived").length === 0);
    await d.ctx.close();
  });

  await run("archive list", async () => {
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true });
    check("archive: a manager has the tab, last, named Archive", (await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.id).join())) === "tab-my,tab-team,tab-done,tab-archive" && (await page.textContent("#tab-archive")) === "Archive");
    check("archive: archived tasks are in no live list", !(await page.evaluate(() => S.doc.tasks.some((t) => t.archived || /strap order|showcase stock|new collection/.test(t.title)))));
    await page.click("#tab-archive"); await archList(page);
    check("archive: the section opens on its own address, marked current", (await page.textContent("h1.title")) === "Archive" && (await page.evaluate(() => location.hash)) === "#/archive" && (await page.getAttribute("#tab-archive", "aria-current")) === "page" && !(await page.$("#new-task")));
    check("archive: one request, and nothing but the session in it", callsOf("archived").length === 1 && JSON.stringify(Object.keys(callsOf("archived")[0]).sort()) === '["action","token"]', callsOf("archived"));
    check("archive: what this manager may see, the newest archive first, one with no date last", JSON.stringify(await archRows(page)) === JSON.stringify(["Check the strap order", "Count the showcase stock", "Learn the new collection"]), await archRows(page));
    const row = (i) => `#archive-list .task >> nth=${i}`;
    const meta0 = await page.textContent(row(0) + " >> .task-meta");
    check("archive: a row shows ribbon and scope, the owner, who archived it and when (9 Dec 2026)", (await page.textContent(row(0) + " >> .tag.line")) === "Shop floor · Aftersales" && (await page.textContent(row(0) + " >> .who")) === "Zz Rita Rep"
      && (await page.textContent(row(0) + " >> .arch")) === "Archived by Zz Lena Lead, 9 Dec 2026", meta0);
    check("archive: a task with no owner reads Unassigned", (await page.textContent(row(1) + " >> .who")) === "Unassigned" && (await page.textContent(row(1) + " >> .arch")) === "Archived by Zz Tessa Boss, 3 Nov 2026");
    check("archive: with no record of who and when, just Archived", (await page.textContent(row(2) + " >> .arch")) === "Archived");
    check("archive: a row is named by its title, owner and archive line", (await page.getAttribute(row(0) + " >> .task-open", "aria-label")) === "Check the strap order, Zz Rita Rep, Archived by Zz Lena Lead, 9 Dec 2026"
      && (await page.getAttribute(row(1) + " >> .task-open", "aria-label")) === "Count the showcase stock, Unassigned, Archived by Zz Tessa Boss, 3 Nov 2026" && (await page.getAttribute(row(2) + " >> .task-open", "aria-label")) === "Learn the new collection, Zz Rita Rep, Archived",
      await page.getAttribute(row(0) + " >> .task-open", "aria-label"));
    check("archive: the date is one piece that does not wrap", (await page.textContent(row(0) + " >> .arch .when")) === "9 Dec 2026" && (await page.$eval(row(0) + " >> .arch .when", (n) => getComputedStyle(n).whiteSpace)) === "nowrap" && !(await page.$(row(2) + " >> .arch .when")));
    check("archive: every row has Restore, 44 px, named for its task; no Mark done", await page.$$eval("#archive-list .task", (ns) => ns.length === 3 && ns.every((n) => { const b = n.querySelectorAll("button.btn"); if (b.length !== 1) return false;
      const r = b[0].getBoundingClientRect(); return b[0].textContent === "Restore" && r.height >= 44 && r.width >= 44 && b[0].getAttribute("aria-label") === "Restore: " + n.querySelector(".task-title").textContent; })));
    check("archive: no cap line when everything is shown", !(await page.$("#archive-cap")));
    // opening one: the existing panel, read-only
    await page.click(row(0) + " >> .task-open"); await page.waitForSelector("#panel-archived");
    check("archive: a row opens the task in the panel, through the task action", callsOf("task").length === 1 && (await page.inputValue("#t-title")) === "Check the strap order");
    check("archive: the panel says the task is archived, with Restore", (await page.textContent("#panel-archived span")) === "This task is archived. Restore it to change it." && (await page.textContent("#panel-restore")) === "Restore"
      && await page.$eval("#panel-restore", (b) => b.getBoundingClientRect().height >= 44));
    check("archive: the panel is read-only: every field disabled, nothing to save, archive, add or comment", await page.evaluate(() => [...document.querySelectorAll("#task-form input, #task-form select, #task-form textarea, #task-form button")].every((n) => n.matches(":disabled"))
      && !document.querySelector("#panel-save, #panel-archive, #t-comment, #t-comment-send, #t-step, #t-step-add, #t-client-q, .step-x, .chip-x") && !!document.querySelector("#t-comments") && !!document.querySelector("#t-history")));
    check("archive: the history names the archiving", /archived/.test(await page.textContent("#t-history")));
    await page.keyboard.press("Escape"); await page.waitForSelector("#task-panel", { state: "detached" });
    check("archive: the read-only panel closes without a question", !(await page.$(CF)) && callsOf("save").length === 0);
    // a failed restore: said as the page says other errors, the row stays
    mock.failNext = "archive";
    await page.click(row(0) + " >> .restore");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err") && document.querySelector("#toast").classList.contains("show"));
    check("archive: a failed restore says so and keeps the row, its button ready and focused", (await toastText(page)) === "Something went wrong on the server." && (await archRows(page)).length === 3 && mock.tasks.find((t) => t.title === "Check the strap order").archived
      && !(await page.isDisabled(row(0) + " >> .restore")) && await focusIs(page, "#archive-list .task .restore"));
    // a double tap: one request; no confirm box, no undo bar
    const before = callsOf("archive").length;
    mock.delay.archive = 300;
    await page.evaluate(() => { const b = document.querySelector("#archive-list .task .restore"); b.click(); b.click(); });
    check("archive: Restore is disabled while it runs, and asks nothing", (await page.isDisabled(row(0) + " >> .restore")) && !(await page.$(CF)));
    await page.evaluate(() => restoreTask(document.querySelector("#archive-list .task").getAttribute("data-id")));   // and a third, past the button
    await page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 2);
    delete mock.delay.archive;
    const sent = callsOf("archive").slice(before);
    check("archive: a double tap restores once, with on: false", sent.length === 1 && sent[0].on === false && sent[0].task_id === mock.tasks.find((t) => t.title === "Check the strap order").task_id, sent);
    check("archive: Restored. is said, with no confirm box and no undo bar", (await toastText(page)) === "Restored." && !(await page.$eval("#toast", (t) => t.classList.contains("err"))) && !(await page.$(CF)) && !(await page.$(".kit-undo")));
    check("archive: the row leaves the list and focus moves to the next row's Restore", JSON.stringify(await archRows(page)) === JSON.stringify(["Count the showcase stock", "Learn the new collection"]) && await focusIs(page, "#archive-list .task .restore"));
    check("archive: the task is back in the live tasks, without another load", !mock.tasks.find((t) => t.title === "Check the strap order").archived && callsOf("snapshot").length === 1
      && await page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Check the strap order" && t.archived === false).length === 1));
    await go(page, "#/team");
    check("archive: and on the Team board again", (await titles(page, "#cols")).includes("Check the strap order"));
    await go(page, "#/archive"); await archList(page);
    check("archive: the section asks afresh each time it is opened", callsOf("archived").length === 2 && (await archRows(page)).length === 2);
    // Restore from the panel
    await page.click(row(1) + " >> .task-open"); await page.waitForSelector("#panel-restore");
    await page.click("#panel-restore");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("archive: Restore in the panel restores, closes the panel and takes the row away", (await toastText(page)) === "Restored." && !(await page.$(CF)) && JSON.stringify(await archRows(page)) === JSON.stringify(["Count the showcase stock"])
      && !mock.tasks.find((t) => t.title === "Learn the new collection").archived && await focusIs(page, "#archive-list .task .restore"));
    // the last one: the empty state, focus on the heading
    await page.click(row(0) + " >> .restore");
    await page.waitForSelector("#archive-empty");
    check("archive: with the last row gone it says Nothing is archived., focus on the heading", (await page.textContent("#archive-empty")) === "Nothing is archived." && !(await page.$("#archive-list")) && await focusIs(page, "#screen-archive h1.title"));
    await go(page, "#/team");
    check("archive: a task restored with no owner is on the board as nobody's", /Nobody/.test(await page.textContent(".task:has-text('Count the showcase stock') .who")));
    // archive from a live task's panel, then find it in the archive with today's date and my name
    await page.click(".task:has-text('Polish the window display') .task-open"); await page.waitForSelector("#panel-archive");
    check("archive: a live task's panel is as before: Save, Archive, no archived line", !!(await page.$("#panel-save")) && !(await page.$("#panel-archived")) && !(await page.$("#task-form fieldset")));
    await page.click("#panel-archive"); await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    await page.click("#tab-archive"); await archList(page);
    const today = await page.evaluate(() => fmtDate(new Date().toISOString()));
    check("archive: a task archived just now is listed with my name and today's date", JSON.stringify(await archRows(page)) === JSON.stringify(["Polish the window display"]) && (await page.textContent(row(0) + " >> .arch")) === "Archived by Zz Lena Lead, " + today && /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(today), today);
    // keyboard: the row and its Restore are both reached by Tab, Restore works from the keyboard
    await page.focus(row(0) + " >> .task-open"); await page.keyboard.press("Tab");
    check("archive: Tab goes from the row to its Restore", await focusIs(page, "#archive-list .task .restore"));
    await page.keyboard.press("Enter");
    await page.waitForSelector("#archive-empty");
    check("archive: Enter on Restore restores", (await toastText(page)) === "Restored." && !mock.tasks.find((t) => t.title === "Polish the window display").archived);
    check("archive list: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("archive states", async () => {
    // loading, a failed load with Try again
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true });
    mock.delay.archived = 400;
    await go(page, "#/archive");
    check("archive: while it loads it says so", (await page.textContent("#archive-loading")) === "Loading the archive…" && (await page.getAttribute("#archive-loading", "role")) === "status");
    await archList(page);
    delete mock.delay.archived;
    await go(page, "#/my");
    mock.failNext = "archived";
    await go(page, "#/archive"); await page.waitForSelector("#archive-err");
    check("archive: a failed load says so and offers Try again", /Something went wrong on the server\./.test(await page.textContent("#archive-err")) && (await page.getAttribute("#archive-err", "role")) === "alert" && (await page.textContent("#archive-err .btn")) === "Try again");
    await page.click("#archive-err .btn"); await page.waitForSelector("#archive-list");
    check("archive: trying again loads the list", (await archRows(page)).length === 3);
    // the manage right taken away while the section is open: the refusal is shown as said
    mock.PASSCODES.lead.manage = false;
    await page.click("#archive-list .task .restore");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err") && document.querySelector("#toast").classList.contains("show"));
    check("archive: a refusal from the server is shown in its words, and the row stays", (await toastText(page)) === "Only a manager can archive a task." && (await archRows(page)).length === 3);
    mock.PASSCODES.lead.manage = true;
    check("archive states: no script errors", errors.length === 0, errors);
    await ctx.close();
    // empty from the start
    const e = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", hash: "#/archive" });
    await e.page.waitForSelector("#archive-empty");
    check("archive: nothing archived says so", (await e.page.textContent("#archive-empty")) === "Nothing is archived." && !(await e.page.$("#archive-list")) && !(await e.page.$("#archive-cap")));
    await e.ctx.close();
    // more than the list holds: 203 archived, 200 shown
    mock.reset();
    for (let i = 0; i < 203; i++) { mock.mk({ scope_id: 1, title: "Zz old task " + String(i).padStart(3, "0"), owner: "Zz Rita Rep" }); mock.archive("Zz old task " + String(i).padStart(3, "0"), "Zz Lena Lead", new Date(Date.UTC(2026, 0, 1 + i, 5)).toISOString()); }
    const c = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await c.page.waitForSelector("#archive-list");
    check("archive: at most 200 are shown, the newest first, and a quiet line says how many there are", (await archRows(c.page)).length === 200 && (await archRows(c.page))[0] === "Zz old task 202" && (await c.page.textContent("#archive-cap")) === "Showing the latest 200 of 203."
      && await c.page.$eval("#archive-cap", (n) => n.classList.contains("small")), await c.page.textContent("#archive-cap").catch(() => null));
    // a restore from a capped list: the list is fetched again, quietly, and a hidden task takes the freed place
    mock.delay.archived = 250;
    await c.page.click("#archive-list .task .restore");
    await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 199);
    check("archive: the line follows a restore at once, the list still on the screen", (await c.page.textContent("#archive-cap")) === "Showing the latest 199 of 202." && !(await c.page.$("#archive-loading")));
    await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 200);
    delete mock.delay.archived;
    check("archive: then the archive is asked for again: 200 shown once more, a hidden task among them, the line right", callsOf("archived").length === 2 && (await archRows(c.page))[0] === "Zz old task 201" && (await archRows(c.page))[199] === "Zz old task 002"
      && (await c.page.textContent("#archive-cap")) === "Showing the latest 200 of 202." && !(await c.page.$("#archive-loading")), [callsOf("archived").length, (await archRows(c.page))[199]]);
    check("archive: focus stays on the first row's Restore through the quiet refetch", await focusIs(c.page, "#archive-list .task .restore"));
    // down to what the list holds: no line, and no more refetching
    await c.page.click("#archive-list .task .restore"); await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 200 && document.querySelector("#archive-list .task-title").textContent === "Zz old task 200");
    await c.page.click("#archive-list .task .restore"); await c.page.waitForFunction(() => document.querySelector("#archive-list .task-title").textContent === "Zz old task 199" && !document.querySelector("#archive-cap"));
    const asked = callsOf("archived").length;
    await c.page.click("#archive-list .task .restore"); await c.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 199);
    await c.page.waitForTimeout(150);
    check("archive: with everything shown there is no line, and a restore asks for nothing more", asked === 4 && callsOf("archived").length === 4 && !(await c.page.$("#archive-cap")), [asked, callsOf("archived").length]);
    check("archive cap: no script errors", c.errors.length === 0, c.errors);
    await c.ctx.close();
  });

  await run("archive stale rows and races", async () => {
    // a rep's list still holds a task a manager has since archived: the panel says so, with no Restore
    mock.reset();
    const r = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true });
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T05:00:00.000Z");
    await r.page.click(".task:has-text('Check the strap order') .task-open"); await r.page.waitForSelector("#panel-archived");
    check("stale row: a non-manager reads only This task is archived., with no Restore", (await r.page.textContent("#panel-archived")) === "This task is archived." && !(await r.page.$("#panel-restore")) && !(await r.page.$("#panel-archived button")));
    check("stale row: and the panel is read-only for them too", await r.page.evaluate(() => [...document.querySelectorAll("#task-form input, #task-form select, #task-form textarea, #task-form button")].every((n) => n.matches(":disabled")) && !document.querySelector("#panel-save, #panel-archive, #t-comment")));
    await r.page.click("#panel-close");
    await chooseLang(r.page, "ru");
    await r.page.click(".task:has-text('Check the strap order') .task-open"); await r.page.waitForSelector("#panel-archived");
    check("stale row (RU): Задача в архиве.", (await r.page.textContent("#panel-archived")) === "Задача в архиве." && !(await r.page.$("#panel-restore")));
    check("stale row: no script errors", r.errors.length === 0, r.errors);
    await r.ctx.close();

    // a manager's stale row on the Team board: Restore in the panel, and focus goes to the task's row
    mock.reset();
    const m = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/team" });
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T05:00:00.000Z");
    await m.page.click(".task:has-text('Check the strap order') .task-open"); await m.page.waitForSelector("#panel-restore");
    check("stale row: a manager has the full line and Restore", (await m.page.textContent("#panel-archived span")) === "This task is archived. Restore it to change it.");
    await m.page.click("#panel-restore"); await m.page.waitForSelector("#task-panel", { state: "detached" });
    check("stale row: restored from a live list, focus is on the task's row", (await toastText(m.page)) === "Restored." && await m.page.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains("task-open") && /Check the strap order/.test(a.textContent); })
      && !mock.tasks.find((t) => t.title === "Check the strap order").archived, await m.page.evaluate(() => document.activeElement && document.activeElement.outerHTML.slice(0, 120)));
    // the row is not in this list (it is filtered away): focus goes to the section's heading
    mock.archive("Check the strap order", "Zz Lena Lead", "2026-12-09T06:00:00.000Z");
    await m.page.evaluate(() => openTask(S.doc.tasks.find((t) => t.title === "Check the strap order").task_id)); await m.page.waitForSelector("#panel-restore");
    await m.page.evaluate(() => { const t = S.doc.tasks.find((x) => x.title === "Check the strap order"); S.doc.tasks.splice(S.doc.tasks.indexOf(t), 1); renderAll(); });
    await m.page.evaluate(() => { const real = S.doc.tasks; S.doc.tasks = new Proxy(real, { get: (o, k) => (k === "push" ? () => 0 : o[k]) }); });   // the restored task stays out of this list
    await m.page.click("#panel-restore"); await m.page.waitForSelector("#task-panel", { state: "detached" });
    check("stale row: with no row to go to, focus is on the section's heading", await focusIs(m.page, "main h1.title") && (await m.page.textContent("main h1.title")) === "Team");
    check("stale row (manager): no script errors", m.errors.length === 0, m.errors);
    await m.ctx.close();

    // the race: the archive is asked for, a restore lands, and only then the list (read before the restore) comes back
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await archList(page);
    const id = mock.tasks.find((t) => t.title === "Check the strap order").task_id;
    await go(page, "#/my");
    mock.delay.archived = 500;
    await go(page, "#/archive"); await page.waitForSelector("#archive-loading");          // the service has read the list: the task is in it
    await page.evaluate((i) => restoreTask(i), id);                                       // and now the restore lands, before that answer
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    await archList(page);
    delete mock.delay.archived;
    check("race: a list read before the restore does not bring the restored task back", (await toastText(page)) === "Restored." && JSON.stringify(await archRows(page)) === JSON.stringify(["Count the showcase stock", "Learn the new collection"])
      && !(await page.$("#archive-cap")) && await page.evaluate(() => S.archive.total === 2), await archRows(page));
    check("race: and the task is live once", await page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Check the strap order").length === 1));
    // a restore in flight, leaving and coming back
    mock.delay.archive = 400;
    await page.click("#archive-list .task .restore");
    await go(page, "#/my"); await go(page, "#/archive"); await archList(page);
    check("race: back in the archive with the restore still on its way, the fresh list is shown", JSON.stringify(await archRows(page)) === JSON.stringify(["Learn the new collection"]));
    await page.waitForFunction(() => S.doc.tasks.some((t) => t.title === "Count the showcase stock"));
    delete mock.delay.archive;
    check("race: when it lands the list is as it was, the task live once, Restored. said", JSON.stringify(await archRows(page)) === JSON.stringify(["Learn the new collection"]) && (await toastText(page)) === "Restored."
      && await page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Count the showcase stock").length === 1 && S.archive.total === 1));
    // archived again here: a later list is believed, and shows it
    await go(page, "#/team");
    await page.click(".task:has-text('Check the strap order') .task-open"); await page.waitForSelector("#panel-archive");
    await page.click("#panel-archive"); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    await go(page, "#/archive"); await archList(page);
    check("race: a task restored and then archived again is in the archive", (await archRows(page)).includes("Check the strap order"), await archRows(page));
    check("race: no script errors", errors.length === 0, errors);
    await ctx.close();

    // a task finished more than 60 days ago: restored, it is in no live list (they would not hold it either)
    mock.reset();
    mock.mk({ scope_id: 1, title: "Zz finished long ago", owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - 70 * 86400000).toISOString() });
    mock.mk({ scope_id: 1, title: "Zz finished lately", owner: "Zz Rita Rep", status: "done", done_at: new Date(Date.now() - 50 * 86400000).toISOString() });
    mock.archive("Zz finished long ago", "Zz Lena Lead", "2026-12-08T05:00:00.000Z");
    mock.archive("Zz finished lately", "Zz Lena Lead", "2026-12-07T05:00:00.000Z");
    const o = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await o.page.waitForSelector("#archive-list");
    await o.page.click("#archive-list .task .restore"); await o.page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 1);
    check("old done: restoring a task done over 60 days ago says Restored. and takes the row away", (await toastText(o.page)) === "Restored." && JSON.stringify(await archRows(o.page)) === JSON.stringify(["Zz finished lately"]) && !mock.tasks.find((t) => t.title === "Zz finished long ago").archived);
    check("old done: it is not put into the live tasks", await o.page.evaluate(() => !S.doc.tasks.some((t) => t.title === "Zz finished long ago")));
    await o.page.click("#archive-list .task .restore"); await o.page.waitForSelector("#archive-empty");
    check("old done: one done within 60 days is", await o.page.evaluate(() => S.doc.tasks.filter((t) => t.title === "Zz finished lately" && !t.archived).length === 1));
    await go(o.page, "#/done");
    check("old done: the Done list shows the recent one only", (await titles(o.page, "main")).includes("Zz finished lately") && !(await titles(o.page, "main")).includes("Zz finished long ago"), await titles(o.page, "main"));
    check("old done: no script errors", o.errors.length === 0, o.errors);
    await o.ctx.close();
  });

  await run("archive both ribbons", async () => {
    seedArchive();
    mock.archive("Owner salary review", "Zz Tessa Boss", "2026-12-02T05:00:00.000Z");            // sensitive
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true });
    check("archive: the ribbon switch is on My tasks", !!(await page.$("#ribbon-switch")));
    await page.click("#tab-archive"); await archList(page);
    check("archive: one list for both ribbons, each row naming its ribbon; no ribbon switch there", !(await page.$("#ribbon-switch")) && JSON.stringify(await page.$$eval("#archive-list .tag.line", (ns) => ns.map((n) => n.textContent)))
      === JSON.stringify(["Shop floor · Aftersales", "Backoffice · Company Steering", "Backoffice · Marketing", "Shop floor · Operations", "Shop floor · Brand"]), await page.$$eval("#archive-list .tag.line", (ns) => ns.map((n) => n.textContent)));
    check("archive: a sensitive task is marked", /Sensitive/.test(await page.textContent("#archive-list .task:has-text('Owner salary review') .task-meta")));
    await page.click("#archive-list .task:has-text('Plan the gifting campaign') .restore");
    await page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 4);
    await go(page, "#/team");
    check("archive: a Backoffice task restored from the floor's side is on its own ribbon only", !(await titles(page, "#cols")).includes("Plan the gifting campaign"));
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    check("archive: and there after the switch", (await titles(page, "#cols")).includes("Plan the gifting campaign"));
    check("archive both ribbons: no script errors", errors.length === 0, errors);
    await ctx.close();
    // a manager who may not see sensitive tasks, or the other ribbon, does not get them
    seedArchive();
    mock.archive("Owner salary review", "Zz Tessa Boss", "2026-12-02T05:00:00.000Z");
    const l = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, hash: "#/archive" });
    await l.page.waitForSelector("#archive-list");
    check("archive: a floor manager's archive holds floor tasks only", (await archRows(l.page)).length === 3 && !(await archRows(l.page)).some((t) => /salary|gifting/.test(t)));
    await l.ctx.close();
  });

  await run("archive russian", async () => {
    seedArchive();
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead", keep: true, lang: "ru" });
    check("archive (RU): the tab is Архив", (await page.textContent("#tab-archive")) === "Архив");
    await openMenu(page);
    check("archive (RU): and the menu's section", (await page.textContent("#kit-menu [data-part=sections] a[href='#/archive']")) === "Архив");
    await closeMenu(page);
    await page.click("#tab-archive"); await archList(page);
    check("archive (RU): the heading, the row and the button", (await page.textContent("h1.title")) === "Архив" && (await page.textContent("#archive-list .task .tag.line")) === "Бутик · Сервис"
      && (await page.textContent("#archive-list .task .arch")) === "Отправлено в архив: Zz Lena Lead, 9 дек 2026" && (await page.textContent("#archive-list .task .restore")) === "Вернуть"
      && (await page.textContent("#archive-list .task >> nth=1 >> .who")) === "Без ответственного" && (await page.textContent("#archive-list .task >> nth=2 >> .arch")) === "В архиве", await page.textContent("#archive-list"));
    await page.click("#archive-list .task .task-open"); await page.waitForSelector("#panel-archived");
    check("archive (RU): the panel's line and button", (await page.textContent("#panel-archived span")) === "Задача в архиве. Верните её, чтобы изменить." && (await page.textContent("#panel-restore")) === "Вернуть");
    await page.click("#panel-restore"); await page.waitForSelector("#task-panel", { state: "detached" });
    check("archive (RU): Задача возвращена.", (await toastText(page)) === "Задача возвращена.");
    mock.PASSCODES.lead.manage = false;
    await page.click("#archive-list .task .restore");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("archive (RU): a refusal is in Russian", (await toastText(page)) === "Убрать задачу в архив может только руководитель.");
    mock.PASSCODES.lead.manage = true;
    await page.click("#archive-list .task .restore"); await page.waitForFunction(() => document.querySelectorAll("#archive-list .task").length === 1);
    await page.click("#archive-list .task .restore"); await page.waitForSelector("#archive-empty");
    check("archive (RU): the empty state", (await page.textContent("#archive-empty")) === "В архиве пусто.");
    check("archive (RU): the words for the load, the cap line and the service's refusal", await page.evaluate(() => tr("Loading the archive…") === "Загружаю архив…" && tr("Showing the latest {n} of {total}.", { n: 200, total: 203 }) === "Показаны последние 200 из 203."
      && tr("Only a manager can see the archive.") === "Архив виден только руководителю."));
    await go(page, "#/team");
    await page.click(".task:has-text('Check the strap order') .task-open"); await page.waitForSelector("#panel-archive");
    check("archive (RU): the button that archives is still В архив", (await page.textContent("#panel-archive")) === "В архив");
    check("archive russian: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  for (const [w, h, label] of [[390, 844, "phone 390"], [820, 1180, "iPad portrait"]]) {
    await run("archive layout " + label, async () => {
      seedArchive();
      mock.tasks.find((t) => t.title === "Check the strap order").title = "Check the strap order with the supplier and write back to the workshop before the end of the month";
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "lead", keep: true, touch: true, hash: "#/archive" });
      await page.waitForSelector("#archive-list");
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map((x) => (x.textContent || x.id || x.className).trim().slice(0, 24)));
      check("archive " + label + ": the list does not scroll sideways", await noHScroll(page));
      check("archive " + label + ": everything to tap is 44 px", (await small("#app button, #app a.kit-tab")).length === 0, await small("#app button, #app a.kit-tab"));
      check("archive " + label + ": Restore stays inside its row", await page.$$eval("#archive-list .task", (ns) => ns.every((n) => { const a = n.getBoundingClientRect(), b = n.querySelector(".restore").getBoundingClientRect(); return b.right <= a.right + 1 && b.left >= a.left; })));
      await page.click("#archive-list .task .task-open"); await page.waitForSelector("#panel-archived");
      check("archive " + label + ": the read-only panel fits, its Restore 44 px", await page.$eval("#task-panel .panel", (n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1; })
        && (await small("#task-panel button")).length === 0, await small("#task-panel button"));
      await shot(page, "t13-archive-panel-" + w);
      await page.click("#panel-close");
      await shot(page, "t13-archive-" + w);
      check("archive layout " + label + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }

  // ---- the suggestions inbox is gone (the database has none since 20261218), and so is the old modal's styling
  await run("no inbox", async () => {
    const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const page_src = src("app.js") + src("template.html"), api_src = src(path.join("api", "index.ts"));
    check("no inbox: the page's source does not name it", !/inbox|suggestions drafted|\.sug\b|sug-act/i.test(page_src));
    check("no inbox: the service has no inbox action and calls no inbox function", !/inbox/i.test(api_src) && /action === "archived"/.test(api_src) && /call\("tsk_archived", \{ p_user: name \}\)/.test(api_src));
    check("no inbox: the old modal's styles and selector are gone, the panel's stay", !/modal-wrap/.test(page_src) && /\.panel-wrap/.test(src("app.js")));
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    check("no inbox: no Inbox tab on Backoffice, for the login that had it", !(await page.$("#tab-inbox")) && !/Inbox/.test(await page.textContent(".kit-tabs")));
    await go(page, "#/inbox");
    check("no inbox: its old address shows My tasks", (await page.textContent("h1.title")) === "My tasks" && !(await page.$("#screen-inbox")));
    check("no inbox: the page keeps no inbox state and calls no inbox action", await page.evaluate(() => !("inbox" in S)) && !mock.calls.some((c) => /inbox/.test(c.action)));
    const refused = await page.evaluate(() => api("inbox").then(() => "answered", (e) => e.status));
    check("no inbox: the stand-in service does not know the action", refused === 400, refused);
    check("no inbox: no script errors", errors.length === 0, errors);
    await ctx.close();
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

  // ------------------------------------------- U1-2: typing in the comment box and the "Add a step" field survives
  // Both live in the panel's state (memory only): a redraw puts them back with the focus and the caret; they count as
  // unsaved typing; Save never sends a comment and stays open while one is pending; Send clears only what it sent.
  await run("typing survives", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead" });
    const t0 = mock.tasks[0].task_id, t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
    const openId = async (id) => { await page.evaluate((i) => openTask(i), id); await page.waitForSelector("#task-form"); await page.waitForSelector("#t-comment"); };
    const vals = () => page.evaluate(() => [document.querySelector("#t-comment") ? document.querySelector("#t-comment").value : null, document.querySelector("#t-step") ? document.querySelector("#t-step").value : null]);
    const same = (v, c, s) => v[0] === c && v[1] === s;
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay";
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const C = "Zz the client said Friday", ST = "Zz bring the polish";
    // in both typing orders: the comment then the step, the step then the comment
    for (const [order, first, second] of [["comment first", ["#t-comment", C], ["#t-step", ST]], ["step first", ["#t-step", ST], ["#t-comment", C]]]) {
      await openId(t0);
      if (order === "comment first") {
        await page.fill("#t-comment", C);
        // add a step, then remove it: the comment stays
        await page.fill("#t-step", "Zz extra step"); await page.click("#t-step-add");
        await page.click(".steps .step:has-text('Zz extra step') .step-x");
        check("typing: " + order + ": adding and removing a step keeps the comment", same(await vals(), C, ""), await vals());
        await page.fill("#t-step", ST);
      } else { await page.fill(...first); await page.fill(...second); }
      // a redraw from elsewhere (removing a saved step)
      await page.click(".steps .step >> nth=0 >> .step-x");
      check("typing: " + order + ": removing a step keeps both texts", same(await vals(), C, ST), await vals());
      // a tick answered while the person types on: the text, the focus and the caret come back
      mock.delay.tick = 300;
      await page.check(".steps .step >> nth=0 >> input");
      await page.focus("#t-comment");
      await page.evaluate(() => { const n = document.querySelector("#t-comment"); n.setSelectionRange(3, 5); });
      await page.waitForFunction(() => S.panel && S.panel.task && S.panel.task.checklist.some((c) => c.done && c.body === "Call"));
      await page.waitForTimeout(50);
      delete mock.delay.tick;
      const fc = await page.evaluate(() => { const a = document.activeElement; return [a && a.id, a && a.selectionStart, a && a.selectionEnd]; });
      check("typing: " + order + ": a tick answered meanwhile keeps both texts", same(await vals(), C, ST), await vals());
      check("typing: " + order + ": and puts the focus and the caret back where they were", fc[0] === "t-comment" && fc[1] === 3 && fc[2] === 5, fc);
      // a failed validation
      await page.fill("#t-title", ""); await page.click("#panel-save");
      await page.waitForSelector("#panel-err:not([hidden])");
      check("typing: " + order + ": a failed validation keeps both texts", same(await vals(), C, ST) && callsOf("save").length === 0, await vals());
      // cancel closing
      await page.click("#panel-close"); await cfInfo(page); await no(page);
      check("typing: " + order + ": Stay on closing keeps both texts", same(await vals(), C, ST), await vals());
      await page.click("#panel-close"); await cfInfo(page); await yes(page);
      await page.waitForSelector("#task-panel", { state: "detached" });
      await openId(t0);
      check("typing: " + order + ": Leave drops both texts", same(await vals(), "", ""), await vals());
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    }
    // only a comment, or only a step, counts as unsaved typing: every way out asks
    for (const [what, sel] of [["a comment", "#t-comment"], ["a step", "#t-step"]]) {
      await openId(t0);
      await page.fill(sel, "Zz pending");
      check("typing: " + what + " alone: beforeunload is prevented", (await unloadPrevented()) === true);
      for (const [name, how] of [["×", () => page.click("#panel-close")], ["the scrim", () => page.click(".panel-scrim", { position: { x: 10, y: 10 } })],
        ["Escape", async () => { await page.focus(sel); await page.keyboard.press("Escape"); }],
        ["opening another task", () => page.evaluate((i) => { openTask(i); }, t1)]]) {
        await how();
        const q = await cfInfo(page);
        check("typing: " + what + " alone: " + name + " asks", kitQ(q) && (await confirms()) === 1, q);
        await no(page);
        check("typing: " + what + " alone: Stay on " + name + " keeps it", (await page.inputValue(sel)) === "Zz pending" && (await page.evaluate((id) => S.panel.task.task_id === id, t0)));
      }
      await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
      const before = await page.evaluate(() => location.hash);
      await page.goBack().catch(() => {});
      check("typing: " + what + " alone: Back asks", kitQ(await cfInfo(page)));
      await no(page); await page.waitForTimeout(100);
      check("typing: " + what + " alone: Stay on Back keeps it and the address", (await page.inputValue(sel)) === "Zz pending" && (await page.evaluate(() => location.hash)) === before);
      await page.click("#panel-close"); await cfInfo(page); await yes(page);
      await page.waitForSelector("#task-panel", { state: "detached" });
      check("typing: " + what + " alone: after Leave nothing is dirty", (await unloadPrevented()) === false);
    }
    // a failed Send keeps everything
    await openId(t0);
    const nComments = () => page.$$eval(".comment-list .comment", (n) => n.length);
    const c0 = await nComments();
    await page.fill("#t-comment", "Zz will fail"); await page.fill("#t-step", "Zz step kept");
    mock.failNext = "comment";
    await page.click("#t-comment-send");
    await page.waitForFunction(() => !document.querySelector("#t-comment-send").disabled);
    check("typing: a failed Send keeps the comment and the step, says why, and Send works again", same(await vals(), "Zz will fail", "Zz step kept") && (await toastText(page)) === "Something went wrong on the server." && (await nComments()) === c0);
    // typing during Send stays; a redraw meanwhile does not wake Send (one request only)
    mock.delay.comment = 500; mock.delay.tick = 50;
    await page.fill("#t-comment", "Zz part one");
    const sends0 = callsOf("comment").length;
    await page.click("#t-comment-send");
    await page.focus("#t-comment"); await page.keyboard.press("End"); await page.keyboard.type(" and part two");
    await page.check(".steps .step >> nth=1 >> input");
    await page.waitForTimeout(150);
    check("typing: while Send runs, Send stays disabled after a redraw", await page.isDisabled("#t-comment-send"));
    await page.click("#t-comment-send", { force: true }).catch(() => {});
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 1);
    await page.waitForTimeout(100);
    delete mock.delay.comment; delete mock.delay.tick;
    check("typing: Send clears only the text it sent; what was typed meanwhile stays", (await page.inputValue("#t-comment")) === "and part two" && (await page.inputValue("#t-step")) === "Zz step kept", await vals());
    check("typing: one comment request, the comment as sent", callsOf("comment").length === sends0 + 1 && callsOf("comment").slice(-1)[0].body === "Zz part one"
      && (await page.textContent(".comment-list .comment >> nth=-1")).includes("Zz part one"));
    // typing put in front of the text on its way: only the sent part leaves the box
    mock.delay.comment = 400;
    await page.fill("#t-comment", "Zz head");
    await page.click("#t-comment-send");
    await page.focus("#t-comment"); await page.keyboard.press("Home"); await page.keyboard.type("Zz before "); await page.keyboard.press("End"); await page.keyboard.type(" and after");
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 2);
    await page.waitForTimeout(50);
    check("typing: text typed before the part on its way stays, the sent part leaves", (await page.inputValue("#t-comment")) === "Zz before and after", await page.inputValue("#t-comment"));
    // the part on its way was itself changed: the box is kept as it is
    await page.fill("#t-comment", "Zz edit me");
    await page.click("#t-comment-send");
    await page.fill("#t-comment", "Zz edit you");
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 3);
    await page.waitForTimeout(50);
    delete mock.delay.comment;
    check("typing: the sent part changed meanwhile: the box is kept", (await page.inputValue("#t-comment")) === "Zz edit you" && callsOf("comment").slice(-1)[0].body === "Zz edit me", await page.inputValue("#t-comment"));
    await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    // Save with pending text: the task is saved, the panel stays, the lines say what is pending; Save never sends a comment
    await openId(t0);
    await page.click("#t-status [data-v=waiting]");
    await page.fill("#t-comment", "Zz not yet"); await page.fill("#t-step", "Zz half step");
    const saves0 = callsOf("save").length, sends1 = callsOf("comment").length;
    await page.click("#panel-save");
    await page.waitForSelector("#t-comment-pending");
    check("typing: Save with pending text saves the task and stays open", callsOf("save").length === saves0 + 1 && callsOf("comment").length === sends1 && !!(await page.$("#task-panel"))
      && mock.tasks[0].status === "waiting" && (await toastText(page)) === "Saved.");
    check("typing: the lines say 'Comment not sent yet' and 'Step not added yet'", (await page.textContent("#t-comment-pending")) === "Comment not sent yet" && (await page.textContent("#t-step-pending")) === "Step not added yet");
    check("typing: the texts stay, and the saved form is the new baseline", same(await vals(), "Zz not yet", "Zz half step") && await page.isDisabled("#panel-save")
      && (await page.evaluate(() => formKey(S.panel.form) === S.panel.orig)));
    check("typing: the lines are announced once (role=status) when Save says so", (await page.getAttribute("#t-comment-pending", "role")) === "status" && (await page.getAttribute("#t-step-pending", "role")) === "status");
    await page.evaluate(() => setLang("ru"));
    check("typing: the lines in Russian, the texts kept through the language switch", (await page.textContent("#t-comment-pending")) === "Комментарий ещё не отправлен" && (await page.textContent("#t-step-pending")) === "Шаг ещё не добавлен" && same(await vals(), "Zz not yet", "Zz half step"));
    await page.evaluate(() => setLang("en"));
    await page.check(".steps .step >> nth=0 >> input");
    await page.waitForFunction(() => S.panel.task.checklist[0].done && document.querySelector("#t-comment-pending"));
    check("typing: a redraw keeps the lines but does not announce them again", !!(await page.$("#t-comment-pending")) && !!(await page.$("#t-step-pending"))
      && (await page.getAttribute("#t-comment-pending", "role")) === null && (await page.getAttribute("#t-step-pending", "role")) === null);
    await page.click("#t-step-add");
    check("typing: adding the step takes its line away", !(await page.$("#t-step-pending")) && !!(await page.$("#t-comment-pending")));
    await page.click("#t-comment-send");
    await page.waitForSelector("#t-comment-pending", { state: "detached" });
    check("typing: sending the comment takes its line away", (await page.inputValue("#t-comment")) === "");
    // both sent: new typing gets no line until another Save
    await page.fill("#t-comment", "Zz fresh text"); await page.fill("#t-step", "Zz fresh step");
    await page.uncheck(".steps .step >> nth=0 >> input");
    await page.waitForFunction(() => !S.panel.task.checklist[0].done);
    await page.waitForTimeout(50);
    check("typing: once both are sent or added, new typing shows no 'not sent yet' line", !(await page.$("#t-comment-pending")) && !(await page.$("#t-step-pending")));
    await page.fill("#t-comment", ""); await page.fill("#t-step", "");
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("typing: with nothing pending Save closes the panel, and the step is saved", mock.tasks[0].checklist.some((c) => c.body === "Zz half step"));
    // a new task with a pending step: Save twice makes one task, and the saved steps are not added again
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    await page.fill("#t-title", "Zz one task only");
    await page.fill("#t-step", "Zz saved step"); await page.click("#t-step-add");
    await page.fill("#t-step", "Zz pending step");
    mock.delay.save = 200;
    await page.dblclick("#panel-save");
    await page.waitForSelector("#t-step-pending");
    delete mock.delay.save;
    const made = () => mock.tasks.filter((t) => t.title === "Zz one task only");
    check("typing: a new task with a pending step: one save, the panel stays on the task now saved", made().length === 1 && (await page.evaluate((id) => S.panel && S.panel.task && S.panel.task.task_id === id, made()[0] && made()[0].task_id))
      && (await page.inputValue("#t-step")) === "Zz pending step" && (await toastText(page)) === "Task added.");
    await page.click("#t-priority [data-v=high]");
    await page.click("#panel-save");
    await page.waitForFunction(() => document.querySelector("#panel-save") && document.querySelector("#panel-save").disabled && !S.panel.busy);
    check("typing: a second Save changes that task, it does not make another, and its step is not doubled", made().length === 1 && made()[0].priority === "high"
      && made()[0].checklist.filter((c) => c.body === "Zz saved step").length === 1 && callsOf("save").slice(-1)[0].task.task_id === made()[0].task_id);
    await page.click("#t-step-add"); await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("typing: add the step and save: closed, both steps on the one task", made().length === 1 && made()[0].checklist.map((c) => c.body).join("|") === "Zz saved step|Zz pending step");
    // Archive asks first when text is pending; cancelling keeps it
    await openId(t1);
    await page.fill("#t-comment", "Zz before archive");
    await page.click("#panel-archive");
    check("typing: Archive with pending text asks the unsaved question first", kitQ(await cfInfo(page)));
    await no(page);
    check("typing: Stay: nothing archived, the text stays", callsOf("archive").length === 0 && (await page.inputValue("#t-comment")) === "Zz before archive");
    await page.click("#panel-archive"); await cfInfo(page); await yes(page);
    const aq = await cfInfo(page);
    check("typing: Leave goes on to the archive question", aq.title === "Archive this task?", aq);
    await no(page);
    check("typing: cancelling the archive keeps the text", callsOf("archive").length === 0 && (await page.inputValue("#t-comment")) === "Zz before archive");
    await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    // Send finishing during Save, in both orders: one comment, the task saved
    const rowMeta = () => page.textContent(".task:has-text('Count the showcase stock') .task-meta");
    for (const [label, dc, ds, st, stl] of [["Send ends after Save", 500, 100, "waiting", "Waiting"], ["Send ends before Save", 100, 500, "in_progress", "In progress"]]) {
      await openId(t1);
      await page.click("#t-status [data-v=" + st + "]");
      const before = (await page.$$eval(".comment-list .comment", (n) => n.length));
      const s0 = callsOf("comment").length;
      mock.delay.comment = dc; mock.delay.save = ds;
      await page.fill("#t-notes", "Zz notes " + label);
      await page.fill("#t-comment", "Zz during save " + label);
      await page.click("#t-comment-send"); await page.click("#panel-save");
      if (dc > ds) {
        await page.waitForFunction(() => S.panel && !S.panel.busy && document.querySelector("#t-comment-pending"));
        check("typing: " + label + ": while the comment is on its way the line says 'Sending…', not 'not sent yet'", (await page.textContent("#t-comment-pending")) === "Sending…", await page.textContent("#t-comment-pending"));
      }
      await page.waitForTimeout(800);
      check("typing: " + label + ": the list row shows the status as saved", (await rowMeta()).includes(stl) && (await page.evaluate((a) => S.doc.tasks.find((t) => t.task_id === a[0]).status === a[1], [t1, st])), await rowMeta());
      if (dc > ds) check("typing: " + label + ": the panel keeps the task as saved", await page.evaluate((st) => S.panel.task.status === st, st));
      delete mock.delay.comment; delete mock.delay.save;
      // Send ends first: nothing is pending when Save lands, so the panel closes; it is opened again to look
      if (dc < ds) { await page.waitForSelector("#task-panel", { state: "detached" }); await openId(t1); }
      const shown = await page.$$eval(".comment-list .comment p", (n) => n.map((x) => x.textContent));
      check("typing: " + label + ": one comment request, shown once, the task saved", callsOf("comment").length === s0 + 1 && shown.filter((x) => x === "Zz during save " + label).length === 1
        && shown.length === before + 1 && mock.tasks.find((t) => t.task_id === t1).notes === "Zz notes " + label, shown);
      check("typing: " + label + ": the box is empty, nothing pending: × closes at once", (await page.inputValue("#t-comment")) === "" && !(await page.$("#t-comment-pending")));
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    }
    // A step pending, Save held on its way, a comment sent meanwhile that lands first: Save's older answer does not take it away
    {
      await openId(t1);
      const before = await page.$$eval(".comment-list .comment", (n) => n.length);
      const rowN = () => page.evaluate((i) => S.doc.tasks.find((t) => t.task_id === i).comments, t1);
      const n0 = await rowN();
      const s0 = callsOf("comment").length;
      await page.fill("#t-notes", "Zz notes held save");
      await page.fill("#t-step", "Zz step held save");
      mock.delay.save = 700;
      await page.click("#panel-save");
      await page.waitForFunction(() => S.panel && S.panel.busy);
      await page.fill("#t-comment", "Zz sent during held save");
      await page.click("#t-comment-send");
      await page.waitForFunction(() => S.panel && S.panel.sending === null && S.panel.busy && document.querySelector("#t-comment").value === "");
      await page.waitForFunction(() => S.panel && !S.panel.busy);
      delete mock.delay.save;
      const shown = await page.$$eval(".comment-list .comment p", (n) => n.map((x) => x.textContent));
      check("typing: held Save landing after a comment: the panel keeps the comment in its list and count",
        shown.filter((x) => x === "Zz sent during held save").length === 1 && shown.length === before + 1 && (await page.evaluate(() => S.panel.task.comments)) === before + 1, shown);
      check("typing: held Save landing after a comment: the comment box stays empty, nothing said pending for it, one request",
        (await page.inputValue("#t-comment")) === "" && callsOf("comment").length === s0 + 1 && (await page.evaluate(() => !S.panel.told.comment && S.panel.told.step)));
      check("typing: held Save landing after a comment: the list row's comment count is not lowered", (await rowN()) === n0 + 1
        && (await page.textContent(".task:has-text('Count the showcase stock') .task-meta")).includes((n0 + 1) + " comment"), [n0, await rowN()]);
      check("typing: held Save landing after a comment: the task saved", mock.tasks.find((t) => t.task_id === t1).notes === "Zz notes held save" && (await page.evaluate(() => S.panel.task.notes)) === "Zz notes held save");
      await page.fill("#t-step", "");
      await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    }
    // Send finishing after switching tasks: nothing lands in the other task, and the comment is not sent twice
    await openId(t0);
    const s2 = callsOf("comment").length;
    mock.delay.comment = 500;
    await page.fill("#t-comment", "Zz late comment");
    await page.click("#t-comment-send");
    await page.evaluate((i) => { openTask(i); }, t1);
    await cfInfo(page); await yes(page);
    await page.waitForFunction((i) => S.panel && S.panel.task && S.panel.task.task_id === i, t1);
    await page.waitForTimeout(700);
    delete mock.delay.comment;
    check("typing: Send ending after a switch: the other task shows neither the comment nor the text", (await page.inputValue("#t-comment")) === ""
      && !(await page.$$eval(".comment-list .comment p", (n) => n.map((x) => x.textContent))).includes("Zz late comment") && (await page.evaluate((i) => S.panel.task.task_id === i, t1)));
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    await openId(t0);
    check("typing: and the first task has it once, sent once", callsOf("comment").length === s2 + 1 && (await page.$$eval(".comment-list .comment p", (n) => n.filter((x) => x.textContent === "Zz late comment").length)) === 1);
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });
    // Send still on its way, then Archive: the late answer does not bring the task back
    await openId(t1);
    mock.delay.comment = 2500;
    await page.fill("#t-comment", "Zz late archive");
    await page.click("#t-comment-send");
    await page.click("#panel-archive"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => { const d = document.querySelector(".kit-confirm .kit-dlg-title"); return d && d.textContent === "Archive this task?"; });
    await yes(page);
    await page.waitForSelector("#task-panel", { state: "detached" });
    await page.waitForTimeout(2600);
    delete mock.delay.comment;
    const inMy = (await titles(page, "main")).includes("Count the showcase stock");
    await go(page, "#/team");
    const inTeam = (await titles(page, "main")).includes("Count the showcase stock");
    await go(page, "#/my");
    check("typing: Send answered after Archive: the task is in neither My tasks nor Team", mock.tasks.find((t) => t.task_id === t1).archived && !inMy && !inTeam
      && !(await page.evaluate((i) => S.doc.tasks.some((t) => t.task_id === i), t1)), [inMy, inTeam]);
    check("typing: nothing typed is written to browser storage", await page.evaluate(() => { const all = []; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) all.push(s.getItem(s.key(i))); return !all.some((v) => /Zz (the client|bring|pending|will fail|part|not yet|half|late|before archive)/.test(v || "")); }));
    check("typing survives: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ------------------------------------------- UX-03 (GPT): Send keeps every edit made while it runs; Save keeps typing
  // made while it runs; the toast stays off the open panel's fields; Archive's two questions keep every draft.
  await run("ux-03", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead" });
    const t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
    const openId = async (id) => { await page.evaluate((i) => openTask(i), id); await page.waitForSelector("#task-form"); await page.waitForSelector("#t-comment"); };
    const nC = () => page.$$eval(".comment-list .comment", (n) => n.length);
    await openId(t1);
    // F7: the text sent, then edits while it is on its way (keyboard, as a person types); what the box must hold after it lands
    const key = (k) => async () => { await page.keyboard.press(k); };
    const type = (s) => async () => { await page.keyboard.type(s); };
    const fill = (s) => async () => { await page.fill("#t-comment", s); };
    // a change made by script (undo, autocorrect, an IME commit): no selection to go by, only the text before and after
    const script = (s) => async () => { await page.evaluate((v) => { const n = document.querySelector("#t-comment"); n.value = v; n.dispatchEvent(new Event("input", { bubbles: true })); }, s); };
    const cases = [
      ["GPT's case: the whole text replaced by one holding the sent text", "OK", [fill("BOOK pickup")], "BOOK pickup"],
      ["the whole text replaced with the keyboard", "OK", [key("Control+A"), type("BOOK pickup")], "BOOK pickup"],
      ["the same text typed again after it", "OK", [key("End"), type(" OK OK")], "OK OK"],
      ["the same text typed again in front of it", "OK", [key("Home"), type("OK ")], "OK "],
      ["a letter typed in front that repeats its first letter", "OK", [key("Home"), type("O")], "O"],
      ["a letter typed inside the sent text", "OK", [key("Home"), key("ArrowRight"), type("O")], "OOK"],
      ["the sent text's last letter deleted and typed again", "OK", [key("End"), key("Backspace"), type("K")], "OK"],
      ["a new line and more text after it", "OK", [key("End"), key("Enter"), type("next")], "next"],
      ["a space added inside the sent text", "OK OK", [key("Home"), key("ArrowRight"), key("ArrowRight"), type(" ")], "OK  OK"],
      ["typed in front and after", "head", [key("Home"), type("Zz before "), key("End"), type(" and after")], "Zz before and after"],
      ["nothing typed", "OK", [], ""],
      // P3-1: by script, text added at the sent text's edge cannot be placed for sure: the box is kept exactly
      ["a change by script from \"a\" to \"a ba\"", "a", [script("a ba")], "a ba"],
      // P3-2: the blank after the sent text goes only when it stood at the start or after a blank
      ["a letter typed right in front and a blank and a word after", "OK", [key("Home"), type("x"), key("End"), type(" y")], "x y"],
    ];
    for (const [label, sent, edits, want] of cases) {
      await page.fill("#t-comment", sent);
      await page.focus("#t-comment");
      const c0 = await nC();
      mock.delay.comment = 400;
      await page.click("#t-comment-send");
      await page.focus("#t-comment");
      for (const e of edits) await e();
      await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c0 + 1);
      delete mock.delay.comment;
      const v = await page.inputValue("#t-comment");
      check("ux-03 send: " + label + ": the box holds " + JSON.stringify(want), v === want && callsOf("comment").slice(-1)[0].body === sent, v);
    }
    // a failed Send: the text is kept exactly, with what was typed meanwhile
    await page.fill("#t-comment", "OK");
    mock.delay.comment = 400; mock.failNext = "comment";
    const c1 = await nC();
    await page.click("#t-comment-send");
    await page.focus("#t-comment"); await page.keyboard.press("Home"); await page.keyboard.type("OK ");
    await page.waitForFunction(() => !document.querySelector("#t-comment-send").disabled);
    delete mock.delay.comment;
    check("ux-03 send: a failed Send keeps the text exactly, with what was typed meanwhile", (await page.inputValue("#t-comment")) === "OK OK" && (await nC()) === c1, await page.inputValue("#t-comment"));
    // after a failed Send, a second Send of the whole text clears it all
    await page.click("#t-comment-send");
    await page.waitForFunction((n) => document.querySelectorAll(".comment-list .comment").length === n, c1 + 1);
    check("ux-03 send: then Send again: the whole text goes and the box is empty", (await page.inputValue("#t-comment")) === "" && callsOf("comment").slice(-1)[0].body === "OK OK");
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });

    // F8: typing into the form while Save runs, with nothing pending: the panel stays, dirty against what was saved
    await openId(t1);
    await page.fill("#t-title", "Zz First title");
    mock.delay.save = 400;
    await page.click("#panel-save");
    await page.fill("#t-title", "Zz Unsent title");
    await page.waitForTimeout(700);
    delete mock.delay.save;
    const st = await page.evaluate(() => S.panel && !S.panel.busy ? { title: document.querySelector("#t-title") && document.querySelector("#t-title").value, dirty: panelDirty(),
      saveOn: !document.querySelector("#panel-save").disabled, base: S.panel.orig === formKey(formOf(S.panel.task)), taskTitle: S.panel.task.title } : null);
    check("ux-03 save: a title typed while Save runs: the panel stays open with it, Save on", !!st && st.title === "Zz Unsent title" && st.dirty && st.saveOn, st);
    check("ux-03 save: a line under Save says the changes made while saving are not saved yet", (await page.textContent("#t-save-pending").catch(() => null)) === "Changes made while saving are not saved yet"
      && (await page.getAttribute("#t-save-pending", "role").catch(() => null)) === "status");
    await page.evaluate(() => setLang("ru"));
    check("ux-03 save: the line in Russian", (await page.textContent("#t-save-pending").catch(() => null)) === "Изменения, сделанные во время сохранения, ещё не сохранены");
    await page.evaluate(() => setLang("en"));
    check("ux-03 save: the saved task is the clean baseline", !!st && st.base && st.taskTitle === "Zz First title" && mock.tasks.find((t) => t.task_id === t1).title === "Zz First title" && (await toastText(page)) === "Saved.", st);
    await page.click("#panel-close");
    const q = await cfInfo(page);
    check("ux-03 save: closing then asks the unsaved question", q.title === "Leave without saving?", q);
    await no(page);
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("ux-03 save: a second Save saves the newer title and closes", mock.tasks.find((t) => t.task_id === t1).title === "Zz Unsent title");
    // a step added to the checklist while Save runs
    await openId(t1);
    await page.fill("#t-notes", "Zz notes before the step");
    mock.delay.save = 400;
    await page.click("#panel-save");
    await page.fill("#t-step", "Zz step during save"); await page.click("#t-step-add");
    await page.waitForTimeout(700);
    delete mock.delay.save;
    const st2 = await page.evaluate(() => S.panel && !S.panel.busy ? { steps: S.panel.form.checklist.map((c) => [c.body, c.item_id]), dirty: panelDirty(), shown: !!document.querySelector("#task-panel"),
      notes: document.querySelector("#t-notes").value } : null);
    check("ux-03 save: a step added while Save runs: the panel stays with the step, not yet saved", !!st2 && st2.shown && st2.dirty && st2.steps.some((s) => s[0] === "Zz step during save" && s[1] === null)
      && st2.notes === "Zz notes before the step" && mock.tasks.find((t) => t.task_id === t1).notes === "Zz notes before the step"
      && !mock.tasks.find((t) => t.task_id === t1).checklist.some((c) => c.body === "Zz step during save"), st2);
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    check("ux-03 save: Save again: the step is saved once and the panel closes", mock.tasks.find((t) => t.task_id === t1).checklist.filter((c) => c.body === "Zz step during save").length === 1);
    // nothing typed while Save runs: it closes as before
    await openId(t1);
    await page.fill("#t-notes", "Zz plain save");
    mock.delay.save = 200;
    await page.click("#panel-save");
    await page.waitForSelector("#task-panel", { state: "detached" });
    delete mock.delay.save;
    check("ux-03 save: nothing typed while Save runs: the panel closes", mock.tasks.find((t) => t.task_id === t1).notes === "Zz plain save");
    // Save staying open only for a pending comment says nothing about changes made while saving
    await openId(t1);
    await page.fill("#t-notes", "Zz save with a comment"); await page.fill("#t-comment", "Zz comment kept");
    await page.click("#panel-save");
    await page.waitForSelector("#t-comment-pending");
    check("ux-03 save: open for a pending comment only: no 'changes made while saving' line", !(await page.$("#t-save-pending")));
    await page.fill("#t-comment", "");
    await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });

    // Archive's two questions: cancelling either keeps every draft (a field, a pending step, a pending comment)
    await openId(t1);
    const drafts = () => page.evaluate(() => [document.querySelector("#t-title").value, document.querySelector("#t-step").value, document.querySelector("#t-comment").value]);
    await page.fill("#t-title", "Zz archive draft title"); await page.fill("#t-step", "Zz archive draft step"); await page.fill("#t-comment", "Zz archive draft comment");
    const want = JSON.stringify(["Zz archive draft title", "Zz archive draft step", "Zz archive draft comment"]);
    const a0 = callsOf("archive").length;
    await page.click("#panel-archive"); await cfInfo(page); await no(page);
    check("ux-03 archive: Stay on the unsaved question keeps every draft", JSON.stringify(await drafts()) === want && callsOf("archive").length === a0, await drafts());
    await page.click("#panel-archive"); await cfInfo(page); await yes(page);
    const aq = await cfInfo(page);
    await no(page);
    check("ux-03 archive: Cancel on the archive question keeps every draft", aq.title === "Archive this task?" && JSON.stringify(await drafts()) === want && callsOf("archive").length === a0 && !!(await page.$("#task-panel")), await drafts());
    await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
    check("ux-03: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The "Saved." toast while the panel stays open: never over the panel's fields (portrait iPad, and a phone)
  for (const [w, h] of [[768, 1024], [744, 1133], [390, 844]]) {
    await run("ux-03 toast " + w, async () => {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "lead" });
      const t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
      await page.evaluate((i) => openTask(i), t1); await page.waitForSelector("#t-comment");
      await page.click("#t-status [data-v=waiting]");
      await page.fill("#t-comment", "Zz not sent");
      await page.click("#panel-save");
      await page.waitForSelector("#t-comment-pending");
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const box = (n) => { const b = n.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
        const t = document.querySelector("#toast"), tb = box(t);
        const fields = [...document.querySelectorAll("#task-panel input, #task-panel textarea, #task-panel select, #task-panel button, #t-comment-pending, #t-step-pending")]
          .filter((n) => n.getClientRects().length && n.id !== "panel-close");
        const vh = window.innerHeight;
        return { shown: t.classList.contains("show") && getComputedStyle(t).opacity === "1" && t.textContent === "Saved.",
          inView: tb.t >= 0 && tb.b <= vh && tb.l >= 0 && tb.r <= window.innerWidth,
          comment: hit(tb, box(document.querySelector("#t-comment"))) || hit(tb, box(document.querySelector("#t-comment-pending"))),
          // a field under the toast that is in sight there (not scrolled under the panel's heading)
          over: fields.filter((n) => { const b = box(n); if (!(b.b > 0 && b.t < vh && hit(tb, b))) return false;
            const x = (Math.max(b.l, tb.l) + Math.min(b.r, tb.r)) / 2, y = (Math.max(b.t, tb.t) + Math.min(b.b, tb.b)) / 2, top = document.elementFromPoint(x, y);
            return !!top && (n === top || n.contains(top)); }).map((n) => n.id || n.className || n.tagName),
          commentInView: box(document.querySelector("#t-comment")).b <= vh, toast: tb };
      });
      check("ux-03 toast " + w + ": 'Saved.' is shown, in view", r.shown && r.inView, r);
      check("ux-03 toast " + w + ": it does not cover the comment box or its 'not sent yet' line", !r.comment, r);
      check("ux-03 toast " + w + ": it covers none of the panel's fields or buttons", r.over.length === 0, r);
      const cl = await page.evaluate(() => { const a = document.querySelector("#toast").getBoundingClientRect(), b = document.querySelector("#panel-close").getBoundingClientRect();
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom ? [a.left, a.right, b.left, b.right] : null; });
      check("ux-03 toast " + w + ": it does not cover the close button", !cl, cl);
      // scrolled the other way: still over none of them
      await page.evaluate(() => { document.querySelector("#task-panel .panel").scrollTop = 0; });
      await page.waitForTimeout(50);
      const r2 = await page.evaluate(() => {
        const box = (n) => n.getBoundingClientRect();
        const tb = box(document.querySelector("#toast")), vh = window.innerHeight;
        return [...document.querySelectorAll("#task-panel input, #task-panel textarea, #task-panel select, #task-panel button")].filter((n) => n.getClientRects().length && n.id !== "panel-close")
          .filter((n) => { const b = box(n); if (!(b.bottom > 0 && b.top < vh && tb.left < b.right && b.left < tb.right && tb.top < b.bottom && b.top < tb.bottom)) return false;
            const top = document.elementFromPoint((Math.max(b.left, tb.left) + Math.min(b.right, tb.right)) / 2, (Math.max(b.top, tb.top) + Math.min(b.bottom, tb.bottom)) / 2);
            return !!top && (n === top || n.contains(top)); }).map((n) => n.id || n.tagName);
      });
      check("ux-03 toast " + w + ": with the panel scrolled to the top, still over none of them", r2.length === 0, r2);
      // with no panel open the toast is where the kit puts it: centred at the bottom
      await page.click("#panel-close"); await cfInfo(page); await yes(page); await page.waitForSelector("#task-panel", { state: "detached" });
      await page.evaluate(() => toast("Zz plain"));
      const c = await page.evaluate(() => { const b = document.querySelector("#toast").getBoundingClientRect(); return [Math.abs((b.left + b.right) / 2 - window.innerWidth / 2) < 2, Math.abs(window.innerHeight - b.bottom - 24) < 2]; });
      check("ux-03 toast " + w + ": with no panel, the kit's place: centred at the bottom", c[0] && c[1], c);
      check("ux-03 toast " + w + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }
  // A long error in Russian on a phone with the panel open: one line over the heading, never down over the Title field;
  // the whole text is still there for a reader and in the title. The panel scrolls a field into view below the heading.
  await run("ux-03 toast long error 390", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "lead", lang: "ru" });
    const t1 = mock.tasks.find((t) => t.title === "Count the showcase stock").task_id;
    await page.evaluate((i) => openTask(i), t1); await page.waitForSelector("#t-title");
    const long = "Не удалось сохранить задачу: сервер не ответил вовремя. Проверьте соединение с интернетом и попробуйте ещё раз через минуту.";
    await page.evaluate((m) => toast(m, true), long);
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => {
      const box = (n) => n.getBoundingClientRect(), t = document.querySelector("#toast"), tb = box(t), hb = box(document.querySelector("#task-panel .panel-head"));
      const ti = box(document.querySelector("#t-title")), cb = box(document.querySelector("#panel-close"));
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return { text: t.textContent, title: t.getAttribute("title"), h: tb.height, headBottom: hb.bottom, bottom: tb.bottom, overTitle: hit(tb, ti), overClose: hit(tb, cb), ell: getComputedStyle(t).textOverflow };
    });
    check("ux-03 toast long error 390: the whole text is kept (text and title)", r.text === long && r.title === long, r);
    check("ux-03 toast long error 390: one line, within the heading, ellipsis", r.bottom <= r.headBottom + 1 && r.h < 48 && r.ell === "ellipsis", r);
    check("ux-03 toast long error 390: over neither the Title field nor the close button", !r.overTitle && !r.overClose, r);
    const sp = await page.evaluate(() => [parseFloat(getComputedStyle(document.querySelector("#task-panel .panel")).scrollPaddingTop) || 0, document.querySelector("#task-panel .panel-head").getBoundingClientRect().height]);
    check("ux-03 panel 390: scroll-padding-top keeps a focused field clear of the sticky heading", sp[0] >= sp[1] - 1, sp);
    check("ux-03 toast long error 390: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("typing and the lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "lead" });
    const t0 = mock.tasks[0].task_id;
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    await page.evaluate((i) => openTask(i), t0); await page.waitForSelector("#t-comment");
    await page.fill("#t-comment", "Zz private note"); await page.fill("#t-step", "Zz private step");
    mock.delay.comment = 500;
    await page.click("#t-comment-send");
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    await page.waitForTimeout(600);
    delete mock.delay.comment;
    check("lock: the panel and the typing are gone, a late answer shows nothing", !(await page.$("#task-panel")) && (await page.evaluate(() => S.panel === null && !document.body.textContent.includes("Zz private"))));
    check("lock: nothing typed is in browser storage", await page.evaluate(() => { const all = []; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) all.push(s.getItem(s.key(i))); return !all.some((v) => /Zz private/.test(v || "")); }));
    await login(page, "rep");
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.doc);
    await page.evaluate((i) => openTask(i), t0); await page.waitForSelector("#t-comment");
    check("lock: another person sees an empty comment box and step field", (await page.inputValue("#t-comment")) === "" && (await page.inputValue("#t-step")) === "" && !(await page.$("#t-comment-pending, #t-step-pending")));
    check("lock: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // ------------------------------------------- links from a task to another tool's page (ui/back.js)
  await run("cross-tool", async () => {
    const ROOT = new URL("../", PAGE_URL).href, CAT = ROOT + "catalogue/", CRM = ROOT + "crm/";
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    // the other tools are a blank page under the same made-up address (the tab's sessionStorage is shared with it)
    for (const u of [CAT, CRM]) await page.route(u + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" }));
    const markNow = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    await page.click(".task:has-text('Send the watch quote') .task-open"); await page.waitForSelector("#t-piece-link");
    const id = await page.evaluate(() => S.panel.id);
    const len = await page.evaluate(() => history.length);
    const to = await page.$eval("#t-piece-link", (a) => a.href);
    await page.click("#t-piece-link"); await page.waitForURL(to);
    const mark = await markNow();
    check("cross-tool: Open in the Catalogue leaves in the same tab and writes the mark (a task)", to === CAT + "#/list?q=ZZ-REF-9" && !!mark && mark.from === "tasks" && mark.thing === "task" && mark.to === to && mark.len === len + 1, JSON.stringify(mark));
    // Back: the task opens again
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.panel && S.panel.form);
    await page.waitForSelector("#task-form");
    check("cross-tool: Back from the Catalogue opens the same task again", (await page.evaluate(() => S.panel.id)) === id && (await page.inputValue("#t-title")) === "Send the watch quote", await page.evaluate(() => S.panel && S.panel.id));
    // the same link again: the step ahead is replaced, the history is no longer, and the mark still fits what the other page will see
    await page.click("#t-piece-link"); await page.waitForURL(to);
    const mark2 = await markNow();
    const there = await page.evaluate(() => [history.length, document.referrer]);
    check("cross-tool: the same link a second time: the mark fits the page it opens (history no longer than it says, the page left named)", !!mark2 && mark2.to === to && there[0] === len + 1 && there[0] <= mark2.len
      && typeof mark2.ref === "string" && (!there[1] || there[1] === mark2.ref.split("#")[0]), JSON.stringify([mark2, there]));
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.panel && S.panel.form);
    await page.waitForSelector("#task-form");
    // a refresh after that does not open it again: what was put aside is used once
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.doc);
    await page.waitForTimeout(200);
    check("cross-tool: a refresh opens no task by itself", !(await page.$("#task-panel")) && (await page.evaluate(() => sessionStorage.getItem("delardi_back_left"))) === null);
    // typing in the task: the question first
    await page.click(".task:has-text('Send the watch quote') .task-open"); await page.waitForSelector("#t-piece-link");
    await page.evaluate(() => sessionStorage.removeItem("delardi_back"));
    await page.fill("#t-title", "Zz typed over");
    await page.click("#t-piece-link");
    const q = await cfInfo(page);
    check("cross-tool: typing in the task: the link asks the kit's question", q.title === "Leave without saving?", JSON.stringify(q));
    await no(page);
    check("cross-tool: Stay keeps the task and the typing, with no mark", (await page.inputValue("#t-title")) === "Zz typed over" && (await markNow()) === null);
    check("cross-tool: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await browser.close();
  console.log(results.join("\n"));
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
