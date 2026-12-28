// What the checks of every area share: the built page under a made-up address with catalogue-api replaced by mock.js
// (invented data), the session, the counter, and the few things done by hand again and again. See test.js.
const path = require("path");
const mock = require("./mock");
const crm = require("./crm");
const { handle, signIn, MODELS, facetsGate } = mock;

const ROOT = path.resolve(__dirname, "..", "..");   // the catalogue folder: the built page and its files
const BUILT = require("fs").readFileSync(path.join(ROOT, "index.html"), "utf8");
const PAGE = "https://alexdelardi.github.io/delardi-board/catalogue/";   // the built page is served under this made-up address
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/catalogue-api";
const ASK_API = API.replace("catalogue-api", "assistant-api");
let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); } };
// A part of a longer walk ended: a script error in it is a failure; a clean end is not one more check in the count.
const quiet = (errors, name) => { if (errors.length) ok(false, name + ": no script errors", errors); };
const score = () => ({ pass, fail });

// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 900 }, hasTouch: !!opts.touch, isMobile: !!opts.mobile, locale: opts.locale || "en-GB", ...(opts.tz ? { timezoneId: opts.tz } : {}) });
  if (opts.init) await ctx.addInitScript(opts.init);   // what a test puts in the page before its script runs (a stand-in for the share sheet)
  // The single sign-in (ui/hub.js) is off here: the page starts from a session kept on the device (unlock below), and
  // every call to kitHubGate (the tool is locked: the home page takes over) is written down in window.__gates.
  const html = recordGates(BUILT.replace("<head>", "<head><script>window.__HUB_OFF = true;</script>"));
  await ctx.route(PAGE + "**", (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(new URL(PAGE).pathname.length));
    if (rel === "" || rel === "index.html") return route.fulfill({ status: 200, contentType: "text/html", body: html });
    const f = path.resolve(__dirname, "..", "..", rel);                       // the page's own files (the brand logos)
    if (!f.startsWith(path.resolve(__dirname, "..", "..") + path.sep) || !require("fs").existsSync(f)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, body: require("fs").readFileSync(f), contentType: /\.png$/.test(f) ? "image/png" : "application/octet-stream" });
  });
  const page = await ctx.newPage();
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
  const log = [], errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // A refused request is part of the checks; the browser's own note about it is not a script error.
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text()); });
  await page.route(API, async (route) => {
    const body = JSON.parse(route.request().postData() || "{}");
    const [status, json] = opts.expire && body.action === "list" ? [401, { error: "Your session has expired. Enter your passcode again." }] : handle(body, log);
    const gate = await facetsGate(body);   // the sheet's count answers, held or spoiled by a check (U1-3)
    const headers = { "Access-Control-Allow-Origin": "*" };
    if (gate.how === "offline") return route.abort("internetdisconnected").catch(() => {});
    if (gate.how === "fail") return route.fulfill({ status: 500, contentType: "application/json", headers, body: JSON.stringify({ error: "Something went wrong on the server." }) }).catch(() => {});
    if (gate.how === "unreadable") return route.fulfill({ status: 200, contentType: "application/json", headers, body: "<html>gateway</html>" }).catch(() => {});
    if (gate.edit) gate.edit(json);
    await route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(json) }).catch(() => {});
  });
  await page.route(ASK_API, async (route) => {   // the assistant (ask.js): off unless a check turns it on (mock.js setAsk)
    const body = JSON.parse(route.request().postData() || "{}");
    const answer = mock.handleAsk(body);
    await mock.askGate(body);
    await route.fulfill({ status: answer[0], contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(answer[1]) }).catch(() => {});
  });
  await crm.route(page);
  await page.goto(PAGE + (opts.hash || ""));
  return { ctx, page, log, errors };
}
// Signs in as the home page would have, then loads the page again: the session is kept on the device.
async function unlock(page, pass = "1234") {
  const s = signIn(pass);
  await page.evaluate(([v, c]) => { localStorage.setItem("cat_session", v); if (c) sessionStorage.setItem("sales_crm_session", c); else sessionStorage.removeItem("sales_crm_session"); },
    [JSON.stringify(s), crm.signedIn() ? JSON.stringify(crm.signedIn()) : null]);
  await page.reload();
  await page.waitForFunction(() => typeof S !== "undefined" && (!S.locked || S.startErr || (window.__gates || []).length > 0));
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
const gated = async (page) => (await gates(page)).length > 0;
const count = (page, sel) => page.locator(sel).count();
// What an element says, the spaces that keep a price on one line read as plain ones.
const said = async (page, sel) => (await page.textContent(sel)).replace(/\u00a0/g, " ");
const settle = (page) => page.waitForTimeout(150);
// The filters the page last asked the list for: the filtered call (the calls by ids that follow only fetch its cards).
// The filter sheet takes its groups from the server: it is ready when the first of them is drawn. A chip pressed in it
// asks for the counts again (300 ms later, one pause for every edit), so a check waits a moment before it reads the sheet.
// The button is off until the count for the last edit is in, and Playwright waits for it before it clicks.
async function openFilters(page) { await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip"); }
async function pickChip(page, group, text) { await page.click(".sheet .grp:has-text('" + group + "') .chip:has-text('" + text + "')"); await page.waitForTimeout(450); }
const lastF = (log) => { const b = log.filter((x) => x.action === "list" && x.filter_version === 2).at(-1); return b ? { ...b.filters, sort: b.sort, limit: b.limit, offset: b.offset } : {}; };
// The kit's top bar and menu (ui/shell.js). barParts: the bar's visible parts, in order; barTitle: the name it shows.
const barParts = (page) => page.evaluate(() => [...document.querySelectorAll("header.kit-head [data-part]")]
  .filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== "hidden").map((n) => n.getAttribute("data-part")).join());
const barTitle = (page) => page.evaluate(() => [...document.querySelectorAll("header.kit-head [data-part=title] > span")]
  .filter((n) => n.getClientRects().length).map((n) => n.textContent).join());
// one row, 56 px, everything inside it, nothing sideways
const barRow = (page) => page.evaluate(() => {
  const h = document.querySelector("header.kit-head"), r = h.getBoundingClientRect();
  const kids = [...h.querySelectorAll("[data-part]")].filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect());
  return { h: Math.round(r.height), inside: kids.every((k) => k.top >= r.top - 0.5 && k.bottom <= r.bottom + 0.5 && k.right <= innerWidth + 0.5), sw: document.documentElement.scrollWidth <= innerWidth };
});
// Every visible control in the bar (and the open menu) at least 44 × 44, with square corners, and no rule in the page's
// style sheets (any media) that would give one of them a radius.
const barLook = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll("header.kit-head, header.kit-head *, #kit-menu, #kit-menu *")];
  const out = [];
  for (const n of els) {
    if (!n.getClientRects().length) continue;
    if (n.matches("a[href], button") && (n.getBoundingClientRect().width < 43.5 || n.getBoundingClientRect().height < 43.5)) out.push("small " + (n.getAttribute("aria-label") || n.textContent).trim().slice(0, 24));
    if (getComputedStyle(n).borderTopLeftRadius !== "0px" || getComputedStyle(n).borderBottomRightRadius !== "0px") out.push("round " + n.className);
  }
  const walk = (rules) => { for (const r of rules) {
    if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
    if (!r.selectorText || !r.style) continue;
    const rad = ["border-radius", "border-top-left-radius", "border-top-right-radius", "border-bottom-left-radius", "border-bottom-right-radius"].map((k) => r.style.getPropertyValue(k)).filter(Boolean);
    if (!rad.length || rad.every((v) => /^0(px)?( 0(px)?)*$/.test(v.trim()))) continue;
    for (const sel of r.selectorText.split(",")) {
      let hit = false;
      try { const plain = sel.replace(/::?(before|after|placeholder|-webkit-[a-z-]+)/g, "").replace(/:(hover|focus-visible|focus|active)/g, ""); hit = els.some((n) => n.matches(plain.trim() || "*:not(*)")); } catch (e) { hit = false; }
      if (hit) out.push("rule " + sel.trim() + " { border-radius: " + rad.join(" ") + " }");
    }
  } };
  for (const sh of document.styleSheets) walk(sh.cssRules);
  return out;
});
// The language: in the bar of the client view and of a locked page, else in the kit's menu (which a choice leaves open).
async function setLangUI(page, l) {
  const key = l.toUpperCase();
  if (await page.$("header.kit-head [data-part=lang]")) { await page.click(`header.kit-head [data-part=lang] button:has-text('${key}')`); return; }
  await openMenu(page);
  await page.click(`#kit-menu [data-kit-key="lang:${l}"]`);
  await page.keyboard.press("Escape");
  await page.waitForSelector("#kit-menu", { state: "detached" });
}
async function openMenu(page) {
  await page.click("header.kit-head .kit-burger");
  await page.waitForSelector("#kit-menu");
}

