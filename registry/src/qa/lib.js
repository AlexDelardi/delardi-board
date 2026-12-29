// What every screen's checks share (qa/test.js runs them): the page opened on the built file against qa/mock.js, a stand-in
// for sales-api and crm-api, a session, and small readers of the page. Chromium through Playwright.
const fs = require("fs");
const path = require("path");
const mock = require("./mock");

const HTML_FILE = path.join(__dirname, "..", "..", "index.html");   // registry/index.html, written by build.py
const ROOT = "https://alexdelardi.github.io/delardi-board/";
const PAGE_URL = ROOT + "registry/";
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/sales-api";
const CRM_API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-api";
const PHOTOS = "https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/";
const SHOTS = process.env.SHOTS || "";
const BUILT = fs.readFileSync(HTML_FILE, "utf8");   // a folder to save screenshots in, if set

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail) {
  (ok ? pass++ : fail++);
  results.push((ok ? "PASS " : "FAIL ") + name + (detail !== undefined && !ok ? "  → " + detail : ""));
}
const norm = (s) => String(s || "").replace(/[\s  ]+/g, " ").trim();
const fmtN = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");   // 31500000 -> "31 500 000", as the page groups so'm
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

// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
// A pretend camera in place of the iPad's, put in before the page's own script. opts.camera of setup() is
// { mode, rows, delay, offCentre }: "qr" hands out (after delay ms) the stream of a 1280 x 720 canvas with the QR of rows
// (qa/qr.js) in the middle, or with offCentre in the top left corner; "blank" the same with no QR; "dark" hands
// out a stream that never sends a picture (until a check draws on window.__camDark and asks its track for one); "deny",
// "none" and "busy" reject as a browser does; "absent" has no navigator.mediaDevices. Every stream handed out is kept in
// window.__camStreams (camOff).
function fakeCamera({ mode, rows, delay, offCentre }) {
  window.__camStreams = [];
  if (mode === "absent") { Object.defineProperty(navigator, "mediaDevices", { configurable: true, get: () => undefined }); return; }
  const refusals = { deny: "NotAllowedError", none: "NotFoundError", busy: "NotReadableError" };
  const stream = () => {
    const c = document.createElement("canvas");
    c.width = 1280; c.height = 720;
    const g = c.getContext("2d"), s = 4, quiet = 4;
    if (mode === "dark") {
      const none = c.captureStream(0);
      window.__camDark = g; window.__camStreams.push(none);
      return none;
    }
    const draw = () => {
      g.fillStyle = "#666"; g.fillRect(0, 0, c.width, c.height);
      if (mode !== "qr") return;
      const w = (rows.length + 2 * quiet) * s, x0 = offCentre ? 0 : (c.width - w) / 2, y0 = offCentre ? 0 : (c.height - w) / 2;
      g.fillStyle = "#fff"; g.fillRect(x0, y0, w, w); g.fillStyle = "#000";
      rows.forEach((r, y) => [...r].forEach((b, x) => { if (b === "1") g.fillRect(x0 + (x + quiet) * s, y0 + (y + quiet) * s, s, s); }));
    };
    draw();
    setInterval(draw, 100);   // a still canvas sends no frames
    const out = c.captureStream(15);
    window.__camStreams.push(out);
    return out;
  };
  const getUserMedia = () => new Promise((resolve, reject) => setTimeout(() => {
    if (refusals[mode]) reject(new DOMException("pretend camera: " + mode, refusals[mode]));
    else resolve(stream());
  }, delay || 0));
  if (!navigator.mediaDevices) Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {} });
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, writable: true, value: getUserMedia });
}
// Every track of every stream the pretend camera handed out has ended (true also when none was handed out).
const camOff = (page) => page.evaluate(() => (window.__camStreams || []).every((s) => s.getTracks().every((t) => t.readyState === "ended")));
const CAMERAS = ["qr", "blank", "dark", "deny", "none", "busy", "absent"];
async function setup(browser, viewport, opts = {}) {
  if (opts.camera && !CAMERAS.includes(opts.camera.mode)) throw new Error("setup: no such pretend camera: " + opts.camera.mode + " (there are: " + CAMERAS.join(", ") + ")");
  mock.reset();
  if (opts.mode === "live") mock.switchModeBehind("live");
  if (opts.service === "before") mock.serviceBefore(true);     // sales-api of before the posting reference (step A)
  const ctx = await browser.newContext({ viewport, locale: "en-GB",
    ...(opts.touch ? { hasTouch: true, isMobile: true } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  // The single sign-in (ui/hub.js) is off here unless opts.hub: the page starts from a session seeded in the tab (login
  // below), and every call to kitHubGate (the tool is locked: the home page takes over) is written down in window.__gates.
  const html = opts.hub ? BUILT : recordGates(BUILT.replace("<head>", "<head><script>window.__HUB_OFF = true;</script>"));
  // Nothing but the page and the API: anything else the page asks for fails the run.
  const foreign = [];
  await page.route("**/*", (r) => {
    const u = r.request().url();
    if (u.startsWith("data:")) return r.continue();
    if (u.startsWith(PAGE_URL)) return r.fulfill({ status: 200, contentType: "text/html", body: html });
    if (u === API) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "ok" });
      const [status, data] = mock.handle(JSON.parse(r.request().postData() || "{}"));
      return r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
    }
    if (u === CRM_API) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "ok" });
      const [status, data] = mock.crmHandle(JSON.parse(r.request().postData() || "{}"));
      return r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
    }
    if (opts.hub && u === HUB_API) {                 // the home page's sign-in API: this person may open the till
      const b = JSON.parse(r.request().postData() || "{}"); hubCalls.push(b);
      if (b.action === "touch" && opts.touchStatus) return r.fulfill({ status: opts.touchStatus, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "That session is not valid." }) });
      return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, name: "x", expires_at: new Date(Date.now() + 3600e3).toISOString(), tools: { registry: true } }) });
    }
    if (opts.hub && u.startsWith(ROOT) && !u.startsWith(PAGE_URL)) return r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>home</title>" });
    if (u.startsWith(PHOTOS)) {                       // a design's photo: one file is missing
      if (/ZZ-GONE/.test(u)) return r.fulfill({ status: 404, body: "" });
      return r.fulfill({ status: 200, contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64") });
    }
    foreign.push(u);
    return r.fulfill({ status: 404, body: "" });
  });
  if (opts.hub) await ctx.addInitScript((s) => { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); localStorage.setItem("delardi_session", s); } }, hubSession());
  if (!opts.hub && opts.login !== false) await ctx.addInitScript((seed) => { try { if (!sessionStorage.getItem("__tool_seeded")) { sessionStorage.setItem("__tool_seeded", "1"); for (const k in seed) sessionStorage.setItem(k, seed[k]); } } catch (e) { /* ignore */ } }, toolSession(opts.pass || "demo"));
  if (opts.camera) await ctx.addInitScript(fakeCamera, opts.camera);
  if (opts.clock) await page.clock.install(opts.clockTime ? { time: opts.clockTime } : undefined);
  await page.goto(PAGE_URL + (opts.hash || ""));
  if (opts.login !== false) await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
  return { ctx, page, errors, foreign };
}
// The single sign-in (ui/hub.js): a shared session as the home page stores it, good for the stand-in till API.
const HUB_API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/hub-api";
const hubCalls = [];
function hubSession() {
  const d = mock.signIn("demo");
  return JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: { registry: true } });
}
// The till's session for this passcode's person, and the CRM session the home page's sign-in hands over with it
// (none for a login without CRM rights), as sessionStorage entries.
function toolSession(pass) {
  const d = mock.signIn(pass), c = mock.crmSignIn(pass);
  const seed = { sales_session: JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, rights: d.rights }) };
  if (c) seed.sales_crm_session = JSON.stringify(c);
  return seed;
}
// Signs in again after the page was locked: the home page's job in production, here fresh sessions and a reload. The
// sale that was set aside at the lock comes back, as it does after the trip to the home page.
async function login(page, pass = "demo") {
  await page.evaluate((seed) => { for (const k in seed) sessionStorage.setItem(k, seed[k]); }, toolSession(pass));
  await page.reload();
  await page.waitForFunction(() => typeof S !== "undefined" && (!S.locked || (window.__gates || []).length > 0));
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0, null, { timeout: 5000 });
async function scan(page, code) {
  await page.fill("#q", code);
  await page.press("#q", "Enter");
}
async function addLine(page, code) {
  const n = (await page.$$("#lines .line")).length;
  await scan(page, code);
  await page.waitForFunction((n) => document.querySelectorAll("#lines .line").length === n + 1, n);
}
const lineText = (page, i, sel) => page.$eval(`#lines .line:nth-child(${i}) ${sel}`, (n) => n.textContent);
const valOf = (page, sel) => page.$eval(sel, (n) => n.value);
async function toPay(page, { seller = "Zz Rep A.", walkIn = true } = {}) {
  if (seller) await page.selectOption("#seller", seller);
  if (walkIn) await page.click("#walk-in");
  await page.click("#to-pay");
  await page.waitForSelector("#screen-pay");
}
async function addPay(page, kind, amount) {
  const n = (await page.$$(".pay-row")).length;
  if (kind === "cash") await page.click("#add-cash");
  else if (kind === "transfer") await page.click("#add-transfer");
  else { await page.click("#add-card"); await page.click(`[data-card=${kind}]`); }
  await page.waitForFunction((n) => document.querySelectorAll(".pay-row").length === n + 1, n);
  const input = `.pay-row:nth-child(${n + 1}) input.amt`;
  await page.fill(input, amount);
  await page.dispatchEvent(input, "change");
}
// The payment's way on is "Review →" (wave 4.2a); Post is pressed on the review screen, which is its confirm.
const postEnabled = (page) => page.$eval("#to-review", (b) => !b.disabled);
async function toReview(page) {
  await page.click("#to-review");
  await page.waitForSelector("#screen-review");
}
async function post(page) {
  if (await page.$("#screen-pay")) await toReview(page);
  await page.click("#post");
}
// U1-1: the outcome of a post is in the panel across the top (#post-outcome), never in a toast. Its label, the message and
// the notes are separate elements, which textContent would run together: the text nodes are read one by one, a space
// between each (as the case is written, not as the label's CSS shows it).
const outcomeText = (page) => page.$eval("#post-outcome", (n) => {
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), out = [];
  while (w.nextNode()) out.push(w.currentNode.nodeValue);
  return out.join(" ");
}).then(norm).catch(() => "");
const waitOutcome = (page, re) => page.waitForFunction((src) => { const n = document.querySelector("#post-outcome"); return !!n && new RegExp(src).test(n.textContent); }, re.source);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const smallButtons = (page) => page.evaluate(() => {
  const vis = (n) => { const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  return [...document.querySelectorAll("button, [role=button], a.btn, select")].filter(vis)
    .filter((n) => { const r = n.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; })
    .map((n) => (n.id || n.className || n.tagName) + " " + Math.round(n.getBoundingClientRect().width) + "x" + Math.round(n.getBoundingClientRect().height));
});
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
async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: true });
}

