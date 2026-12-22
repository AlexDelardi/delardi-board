// Checks for the Performance page against qa/mock.js, a stand-in for perf-api.
// Run from performance/src after a build:  python3 build.py && node qa/test.js
const { chromium } = require("playwright");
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
async function setup(browser, viewport, opts = {}) {
  if (!opts.keepMock) mock.reset();
  const ctx = await browser.newContext({ viewport, locale: "en-GB", acceptDownloads: false });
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
  // The seasonal decoration follows the calendar. Every test runs with it switched off by the address, so the suite
  // reads the same all year; the season's own tests set the browser's date (opts.now) and leave the address alone.
  if (opts.login !== false) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); sessionStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, [SESSION_KEY, sessionFor(opts.pass || "demo", opts.now)]);
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
  await page.goto(PAGE_URL + (opts.query === undefined ? "?season=off" : opts.query) + (opts.hash || ""));
  if (opts.login !== false) await (opts.wait || loaded)(page);
  return { ctx, page, errors, foreign };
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
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor(pass)]);
  await page.reload();
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
const loaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && S.doc && !S.busy && document.querySelector("main .screen"));
// nothing scrolls sideways: neither the page nor a table inside its own box
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll(".table-wrap")].every((w) => w.scrollWidth <= w.clientWidth + 1));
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
    rows: [...d.querySelectorAll(".kit-change")].map((r) => t(r.querySelector(".kit-change-lbl")) + ": " + (r.querySelector(".kit-change-was") ? t(r.querySelector(".kit-change-was")) + " → " : "") + t(r.querySelector(".kit-change-new"))) }; }); };