// the mock's designs, counted
const total = MODELS.length, inStock = MODELS.filter((m) => m.in_stock).length;
const transitN = MODELS.filter((m) => !m.in_stock && m.qty_transit > 0).length;
const shipped = MODELS.find((m) => !m.in_stock && m.qty_transit > 0);
// v19: designs that can be ordered (invented ZZ designs in the mock)
const orderN = MODELS.filter((m) => m.to_order).length;
const orderOnlyN = MODELS.filter((m) => m.to_order && !m.in_stock && !m.qty_transit).length;

// The tool's own switches are in the menu, at every size (guideline v4, G15): one pressed by its name, the menu closed after.
async function menuSwitch(page, label) {
  await openMenu(page);
  await page.click(`#kit-menu [data-part=switches] [aria-label='${label}']`);
  if (await page.$("#kit-menu")) { await page.keyboard.press("Escape"); await page.waitForSelector("#kit-menu", { state: "detached" }); }
}
// How many pieces the menu says are in the selection; null when it shows no count.
async function selCount(page) {
  await openMenu(page);
  const n = await page.evaluate(() => { const b = document.querySelector("#kit-menu .sel-btn .sel-badge"); return b && b.textContent; });
  await page.keyboard.press("Escape"); await page.waitForSelector("#kit-menu", { state: "detached" });
  return n;
}
// Client view is on when the kit's client bar is there, with its way out.
const clientBar = (page) => page.isVisible("header.kit-head.kit-client [data-part=leave]");
const leaveClient = (page) => page.click("header.kit-head [data-part=leave]");

module.exports = { ...mock, ok, quiet, score, open, unlock, gates, handedOver, gated, count, said, settle, openFilters, pickChip, lastF, barParts, barTitle, barRow, barLook, setLangUI, openMenu, menuSwitch, selCount, clientBar, leaveClient, BUILT, PAGE, API, ASK_API, ROOT, total, inStock, transitN, shipped, orderN, orderOnlyN };
