// What the CRM's checks share (qa/test.js runs them): the browser with the stand-in for crm-api (qa/mock.js), the
// readers of a downloaded workbook, the count of the checks, and the page's most used moves.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const mock = require("./mock");
const { execFileSync } = require("child_process");
const os = require("os");
const PYTHON = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

// The workbook is read back with Python's own zipfile, not with our writer in
// reverse: if the file only opens in the thing that wrote it, it is not a file.
const PY_READ = "import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nsys.stdout.write(z.read(sys.argv[2]).decode('utf-8'))";
const PY_LIST = "import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nbad=z.testzip()\nsys.stdout.write(('BAD:'+bad) if bad else ','.join(z.namelist()))";
const partOf = (file, part) => execFileSync(PYTHON, ["-c", PY_READ, file, part], { encoding: "utf8", maxBuffer: 40e6 });
// A second opinion from a real spreadsheet library: our own reader agreeing
// with our own writer would prove nothing. Skipped where openpyxl is absent.
const HAVE_OPENPYXL = (() => {
  try { execFileSync(PYTHON, ["-c", "import openpyxl"], { stdio: "ignore" }); return true; } catch (e) { return false; }
})();
const PY_OPEN = [
  "import sys, json, datetime, openpyxl",
  "w = openpyxl.load_workbook(sys.argv[1])",
  "s = w[w.sheetnames[0]]",
  "rows = list(s.iter_rows(values_only=True))",
  "types = [type(c).__name__ for c in rows[1]]",
  "print(json.dumps({'sheets': w.sheetnames, 'rows': len(rows), 'cols': len(rows[0]),",
  " 'head': [str(c) for c in rows[0]], 'types': types,",
  " 'spend': rows[1][12], 'date': str(rows[1][15]), 'freeze': s.freeze_panes, 'filter': str(s.auto_filter.ref)}))",
].join("\n");
const openWith = (file) => JSON.parse(execFileSync(PYTHON, ["-c", PY_OPEN, file], { encoding: "utf8" }));
const partsOf = (file) => execFileSync(PYTHON, ["-c", PY_LIST, file], { encoding: "utf8" }).trim().split(",");
// sheet XML -> rows of plain values, each value in its own column. A workbook
// leaves an empty cell out altogether, so the cell's own reference (D2) decides
// where it belongs — counting the cells that are there would shift the row.
const colOf = (ref) => {
  const m = /^([A-Z]+)/.exec(ref || "");
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};
function sheetRows(xml) {
  return (xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || []).map((row) => {
    const out = [];
    for (const c of row.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
      const at = colOf((/r="([A-Z]+\d+)"/.exec(c) || [])[1]);
      const inline = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c);
      const v = /<v>([\s\S]*?)<\/v>/.exec(c);
      out[at] = inline
        ? inline[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
        : (v ? v[1] : "");
    }
    for (let i = 0; i < out.length; i++) if (out[i] === undefined) out[i] = "";
    return out;
  });
}
// v14: ABC and Lifecycle have no select any more — their column checklist is
// the filter. These drive the page's own code rather than poking at the DOM.
const setColumnFilter = (page, col, values) =>
  page.evaluate(([c, v]) => applyFacet(c, new Set(v), ["A", "B", "C", "__all"]), [col, values]);
const clearFilters = (page) => page.evaluate(() => resetFilters());
const openPanel = async (page) => { await page.click(".filters-toggle"); await page.waitForSelector(".toolbar.open #filters select"); };

// click something that saves a file, and give back where it landed
async function grabDownload(page, action) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), action()]);
  const to = path.join(os.tmpdir(), "crm-qa-" + Date.now() + "-" + dl.suggestedFilename());
  await dl.saveAs(to);
  return { file: to, name: dl.suggestedFilename() };
}