const draftOf = (id, serial) => ({ draft_id: id, mode: "training", created_by: "Zz Rep B.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: true,
  seller: "Zz Rep B.", new_client: null, lines: [{ piece_id: mock.state.pieces.find((p) => p.serial === serial).piece_id, price_uzs: 245000000, discount_pct: 0, net_uzs: null, seller: null }] });
/* ======================================================== Task 8 checks */
const openClientPanel = async (page, q) => {
  await page.click("#find-client");
  await page.waitForSelector("#client-q");
  if (q) {
    await page.fill("#client-q", q);
    await page.waitForSelector("#client-results .cl-row");
  }
};
const niceDay = (d) => { const [y, m, dd] = d.split("-"); return Number(dd) + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1] + " " + y; };
const openSokolova = async (page) => {
  await openClientPanel(page, "Соколова");
  await page.click("#client-results .cl-row >> nth=0");
  await page.waitForSelector("#client-card .cc-name");
};
// A new client is made only by the post: live makes the record (the CRM's checks); training never does
const holdNew = async (page, name, phone) => {
  await openClientPanel(page);
  await page.click("#new-client");
  await page.waitForSelector("#addwrap #add-name");
  await page.fill("#add-name", name);
  if (phone) await page.fill("#add-phone", phone);
  await page.click("#addwrap form button[type=submit]");
  await page.waitForSelector("#addwrap", { state: "detached" });
};
/* ========================================= slice 6.0, U1-1: the posting outcome (step A)
   Usability_U1_Plan_20Dec2026.md, "U1-1 Till". The till never posts an uncertain sale a second time, and a search that
   finds nothing never turns that sale back into a postable one. Mock answers only; every ticket is invented. */