const confirmOk = async (page) => { await page.waitForSelector(".kit-confirm [data-kit-ok]"); await page.waitForTimeout(350); await page.click(".kit-confirm [data-kit-ok]"); await page.waitForSelector(".kit-confirm", { state: "detached" }); };
const confirmCancel = async (page) => { await page.waitForSelector(".kit-confirm [data-kit-cancel]"); await page.click(".kit-confirm [data-kit-cancel]"); await page.waitForSelector(".kit-confirm", { state: "detached" }); };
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

  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await loaded(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("performance: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=performance", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await loaded(page);
    await page.evaluate(() => { history.replaceState(null, "", "#/piece/zz1"); lockDown(); });
    await handedOver(page);
    check("performance: the idle lock and a refused session keep the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=performance#at=%23%2Fpiece%2Fzz1", await page.evaluate(() => window.__targets));
    await ctx.close();
  });

  await run("gate", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("page: translate=no and the notranslate meta", await page.evaluate(() => document.documentElement.getAttribute("translate") === "no" && !!document.querySelector('meta[name="google"][content="notranslate"]')));
    check("gate: nothing behind a missing session and no data asked for, and the page hands over to the home page's sign-in", await page.evaluate(() => document.querySelector("#app").children.length === 0) && mock.calls.length === 0 && (await gates(page)).join() === "performance");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await page.$("#gate")) && !(await page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await login(page, "floor");
    await handedOver(page);
    check("gate: someone without the right is handed to the home page, which tells it, and nothing is drawn", await page.evaluate(() => document.querySelector("#app").children.length === 0) && (await gates(page)).join() === "performance");
    mock.calls.length = 0;                           // from here on, only what the page asks as it starts with a good session
    await login(page, "demo");
    await loaded(page);
    check("gate: opens on the last month with tickets", (await page.textContent("#screen-month .title")).trim() === "October 2031" && callsOf("month").pop().month === "2031-10");
    check("gate: asks span then the month, nothing else", mock.calls.map((c) => c.action).join() === "ping,span,month", mock.calls.map((c) => c.action).join());
    check("header: tool name, tabs, picker, who is in", (await barTitle(page)) === "Performance Dashboard" && (await page.$$eval(".kit-tab", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Month|Year|Brands|Incentive|Inputs"
      && norm(await page.textContent("header.kit-head [data-part=person]")) === "Demo Director" && !!(await page.$("#month-select")));
    check("header: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("header: 1024 px — wordmark, rule, full name, the currency switch, person, Lock, burger", (await barParts(page)) === "brand,rule,title,switches,person,lock,burger", await barParts(page));
    check("header: the currency switch is in the bar, not in the tab row; no id repeated", !!(await page.$("header.kit-head [data-part=switches] .kit-cur")) && !(await page.$(".kit-tabs .kit-cur")) && !(await page.$("#cur-switch")));
    check("header: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head > .kit-lang")));
    check("name: the top bar and the tab say Performance Dashboard, the nav is named by it", (await barTitle(page)) === "Performance Dashboard" && await page.title() === "Delardi Performance Dashboard" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Performance Dashboard");
    await openMenu(page);
    check("name: the menu lists the registry's tools, this one marked", JSON.stringify(await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()))) === JSON.stringify(["Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Access"])
      && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Performance");
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("menu: this tool's sections are its tabs, Month current", (await secs()) === "Month=#/month*,Year=#/year,Brands=#/brands,Incentive=#/incentive,Inputs=#/inputs", await secs());
    check("menu: from 600 px the switches are not repeated in the menu", !(await page.isVisible("#kit-menu [data-part=switches]")));
    await page.click("#kit-menu [data-part=sections] a[href='#/year']");
    await page.waitForSelector("#yr-net");
    await openMenu(page);
    check("menu: a section chosen in it is shown, and marked next time", /Year=#\/year\*/.test(await secs()) && (await page.getAttribute("#tab-year", "aria-current")) === "page", await secs());
    await closeMenu(page);
    await page.click("#tab-month"); await page.waitForSelector("#hl-net");
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("header: 768 px — wordmark, rule, full name, the currency switch, Lock, burger", (await barParts(page)) === "brand,rule,title,switches,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(150);
    check("header: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Performance");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`header: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(150);
    await page.evaluate(() => setLang("ru"));
    check("name: Russian, Панель показателей in the bar and the tab", (await barTitle(page)) === "Панель показателей" && await page.title() === "Delardi Панель показателей", await page.title());
    await page.evaluate(() => setLang("en"));
    check("gate: no foreign request, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
    await ctx.close();
  });

  await run("month screen", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const hl = async (id) => norm(await page.textContent(id));
    check("headline: net sales in so'm and USD with the ticket count", (await hl("#hl-net")) === "Net sales210 000 000 so'm$17 5004 tickets", await hl("#hl-net"));
    check("headline: against plan: attainment, plan and gap", (await hl("#hl-plan")) === "Against plan105%plan 200 000 000 so'mgap +10 000 000 so'm", await hl("#hl-plan"));
    check("headline: against last year", (await hl("#hl-ly")) === "Against last year+10.5%last year 190 000 000 so'm$15 833", await hl("#hl-ly"));
    const kpi = await cells(page, "#kpi tbody tr");
    const rowOf = (k) => kpi.find((r) => r[0] === k);
    check("kpi: 16 rows, five columns", kpi.length === 16 && kpi.every((r) => r.length === 6) && (await cells(page, "#kpi thead tr"))[0].join("|") === "|This month|Last year|Change|Year to date|Last year to date");
    check("kpi: net sales row", rowOf("Net sales").join("|") === "Net sales|210 000 000|190 000 000|+10.5%|230 000 000|200 000 000", rowOf("Net sales").join("|"));
    check("kpi: tickets, UPT, average ticket", rowOf("Tickets").slice(1, 4).join("|") === "4|2|+100.0%" && rowOf("Units per ticket (UPT)")[1] === "1.00" && rowOf("Average ticket (NSPT)")[1] === "52 500 000");
    check("kpi: discount and multi-item are percentages with no change column", rowOf("Discount").slice(1, 4).join("|") === "2.3%|0.0%|—" && rowOf("Tickets with 2+ items")[1] === "25.0%", rowOf("Discount").join("|"));
    check("kpi: large tickets and the base book", rowOf("Large tickets")[1] === "1" && rowOf("Large tickets, value")[1] === "130 000 000" && rowOf("Base book, tickets")[1] === "3" && rowOf("Base book, average")[1] === "26 666 667");
    check("kpi: visits and conversion for this month only", rowOf("Visits").slice(1).join("|") === "16|—|—|—|—" && rowOf("Conversion").slice(1).join("|") === "25.0%|—|—|—|—", rowOf("Conversion").join("|"));
    check("kpi: the large-ticket line and appointments are explained", /120 000 000 so'm or more \(USD 10,000 at 12 000\)/.test(norm(await page.textContent("#screen-month"))) && /by appointment 4/.test(norm(await page.textContent("#screen-month"))));
    const life = await cells(page, "#life tbody tr");
    check("clients: four lifecycle rows with tickets, value and share", life.map((r) => r.join("|")).join(" / ") === "New|1|24 000 000|11.4% / Returning|1|130 000 000|61.9% / Recaptured|1|50 000 000|23.8% / No record|1|16 000 000|7.6%", life.map((r) => r.join("|")).join(" / "));
    // trend: 13 bars, the current one marked, plan tick, a table of the same figures, a tooltip on hover and on focus
    check("trend: 13 bars, the last is this month, one plan tick", await page.evaluate(() => { const b = [...document.querySelectorAll("#trend-chart g.bar")];
      return b.length === 13 && b[12].classList.contains("cur") && b[12].dataset.month === "2031-10" && document.querySelectorAll("#trend-chart line.plan").length === 1 && b.filter((g) => g.querySelector(".mark")).length === 3; }));
    check("trend: the chart has a name and the plan key", (await page.getAttribute("#trend-chart svg", "aria-label")) === "Net sales by month, so'm" && /plan/.test(await page.textContent("#trend-chart .plan-key")));
    const tr0 = (await cells(page, "#trend tbody tr"))[0];
    check("trend: the table lists the same months, newest first", (await page.$$("#trend tbody tr")).length === 13 && tr0.join("|") === "Oct 2031|210 000 000|200 000 000|4|52 500 000|1.00|2.3%|25%", tr0.join("|"));
    await page.hover('#trend-chart g.bar[data-month="2031-10"]');
    check("trend: hovering a bar shows its month, sales, plan and tickets", norm(await page.textContent(".chart-tip")) === "October 2031Net sales: 210 000 000 so'mPlan: 200 000 000 so'mTickets: 4", norm(await page.textContent(".chart-tip")));
    await page.mouse.move(5, 5);
    check("trend: the tooltip goes when the pointer leaves", !(await page.$(".chart-tip")));
    await page.focus('#trend-chart g.bar[data-month="2030-10"]');
    check("trend: the keyboard reaches a bar too", /October 2030/.test(await page.textContent(".chart-tip")));
    await page.evaluate(() => document.activeElement.blur());
    // bridge
    const br = async (id) => (await cells(page, id + " .br-row")).map((r) => r[0] + ":" + r[2]).join("|");
    check("bridge from last year: three parts between the two totals", (await br("#bridge-ly")) === "Last year:190 000 000|More or fewer tickets:+190 000 000|Share of large tickets:−110 000 000|Ticket size:−60 000 000|Actual:210 000 000", await br("#bridge-ly"));
    check("bridge from plan", (await br("#bridge-plan")) === "Plan:200 000 000|More or fewer tickets:−40 000 000|Share of large tickets:+15 000 000|Ticket size:+35 000 000|Actual:210 000 000", await br("#bridge-plan"));
    check("bridge: a part that takes away is drawn to the left and outlined, one that adds to the right and filled", await page.evaluate(() => {
      const f = [...document.querySelectorAll("#bridge-ly .br-fill")]; return f.length === 3 && f[0].classList.contains("pos") && f[1].classList.contains("neg") && f[1].style.right === "50%" && f[0].style.left === "50%"; }));
    // left out and tickets
    check("left out: founder and staff with their amounts", (await cells(page, "#excluded tbody tr")).map((r) => r.join("|")).join(" / ") === "Founder|1|5 000 000 / Staff|1|8 000 000");
    const tk = await cells(page, "#tickets tbody tr");
    check("tickets: all seven, with seller, basis and lifecycle", tk.length === 7 && tk[0].slice(0, 7).join("|") === "2 Oct 2031|PF-A1|Zztest One|Zz Bee|Retail|Recaptured|50 000 000" && tk[3][4] === "Founder" && tk[3][5] === "—", tk[0].join("|"));
    check("tickets: the large one and the refund are tagged", /large/.test(tk[1][1]) && /refund/.test(tk[6][1]) && tk[6][6] === "-10 000 000", tk[1][1] + " / " + tk[6].join("|"));
    check("tickets: a ticket without a client shows a dash", tk[5][2] === "—" && tk[5][5] === "No record");
    check("month 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p01-month", true);
    check("month: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("month picker and empty month", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("picker: 13 months, newest first, next is off on the last month", (await page.$$("#month-select option")).length === 13 && (await page.$eval("#month-select option", (o) => o.textContent)) === "October 2031"
      && await page.$eval("#month-next", (b) => b.disabled) && !(await page.$eval("#month-prev", (b) => b.disabled)));
    await page.click("#month-prev");
    await page.waitForFunction(() => S.month === "2031-09" && S.doc && !S.busy);
    check("picker: previous month is asked and drawn", (await page.textContent("#screen-month .title")).trim() === "September 2031" && callsOf("month").pop().month === "2031-09");
    const t = norm(await page.textContent("#screen-month"));
    check("empty month: dashes, no plan, nothing left out, no tickets", /No plan typed in for this month\./.test(t) && /No sales in the same month last year\./.test(t) && /Nothing was left out this month\./.test(t) && /No tickets this month\./.test(t)
      && norm(await page.textContent("#hl-net")).startsWith("Net sales0 so'm"));
    check("empty month: the plan card links to Inputs", (await page.getAttribute("#hl-plan a", "href")) === "#/inputs");
    check("empty month: the bridge blocks say why they are empty", /No sales in the same month last year/.test(await page.textContent("#bridge-ly")) && /No plan typed in/.test(await page.textContent("#bridge-plan")));
    await page.click("#tab-incentive");
    await page.waitForSelector("#inc-none");
    check("empty month: no scheme on file", (await page.textContent("#inc-none")).trim() === "No incentive scheme is on file for this month.");
    // a reload keeps the month; the select jumps
    await page.reload();
    await loaded(page);
    check("picker: a reload stays on the month", await page.evaluate(() => S.month === "2031-09"));
    await page.selectOption("#month-select", "2030-10");
    await page.waitForFunction(() => S.month === "2030-10" && S.doc && !S.busy);
    check("picker: previous is off on the first month", await page.$eval("#month-prev", (b) => b.disabled));
    // a slow answer for a month that is no longer on screen is dropped
    mock.delay.month = 400;
    await page.selectOption("#month-select", "2031-08");
    delete mock.delay.month;
    await page.selectOption("#month-select", "2031-10");
    await page.waitForFunction(() => S.month === "2031-10" && S.doc && !S.busy);
    await page.waitForTimeout(600);
    check("picker: a late answer for another month is not drawn", await page.evaluate(() => S.doc.month === "2031-10-01" && document.querySelector("#screen-incentive .title").textContent.includes("October 2031")));
    // a failed load can be retried
    mock.failNext = "month";
    await page.click("#month-prev");
    await page.waitForSelector("#month-err");
    check("load failed: the reason and Try again", /Something went wrong on the server/.test(await page.textContent("#month-err")));
    await page.click("#month-err button");
    await page.waitForFunction(() => S.doc && !S.busy && !document.querySelector("#month-err"));
    check("load failed: Try again loads the month", await page.evaluate(() => S.doc.month === "2031-09-01"));
    check("picker: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("correct a ticket", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await page.click('#tickets tr[data-id="10000000-0000-4000-8000-000000000006"] .tk-correct');
    await page.waitForSelector("#tk-form");
    check("correct: the form names the ticket and starts on As the rules say", /PF-A6/.test(await page.textContent("#tk-dialog-title")) && (await page.$eval("#tk-basis", (s) => s.value)) === ""
      && (await page.$$eval("#tk-basis option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "As the rules say|Retail|Founder|Trade|Staff|Cost-price transfer|Other");
    await page.selectOption("#tk-basis", "trade");
    await page.fill("#tk-note", "wholesale");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog") && S.doc.cur.net === 194000000);
    const c = callsOf("mark_ticket").pop();
    check("correct: sends the month, the ticket and the mark", c.month === "2031-10" && c.ticket_id.endsWith("06") && JSON.stringify(c.mark) === '{"basis":"trade","seller":null,"client_id":null,"note":"wholesale"}', JSON.stringify(c));
    check("correct: the month is redrawn from the answer, no second request", norm(await page.textContent("#hl-net")).startsWith("Net sales194 000 000 so'm") && callsOf("month").length === 1
      && (await cells(page, "#excluded tbody tr")).map((r) => r[0]).join() === "Founder,Staff,Trade");
    check("correct: the ticket shows Trade and the hand mark", await page.evaluate(() => { const r = document.querySelector('#tickets tr[data-id$="06"]');
      return r.classList.contains("off") && r.cells[4].textContent.includes("Trade") && !!r.querySelector(".mark-note"); }));
    // the form opens with the correction; a seller is added without losing the basis
    await page.click('#tickets tr[data-id$="06"] .tk-correct');
    await page.waitForSelector("#tk-form");
    check("correct: opens with what was corrected", (await page.$eval("#tk-basis", (s) => s.value)) === "trade" && (await page.$eval("#tk-note", (s) => s.value)) === "wholesale");
    await page.selectOption("#tk-basis", "retail");
    await page.selectOption("#tk-seller", "Zz Bee");
    await page.fill("#tk-client", "nope");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-err").hidden);
    check("correct: a refusal is shown in the form and nothing changes", (await page.textContent("#tk-err")).trim() === "No client with that reference." && !!(await page.$("#tk-dialog")) && !(await page.$eval("#tk-save", (b) => b.disabled)));
    await page.fill("#tk-client", "dld-9104");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: seller and client corrected", await page.evaluate(() => { const r = document.querySelector('#tickets tr[data-id$="06"]'); return r.cells[3].textContent === "Zz Bee" && S.doc.cur.net === 210000000; }));
    // taking it back
    await page.click('#tickets tr[data-id$="06"] .tk-correct');
    await page.waitForSelector("#tk-form");
    await page.selectOption("#tk-basis", "");
    await page.selectOption("#tk-seller", ""); await page.fill("#tk-client", ""); await page.fill("#tk-note", "");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: all empty takes the correction back", Object.keys(mock.marks).length === 0 && await page.evaluate(() => !document.querySelector(".mark-note")));
    // Escape and Cancel close without a request
    const n = callsOf("mark_ticket").length;
    await page.click('#tickets tr[data-id$="01"] .tk-correct');
    await page.waitForSelector("#tk-form");
    await page.click("#tk-cancel");
    check("correct: Cancel closes and sends nothing", !(await page.$("#tk-dialog")) && callsOf("mark_ticket").length === n);
    check("correct: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("incentive", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/incentive" });
    check("incentive: opens straight from the address, no second month request", !!(await page.$("#screen-incentive")) && callsOf("month").length === 1);
    check("incentive: the scheme and the warning that it is an estimate", /Scheme: Zz scheme, in force from October 2031\./.test(norm(await page.textContent("#inc-scheme"))) && /An estimate from the tickets/.test(await page.textContent("#inc-scheme")));
    check("incentive: the store line", norm(await page.textContent("#inc-store")) === "Store210 000 000 so'mPlan200 000 000 so'mAttainment105%Guardrail factor×1.00", norm(await page.textContent("#inc-store")));
    const rows = await cells(page, "#inc-sellers tbody tr");
    check("incentive: first seller: sales, plan, attainment, rate, commission, programmes, total, paid, difference",
      rows[0].join("|") === "Zz Ann|160 000 000|150 000 000|107%|0.70%|1 120 000|220 000|1 340 000|1 400 000|+60 000", rows[0].join("|"));
    check("incentive: a seller without commission says so", rows[1].join("|") === "Zz Bee|50 000 000|50 000 000|100%|no commission|0|1 100 000|1 100 000|—|—", rows[1].join("|"));
    check("incentive: the total line", (await cells(page, "#inc-total"))[0].join("|") === "All sellers|210 000 000||||1 120 000|1 320 000|2 440 000|1 400 000|−1 040 000", (await cells(page, "#inc-total"))[0].join("|"));
    check("incentive: cost and the cap are stated", /Cost of the scheme: 1\.16% of retail sales\./.test(norm(await page.textContent("#screen-incentive"))) && /capped at 1 100 000 so'm per person/.test(norm(await page.textContent("#screen-incentive"))));
    const prog = await cells(page, '.inc-prog[data-seller="Zz Bee"] tbody tr');
    check("incentive: programme lines with the count from tickets, the cap and the amount", prog.map((r) => r.join("|")).join(" / ")
      === "Two-piece ticket|1||2|270 000|270 000 / Watch focus|1||3|640 000|640 000 / Client recaptured|1||2|430 000|430 000 / New client|0||2|220 000|0", prog.map((r) => r.join("|")).join(" / "));
    check("incentive: the Counted box is empty and shows the count from tickets behind it", (await page.$$eval('.inc-prog[data-seller="Zz Bee"] .inc-count', (ns) => ns.map((n) => n.value + "/" + n.placeholder))).join() === "/1,/1,/1,/0");
    check("incentive: the capped total shows the uncapped sum beside it", norm(await page.textContent('.inc-prog[data-seller="Zz Bee"] tfoot')) === "Total1 100 000 (1 340 000)");
    check("incentive 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p02-incentive", true);
    check("incentive: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("edit right", async () => {
    // A person who can view Performance but not edit it: nothing that changes targets or tickets is on the page.
    let { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer" });
    check("viewer: ping told the page it cannot edit", await page.evaluate(() => S.canEdit === false));
    check("viewer: the month and its tickets are still shown", (await page.$$("#tickets tbody tr")).length === 7 && !!(await page.$("#hl-plan")));
    check("viewer: no Correct control and no Correct column on the tickets", (await page.$$(".tk-correct")).length === 0 && (await page.$$("#tickets thead th")).length === 7
      && (await page.$$("#tickets button")).length === 0);
    mock.marks["10000000-0000-4000-8000-000000000006"] = { basis: "trade", seller: null, client_id: null, note: "zz" };
    await page.reload(); await loaded(page);
    check("viewer: a corrected ticket still shows its mark, without a control to change it", (await page.$$('#tickets tr[data-id$="06"] .mark-note')).length === 1 && (await page.$$("#tickets button")).length === 0);
    await page.click("#tab-inputs"); await page.waitForSelector("#screen-inputs");
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#screen-inputs #inputs-cur");
    check("viewer: Inputs shows the values as plain text, with no field, no Save, no Add or Remove",
      (await page.$$("#screen-inputs input, #screen-inputs button, #screen-inputs form, #screen-inputs select, #screen-inputs textarea")).length === 0 && !(await page.$("#in-save")));
    const txt = norm(await page.textContent("#screen-inputs"));
    check("viewer: the typed figures are still readable", /200000000|200 000 000/.test(txt) && /first plan/.test(txt) && /Zz Ann/.test(txt) && /Zz Bee/.test(txt) && /16/.test(txt), txt.slice(0, 300));
    const labelsOf = () => page.$$eval("#in-split tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => c.getAttribute("data-label") || "")));
    const viewerLabels = await labelsOf();
    check("viewer: every cell of a person's row carries its column label (narrow screens hide the header)", viewerLabels.length === 2 && viewerLabels.every((r) => r.length === 5 && r.slice(1).every((l) => l !== "")), JSON.stringify(viewerLabels));
    await page.evaluate(() => setLang("ru")); await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    const viewerRu = await labelsOf();
    check("viewer RU: the labels are in Russian", viewerRu.every((r) => r.slice(1).every((l) => l !== "")) && viewerRu[0][1] === "Доля" && viewerRu[0][2] === "Личный план, сум" && viewerRu[0][4] === "Участвует в программах", JSON.stringify(viewerRu[0]));
    await page.evaluate(() => setLang("en"));
    check("viewer: no script errors", errors.length === 0, errors.join(" | "));
    check("viewer: nothing was sent that changes anything", callsOf("save_month").length === 0 && callsOf("mark_ticket").length === 0);
    await ctx.close();

    // The editor sees everything as before.
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }));
    check("editor: ping told the page it can edit", await page.evaluate(() => S.canEdit === true));
    check("editor: a Correct control on every ticket", (await page.$$(".tk-correct")).length === 7 && (await page.$$("#tickets thead th")).length === 8);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-save");
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    const edLabels = await page.$$eval("#in-split tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => c.getAttribute("data-label") || "")));
    check("viewer: the labels equal the editable table's for the target and the two ticks", JSON.stringify(viewerLabels[0].slice(2, 5)) === JSON.stringify(edLabels[0].slice(2, 5)) && edLabels[0][0] === "Person" && edLabels[0][1] === "Share, %", JSON.stringify([viewerLabels[0], edLabels[0]]));
    check("editor: Inputs has its fields and Save", !!(await page.$("#in-plan")) && !!(await page.$("#in-save")) && !!(await page.$("#in-add")));
    await ctx.close();

    // The right is taken away while the page is open: the sentence appears in the form's own error place, in both languages,
    // and the page asks again, so the controls go.
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }));
    await page.click("#tab-inputs"); await page.waitForSelector("#in-save");
    mock.revokeEdit();
    const pings = callsOf("ping").length;
    await page.click("#in-save");
    await page.waitForFunction(() => S.canEdit === false && !document.querySelector("#in-save"));
    const e1 = norm(await page.textContent("#in-err"));
    check("revoked: the refusal is shown where Inputs shows errors, and the page asked ping again", e1 === "This account cannot edit Performance." && callsOf("ping").length === pings + 1, e1);
    check("revoked: the fields and Save are gone", (await page.$$("#screen-inputs input, #screen-inputs button")).length === 0);
    await page.evaluate(() => setLang("ru"));
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("revoked RU: the sentence in Russian", /У этой учётной записи нет права изменять показатели\./.test(await page.textContent("#screen-inputs")), norm(await page.textContent("#screen-inputs")).slice(0, 200));
    await ctx.close();

    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }));
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    mock.revokeEdit();
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-err").hidden && S.canEdit === false && !document.querySelector(".tk-correct"));
    check("revoked: the ticket form shows the sentence in its error place, and Correct is gone from the tickets", norm(await page.textContent("#tk-err")) === "This account cannot edit Performance." && !(await page.$("#tk-save")));
    check("revoked: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Remove a row of the split before Save: no question, and the kit's undo bar puts the row back where it was.
  await run("inputs: undo a removed row", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { hash: "#/inputs" });
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    const rowsNow = () => page.$$eval("#in-split tbody tr", (rs) => rs.map((r) => [r.querySelector(".in-p-person").value, r.querySelector(".in-p-share").value].join("=")));
    const before = await rowsNow();
    await page.click("#in-split tbody tr:nth-child(1) .in-p-remove");
    await page.waitForSelector(".kit-undo .kit-undo-btn");
    await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent.trim() !== "");
    check("undo: the row is gone at once, no question, and the bar names the person", (await rowsNow()).length === before.length - 1 && !(await page.$(".kit-confirm"))
      && norm(await page.textContent(".kit-undo-text")) === "Zz Ann removed from the split.", norm(await page.textContent(".kit-undo-text")));
    check("undo: nothing was sent", callsOf("save_month").length === 0);
    await page.click(".kit-undo .kit-undo-btn");
    await page.waitForFunction((n) => document.querySelectorAll("#in-split tbody tr").length === n, before.length);
    check("undo: the row is back in its place with its share", JSON.stringify(await rowsNow()) === JSON.stringify(before), JSON.stringify(await rowsNow()));
    check("undo: the form is as loaded again: nothing unsaved", await page.evaluate(() => !inputsDirty()));
    // the person is chosen again in another row before Undo: the bar refuses, in Russian too
    await page.evaluate(() => { kitUndoClear(); setLang("ru"); });
    const first = before[0].split("=")[0];
    await page.click("#in-split tbody tr:nth-child(1) .in-p-remove");
    await page.waitForSelector(".kit-undo .kit-undo-btn");
    await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent.trim() !== "");
    check("undo RU: the bar is in Russian", norm(await page.textContent(".kit-undo-text")) === "Zz Ann: убрано из распределения." && norm(await page.textContent(".kit-undo-btn")) === "Отменить", norm(await page.textContent(".kit-undo")));
    await page.click("#in-add");
    await page.selectOption("#in-split tbody tr:last-child .in-p-person", first);
    await page.click(".kit-undo .kit-undo-btn");
    await page.waitForSelector(".kit-undo.kit-undo-said");
    check("undo: refused once the person is in another row, and no second row of theirs appears", /Распределение с тех пор изменилось/.test(await page.textContent(".kit-undo"))
      && (await rowsNow()).filter((r) => r.startsWith(first + "=")).length === 1, norm(await page.textContent(".kit-undo")));
    check("undo: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The page is live before the service (go-live, between the merge and the perf-api deploy): the old service's ping has no
  // `tabs`. Inputs sends it nothing, because it would pass on an empty split; once the new service answers, Save works.
  await run("inputs: old service", async () => {
    mock.reset(); mock.oldService = true;
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs", keepMock: true, pass: "boss" });
    await page.waitForSelector("#in-save");
    check("old service: every screen's tab, no My performance and no Managers", await page.evaluate(() => S.oldService === true && !!document.querySelector("#tab-month") && !document.querySelector("#tab-my") && !document.querySelector("#tab-managers")));
    await page.fill("#in-visits", "33");
    const saves = callsOf("save_month").length, pings = callsOf("ping").length;
    await page.click("#in-save");
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden);
    const e1 = norm(await page.textContent("#in-err"));
    check("old service: Save sends nothing and says so; the page asked again who answers", e1 === "The tool is being updated. Nothing was saved. Try again in a few minutes." && callsOf("save_month").length === saves && callsOf("ping").length === pings + 1, e1);
    check("old service: what was typed stays in the form", (await page.inputValue("#in-visits")) === "33");
    await page.evaluate(() => setLang("ru"));
    await page.click("#in-save");
    await page.waitForFunction(() => /Инструмент обновляется/.test(document.querySelector("#in-err").textContent));
    check("old service RU: the sentence in Russian, still nothing sent", callsOf("save_month").length === saves);
    await page.evaluate(() => setLang("en"));
    mock.oldService = false;                       // the service is deployed while the page is open
    await page.click("#in-save");
    await page.waitForFunction(() => S.oldService === false && !!document.querySelector("#in-saved-note"));
    check("new service answers: the same Save goes through, and the new tabs appear", callsOf("save_month").length === saves + 1 && mock.inputs[await page.evaluate(() => S.inMonth)].visits === 33 && !!(await page.$("#tab-my")));
    check("old service: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Save says it saved: a short line by the button, which survives the re-render after the save, goes on the next edit or
  // after 4 seconds, and is never shown for a failed save, a viewer, or a session that ended mid-save.
  await run("inputs saved", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { hash: "#/inputs", touch: true });
    await page.waitForSelector("#in-plan");
    await page.waitForSelector("#in-plan");
    const dflt = await page.evaluate(() => ({ inM: S.inMonth, m: S.month }));
    check("inputs saved: the default month on Inputs is not the month open on the other screens (the case that was missed)", dflt.inM !== dflt.m, dflt);
    const note = async () => page.evaluate(() => { const n = document.querySelector("#in-saved-note"); return n ? { text: n.textContent.trim(), role: n.getAttribute("role"), inForm: !!n.closest("form"), nextToSave: !!n.parentElement.querySelector("#in-save") } : null; });
    const n0 = await note();
    check("inputs saved: before any save the status place is there and empty", !!n0 && n0.text === "" && n0.role === "status" && n0.nextToSave, n0);
    await page.click("#in-save");     // nothing changed
    await page.waitForFunction(() => document.querySelector("#in-saved-note") && document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved.");
    const n1 = await note();
    check("inputs saved: a save with nothing changed still says Saved., by the Save button", n1.text === "✓ Saved." && n1.role === "status" && n1.nextToSave && n1.inForm, n1);
    check("inputs saved: it is still there after the form was rebuilt from the answer", (await note()).text === "✓ Saved." && (await page.inputValue("#in-plan")) !== "abc");
    check("inputs saved: one confirmation only: one Saved. element and no toast", (await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0 && /Saved\./.test(e.textContent)).length + ([...document.querySelectorAll('[role="status"]')].filter((e) => /Saved\./.test(e.textContent)).length))) === 2 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show"))));
    check("inputs saved: the note is readable: normal weight, the main ink colour", await page.evaluate(() => { const c = getComputedStyle(document.querySelector("#in-saved-note")); return c.fontWeight === "400" && c.color === "rgb(0, 26, 74)"; }));
    if (process.env.SHOT5) { await page.evaluate(() => document.querySelector("#in-save").scrollIntoView({ block: "center" })); await page.screenshot({ path: process.env.SHOT5 + "/slice3-task5-perf-saved.png" }); }
    // a language switch redraws: the line follows the language
    await page.evaluate(() => setLang("ru"));
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("inputs saved: a redraw keeps it, in the page's language", (await note()).text === "✓ Сохранено.", await note());
    await page.evaluate(() => setLang("en"));
    await page.waitForFunction(() => /Inputs for/.test(document.querySelector("#screen-inputs .title").textContent));
    // a changed figure saved in the default month says it too
    await page.fill("#in-plan", "230 000 000"); await page.click("#in-save"); await confirmOk(page);   // a changed store target is confirmed
    await page.waitForFunction(() => document.querySelector("#in-saved-note") && document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved." && S.doc.inputs !== undefined);
    await page.waitForTimeout(300);
    check("inputs saved: a changed figure in the default month says Saved., also after the month was read again", (await note()).text === "✓ Saved." && (await page.inputValue("#in-plan")) === "230000000", await note());
    // the same month as the other screens
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    await page.click("#in-save");
    await page.waitForFunction(() => document.querySelector("#in-saved-note") && document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved.");
    check("inputs saved: the month open on the other screens says it too", (await note()).text === "✓ Saved.");
    // the next edit takes it away
    await page.fill("#in-plan", "210 000 000");
    check("inputs saved: the next edit clears it", (await note()).text === "", await note());
    // after 4 seconds
    await page.click("#in-save"); await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved.");
    await page.waitForTimeout(3300);
    check("inputs saved: still there before 4 seconds", (await note()).text === "✓ Saved.");
    await page.waitForTimeout(1200);
    check("inputs saved: gone after 4 seconds", (await note()).text === "", await note());
    // a refusal never says Saved.
    await page.fill("#in-plan-large", "9");
    await page.click("#in-save");
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("inputs saved: a refused save shows its error and never Saved.", (await note()).text === "" && /cannot be more/.test(await page.textContent("#in-err")), await note());
    // a bad figure (nothing sent) never says Saved. either
    await page.fill("#in-plan", "abc"); await page.click("#in-save");
    check("inputs saved: a figure that cannot be read never says Saved.", (await note()).text === "");
    check("inputs saved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    if (process.env.SHOT5) {   // the same, at a desktop width, in the default month
      const d = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" });
      await d.page.waitForSelector("#in-plan"); await d.page.click("#in-save");
      await d.page.waitForFunction(() => /Saved\./.test(document.querySelector("#in-saved-note").textContent));
      await d.page.evaluate(() => document.querySelector("#in-save").scrollIntoView({ block: "center" }));
      await d.page.screenshot({ path: process.env.SHOT5 + "/slice3-task5-perf-saved-desktop.png" }); await d.ctx.close();
    }
    // a failure on the server: the error, no Saved.
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-plan");
    mock.failNext = "save_month";
    await page.click("#in-save");
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("inputs saved: a server failure shows the error and never Saved.", (await note()).text === "" && /Something went wrong/.test(await page.textContent("#in-err")));
    await ctx.close();

    // the session ends while the save is on its way
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-plan");
    mock.delay.save_month = 400;
    await page.click("#in-save");
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    check("inputs saved: a session that ended mid-save shows no Saved.", !(await page.evaluate(() => /Saved\.|Сохранено\./.test((document.querySelector("#screen-inputs") || { textContent: "" }).textContent))) && (await page.$$("#in-saved-note")).length === 0);
    await ctx.close();

    // a person without the edit right has no Save and no status line
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer", hash: "#/inputs" }));
    await page.waitForSelector("#inputs-saved");
    check("inputs saved: a viewer has no Save and no Saved. line", !(await page.$("#in-save")) && !(await page.$("#in-saved-note")) && !/Saved\.|Сохранено\./.test(await page.textContent("#screen-inputs")));
    await ctx.close();
  });

  await run("inputs", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" });
    const val = (sel) => page.$eval(sel, (n) => n.value);
    await page.waitForSelector("#in-plan");
    check("inputs: opens on the month after the last month with sales, with its own picker", (await page.textContent("#screen-inputs .title")).trim() === "Inputs for November 2031"
      && (await page.$eval("#in-month-select", (n2) => n2.value)) === "2031-11" && await page.$eval("#in-month-next", (b) => b.disabled) && !(await page.$("#month-select")) && !(await page.$(".kit-cur"))
      && (await val("#in-plan")) === "" && callsOf("month").map((c) => c.month).sort().join() === "2031-10,2031-11");
    check("inputs: the month ahead already lists the scheme's programmes, and has no split yet", (await page.$$("#in-programmes tbody tr")).length === 4 && !(await page.$("#in-split"))
      && norm(await page.textContent("#in-sum")) === "Nobody has a target this month yet.");
    await page.click("#in-month-prev");
    await page.waitForFunction(() => S.inMonth === "2031-10" && S.inDoc && S.inDoc.doc && document.querySelector("#in-plan") && document.querySelector("#in-plan").value !== "");
    const loads = () => callsOf("month").length, loads0 = loads();
    const col = (cls, prop) => page.$$eval("#in-split " + cls, (ns, p) => ns.map((n) => String(n[p])), prop || "value");
    const [A, B, C] = mock.PEOPLE.map((p) => p.person_id);
    check("inputs: the form opens with what is on file", (await val("#in-plan")) === "200000000" && (await val("#in-plan-tickets")) === "5" && (await val("#in-visits")) === "16" && (await val("#in-fx")) === ""
      && (await val("#in-note")) === "first plan" && /Last saved by Demo Director/.test(await page.textContent("#inputs-saved")));
    check("inputs: the store target is one figure, labelled so", norm(await page.textContent('label[for="in-plan"] .lbl')) === "Store target, so'm");
    check("inputs: a row per person with share, personal target and the two ticks", (await page.$$("#in-split tbody tr")).length === 2
      && (await col(".in-p-person")).join() === A + "," + B && (await col(".in-p-share")).join() === "75,25" && (await col(".in-p-target")).join("|") === "150 000 000|50 000 000"
      && (await col(".in-p-comm", "checked")).join() === "true,false" && (await col(".in-p-elig", "checked")).join() === "true,true", JSON.stringify([await col(".in-p-share"), await col(".in-p-target")]));
    check("inputs: programme counts and Paid are no longer on this screen", (await page.$$("#screen-inputs .in-s-count, #screen-inputs .in-s-paid, #screen-inputs .inc-count")).length === 0 && !/Paid/.test(await page.textContent("#inputs-form")));
    check("inputs: a person's list offers only people not used in another row", (await page.$$eval("#in-split tbody tr:nth-child(1) .in-p-person option", (os) => os.map((o) => o.textContent))).join("|") === "Choose…|Zz Ann|Zz Cee");
    // a bad figure is marked and nothing is sent
    await page.fill("#in-plan", "abc");
    await page.click("#in-save");
    check("inputs: letters in a figure are marked and nothing is sent", (await page.getAttribute("#in-plan", "aria-invalid")) === "true" && callsOf("save_month").length === 0 && (await page.textContent("#in-err")).trim() === "Check the figures marked.");
    // the store target changes: every personal target follows its share at once
    await page.fill("#in-plan", "250 000 000");
    check("inputs: a new store target recomputes the personal targets from the shares", (await col(".in-p-target")).join("|") === "187 500 000|62 500 000", (await col(".in-p-target")).join("|"));
    await page.fill("#in-fx", "12 500,5");
    await page.click("#in-add");
    check("inputs: Add a person gives an empty row with the keyboard in its list", (await page.$$("#in-split tbody tr")).length === 3 && await page.evaluate(() => document.activeElement.classList.contains("in-p-person"))
      && (await col(".in-p-share")).join() === "75,25,", (await col(".in-p-share")).join());
    await page.selectOption("#in-split tbody tr:nth-child(3) .in-p-person", C);
    await page.fill("#in-split tbody tr:nth-child(3) .in-p-share", "10");
    check("inputs: over 100% the line says by how much and Save is off, with the reason beside it", norm(await page.textContent("#in-sum")) === "Shares add up to 110%. That is 10% more than the store target."
      && (await page.$eval("#in-save", (b2) => b2.disabled)) && norm(await page.textContent("#in-save-why")) === "Save is off until the shares add up to exactly 100%.", norm(await page.textContent("#in-sum")));
    await page.fill("#in-split tbody tr:nth-child(1) .in-p-share", "65");
    check("inputs: at exactly 100% the line says so and Save is on", norm(await page.textContent("#in-sum")) === "Shares add up to 100%." && !(await page.$eval("#in-save", (b2) => b2.disabled))
      && (await page.$eval("#in-save-why", (n) => n.hidden)) && (await col(".in-p-target")).join("|") === "162 500 000|62 500 000|25 000 000", (await col(".in-p-target")).join("|"));
    await page.click("#in-save");
    const cf = await confirmInfo(page);
    check("inputs: Save asks first, listing what changes", cf.title === "Save the targets for October 2031?" && cf.ok === "Save"
      && cf.rows.join(" | ") === "Store target: 200 000 000 → 250 000 000 | Target split: Zz Ann: 75% → 65% | Target split: Zz Cee: 10%, 25 000 000 so'm" && callsOf("save_month").length === 0, JSON.stringify(cf));
    await confirmCancel(page);
    check("inputs: Cancel on the confirm sends nothing and keeps what was typed", callsOf("save_month").length === 0 && (await val("#in-plan")) === "250 000 000" && (await col(".in-p-share")).join() === "65,25,10");
    await page.click("#in-save"); await confirmOk(page);
    await page.waitForFunction(() => S.doc.inputs.plan_uzs === 250000000 && !S.busy && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    const c = callsOf("save_month").pop();
    check("inputs: the whole month is sent, the split as person, share and the two ticks", c.month === "2031-10" && c.inputs.plan_uzs === 250000000 && c.inputs.plan_tickets === 5 && c.inputs.fx === 12500.5 && c.inputs.note === "first plan"
      && JSON.stringify(c.inputs.sellers) === JSON.stringify([{ person_id: A, share_pct: 65, commission: true, eligible: true }, { person_id: B, share_pct: 25, commission: false, eligible: true }, { person_id: C, share_pct: 10, commission: true, eligible: true }]), JSON.stringify(c.inputs));
    check("inputs: saved, and the form is rebuilt from the answer", (await val("#in-plan")) === "250000000" && (await val("#in-fx")) === "12500.5"
      && (await col(".in-p-target")).join("|") === "162 500 000|62 500 000|25 000 000" && loads() === loads0);
    check("inputs: the plan save kept what was paid", mock.inputs["2031-10"].sellers[0].paid_uzs === 1400000);
    // the other screens follow without another request
    await page.click("#tab-month");
    await page.waitForSelector("#hl-plan");
    check("inputs: the month screen shows the new plan", norm(await page.textContent("#hl-plan")).includes("plan 250 000 000 so'm") && loads() === loads0);
    // a refusal from the server stays on the form with what was typed (no target changed: no confirm)
    await page.click("#tab-inputs");
    await page.waitForSelector("#in-plan-large");
    await page.fill("#in-plan-large", "9");
    await page.click("#in-save");
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("inputs: a refusal is shown and the typed value is kept", (await page.textContent("#in-err")).trim() === "Planned large tickets cannot be more than planned tickets." && (await val("#in-plan-large")) === "9");
    // typed values survive a language switch; removing a person
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("inputs RU: what was typed is still there, labels in Russian", (await val("#in-plan-large")) === "9" && /План магазина, сум/.test(await page.textContent("#screen-inputs")) && /Фокус на часы/.test(await page.textContent("#in-programmes"))
      && /Распределение плана/.test(await page.textContent("#screen-inputs")) && norm(await page.textContent("#in-sum")) === "Доли в сумме дают 100%.");
    await page.fill("#in-plan-large", "1");
    await page.click("#in-split tbody tr:nth-child(3) .in-p-remove");
    check("inputs: Remove takes the row at once, with no question; under 100% Save is off", (await page.$$("#in-split tbody tr")).length === 2 && !(await page.$(".kit-confirm"))
      && norm(await page.textContent("#in-sum")) === "Доли в сумме дают 90%. 10% плана магазина никому не назначено." && (await page.$eval("#in-save", (b2) => b2.disabled)), norm(await page.textContent("#in-sum")));
    await page.fill("#in-split tbody tr:nth-child(1) .in-p-share", "75");
    await page.click("#in-save");
    const cfRu = await confirmInfo(page);
    check("inputs RU: the confirm is in Russian and names the person who leaves", cfRu.title === "Сохранить планы за Октябрь 2031?" && cfRu.ok === "Сохранить"
      && cfRu.rows.join(" | ") === "Распределение: Zz Ann: 65% → 75% | Распределение: Zz Cee: 10% → убран из распределения", JSON.stringify(cfRu));
    await confirmOk(page);
    await page.waitForFunction(() => S.doc.inputs.sellers.length === 2 && !S.busy);
    check("inputs: a removed person is not sent", callsOf("save_month").pop().inputs.sellers.map((x) => x.person_id).join() === A + "," + B);
    check("inputs 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p03-inputs-ru", true);
    check("inputs: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---- the target split (wave 4.1): shares of the store target by person, the programmes under it
  await run("target split", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" });
    const [A, B, C] = mock.PEOPLE.map((p) => p.person_id);
    const col = (cls, prop) => page.$$eval("#in-split " + cls, (ns, p) => ns.map((n) => String(n[p])), prop || "value");
    const sum = async () => norm(await page.textContent("#in-sum"));
    const saveOff = () => page.$eval("#in-save", (b) => b.disabled);
    const row = (k) => "#in-split tbody tr:nth-child(" + k + ") ";
    await page.waitForSelector("#in-plan");
    // a month with nothing typed: equal shares while no share was typed by hand
    check("split: a month with no split says so, and Save is on", (await sum()) === "Nobody has a target this month yet." && !(await saveOff()) && !!(await page.$("#in-add")) && !!(await page.$("#in-copy")));
    await page.fill("#in-plan", "100 000 001");
    await page.click("#in-add");
    check("split: the first person starts with the whole store target", (await col(".in-p-share")).join() === "100" && (await col(".in-p-target")).join() === "100 000 001");
    await page.selectOption(row(1) + ".in-p-person", A);
    await page.click("#in-add");
    check("split: a second person: shares are spread equally", (await col(".in-p-share")).join() === "50,50" && (await col(".in-p-target")).join("|") === "50 000 001|50 000 000", (await col(".in-p-target")).join("|"));
    await page.selectOption(row(2) + ".in-p-person", B);
    await page.click("#in-add");
    check("split: a third: two decimals, the last row takes the remainder, shares and targets still add up", (await col(".in-p-share")).join() === "33.33,33.33,33.34"
      && (await col(".in-p-target")).join("|") === "33 330 000|33 330 000|33 340 001" && (await sum()) === "Shares add up to 100%.", (await col(".in-p-target")).join("|"));
    check("split: a row for every person, the last still empty: Add a person is off, and the screen does not claim everyone is in", (await page.$eval("#in-add", (b) => b.disabled)) === true && !(await page.$("#in-full")));
    await page.selectOption(row(3) + ".in-p-person", C);
    check("split: everyone is in: Add a person is off, with the reason", (await page.$eval("#in-add", (b) => b.disabled)) && norm(await page.textContent("#in-full")) === "Everyone on the list is already in the split.");
    await page.click(row(3) + ".in-p-remove");
    // typing either box fills the other
    await page.fill("#in-plan", "1 000 000 000");
    await page.fill(row(1) + ".in-p-share", "62,5");
    check("split: a typed share fills the personal target from the store target", (await col(".in-p-target")).join("|") === "625 000 000|333 300 000" && (await col(".in-p-share")).join("|") === "62,5|33.33", (await col(".in-p-target")).join("|"));
    check("split: under 100% the line says how much is not given to anyone, and Save is off", (await sum()) === "Shares add up to 95.83%. 4.17% of the store target is not given to anyone." && (await saveOff())
      && norm(await page.textContent("#in-save-why")) === "Save is off until the shares add up to exactly 100%.", await sum());
    await page.fill(row(2) + ".in-p-target", "250 000 000");
    check("split: a typed personal target fills the share", (await col(".in-p-share")).join("|") === "62,5|25" && (await page.$eval(row(2) + ".in-p-target", (n) => n.value)) === "250 000 000"
      && (await sum()) === "Shares add up to 87.5%. 12.5% of the store target is not given to anyone.", JSON.stringify([await col(".in-p-share"), await sum()]));
    await page.fill(row(2) + ".in-p-target", "333 333 333");
    check("split: the share from a typed target is kept to two decimals", (await col(".in-p-share"))[1] === "33.33" && (await page.$eval(row(2) + ".in-p-target", (n) => n.value)) === "333 333 333");
    await page.press(row(2) + ".in-p-target", "Tab");
    check("split: leaving the box shows the target that share gives", (await page.$eval(row(2) + ".in-p-target", (n) => n.value)) === "333 300 000");
    // once a share was typed, a new row starts empty
    await page.click("#in-add");
    check("split: after a share was typed by hand, a new row starts empty and the others stay", (await col(".in-p-share")).join("|") === "62,5|33.33|" && (await col(".in-p-target"))[2] === "");
    // refused until exactly 100%: in the page, and by the server
    await page.evaluate(() => { saveInputs(); });
    check("split: a save under 100% is refused in the page, nothing is sent", norm(await page.textContent("#in-err")) === "Shares must add up to 100%." && callsOf("save_month").length === 0 && !(await page.$(".kit-confirm")), norm(await page.textContent("#in-err")));
    const srv = await page.evaluate(async (a) => { try { await api("save_month", { month: "2031-11", inputs: { plan_uzs: 100, sellers: [{ person_id: a, share_pct: 80 }] } }); return "saved"; } catch (e) { return e.status + " " + e.message; } }, A);
    check("split: the server refuses a split under 100% too", srv === "409 Shares must add up to 100%." && !mock.inputs["2031-11"], srv);
    await page.fill(row(2) + ".in-p-share", "37.5");
    await page.evaluate(() => { saveInputs(); });
    const cfe = await confirmInfo(page);
    check("split: at 100% an added row left untouched is not part of the split: Save asks, listing the two people", (await sum()) === "Shares add up to 100%."
      && cfe.rows.join(" | ") === "Store target: — → 1 000 000 000 | Target split: Zz Ann: 62.5%, 625 000 000 so'm | Target split: Zz Bee: 37.5%, 375 000 000 so'm" && (await page.$$("#in-split tbody tr")).length === 2, JSON.stringify(cfe.rows));
    await confirmCancel(page);
    check("split: nothing was sent", callsOf("save_month").length === 1 && !mock.inputs["2031-11"]);
    await ctx.close();

    // a share without a person, and a split without a store target
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-plan");
    await page.click("#in-add");
    await page.evaluate(() => { saveInputs(); });
    check("split: a row with a share and no person: the person is asked for", norm(await page.textContent("#in-err")) === "Choose a person in every row." && (await page.getAttribute(row(1) + ".in-p-person", "aria-invalid")) === "true" && callsOf("save_month").length === 0);
    await page.selectOption(row(1) + ".in-p-person", A);
    await page.evaluate(() => { saveInputs(); });
    check("split: a split without a store target is refused", norm(await page.textContent("#in-err")) === "Set the store target before splitting it between people." && callsOf("save_month").length === 0);
    // the unsaved-typing guard covers the split's fields
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    await page.evaluate(() => setInMonth("2031-10")); await confirmOk(page); await page.waitForSelector("#in-split tbody tr");
    check("split: a month just opened is not dirty", (await unloadPrevented()) === false);
    await page.click(row(2) + ".in-p-elig");
    check("split: a tick changed is unsaved typing", (await unloadPrevented()) === true);
    await page.click(row(2) + ".in-p-elig");
    check("split: ticked back: not dirty", (await unloadPrevented()) === false);
    await page.fill(row(1) + ".in-p-share", "70");
    check("split: a share changed is unsaved typing", (await unloadPrevented()) === true);
    await page.fill(row(1) + ".in-p-share", "75");
    // the preview: sales needed and commission at 80 / 100 / 120% of the personal target, and the scheme's cost at plan
    const pv = () => cells(page, '.in-preview[data-person="Zz Ann"] tbody tr');
    check("preview: sales needed and commission at 80, 100 and 120% for a person with commission", JSON.stringify(await pv()) === JSON.stringify([["80%", "120 000 000", "0"], ["100%", "150 000 000", "600 000"], ["120%", "180 000 000", "1 260 000"]]), JSON.stringify(await pv()));
    check("preview: no table for a person without commission", (await page.$$(".in-preview")).length === 1);
    const cost = async () => norm(await page.textContent("#in-cost"));
    check("preview: the scheme's cost at plan: commission, the programmes ceiling, and the total as a share of the store target",
      (await cost()) === "Commission at plan600 000Programmes, at most2 200 0002 eligible × 1 100 000Total, at most2 800 0001.40% of the store target", await cost());
    await page.click(row(2) + ".in-p-elig");
    check("preview: a person not eligible leaves the programmes ceiling at once", /Programmes, at most1 100 0001 eligible/.test(await cost()) && /Total, at most1 700 0000\.85%/.test(await cost()), await cost());
    await page.click(row(2) + ".in-p-comm");
    check("preview: commission ticked for the second person adds their table", (await page.$$(".in-preview")).length === 2 && /Commission at plan800 000/.test(await cost()), await cost());
    await page.click("#in-save");
    const cf = await confirmInfo(page);
    check("split: the confirm names each tick that changes, with the person", cf.rows.join(" | ") === "Commission applies: Zz Bee: no → yes | Eligible for programmes: Zz Bee: yes → no", JSON.stringify(cf.rows));
    await confirmOk(page);
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && S.inDoc.doc.inputs.sellers[1] && S.inDoc.doc.inputs.sellers[1].eligible === false && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    check("split: the ticks are sent and come back", JSON.stringify(callsOf("save_month").pop().inputs.sellers[1]) === JSON.stringify({ person_id: B, share_pct: 25, commission: true, eligible: false })
      && (await col(".in-p-elig", "checked")).join() === "true,false");
    check("split: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // "Copy last month": people, shares and both ticks; a person no longer on the list is left out with a note; nothing saved
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-copy");
    mock.inputs["2031-10"].sellers[1].eligible = false;
    await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); });          // the month is read again, with last month as it now is
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && document.querySelector("#in-copy"));
    await page.fill("#in-plan", "400 000 000");
    await page.click("#in-copy");
    check("copy: people, shares and both ticks come from last month", (await col(".in-p-person")).join() === A + "," + B && (await col(".in-p-share")).join() === "75,25" && (await col(".in-p-target")).join("|") === "300 000 000|100 000 000"
      && (await col(".in-p-comm", "checked")).join() === "true,false" && (await col(".in-p-elig", "checked")).join() === "true,false" && !(await page.$("#in-skipped")), JSON.stringify([await col(".in-p-share"), await col(".in-p-elig", "checked")]));
    check("copy: nothing is saved until Save, and no question is asked", callsOf("save_month").length === 0 && !(await page.$(".kit-confirm")) && !mock.inputs["2031-11"]);
    await page.click("#in-save");
    const cfc = await confirmInfo(page);
    check("copy: Save then lists the new people", cfc.rows.join(" | ") === "Store target: — → 400 000 000 | Target split: Zz Ann: 75%, 300 000 000 so'm | Target split: Zz Bee: 25%, 100 000 000 so'm | Commission applies: Zz Bee: yes → no | Eligible for programmes: Zz Bee: yes → no", JSON.stringify(cfc.rows));
    await confirmOk(page);
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && S.inDoc.doc.inputs.sellers.length === 2 && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    check("copy: saved as typed", mock.inputs["2031-11"].sellers.map((x) => x.seller + ":" + x.plan_uzs + ":" + x.eligible).join() === "Zz Ann:300000000:true,Zz Bee:100000000:false");
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-copy");
    mock.dropPerson(B);
    await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); });
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && document.querySelector("#in-copy"));
    await page.click("#in-copy");
    check("copy: a person no longer on the list is left out, with one line saying so", (await col(".in-p-person")).join() === A && norm(await page.textContent("#in-skipped")) === "Left out, not on the list of salespeople: Zz Bee."
      && (await sum()) === "Shares add up to 75%. 25% of the store target is not given to anyone." && (await saveOff()), norm(await page.textContent("#screen-inputs")).slice(0, 300));
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("copy RU: the note, the line and the reason by Save are in Russian", norm(await page.textContent("#in-skipped")) === "Не перенесены, нет в списке продавцов: Zz Bee."
      && (await sum()) === "Доли в сумме дают 75%. 25% плана магазина никому не назначено." && norm(await page.textContent("#in-save-why")) === "Сохранить нельзя, пока доли не дадут ровно 100%."
      && (await page.$eval("#in-add", (b) => b.textContent)) === "Добавить сотрудника" && (await page.$eval("#in-copy", (b) => b.textContent)) === "Скопировать прошлый месяц", norm(await page.textContent("#in-save-why")));
    await ctx.close();

    // the programmes of the scheme in force, read-only, under the split
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-programmes");
    check("programmes: the line on caps stands above the list", norm(await page.textContent("#in-caps")) === "Every cap is per person. If two people each sell two watches, both are paid for two."
      && await page.evaluate(() => !!(document.querySelector("#in-caps").compareDocumentPosition(document.querySelector("#in-programmes")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    const progs = await cells(page, "#in-programmes tbody tr");
    check("programmes: one row each with what it pays, its cap and its condition in plain words", JSON.stringify(progs) === JSON.stringify([
      ["Two-piece ticket", "270 000", "2", "Two or more items on one receipt"], ["Watch focus", "640 000", "3", "Any watch, except Zz Skip"],
      ["Client recaptured", "430 000", "2", "A client with no purchase for more than 250 days who buys again"], ["New client", "220 000", "2", "First purchase of a new client"]]), JSON.stringify(progs));
    check("programmes: the other kinds of condition read plainly too", (await page.evaluate(() => [progCondition({ rule: { kind: "brand", brands: ["Zz One", "Zz Two"] } }), progCondition({ rule: { kind: "category", category: "jewellery" } }),
      progCondition({ rule: { kind: "category", category: "zzbags", exclude_brands: ["Zz One"] } }), progCondition({})].join(" | "))) === "Each piece of Zz One, Zz Two | Any piece of jewellery | Any piece in the category zzbags, except Zz One | —");
    check("programmes: the most one person can earn stands at the foot", norm(await page.textContent("#in-person-cap")) === "Most one person can earn on programmes in a month: 1 100 000 so'm.");
    check("programmes: the commission bands and the store guardrail are beside it", JSON.stringify(await cells(page, "#in-bands tbody tr")) === JSON.stringify([["below 85%", "0.00%"], ["from 85%", "0.40%"], ["from 105%", "0.70%"], ["from 125%", "1.20%"]])
      && JSON.stringify(await cells(page, "#in-guard tbody tr")) === JSON.stringify([["from 0%", "×0.83"], ["from 82%", "×0.91"], ["from 92%", "×0.96"], ["from 102%", "×1.00"]]), JSON.stringify([await cells(page, "#in-bands tbody tr"), await cells(page, "#in-guard tbody tr")]));
    check("programmes: nothing in the block can be typed or pressed", (await page.$$("#in-programmes input, #in-programmes button, #in-bands input, #in-guard input, .in-two button")).length === 0);
    check("programmes: the scheme is named", /^Scheme: Zz scheme, in force from October 2031\.$/.test(norm(await page.textContent("#in-scheme"))), norm(await page.textContent("#in-scheme")));
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    const ruTxt = norm(await page.textContent("#inputs-form"));
    check("programmes RU: the block is in Russian", norm(await page.textContent("#in-caps")) === "Каждый лимит считается на одного человека. Если двое продали по двое часов, каждому платят за двое."
      && /Программы мотивации/.test(ruTxt) && /Любые часы, кроме Zz Skip/.test(ruTxt) && /Два и более изделия в одном чеке/.test(ruTxt) && /Первая покупка нового клиента/.test(ruTxt)
      && /Клиент без покупок более 250 дней, который покупает снова/.test(ruTxt) && /Максимум по программам на одного человека в месяц: 1 100 000 сум\./.test(ruTxt) && /Ставки комиссии/.test(ruTxt) && /Коэффициент магазина/.test(ruTxt)
      && /от 85%/.test(ruTxt) && /0,40%/.test(ruTxt), ruTxt.slice(-600));
    await chooseLang(page, "en");
    // a month before any scheme: one line
    mock.seedLegacy("2031-09");
    await page.evaluate(() => setInMonth("2031-09")); await page.waitForSelector("#in-noscheme");
    check("programmes: a month with no scheme in force says so in one line", norm(await page.textContent("#in-noscheme")) === "No incentive scheme is on file for this month." && !(await page.$("#in-programmes")) && !(await page.$("#in-caps")));
    // that month was saved with typed targets: shown as they are, with the share they amount to
    check("old month: typed targets are shown as text with the share worked out, and a line saying so", JSON.stringify(await cells(page, "#in-split tbody tr")) === JSON.stringify([["Zz Ann", "60%", "60 000 000", "Yes", "Yes"], ["Zz Old Hand", "40%", "40 000 000", "No", "Yes"]])
      && norm(await page.textContent("#in-legacy")) === "This month was saved with typed targets. The shares shown are worked out from them." && (await page.$$("#in-split input, #in-split select")).length === 0
      && !!(await page.$("#in-convert")) && !(await saveOff()), JSON.stringify(await cells(page, "#in-split tbody tr")));
    await page.fill("#in-visits", "9");
    await page.click("#in-save");
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && S.inDoc.doc.inputs.visits === 9 && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    const cOld = callsOf("save_month").pop();
    check("old month: correcting the visits sends no split, asks nothing, and the typed targets stay", !("sellers" in cOld.inputs) && cOld.inputs.visits === 9
      && mock.inputs["2031-09"].sellers.map((x) => x.seller + ":" + x.plan_uzs + ":" + x.share_pct).join() === "Zz Ann:60000000:null,Zz Old Hand:40000000:null", JSON.stringify(cOld.inputs));
    await page.click("#in-convert");
    check("old month: Change the split makes rows of the people still on the list and names the others", (await col(".in-p-person")).join() === A && (await col(".in-p-share")).join() === "60"
      && norm(await page.textContent("#in-skipped")) === "Left out, not on the list of salespeople: Zz Old Hand." && (await saveOff()) && callsOf("save_month").length === 1);
    check("programmes: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // without the edit right: the same information as text
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer", hash: "#/inputs" }));
    await page.waitForSelector("#inputs-saved");
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    check("read-only: the split as text, with its sum line", JSON.stringify(await cells(page, "#in-split tbody tr")) === JSON.stringify([["Zz Ann", "75%", "150 000 000", "Yes", "Yes"], ["Zz Bee", "25%", "50 000 000", "No", "Yes"]])
      && (await sum()) === "Shares add up to 100%.", JSON.stringify(await cells(page, "#in-split tbody tr")));
    check("read-only: the preview, the programmes, the bands and the guardrail are there too", (await page.$$('.in-preview[data-person="Zz Ann"] tbody tr')).length === 3 && (await page.$$("#in-programmes tbody tr")).length === 4
      && !!(await page.$("#in-caps")) && !!(await page.$("#in-person-cap")) && (await page.$$("#in-bands tbody tr")).length === 4 && (await page.$$("#in-guard tbody tr")).length === 4);
    check("read-only: nothing to type, press or choose", (await page.$$("#screen-inputs input, #screen-inputs button, #screen-inputs select, #screen-inputs form")).length === 0);
    check("read-only: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // every width: nothing scrolls sideways, in both languages, with a row being edited; controls are 44 px targets
    for (const w of [360, 390, 768, 1024, 1280]) {
      ({ ctx, page, errors } = await setup(browser, { width: w, height: 800 }, { hash: "#/inputs" }));
      await page.waitForSelector("#in-plan");
      await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
      await page.click("#in-add");
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll(".table-wrap")].every((x) => x.scrollWidth <= x.clientWidth + 1));
      const en = await fits();
      const tall = await page.evaluate(() => [...document.querySelectorAll("#in-split select, #in-split input[type=text], #in-split .in-tickbox, #in-split .btn, #in-add, #in-copy, #in-save")].every((n) => n.getBoundingClientRect().height >= 44));
      const seen = await page.evaluate(() => [...document.querySelectorAll("#in-split .in-p-target, #in-split .in-p-share, #in-split .in-p-person")].every((n) => { const r = n.getBoundingClientRect(); return r.width >= 60 && r.left >= 0 && r.right <= window.innerWidth; }));
      await page.evaluate(() => setLang("ru"));
      await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
      check("split " + w + ": nothing scrolls sideways in English or Russian", en && (await fits()));
      check("split " + w + ": every control of the split is a 44 px target and is on screen", tall && seen);
      await shot(page, "w4-inputs-ru-" + w, true);
      await page.evaluate(() => setLang("en"));
      await shot(page, "w4-inputs-en-" + w, true);
      await ctx.close();
    }
  });

  /* Counts and "Paid" are typed on the Incentive screen, one person at a time (perf_save_payout). */
  await run("payout", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive" });
    const BEE = '.inc-person[data-seller="Zz Bee"] ', ANN = '.inc-person[data-seller="Zz Ann"] ';
    const vals = (box) => page.$$eval(box + ".inc-count", (ns) => ns.map((n) => n.value));
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const toastText = () => page.$eval("#toast", (t) => (t.classList.contains("show") ? t.textContent : ""));
    const errText = (box) => page.$eval(box + ".inc-err", (n) => (n.hidden ? "" : n.textContent));
    const reload = async () => { await page.reload(); await loaded(page); await page.waitForSelector("#inc-sellers"); };
    await page.waitForSelector("#inc-sellers");
    check("payout: a count box per programme for each person in the split, and one Paid box with Save", (await page.$$(BEE + ".inc-count")).length === 4 && (await page.$$(ANN + ".inc-count")).length === 4
      && (await page.$$(".inc-paid")).length === 2 && (await page.$$(".inc-save")).length === 2 && norm(await page.textContent(BEE + ".inc-save")) === "Save the payout");
    check("payout: the saved Paid is in its box, an empty one stays empty", (await page.$eval(ANN + ".inc-paid", (n) => n.value)) === "1400000" && (await page.$eval(BEE + ".inc-paid", (n) => n.value)) === "");
    check("payout: the hint says an empty count uses the tickets", norm(await page.textContent("#inc-how")) === "Leave a count empty to use the tickets.");
    check("payout: every box has a name for a screen reader", (await page.getAttribute(BEE + '.inc-count[data-key="newc"]', "aria-label")) === "Counted for New client" && (await page.getAttribute(BEE + ".inc-save", "aria-label")) === "Save the payout: Zz Bee");
    check("payout: nothing typed: leaving is not stopped", (await unloadPrevented()) === false);
    // nothing changed: no question, nothing sent
    await page.click(BEE + ".inc-save");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    check("payout: Save with nothing changed says so and sends nothing", (await toastText()) === "Nothing has changed." && callsOf("save_payout").length === 0 && !(await page.$(".kit-confirm")));
    // a count that is not a number
    await page.fill(BEE + '.inc-count[data-key="newc"]', "two");
    await page.click(BEE + ".inc-save");
    check("payout: a count that is not a whole number is refused in the page", (await errText(BEE)) === "A count is a whole number up to 9999." && callsOf("save_payout").length === 0 && !(await page.$(".kit-confirm"))
      && (await page.getAttribute(BEE + '.inc-count[data-key="newc"]', "aria-invalid")) === "true");
    // a count and Paid: the question lists both, Cancel sends nothing
    await page.fill(BEE + '.inc-count[data-key="newc"]', "2");
    await page.fill(BEE + ".inc-paid", "1 000 000");
    check("payout: typed and not saved: leaving is stopped", (await unloadPrevented()) === true);
    await page.click(BEE + ".inc-save");
    let q = await confirmInfo(page);
    check("payout: the question names the person and lists each change", q.title === "Save the payout for Zz Bee?" && q.ok === "Save"
      && q.rows.join(" / ") === "Counted: New client: 0 (from tickets) → 2 (typed in) / Paid: — → 1 000 000 so'm", JSON.stringify(q));
    await confirmCancel(page);
    check("payout: Cancel sends nothing and keeps what was typed", callsOf("save_payout").length === 0 && (await vals(BEE)).join() === ",,,2" && (await page.$eval(BEE + ".inc-paid", (n) => n.value)) === "1 000 000");
    // typed for another person too: saving one keeps the other's typing
    await page.fill(ANN + '.inc-count[data-key="focus"]', "3");
    await page.click(BEE + ".inc-save");
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved." );
    const sent = callsOf("save_payout")[0] || {};
    check("payout: what is sent: the month, the person, only the typed counts, Paid", callsOf("save_payout").length === 1 && sent.month === "2031-10" && sent.seller === "Zz Bee"
      && JSON.stringify(sent.programme_counts) === '{"newc":2}' && sent.paid_uzs === 1000000, JSON.stringify(sent));
    check("payout: the estimate follows: the amount, the total before the cap, and Paid with its difference",
      (await cells(page, BEE + ".inc-prog tbody tr"))[3].join("|") === "New client|0||2|220 000|440 000" && norm(await page.textContent(BEE + ".inc-prog tfoot")) === "Total1 100 000 (1 780 000)"
      && (await cells(page, '#inc-sellers tbody tr[data-seller="Zz Bee"]'))[0].slice(8).join("|") === "1 000 000|−100 000", JSON.stringify(await cells(page, '#inc-sellers tbody tr[data-seller="Zz Bee"]')));
    check("payout: the saved count stays in its box, the other person's typing is kept", (await vals(BEE)).join() === ",,,2" && (await vals(ANN)).join() === ",3,," && (await unloadPrevented()) === true);
    check("payout: the server holds the count and Paid", JSON.stringify(mock.inputs["2031-10"].sellers[1].programme_counts) === '{"newc":2}' && mock.inputs["2031-10"].sellers[1].paid_uzs === 1000000);
    // leaving with something typed asks first
    await page.click("#tab-inputs");
    q = await confirmInfo(page);
    check("payout: leaving the screen with a count typed asks first", q.title === "Leave without saving?");
    await confirmCancel(page);
    check("payout: Stay keeps the screen and the typing", !!(await page.$("#screen-incentive")) && (await vals(ANN)).join() === ",3,,");
    await page.fill(ANN + '.inc-count[data-key="focus"]', "");
    check("payout: typed back to what is saved: leaving is not stopped", (await unloadPrevented()) === false);
    // emptied: back to the tickets, Paid cleared
    await page.fill(BEE + '.inc-count[data-key="newc"]', "");
    await page.fill(BEE + ".inc-paid", "");
    await page.click(BEE + ".inc-save");
    q = await confirmInfo(page);
    check("payout: an emptied count goes back to the tickets, and the question says so", q.rows.join(" / ") === "Counted: New client: 2 (typed in) → 0 (from tickets) / Paid: 1 000 000 so'm → —", JSON.stringify(q.rows));
    await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-save').disabled && document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-prog tfoot').textContent.includes("(1 340 000)"));
    check("payout: sent with no count and no Paid", JSON.stringify(callsOf("save_payout")[1].programme_counts) === "{}" && callsOf("save_payout")[1].paid_uzs === null && mock.inputs["2031-10"].sellers[1].paid_uzs === null);
    // the server's refusal is shown beside the person, and the typing stays
    await page.fill(BEE + ".inc-paid", "5");
    mock.inputs["2031-10"].sellers.splice(1, 1);
    await page.click(BEE + ".inc-save");
    await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-err').hidden);
    check("payout: a refusal from the server is shown under the person, the typing stays", (await errText(BEE)) === "That person is not in this month's target split. Add them on the Inputs screen first."
      && (await page.$eval(BEE + ".inc-paid", (n) => n.value)) === "5" && !(await page.$eval(BEE + ".inc-save", (b) => b.disabled)));
    // a person who sold but is not in the split: nothing to type, and the reason
    await page.evaluate(() => dropTyping());
    await reload();
    check("payout: a person outside the split has no boxes, and the screen says why", (await page.$$(BEE + ".inc-count, " + BEE + ".inc-paid, " + BEE + ".inc-save")).length === 0
      && norm(await page.textContent(BEE + ".inc-outside")) === "Not in this month's target split, so counts and Paid cannot be typed. Add them on Inputs first." && (await page.$$(ANN + ".inc-count")).length === 4);
    await ctx.close();

    // not eligible this month: the counts stay on show, greyed, the amount is nil; Paid can still be typed
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive" }));
    mock.inputs["2031-10"].sellers[1].eligible = false;
    mock.inputs["2031-10"].sellers[1].programme_counts = { focus: 2 };
    await reload();
    check("not eligible: the screen says so for that person only", norm(await page.textContent(BEE + ".inc-not-eligible")) === "Not eligible for programmes this month" && !(await page.$(ANN + ".inc-not-eligible")));
    const off = await cells(page, BEE + ".inc-prog tbody tr");
    check("not eligible: the counts are shown as text, the typed one keeps its box so it can be emptied, every amount nil", (await page.$$(BEE + ".inc-count")).length === 1
      && (await page.$eval(BEE + '.inc-count[data-key="focus"]', (n) => n.value)) === "2"
      && off.map((r) => r[1] + "|" + r[2] + "|" + r[5]).join(" / ") === "1|1|0 / 1||0 / 1|1|0 / 0|0|0" && norm(await page.textContent(BEE + ".inc-prog tfoot")) === "Total0", JSON.stringify(off));
    check("not eligible: the table is greyed", await page.evaluate((sel) => { const t = document.querySelector(sel + ".inc-prog"), a = document.querySelector('.inc-person[data-seller="Zz Ann"] .inc-prog');
      return t.classList.contains("inc-off") && !a.classList.contains("inc-off") && getComputedStyle(t.querySelector("tbody td")).color !== getComputedStyle(a.querySelector("tbody td")).color; }, BEE));
    check("not eligible: Paid can still be typed for that person", !!(await page.$(BEE + ".inc-paid")) && !!(await page.$(BEE + ".inc-save")));
    await page.fill(BEE + ".inc-paid", "70000");
    await page.click(BEE + ".inc-save");
    q = await confirmInfo(page);
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    check("not eligible: saving Paid keeps the count typed earlier", q.rows.join() === "Paid: — → 70 000 so'm" && JSON.stringify(callsOf("save_payout")[0].programme_counts) === '{"focus":2}' && callsOf("save_payout")[0].paid_uzs === 70000, JSON.stringify(callsOf("save_payout")[0]));
    // every width, both languages: nothing scrolls sideways, every control is a 44 px target
    for (const w of [360, 390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 });
      for (const lang of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), lang);
        await page.waitForFunction((l) => (l === "ru") === /Сохранить выплату/.test(document.querySelector(".inc-save").textContent), lang);
        const tall = await page.evaluate(() => [...document.querySelectorAll(".inc-count, .inc-paid, .inc-save")].every((n) => { const r = n.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= window.innerWidth + 1; }));
        check("payout " + w + " " + lang + ": no sideways scroll, 44 px controls, all on screen", (await noHScroll(page)) && tall);
        if (w === 360) await shot(page, "p-payout-360-" + lang, true);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => setLang("ru"));
    await page.waitForFunction(() => /Сохранить выплату/.test(document.querySelector(".inc-save").textContent));
    check("payout RU: the notice, the hint, the labels", norm(await page.textContent(BEE + ".inc-not-eligible")) === "В этом месяце не участвует в программах" && norm(await page.textContent("#inc-how")) === "Оставьте количество пустым, чтобы считать по чекам."
      && /Выплачено, сум/.test(await page.textContent(ANN + ".inc-pay")) && (await page.$eval(BEE + '.inc-count[data-key="focus"]', (n) => n.value)) === "2", norm(await page.textContent(ANN + ".inc-pay")));
    await page.fill(ANN + '.inc-count[data-key="newc"]', "1");
    await page.click(ANN + ".inc-save");
    q = await confirmInfo(page);
    check("payout RU: the question is in Russian", q.title === "Сохранить выплату для Zz Ann?" && q.ok === "Сохранить" && /^Засчитано: Новый клиент: \d+ \(по чекам\) → 1 \(введено вручную\)$/.test(q.rows.join(" / ")), JSON.stringify(q));
    await confirmCancel(page);
    await page.evaluate(() => { dropTyping(); setLang("en"); });
    await reload();
    // the count typed earlier can be emptied (else the person could never be taken out of the split)
    await page.fill(BEE + '.inc-count[data-key="focus"]', "");
    await page.click(BEE + ".inc-save");
    q = await confirmInfo(page);
    await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-count'));
    { const last = callsOf("save_payout").slice(-1)[0];
      check("not eligible: the typed count can be emptied", q.rows.length === 1 && /2 \(typed in\)/.test(q.rows[0]) && JSON.stringify(last.programme_counts) === "{}", JSON.stringify([q.rows, last])); }
    check("payout: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // without the edit right: the same figures as text, nothing to type or save
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "viewer", hash: "#/incentive" }));
    mock.inputs["2031-10"].sellers[1].programme_counts = { newc: 1 };
    await reload();
    check("viewer: no count box, no Paid box, no Save, no hint", (await page.$$(".inc-count, .inc-paid, .inc-save, #inc-how, .inc-outside")).length === 0);
    check("viewer: a count typed over the tickets is marked", (await cells(page, BEE + ".inc-prog tbody tr"))[3].slice(1, 3).join("|") === "0|1 (typed in)", JSON.stringify(await cells(page, BEE + ".inc-prog tbody tr")));
    check("viewer: Paid is still readable in the table", /1 400 000/.test(norm(await page.textContent('#inc-sellers tbody tr[data-seller="Zz Ann"]'))) && (await noHScroll(page)));
    check("viewer: nothing was sent, no script errors", callsOf("save_payout").length === 0 && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* A plan save on Inputs never carries the counts or "Paid", and they are still there after it. */
  await run("plan save keeps payout", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive" });
    const BEE = '.inc-person[data-seller="Zz Bee"] ', row = (k) => "#in-split tbody tr:nth-child(" + k + ") ";
    await page.fill(BEE + '.inc-count[data-key="newc"]', "2");
    await page.fill(BEE + ".inc-paid", "1 000 000");
    await page.click(BEE + ".inc-save");
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    const held = () => { const r = mock.inputs["2031-10"].sellers.find((x) => x.seller === "Zz Bee"); return JSON.stringify(r.programme_counts) + " " + r.paid_uzs + " " + r.share_pct + " " + r.plan_uzs; };
    const before = held();
    await page.click("#tab-inputs");
    await page.waitForSelector("#in-plan");
    await page.evaluate(() => setInMonth("2031-10"));
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelectorAll("#in-split tbody tr").length === 2);
    const shares = await page.$$eval("#in-split .in-p-share", (ns) => ns.map((n) => n.value));
    // the store target and both shares change
    await page.fill("#in-plan", "300 000 000");
    await page.fill(row(1) + ".in-p-share", "55");
    await page.fill(row(2) + ".in-p-share", "45");
    await page.click("#in-save");
    const q = await confirmInfo(page);
    await confirmOk(page);
    await page.waitForFunction(() => { const n = document.querySelector("#in-saved-note"); return n && /Saved\./.test(n.textContent); });
    const sent = callsOf("save_month")[0] || { inputs: {} };
    check("plan save: the question lists the target and the shares, nothing about counts or Paid", q.rows.length === 3 && /^Store target: /.test(q.rows[0]) && !/Paid|Counted/.test(q.rows.join(" ")), JSON.stringify(q.rows));
    check("plan save: a row is sent as person, share and the two ticks only", callsOf("save_month").length === 1 && (sent.inputs.sellers || []).length === 2
      && sent.inputs.sellers.every((x) => Object.keys(x).sort().join() === "commission,eligible,person_id,share_pct") && shares.join() !== "55,45", JSON.stringify(sent.inputs.sellers));
    check("plan save: the target changed, the count and Paid on file did not", before.startsWith('{"newc":2} 1000000 ') && held().startsWith('{"newc":2} 1000000 ') && held() !== before, before + " / " + held());
    await page.click("#tab-incentive");
    await page.waitForSelector(BEE + ".inc-paid");
    check("plan save: Incentive still shows the typed count and Paid", (await page.$eval(BEE + '.inc-count[data-key="newc"]', (n) => n.value)) === "2" && (await page.$eval(BEE + ".inc-paid", (n) => n.value)).replace(/\s/g, "") === "1000000"
      && /1 000 000/.test(norm(await page.textContent('#inc-sellers tbody tr[data-seller="Zz Bee"]'))));
    check("plan save: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("russian, portrait, lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Октябрь 2031/.test(document.querySelector("#screen-month .title").textContent));
    const t = norm(await page.textContent("#screen-month"));
    check("RU: the month screen is in Russian", /Чистые продажи/.test(t) && /К плану/.test(t) && /4 чека/.test(t) && /Разбор отклонения/.test(t) && /Не входит в розничную базу/.test(t) && /Учредитель/.test(t) && /Возвращённые/.test(t), t.slice(0, 200));
    check("RU: percentages use a comma", /\+10,5%/.test(await page.textContent("#hl-ly")));
    check("RU: tabs and picker", (await page.$$eval(".kit-tab", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Месяц|Год|Бренды|Мотивация|Вводные" && (await page.$eval("#month-select option", (o) => o.textContent)) === "Октябрь 2031");
    check("RU 768 month: no sideways scroll", await noHScroll(page));
    // long real names and the longest Russian labels together must still fit
    await page.evaluate(() => { S.doc.tickets.forEach((x, i) => { x.client = ["Zz Абдусаттаров Рустамбек", "Zz Сайфутдинова Амина", "Zz Мирджалалов Шахзод"][i % 3]; x.seller = "Zz Sayfutdinova"; if (i % 2) { x.basis = "founder"; } }); renderAll(); });
    check("RU 768 month: long client names wrap instead of pushing the table wide", await noHScroll(page));
    check("portrait: every control is a 44 px target", await page.evaluate(() => [...document.querySelectorAll(".month-picker .btn, #month-select, .kit-tab, .kit-hbtn")].every((n) => n.getBoundingClientRect().height >= 44)));
    await shot(page, "p04-month-ru-portrait", true);
    await page.click("#tab-incentive");
    await page.waitForSelector("#inc-sellers");
    check("RU 768 incentive: Russian programme names, no sideways scroll", /Фокус на часы/.test(await page.textContent("#screen-incentive")) && (await noHScroll(page)));
    await page.click("#tab-inputs");
    await page.waitForSelector("#in-plan");
    check("RU 768 inputs: no sideways scroll", await noHScroll(page));
    // lock: nothing left behind, on screen or in memory; a lost session locks too
    await page.click("#tab-month");
    await page.waitForSelector("#tickets");
    await page.hover('#trend-chart g.bar[data-month="2031-10"]');
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
    await handedOver(page);
    check("lock: the page hands over to the home page, nothing left, no tooltip, nothing in memory", await page.evaluate(() => document.querySelector("#app").children.length === 0 && !document.querySelector(".chart-tip") && S.doc === null && S.span === null && S.form === null));
    await login(page, "demo");
    await loaded(page);
    check("lock: unlocking comes back to the same month", await page.evaluate(() => S.month === "2031-10" && !!document.querySelector("#hl-net")));
    mock.expire();
    await page.click("#month-prev");
    await handedOver(page);
    check("lost session: the page locks and hands over to the home page", (await gates(page)).join() === "performance" && await page.evaluate(() => document.querySelector("#app").children.length === 0));
    check("RU and lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("currency", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const pressed = () => page.$$eval("header.kit-head .kit-cur button", (bs) => bs.map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-pressed")).join("|"));
    check("currency: the switch starts on so'm", (await pressed()) === "UZS:true|USD:false", await pressed());
    await page.click('header.kit-head .kit-cur button[data-cur="usd"]');
    await page.waitForFunction(() => /\$17 500/.test(document.querySelector("#hl-net").textContent));
    check("currency: USD pressed", (await pressed()) === "UZS:false|USD:true");
    check("currency: headline in dollars at 12 000, so'm underneath", norm(await page.textContent("#hl-net")) === "Net sales$17 500210 000 000 so'm4 tickets", norm(await page.textContent("#hl-net")));
    check("currency: plan and gap in dollars", norm(await page.textContent("#hl-plan")) === "Against plan105%plan $16 667gap +833 USD", norm(await page.textContent("#hl-plan")));
    const kpi = await cells(page, "#kpi tbody tr"); const rowOf = (k) => kpi.find((r) => r[0] === k);
    check("currency: money rows are converted, counts and ratios are not", rowOf("Net sales")[1] === "17 500" && rowOf("Average ticket (NSPT)")[1] === "4 375" && rowOf("Large tickets, value")[1] === "10 833"
      && rowOf("Tickets")[1] === "4" && rowOf("Units per ticket (UPT)")[1] === "1.00" && rowOf("Visits")[1] === "16" && rowOf("Net sales")[3] === "+10.5%", JSON.stringify([rowOf("Net sales"), rowOf("Tickets")]));
    check("currency: lifecycle, trend and ticket amounts in dollars", (await cells(page, "#life tbody tr"))[0].join("|") === "New|1|2 000|11.4%"
      && (await cells(page, "#trend tbody tr"))[0].slice(0, 5).join("|") === "Oct 2031|17 500|16 667|4|4 375" && (await cells(page, "#tickets tbody tr"))[0][6] === "4 167");
    const br = (await cells(page, "#bridge-ly .br-row")).map((r) => r[2]);
    const n = (s) => Number(s.replace(/\s/g, "").replace("−", "-").replace("+", ""));
    check("currency: the bridge still adds up exactly in dollars", br[0] === "15 833" && br[4] === "17 500" && n(br[0]) + n(br[1]) + n(br[2]) + n(br[3]) === n(br[4]), br.join("|"));
    check("currency: the chart says its unit", /Net sales by month, USD/.test(await page.textContent("#trend-chart")) && (await page.getAttribute("#trend-chart svg", "aria-label")) === "Net sales by month, USD");
    await page.hover('#trend-chart g.bar[data-month="2031-10"]');
    check("currency: the tooltip is in dollars", /Net sales: \$17 500/.test(await page.textContent(".chart-tip")), await page.textContent(".chart-tip"));
    await page.mouse.move(5, 5);
    await page.click("#tab-incentive"); await page.waitForSelector("#inc-sellers");
    check("currency: incentive in dollars", (await cells(page, "#inc-sellers tbody tr"))[0].join("|") === "Zz Ann|13 333|12 500|107%|0.70%|93|18|112|117|+5", (await cells(page, "#inc-sellers tbody tr"))[0].join("|"));
    check("currency: programme counts stay counts, pay is converted", (await cells(page, '.inc-prog[data-seller="Zz Bee"] tbody tr'))[1].join("|") === "Watch focus|1||3|53|53", (await cells(page, '.inc-prog[data-seller="Zz Bee"] tbody tr'))[1].join("|"));
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    check("currency: inputs stay in so'm, say so, and carry no currency switch", /Inputs are always typed in so'm/.test(await page.textContent("#screen-inputs")) && !(await page.$(".kit-cur")));
    await page.click("#tab-year"); await page.waitForSelector("#yr-net");
    check("currency: the year in dollars", norm(await page.textContent("#yr-net")).startsWith("Net sales, year to date$19 167") && (await cells(page, "#yr-months tbody tr"))[9][1] === "17 500", norm(await page.textContent("#yr-net")));
    await page.click("#tab-brands"); await page.waitForSelector("#br-table");
    check("currency: brands in dollars, arrival values stay in USD as loaded", (await cells(page, "#br-table tbody tr"))[0].slice(0, 2).join("|") === "Zz Other|12 500" && (await cells(page, "#arr-table tbody tr"))[0][2] === "120 000");
    await page.reload(); await loaded(page);
    check("currency: the choice survives a reload", (await pressed()) === "UZS:false|USD:true");
    await chooseLang(page, "ru"); await page.click("#tab-month"); await page.waitForSelector("#hl-net");
    await page.click('header.kit-head .kit-cur button[data-cur="uzs"]');
    await page.waitForFunction(() => /210 000 000 сум/.test(document.querySelector("#hl-net").textContent));
    check("currency: back to so'm, dollars underneath", norm(await page.textContent("#hl-net")).startsWith("Чистые продажи210 000 000 сум$17 500") && (await noHScroll(page)), norm(await page.textContent("#hl-net")));
    check("currency: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("year", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/year" });
    await page.waitForSelector("#yr-net");
    check("year: opens on the latest year with its own picker", (await page.textContent("#screen-year .title")).trim() === "2031" && (await page.$$eval("#year-select option", (o) => o.map((x) => x.value))).join() === "2031,2030"
      && await page.$eval("#year-next", (b) => b.disabled) && !(await page.$("#month-select")) && callsOf("year").map((c) => c.year).join() === "2031");
    check("year: says which months are compared", (await page.textContent("#year-period")).trim() === "Year to date, January to October 2031");
    const hl = async (id) => norm(await page.textContent(id));
    check("year: net sales to date", (await hl("#yr-net")) === "Net sales, year to date230 000 000 so'm$19 1675 tickets", await hl("#yr-net"));
    check("year: against plan counts only the months that have a plan", (await hl("#yr-plan")) === "Against plan, planned months105%plan to date 200 000 000 so'msales of those months 210 000 000 so'm", await hl("#yr-plan"));
    check("year: against the same months last year", (await hl("#yr-ly")) === "Against the same months last year+21.1%same months last year 190 000 000 so'mlast year in full 190 000 000 so'm", await hl("#yr-ly"));
    check("year: four charts, twelve points each", await page.evaluate(() => ["yr-chart-net", "yr-chart-cum", "yr-chart-tickets", "yr-chart-atv"].every((id) => document.querySelectorAll("#" + id + " g.bar").length === 12)));
    check("year: this year filled, last year outlined, months not reached greyed, with a legend", await page.evaluate(() => { const g = (k) => document.querySelector('#yr-chart-net g.bar[data-key="' + k + '"]');
      return !!g("2031-10").querySelector(".mark") && !!g("2031-10").querySelector(".mark2") && !g("2031-03").querySelector(".mark") && g("2031-11").classList.contains("off") && !g("2031-10").classList.contains("off")
        && document.querySelector("#yr-chart-net .chart-legend").textContent.includes("This year") && document.querySelector("#yr-chart-net .chart-legend").textContent.includes("Last year"); }));
    check("year: the cumulative chart has this year, last year and plan, and this year stops at October", await page.evaluate(() => {
      const c = document.querySelector("#yr-chart-cum"); return c.querySelectorAll("polyline.line").length === 3 && c.querySelector("polyline.s-cur").getAttribute("points").split(" ").length === 10
        && c.querySelector("polyline.s-ly").getAttribute("points").split(" ").length === 12 && /Plan \(cumulative\)/.test(c.querySelector(".chart-legend").textContent); }));
    await page.hover('#yr-chart-net g.bar[data-key="2031-10"]');
    check("year: a bar's tooltip gives the month, this year, last year and plan", norm(await page.textContent(".chart-tip")) === "October 2031Net sales: 210 000 000 so'mLast year: 190 000 000 so'mPlan: 200 000 000 so'm", norm(await page.textContent(".chart-tip")));
    await page.mouse.move(5, 5);
    await page.focus('#yr-chart-cum g.bar[data-key="5"]');
    check("year: the cumulative tooltip, by keyboard", norm(await page.textContent(".chart-tip")) === "June 2031This year: 20 000 000 so'mLast year: 0 so'm", norm(await page.textContent(".chart-tip")));
    await page.evaluate(() => document.activeElement.blur());
    const rows = await cells(page, "#yr-months tbody tr");
    check("year: twelve months in the table with last year, plan and conversion", rows.length === 12 && rows[9].join("|") === "Oct 2031|210 000 000|190 000 000|+10.5%|200 000 000|4|52 500 000|1.00|2.3%|130 000 000|25%" && rows[5].slice(0, 4).join("|") === "Jun 2031|20 000 000|0|—", rows[9].join("|"));
    check("year: the total line and the bridge", (await cells(page, "#yr-total"))[0].slice(0, 6).join("|") === "Total to date|230 000 000|190 000 000|+21.1%|200 000 000|5"
      && (await cells(page, "#yr-bridge .br-row")).map((r) => r[2]).join("|") === "190 000 000|+285 000 000|0|−245 000 000|230 000 000", (await cells(page, "#yr-bridge .br-row")).map((r) => r[2]).join("|"));
    check("year 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p05-year", true);
    // another year, then a month from the table
    await page.click("#year-prev");
    await page.waitForFunction(() => S.year === 2030 && S.yearDoc && S.yearDoc.doc && S.yearDoc.key === "2030");
    check("year: the previous year is asked and drawn", (await page.textContent("#screen-year .title")).trim() === "2030" && callsOf("year").pop().year === 2030 && /No plan typed in for this year/.test(await page.textContent("#yr-plan")));
    await page.click('#yr-months tr[data-month="2030-10"] a');
    await page.waitForFunction(() => S.month === "2030-10" && S.doc && !S.busy && document.querySelector("#screen-month"));
    check("year: a month in the table opens that month", (await page.textContent("#screen-month .title")).trim() === "October 2030");
    // a failed load can be retried; a correction makes the year load again
    mock.failNext = "year";
    await page.evaluate(() => { S.yearDoc = null; });
    await page.click("#tab-year"); await page.waitForSelector("#doc-err");
    await page.click("#doc-err button"); await page.waitForSelector("#yr-net");
    check("year: Try again loads it", (await page.textContent("#screen-year .title")).trim() === "2030");
    check("year: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Seven tabs, the Month/Year switch and the picker on one line, so the bar stays on Brands as on the other screens.
  await run("brands: one line of tabs on an iPad on its side", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/brands", pass: "boss" });
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), lang);
      for (const w of [1024, 1112]) for (const mode of ["month", "year"]) {
        await page.setViewportSize({ width: w, height: w === 1024 ? 768 : 834 });
        await page.click('#brand-mode [data-mode="' + mode + '"]'); await page.waitForTimeout(100);
        const g = await page.evaluate(() => { const n = document.querySelector(".kit-tabs"), cs = [...n.querySelectorAll(".kit-tab, button, select")]; scrollTo(0, 300);
          const o = { h: n.getBoundingClientRect().height, tabs: n.querySelectorAll(".kit-tab").length, small: cs.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length, goes: document.documentElement.classList.contains("kit-bar-goes") }; scrollTo(0, 0); return o; });
        check("brands " + lang + " " + w + " " + mode + ": tabs, switch and picker on one line, 44 px each, the bar stays", g.h <= 54 && g.tabs === 7 && g.small === 0 && !g.goes, JSON.stringify(g));
      }
    }
    check("brands one line: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("brands", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/brands" });
    await page.waitForSelector("#br-table");
    const pressed = () => page.$$eval("#brand-mode button", (bs) => bs.map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-pressed")).join("|"));
    check("brands: opens on the month, with the period switch and the month picker", (await page.textContent("#screen-brands .title")).trim() === "Brands, October 2031" && (await pressed()) === "Month:true|Year:false"
      && !!(await page.$("#month-select")) && callsOf("brands").pop().month === "2031-10");
    check("brands: headline: top brand, brands sold, on hand", norm(await page.textContent("#br-top")) === "Top brandZz Other150 000 000 so'm71% of sales" && norm(await page.textContent("#br-count")) === "Brands sold3of 4 on hand"
      && norm(await page.textContent("#br-stock")) === "On hand today21 piecesretail value 696 000 000 so'mand 2 on the way" && !(await page.$("#brand-period")), norm(await page.textContent("#br-stock")) + " / " + norm(await page.textContent("#br-top")) + " / " + norm(await page.textContent("#br-count")));
    const rows = await cells(page, "#br-table tbody tr");
    check("brands: every brand with sales, share, last year, units, discount and stock", rows.length === 4 && rows[0].join("|") === "Zz Other|150 000 000|71.4%|0|—|3|50 000 000|2.0%|4|96 000 000"
      && rows[1].slice(0, 5).join("|") === "Zz Brand|40 000 000|19.1%|190 000 000|−78.9%" && rows[3].slice(0, 3).join("|") === "Zz Sleeping House|0|0.0%", rows[0].join("|") + " // " + rows[1].join("|") + " // " + rows[3].join("|"));
    check("brands: the total line", (await cells(page, "#br-total"))[0].join("|") === "All brands|210 000 000|100.0%|190 000 000|+10.5%|5|—|—|21|696 000 000", (await cells(page, "#br-total"))[0].join("|"));
    check("brands: the chart shows brands that sold now or last year, largest first", (await page.$$eval("#br-chart g.bar", (gs) => gs.map((g) => g.dataset.key))).join() === "Zz Other,Zz Brand,Zz Focus");
    await page.hover('#br-chart g.bar[data-key="Zz Brand"]');
    check("brands: tooltip", norm(await page.textContent(".chart-tip")) === "Zz BrandNet sales: 40 000 000 so'mLast year: 190 000 000 so'mShare: 19.1%", norm(await page.textContent(".chart-tip")));
    await page.mouse.move(5, 5);
    check("arrivals: by month through the year and by year, with what sold from them", /by date of arrival/.test(await page.textContent("#arr-note")) && (await page.$$eval("#arr-chart g.bar", (gs) => gs.map((g) => g.dataset.key))).join() === "2030,2031"
      && (await page.$$("#arr-chart-months g.bar")).length === 12 && await page.evaluate(() => !!document.querySelector('#arr-chart-months g.bar[data-key="2031-10"] .mark') && !document.querySelector('#arr-chart-months g.bar[data-key="2031-09"] .mark')));
    await page.hover('#arr-chart-months g.bar[data-key="2031-10"]');
    check("arrivals: a month's tooltip", norm(await page.textContent(".chart-tip")) === "October 2031Arrived: 18Sold from them: 4Still on hand from them: 14Arrived, retail value, USD: $168 000", norm(await page.textContent(".chart-tip")));
    await page.mouse.move(5, 5);
    check("arrivals: by brand for the period on screen, largest value first", (await cells(page, "#arr-table thead tr"))[0][1] === "Arrived in October 2031, units"
      && (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join(" / ") === "Zz Brand|12|120 000|2|17%|10 / Zz Other|6|48 000|2|33%|4" && (await cells(page, "#arr-total"))[0].slice(0, 3).join("|") === "All brands|18|168 000",
      (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join(" / "));
    check("on hand by year of arrival, with the unknown ones named", (await cells(page, "#onhand-table tbody tr")).map((r) => r.join("|")).join(" / ") === "2030|4 / 2031|14 / Arrival date not known|3");
    check("brands 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p06-brands", true);
    // a month with no arrivals says so
    await page.click("#month-prev");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "m2031-09");
    check("arrivals: a month with none says so", /Nothing arrived in this period/.test(await page.textContent("#arr-table")) && /No sales in this period/.test(await page.textContent("#screen-brands")));
    await page.click("#month-next");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "m2031-10");
    // the year
    await page.click('#brand-mode button[data-mode="year"]');
    await page.waitForFunction(() => S.brandMode === "year" && S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "y2031");
    check("brands: the year, with the year picker", (await page.textContent("#screen-brands .title")).trim() === "Brands, 2031" && !!(await page.$("#year-select")) && !(await page.$("#month-select")) && callsOf("brands").pop().year === 2031 && (await pressed()) === "Month:false|Year:true");
    check("brands: a year still running says last year is the same months", norm(await page.textContent("#brand-period")) === "January to October 2031; last year is the same months.", await page.textContent("#brand-period").catch(() => "none"));
    await page.click("#year-prev");
    await page.waitForFunction(() => S.brandDoc && S.brandDoc.doc && S.brandDoc.key === "y2030");
    check("brands: a whole year carries no such note", !(await page.$("#brand-period")));
    check("brands: a year with no sales says so and still shows stock and arrivals", /No sales in this period/.test(await page.textContent("#screen-brands")) && !(await page.$("#br-chart"))
      && (await cells(page, "#arr-table tbody tr")).map((r) => r.join("|")).join() === "Zz Brand|3|30 000|3|100%|0");
    await page.reload(); await loaded(page); await page.waitForSelector("#br-table");
    check("brands: the period choice survives a reload", (await pressed()) === "Month:false|Year:true");
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Бренды, 2030/.test(document.querySelector("#screen-brands .title").textContent));
    check("brands RU", /Поступления/.test(await page.textContent("#screen-brands")) && /по дате прихода/.test(await page.textContent("#arr-note")) && (await page.$$eval("#brand-mode button", (b) => b.map((x) => x.textContent.trim()))).join() === "Месяц,Год");
    check("brands: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("new screens portrait", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 }, { hash: "#/year" });
    await page.waitForSelector("#yr-net");
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /С начала года/.test(document.querySelector("#year-period").textContent));
    check("RU 768 year: Russian, no sideways scroll, 44 px targets", /К тем же месяцам прошлого года/.test(await page.textContent("#yr-ly")) && (await noHScroll(page))
      && await page.evaluate(() => [...document.querySelectorAll(".month-picker .btn, #year-select, .kit-tab, .cur-switch .btn, .kit-cur .kit-hbtn")].every((n) => n.getBoundingClientRect().height >= 44)));
    await shot(page, "p07-year-ru-portrait", true);
    await page.click("#tab-brands"); await page.waitForSelector("#br-table");
    check("RU 768 brands: no sideways scroll", await noHScroll(page));
    await shot(page, "p08-brands-ru-portrait", true);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    check("RU 768 inputs, a month ahead: no sideways scroll", /Вводные за Ноябрь 2031/.test(await page.textContent("#screen-inputs .title")) && (await noHScroll(page)));
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
    await handedOver(page);
    check("lock: the year, the brands and the inputs are gone from memory", await page.evaluate(() => S.yearDoc === null && S.brandDoc === null && S.inDoc === null && document.querySelector("#app").children.length === 0));
    check("new screens portrait: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("phone", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 });
    const vis = (sel) => page.evaluate((q) => { const n = document.querySelector(q); if (!n) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; }, sel);
    const pageFits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    const box = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, w: r.width }; });
    check("phone: a slim header: wordmark, tool name and the menu button; language, lock and currency are behind it",
      (await barParts(page)) === "brand,title,burger" && (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "false" && !(await vis(".kit-lang")) && !(await vis(".kit-cur")) && !(await vis("#kit-menu"))
      && (await box(".kit-head")).h <= 57, await barParts(page) + " " + JSON.stringify(await box(".kit-head")));
    const tabs = await page.$$eval(".kit-tab", (ts) => ts.map((t) => { const r = t.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }));
    check("phone: five tabs on one row, each a 44 px target", tabs.length === 5 && new Set(tabs.map((t) => t[0])).size === 1 && tabs.every((t) => t[1] >= 44 && t[2] >= 44), JSON.stringify(tabs));
    check("phone: the period picker sits under the tabs, outside the pinned header", (await vis("#period-bar #month-select")) && !(await page.$(".top #month-select"))
      && (await box("#period-bar")).bottom <= 170, JSON.stringify(await box("#period-bar")));
    check("phone month: the page is no wider than the screen", await pageFits(), String(await page.evaluate(() => document.documentElement.scrollWidth)));
    check("phone: every control in view is a 44 px target", await page.evaluate(() => [...document.querySelectorAll("button, select, .kit-tab")].filter((n) => n.getBoundingClientRect().width > 0)
      .every((n) => n.getBoundingClientRect().height >= 44)), await page.evaluate(() => [...document.querySelectorAll("button, select, .kit-tab")].filter((n) => n.getBoundingClientRect().width > 0 && n.getBoundingClientRect().height < 44).map((n) => n.id || n.className).join()));
    // a wide table scrolls in its own box and keeps its first column in place
    const first = async () => (await box("#kpi tbody tr th")).left;
    const l0 = await first();
    await page.$eval("#kpi", (t) => { t.closest(".table-wrap").scrollLeft = 120; });
    check("phone: a table scrolled sideways keeps its first column", (await page.$eval("#kpi", (t) => t.closest(".table-wrap").scrollLeft)) > 0 && Math.abs((await first()) - l0) < 1, l0 + " → " + (await first()));
    // scrolled down: the tabs stay, the navy bar and the picker go
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(100);
    const tb = await box(".kit-tabs");
    check("phone: scrolled down, only the tab row stays pinned", tb.top >= -1 && tb.top <= 1 && (await box(".kit-head")).bottom <= 1 && (await box("#period-bar")).bottom <= 0, JSON.stringify(tb));
    await page.evaluate(() => window.scrollTo(0, 0));
    // the menu
    await openMenu(page);
    check("phone: the menu opens with tools, sections, language, currency and lock", (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "true" && (await vis("#kit-menu .kit-p-lang")) && (await vis("#kit-menu [data-part=switches] .kit-cur"))
      && (await vis("#kit-menu [data-part=tools]")) && (await vis("#kit-menu [data-part=sections]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")) && /Demo Director/.test(await page.textContent("#kit-menu [data-part=person]")));
    check("phone: the sections are the tabs, Month marked", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join())) === "Month*,Year,Brands,Incentive,Inputs");
    await page.click('#kit-menu [data-part=switches] .kit-cur button[data-cur="usd"]');
    await page.waitForFunction(() => /\$17 500/.test(document.querySelector("#hl-net .hl-big").textContent));
    check("phone: choosing the currency applies it; the menu stays open, one panel, USD pressed", (await page.$$("#kit-menu")).length === 1 && (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "true"
      && (await page.getAttribute('#kit-menu .kit-cur button[data-cur="usd"]', "aria-pressed")) === "true");
    await page.keyboard.press("Escape");
    check("phone: Escape closes the menu", !(await vis("#kit-menu")) && (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "false");
    await openMenu(page);
    await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);
    check("phone: the menu is a panel from the right edge and the header keeps its height", await page.$eval("#kit-menu .kit-shell-panel", (m) => { const r = m.getBoundingClientRect(); return r.left >= window.innerWidth * 0.1 && r.top === 0 && Math.round(r.bottom) === window.innerHeight; })
      && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
    await page.mouse.click(10, 400);
    check("phone: a tap beside the panel closes it", !(await vis("#kit-menu")));
    await openMenu(page); await page.click('#kit-menu .kit-cur button[data-cur="uzs"]'); await closeMenu(page);
    // the year: charts drawn for the phone
    await page.click("#tab-year"); await page.waitForSelector("#yr-months");
    const ticks = await page.$$eval("#yr-chart-net text.tick", (ts) => ts.map((t) => t.getBoundingClientRect().height));
    check("phone year: chart labels are drawn at reading size", ticks.length === 12 && Math.min(...ticks) >= 10 && (await pageFits()) && !!(await page.$("#period-bar #year-select")), JSON.stringify(ticks.slice(0, 3)));
    check("phone year: the cumulative chart too", Math.min(...(await page.$$eval("#yr-chart-cum text.tick", (ts) => ts.map((t) => t.getBoundingClientRect().height)))) >= 10);
    await shot(page, "p09-year-phone", true);
    await page.click("#tab-brands"); await page.waitForSelector("#br-table");
    check("phone brands: fits, with the period switch and picker under the tabs", (await pageFits()) && (await vis("#period-bar #brand-mode")) && (await vis("#period-bar #month-select"))
      && Math.min(...(await page.$$eval("#br-chart text.tick", (ts) => ts.map((t) => t.getBoundingClientRect().height)))) >= 10);
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Бренды/.test(document.querySelector("#screen-brands .title").textContent));
    const act = await box("#tab-brands");
    check("phone RU: the tab in use is in view, the bar stays slim, the period picker comes right under the tabs (two rows of 90 px at most)", act.left >= 0 && act.right <= 391 && (await box(".kit-head")).h <= 57 && (await pageFits()) && (await box(".kit-tabs")).h <= 90 && Math.abs((await box("#period-bar")).top - (await box(".kit-tabs")).bottom) <= 1 && (await box("#period-bar")).h <= 90, JSON.stringify(act));
    await shot(page, "p10-brands-ru-phone", true);
    for (const r of ["incentive", "inputs", "month"]) { await page.evaluate((x) => { location.hash = "#/" + x; }, r); await page.waitForTimeout(300); check("phone RU " + r + ": the page is no wider than the screen", await pageFits()); }
    await shot(page, "p11-month-ru-phone", true);
    // turned on its side or opened on a tablet: the full header comes back
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => !document.querySelector("#period-bar"));
    check("wider than a phone: the full header returns, the currency switch in the bar", (await barParts(page)) === "brand,rule,title,switches,lock,burger" && (await vis("header.kit-head .kit-cur")) && !(await page.$("#period-bar")), await barParts(page));
    check("phone: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("season", async () => {
    // off unless it is the season or the preview is asked for
    let { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2026-11-10T09:00:00" });
    check("season: nothing is added outside the season", !(await page.$(".season-mark")));
    check("season: out of season the page carries no band", await page.evaluate(() => !document.documentElement.classList.contains("season-christmas") && !document.querySelector("style[data-season]") && Math.round(document.querySelector(".top").getBoundingClientRect().top) === 0),
      await page.evaluate(() => JSON.stringify([document.documentElement.className, !!document.querySelector("style[data-season]"), document.querySelector(".top").getBoundingClientRect().top, new Date().toString().slice(0, 15), location.search])));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2026-12-10T09:00:00" }));
    check("season: in December it is on by itself", (await page.$$(".season-mark img")).length === 1 && errors.length === 0, errors.join(" | "));
    check("season: 20 November to 14 January", await page.evaluate(() => seasonFor(new Date(2026, 10, 20)) === "christmas" && seasonFor(new Date(2027, 0, 14)) === "christmas"
      && seasonFor(new Date(2027, 0, 15)) === null && seasonFor(new Date(2026, 10, 19)) === null && seasonFor(new Date(2026, 11, 31)) === "christmas"));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "?season=christmas" }));
    const marks = () => page.$$eval(".season-mark img", (is) => is.map((i) => { const r = i.getBoundingClientRect(); return { k: i.dataset.k, alt: i.getAttribute("alt"), w: Math.round(r.width), h: Math.round(r.height), pe: getComputedStyle(i).pointerEvents }; }));
    // the decoration touches no text, control or figure
    const clear = () => page.evaluate(() => { const m = document.querySelector(".season-mark"); if (!m) return true; const a = m.getBoundingClientRect();
      const hit = (b) => !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom);
      const rng = document.createRange(); rng.selectNodeContents(document.querySelector("main .title"));
      return !hit(rng.getBoundingClientRect()) && [...document.querySelectorAll("main button, main select, main input, main table, main .hl, main .chart, main p, .top")].every((n) => !hit(n.getBoundingClientRect())); });
    let m = await marks();
    check("season month: one fir sprig at its display size, decorative only", m.length === 1 && m[0].k === "sprig" && m[0].w === 128 && m[0].h === 56 && m[0].alt === "" && m[0].pe === "none"
      && (await page.getAttribute(".season-mark", "aria-hidden")) === "true", JSON.stringify(m));
    check("season month: clear of the title, controls and figures", await clear());
    const band = await page.evaluate(() => { const b = getComputedStyle(document.body, "::before"); return { h: b.height, img: /^url\("data:image\/png/.test(b.backgroundImage), pe: b.pointerEvents, top: document.querySelector(".top").getBoundingClientRect().top }; });
    check("season: a band of snowflakes across the top of the page, above the header", band.h === "36px" && band.img && band.pe === "none" && Math.round(band.top) === 37, JSON.stringify(band));
    await shot(page, "p12-month-season");
    for (const r of ["year", "brands", "incentive"]) {
      await page.click("#tab-" + r); await page.waitForSelector("#screen-" + r); await page.waitForTimeout(150);
      m = await marks();
      check("season " + r + ": one small snowflake accent, clear of everything", m.length === 2 && m[0].k === "flake" && m[0].w === 20 && m[1].k === "mini" && m[1].w === 14 && (await clear()), JSON.stringify(m));
    }
    await shot(page, "p13-brands-season");
    await page.click("#tab-inputs"); await page.waitForSelector("#screen-inputs");
    check("season inputs: a working form carries no decoration", !(await page.$(".season-mark")));
    // a phone: the sprig steps aside for the small accent
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForSelector("#period-bar");
    await page.click("#tab-month"); await page.waitForSelector("#screen-month"); await page.waitForTimeout(150);
    m = await marks();
    check("season phone: the small accent only, and the page still fits", m.length === 2 && m[0].k === "flake" && (await clear()) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), JSON.stringify(m));
    await shot(page, "p14-month-season-phone");
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "?season=off" }));
    check("season: can be switched off by the address", !(await page.$(".season-mark")) && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The tool's own confirm box (it had no caller) is gone: a yes / no question would be the kit's kitConfirm.
  check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));

  // ---- unsaved typing (ui/unsaved.js): the month's inputs with a changed figure, and the Correct ticket sheet
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" });
    const CF = ".kit-confirm";
    const yes = async () => { await page.waitForSelector(CF + " [data-kit-ok]"); await page.waitForTimeout(350); await page.click(CF + " [data-kit-ok]"); };
    const no = async () => { await page.waitForSelector(CF + " [data-kit-cancel]"); await page.click(CF + " [data-kit-cancel]"); await page.waitForSelector(CF, { state: "detached" }); };
    const q = async () => { await page.waitForSelector(CF); return page.evaluate(() => { const d = document.querySelector(".kit-confirm"), t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim();
      return { n: document.querySelectorAll(".kit-confirm").length, title: t(d.querySelector(".kit-dlg-title")), ok: t(d.querySelector("[data-kit-ok]")), cancel: t(d.querySelector("[data-kit-cancel]")), focus: document.activeElement === d.querySelector("[data-kit-cancel]") }; }); };
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const hash = () => page.evaluate(() => location.hash);
    const val = (sel) => page.$eval(sel, (n) => n.value);
    await page.waitForSelector("#in-plan");
    await page.click("#in-month-prev");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan") && document.querySelector("#in-plan").value !== "");
    check("unsaved: nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await page.click("#in-add");
    check("unsaved: an empty seller row added: nothing typed yet", (await unloadPrevented()) === false);
    await page.fill("#in-plan", "1");
    check("unsaved: a changed figure: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#in-plan", "200000000");
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#in-plan", "Zz 1");
    await page.focus("#in-plan");
    // a tab (two fast taps: one question), the month switch, the wordmark, a tool and a section in the burger, Lock
    for (const [name, how] of [["a tab", () => page.evaluate(() => { const a = document.querySelector("#tab-month"); a.click(); a.click(); })],
      ["the month switch", () => tap("#in-month-next")],
      ["the month list", () => page.selectOption("#in-month-select", "2031-11")],
      ["the wordmark", () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:0"]'); }],
      ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const i = await q();
      check("unsaved: " + name + " asks once", kitQ(i) && (await confirms()) === 1, JSON.stringify(i));
      await no();
      check("unsaved: Stay on " + name + " keeps the figure, the month and the place", (await val("#in-plan")) === "Zz 1" && (await val("#in-month-select")) === "2031-10"
        && (await page.evaluate(() => S.inMonth)) === "2031-10" && (await hash()) === "#/inputs" && (await gates(page)).length === 0);
    }
    check("unsaved: Stay gives the focus back to the figure", (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "in-plan");
    // Leave on the month switch: the other month, the typing dropped
    await tap("#in-month-next"); await q(); await yes();
    await page.waitForFunction(() => S.inMonth === "2031-11");
    await page.waitForTimeout(100);
    check("unsaved: Leave on the month switch goes to that month and drops the typing", (await unloadPrevented()) === false && callsOf("save_month").length === 0);
    await page.click("#in-month-prev");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan") && document.querySelector("#in-plan").value !== "");
    check("unsaved: the month comes back as it is on file", (await val("#in-plan")) === "200000000");
    // Leave on a tab
    await page.fill("#in-plan", "Zz 1");
    await tap("#tab-month"); await q(); await yes();
    await page.waitForFunction(() => location.hash === "#/month"); await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there, drops the typing, saves nothing", (await unloadPrevented()) === false && callsOf("save_month").length === 0 && (await confirms()) === 0);
    // the browser's Back
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    await page.fill("#in-plan", "Zz 2"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await q()));
    await no(); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the figure", afterStay.hash === before.hash && afterStay.len === before.len && (await val("#in-plan")) === "Zz 2", JSON.stringify({ before, afterStay }));
    await page.goBack().catch(() => {});
    await q(); await yes();
    await page.waitForFunction(() => location.hash === "#/month"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone and drops the typing", (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a failed save still asks, a saved one does not
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    await page.fill("#in-plan", "210 000 000");
    mock.failNext = "save_month";
    await page.click("#in-save"); await confirmOk(page);          // the store target changed: Save is confirmed first
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("unsaved: after a failed save it is still dirty", (await unloadPrevented()) === true);
    await tap("#tab-month");
    check("unsaved: after a failed save a tab still asks", kitQ(await q()));
    await no();
    await page.click("#in-save"); await confirmOk(page);
    await page.waitForFunction(() => S.doc.inputs.plan_uzs === 210000000 && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await tap("#tab-month"); await page.waitForTimeout(150);
    check("unsaved: after a save a tab goes at once", (await confirms()) === 0 && (await hash()) === "#/month");
    // the Correct ticket sheet
    await page.waitForSelector("#tickets .tk-correct");
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("unsaved: the sheet with nothing typed: not dirty", (await unloadPrevented()) === false);
    await page.click("#tk-cancel"); await page.waitForTimeout(100);
    check("unsaved: the sheet with nothing typed: Cancel closes at once", (await confirms()) === 0 && !(await page.$("#tk-dialog")));
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why");
    check("unsaved: the sheet with a note typed: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.focus("#tk-note");
    for (const [name, how] of [["its Close", () => page.click("#tk-dialog-close")], ["its scrim", () => page.mouse.click(10, 10)],
      ["a tab", () => tap("#tab-year")], ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      check("unsaved: the sheet: " + name + " asks once", kitQ(await q()));
      await no();
      check("unsaved: the sheet: Stay on " + name + " keeps it and the note", !!(await page.$("#tk-dialog")) && (await val("#tk-note")) === "Zz why" && (await hash()) === "#/month");
    }
    await page.click("#tk-dialog-close"); await q(); await yes();
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("unsaved: the sheet: Leave closes it and sends nothing", callsOf("mark_ticket").length === 0 && (await unloadPrevented()) === false);
    // Cancel is the explicit discard: with a note typed it closes at once, sends nothing, asks nothing
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why");
    await page.click("#tk-cancel"); await page.waitForTimeout(100);
    check("unsaved: the sheet: Cancel with a note typed closes at once, sends nothing, no question", (await confirms()) === 0 && !(await page.$("#tk-dialog"))
      && callsOf("mark_ticket").length === 0 && (await unloadPrevented()) === false);
    // Escape closes the sheet like its Close: at once with nothing typed, through the unsaved question otherwise
    const sheetCalls = callsOf("mark_ticket").length;
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("escape: the focus goes into the sheet when it opens", await page.evaluate(() => document.activeElement === document.querySelector("#tk-dialog .modal")));
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("escape: with nothing typed the sheet closes at once, asks nothing, sends nothing", !(await page.$("#tk-dialog")) && (await confirms()) === 0 && callsOf("mark_ticket").length === sheetCalls);
    check("escape: the focus goes back to the Correct button that opened the sheet", await page.evaluate(() => document.activeElement === document.querySelector('#tickets tr[data-id$="01"] .tk-correct')));
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why");
    await page.keyboard.press("Escape");
    check("escape: with a note typed it asks once", kitQ(await q()));
    await page.keyboard.press("Escape");
    await page.waitForSelector(CF, { state: "detached" }); await page.waitForTimeout(100);
    check("escape: Escape in the question means Stay: the sheet and the note are kept, and no second question opens", !!(await page.$("#tk-dialog")) && (await val("#tk-note")) === "Zz why" && (await confirms()) === 0);
    await page.focus("#tk-basis");
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("escape: on a list of choices the key is the list's: the sheet stays and nothing is asked", !!(await page.$("#tk-dialog")) && (await confirms()) === 0);
    await page.focus("#tk-note");
    await page.keyboard.press("Escape"); await q(); await yes();
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("escape: Leave closes the sheet and sends nothing", callsOf("mark_ticket").length === sheetCalls && (await unloadPrevented()) === false);
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("escape: with no sheet open the key does nothing", (await confirms()) === 0 && (await hash()) === "#/month" && !!(await page.$("#tickets")));
    // Back with the sheet typed in
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-note", "Zz why"); await page.waitForTimeout(50);
    await page.goBack().catch(() => {});
    check("unsaved: the sheet: Back asks once", kitQ(await q()));
    await yes(); await page.waitForTimeout(200);
    check("unsaved: the sheet: Leave on Back closes it", !(await page.$("#tk-dialog")) && callsOf("mark_ticket").length === 0 && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a refused correction keeps it dirty
    await page.evaluate(() => { location.hash = "#/month"; }); await page.waitForSelector("#tickets .tk-correct");
    await page.click('#tickets tr[data-id$="01"] .tk-correct'); await page.waitForSelector("#tk-form");
    await page.fill("#tk-client", "nope"); await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-err").hidden);
    check("unsaved: the sheet: after a refused save it is still dirty", (await unloadPrevented()) === true);
    await page.fill("#tk-client", ""); await page.fill("#tk-note", "Zz why"); await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("unsaved: the sheet: after a save nothing is dirty", (await unloadPrevented()) === false);
    // a change made by a click alone (Remove a seller): Back asks all the same
    const saves0 = callsOf("save_month").length;
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    const sellers = () => page.evaluate(() => document.querySelectorAll("#in-split .in-p-remove").length);
    const n0 = await sellers();
    await page.click("#in-split .in-p-remove");
    await page.waitForFunction((n) => document.querySelectorAll("#in-split .in-p-remove").length === n - 1, n0);
    check("unsaved: Remove a seller (a click alone) makes the inputs dirty", n0 > 0 && (await unloadPrevented()) === true, String(n0));
    // the guard step is added a moment after the click (a timer); wait for it, as a person would be slower than that
    await page.waitForFunction(() => !!(history.state && history.state.kitUnsavedGuard));
    const beforeRm = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: after Remove a seller, Back asks once", kitQ(await q()));
    await no(); await page.waitForTimeout(100);
    const afterRm = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back after Remove keeps the address, the history and the removal", afterRm.hash === beforeRm.hash && afterRm.len === beforeRm.len && (await sellers()) === n0 - 1, JSON.stringify({ beforeRm, afterRm }));
    await page.goBack().catch(() => {});
    await q(); await yes();
    await page.waitForFunction(() => location.hash === "#/month"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back after Remove goes back and drops the removal", (await confirms()) === 0 && (await unloadPrevented()) === false && callsOf("save_month").length === saves0);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelector("#in-plan").value !== "");
    check("unsaved: the removed seller is back as on file", (await sellers()) === n0);
    await page.click("#tab-month"); await page.waitForFunction(() => location.hash === "#/month");
    // Leave on Lock from the inputs: locked, nothing saved
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    await page.fill("#in-plan", "Zz 3");
    const saves = callsOf("save_month").length;
    await tap("header.kit-head [data-part=lock]"); await q(); await yes();
    await handedOver(page);
    check("unsaved: Leave on Lock locks and saves nothing", callsOf("save_month").length === saves && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // "My performance": one person's own tab. The mock's current month is October 2031; June 2031 is a month the person also worked, with no target.
  const myLoaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.my && S.my.doc && !S.my.busy && document.querySelector("#my-screen #my-name"));
  const tabsOf = (page) => page.$$eval(".kit-tabs .kit-tab", (ts) => ts.map((t) => t.textContent + (t.getAttribute("aria-current") === "page" ? "*" : "")).join());
  const myText = (page, sel) => page.$eval(sel, (n) => n.textContent.replace(/[\s  ]+/g, " ").trim());
  // Ann below her target: the store's target 300 m, hers 250 m (the mock's own sales: 160 m of the store's 210 m)
  const progRows = (page) => page.$$eval("#my-progs .my-prog", (rs) => rs.map((r) => [...r.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()).join("|")));
  const annBelow = () => { mock.inputs["2031-10"].plan_uzs = 300000000; mock.inputs["2031-10"].sellers[0].plan_uzs = 250000000; };
  await run("my performance", async () => {
    // ---- a person with only "My performance": one tab, their own figures, and nothing else is asked for
    let { ctx, page, errors, foreign } = await setup(browser, { width: 390, height: 844 }, { pass: "ann", wait: myLoaded, touch: true });
    check("my only: the tool opens on My performance, the one tab there is", (await tabsOf(page)) === "My performance*" && !!(await page.$("#my-screen")) && !(await page.$("#month-select")), await tabsOf(page));
    check("my only: the page asked for ping and my, and for nothing else", JSON.stringify([...new Set(mock.calls.map((c) => c.action))].sort()) === JSON.stringify(["my", "ping"]), mock.calls.map((c) => c.action).join());
    check("my only: the request names no person and no seller", callsOf("my").every((c) => JSON.stringify(Object.keys(c).sort()) === JSON.stringify(["action", "token"])), JSON.stringify(callsOf("my")));
    await openMenu(page);
    check("my only: the menu's sections hold that one tab", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href")).join())) === "My performance=#/my");
    await closeMenu(page);
    check("my only: no currency switch, no View as", !(await page.$(".kit-cur")) && !(await page.$("#my-as")) && !(await page.$("#my-preview")));
    // the figures (the scenario: target 150 m, sold 160 m, the store at 105%)
    check("figures: the person's name and the month", (await myText(page, "#my-name")) === "Zz Ann" && (await page.$eval("#my-month", (s) => s.options[s.selectedIndex].textContent)) === "October 2031");
    check("figures: the month list holds only the months she worked", (await page.$$eval("#my-month option", (os) => os.map((o) => o.textContent).join())) === "October 2031,June 2031");
    check("figures: target reached, the bar full, 107% done", (await myText(page, "#my-togo")) === "Target reached" && (await page.getAttribute("#my-bar", "aria-valuenow")) === "100" && (await myText(page, "#my-done")) === "107% of the target done"
      && !(await page.$("#my-togo-usd")), await myText(page, "#my-done"));
    check("figures: sold so far and target, in so'm with the dollars under", (await myText(page, "#my-sold")) === "Sold so far160 000 000 so'm$13 333" && (await myText(page, "#my-target")) === "Personal target150 000 000 so'm$12 500", (await myText(page, "#my-sold")) + " | " + (await myText(page, "#my-target")));
    check("figures: the next commission step", (await myText(page, "#my-next")) === "27 500 000 so'm more reaches 125% of your target: the next commission step.", await myText(page, "#my-next"));
    check("figures: the store as a percentage only, and the days left", (await myText(page, "#my-store")) === "Store: 105% of target" && (await myText(page, "#my-days")) === "12 days left in the month", (await myText(page, "#my-store")) + " | " + (await myText(page, "#my-days")));
    check("figures: one row per programme, counted of the cap, with what it earned", JSON.stringify(await progRows(page))
      === JSON.stringify(["Two-piece ticket 0 of 2|0 so'm", "Watch focus 0 of 3|0 so'm", "Client recaptured 0 of 2|0 so'm", "New client 1 of 2|220 000 so'm", "Total|220 000 so'm"]), JSON.stringify(await progRows(page)));
    check("figures: the per-person maximum and the estimate line", (await myText(page, "#my-cap")) === "Maximum per person: 1 100 000 so'm" && (await myText(page, "#my-foot")) === "An estimate from the tickets. Final figures after the month is checked.");
    const whole = await myText(page, "#app");
    check("figures: nothing of anybody else, of the store's amounts, of clients, tickets or what was paid", !/Zz Bee|Zztest|PF-A|210 000 000|200 000 000|(?<!\d)50 000 000|1 400 000|Paid|Commission:|Demo Director/.test(whole), whole);
    check("my only (phone): nothing scrolls sideways; every control is a 44 px target", (await noHScroll(page)) && await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button, .kit-tabs .kit-tab")].every((n) => n.getBoundingClientRect().height >= 44)));
    // Refresh asks again
    let n = callsOf("my").length;
    mock.delay.my = 150;
    await page.click("#my-refresh");
    check("refresh: the button says so and cannot be pressed twice", (await myText(page, "#my-refresh")) === "Refreshing…" && await page.isDisabled("#my-refresh") && !!(await page.$("#my-togo")));
    await myLoaded(page); delete mock.delay.my;
    check("refresh: one more request, the figures stay", callsOf("my").length === n + 1 && (await myText(page, "#my-refresh")) === "Refresh" && (await myText(page, "#my-togo")) === "Target reached");
    // every other address falls back to the tab; the other screens' data is never asked for
    for (const h of ["#/month", "#/inputs", "#/incentive", "#/year", "#/brands", "#/nowhere"]) {
      await page.evaluate((x) => { location.hash = x; }, h);
      await page.waitForTimeout(60);
      await myLoaded(page);
    }
    check("my only: a deep link to another screen shows My performance, and still nothing else was asked for", (await tabsOf(page)) === "My performance*" && !!(await page.$("#my-screen")) && !(await page.$("#in-plan")) && !(await page.$("#tickets"))
      && JSON.stringify([...new Set(mock.calls.map((c) => c.action))].sort()) === JSON.stringify(["my", "ping"]), mock.calls.map((c) => c.action).join());
    // a month with no target: one plain line
    await page.selectOption("#my-month", "2031-06");
    await page.waitForSelector("#my-none");
    check("no target: one plain line, no figures, the month sent", (await myText(page, "#my-none")) === "No target is set for you this month." && !(await page.$("#my-togo")) && !(await page.$("#my-progs")) && !(await page.$("#my-foot"))
      && callsOf("my").pop().month === "2031-06" && !("as" in callsOf("my").pop()), JSON.stringify(callsOf("my").pop()));
    check("no target: the month list is still there to go back", (await page.$eval("#my-month", (s) => s.value)) === "2031-06" && (await page.$$("#my-month option")).length === 2);
    await page.selectOption("#my-month", "2031-10"); await page.waitForSelector("#my-togo");
    // the right taken away while the page is open: the answer is shown, and nothing of the tab's figures stays reachable by another request
    mock.revokeMy();
    await page.click("#my-refresh");
    await handedOver(page);
    check("right taken away, my only: nothing is left to show, so the page locks and hands over to the home page (which says why)",
      (await gates(page)).join() === "performance" && await page.evaluate(() => S.locked && !S.token && !S.my && document.querySelector("#app").children.length === 0 && !sessionStorage.getItem("perf_session"))
      && callsOf("ping").length === 2, mock.calls.map((c) => c.action).join());
    check("my only: no script errors, nothing asked of another site", errors.length === 0 && foreign.length === 0, errors.concat(foreign).join(" | "));
    await ctx.close();

    // opened straight on a deep link to another screen
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "ann", wait: myLoaded, hash: "#/inputs" }));
    check("my only: opened on #/inputs, the tab shown is My performance and Inputs was never asked for", (await tabsOf(page)) === "My performance*" && !(await page.$("#in-plan")) && !mock.calls.some((c) => c.action !== "ping" && c.action !== "my"), mock.calls.map((c) => c.action).join());
    await ctx.close();

    // ---- below the target: the big figure, the bar, the first commission step
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 360, height: 740 }, { pass: "ann", wait: async (p) => { annBelow(); await p.reload(); await myLoaded(p); } }));
    check("to go: the figure in so'm with the dollars under it, the bar at 64%", (await myText(page, "#my-togo")) === "90 000 000 so'm" && (await myText(page, "#my-togo-usd")) === "$7 500" && (await page.getAttribute("#my-bar", "aria-valuenow")) === "64"
      && (await page.$eval("#my-bar .my-fill", (n) => n.style.width)) === "64%" && (await myText(page, "#my-done")) === "64% of the target done", [await myText(page, "#my-togo"), await myText(page, "#my-togo-usd"), await page.getAttribute("#my-bar", "aria-valuenow"), await page.$eval("#my-bar .my-fill", (n) => n.style.width), await myText(page, "#my-done")].join(" | "));
    check("to go: the first commission step and the store", (await myText(page, "#my-next")) === "52 500 000 so'm more reaches 85% of your target: the next commission step." && (await myText(page, "#my-store")) === "Store: 70% of target", (await myText(page, "#my-next")) + " | " + (await myText(page, "#my-store")));
    check("to go: the bar is square, in the blue scale, with no shadow", await page.evaluate(() => { const b = getComputedStyle(document.querySelector("#my-bar")), f = getComputedStyle(document.querySelector("#my-bar .my-fill"));
      return b.borderRadius === "0px" && f.borderRadius === "0px" && f.backgroundColor === "rgb(8, 41, 102)" && b.backgroundColor === "rgb(211, 220, 233)" && b.boxShadow === "none" && f.boxShadow === "none"; }));
    check("360 px: nothing scrolls sideways, the big figure fits its box", (await noHScroll(page)) && await page.evaluate(() => { const b = document.querySelector("#my-togo"), h = document.querySelector(".my-hero"); return b.getBoundingClientRect().right <= h.getBoundingClientRect().right + 1 && b.scrollWidth <= b.clientWidth + 1; }));
    check("360 px: every control is a 44 px target", await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button")].every((n) => n.getBoundingClientRect().height >= 44 && n.getBoundingClientRect().width >= 44)));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "my-360-en.png"), fullPage: true });
    // Russian, same phone
    await chooseLang(page, "ru");
    await myLoaded(page);
    check("russian: the tab, the figures and the lines", (await tabsOf(page)) === "Мои результаты*" && (await myText(page, ".my-hero .lbl")) === "Осталось продать" && (await myText(page, "#my-togo")) === "90 000 000 сум"
      && (await myText(page, "#my-done")) === "Выполнено 64% плана" && (await myText(page, "#my-next")) === "Ещё 52 500 000 сум — и будет 85% плана: следующая ступень комиссии."
      && (await myText(page, "#my-store")) === "Магазин: 70% от плана" && (await myText(page, "#my-days")) === "До конца месяца: 12 дней", [await myText(page, "#my-done"), await myText(page, "#my-next"), await myText(page, "#my-store"), await myText(page, "#my-days")].join(" | "));
    check("russian: the programmes carry their Russian names; the month and the foot line too", (await progRows(page))[0] === "Чек из двух изделий 0 из 2|0 сум" && (await progRows(page))[4] === "Итого|220 000 сум"
      && (await myText(page, "#my-cap")) === "Максимум на человека: 1 100 000 сум" && (await page.$eval("#my-month", (s) => s.options[s.selectedIndex].textContent)) === "Октябрь 2031"
      && (await myText(page, "#my-foot")) === "Оценка по чекам. Итоговые цифры — после проверки месяца." && (await myText(page, "#my-refresh")) === "Обновить", (await myText(page, "#my-progs .my-prog")) + " | " + (await myText(page, "#my-total")));
    const left = await page.$$eval("#my-screen *", (ns) => ns.filter((n) => n.children.length === 0 && /[A-Za-z]{3,}/.test(n.textContent) && !/^Zz /.test(n.textContent)).map((n) => n.textContent));
    check("russian: no English left on the tab", left.length === 0, left.join(" | "));
    check("russian 360 px: nothing scrolls sideways", await noHScroll(page));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "my-360-ru.png"), fullPage: true });
    check("to go: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- not eligible for the programmes, and no commission tick
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "bee", wait: async (p) => { mock.inputs["2031-10"].sellers[1].eligible = false; await p.reload(); await myLoaded(p); } }));
    check("not eligible: one line, and no programme rows, total or maximum", (await myText(page, "#my-noelig")) === "You are not in the motivation programmes this month." && !(await page.$("#my-progs")) && !(await page.$("#my-total")) && !(await page.$("#my-cap")));
    check("no commission tick: no commission line; the rest is there", !(await page.$("#my-next")) && (await myText(page, "#my-name")) === "Zz Bee" && (await myText(page, "#my-target")) === "Personal target50 000 000 so'm$4 167" && !!(await page.$("#my-store")) && !!(await page.$("#my-foot")));
    check("not eligible: nothing of Ann", !/Zz Ann|160 000 000|150 000 000/.test(await myText(page, "#app")));
    await ctx.close();

    // ---- a person with the right and no sales-rep name: one plain line
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "plain", wait: myLoaded }));
    check("no target: a person who is not a salesperson gets the one line, under their own name", (await myText(page, "#my-name")) === "Zz Plain" && (await myText(page, "#my-none")) === "No target is set for you this month." && !/\bnull\b|\bundefined\b/.test(await page.textContent("#my-screen")) && !(await page.$("#my-as")) && !(await page.$("#my-hint")) && !(await page.$("#my-togo")));
    await ctx.close();

    // ---- someone who sees Performance and has "My performance" but cannot edit: the tab, no View as
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewmy" }));
    check("view + my: the tab is the last one", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,My performance", await tabsOf(page));
    await page.click("#tab-my"); await myLoaded(page);
    check("view + my, no edit right: no View as", !(await page.$("#my-as")) && (await myText(page, "#my-none")) === "No target is set for you this month.");
    // "My performance" is taken away while its tab is open: the tab goes and the month is shown; the page stays open
    mock.revokeMy();
    await page.click("#my-refresh");
    await page.waitForSelector("#screen-month");
    check("view + my, My performance taken away: the tab goes and the month is shown, nothing handed over", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs" && !(await page.$("#my-screen")) && (await gates(page)).length === 0, await tabsOf(page));
    // then Performance itself is taken away: nothing is left, so the page locks and the home page takes over
    mock.revokeView();
    await page.click("#tab-year");
    await handedOver(page);
    check("Performance taken away while the page is open: the page locks and hands over to the home page", (await gates(page)).join() === "performance" && await page.evaluate(() => S.locked && document.querySelector("#app").children.length === 0));
    check("rights taken away: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the right: no tab, and its address falls back to the month
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "demo", hash: "#/my" }));
    check("no My performance right: no tab, #/my shows the month, and my is never asked for", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs" && !(await page.$("#my-screen")) && callsOf("my").length === 0, await tabsOf(page));
    await ctx.close();

    // ---- an editor: "View as", marked as a preview
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "boss" }));
    check("editor: every tab, My performance last, opening on the month as before", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,Managers,My performance" && callsOf("my").length === 0, await tabsOf(page));
    await openMenu(page);
    check("editor: the menu's sections list it too", /My performance=#\/my$/.test(await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((x) => x.textContent + "=" + x.getAttribute("href")).join())));
    await closeMenu(page);
    await page.click("#tab-my"); await myLoaded(page);
    check("editor: opening the tab asks for the figures (refresh on open)", callsOf("my").length === 1 && (await tabsOf(page)) === "Month,Year,Brands,Incentive,Inputs,Managers,My performance*");
    check("editor: no month picker of the other screens and no currency switch on this tab", !(await page.$("#month-select")) && !(await page.isVisible(".kit-cur").catch(() => false)));
    check("editor who is not a salesperson: the plain line, the View as list and a hint", (await myText(page, "#my-none")) === "No target is set for you this month." && (await myText(page, "#my-hint")) === "Choose a person under View as to see their tab."
      && (await page.$$eval("#my-as option", (os) => os.map((o) => o.textContent).join())) === "Myself,Zz Ann,Zz Bee,Zz Cee" && !(await page.$("#my-preview")));
    await page.selectOption("#my-as", mock.PEOPLE[0].person_id);
    await page.waitForSelector("#my-preview");
    await myLoaded(page);
    check("view as: the request carries the person's id, never a name", callsOf("my").pop().as === mock.PEOPLE[0].person_id && !JSON.stringify(callsOf("my").pop()).includes("Zz Ann"), JSON.stringify(callsOf("my").pop()));
    check("view as: clearly marked as a preview, naming the person", (await myText(page, "#my-preview")) === "Preview This is what Zz Ann sees." && (await page.$eval(".my-as", (n) => n.classList.contains("on"))) && (await myText(page, "#my-name")) === "Zz Ann", await myText(page, "#my-preview"));
    check("view as: the person's own figures", (await myText(page, "#my-target")) === "Personal target150 000 000 so'm$12 500" && (await progRows(page))[4] === "Total|220 000 so'm");
    check("view as: the column stays narrow on a desktop, nothing scrolls sideways", (await noHScroll(page)) && await page.evaluate(() => document.querySelector("#my-screen").getBoundingClientRect().width <= 560));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "my-1280-viewas.png"), fullPage: true });
    // a month of that person with no target; then a person not eligible
    await page.selectOption("#my-month", "2031-06"); await page.waitForSelector("#my-none");
    check("view as: no target says whose, and no stray word under it", (await myText(page, "#my-none")) === "No target is set for Zz Ann this month." && !/\bnull\b|\bundefined\b/.test(await page.textContent("#my-screen")) && callsOf("my").pop().as === mock.PEOPLE[0].person_id && callsOf("my").pop().month === "2031-06");
    mock.inputs["2031-10"].sellers[1].eligible = false;
    await page.selectOption("#my-as", mock.PEOPLE[1].person_id); await page.waitForSelector("#my-noelig");
    check("view as: another person starts on the current month; not eligible says whose", (await myText(page, "#my-noelig")) === "Zz Bee is not in the motivation programmes this month." && !("month" in callsOf("my").pop()) && (await page.$eval("#my-month", (s) => s.value)) === "2031-10");
    // a person who left the list while the page was open: the refusal is shown and the tab goes back to one's own
    mock.dropPerson(mock.PEOPLE[2].person_id);
    await page.selectOption("#my-as", mock.PEOPLE[2].person_id);
    await page.waitForSelector("#my-err");
    check("view as: a person no longer on the list: the service's sentence, and View as is off again", /not on the list of salespeople/.test(await myText(page, "#my-err")) && (await page.evaluate(() => S.my.as)) === "");
    await page.click("#my-retry"); await myLoaded(page);
    check("view as: Try again shows one's own tab, the list without that person", (await page.$$eval("#my-as option", (os) => os.map((o) => o.textContent).join())) === "Myself,Zz Ann,Zz Bee" && !(await page.$("#my-preview")));
    // back to Myself
    await page.selectOption("#my-as", mock.PEOPLE[0].person_id); await page.waitForSelector("#my-preview");
    await page.selectOption("#my-as", ""); await page.waitForSelector("#my-preview", { state: "detached" }); await myLoaded(page);
    check("view as: Myself sends no person and takes the preview mark away", !("as" in callsOf("my").pop()) && !(await page.$eval(".my-as", (n) => n.classList.contains("on"))));
    // leaving and coming back refreshes
    n = callsOf("my").length;
    await page.click("#tab-month"); await page.waitForSelector("#month-select");
    await page.click("#tab-my"); await myLoaded(page);
    check("editor: coming back to the tab asks again", callsOf("my").length === n + 1);
    check("editor: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- the five widths, both languages, for a seller below target: nothing scrolls sideways, 44 px targets
    for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
      mock.reset();
      ({ ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "ann", wait: async (p) => { annBelow(); await p.reload(); await myLoaded(p); } }));
      const okEn = (await noHScroll(page)) && await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button, .kit-tabs .kit-tab")].every((x) => x.getBoundingClientRect().height >= 44));
      await chooseLang(page, "ru"); await myLoaded(page);
      const okRu = (await noHScroll(page)) && await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button, .kit-tabs .kit-tab")].every((x) => x.getBoundingClientRect().height >= 44));
      check("my performance at " + w + " px: nothing scrolls sideways and every control is a 44 px target, English and Russian", okEn && okRu && errors.length === 0, [okEn, okRu, errors.join(" | ")].join());
      if (SHOTS && w !== 360) await page.screenshot({ path: path.join(SHOTS, "my-" + w + "-ru.png"), fullPage: true });
      await ctx.close();
    }
  });

  // The Managers tab: the managers' scorecards, only for a holder of the managers' right. The mock's cards are in
  // October 2031 (Zz Manager Dee: three lines, counted from the 12th; Boss Zz: no lines) and September 2031.
  const MGR_NOW = "2031-10-20T08:00:00Z";
  const mgrLoaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.mgr && S.mgr.doc && !S.mgr.busy && document.querySelector("#screen-managers"));
  const mgrOpenTab = async (page) => { await page.click("#tab-managers"); await mgrLoaded(page); };
  const mgrRows = (page, card) => page.$$eval("#mgr-card-" + card + " .mgr-lines tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => {
    const k = c.cloneNode(true); k.querySelectorAll(".mgr-sub, .mgr-bandline").forEach((x) => x.before(" "));      // a block under another reads as a new line
    return k.textContent.replace(/[\s  ]+/g, " ").trim(); }).join(" | ")));
  const mgrSums = (page, card) => page.$$eval("#mgr-card-" + card + " .mgr-sum > *", (rs) => rs.map((r) => [...(r.children.length ? r.children : [r])].map((c) => c.textContent.replace(/[\s  ]+/g, " ").trim()).join(": ")));
  const mgrTargets = (page) => page.evaluate(() => [...document.querySelectorAll("#screen-managers button, #screen-managers select, #screen-managers input:not([type=checkbox]), #screen-managers .mgr-tick, .kit-tabs .kit-tab, .month-picker .btn")]
    .filter((n) => n.getClientRects().length).every((n) => n.getBoundingClientRect().height >= 44));
  const DEE = mock.MGR_PEOPLE[0].person_id, EFF = mock.MGR_PEOPLE[2].person_id;
  await run("managers", async () => {
    // ---- without the right: no tab, no menu entry, the address falls back, and nothing is asked for
    for (const [pass, tabs, first] of [["demo", "Month*,Year,Brands,Incentive,Inputs", loaded], ["viewmy", "Month*,Year,Brands,Incentive,Inputs,My performance", loaded], ["ann", "My performance*", myLoaded]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass, hash: "#/managers", wait: first, now: MGR_NOW });
      check("managers, " + pass + ": no Managers tab, and the address #/managers shows the person's own first screen", (await tabsOf(page)) === tabs && !(await page.$("#tab-managers")) && !(await page.$("#screen-managers")), await tabsOf(page));
      await openMenu(page);
      check("managers, " + pass + ": the menu has no Managers entry", !(await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + n.getAttribute("href")).join())).match(/Managers|managers/));
      await closeMenu(page);
      await page.evaluate(() => { location.hash = "#/managers"; }); await page.waitForTimeout(150);
      check("managers, " + pass + ": going to the address again changes nothing, and no managers request was made", !(await page.$("#screen-managers")) && mock.calls.every((c) => !/manager/.test(c.action)) && (await page.evaluate(() => S.mgr)) === null, mock.calls.map((c) => c.action).join());
      check("managers, " + pass + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // the mock refuses them too (the service's own refusal is tested in qa/api-session.cjs, the database's in perf_t5)
    mock.reset();
    check("managers: the service refuses a holder of See and Edit Performance without the right (403)", JSON.stringify(mock.handle({ action: "managers", token: mock.signIn("demo").token, month: "2031-10" })) === JSON.stringify([403, { error: "This account does not have access to the managers' KPIs." }]));

    // ---- with the right: the tab, the cards
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "boss", now: MGR_NOW });
    check("managers: the tab sits before My performance; nothing is asked for until it is opened", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,Managers,My performance" && callsOf("managers").length === 0, await tabsOf(page));
    await openMenu(page);
    check("managers: the menu lists it as a section", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href")).join())).includes("Managers=#/managers"));
    await closeMenu(page);
    await mgrOpenTab(page);
    check("managers: opening the tab asks for the current month", callsOf("managers").length === 1 && callsOf("managers")[0].month === "2031-10" && JSON.stringify(Object.keys(callsOf("managers")[0]).sort()) === JSON.stringify(["action", "month", "token"]), JSON.stringify(callsOf("managers")));
    check("managers: the title, the month picker, no currency switch", (await myText(page, "#mgr-title")) === "Managers · October 2031" && (await page.$eval("#mgr-month-select", (x) => x.options[x.selectedIndex].textContent)) === "October 2031"
      && !(await page.$("#month-select")) && !(await page.$(".kit-cur")), await myText(page, "#mgr-title"));
    check("managers: the picker runs from the first month with tickets to one month ahead", (await page.$$eval("#mgr-month-select option", (os) => os[0].value + ".." + os[os.length - 1].value)) === "2031-11..2030-10");
    check("managers: one card per manager, by name", (await page.$$eval(".mgr-card > h2", (hs) => hs.map((h) => h.textContent).join())) === "Boss Zz,Zz Manager Dee");
    check("card: per line the rule, target, actual, result, the line's share of the bonus and the estimate", JSON.stringify(await mgrRows(page, 31)) === JSON.stringify([
      "Store target completion Net retail sales against the store plan, whole month | from 80%: pays 50% from 100%: pays 100% | 105% of plan 210 000 000 of 200 000 000 so'm | Reached 100%: pays 100% | USD 400 40% of the bonus | USD 400",
      "Discount ratio The month's retail discount, whole month | up to 6.5% | 5.25% | Met | USD 250 25% of the bonus | USD 250",
      "Zz clients back Clients back after more than 250 days · 12 Oct 2031 – 31 Oct 2031 | 2 | 1 | Not met | USD 200 20% of the bonus | USD 0",
      "Zz visits Typed by hand | 3 | — | Not typed yet | USD 150 15% of the bonus | USD 0"]), JSON.stringify(await mgrRows(page, 31)));
    check("card: subtotal, the days counted, the estimate so far, the full bonus prorated, paid and difference, in the card's currency", JSON.stringify(await mgrSums(page, 31)) === JSON.stringify(["Subtotal: USD 650", "Counted from 12 Oct 2031: 20 of 31 days",
      "Estimate so far: USD 419", "If every line is met: USD 645", "Paid: USD 300", "Difference: USD −119"]), JSON.stringify(await mgrSums(page, 31)));
    check("card: a result that pays is marked, one that does not is plain", (await page.$$eval("#mgr-card-31 .mgr-lines .tag", (ts) => ts.map((t) => t.classList.contains("act")).join())) === "true,true,false,false");
    check("placeholder: a card with no lines says so, with Edit and no table", (await myText(page, "#mgr-card-32 .mgr-none")) === "KPIs not yet confirmed." && !(await page.$("#mgr-card-32 table")) && !(await page.$("#mgr-card-32 .mgr-sum")) && !!(await page.$("#mgr-edit-32")));
    check("managers: Add a card offers only people without a card", (await page.$$eval("#mgr-add-person option", (os) => os.map((o) => o.textContent).join())) === "Choose a person,Zz Manager Eff");
    check("managers: nothing scrolls sideways at 1280 px", await noHScroll(page));
    await shot(page, "managers-1280", true);

    // ---- edit a card: the form, Escape, what cannot be read, the weights, the confirm, the payload
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    check("edit: the form takes the screen, under the person's name", (await myText(page, "#mgr-title")) === "Edit card: Zz Manager Dee · October 2031" && !(await page.$(".mgr-card")) && !(await page.$("#mgr-add")));
    const formVals = () => page.$$eval("#mgr-form input, #mgr-form select", (ns) => ns.map((n) => n.id.replace("mgr-", "") + "=" + n.value).join(" "));
    check("edit: the form opens with the card as it is on file: the bonus, each line's rule, weight and own boxes", (await formVals()) === "f-currency=USD f-bonus=1000 f-paid=300 f-start=2031-10-12 f-end= f-note= "
      + "l0-kind=store_target l0-weight=40 l0-label= l0-label-ru= l0-s0-from=80 l0-s0-pays=50 l0-s1-from=100 l0-s1-pays=100 "
      + "l1-kind=discount l1-weight=25 l1-label= l1-label-ru= l1-max=6.5 l2-kind=recaptured l2-weight=20 l2-label=Zz clients back l2-label-ru=Зз клиенты вернулись l2-target=2 l2-from=2031-10-12 l2-to= "
      + "l3-kind=manual l3-weight=15 l3-label=Zz visits l3-label-ru= l3-target=3 l3-actual=", await formVals());
    check("edit: the rule list is the fixed one", (await page.$$eval("#mgr-l0-kind option", (os) => os.map((o) => o.value + "=" + o.textContent).join())) === "store_target=Store target completion,discount=Discount ratio,recaptured=Recaptured clients,new_clients=New buying clients,manual=Manual KPI");
    check("edit: the weights add up to 100%, Save is on", (await myText(page, "#mgr-wsum")) === "Weights add up to 100%." && !(await page.$eval("#mgr-wsum", (n) => n.classList.contains("off"))) && !(await page.$eval("#mgr-save", (b) => b.disabled)) && (await page.$eval("#mgr-save-why", (n) => n.hidden)));
    check("edit: the day boxes are held to the month; one store, so no store ticks", (await page.$eval("#mgr-f-start", (n) => n.type + n.min + n.max)) === "date2031-10-012031-10-31" && !(await page.$("#mgr-f-stores")));
    check("edit: every box has its label, and a hint is tied to its box", await page.evaluate(() => [...document.querySelectorAll("#mgr-form input, #mgr-form select")].every((n) => n.labels && n.labels.length === 1)
      && document.getElementById(document.getElementById("mgr-l1-max").getAttribute("aria-describedby")).textContent === "Pays this line in full at this discount or under it. Nothing above."
      && document.getElementById(document.getElementById("mgr-f-bonus").getAttribute("aria-describedby")).textContent === "The full amount if every KPI is met."));
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    check("edit: nothing typed, nothing unsaved", (await unloadPrevented()) === false);
    await page.keyboard.press("Escape"); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("edit: Escape with nothing typed closes the form, back on the card's Edit button", !!(await page.$("#mgr-card-31")) && (await page.evaluate(() => document.activeElement.id)) === "mgr-edit-31");
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    await page.click("#mgr-save");
    await page.waitForFunction(() => /Nothing has changed/.test(document.querySelector("#toast").textContent));
    check("edit: Save with nothing changed asks nothing and sends nothing", !(await page.$(".kit-confirm")) && callsOf("save_manager_card").length === 0 && !!(await page.$("#mgr-form")));
    // the weights: a total other than 100% turns Save off and says why, at once, as the target split on Inputs does
    await page.fill("#mgr-l3-weight", "10");
    check("weights: 95% is said and Save is off until they add up to 100%", (await myText(page, "#mgr-wsum")) === "Weights add up to 95%." && (await page.$eval("#mgr-wsum", (n) => n.classList.contains("off")))
      && (await page.$eval("#mgr-save", (b) => b.disabled)) && (await myText(page, "#mgr-save-why")) === "Save is off until the weights add up to exactly 100%." && (await page.evaluate(() => document.activeElement.id)) === "mgr-l3-weight");
    await page.fill("#mgr-l3-weight", "15,5");
    check("weights: 100.5% is over, Save stays off", (await myText(page, "#mgr-wsum")) === "Weights add up to 100.5%." && (await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.fill("#mgr-l3-weight", "15");
    check("weights: back to 100%, Save is on again", (await myText(page, "#mgr-wsum")) === "Weights add up to 100%." && !(await page.$eval("#mgr-save", (b) => b.disabled)) && (await page.$eval("#mgr-save-why", (n) => n.hidden)));
    // what cannot be read is marked (a bracket not above the one before, one paying less than the one under it, the bonus
    // left empty on a card with lines, a manual KPI with no name); nothing is sent
    await page.fill("#mgr-l1-max", "six"); await page.fill("#mgr-l0-s1-from", "60"); await page.fill("#mgr-l0-s1-pays", "40"); await page.fill("#mgr-l3-label", " "); await page.fill("#mgr-l2-target", "0");
    await page.fill("#mgr-f-paid", "-5"); await page.fill("#mgr-f-bonus", "");
    check("unsaved: typing in the form is unsaved typing", (await unloadPrevented()) === true);
    await page.click("#mgr-save"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("edit: boxes that cannot be read are marked, the first has the focus, nothing is asked or sent", (await myText(page, "#mgr-err")) === "Check the fields marked."
      && (await page.$$eval("#mgr-form [aria-invalid=true]", (ns) => ns.map((n) => n.id).join())) === "mgr-f-bonus,mgr-f-paid,mgr-l0-s1-from,mgr-l0-s1-pays,mgr-l1-max,mgr-l2-target,mgr-l3-label"
      && (await page.evaluate(() => document.activeElement.id)) === "mgr-f-bonus" && !(await page.$(".kit-confirm")) && callsOf("save_manager_card").length === 0, await page.$$eval("#mgr-form [aria-invalid=true]", (ns) => ns.map((n) => n.id).join()));
    // Escape and a tab with typing: the unsaved question
    const CF = ".kit-confirm";
    const leaveQ = async () => { await page.waitForSelector(CF); return page.evaluate(() => { const d = document.querySelector(".kit-confirm"); return d.querySelector(".kit-dlg-title").textContent + "|" + d.querySelector("[data-kit-ok]").textContent + "|" + d.querySelector("[data-kit-cancel]").textContent; }); };
    await page.focus("#mgr-f-note"); await page.keyboard.press("Escape");
    check("unsaved: Escape with typing asks before leaving", (await leaveQ()) === "Leave without saving?|Leave|Stay");
    await confirmCancel(page);
    check("unsaved: Stay keeps the form and what was typed", (await page.inputValue("#mgr-l1-max")) === "six" && !!(await page.$("#mgr-form")));
    await page.click("#tab-month"); await leaveQ(); await confirmCancel(page);
    check("unsaved: another tab asks too; Stay keeps the tab", (await page.evaluate(() => location.hash)) === "#/managers" && !!(await page.$("#mgr-form")));
    await page.selectOption("#mgr-month-select", "2031-09");
    check("unsaved: another month asks too, and the picker stays on the month", (await leaveQ()) === "Leave without saving?|Leave|Stay" && (await page.inputValue("#mgr-month-select")) === "2031-10");
    await confirmCancel(page);
    check("unsaved: still on the form, nothing reloaded", !!(await page.$("#mgr-form")) && callsOf("managers").length === 1 && (await page.evaluate(() => location.hash)) === "#/managers");
    // put right, a bracket added, a result typed by hand, a first day and a note
    await page.fill("#mgr-l1-max", "5"); await page.fill("#mgr-l0-s1-from", "100"); await page.fill("#mgr-l0-s1-pays", "80"); await page.fill("#mgr-l3-label", "Zz visits"); await page.fill("#mgr-l2-target", "1");
    await page.fill("#mgr-f-paid", "265"); await page.fill("#mgr-f-bonus", "1 200");
    await page.click("#mgr-l0-step-add");
    check("edit: Add a bracket adds a row and moves the focus into it; three is the most", (await page.$$eval("#mgr-form [data-line='0'] .mgr-band", (bs) => bs.length)) === 3 && (await page.evaluate(() => document.activeElement.id)) === "mgr-l0-s2-from" && (await page.$eval("#mgr-l0-step-add", (b) => b.disabled)));
    await page.fill("#mgr-l0-s2-from", "112,5"); await page.fill("#mgr-l0-s2-pays", "100");
    await page.fill("#mgr-l3-actual", "4"); await page.fill("#mgr-l2-to", "2031-10-28");
    await page.fill("#mgr-f-start", "2031-10-19"); await page.fill("#mgr-f-note", " Zz agreed ");
    await page.click("#mgr-save");
    let q = await confirmInfo(page);
    check("save: the confirm names the person, carries the verb and lists what changes", q.title === "Save the card of Zz Manager Dee?" && q.ok === "Save card" && q.body === "The payout is worked out again at once."
      && JSON.stringify(q.rows) === JSON.stringify(["Bonus: USD 1 000 → USD 1 200", "First day counted: 12 Oct 2031 → 19 Oct 2031",
        "Line 1: Store target completion · 40% of the bonus: from 80%: pays 50%; from 100%: pays 100% → Store target completion · 40% of the bonus: from 80%: pays 50%; from 100%: pays 80%; from 112.5%: pays 100%",
        "Line 2: Discount ratio · 25% of the bonus: pays at 6.5% or under → Discount ratio · 25% of the bonus: pays at 5% or under",
        "Line 3: Zz clients back / Зз клиенты вернулись · 20% of the bonus: target 2 · 12 Oct 2031 – end of the month → Zz clients back / Зз клиенты вернулись · 20% of the bonus: target 1 · 12 Oct 2031 – 28 Oct 2031",
        "Line 4: Zz visits · 15% of the bonus: target 3 → Zz visits · 15% of the bonus: target 3 · result typed: 4",
        "Paid: USD 300 → USD 265", "Note: — → Zz agreed"]), JSON.stringify(q));
    await confirmCancel(page);
    check("save: Cancel sends nothing and keeps the form", callsOf("save_manager_card").length === 0 && (await page.inputValue("#mgr-l1-max")) === "5");
    await page.click("#mgr-save"); await confirmOk(page);
    await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    let sent = callsOf("save_manager_card").pop();
    check("save: the card is sent whole: the bonus, each line's rule, weight and only its own settings, as numbers", callsOf("save_manager_card").length === 1 && JSON.stringify(sent.card) === JSON.stringify({ month: "2031-10", person_id: DEE, currency: "USD", start_date: "2031-10-19", end_date: null,
      stores: [1], note: "Zz agreed", bonus: 1200, paid: 265, lines: [
        { kind: "store_target", label: null, label_ru: null, weight_pct: 40, config: { steps: [{ from_pct: 80, pays_pct: 50 }, { from_pct: 100, pays_pct: 80 }, { from_pct: 112.5, pays_pct: 100 }] } },
        { kind: "discount", label: null, label_ru: null, weight_pct: 25, config: { max_pct: 5 } },
        { kind: "recaptured", label: "Zz clients back", label_ru: "Зз клиенты вернулись", weight_pct: 20, config: { target: 1, from: "2031-10-12", to: "2031-10-28" } },
        { kind: "manual", label: "Zz visits", label_ru: null, weight_pct: 15, config: { target: 3, actual_manual: 4 } }], card_id: 31 }), JSON.stringify(sent.card));
    check("save: the cards are drawn from the answer; the focus is back on the card", JSON.stringify(await mgrSums(page, 31)) === JSON.stringify(["Subtotal: USD 804", "Counted from 19 Oct 2031: 13 of 31 days",
        "Estimate so far: USD 337", "If every line is met: USD 503", "Paid: USD 265", "Difference: USD −72"])
      && (await mgrRows(page, 31))[0].endsWith("| Reached 100%: pays 80% | USD 480 40% of the bonus | USD 384")
      && (await mgrRows(page, 31))[3] === "Zz visits Typed by hand | 3 | 4 | Met | USD 180 15% of the bonus | USD 180" && (await page.evaluate(() => document.activeElement.id)) === "mgr-edit-31" && (await unloadPrevented()) === false
      && (await myText(page, "#mgr-card-31 .mgr-note")) === "Note: Zz agreed", JSON.stringify([await mgrSums(page, 31), await mgrRows(page, 31)]));
    // a refusal (the card changed behind the page) is shown in the form; the typing stays
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    await page.fill("#mgr-l0-s0-pays", "60");
    mock.mgrCards.find((c) => c.card_id === 31).card_id = 33;
    await page.click("#mgr-save"); await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("save: a refusal from the service is shown in the form, and the typing stays", (await myText(page, "#mgr-err")) === "This card has changed since the page was opened. Open the month again." && (await page.inputValue("#mgr-l0-s0-pays")) === "60" && !(await page.$("#mgr-save[disabled]")));
    mock.mgrCards.find((c) => c.card_id === 33).card_id = 31;
    // removing a line keeps the weights typed (they were saved), so Save goes off until they add up again; Leave drops the typing
    await page.click("#mgr-l1-remove");
    check("edit: Remove line takes the line away and the rest moves up; the weights typed stay, Save is off", (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 3 && (await page.inputValue("#mgr-l1-kind")) === "recaptured"
      && (await page.evaluate(() => document.activeElement.id)) === "mgr-line-add" && (await myText(page, "#mgr-wsum")) === "Weights add up to 75%." && (await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.click("#mgr-cancel"); await leaveQ(); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("unsaved: Cancel then Leave closes the form and drops the typing", (await mgrRows(page, 31)).length === 4 && callsOf("save_manager_card").length === 2 && (await unloadPrevented()) === false);

    // ---- a placeholder gets its first lines: equal weights until one is typed; the bonus is needed once there are lines
    await page.click("#mgr-edit-32"); await page.waitForSelector("#mgr-form");
    check("placeholder: the form opens with no lines and says what that means; no weight total", (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 0 && (await myText(page, "#mgr-lines-how")) === 'A card saved with no lines shows "KPIs not yet confirmed".'
      && (await page.$eval("#mgr-wsum", (n) => n.hidden)) && !(await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.click("#mgr-line-add");
    check("edit: the first line added is the store target, one bracket 100% / 100%, weight 100, the rule box focused", (await page.inputValue("#mgr-l0-kind")) === "store_target" && (await page.inputValue("#mgr-l0-weight")) === "100"
      && (await page.inputValue("#mgr-l0-s0-from")) === "100" && (await page.inputValue("#mgr-l0-s0-pays")) === "100" && (await page.$$eval("#mgr-form .mgr-band", (bs) => bs.length)) === 1
      && (await page.evaluate(() => document.activeElement.id)) === "mgr-l0-kind" && (await page.$eval("#mgr-form .mgr-band-remove", (b) => b.disabled)));
    await page.click("#mgr-line-add"); await page.click("#mgr-line-add");
    const weights = () => page.$$eval("#mgr-form [id$=-weight]", (ns) => ns.map((n) => n.value).join());
    check("edit: new lines take the next rule and equal weights, the last line taking the rounding", (await page.inputValue("#mgr-l1-kind")) === "discount" && (await page.inputValue("#mgr-l2-kind")) === "recaptured"
      && (await weights()) === "33.33,33.33,33.34" && (await myText(page, "#mgr-wsum")) === "Weights add up to 100%.", await weights());
    await page.click("#mgr-l2-remove");
    check("edit: removing a line spreads the weights again while none was typed", (await weights()) === "50,50", await weights());
    await page.fill("#mgr-l1-max", "7,25"); await page.fill("#mgr-l0-label-ru", "Зз план"); await page.fill("#mgr-f-currency", "eur ");
    await page.click("#mgr-save"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("edit: a card with lines needs the bonus", (await page.$$eval("#mgr-form [aria-invalid=true]", (ns) => ns.map((n) => n.id).join())) === "mgr-f-bonus" && !(await page.$(".kit-confirm")));
    await page.fill("#mgr-f-bonus", "1 340"); await page.fill("#mgr-l0-weight", "60");
    check("weights: once one is typed, the total is said", (await myText(page, "#mgr-wsum")) === "Weights add up to 110%." && (await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.fill("#mgr-l1-weight", "40");
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("placeholder: the bonus and the lines are listed as new", JSON.stringify(q.rows) === JSON.stringify(["Currency of the amounts: USD → eur", "Bonus: — → eur 1 340",
      "Line 1: Store target completion · 60% of the bonus: from 100%: pays 100%", "Line 2: Discount ratio · 40% of the bonus: pays at 7.25% or under"]), JSON.stringify(q.rows));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    sent = callsOf("save_manager_card").pop();
    check("placeholder: saved as a real card", JSON.stringify(sent.card.lines) === JSON.stringify([{ kind: "store_target", label: null, label_ru: "Зз план", weight_pct: 60, config: { steps: [{ from_pct: 100, pays_pct: 100 }] } },
        { kind: "discount", label: null, label_ru: null, weight_pct: 40, config: { max_pct: 7.25 } }]) && sent.card.card_id === 32 && sent.card.currency === "eur" && sent.card.bonus === 1340
      && (await mgrRows(page, 32))[1] === "Discount ratio The month's retail discount, whole month | up to 7.25% | 5.25% | Met | eur 536 40% of the bonus | eur 536" && (await mgrSums(page, 32))[1] === "The whole month is counted."
      && (await mgrSums(page, 32))[3] === "If every line is met: eur 1 340", JSON.stringify([sent.card, await mgrRows(page, 32), await mgrSums(page, 32)]));

    // ---- add a card: a person from the list; with no lines it is a placeholder
    await page.click("#mgr-add");
    check("add: without a person chosen the list is marked and nothing opens", (await page.getAttribute("#mgr-add-person", "aria-invalid")) === "true" && !(await page.$("#mgr-form")));
    await page.selectOption("#mgr-add-person", EFF); await page.click("#mgr-add"); await page.waitForSelector("#mgr-form");
    check("add: a new card's form, empty, in USD", (await myText(page, "#mgr-title")) === "New card: Zz Manager Eff · October 2031" && (await formVals()) === "f-currency=USD f-bonus= f-paid= f-start= f-end= f-note=" && (await unloadPrevented()) === false, await formVals());
    await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("copy last month: a person with no card last month is told so", (await myText(page, "#mgr-err")) === "Zz Manager Eff has no card last month." && callsOf("managers").pop().month === "2031-09" && (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 0);
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("add: saving with no lines says what the card will show", q.title === "Add a card for Zz Manager Eff?" && JSON.stringify(q.rows) === JSON.stringify(["Card: KPIs not yet confirmed."]) && q.ok === "Save card", JSON.stringify(q));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    sent = callsOf("save_manager_card").pop();
    check("add: the new card is sent without a card reference and comes back as a placeholder", !("card_id" in sent.card) && sent.card.person_id === EFF && sent.card.lines.length === 0 && sent.card.paid === null && sent.card.bonus === null
      && (await page.$$eval(".mgr-card > h2", (hs) => hs.map((h) => h.textContent).join())) === "Boss Zz,Zz Manager Dee,Zz Manager Eff" && (await page.$$eval(".mgr-none", (ns) => ns.length)) === 1
      && (await page.$eval("#mgr-add", (b) => b.disabled)) && /Everyone has a card this month/.test(await myText(page, "#mgr-add-form")), JSON.stringify(sent.card));

    // ---- delete a card: asked first, the verb on the button
    const effId = mock.mgrCards.find((c) => c.person_id === EFF).card_id;
    await page.click("#mgr-delete-" + effId);
    q = await confirmInfo(page);
    check("delete: the confirm names the person and the month, with the verb", q.title === "Delete the card of Zz Manager Eff for October 2031?" && q.ok === "Delete card" && q.body === "The card and its lines are removed."
      && (await page.$eval(".kit-confirm [data-kit-ok]", (b) => b.classList.contains("danger"))), JSON.stringify(q));
    await confirmCancel(page);
    check("delete: Cancel deletes nothing", callsOf("delete_manager_card").length === 0 && !!(await page.$("#mgr-card-" + effId)));
    await page.click("#mgr-delete-" + effId); await confirmOk(page);
    await page.waitForSelector("#mgr-card-" + effId, { state: "detached" });
    check("delete: the card's reference is sent and the card goes", JSON.stringify(callsOf("delete_manager_card").map((c) => c.card_id)) === JSON.stringify([effId]) && (await page.$$eval(".mgr-card", (cs) => cs.length)) === 2
      && (await page.$$eval("#mgr-add-person option", (os) => os.map((o) => o.textContent).join())) === "Choose a person,Zz Manager Eff");

    // ---- other months; copy last month
    await page.click("#mgr-month-next"); await mgrLoaded(page);
    check("month: the next month has no cards yet and says the month is running", (await myText(page, "#mgr-title")) === "Managers · November 2031" && (await myText(page, "#mgr-empty")) === "No cards for this month yet." && !!(await page.$("#mgr-running")) && (await page.$eval("#mgr-month-next", (b) => b.disabled)));
    await page.selectOption("#mgr-month-select", "2031-10"); await mgrLoaded(page);
    check("month: a month that is not over says the figures are so far; one that is over does not", !!(await page.$("#mgr-running")));
    await page.click("#mgr-month-prev"); await mgrLoaded(page);
    check("month: September's card, in its own currency, with its note; a month over says Total", !(await page.$("#mgr-running"))
      && (await mgrRows(page, 21))[0] === "Zz store goal Net retail sales against the store plan, whole month | from 75%: pays 50% from 95%: pays 100% | 75% of plan 90 000 000 of 120 000 000 so'm | Reached 75%: pays 50% | EUR 420 70% of the bonus | EUR 210"
      && JSON.stringify(await mgrSums(page, 21)) === JSON.stringify(["Subtotal: EUR 390", "Counted from 10 Sep 2031: 21 of 30 days", "Total: EUR 273", "If every line is met: EUR 420", "Paid: EUR 430", "Difference: EUR +157"]), JSON.stringify([await mgrRows(page, 21), await mgrSums(page, 21)]));
    await page.selectOption("#mgr-month-select", "2031-10"); await mgrLoaded(page);
    mock.mgrCards.splice(mock.mgrCards.findIndex((c) => c.card_id === 31), 1);          // October's card is taken away behind the page, so the person can be added again
    await page.click("#mgr-month-next"); await mgrLoaded(page); await page.click("#mgr-month-prev"); await mgrLoaded(page);
    await page.selectOption("#mgr-add-person", DEE); await page.click("#mgr-add"); await page.waitForSelector("#mgr-form");
    await page.fill("#mgr-f-paid", "77"); await page.fill("#mgr-f-start", "2031-10-05");
    await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-said").hidden);
    check("copy last month: the bonus, the lines with their weights and the currency are carried; a result typed by hand, the days counted and Paid are not", (await formVals())
      === "f-currency=EUR f-bonus=600 f-paid= f-start= f-end= f-note= l0-kind=store_target l0-weight=70 l0-label=Zz store goal l0-label-ru= l0-s0-from=75 l0-s0-pays=50 l0-s1-from=95 l0-s1-pays=100 "
        + "l1-kind=manual l1-weight=30 l1-label=Zz visits l1-label-ru=Зз визиты l1-target=3 l1-actual="
      && (await myText(page, "#mgr-said")) === "Copied from September 2031. Check the dates, then save." && callsOf("managers").pop().month === "2031-09" && (await unloadPrevented()) === true, await formVals());
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("copy last month: nothing is saved until the confirm, which lists the copied lines", callsOf("save_manager_card").length === 4 && JSON.stringify(q.rows) === JSON.stringify(["Card: October 2031", "Currency of the amounts: EUR", "Bonus: EUR 600",
      "Line 1: Zz store goal · 70% of the bonus: from 75%: pays 50%; from 95%: pays 100%", "Line 2: Zz visits / Зз визиты · 30% of the bonus: target 3"]), JSON.stringify(q.rows));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    sent = callsOf("save_manager_card").pop();
    check("copy last month: the saved card", JSON.stringify(sent.card) === JSON.stringify({ month: "2031-10", person_id: DEE, currency: "EUR", start_date: null, end_date: null, stores: [1], note: null, bonus: 600, paid: null,
      lines: [{ kind: "store_target", label: "Zz store goal", label_ru: null, weight_pct: 70, config: { steps: [{ from_pct: 75, pays_pct: 50 }, { from_pct: 95, pays_pct: 100 }] } },
        { kind: "manual", label: "Zz visits", label_ru: "Зз визиты", weight_pct: 30, config: { target: 3, actual_manual: null } }] }), JSON.stringify(sent.card));
    const newId = mock.mgrCards.find((c) => c.person_id === DEE && c.month === "2031-10").card_id;
    check("copy last month: a manual KPI not typed yet is pending and pays nothing", (await mgrRows(page, newId))[1] === "Zz visits Typed by hand | 3 | — | Not typed yet | EUR 180 30% of the bonus | EUR 0"
      && (await mgrSums(page, newId))[4] === "Paid: —" && (await mgrSums(page, newId))[5] === "Difference: —", JSON.stringify(await mgrRows(page, newId)));
    await shot(page, "managers-v2-card-1280-en", true);
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-form");
    await shot(page, "managers-v2-form-1280-en", true);
    await page.click("#mgr-cancel"); await page.waitForSelector("#mgr-form", { state: "detached" });

    // ---- Russian
    await chooseLang(page, "ru"); await mgrLoaded(page);
    check("russian: the tab, the title, the table and the sums", (await tabsOf(page)).includes("Руководители*") && (await myText(page, "#mgr-title")) === "Руководители · Октябрь 2031"
      && (await page.$$eval("#mgr-card-" + newId + " thead th", (hs) => hs.map((h) => h.textContent).join())) === "Показатель,Цель,Факт,Результат,Доля бонуса,Оценка"
      && (await mgrRows(page, newId))[0] === "Zz store goal Чистые розничные продажи к плану магазина, за весь месяц | от 75%: выплата 50% от 95%: выплата 100% | 105% от плана 210 000 000 из 200 000 000 сум | Достигнуто 95%: выплата 100% | EUR 420 70% бонуса | EUR 420"
      && JSON.stringify(await mgrSums(page, newId)) === JSON.stringify(["Сумма по строкам: EUR 420", "Засчитан весь месяц.", "Оценка на сегодня: EUR 420", "Если всё выполнено: EUR 600", "Выплачено: —", "Разница: —"]), JSON.stringify([await mgrRows(page, newId), await mgrSums(page, newId)]));
    check("russian: a line's Russian name is shown, and the rule's own name is translated", (await mgrRows(page, 32))[0].startsWith("Зз план Чистые розничные продажи") && (await mgrRows(page, 32))[1].startsWith("Доля скидки Розничная скидка за месяц") && (await myText(page, "#mgr-add")) === "Добавить карточку");
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-form");
    check("russian: the form", (await myText(page, "#mgr-title")) === "Карточка: Zz Manager Dee · Октябрь 2031" && (await myText(page, "label[for=mgr-f-start] .lbl")) === "Первый засчитанный день" && (await myText(page, "#mgr-save")) === "Сохранить карточку"
      && (await page.$$eval("#mgr-l0-kind option", (os) => os.map((o) => o.textContent).join())) === "Выполнение плана магазина,Доля скидки,Возвращённые клиенты,Новые покупатели,KPI вручную"
      && (await myText(page, "label[for=mgr-f-bonus] .lbl")) === "Бонус" && (await myText(page, "label[for=mgr-l0-weight] .lbl")) === "Вес, % бонуса" && (await myText(page, "#mgr-l0-step-add")) === "Добавить ступень"
      && (await myText(page, "#mgr-wsum")) === "Веса в сумме дают 100%." && (await myText(page, "#mgr-copy")) === "Скопировать прошлый месяц");
    await page.fill("#mgr-l1-weight", "29,5");
    check("russian: the weight total, with a comma, and why Save is off", (await myText(page, "#mgr-wsum")) === "Веса в сумме дают 99,5%." && (await myText(page, "#mgr-save-why")) === "Сохранить нельзя, пока веса не дадут ровно 100%.");
    await page.fill("#mgr-l1-weight", "30");
    await shot(page, "managers-v2-form-1280-ru", true);
    await page.fill("#mgr-f-end", "2031-10-24"); await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("russian: the confirm", q.title === "Сохранить карточку: Zz Manager Dee?" && q.ok === "Сохранить карточку" && JSON.stringify(q.rows) === JSON.stringify(["Последний засчитанный день: конец месяца → 24 окт 2031"]), JSON.stringify(q));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    check("russian: counted to a last day", (await mgrSums(page, newId))[1] === "Засчитано по 24 окт 2031: 24 из 31 дн.", (await mgrSums(page, newId))[1]);
    await chooseLang(page, "en"); await mgrLoaded(page);
    // ---- two stores: the form shows which stores the card is measured on
    mock.addStore();
    await page.click("#mgr-month-prev"); await mgrLoaded(page); await page.click("#mgr-month-next"); await mgrLoaded(page);
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-f-stores");
    check("stores: with a second store the form has a tick per store, the card's own ticked", (await page.$$eval("#mgr-f-stores label", (ls) => ls.map((l) => l.textContent.trim() + ":" + l.querySelector("input").checked).join())) === "Zz Boutique:true,Zz Second Store:false");
    await page.check("#mgr-f-stores input[value='2']"); await page.uncheck("#mgr-f-stores input[value='1']");
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("stores: the confirm names the stores", JSON.stringify(q.rows) === JSON.stringify(["Stores measured: Zz Boutique → Zz Second Store"]), JSON.stringify(q.rows));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    check("stores: sent as chosen", JSON.stringify(callsOf("save_manager_card").pop().card.stores) === JSON.stringify([2]));
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-f-stores");
    await page.click("#mgr-f-stores input[value='2']");
    check("stores: the last store cannot be unticked", (await page.$eval("#mgr-f-stores input[value='2']", (n) => n.checked)) === true);
    await page.click("#mgr-cancel"); await page.waitForSelector("#mgr-form", { state: "detached" });

    // ---- a failed load can be tried again; leaving the tab and coming back asks again
    mock.failNext = "managers";
    await page.click("#mgr-month-prev"); await page.waitForSelector("#mgr-load-err");
    check("load: a failure is said, with Try again", /Something went wrong on the server/.test(await myText(page, "#mgr-load-err")) && !(await page.$(".mgr-card")));
    await page.click("#mgr-retry"); await mgrLoaded(page);
    check("load: Try again loads the month", !!(await page.$("#mgr-card-21")));
    let n = callsOf("managers").length;
    await page.click("#tab-month"); await page.waitForSelector("#month-select");
    await mgrOpenTab(page);
    check("managers: coming back to the tab asks again, for the month that was on screen", callsOf("managers").length === n + 1 && callsOf("managers").pop().month === "2031-09");

    // ---- the right is taken away while the tab is open: the tab goes, the month is shown, the page stays open
    mock.revokeManagers();
    await page.click("#mgr-month-next");
    await page.waitForFunction(() => !document.querySelector("#tab-managers") && !!document.querySelector("#month-select"));
    check("right taken away: the tab and the cards go, the page falls back to the month and is not locked", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,My performance" && !(await page.$("#screen-managers")) && (await page.evaluate(() => S.mgr)) === null
      && (await gates(page)).length === 0, await tabsOf(page));
    check("managers: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- a deep link opens the tab for a holder
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "boss", hash: "#/managers", now: MGR_NOW, wait: mgrLoaded }));
    check("deep link: #/managers opens the tab for a holder", (await tabsOf(page)).includes("Managers*") && !!(await page.$("#mgr-card-31")) && callsOf("managers").length === 1, await tabsOf(page));
    // a lock drops the cards
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form"); await page.fill("#mgr-f-note", "Zz typed");
    mock.expire();
    await page.evaluate(() => api("managers", { month: "2031-10" }).catch(() => {})); await handedOver(page);
    check("lock: a lost session drops the cards and the form", (await page.evaluate(() => S.mgr === null && S.locked && !document.querySelector("#mgr-form"))));
    await ctx.close();

    // ---- the five widths, both languages, the cards and the form: nothing scrolls sideways, 44 px targets
    for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
      mock.reset();
      ({ ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "boss", hash: "#/managers", now: MGR_NOW, wait: mgrLoaded }));
      const okCards = (await noHScroll(page)) && (await mgrTargets(page));
      if (w === 360) {
        check("phone: each line is a block, every figure beside its name", (await page.$eval("#mgr-card-31 .mgr-lines thead", (t) => getComputedStyle(t).display)) === "none"
          && (await page.$eval("#mgr-card-31 .mgr-lines tbody td", (t) => getComputedStyle(t, "::before").content)) === '"Target"' && (await page.$eval("#mgr-month-select", (x) => !!x.closest("#period-bar"))));
        await shot(page, "managers-360", true);
      }
      await chooseLang(page, "ru"); await mgrLoaded(page);
      const okCardsRu = (await noHScroll(page)) && (await mgrTargets(page));
      if (w === 390) await shot(page, "managers-v2-card-390-ru", true);
      await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
      const okFormRu = (await noHScroll(page)) && (await mgrTargets(page));
      if (w === 390) await shot(page, "managers-v2-form-390-ru", true);
      if (SHOTS && (w === 360 || w === 1280)) await page.screenshot({ path: path.join(SHOTS, "managers-form-" + w + "-ru.png"), fullPage: true });
      await chooseLang(page, "en"); await page.waitForSelector("#mgr-form");
      const okForm = (await noHScroll(page)) && (await mgrTargets(page));
      check("managers at " + w + " px: nothing scrolls sideways and every control is a 44 px target; cards and form, English and Russian", okCards && okCardsRu && okFormRu && okForm && errors.length === 0, [okCards, okCardsRu, okFormRu, okForm, errors.join(" | ")].join());
      if (SHOTS && w === 1280) await page.screenshot({ path: path.join(SHOTS, "managers-form-1280.png"), fullPage: true });
      await ctx.close();
    }
  });

  // ---- "Whose sale it is" (wave 4.1): the rules as sentences, add, remove after a Confirm, read-only without the edit right;
  // the seller of "Correct ticket" is chosen from the list
  await run("whose sale it is", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/inputs" });
    const items = (sel) => page.$$eval(sel + " li", (ls) => ls.map((l) => [l.querySelector(".ws-what").textContent, l.querySelector(".ws-meta").textContent, l.querySelector(".ws-remove") ? "remove" : "-"].map((x) => x.replace(/\s+/g, " ").trim()).join(" | ")));
    const toastText = async () => norm(await page.textContent("#toast"));
    // every line of the open Confirm's text, joined
    const confirmLines = (pg) => pg.$$eval(".kit-confirm .kit-calm", (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()).join(" "));
    await page.waitForSelector("#in-rules-go");
    check("rules: the way in is at the foot of Inputs, not a tab", norm(await page.textContent("#in-rules")) === "Some sales are left out of retail, or counted for another person, by rule. Whose sale it is"
      && !(await page.$("#tab-rules")) && (await page.$$eval(".kit-tabs .kit-tab", (ts) => ts.map((t) => t.textContent.trim()))).join() === "Month,Year,Brands,Incentive,Inputs");
    await page.click("#in-rules-go");
    await page.waitForSelector("#ws-basis-list");
    check("rules: its own address; Inputs stays the tab in use; no period picker and no currency switch", (await page.evaluate(() => location.hash)) === "#/rules"
      && (await page.$eval('.kit-tabs [aria-current="page"]', (a) => a.id)) === "tab-inputs" && !(await page.$("#month-select")) && !(await page.$("#in-month-select")) && !(await page.$("header.kit-head .kit-cur"))
      && norm(await page.textContent("#screen-rules .title")) === "Whose sale it is" && callsOf("rules").length === 1);
    let b = await items("#ws-basis-list"), sl = await items("#ws-seller-list");
    check("rules: each rule that leaves a sale out of retail is a sentence, with what it decides and who added it when that is known", b.length === 2
      && b[0] === "Sales to client DLD-9103 (Zztest Founder) are left out of retail (founder). | It decides 1 ticket in the last 12 months. | remove"
      && b[1] === "A note containing «zzstaff» leaves the sale out of retail (staff). | It decides 1 ticket in the last 12 months. Reason: Zz staff price. Added by Demo Director, 14 Sep 2031. | remove", b.join(" / "));
    check("rules: each rule that gives a sale to another person, by the person's name; a seller no longer on the list is said", sl.length === 2
      && sl[0] === "A note containing «zzsold bee» gives the sale to Zz Bee. | It decides 1 ticket in the last 12 months. | remove"
      && sl[1] === "A note containing «zzsold old» gives the sale to Zz Old Hand. | It decides no ticket in the last 12 months. This person is no longer on the list of salespeople. | remove", sl.join(" / "));
    check("rules: hand corrections are counted and point to the Month screen", norm(await page.textContent("#ws-marks")) === "No ticket is corrected by hand." && (await page.getAttribute("#ws-to-month", "href")) === "#/month");
    await shot(page, "rules-1280", true);

    // ---- add: the form asks only for what the chosen kind needs
    check("add: the form starts with the kind alone", (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id))).join() === "ws-kind"
      && (await page.$$eval("#ws-kind option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Choose…|Leaves a client's sales out of retail|Leaves a sale out of retail by words in its note|Gives a sale to another person by words in its note");
    await page.click("#ws-add");
    check("add: without a kind nothing is sent and the form says why", norm(await page.textContent("#ws-err")) === "Choose what the rule does." && callsOf("rule_add").length === 0);
    await page.selectOption("#ws-kind", "client");
    check("add, a client: reference, why, reason", (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id))).join() === "ws-kind,ws-pattern,ws-basis,ws-note"
      && (await page.$$eval("#ws-basis option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Choose…|Founder|Trade|Staff|Cost-price transfer|Other" && (await page.$eval("#ws-err", (n) => n.hidden)));
    await page.selectOption("#ws-kind", "seller");
    check("add, a seller: words and the person, chosen from the people list by name", (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id))).join() === "ws-kind,ws-pattern,ws-person"
      && (await page.$$eval("#ws-person option", (ns) => ns.map((n) => n.textContent.trim() + "=" + n.value.slice(-1)))).join("|") === "Choose…=|Zz Ann=a|Zz Bee=b|Zz Cee=c");
    await page.selectOption("#ws-kind", "note");
    for (const [words, basis, msg] of [["zz", "trade", "The words must be at least 3 characters long."], ["zz%x", "trade", "The words cannot contain %, _ or \\."], ["card", "", "Choose why the sale is left out of retail."]]) {
      await page.fill("#ws-pattern", words); await page.selectOption("#ws-basis", basis);
      await page.click("#ws-add");
      check("add: \"" + words + "\" with " + (basis || "no reason chosen") + " is refused in the form, nothing sent", norm(await page.textContent("#ws-err")) === msg && callsOf("rule_add").length === 0 && (await page.inputValue("#ws-pattern")) === words, await page.textContent("#ws-err"));
    }
    // a refusal of the server is shown in the same place and keeps what was typed
    await page.fill("#ws-pattern", "ZZSTAFF"); await page.selectOption("#ws-basis", "trade");
    await page.click("#ws-add");
    await page.waitForFunction(() => /already a rule/.test(document.querySelector("#ws-err").textContent));
    check("add: the same rule twice is refused by the server, the form keeps the words", (await page.inputValue("#ws-pattern")) === "ZZSTAFF" && (await items("#ws-basis-list")).length === 2 && !(await page.$eval("#ws-add", (x) => x.disabled)));
    const net0 = await page.evaluate(() => S.doc.cur.net), months0 = callsOf("month").length;
    await page.fill("#ws-pattern", " card "); await page.fill("#ws-note", " Zz card sales ");
    await page.click("#ws-add");
    await page.waitForFunction(() => document.querySelectorAll("#ws-basis-list li").length === 3 && S.doc && !S.busy);
    b = await items("#ws-basis-list");
    check("add: the rule is sent trimmed, joins the list with what it decides, and the form is empty again", JSON.stringify(callsOf("rule_add").pop().rule) === JSON.stringify({ kind: "note", pattern: "card", basis: "trade", note: "Zz card sales" })
      && b[2] === "A note containing «card» leaves the sale out of retail (trade). | It decides 1 ticket in the last 12 months. Reason: Zz card sales. Added by Demo Director, 17 Oct 2031. | remove"
      && (await page.$$eval("#ws-form select, #ws-form input", (ns) => ns.map((n) => n.id + "=" + n.value))).join() === "ws-kind=", b[2]);
    check("add: the toast says what the rule decides, and the month is worked out again", (await toastText()) === "The rule is added. It changes 1 ticket of the last 12 months, past months included, at once."
      && callsOf("month").length === months0 + 1 && (await page.evaluate(() => S.doc.cur.net)) === net0 - 50000000, await toastText());
    // a seller rule: the person's id is sent, the list shows the name
    await page.selectOption("#ws-kind", "seller");
    await page.click("#ws-add");
    check("add, a seller: without words nothing is sent", norm(await page.textContent("#ws-err")) === "The words must be at least 3 characters long." && callsOf("rule_add").length === 2);
    await page.fill("#ws-pattern", "zzstaff");
    await page.click("#ws-add");
    check("add, a seller: without a person nothing is sent", norm(await page.textContent("#ws-err")) === "Choose the person from the list." && callsOf("rule_add").length === 2);
    await page.selectOption("#ws-person", mock.PEOPLE[2].person_id);
    await page.click("#ws-add");
    await page.waitForFunction(() => document.querySelectorAll("#ws-seller-list li").length === 3);
    sl = await items("#ws-seller-list");
    check("add, a seller: the person's id goes out, never a name; the list names the person", JSON.stringify(callsOf("rule_add").pop().rule) === JSON.stringify({ kind: "seller", pattern: "zzstaff", person_id: mock.PEOPLE[2].person_id })
      && sl[2] === "A note containing «zzstaff» gives the sale to Zz Cee. | It decides 1 ticket in the last 12 months. Added by Demo Director, 17 Oct 2031. | remove" && mock.rules.seller[2].seller === "Zz Cee", sl[2]);

    // ---- remove: a Confirm that says how many recent tickets change
    await page.click('#ws-basis-list li[data-id="1"] .ws-remove');
    let c = await confirmInfo(page);
    check("remove: the Confirm names the rule, says how many recent tickets change, that past months change at once, and that a paid month is among them", c.title === "Remove this rule?" && c.ok === "Remove rule"
      && (await confirmLines(page)) === "Sales to client DLD-9103 (Zztest Founder) are left out of retail (founder). Removing it changes 1 ticket of the last 12 months: each is counted without it. The change is at once and reaches past months too, not only the current one. It also reaches months with a payout already marked as paid: 1 month. Their figures change; the amounts paid stay as typed.", await confirmLines(page));
    await confirmCancel(page);
    check("remove: Cancel removes nothing", callsOf("rule_remove").length === 0 && (await items("#ws-basis-list")).length === 3);
    const net1 = await page.evaluate(() => S.doc.cur.net);
    await page.click('#ws-basis-list li[data-id="1"] .ws-remove');
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-basis-list li").length === 2 && S.doc && !S.busy);
    check("remove: the rule goes, the toast says so, and the month counts the ticket again", JSON.stringify(Object.assign({}, callsOf("rule_remove").pop(), { token: undefined })) === JSON.stringify({ action: "rule_remove", list: "basis", id: 1 })
      && (await toastText()) === "The rule is removed." && !(await items("#ws-basis-list")).some((x) => /DLD-9103/.test(x)) && (await page.evaluate(() => S.doc.cur.net)) === net1 + 5000000);
    await page.click('#ws-seller-list li[data-id="2"] .ws-remove');
    c = await confirmInfo(page);
    check("remove: a rule that decides nothing says no recent ticket changes, still that past months would, and names no paid month", /Removing it changes no ticket of the last 12 months\. The change is at once and reaches past months too, not only the current one\.$/.test(await confirmLines(page)), await confirmLines(page));
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-seller-list li").length === 2);
    check("remove: a seller rule is removed from its own list", JSON.stringify(Object.assign({}, callsOf("rule_remove").pop(), { token: undefined })) === JSON.stringify({ action: "rule_remove", list: "seller", id: 2 }));
    // removed by somebody else meanwhile: the refusal is said and the list is read again
    mock.rules.basis = mock.rules.basis.filter((x) => x.id !== 2);
    const reads = callsOf("rules").length;
    await page.click('#ws-basis-list li[data-id="2"] .ws-remove');
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelectorAll("#ws-basis-list li").length === 1);
    check("remove: a rule already gone is said, and the list is read again", (await toastText()) === "That rule was not found. Open the list again." && callsOf("rules").length === reads + 1);

    // ---- typed and not added: the ways out ask
    await page.selectOption("#ws-kind", "note"); await page.fill("#ws-pattern", "Zz half typed");
    await page.click("#ws-back");
    c = await confirmInfo(page);
    check("unsaved: words typed and not added: Back to Inputs asks", c.title === "Leave without saving?", JSON.stringify(c));
    await confirmCancel(page);
    check("unsaved: Stay keeps the screen and the words", (await page.evaluate(() => location.hash)) === "#/rules" && (await page.inputValue("#ws-pattern")) === "Zz half typed");
    await page.click("#ws-back");
    await confirmOk(page);
    await page.waitForSelector("#screen-inputs");
    check("unsaved: Leave goes back to Inputs and sends nothing", (await page.evaluate(() => location.hash)) === "#/inputs" && callsOf("rule_add").length === 3);
    await page.click("#in-rules-go"); await page.waitForSelector("#ws-form");
    check("unsaved: back on the screen the form is empty", (await page.$eval("#ws-kind", (n) => n.value)) === "" && !(await page.$("#ws-pattern")));

    // ---- the edit right taken away while the screen is open
    await page.selectOption("#ws-kind", "note"); await page.fill("#ws-pattern", "zzlate"); await page.selectOption("#ws-basis", "other");
    mock.revokeEdit();
    await page.click("#ws-add");
    await page.waitForFunction(() => S.canEdit === false && !document.querySelector("#ws-form") && !document.querySelector(".ws-remove"));
    check("revoked: the form and every Remove go, and the screen says it is read-only", /You can look at the rules/.test(await page.textContent("#ws-readonly")) && !mock.rules.basis.some((x) => x.pattern === "zzlate"));
    check("rules: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- read-only: See Performance without the edit right
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer", hash: "#/inputs" }));
    await page.waitForSelector("#in-rules-go");
    await page.click("#in-rules-go"); await page.waitForSelector("#ws-basis-list");
    check("viewer: the rules are listed, with no Remove and no form, and a line says why", (await items("#ws-basis-list")).length === 2 && (await items("#ws-seller-list")).length === 2 && (await page.$$(".ws-remove")).length === 0
      && !(await page.$("#ws-form")) && norm(await page.textContent("#ws-readonly")) === "You can look at the rules. Changing them needs the right to edit Performance. Ask the administrator."
      && callsOf("rule_add").length === 0 && callsOf("rule_remove").length === 0);
    const refused = mock.handle({ action: "rule_add", token: callsOf("rules").pop().token, rule: { kind: "note", pattern: "zzview", basis: "other" } });
    check("viewer: the service refuses an add whatever the page does", refused[0] === 403 && refused[1].error === "This account cannot edit Performance.");
    await page.goto(PAGE_URL + "?season=off#/month"); await page.reload(); await loaded(page);
    await page.waitForSelector("#mo-rules-go");
    check("month: a link to the rules sits under what was left out", norm(await page.textContent("#mo-rules-go")) === "See the rules" && (await page.getAttribute("#mo-rules-go", "href")) === "#/rules");
    check("viewer: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- a person with "My performance" alone never reaches the screen
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "ann", hash: "#/rules", wait: myLoaded }));
    check("My performance alone: #/rules falls back to their own screen and the rules are never asked for", !(await page.$("#screen-rules")) && callsOf("rules").length === 0
      && mock.handle({ action: "rules", token: callsOf("my").pop().token })[0] === 403);
    await ctx.close();

    // ---- Correct ticket: the seller is chosen from the people list
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }));
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct: the seller is a list: as on the ticket, then the people by name, then the earlier sellers", (await page.$eval("#tk-seller", (n) => n.tagName)) === "SELECT"
      && (await page.$$eval("#tk-seller option", (ns) => ns.map((n) => n.textContent.trim() + "=" + n.value))).join("|") === "As on the ticket=|Zz Ann=Zz Ann|Zz Bee=Zz Bee|Zz Cee=Zz Cee|Zz Dee Left=Zz Dee Left" && (await page.$eval("#tk-seller", (n) => n.value)) === "");
    check("correct: the earlier sellers are a group of their own, by the name their tickets carry", (await page.$eval("#tk-earlier", (g) => g.tagName + "|" + g.label + "|" + [...g.children].map((o) => o.value).join())) === "OPTGROUP|Earlier sellers|Zz Dee Left"
      && (await page.$$eval("#tk-seller > option", (ns) => ns.map((n) => n.value))).join() === ",Zz Ann,Zz Bee,Zz Cee");
    await page.selectOption("#tk-seller", "Zz Dee Left");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: an earlier seller can be chosen and is saved by the name the tickets carry", callsOf("mark_ticket").pop().mark.seller === "Zz Dee Left"
      && (await cells(page, '#tickets tr[data-id$="06"]'))[0][3] === "Zz Dee Left");
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct: opened again, the earlier seller is the one chosen, in its group, once", (await page.$eval("#tk-seller", (n) => n.value)) === "Zz Dee Left"
      && (await page.$$eval("#tk-seller option", (ns) => ns.filter((n) => n.value === "Zz Dee Left").length)) === 1 && (await page.$eval("#tk-seller option:checked", (o) => o.parentElement.id)) === "tk-earlier");
    await shot(page, "correct-ticket-earlier-1280");
    await page.selectOption("#tk-seller", "Zz Cee");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: the name the tickets carry is what is sent, and the ticket shows it", callsOf("mark_ticket").pop().mark.seller === "Zz Cee"
      && (await cells(page, '#tickets tr[data-id$="06"]'))[0][3] === "Zz Cee");
    // a seller typed by hand before the list was used stays readable, and another field can be saved with it
    mock.marks["10000000-0000-4000-8000-000000000003"] = { basis: null, seller: "Zz Typed Freely", client_id: null, note: null };
    await page.reload(); await loaded(page);
    await page.click('#tickets tr[data-id$="03"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct: a seller typed before the list stays there as typed, and is the one chosen", (await page.$$eval("#tk-seller option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "As on the ticket|Zz Typed Freely|Zz Ann|Zz Bee|Zz Cee|Zz Dee Left"
      && (await page.$eval("#tk-seller", (n) => n.value)) === "Zz Typed Freely");
    await page.fill("#tk-note", "Zz kept");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: saving another field keeps that seller", JSON.stringify(mock.marks["10000000-0000-4000-8000-000000000003"]) === JSON.stringify({ basis: null, seller: "Zz Typed Freely", client_id: null, note: "Zz kept" }));
    const no = mock.handle({ action: "mark_ticket", token: callsOf("month").pop().token, month: "2031-10", ticket_id: "10000000-0000-4000-8000-000000000002", mark: { seller: "Zz Nobody Sells" } });
    check("correct: a name nobody carries is refused by the service", no[0] === 409 && no[1].error === "Choose the seller from the list.");
    await chooseLang(page, "ru");
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    check("correct RU: the first choice and the group of earlier sellers", (await page.$eval("#tk-seller option", (o) => o.textContent.trim())) === "Как в чеке" && (await page.$eval("#tk-earlier", (g) => g.label)) === "Прежние продавцы");
    await page.click("#tk-cancel");
    await chooseLang(page, "en");
    check("correct: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- every width, English and Russian: nothing scrolls sideways, every control is a 44 px target
    const targets = (pg) => pg.evaluate(() => [...document.querySelectorAll("#screen-rules .btn, #screen-rules select, #screen-rules input, #in-rules .btn, #mo-rules .btn")]
      .filter((n) => n.getClientRects().length).every((n) => n.getBoundingClientRect().height >= 43.5));
    for (const w of [360, 390, 768, 1024, 1280]) {
      ({ ctx, page, errors } = await setup(browser, { width: w, height: 800 }, { hash: "#/rules", wait: (pg) => pg.waitForSelector("#ws-basis-list") }));
      await page.selectOption("#ws-kind", "note");
      await page.fill("#ws-pattern", "Zz words that run rather long for a narrow phone screen");
      const en = (await noHScroll(page)) && (await targets(page));
      if (w === 360) {
        check("360 px: Inputs is the tab in use, and Remove sits under its sentence", (await page.$eval('.kit-tabs [aria-current="page"]', (a) => a.id)) === "tab-inputs"
          && (await page.evaluate(() => { const li = document.querySelector("#ws-basis-list li"), a = li.querySelector(".ws-text").getBoundingClientRect(), b = li.querySelector(".ws-remove").getBoundingClientRect(); return b.top >= a.bottom - 1 && b.width >= a.width - 2; })));
        await shot(page, "rules-360", true);
      }
      await page.evaluate(() => { S.ruleForm = null; setLang("ru"); });
      await page.waitForFunction(() => /Чья это продажа/.test(document.querySelector("#screen-rules .title").textContent));
      if (w === 360) {
        const ru = await items("#ws-basis-list"), rs = await items("#ws-seller-list");
        check("RU: the rules read in Russian", norm(await page.textContent("#screen-rules .title")) === "Чья это продажа"
          && ru[0] === "Продажи клиенту DLD-9103 (Zztest Founder) не входят в розницу (учредитель). | Определяет 1 чек за последние 12 месяцев. | remove"
          && ru[1] === "Примечание со словами «zzstaff» исключает продажу из розницы (сотрудник). | Определяет 1 чек за последние 12 месяцев. Причина: Zz staff price. Добавил(а): Demo Director, 14 сен 2031. | remove"
          && rs[0] === "Примечание со словами «zzsold bee» записывает продажу на: Zz Bee. | Определяет 1 чек за последние 12 месяцев. | remove" && norm(await page.textContent("#ws-basis-list .ws-remove")) === "Убрать"
          && norm(await page.textContent("#ws-marks")) === "Вручную не исправлен ни один чек." && norm(await page.textContent("#ws-add")) === "Добавить правило", ru.concat(rs).join(" / "));
        await page.click('#ws-basis-list li[data-id="2"] .ws-remove');
        const c = await confirmInfo(page);
        check("RU: the Confirm reads in Russian", c.title === "Убрать это правило?" && c.ok === "Убрать правило" && /Если его убрать, изменится учёт чеков за последние 12 месяцев: 1 чек\. Каждый будет учитываться без него\. Изменение действует сразу и касается и прошлых месяцев, не только текущего\. Оно касается и месяцев с уже отмеченной выплатой: 1 месяц\. Их цифры изменятся; выплаченные суммы останутся как введены\.$/.test(await confirmLines(page)), await confirmLines(page));
        check("RU 360: the Confirm fits the screen", await noHScroll(page));
        await shot(page, "rules-remove-confirm-360-ru");
        await confirmCancel(page);
        await shot(page, "rules-360-ru", true);
      }
      await page.selectOption("#ws-kind", "seller");
      const ru = (await noHScroll(page)) && (await targets(page));
      check("rules at " + w + " px: nothing scrolls sideways and every control is a 44 px target, English and Russian", en && ru && errors.length === 0, [en, ru, errors.join(" | ")].join());
      await page.evaluate(() => setLang("en"));
      await ctx.close();
    }
    // the way in on a phone, on Inputs and on the Month screen
    ({ ctx, page, errors } = await setup(browser, { width: 360, height: 800 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-rules-go");
    const foot = [await noHScroll(page), await targets(page)];
    await shot(page, "rules-foot-inputs-360", true);
    await page.click("#tab-month"); await page.waitForSelector("#mo-rules-go");
    // (the Month screen's own tables may scroll inside their box on a phone: here only the page and the new line are looked at)
    foot.push(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector("#mo-rules").getBoundingClientRect().right <= window.innerWidth), await targets(page));
    check("360 px: the way in on Inputs and on the Month screen fits and is a 44 px target", foot.every(Boolean), foot.join());
    await ctx.close();
  });

  await browser.close();
  console.log(results.join("\n"));
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