const BUILT = fs.readFileSync(path.join(__dirname, "..", "..", "index.html"), "utf8");   // crm/index.html, written by build.py
// The single sign-in (ui/hub.js) is off here: the page starts from a session kept on the device (setup seeds it), and
// every call to kitHubGate (the tool is locked: the home page takes over) is written down in window.__gates.
const HTML = recordGates(BUILT.replace("<head>", "<head><script>window.__HUB_OFF = true;</script>"));
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
const ROOT = "https://alexdelardi.github.io/delardi-board/";
const PAGE_URL = ROOT + "crm/";
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-api";

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail) {
  (ok ? pass++ : fail++);
  results.push((ok ? "PASS " : "FAIL ") + name + (detail !== undefined && !ok ? "  → " + detail : ""));
}
// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
async function setup(browser, viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, locale: opts.locale || "en-GB", ...(opts.tz ? { timezoneId: opts.tz } : {}), colorScheme: opts.dark ? "dark" : "light",
    acceptDownloads: true,
    ...(opts.touch ? { hasTouch: true, isMobile: true } : {}) });
  const page = await ctx.newPage();
  const calls = [], errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  await page.route("**/*.webp", (r) => r.abort());   // the Catalogue's thumbnails on the client's page: nothing leaves the test
  await page.route(PAGE_URL + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HTML }));
  await page.route(ROOT, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>landing</p>" }));
  // crm-api serves everything but the cockpit, which has a function of its own; an action sent to the wrong one
  // gets what the real functions would answer
  await page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "ok" });
    const body = JSON.parse(req.postData() || "{}");
    const fn = req.url().split("/").pop();
    if ((body.action === "cockpit") !== (fn === "crm-cockpit") || !["crm-api", "crm-cockpit"].includes(fn)) {
      return route.fulfill({ status: 400, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "Unknown action." }) });
    }
    calls.push(body);
    const [status, data] = mock.handle(body);
    await new Promise((r) => setTimeout(r, 10));
    route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
  });
  // The seasonal mark follows the calendar; every test runs with it switched off by the address so the suite reads the
  // same all year, and the season's own test asks for it (opts.season) or sets the browser's date (opts.now).
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
  const qs = [opts.view ? "view=" + opts.view : null, opts.season === undefined ? "season=off" : opts.season ? "season=" + opts.season : null].filter(Boolean).join("&");
  // a session for this passcode's person, as the home page would have handed it over: kept once, so a reload after a lock does not bring it back
  if (opts.login !== false) await page.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); localStorage.setItem(k, v); } } catch (e) { /* ignore */ } }, ["crm_session", JSON.stringify(mock.signIn(opts.pass || "demo"))]);
  await page.goto(PAGE_URL + (qs ? "?" + qs : ""));
  if (opts.login !== false) await page.waitForFunction(() => typeof S !== "undefined" && !S.locked);
  return { ctx, page, calls, errors };
}
const settled = (page) => page.waitForSelector("#list-host[aria-busy='false']");
const drawerIdle = (page) => page.waitForSelector("#drawer[aria-busy='false'] .drawer-body[role=tabpanel]");
async function cardTab(page, t) {
  const sel = `#drawer .card-tab[data-tab=${t}]`;
  await page.waitForSelector(sel);
  if ((await page.getAttribute(sel, "aria-selected")) !== "true") await page.click(sel);
  await page.waitForSelector(`#drawer .card-tab[data-tab=${t}][aria-selected=true]`);
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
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
const measure = (page, scope) => page.evaluate((scope) => {
  const root = document.querySelector(scope) || document.body;
  const vis = (n) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const rowTarget = (n) => (n.type === "radio" || n.type === "checkbox") && n.closest("label") && n.closest("label").getBoundingClientRect().height >= 43.5;
  const small = [...root.querySelectorAll("button, a[href], select, input, summary, [role=button]")].filter(vis).filter((n) => !rowTarget(n))
    .filter((n) => { const r = n.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; })
    .map((n) => (n.className || n.tagName) + " " + Math.round(n.getBoundingClientRect().width) + "x" + Math.round(n.getBoundingClientRect().height));
  const texts = [...root.querySelectorAll("*")].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && vis(n))
    .filter((n) => !n.closest(".sr-only"));   // read aloud, never seen
  const tiny = texts.filter((n) => parseFloat(getComputedStyle(n).fontSize) < 12).map((n) => n.className || n.tagName);
  return { small, tiny };
}, scope);

// The kit's confirm (ui/confirm.js): the box is .kit-confirm, Cancel [data-kit-cancel], the confirming button [data-kit-ok].
// The confirming button ignores a click for its first 300 ms (a double tap does nothing), so a yes waits past that.
const CF = ".kit-confirm";
async function yes(page) { await page.waitForSelector(CF + " [data-kit-ok]"); await page.waitForTimeout(350); await page.click(CF + " [data-kit-ok]"); await page.waitForSelector(CF, { state: "detached" }); }
async function no(page) { await page.waitForSelector(CF + " [data-kit-cancel]"); await page.click(CF + " [data-kit-cancel]"); await page.waitForSelector(CF, { state: "detached" }); }
async function cfInfo(page) {
  await page.waitForSelector(CF);
  await page.waitForTimeout(60);                          // a second question, if any, would be open by now
  return page.evaluate(() => {
    const d = document.querySelector(".kit-confirm"), ok = d.querySelector("[data-kit-ok]"), c = d.querySelector("[data-kit-cancel]");
    const t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim();
    return { n: document.querySelectorAll(".kit-confirm").length, title: t(d.querySelector(".kit-dlg-title")), ok: t(ok), cancel: t(c), focus: document.activeElement === c };
  });
}
// The reason form on the Details tab: Delete… for a record without purchases, Set aside… for one with (3.4-4). Both open
// the same form (#state-reason), and a reason typed in either is unsaved.
const REASON_BTN = '#drawer .review [data-act="delete"], #drawer .review [data-act="set-aside"]';
const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
// Unsaved typing (ui/unsaved.js) in the CRM: a card field changed from its saved value, a reason typed in the delete

const counts = () => ({ pass, fail });
module.exports = {
  fs, path, mock, os, PYTHON, PY_READ, PY_LIST, partOf, HAVE_OPENPYXL, PY_OPEN, openWith, partsOf, colOf,
  sheetRows, setColumnFilter, clearFilters, openPanel, grabDownload, BUILT, HTML, gates, handedOver, ROOT,
  PAGE_URL, API, results, check, recordGates, setup, settled, drawerIdle, cardTab, noHScroll, norm, barParts,
  barTitle, openMenu, closeMenu, measure, CF, yes, no, cfInfo, REASON_BTN, kitQ, chromium, pathToFileURL,
  execFileSync, counts,
};