const CORS = { "Access-Control-Allow-Origin": "*" };
// Every post request passes here first. how(body, n) (may be async) says what happens to the n-th one: "pass" (the
// stand-in answers), "hold" (kept until tap.release), "abort" (the connection is cut, nothing posted), "commit-abort"
// (the stand-in posts it, then the answer is lost), or { status, body } (that raw answer, nothing posted).
// These are the checks of step A, the plain "post": the service is of before the posting reference, and the till falls back
// to it (qa/attempt.js has the checks of post_once).
async function postTap(page, how) {
  mock.serviceBefore(true);
  const tap = { n: 0, held: [] };
  await page.route(API, async (r) => {
    const req = r.request();
    let b = {};
    try { b = JSON.parse(req.postData() || "{}"); } catch (e) { /* not a post */ }
    if (req.method() !== "POST" || b.action !== "post") return r.fallback();
    tap.n++;
    const a = typeof how === "function" ? await how(b, tap.n) : how;
    if (a === "pass") return r.fallback();
    if (a === "hold") { tap.held.push({ r, b }); return; }
    if (a === "abort") return r.abort("failed");
    if (a === "commit-abort") { mock.handle(b); return r.abort("failed"); }
    return r.fulfill({ status: a.status, contentType: "application/json", headers: CORS, body: a.body });
  });
  // the held request reaches the stand-in now (it posts), and its answer comes back ("answer") or is lost ("lost")
  tap.release = async (what = "answer") => {
    const h = tap.held.shift();
    if (!h) return null;
    const [status, data] = mock.handle(h.b);
    if (what === "lost") await h.r.abort("failed").catch(() => {});
    else await h.r.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) }).catch(() => {});
    return data;
  };
  return tap;
}
// The same for one other request (suspend, void, tickets, "crm:clients" …): how, or how(body, n): "pass", "abort", "hold" (kept
// until tap.late: the stand-in does it only then, and its answer comes too late), or { status, body }. limit: the page's time limit in ms.
async function actionTap(page, action, how, limit) {
  const tap = { n: 0, held: [] };
  if (limit) await page.evaluate((ms) => { window.__API_TIMEOUT_MS = ms; }, limit);
  await page.route(action.startsWith("crm:") ? CRM_API : API, async (r) => {
    const req = r.request();
    let b = {};
    try { b = JSON.parse(req.postData() || "{}"); } catch (e) { /* not ours */ }
    if (req.method() !== "POST" || b.action !== action.replace("crm:", "")) return r.fallback();
    tap.n++;
    const a = typeof how === "function" ? how(b, tap.n) : how;
    if (a === "pass") return r.fallback();
    if (a === "hold") { tap.held.push({ r, b }); return; }
    if (a === "abort") return r.abort("failed");
    return r.fulfill({ status: a.status, contentType: "application/json", headers: CORS, body: JSON.stringify(a.body) });
  });
  tap.late = async () => {
    const h = tap.held.shift(), [status, data] = mock.handle(h.b);
    await h.r.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) }).catch(() => {});
    return data;
  };
  return tap;
}
// The error the notice shows, once there is one ("" when none comes).
const errorSaid = (page) => page.waitForSelector("#toast.err.show .toast-text", { timeout: 4000 }).then((n) => n.textContent()).then(norm).catch(() => "");
const lastTicket = () => mock.state.tickets[mock.state.tickets.length - 1];
const cloneTicket = (x, patch) => { const c = JSON.parse(JSON.stringify(x)); Object.assign(c.ticket, patch); mock.state.tickets.push(c); return c; };
const tid = (n) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const unknownNow = (page) => page.waitForSelector("#post-outcome.unknown");
const checkDone = (page) => page.waitForFunction(() => S.check && S.check.state !== "running");
const bandText = (page) => page.textContent("#check-band").then(norm);
async function readyToPost(page) { await addLine(page, "2000000000031"); await toPay(page); await addPay(page, "cash", "31 500 000"); await toReview(page); }
async function runCheckUI(page) {
  await page.click("#oc-check");
  await page.waitForSelector("#screen-tickets #check-band");
  await checkDone(page);
  return bandText(page);
}
const openCompare = async (page, id) => {
  await page.evaluate((x) => { location.hash = "#/ticket/" + x; }, id);
  await page.waitForSelector("#compare");
  await page.click("#compare");
  await page.waitForSelector("#oc-compare");
};
const diffKeys = (page) => page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());

module.exports = { fs, path, mock, HTML_FILE, ROOT, PAGE_URL, API, CRM_API, PHOTOS, SHOTS, BUILT, results, check, norm, fmtN,
  CF, yes, no, cfInfo, rowsAre, recordGates, fakeCamera, setup, camOff, HUB_API, hubCalls, hubSession, toolSession, login, gates,
  handedOver, scan, addLine, lineText, valOf, toPay, addPay, postEnabled, toReview, post, outcomeText, waitOutcome,
  noHScroll, smallButtons, barParts, barTitle, openMenu, closeMenu, chooseLang, shot, draftOf, openClientPanel,
  niceDay, openSokolova, holdNew, CORS, postTap, actionTap, errorSaid, lastTicket, cloneTicket, tid, unknownNow, checkDone, bandText,
  readyToPost, runCheckUI, openCompare, diffKeys,
  counts: () => ({ pass, fail }) };
