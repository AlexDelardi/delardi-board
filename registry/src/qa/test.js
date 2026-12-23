// Checks for the Sales page (the till) against qa/mock.js, a stand-in for
// sales-api. Run from registry/src after a build:  python3 build.py && node qa/test.js
// Chromium through Playwright, as crm/src/qa/test.js does.
const { chromium } = require("playwright");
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
async function setup(browser, viewport, opts = {}) {
  mock.reset();
  if (opts.mode === "live") mock.switchModeBehind("live");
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
// U1-1: the outcome of a post is in the box beside the total (#post-outcome), never in a toast. Its label, the message and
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

(async () => {
  const browser = await chromium.launch();
  const run = async (name, fn) => {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, e.message.split("\n")[0]); }
  };

  const draftOf = (id, serial) => ({ draft_id: id, mode: "training", created_by: "Zz Rep B.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: true,
    seller: "Zz Rep B.", new_client: null, lines: [{ piece_id: mock.state.pieces.find((p) => p.serial === serial).piece_id, price_uzs: 245000000, discount_pct: 0, net_uzs: null, seller: null }] });

  // ----------------------------------------------------------------- login
  await run("login", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("login: no session: the till hands over to the home page's sign-in", (await gates(page)).join() === "registry" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    check("login: the page has no passcode card of its own, and never calls unlock", !(await page.$("#gate")) && !(await page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.crm.calls.some((c) => c.action === "unlock"));
    await login(page, "demo");
    await page.waitForSelector("#screen-sale");
    const band = norm(await page.textContent(".training-band").catch(() => ""));
    check("login: the right one opens the sale screen with the TRAINING banner", /TRAINING/.test(band), band);
    check("login: the token is kept in sessionStorage", await page.evaluate(() => !!sessionStorage.getItem("sales_session")));
    check("login: no request leaves for anything but the API", foreign.length === 0, foreign.join(" "));
    check("login: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ the sale
  await run("sale", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    // scan adds one
    await addLine(page, "2000000000031");
    check("scan adds one: one line", (await page.$$("#lines .line")).length === 1);
    const title = norm(await lineText(page, 1, ".l-title"));
    const spec = norm(await lineText(page, 1, ".l-spec"));
    check("scan adds one: brand and name", /Messika/.test(title) && /Move Uno/.test(title), title);
    check("scan adds one: the spec line (metal, size, stones)", spec === "White gold, size 52, Diamonds", spec);
    check("scan adds one: serial", /ZZ\.00\.30001/.test(await lineText(page, 1, ".l-serial")));
    check("scan adds one: price 31 500 000, Inventory's, shown and not typed (wave 4.2a)", norm(await lineText(page, 1, ".l-price-v")) === "31 500 000" &&
      !(await page.$("#lines input.l-price")) && !(await page.$("#lines .l-price input")));
    check("scan adds one: the box is cleared for the next scan", (await valOf(page, "#q")) === "");
    // the same piece again is refused
    await scan(page, "2000000000031");
    await page.waitForFunction(() => /already in this sale/i.test(document.querySelector("#toast").textContent)).catch(() => {});
    check("scan adds one: the same piece twice is refused", (await page.$$("#lines .line")).length === 1 &&
      /already in this sale/i.test(await page.textContent("#toast")));
    // (b) a single-match barcode scanned twice more (scanner double-fire): still one line
    await scan(page, "2000000000031");
    await scan(page, "2000000000031");
    await page.waitForTimeout(300);
    check("scan adds one: a double-fired scan still leaves one line", (await page.$$("#lines .line")).length === 1);

    // barcode many
    await scan(page, "2000000000024");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    const offs = await page.$$eval("#sugg .sg.off", (ns) => ns.map((n) => n.textContent));
    check("barcode many: three pieces listed", (await page.$$("#sugg .sg")).length === 3);
    check("barcode many: one greyed 'Sold'", offs.length === 1 && /Sold/.test(offs[0]), offs.join("|"));
    check("barcode many: Enter did not add any of them", (await page.$$("#lines .line")).length === 1);
    await page.click("#sugg button.sg >> nth=1");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("barcode many: clicking a sellable one adds it", /ZZ\.00\.2000[12]/.test(await lineText(page, 2, ".l-serial")));
    check("barcode many: the list closes", !(await page.isVisible("#sugg .sg")));
    // (a) the same shared barcode scanned again: the list opens again, nothing is added
    await scan(page, "2000000000024");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    await page.waitForTimeout(300);
    check("barcode many: a re-scan opens the list again, nothing added", (await page.$$("#lines .line")).length === 2);
    const left = await page.$$eval("#sugg button.sg", (ns) => ns.length);
    check("barcode many: the picked piece is greyed 'Already in this sale', the other still tappable",
      left === 1 && /Already in this sale/.test(await page.textContent("#sugg")), String(left));
    await page.press("#q", "Enter");
    await page.waitForTimeout(300);
    check("barcode many: Enter again still adds nothing", (await page.$$("#lines .line")).length === 2);
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });

    // a held piece and a piece in transit are greyed with their state in words
    await page.fill("#q", "Messika");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 3);
    const states = norm(await page.$$eval("#sugg .sg.off", (ns) => ns.map((n) => n.textContent).join(" | ")));
    check("search: suggestions as you type (debounced)", (await page.$$("#sugg .sg")).length === 3);
    check("search: a held piece says which suspended sale", /in suspended sale #7/.test(states), states);
    check("search: a piece in transit says so", /In transit/.test(states), states);
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });

    // the restyled New sale screen (Task 3)
    check("sale: title row has the Palatino title, seller select and Suspend", await page.evaluate(() => {
      const h = document.querySelector(".sale-head");
      const t = h && h.querySelector("h1.title");
      return !!t && t.textContent.trim() === "New sale" && /Palatino/.test(getComputedStyle(t).fontFamily) &&
        !!h.querySelector("select#seller") && !!h.querySelector("#suspend");
    }));
    check("sale: bottom bar holds client, total and Payment", await page.evaluate(() => {
      const f = document.querySelector(".foot");
      return !!f && !!f.querySelector(".client-slot") && !!f.querySelector(".total .keynum") && !!f.querySelector("#to-pay") &&
        getComputedStyle(f.querySelector(".total .keynum")).fontWeight !== "700";
    }));
    await page.fill("#q", "Armillas");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    const tagInfo = await page.$$eval("#sugg .sg .tag", (ns) => ns.map((n) => n.className + ":" + n.textContent.trim()));
    check("search: results show status tags", tagInfo.some((x) => /\bact\b.*:In stock/.test(x)) && tagInfo.some((x) => /\balert\b.*:Sold/.test(x)), tagInfo.join(" | "));
    await page.fill("#q", "Messika");
    await page.waitForFunction(() => /Glam/.test(document.querySelector("#sugg").textContent));
    const tagInfo2 = await page.$$eval("#sugg .sg .tag", (ns) => ns.map((n) => n.className + ":" + n.textContent.trim()));
    check("search: suspended sale is an info tag, other states a done tag",
      tagInfo2.some((x) => /\binfo\b.*:in suspended sale #7/i.test(x)) && tagInfo2.some((x) => /\bdone\b.*:In transit/.test(x)), tagInfo2.join(" | "));
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });

    // discount
    await page.fill("#lines .line:nth-child(1) input.l-disc", "5");
    const net1 = norm(await lineText(page, 1, ".l-net"));
    check("discount: 5% on 31 500 000 gives 29 925 000", /29 925 000/.test(net1), net1);
    await page.click("#same-pct");
    check("discount: 'Same % for all lines' gives the second line 5%",
      (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "5" && /17 480 000/.test(norm(await lineText(page, 2, ".l-net"))),
      await valOf(page, "#lines .line:nth-child(2) input.l-disc"));
    check("discount: the total is the sum of nets", /47 405 000/.test(norm(await page.textContent("#total"))), norm(await page.textContent("#total")));
    // rounding as the database does: half away from zero, whole so'm (the price is Inventory's: the discount makes the half)
    await page.fill("#lines .line:nth-child(1) input.l-disc", "12.3457");
    const want = mock.netOf(31500000, "12.3457");       // 27 611 104.5 -> 27 611 105
    check("discount: rounding matches the server (half away from zero)", norm(await lineText(page, 1, ".l-net")).includes("27 611 105") && want === 27611105,
      norm(await lineText(page, 1, ".l-net")));
    check("reason: a line above 10% shows the reason box, and Payment waits for it", await page.isVisible("#discount-reason") &&
      (await page.$eval("#to-pay", (b) => b.disabled)) && /Write why the discount is above 10%/.test(await page.textContent("#sale-why")));
    await page.fill("#discount-reason", "Zz regular client");
    check("reason: typed, Payment is free again", !(await page.$eval("#to-pay", (b) => b.disabled)) && norm(await page.textContent("#sale-why")) === "");
    await page.fill("#lines .line:nth-child(1) input.l-disc", "5");
    check("reason: back at 10% or under, the box goes", !(await page.isVisible("#discount-reason")));
    await page.fill("#lines .line:nth-child(2) input.l-disc", "150");
    await page.dispatchEvent("#lines .line:nth-child(2) input.l-disc", "change");
    check("discount: capped at 99.9999", (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "99.9999",
      await valOf(page, "#lines .line:nth-child(2) input.l-disc"));
    // per-line seller
    await page.click("#lines .line:nth-child(2) .l-seller");
    await page.selectOption("#lines .line:nth-child(2) select.l-seller-pick", "Zz Rep B.");
    check("lines: a line can carry its own seller", /Zz Rep B\./.test(await lineText(page, 2, ".l-seller-box")));
    // remove
    await page.click("#lines .line:nth-child(2) .l-x");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("lines: ✕ removes a line", /29 925 000/.test(norm(await page.textContent("#total"))));
    check("seller: the select starts empty and offers the reps",
      (await valOf(page, "#seller")) === "" && (await page.$$eval("#seller option", (os) => os.map((o) => o.value))).includes("Zz Rep B."));
    await shot(page, "sale-1024x768");

    // post guard
    await page.click("#to-pay");
    await page.waitForSelector("#screen-pay");
    check("post guard: no seller → Post disabled", !(await postEnabled(page)));
    await page.selectOption("#seller", "Zz Rep A.");
    check("post guard: a seller but no client or walk-in → disabled", !(await postEnabled(page)));
    await page.click("#walk-in");
    await addPay(page, "cash", "29 924 999");
    check("post guard: Walk-in and payments short by 1 → disabled", !(await postEnabled(page)));
    check("post guard: Left to pay 1", /Left to pay 1$/.test(norm(await page.textContent("#pay-sum"))), norm(await page.textContent("#pay-sum")));
    await page.fill(".pay-row:nth-child(1) input.amt", "29925000");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("post guard: exact → enabled", await postEnabled(page));
    check("payment: amounts accept and show grouped digits", norm(await valOf(page, ".pay-row:nth-child(1) input.amt")) === "29 925 000");
    await page.fill(".pay-row:nth-child(1) input.amt", "29925001");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("post guard: overpaid by 1 → disabled", !(await postEnabled(page)));

    // split payment
    await page.click(".pay-row:nth-child(1) .p-x");
    await addPay(page, "cash", "20 000 000");
    await addPay(page, "uzcard", "9 925 000");
    const sum = norm(await page.textContent("#pay-sum"));
    check("split payment: Cash 20 000 000 + Uzcard 9 925 000 → Left to pay 0", /Paid 29 925 000/.test(sum) && /Left to pay 0\b/.test(sum), sum);
    check("split payment: the card row says Uzcard", /Uzcard/.test(await page.textContent(".pay-row:nth-child(2)")));
    check("split payment: Post enabled", await postEnabled(page));
    await page.fill("#fiscal", "ERA-0042");
    await shot(page, "pay-1024x768");

    // post
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post");
    const rc = norm(await page.textContent("#screen-receipt"));
    check("post: the receipt shows T-000001", /T-000001/.test(rc), rc);
    check("post: the receipt says TRAINING", /TRAINING/.test(rc), rc);
    check("post: the URL is #/receipt/<id>", /#\/receipt\/10000000-/.test(page.url()), page.url());
    check("post: each item shows its reference line and serial, in the detail style",
      await page.$$eval("#screen-receipt .rc-detail", (ds) => ds.some((d) => /^Ref\. /.test(d.textContent))
        && ds.some((d) => /^S\/N /.test(d.textContent))));
    check("post: what was sent — walk-in, seller label, lines, payments, Era number",
      !!sent && sent.sale.walk_in === true && !sent.sale.client_id && sent.sale.seller === "Zz Rep A." &&
      sent.sale.lines.length === 1 && sent.sale.lines[0].price_uzs === 31500000 && sent.sale.lines[0].discount_pct === 5 &&
      sent.sale.payments.length === 2 && sent.sale.payments[1].method === "card" && sent.sale.payments[1].card_type === "uzcard" &&
      sent.sale.fiscal_ref === "ERA-0042", JSON.stringify(sent && sent.sale));
    check("post: the logo is on the receipt", await page.$$eval("#screen-receipt img", (is) => is.some((i) => i.src.startsWith("data:image/png"))));
    await shot(page, "receipt-1024x768");
    await page.click("#new-sale");
    await page.waitForSelector("#screen-sale");
    check("post: New sale clears the sale", (await page.$$("#lines .line")).length === 0 && (await valOf(page, "#seller")) === "" &&
      (await page.getAttribute("#walk-in", "aria-pressed")) === "false");
    check("sale: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("sale kept across sign-in", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false });
    await page.waitForSelector("#lines");
    check("single sign-in: the till opens on the shared session, with no passcode card", !(await page.$("#gate")) && !(await page.$("#hub-cover")));
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    hubCalls.length = 0;
    await Promise.all([page.waitForURL(ROOT + "?next=registry"), page.evaluate(() => lockNow())]);
    check("single sign-in: Lock ends the session everywhere and goes to the home page to sign in", hubCalls.some((c) => c.action === "lock") && (await page.evaluate(() => localStorage.getItem("delardi_session"))) === null);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());   // signed in again on the home page
    await page.goto(PAGE_URL);
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("single sign-in: the sale on screen is back after signing in again", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first && /sale in progress is kept: 2 pieces/.test(await page.textContent("#toast")), await page.textContent("#toast"));
    check("single sign-in: it is put back once, not on every load", (await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))) === null);
    check("single sign-in: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The session ends while the till is open (the API answers 401 to the next call, or the "still here" signal does):
  // the page goes to the home page and the sale on screen is offered again, with the same line, on the way back.
  await run("lock carries no place", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await Promise.all([page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry")), page.click(".kit-head button.kit-hbtn:has-text('Lock')")]);
    check("Lock: the hand-over to the home page carries no place (the deep address is not sent)", page.url() === ROOT + "?next=registry", page.url());
    await ctx.close();
  });
  await run("sale kept across a refused session", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    mock.state.sessions.clear();                      // the session is gone on the server: the next call is answered 401
    await Promise.all([page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry")), page.evaluate(() => api("reference").catch(() => {}))]);
    check("refused session: the page goes to the home page's sign-in, with the place it was at", page.url().startsWith(ROOT + "?next=registry#at=%23%2Fsale"), page.url());
    check("refused session: the sale on screen is set aside in the tab for the trip", JSON.parse(await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))).sale.lines.length === 1);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());   // signed in again on the home page
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("refused session: the kept sale is offered again with the same line", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first && /sale in progress is kept: 1 piece/.test(await page.textContent("#toast")), await page.textContent("#toast"));
    check("refused session: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("session ended over a question", async () => {
    // 6.2, GPT review P3: the session ends while the till's question is open. The sale is set aside, nothing is sent.
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hub: true, login: false, touch: true, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    mock.state.drafts.push(draftOf(20, "ZZ.00.40001"));
    await page.evaluate(() => loadDrafts());
    await page.route((u) => /[?&]next=/.test(u.href), (r) => r.fulfill({ status: 204, body: "" }));   // the page stays to be looked at
    for (const [name, sel, action] of [["Cancel it", "#drafts [data-draft='20'] .draft-cancel", "cancel_draft"], ["Resume", "#drafts [data-draft='20'] .draft-resume", null]]) {
      await page.tap("#suspended"); await page.waitForSelector(sel); await page.waitForTimeout(150);
      await page.tap(sel); await page.waitForSelector(CF); await page.waitForTimeout(350);
      const p = await page.evaluate(() => { const r = document.querySelector("[data-kit-ok]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      const sent = mock.state.calls.length;
      await page.evaluate(() => kitHubEnd(TOOL_ID, "", "ended"));
      const top = await page.evaluate((p) => { const n = document.elementFromPoint(p[0], p[1]); return n && n.id; }, p);
      await page.touchscreen.tap(p[0], p[1]); await page.waitForTimeout(150);
      const k = await page.evaluate(() => [document.querySelectorAll(".kit-confirm").length, JSON.parse(sessionStorage.getItem("sales_kept_sale") || "{}"), S.sale.lines.length]);
      check("ended over " + name + ": the cover takes the tap where the button was, the question is gone", top === "hub-cover" && k[0] === 0, [top, k[0]].join());
      check("ended over " + name + ": nothing is sent, the sale on screen is set aside as it was", mock.state.calls.length === sent && mock.state.drafts.length === 1 && k[1].sale && k[1].sale.lines.length === 1 && !k[1].sale.draft_id && k[2] === 1, JSON.stringify([mock.state.calls.slice(sent).map((c) => c.action), k]));
      // as if signed in again, for the next question
      await page.evaluate((s) => { localStorage.setItem("delardi_session", s); kitHubLeaving = false; document.getElementById("hub-cover").remove(); document.getElementById("app").inert = false; document.querySelectorAll(".modal-wrap").forEach((n) => n.remove()); }, hubSession());
    }
    check("ended over a question: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("sale kept across the 30-minute cover", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, clock: true, hash: "#/sale" });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    hubCalls.length = 0;
    await page.clock.fastForward("31:00");            // 31 minutes without input in any tab: the page covers itself
    await page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry"), { timeout: 8000 }).catch(() => {});
    check("30 minutes idle: the till goes to the home page, with the place", page.url() === ROOT + "?next=registry&why=idle#at=%23%2Fsale", page.url());
    check("30 minutes idle: the sale on screen is set aside for the trip", JSON.parse((await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))) || "{}").sale?.lines.length === 1);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());   // signed in again on the home page
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("30 minutes idle: the kept sale is offered again with the same line", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first);
    check("30 minutes idle: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("sale kept across the still-here signal", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false, clock: true, hash: "#/sale", touchStatus: 401 });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    const first = await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent);
    hubCalls.length = 0;
    await page.clock.fastForward("06:00");            // six minutes without the server hearing from this session
    await Promise.all([page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry")), page.keyboard.press("a")]);
    check("still here: the server's 401 sends the till to the home page, with the place", hubCalls.some((c) => c.action === "touch") && page.url().startsWith(ROOT + "?next=registry&why=ended#at=%23%2Fsale"), page.url());
    check("still here: the sale on screen is set aside for the trip", JSON.parse(await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))).sale.lines.length === 1);
    await page.evaluate((s) => localStorage.setItem("delardi_session", s), hubSession());
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 1);
    check("still here: the kept sale is offered again with the same line", (await page.$eval("#lines .line:nth-child(1)", (n) => n.textContent)) === first);
    check("still here: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The shared session is gone but the tab's own token is still accepted: the page leaves for the home page and must
  // not take (and so lose) the kept sale on the way.
  await run("sale kept when the shared session is gone", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hub: true, login: false });
    await page.waitForSelector("#lines");
    await addLine(page, "2000000000031");
    await page.evaluate(() => keepSale());
    await page.evaluate(() => localStorage.removeItem("delardi_session"));
    // the home page is slow to arrive, so the page that is leaving keeps running for a while: it must not take the sale
    await page.route(ROOT + "?*", async (r) => { await new Promise((res) => setTimeout(res, 1500)); await r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>home</title>" }).catch(() => {}); });
    await page.reload({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(900);
    check("kept sale: the page that is leaving did not take the kept sale", (await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_kept_sale") || "null")).catch(() => "gone")) !== null);
    await page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry"), { timeout: 5000 }).catch(() => {});
    check("kept sale: with the shared session gone the page leaves for the home page", page.url().startsWith(ROOT + "?next=registry"), page.url());
    check("kept sale: and the sale is still in the tab for the way back", (await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_kept_sale") || "null"))) !== null);
    await ctx.close();
  });

  await run("sale long name", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000086");
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const b = document.querySelector("#to-pay").getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: b.width, bh: b.height, right: b.right };
    });
    check("sale: a 60-character piece name wraps inside 1024 wide", r.sw <= r.iw + 1 && r.bw > 0 && r.bh > 0 && r.right <= r.iw, JSON.stringify(r));
    check("sale: long name page has no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------- 409 and the cash notice
  await run("409", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "31 500 000");
    mock.sellBehind("ZZ.00.30001");
    await post(page);
    await waitOutcome(page, /not in stock/);
    const t = await outcomeText(page);
    check("409 shown: the box beside the total names the piece and says this attempt was not posted (U1-1: not a toast)",
      /^Not posted piece ZZ\.00\.30001 is not in stock This attempt was not posted\./.test(t) && !/not in stock/.test(await page.textContent("#toast")), t);
    check("409 shown: still on the review screen", !!(await page.$("#screen-review")) && /#\/review/.test(page.url()));
    check("409 shown: the sale is kept", (await page.$$("#review-pays li")).length === 1 && (await page.evaluate(() => S.sale.payments.length)) === 1);
    check("409: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("cash notice", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    await toPay(page);
    await addPay(page, "cash", "170 000 000");
    check("cash notice: not at exactly 170 000 000", !(await page.isVisible(".cash-notice")));
    await page.fill(".pay-row:nth-child(1) input.amt", "170 000 001");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("cash notice: shown above 170 000 000", await page.isVisible(".cash-notice"));
    const n = norm(await page.textContent(".cash-notice").catch(() => ""));
    check("cash notice: says it should go by card", /card/i.test(n), n);
    await addPay(page, "humo", "106 499 999");
    check("cash notice: Post still enabled when balanced", await postEnabled(page));
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("cash notice: posts", /T-000001/.test(await page.textContent("#screen-receipt")));
    check("cash notice: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ idle lock
  await run("idle lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true, clock: true });
    await addLine(page, "2000000000031");
    await page.clock.fastForward("14:00");
    check("idle lock: not before 15 minutes", (await gates(page)).length === 0);
    await page.clock.fastForward("01:30");
    await handedOver(page);
    check("idle lock: the till is handed to the home page's sign-in after 15 minutes", (await gates(page)).join() === "registry");
    check("idle lock: the token is dropped", await page.evaluate(() => !sessionStorage.getItem("sales_session")));
    await login(page);
    check("idle lock: after signing in again the lines are still there", (await page.$$("#lines .line")).length === 1);
    check("idle lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("idle desktop", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { clock: true });
    await addLine(page, "2000000000031");
    await page.clock.fastForward("20:00");
    await page.waitForTimeout(200);
    check("idle lock: a desktop with a mouse does not lock", (await gates(page)).length === 0);
    await ctx.close();
  });

  // -------------------------------------------------------------- russian
  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    const txt = await page.textContent("#screen-sale");
    check("russian: Новая продажа on the sale screen", /Новая продажа/.test(txt));
    check("russian: the line keeps its piece", (await page.$$("#lines .line")).length === 1 && /Белое золото/.test(await lineText(page, 1, ".l-spec")));
    check("russian: the banner is in Russian", /ОБУЧЕНИЕ/.test(await page.textContent(".training-band")));
    check("russian: Walk-in reads as the till's word, not the CRM's 'how we met'", norm(await page.textContent("#walk-in")) === "Без карты клиента",
      norm(await page.textContent("#walk-in")));
    check("russian: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a held piece's status tag stays in its column, EN and RU, both iPad sizes
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    for (const lang of ["en", "ru"]) {
      await run(`status tag fit ${lang} ${vp.width}`, async () => {
        const { ctx, page, errors } = await setup(browser, vp);
        if (lang === "ru") { await chooseLang(page, "ru"); await page.waitForSelector("#screen-sale"); }
        await page.fill("#q", "Glam");
        await page.waitForFunction(() => /Glam/.test(document.querySelector("#sugg").textContent));
        const r = await page.evaluate(() => {
          const row = [...document.querySelectorAll("#sugg .sg")].find((n) => /Glam/.test(n.textContent));
          const t = row.querySelector(".tag").getBoundingClientRect(), p = row.querySelector(".sg-p").getBoundingClientRect(), w = row.getBoundingClientRect();
          return { tr: t.right, pl: p.left, tl: t.left, wl: w.left, wr: w.right, tb: t.bottom, wb: w.bottom, tt: t.top, wt: w.top, p: p.width };
        });
        check(`search: held tag stays clear of the price (${lang} ${vp.width})`, r.tr <= r.pl + 0.5 && r.tl >= r.wl && r.tr <= r.wr && r.tt >= r.wt && r.tb <= r.wb, JSON.stringify(r));
        check(`search: no script errors (${lang} ${vp.width})`, errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  // ----------------------------------------------------------------- ipad
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    const tag = vp.width + "x" + vp.height;
    await run("ipad " + tag, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      await addLine(page, "2000000000031");
      await addLine(page, "2000000000048");
      await page.click("#lines .line:nth-child(2) .l-seller");
      await page.fill("#q", "Messika");
      await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 3);
      check(`ipad ${tag}: sale screen — no sideways scroll`, await noHScroll(page));
      let small = await smallButtons(page);
      check(`ipad ${tag}: sale screen — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-sale-" + tag);
      await page.fill("#q", "");
      await toPay(page);
      await addPay(page, "cash", "100 000 000");
      await page.click("#add-card");
      check(`ipad ${tag}: payment screen — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: payment screen — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-pay-" + tag);
      await page.click("[data-card=visa]");
      await page.fill(".pay-row:nth-child(2) input.amt", "176 500 000");
      await page.dispatchEvent(".pay-row:nth-child(2) input.amt", "change");
      await post(page);
      await page.waitForSelector("#screen-receipt .receipt");
      check(`ipad ${tag}: receipt — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: receipt — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-receipt-" + tag);
      check(`ipad ${tag}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  /* ================================================== UI kit (shell) checks */
  await run("kit shell", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    // the shared bar (ui/shell.js): 1024 wide, wordmark, rule, full name, the person, Lock, burger; no Tools drop-down, no EN/RU
    check("kit: the bar is the kit's (header.kit-head.kit-bar), one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("kit: 1024 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("kit: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    check("kit: the wordmark goes home, the person is the signed-in name", await page.evaluate(() =>
      document.querySelector("header.kit-head a.kit-brand").getAttribute("href") === "../" &&
      document.querySelector("header.kit-head [data-part=person]").textContent === S.name && S.name === "Till Manager"));
    check("kit: no theme switch", await page.evaluate(() => ![...document.querySelectorAll("[title], [aria-label]")]
      .some((n) => /theme|тема/i.test((n.getAttribute("title") || "") + " " + (n.getAttribute("aria-label") || "")))));
    check("kit: no dark mode on the page", await page.evaluate(() => !document.documentElement.hasAttribute("data-theme") &&
      !document.documentElement.classList.contains("sysdark")));
    check("name: the tab title is the full name, the top bar the full name at 1024 px", await page.title() === "Delardi Cash Registry" && (await barTitle(page)) === "Cash Registry");
    check("name: the nav is named by the registry", (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Cash Registry");
    // the menu, the same at every width: the tools, then this tool's sections (its tabs), the current one marked
    await openMenu(page);
    const tools = await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()));
    const cur = await page.$$eval("#kit-menu [data-part=tools] [aria-current=page]", (ns) => ns.map((n) => n.textContent.trim()));
    check("kit menu: the registry's tools, in its order, this one marked", tools.join() === "Registry,Inventory,CRM,Catalogue,Tasks,Performance,Access" && cur.join() === "Registry", tools.join() + " / " + cur.join());
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("kit menu: this tool's sections are its tabs, New sale current", (await secs()) === "New sale=#/sale*,Tickets=#/tickets,Admin=#/admin", await secs());
    check("kit menu: the person and Lock are in it", /Till Manager/.test(await page.textContent("#kit-menu [data-part=person]")) && !!(await page.$("#kit-menu [data-part=lock]")));
    await page.click("#kit-menu [data-part=sections] a[href='#/tickets']");
    await page.waitForSelector("#kit-menu", { state: "detached" });
    await page.waitForFunction(() => location.hash === "#/tickets");
    await openMenu(page);
    check("kit menu: a section chosen in it is shown, and marked current next time", (await secs()) === "New sale=#/sale,Tickets=#/tickets*,Admin=#/admin" &&
      norm(await page.textContent(".kit-tabs .kit-tab[aria-current=page]")) === "Tickets", await secs());
    // a language change in the menu redraws the page: one panel, still open, in Russian
    await page.click('#kit-menu [data-kit-key="lang:ru"]');
    await page.waitForFunction(() => document.documentElement.lang === "ru");
    check("kit menu: a language change keeps one panel, open, in Russian", await page.evaluate(() => document.querySelectorAll("#kit-menu").length === 1 &&
      /Этот инструмент/.test(document.querySelector("#kit-menu").textContent)) && (await barTitle(page)) === "Касса" && await page.title() === "Delardi Касса");
    await page.click('#kit-menu [data-kit-key="lang:en"]');
    await page.waitForFunction(() => document.documentElement.lang === "en");
    await closeMenu(page);
    check("name: back to English, the tab follows", await page.title() === "Delardi Cash Registry");
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForSelector("#screen-sale");
    // the other widths: iPad portrait (the person goes to the menu) and a phone; the burger everywhere
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(100);
    check("kit: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger" && (await barTitle(page)) === "Cash Registry", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(100);
    check("kit: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Registry");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`kit: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(50);
    await chooseLang(page, "ru");
    check("name: Russian, the full name in the bar and the tab", (await barTitle(page)) === "Касса" && await page.title() === "Delardi Касса", await page.title());
    await chooseLang(page, "en");
    check("kit: tabs are kit tabs, New sale current", norm(await page.textContent(".kit-tabs .kit-tab[aria-current=page]")) === "New sale");
    check("kit: the training band is a kit band", await page.evaluate(() => {
      const b = document.querySelector(".band.training-band");
      return !!b && b.querySelector(".lbl").textContent === "TRAINING";
    }));
    await openMenu(page);
    for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(50);
      check(`kit: no sideways scroll at ${vp.width}×${vp.height} on the sale screen (menu open)`, await noHScroll(page));
    }
    check("dates: fmtDate gives 16 Nov 2026 and 16 ноя 2026, fmtDateNum gives 16.11.2026", await page.evaluate(() => {
      const iso = "2026-11-16T09:05:00Z";
      const en = fmtDate(iso); LANG = "ru"; const ru = fmtDate(iso); LANG = "en";
      return en === "16 Nov 2026" && ru === "16 ноя 2026" && fmtDateNum(iso) === "16.11.2026" &&
        fmtDate("2026-11-16T20:30:00Z") === "17 Nov 2026";      // Tashkent is UTC+5
    }));
    check("dates: fmtTime is pinned to Tashkent (20:30Z → 17 Nov 01:30)", await page.evaluate(() =>
      fmtDate("2026-11-16T20:30:00Z") === "17 Nov 2026" && fmtTime("2026-11-16T20:30:00Z") === "01:30"));
    // a redraw while a kit dialog is open (Help) leaves the page behind it inert
    await page.click("#kit-menu [data-part=help]"); await page.waitForSelector(".kit-dlg-wrap");
    await page.evaluate(() => renderAll());
    const behind = await page.evaluate(() => ({ inert: $("#app").inert, hidden: $("#app").getAttribute("aria-hidden"), dlg: document.querySelectorAll(".kit-dlg-wrap").length }));
    check("kit dialog: a redraw while Help is open keeps the page behind it inert", behind.inert === true && behind.hidden === "true" && behind.dlg === 1, behind);
    await page.keyboard.press("Escape"); await page.waitForSelector(".kit-dlg-wrap", { state: "detached" });
    const after = await page.evaluate(() => ({ inert: $("#app").inert, hidden: $("#app").getAttribute("aria-hidden") }));
    check("kit dialog: closed, the page is usable again", after.inert === false && after.hidden !== "true", after);
    await openMenu(page);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("kit: lock closes the menu and takes it out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    check("kit shell: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("kit lock panel", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await page.evaluate(() => document.body.appendChild(Object.assign(document.createElement("div"), { className: "panel-wrap" })));
    await page.evaluate(() => lockDown());
    check("kit: lock removes any detail panel", !(await page.$(".panel-wrap")));
    await ctx.close();
  });
  await run("kit css", async () => {
    const r = require("child_process").spawnSync(process.execPath, [path.join(__dirname, "..", "..", "..", "qa", "kit.cjs")], { encoding: "utf8" });
    check("kit: node qa/kit.cjs passes on the built page", r.status === 0, (r.stderr || r.stdout).trim().split("\n")[0]);
  });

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

  // --------------------------------------------------- client search and use
  await run("client search and use", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    check("client: the CRM session comes with the sign-in: the till asks crm-api for the reference with it and never to unlock", mock.crm.calls.some((c) => c.action === "reference" && !!c.token) && !mock.crm.calls.some((c) => c.action === "unlock"), mock.crm.calls.map((c) => c.action).join());
    await addLine(page, "2000000000031");
    await openClientPanel(page, "Соколова");
    const rows = await page.$$eval("#client-results .cl-row", (ns) => ns.map((n) => n.textContent));
    check("client search: Соколова finds DLD-9001", rows.length === 1 && /Zz Соколова Мария Андреевна/.test(rows[0]) && /DLD-9001/.test(rows[0]), rows.join("|"));
    check("client search: the search went to crm-api with the CRM token",
      mock.crm.calls.some((c) => c.action === "clients" && c.q === "Соколова" && mock.crm.sessions.has(c.token)));
    await page.click("#client-results .cl-row >> nth=0");
    await page.waitForSelector("#client-card .cc-name");
    const card = norm(await page.textContent("#client-card"));
    check("client panel: the display name", /Zz Соколова Мария Андреевна/.test(card), card);
    check("client panel: the owner label", /Zz Rep A\./.test(norm(await page.textContent("#client-card .cc-owner"))), card);
    const href = await page.getAttribute("#client-card a.cc-crm", "href");
    check("client panel: 'View in CRM ↗' links to the CRM card (../crm/#DLD-9001, the CRM's deep link)", /^\.\.\/crm\/#DLD-9001$/.test(href || "") &&
      /View in CRM ↗/.test(await page.textContent("#client-card a.cc-crm")), href);
    check("client panel: purchase count and total from the rollup", /2 purchases/.test(card) && /54 700 000/.test(card), card);
    check("client panel: the last purchase date reads like 14 Nov 2026", card.includes(niceDay(mock.tkDate(2))), card);
    check("client panel: notes as the card shows them", /Looking for a gift for her sister/.test(card) && /Prefers an appointment after 18:00/.test(card), card);
    check("client panel: important dates", /Wedding anniversary/.test(card) && /Child's birthday/.test(card), card);
    const all = await page.evaluate(() => document.body.innerText);
    check("client panel: no ABC class anywhere", !/\bABC\b/.test(all) && !/Class A\b/.test(all), "");
    check("client panel: no lifecycle / segment tag anywhere", !/Champion/.test(all) && !/\bActive\b/.test(all), "");
    check("client panel: + New offered (CRM editor)", await page.isVisible("#new-client"));
    check("client: Use this client is primary, + New client secondary", await page.evaluate(() =>
      document.querySelector("#use-client").classList.contains("primary") && document.querySelector("#new-client").classList.contains("btn") &&
      !document.querySelector("#new-client").classList.contains("primary")));
    const pb = await page.evaluate(() => { const r = document.querySelector("#client-panel .panel").getBoundingClientRect(); return { right: r.right, w: r.width, vw: innerWidth }; });
    check("client: opens as a right panel 560 wide at 1024", Math.abs(pb.right - pb.vw) <= 1 && Math.abs(pb.w - 560) <= 1, JSON.stringify(pb));
    await page.setViewportSize({ width: 560, height: 900 });
    await page.waitForTimeout(50);
    const pn = await page.evaluate(() => { const r = document.querySelector("#client-panel .panel").getBoundingClientRect(); return { w: r.width, vw: innerWidth }; });
    check("client: full width under 600 px", Math.abs(pn.w - pn.vw) <= 1, JSON.stringify(pn));
    await page.setViewportSize({ width: 1024, height: 768 });
    check("client: the scrim sits behind the panel and closes it", await page.evaluate(() => !!document.querySelector("#client-panel .panel-scrim") && !document.querySelector("#client-panel .modal")));
    await shot(page, "client-panel-1024x768");
    await page.click("#use-client");
    await page.waitForSelector("#client-panel", { state: "detached" });
    const slot = norm(await page.textContent("#screen-sale .client-slot"));
    check("client use: the sale shows the client", /Zz Соколова Мария Андреевна/.test(slot) && /DLD-9001/.test(slot), slot);
    check("client use: Walk-in is off", (await page.getAttribute("#walk-in", "aria-pressed")) === "false");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    check("client use: Post enabled with a client and no Walk-in", await postEnabled(page));
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post");
    check("client use: the post carries client_id DLD-9001 and no walk_in", sent && sent.sale.client_id === "DLD-9001" && !sent.sale.walk_in,
      JSON.stringify(sent && sent.sale));
    check("client: only the two APIs are asked", foreign.length === 0, foreign.join(" "));
    check("client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------- purchase opens ticket
  await run("purchase opens ticket", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await openSokolova(page);
    const n = (await page.$$("#client-card .purchase")).length;
    const links = await page.$$("#client-card .purchase.link");
    const plain = await page.$$eval("#client-card .purchase:not(.link)", (ns) => ns.map((x) => x.tagName + ":" + x.querySelectorAll("a,button").length));
    check("purchase: two rows from the card's transactions", n === 2, String(n));
    check("purchase: the row with a ticket line is a link", links.length === 1);
    check("purchase: the row without one is not a link", plain.length === 1 && /^(LI|DIV):0$/.test(plain[0]), plain.join(","));
    await links[0].click();
    await page.waitForSelector("#screen-ticket");
    check("purchase: opens #/ticket/<id> of D-000002", /#\/ticket\/30000000-0000-4000-8000-000000000004$/.test(page.url()) &&
      /D-000002/.test(await page.textContent("#screen-ticket")), page.url());
    check("purchase: looked up with ticket_by_line", mock.state.calls.some((c) => c.action === "ticket_by_line" && c.line_id === "20000000-0000-4000-8000-000000000202"));
    check("purchase: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ lock hides client data (Codex finding, PR #5)
  await run("lock hides client data", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true, clock: true });
    await addLine(page, "2000000000031");
    await openClientPanel(page);
    await page.click("#new-client");
    await page.waitForSelector("#addwrap #add-name");
    await page.fill("#add-name", "Zz Locktest");
    await page.clock.fastForward("15:30");
    await handedOver(page);
    check("lock: the add-client form is gone", !(await page.$("#addwrap")));
    check("lock: the client panel is gone", !(await page.$("#client-panel .panel")) && !(await page.$("#client-panel")));
    check("lock: no typed client name left on the page", !/Zz Locktest/.test(await page.content()));
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- lock vs. pending client lookups (fix round 1)
  await run("lock vs pending lookups", async () => {
    const gateOver = async (page) => (await gates(page)).join() === "registry";
    // (a) lock inside the 300 ms debounce window
    let t = await setup(browser, { width: 1024, height: 768 });
    await addLine(t.page, "2000000000031");
    await openClientPanel(t.page);
    await t.page.fill("#client-q", "Соколова");
    await t.page.evaluate(() => lockDown());
    await t.page.waitForTimeout(1000);
    check("lock: a typed search does not bring the client panel back", !(await t.page.$("#client-panel")) && await gateOver(t.page));
    await t.ctx.close();
    // (b) lock while a client lookup is in flight
    t = await setup(browser, { width: 1024, height: 768 });
    await addLine(t.page, "2000000000031");
    await openClientPanel(t.page);
    await t.page.evaluate(() => { const orig = call; call = async (...a) => { await new Promise((r) => setTimeout(r, 500)); return orig(...a); }; });
    await t.page.fill("#client-q", "Соколова");
    await t.page.waitForTimeout(350);
    await t.page.evaluate(() => lockDown());
    await t.page.waitForTimeout(1200);
    check("lock: an answer arriving after the lock draws no client panel", !(await t.page.$("#client-panel")) && await gateOver(t.page));
    await t.ctx.close();
  });

  // ------------------------------------------------------------ add client
  // Wave 4.2b: the CRM's form fills a new client that is HELD with the sale; nothing reaches the CRM until the post.
  await run("add client", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await openClientPanel(page);
    await page.click("#new-client");
    await page.waitForSelector("#addwrap #add-name");
    check("add client: the CRM add-client form opens", /Add a client/.test(await page.textContent("#addwrap")));
    const owners = await page.$$eval("#add-owner option", (os) => os.map((o) => o.value));
    check("add client: the owner choice lists the CRM reps", owners.includes("Zz Rep A.") && owners.includes("Shared (store)") && !owners.includes("Zz Former 1"), owners.join(","));
    check("add client: the form says the client is saved only when the sale is posted", norm(await page.textContent("#add-when")) === "Saved in the CRM only when the sale is posted. Nothing is saved before that." &&
      norm(await page.textContent("#addwrap form button[type=submit]")) === "Use for this sale");
    const n0 = mock.crm.clients.length;
    await page.fill("#add-name", "Zz Новикова Елена Петровна");
    await page.fill("#add-phone", "+998 90 321 00 77");
    await page.click("#addwrap form button[type=submit]");
    await page.waitForSelector("#addwrap", { state: "detached" });
    await page.waitForSelector("#client-panel", { state: "detached" });
    const slot = norm(await page.textContent("#screen-sale .client-slot"));
    check("add client: the new client is on the sale, marked new, with when it is saved", /Zz Новикова Елена Петровна · new/.test(slot) && /Saved in the CRM when the sale is posted\./.test(slot), slot);
    check("add client: nothing was sent to the CRM: no client_add, no record", !mock.crm.calls.some((c) => c.action === "client_add") && mock.crm.clients.length === n0);
    check("add client: the sale holds the form", await page.evaluate(() => S.sale.new_client && S.sale.new_client.name === "Zz Новикова Елена Петровна" && S.sale.new_client.phone === "+998 90 321 00 77" && !S.sale.client_id && !S.sale.walk_in));
    // Edit opens the form again, filled in
    await page.click("#edit-new-client");
    await page.waitForSelector("#addwrap #add-name");
    check("add client: Edit opens the form with what was typed", (await valOf(page, "#add-name")) === "Zz Новикова Елена Петровна" && (await valOf(page, "#add-phone")) === "+998 90 321 00 77");
    await page.fill("#add-name", "Zz Новикова Елена");
    await page.click("#addwrap form button[type=submit]");
    await page.waitForSelector("#addwrap", { state: "detached" });
    check("add client: the change is held", /Zz Новикова Елена · new/.test(norm(await page.textContent("#screen-sale .client-slot"))));
    // Walk-in drops it; walking away leaves nothing behind
    await page.click("#walk-in");
    check("add client: Walk-in replaces the new client", await page.evaluate(() => S.sale.walk_in && !S.sale.new_client));
    check("add client: still nothing in the CRM", !mock.crm.calls.some((c) => c.action === "client_add") && mock.crm.clients.length === n0);
    // a sales-api from before 4.2b (no crm_edit in its rights) would drop the held client: the form is not offered then
    await page.evaluate(() => { delete S.rights.crm_edit; });
    await openClientPanel(page);
    check("add client: with the service before 4.2b, no + New client", !(await page.$("#new-client")));
    await page.click("#client-close");
    check("add client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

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
  await run("new client on post", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" });
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Юсупова Камола", "+998 90 444 55 66");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    check("new client: Review is offered with a new client", await postEnabled(page));
    check("new client: the payment screen names the new client", /Zz Юсупова Камола · New client/.test(norm(await page.textContent("#screen-pay .ps-block"))));
    await toReview(page);
    check("new client: the review names the client, the phone, and says the record is made on Post",
      norm(await page.textContent("#review-client dd")) === "Zz Юсупова Камола · New client" && norm(await page.textContent("#review-client-phone dd")) === "+998 90 444 55 66" &&
      norm(await page.textContent("#review-new-client")) === "New client, saved in the CRM when you press Post sale.", norm(await page.textContent("#screen-review")));
    check("new client: still nothing in the CRM before Post", mock.crm.made.length === 0 && !mock.crm.calls.some((c) => c.action === "client_add"));
    mock.state.calls.length = 0;
    // a copy of the sale set aside for a trip that never came back (View in CRM, a sign-in): the post drops it
    await page.evaluate(() => sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, sale: S.sale, lastPct: null })));
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    check("new client: a posted sale leaves no copy in the tab for a reload to bring back", await page.evaluate(() => sessionStorage.getItem("sales_kept_sale") === null));
    const sent = mock.state.calls.find((c) => c.action === "post");
    check("new client: the post carries the form, not a client or Walk-in", sent && sent.sale.new_client && sent.sale.new_client.name === "Zz Юсупова Камола" &&
      sent.sale.new_client.phone === "+998 90 444 55 66" && !sent.sale.client_id && !sent.sale.walk_in && !("dobText" in sent.sale.new_client), JSON.stringify(sent && sent.sale));
    check("new client: the post made one record, PRS-9001, the sale's client", mock.crm.made.length === 1 && mock.crm.made[0].client_id === "PRS-9001" &&
      mock.state.tickets[mock.state.tickets.length - 1].ticket.client_id === "PRS-9001");
    check("new client: the page never called the CRM's client_add", !mock.crm.calls.some((c) => c.action === "client_add"));
    check("new client: the toast names the new record", /New client PRS-9001 saved in the CRM\./.test(await page.textContent("#toast")));
    check("new client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // already on file: nothing posted; the seller uses the record on file, then posts
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" }));
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Соколова Мария Андреевна");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#on-file");
    const of = norm(await page.textContent("#on-file"));
    check("on file: the post is refused and says so plainly, nothing posted", /This client may already be in the CRM\. Nothing was posted\./.test(of) &&
      !mock.state.tickets.some((x) => x.ticket.source === "delardi" && x.ticket.ticket_no === "D-000003") && mock.crm.made.length === 0, of);
    check("on file: the record found is offered for this sale", /Use DLD-9001 for this sale/.test(of) && !!(await page.$("#on-file-other")));
    await page.click("#on-file .on-file-use");
    await page.waitForSelector("#on-file", { state: "detached" });
    await page.waitForFunction(() => S.sale.client_id === "DLD-9001" && S.sale.client_name);
    check("on file: the record on file is now the sale's client, the new one dropped", await page.evaluate(() => !S.sale.new_client && !S.sale.walk_in));
    mock.state.calls.length = 0;
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    const s2 = mock.state.calls.find((c) => c.action === "post");
    check("on file: posted with DLD-9001 and no new client", s2 && s2.sale.client_id === "DLD-9001" && !s2.sale.new_client && mock.crm.made.length === 0, JSON.stringify(s2 && s2.sale));
    await ctx.close();

    // "It is a different person": the CRM's own choice, then Post again makes the record
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" }));
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Соколова Мария Андреевна");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#on-file");
    await page.click("#on-file-other");
    await page.waitForSelector("#on-file", { state: "detached" });
    mock.state.calls.length = 0;
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    const s3 = mock.state.calls.find((c) => c.action === "post");
    check("different person: the post says force, a new record is made", s3 && s3.sale.new_client.force === true && mock.crm.made.length === 1, JSON.stringify(s3 && s3.sale));
    check("different person: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // training: no record, the ticket is a Walk-in that keeps the name
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }));
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Training Person");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    check("training: the review says the new client is not saved", norm(await page.textContent("#review-new-client")) === "Training: the new client is not saved in the CRM. The test ticket keeps the name only.");
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    const tk = mock.state.tickets[mock.state.tickets.length - 1].ticket;
    check("training: no CRM record, a Walk-in ticket with the name", mock.crm.made.length === 0 && tk.walk_in && !tk.client_id && tk.client_raw === "Zz Training Person");
    await page.goto(PAGE_URL + "#/ticket/" + tk.ticket_id);
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("training: the ticket shows Walk-in with the name", /Walk-in · Zz Training Person/.test(norm(await page.textContent("#screen-ticket .tk-meta"))));
    check("training: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a suspended sale keeps the new client's form
  await run("suspended sale keeps the new client", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" });
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await holdNew(page, "Zz Ахмедова Дилноза", "+998 93 111 22 33");
    await page.click("#suspend");
    await page.waitForFunction(() => /Suspended \(1\)/.test(document.querySelector("#suspended")?.textContent));
    const d = mock.state.drafts[0];
    check("suspend: the form went with the suspended sale, no record made", d.new_client && d.new_client.name === "Zz Ахмедова Дилноза" && d.new_client.phone === "+998 93 111 22 33" && mock.crm.made.length === 0, JSON.stringify(d));
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    check("suspend: the list says New client and the name", /Client: New client: Zz Ахмедова Дилноза/.test(norm(await page.textContent("#drafts .draft"))));
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id !== null);
    check("resume: the new client is back on the sale", /Zz Ахмедова Дилноза · new/.test(norm(await page.textContent("#screen-sale .client-slot"))) &&
      await page.evaluate(() => S.sale.new_client.phone === "+998 93 111 22 33"));
    await toPay(page, { seller: null, walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("resume: posting it makes the record and deletes that suspended sale", mock.crm.made.length === 1 && mock.crm.made[0].form.name === "Zz Ахмедова Дилноза" && mock.state.drafts.length === 0);
    check("suspend new client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a resumed sale holding a new client, on the till of someone without the Clients edit right (wave 4.2b): the form is
  // not brought back, a plain line says a new client is held, suspending again keeps it, and Post waits for someone who can
  for (const who of ["poster", "nocrm"]) {
    await run(`held new client without the edit right (${who})`, async () => {
      const N = who + ": ";
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: who, mode: "live" });
      await page.waitForSelector("#screen-sale");
      const form = { name: "Zz Held Person", phone: "+998 90 000 11 22" };
      mock.state.drafts.push({ draft_id: 31, mode: "live", created_by: "Zz Rep A.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: false,
        seller: "Zz Rep A.", new_client: Object.assign({}, form),
        lines: [{ piece_id: mock.state.pieces.find((x) => x.serial === "ZZ.00.30001").piece_id, price_uzs: 31500000, discount_pct: 0, net_uzs: null, seller: null }] });
      await page.click("#suspended");
      await page.waitForSelector("#drafts .draft");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 31);
      await page.waitForSelector("#held-new-client");
      const slot = norm(await page.textContent("#screen-sale .client-slot"));
      check(N + "the form is not on the sale, the held line says so", await page.evaluate(() => !S.sale.new_client && !!S.sale.held_new) &&
        /saved when the sale is posted by someone who can add clients/i.test(slot) && !(await page.$("#edit-new-client")), slot);
      check(N + "the name shows only with the Clients view right", who === "poster" ? /Zz Held Person/.test(slot) : !/Zz Held Person/.test(slot), slot);
      // Payment: Review waits, with a plain sentence
      await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
      await addPay(page, "cash", "31 500 000");
      const why = norm(await page.textContent("#why"));
      check(N + "Review waits for someone who can add clients", (await page.$eval("#to-review", (b) => b.disabled)) &&
        why === "Only someone who can add clients can post this sale with its new client. You can suspend it for them.", why);
      await page.click("#back");
      await page.waitForSelector("#screen-sale");
      // suspend again: no new_client key is sent, the database (mock) keeps the form
      await page.click("#suspend");
      await page.waitForFunction(() => S.sale.draft_id === null);
      const sus = mock.state.calls.filter((c) => c.action === "suspend").pop();
      check(N + "suspend again: sent without new_client, the form is kept", sus && sus.sale.draft_id === 31 && !("new_client" in sus.sale) &&
        !sus.sale.walk_in && !sus.sale.client_id && mock.state.drafts.find((d) => d.draft_id === 31).new_client.name === "Zz Held Person", JSON.stringify(sus && sus.sale));
      // Walk-in instead: the held client goes (the person chose so)
      await page.click("#suspended");
      await page.waitForSelector("#drafts .draft");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 31);
      await page.click("#walk-in");
      check(N + "Walk-in replaces the held line", await page.evaluate(() => !S.sale.held_new) && !(await page.$("#held-new-client")));
      await page.click("#suspend");
      await page.waitForFunction(() => S.sale.draft_id === null);
      check(N + "suspended as Walk-in: the held form is cleared", mock.state.drafts.find((d) => d.draft_id === 31).new_client === null);
      // Walk-in on, then off again: the held client was taken off, so suspending sends new_client: null and clears it
      mock.state.drafts.find((d) => d.draft_id === 31).new_client = Object.assign({}, form);
      mock.state.drafts.find((d) => d.draft_id === 31).walk_in = false;
      await page.click("#suspended");
      await page.waitForSelector("#drafts .draft");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 31);
      await page.waitForSelector("#held-new-client");
      await page.click("#walk-in");
      await page.click("#walk-in");
      check(N + "Walk-in off again: no client and nothing held", await page.evaluate(() => !S.sale.walk_in && !S.sale.held_new && !S.sale.new_client));
      await page.click("#suspend");
      await page.waitForFunction(() => S.sale.draft_id === null);
      const sus2 = mock.state.calls.filter((c) => c.action === "suspend").pop();
      check(N + "taken off: sent new_client null, the stored form is cleared", sus2 && sus2.sale.new_client === null &&
        mock.state.drafts.find((d) => d.draft_id === 31).new_client === null, JSON.stringify(mock.state.drafts.find((d) => d.draft_id === 31)));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  // the same in Russian: the held line
  await run("held new client line in Russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "poster", mode: "live" });
    await page.waitForSelector("#screen-sale");
    await chooseLang(page, "ru");
    mock.state.drafts.push({ draft_id: 32, mode: "live", created_by: "Zz Rep A.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: false,
      seller: null, new_client: { name: "Zz Held Person" },
      lines: [{ piece_id: mock.state.pieces.find((x) => x.serial === "ZZ.00.30001").piece_id, price_uzs: 31500000, discount_pct: 0, net_uzs: null, seller: null }] });
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 32);
    const line = norm(await page.textContent("#held-new-client"));
    check("ru: the held line", line === "В продаже новый клиент: Zz Held Person. Он сохранится, когда продажу проведёт сотрудник, который может добавлять клиентов.", line);
    check("ru: no sideways scroll", await noHScroll(page));
    check("ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // with the edit right, a resumed sale suspended again without change still sends its form (and keeps it)
  await run("held new client with the edit right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    mock.state.drafts.push({ draft_id: 33, mode: "live", created_by: "Zz Rep A.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: false,
      seller: null, new_client: { name: "Zz Held Person" },
      lines: [{ piece_id: mock.state.pieces.find((x) => x.serial === "ZZ.00.30001").piece_id, price_uzs: 31500000, discount_pct: 0, net_uzs: null, seller: null }] });
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 33);
    check("edit right: the form is back, no held line", await page.evaluate(() => S.sale.new_client && S.sale.new_client.name === "Zz Held Person" && !S.sale.held_new) && !(await page.$("#held-new-client")));
    await page.click("#suspend");
    await page.waitForFunction(() => S.sale.draft_id === null);
    const sus = mock.state.calls.filter((c) => c.action === "suspend").pop();
    check("edit right: the form is sent again", sus && sus.sale.new_client && sus.sale.new_client.name === "Zz Held Person", JSON.stringify(sus && sus.sale));
    check("edit right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------------- no crm access
  await run("no crm access", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    await login(page, "nocrm");
    await page.waitForSelector("#screen-sale");
    const slot = norm(await page.textContent("#screen-sale .client-slot"));
    check("no crm access: the line is shown", /No CRM access — Walk-in only/.test(slot), slot);
    check("no crm access: only Walk-in is offered", !!(await page.$("#walk-in")) && !(await page.$("#find-client")) && !(await page.$("#new-client")));
    await addLine(page, "2000000000031");
    await toPay(page);
    const pay = norm(await page.textContent("#screen-pay .client-slot"));
    check("no crm access: the payment screen says so too", /No CRM access — Walk-in only/.test(pay) && !(await page.$("#find-client")), pay);
    check("no crm access: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------ an answer that comes while a question is open (6.2, GPT review P1)
  // What a finger at this place meets, also when a tap would go through it (inert): the part really on top.
  const topAt = (page, sel) => page.evaluate((sel) => {
    const b = document.querySelector(sel); if (!b) return "not there";
    const r = b.getBoundingClientRect(), was = [...document.querySelectorAll("[inert]")];
    was.forEach((n) => { n.inert = false; });
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    was.forEach((n) => { n.inert = true; });
    return at === b || b.contains(at) ? "itself" : at ? at.id || at.className || at.tagName : "nothing";
  }, sel);
  // The layers that can be used at this moment: over the page and not inert.
  const usable = (page) => page.evaluate(() => [...document.querySelectorAll("body > .modal-wrap, body > .kit-dlg-wrap, body > .panel-wrap, body > #addwrap")].filter((n) => !n.inert).map((n) => n.id || n.className).join());
  // The next answers of this action wait for release().
  const holdAction = async (page, action) => {
    const held = []; let on = true;
    await page.route(API, async (r) => {
      let b = {}; try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* not JSON */ }
      if (!on || b.action !== action) return r.fallback();
      await new Promise((go) => held.push(go));
      return r.fallback();
    });
    return { held, release: async () => { on = false; held.splice(0).forEach((go) => go()); await page.waitForTimeout(150); }, again: () => { on = true; } };
  };
  const helpByTouch = async (page) => { await page.tap(".kit-burger"); await page.waitForSelector("#kit-menu"); await page.tap('[data-kit-key="help"]'); await page.waitForSelector(".kit-dlg"); };
  for (const vp of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    const L = "late list " + vp.width + ": ";
    await run("late list " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      mock.state.drafts.push(draftOf(20, "ZZ.00.40001"));
      await page.evaluate(() => loadDrafts());
      const cancels = () => mock.state.calls.filter((c) => c.action === "cancel_draft").length;
      const listed = () => page.$$eval("#drafts .draft", (ns) => ns.map((n) => n.getAttribute("data-draft")).join());
      const hold = await holdAction(page, "drafts");
      await page.tap("#suspended");
      await page.waitForSelector("#drafts [data-draft='20']");                       // the list of the time before
      mock.state.drafts.push(draftOf(21, "ZZ.00.20001"));                              // meanwhile on another iPad
      await page.tap("#drafts [data-draft='20'] .draft-cancel");
      await page.waitForSelector(CF); await page.waitForTimeout(350);
      await hold.release();
      check(L + "the fresh list comes: the question stays on top, its button is what a finger meets", (await topAt(page, CF + " [data-kit-ok]")) === "itself" && (await topAt(page, CF + " [data-kit-cancel]")) === "itself", await topAt(page, CF + " [data-kit-ok]"));
      check(L + "the list is not drawn again under the question", (await listed()) === "20", await listed());
      check(L + "one usable layer, the question", (await usable(page)) === "kit-dlg-wrap", await usable(page));
      // tap where the list is seen beside the question: its ground closes the question as Cancel, nothing is sent
      const p = await page.evaluate(() => { const m = document.querySelector("#drafts-panel .modal").getBoundingClientRect(), d = document.querySelector(".kit-dlg").getBoundingClientRect();
        const y = Math.max(m.top + 20, 4); return d.top > y + 4 ? { x: m.left + m.width / 2, y } : { x: (m.left + d.left) / 2, y: m.top + m.height / 2 }; });
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForSelector(CF, { state: "detached" });
      await page.waitForFunction(() => document.querySelectorAll("#drafts .draft").length === 2);
      check(L + "a tap where the list was sends nothing; the question gone, the fresh list is drawn", cancels() === 0 && mock.state.drafts.length === 2 && (await listed()) === "21,20", [cancels(), await listed()].join(" / "));
      check(L + "one usable layer, the list", (await usable(page)) === "drafts-panel", await usable(page));
      await page.tap("#drafts [data-draft='20'] .draft-cancel");
      await page.waitForSelector(CF); await page.waitForTimeout(350); await page.tap(CF + " [data-kit-ok]");
      await page.waitForFunction(() => document.querySelectorAll("#drafts .draft").length === 1);
      check(L + "Cancel it works after that: that sale only", cancels() === 1 && mock.state.drafts.map((d) => d.draft_id).join() === "21", mock.state.drafts.map((d) => d.draft_id).join());
      await page.tap("#drafts [data-draft='21'] .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 21);
      check(L + "and Resume", !!(await page.waitForSelector("#lines .line").catch(() => null)) && !(await page.$("#drafts-panel")) && (await page.$$("#lines .line")).length === 1);
      // closed by the person: no answer brings it back, neither the list's own nor the one after a cancelled sale
      mock.state.drafts.push(draftOf(22, "ZZ.00.20002"));
      await page.evaluate(() => loadDrafts());
      hold.again();
      await page.tap("#suspended"); await page.waitForSelector("#drafts [data-draft='22']");
      await page.tap("#drafts-panel-close");
      await hold.release();
      check(L + "closed before its answer: not opened again", !(await page.$("#drafts-panel")));
      await page.tap("#suspended"); await page.waitForSelector("#drafts [data-draft='22']"); await page.waitForTimeout(100);
      hold.again();
      await page.tap("#drafts [data-draft='22'] .draft-cancel");
      await page.waitForSelector(CF); await page.waitForTimeout(350); await page.tap(CF + " [data-kit-ok]");
      await page.waitForSelector(CF, { state: "detached" });
      await page.tap("#drafts-panel-close");
      await hold.release();
      check(L + "closed while a sale is being cancelled: not opened again", !(await page.$("#drafts-panel")) && !mock.state.drafts.some((d) => d.draft_id === 22));
      check(L + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  await run("late boxes", async () => {
    // the till's other boxes that an answer opens, coming while Help is open: Help stays the one usable layer, then the box
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
    await addLine(page, "2000000000031");
    const late = async (name, id, press, open) => {
      await helpByTouch(page);
      await page.evaluate(open); await page.waitForSelector("#" + id, { state: "attached" }); await page.waitForTimeout(50);
      check("late box, " + name + ": Help stays on top and is the one usable layer", (await topAt(page, ".kit-dlg .btn")) === "itself" && (await usable(page)) === "kit-dlg-wrap", await usable(page));
      await page.tap(".kit-dlg .btn"); await page.waitForSelector(".kit-dlg", { state: "detached" });
      check("late box, " + name + ": Help closed, the box is the one usable layer", (await usable(page)) === id && (await topAt(page, press)) === "itself", await usable(page));
      await page.tap(press); await page.waitForSelector("#" + id, { state: "detached" });
    };
    await page.evaluate(() => { S.sale.new_client = { name: "Zz Late Person" }; });
    await late("Already on file", "on-file", "#on-file-other", () => { openOnFile(["DLD-9001"]); });
    await late("Close the case", "close-case", "#close-case .modal-foot .btn:not(.primary)", () => {
      const c = { id: "zz-case", sale: S.sale, total: 1, mode: S.mode, at: new Date().toISOString() }; S.cases = [c]; closeCase(c); });
    check("late box: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------ suspend: up to five (wave 4.2b)
  await run("suspend: up to five", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("suspend: 'Suspended (0)' at first", /Suspended \(0\)/.test(await page.textContent("#suspended")));
    const suspendOne = async (code, n) => {
      await addLine(page, code);
      await page.click("#suspend");
      await page.waitForFunction((n) => new RegExp("Suspended \\(" + n + "\\)").test(document.querySelector("#suspended")?.textContent), n);
    };
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => /Suspended \(1\)/.test(document.querySelector("#suspended")?.textContent));
    check("suspend: the screen is cleared", (await page.$$("#lines .line")).length === 0 && (await valOf(page, "#seller")) === "");
    const sus = mock.state.calls.find((c) => c.action === "suspend");
    check("suspend: sent the lines and the seller", sus && sus.sale.lines.length === 1 && sus.sale.seller === "Zz Rep A." && !sus.sale.payments, JSON.stringify(sus && sus.sale));
    await suspendOne("ZZ.00.20001", 2);
    await suspendOne("ZZ.00.20002", 3);
    // a suspended sale made on another iPad, by someone else, is listed too
    mock.state.drafts.push({ draft_id: 20, mode: "training", created_by: "Zz Rep B.", created_at: "2026-11-15T09:05:00Z", client_id: "DLD-9002", walk_in: false,
      seller: "Zz Rep B.", new_client: null, lines: [{ piece_id: mock.state.pieces.find((p) => p.serial === "ZZ.00.40001").piece_id, price_uzs: 245000000, discount_pct: 10, net_uzs: null, seller: null }] });
    // a post goes through beside four suspended sales (no longer blocked)
    await addLine(page, "ZZ.00.80001");
    await toPay(page);
    await addPay(page, "cash", "99 000 000");
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("post: a sale posts beside four suspended ones; they all stay", mock.state.drafts.length === 4);
    await page.click("#new-sale");
    await page.waitForSelector("#screen-sale");
    await suspendOne("ZZ.00.80001", 5);      // the count read again after a suspend includes the other iPad's
    // the list: who, when, pieces, total, client
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    const rows = await page.$$eval("#drafts .draft", (ns) => ns.map((n) => n.innerText.replace(/\s+/g, " ")));
    check("list: all five, newest first", rows.length === 5, rows.join(" | "));
    const other = rows.find((r) => /#20/.test(r)) || "";
    check("list: another iPad's sale shows who suspended it and when", /Suspended by Zz Rep B\., 15 Nov 2026 14:05/.test(other), other);
    check("list: its client by name (Clients right), its pieces and its total", /Client: Zz Соколов Игорь Петрович · DLD-9002/.test(other) && /1 piece/.test(other) && /Total 220 500 000 so'm/.test(other), other);
    const first = rows.find((r) => /#8\b/.test(r)) || "";
    check("list: a Walk-in-less sale says no client yet, its seller", /Client: no client yet/.test(first) && /Seller: Zz Rep A\./.test(first), first);
    check("list: every row offers Resume and Cancel", (await page.$$("#drafts .draft-resume")).length === 5 && (await page.$$("#drafts .draft-cancel")).length === 5);
    check("list: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
    await page.click("#drafts-panel-close");
    // the sixth is refused: the list opens with the reason, the sale on screen is kept
    await addLine(page, "2000000000079");
    await page.click("#suspend");
    await page.waitForSelector("#drafts-note");
    check("sixth: refused, the list says why", norm(await page.textContent("#drafts-note")) === "Five sales are already suspended. Resume or cancel one of them first." &&
      (await page.$$("#drafts .draft")).length === 5 && mock.state.drafts.length === 5);
    await page.click("#drafts-panel-close");
    check("sixth: the sale on screen is kept", (await page.$$("#lines .line")).length === 1);
    // cancel asks first (the kit's confirm)
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts [data-draft='20'] .draft-cancel");
    const ci = await cfInfo(page);
    check("cancel: the kit's confirm, same words, the verb on a danger button, Cancel focused, no list", ci.n === 1 && ci.title === "Cancel suspended sale #20?" &&
      ci.text.includes("Its pieces are released and nothing of it is kept.") && ci.ok === "Cancel the suspended sale" && ci.danger && ci.cancel === "Cancel" && ci.focus && ci.rows.length === 0, JSON.stringify(ci));
    await no(page);
    check("cancel: saying no keeps it", !mock.state.calls.some((c) => c.action === "cancel_draft") && mock.state.drafts.length === 5);
    await page.click("#drafts [data-draft='20'] .draft-cancel");
    await yes(page);
    await page.waitForFunction(() => /Suspended \(4\)/.test(document.querySelector("#suspended")?.textContent));
    check("cancel: confirmed → only that one goes", mock.state.drafts.length === 4 && !mock.state.drafts.some((d) => d.draft_id === 20));
    // Resume from the list while another sale is on screen asks first
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts [data-draft='9'] .draft-resume");
    const ri = await cfInfo(page);
    check("resume: asks on the kit's confirm, same words, Resume on a primary button, Cancel focused", ri.n === 1 && ri.title === "Resume suspended sale #9?" &&
      ri.text.includes("The sale on screen will be cleared.") && ri.ok === "Resume" && ri.primary && !ri.danger && ri.focus && ri.rows.length === 0, JSON.stringify(ri));
    await no(page);
    check("resume: Cancel keeps the sale on screen", /ZZ\.00\.70001/.test(await lineText(page, 1, ".l-serial")) && await page.evaluate(() => S.sale.draft_id === null));
    await page.click("#drafts [data-draft='9'] .draft-resume");
    await yes(page);
    await page.waitForFunction(() => S.sale.draft_id === 9);
    check("resume: that sale is back, with its draft_id", /ZZ\.00\.20001/.test(await lineText(page, 1, ".l-serial")));
    await toPay(page);
    await addPay(page, "cash", "18 400 000");
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post");
    check("resume: the post carries draft_id 9; only that one goes", sent && sent.sale.draft_id === 9 && mock.state.drafts.length === 3 && !mock.state.drafts.some((d) => d.draft_id === 9), JSON.stringify(sent && sent.sale));
    // a piece of a suspended sale cannot go on another sale
    await page.click("#new-sale");
    await page.fill("#q", "ZZ.00.30001");
    await page.waitForSelector("#sugg .sg");
    check("held: a piece of a suspended sale shows which one, and cannot be added", /in suspended sale #8/.test(await page.textContent("#sugg")) && !(await page.$("#sugg button.sg")));
    check("suspend: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ tickets list
  await run("tickets list", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await page.click("a.kit-tab[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    const nos = () => page.$$eval("#screen-tickets tr.tk-row .tk-no", (ns) => ns.map((n) => n.textContent.trim()));
    let list = await nos();
    check("tickets: the last 30 days by default (no T-, not the 45-day-old one)", list.length === 4 && !list.includes("C-103900") && !list.some((x) => /^T-/.test(x)), list.join(","));
    check("tickets: the From box says 30 days back", (await valOf(page, "#tk-from")) === mock.tkDate(29) && (await valOf(page, "#tk-to")) === mock.tkDate(0),
      await valOf(page, "#tk-from"));
    const sum = norm(await page.textContent("#tk-sum"));
    check("tickets: the count and total line", /4 tickets/.test(sum) && /69 500 000/.test(sum), sum);
    const refund = norm(await page.textContent("#screen-tickets tr.tk-row:has(.tk-no:text-is('C-104230')) .tk-net"));
    check("tickets: a refund shows negative", refund === "-9 800 000", refund);
    check("tickets: table with card header and tags", await page.evaluate(() => {
      const t = document.querySelector("#screen-tickets table.tbl");
      const th = t && t.querySelector("thead th");
      const sold = t && t.querySelector("tr.tk-row .tag.act");
      return !!th && getComputedStyle(th).backgroundColor === "rgb(238, 241, 247)" && !!sold && /posted/i.test(sold.textContent);
    }));
    const d0 = norm(await page.textContent("#screen-tickets tr.tk-row >> nth=0 >> .tk-date"));
    check("tickets: dates read like 15 Nov 2026 14:05", /^\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d\d:\d\d$/.test(d0) && !/\d\.\d\d\.\d{4}/.test(d0), d0);
    const dC = norm(await page.textContent("#screen-tickets tr.tk-row:has-text('C-104233') .tk-date"));
    check("tickets: Colibri tickets show the date only (Colibri keeps no time)", /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(dC), dC);
    check("tickets: count line reads 'N tickets · net … so'm'", /^4 tickets · net 69 500 000 so'm$/.test(sum), sum);
    await page.evaluate(() => { LANG = "ru"; renderTkList(); LANG = "en"; });
    const sumRu = norm(await page.textContent("#tk-sum"));
    await page.evaluate(() => renderTkList());
    check("tickets: count line in Russian is pluralised", /^4 чека · нетто 69 500 000 сум$/.test(sumRu), sumRu);
    check("tickets: test sales offered only while training", (await page.$$eval("#tk-source option", (os) => os.map((o) => o.value))).includes("training"));
    await shot(page, "tickets-1024x768");
    await page.selectOption("#tk-source", "delardi");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 2);
    list = await nos();
    check("tickets: source 'ours' shows only D-/T-", list.length === 2 && list.every((x) => /^[DT]-/.test(x)), list.join(","));
    await page.selectOption("#tk-source", "");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 4);
    check("tickets: with the CRM right the search hint names the client", /client/i.test(await page.getAttribute("#tk-q", "placeholder")));
    await page.fill("#tk-q", "ZZ.00.11001");
    await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 1);
    list = await nos();
    check("tickets: search by serial finds the Colibri ticket", list.length === 1 && list[0] === "C-104233", list.join(","));
    await page.fill("#tk-q", "");
    await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#screen-tickets tr.tk-row").length === 4);
    await page.click("#screen-tickets tr.tk-row:has(.tk-no:text-is('C-104230'))");
    await page.waitForSelector("#screen-ticket .tl-row");
    const det = norm(await page.textContent("#screen-ticket"));
    check("ticket detail: the refund line shows negative", /-9 800 000/.test(norm(await page.textContent("#screen-ticket .tl-row .tl-net"))), det);
    check("ticket detail: Colibri is read-only (no Void, no Receipt)", !(await page.$("#void")) && !(await page.$("#show-receipt")) && /read-only/i.test(det), det);
    await page.goBack();
    await page.waitForSelector("#screen-tickets tr.tk-row");
    check("tickets: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------------- void
  await run("void", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000003" });
    await page.waitForSelector("#screen-ticket .tl-row");
    check("void: our posted ticket offers Receipt and Void", !!(await page.$("#show-receipt")) && !!(await page.$("#void")));
    await page.click("#show-receipt");
    await page.waitForSelector("#screen-ticket .receipt");
    check("void: the receipt shows", /D-000001/.test(await page.textContent("#screen-ticket .receipt")));
    await page.click("#void");
    await page.waitForSelector("#void-reason");
    mock.state.calls.length = 0;
    await page.click("#void-go");
    await page.waitForSelector("#void-form .form-err");
    check("void: no reason → blocked, nothing sent", !mock.state.calls.some((c) => c.action === "void") && !(await page.$(CF)));
    await page.fill("#void-reason", "The client changed her mind at the counter.");
    await page.click("#void-go");
    const vi = await cfInfo(page);
    await shot(page, "void-confirm-1024x768");
    check("void: the kit's confirm, same words, Void this sale on a danger button, Cancel focused", vi.n === 1 && vi.title === "Void D-000001?" &&
      vi.text.includes("Its pieces go back in stock and the client's purchase is taken off the CRM record.") && vi.text.includes("Reason: The client changed her mind at the counter.") &&
      vi.ok === "Void this sale" && vi.danger && vi.cancel === "Cancel" && vi.focus, JSON.stringify(vi));
    check("void: the list of changes: the ticket, its total, the pieces back in stock", rowsAre(vi, [["Ticket", "", "D-000001"], ["Total", "", "24 600 000 so'm"], ["Back in stock", "", "1 piece"]]), JSON.stringify(vi.rows));
    await no(page);
    check("void: Cancel sends nothing and the ticket stays posted", !mock.state.calls.some((c) => c.action === "void") && !!(await page.$("#void-go")) && !(await page.$("#era-reminder")));
    // lock while the confirm is open: it goes as Cancel, nothing is sent
    await page.click("#void-go");
    await page.waitForSelector(CF);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await page.waitForTimeout(400);
    check("void: lock while the confirm is open closes it as Cancel, nothing is sent", !(await page.$(CF)) && !mock.state.calls.some((c) => c.action === "void"));
    await login(page);
    await page.waitForSelector("#screen-ticket .tl-row");
    await page.click("#void");
    await page.fill("#void-reason", "The client changed her mind at the counter.");
    await page.click("#void-go");
    // a double tap on the button that opened it does not confirm
    await page.waitForSelector(CF);
    await page.click(CF + " [data-kit-ok]");
    check("void: the confirming button does nothing in its first moments", !!(await page.$(CF)) && !mock.state.calls.some((c) => c.action === "void"));
    await yes(page);
    await page.waitForSelector("#era-reminder");
    const det = norm(await page.textContent("#screen-ticket"));
    check("void: status VOIDED", /VOIDED/.test(norm(await page.textContent("#screen-ticket .tk-status"))), det);
    check("void: the Era reminder", norm(await page.textContent("#era-reminder")) === "Cancel the fiscal receipt in Era as well.");
    check("void: the reason was sent", mock.state.calls.some((c) => c.action === "void" && c.reason === "The client changed her mind at the counter."));
    check("void: the reason is shown", /changed her mind/.test(det), det);
    check("void: no stray 'null' on the ticket", !/\bnull\b/.test(await page.evaluate(() => document.querySelector("#screen-ticket").innerText)));
    check("void: no Void button on a void ticket", !(await page.$("#void")));
    check("void: the ticket's status is a Void tag in alert", await page.evaluate(() => !!document.querySelector("#screen-ticket .tk-status .tag.alert")));
    await page.click("#screen-ticket a[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    const vr = await page.evaluate(() => {
      const r = [...document.querySelectorAll("#screen-tickets tr.tk-row")].find((x) => /D-000001/.test(x.textContent));
      const amt = r.querySelector(".tk-net"), cs = getComputedStyle(amt);
      return { tag: !!r.querySelector(".tag.alert"), line: cs.textDecorationLine, colour: cs.color };
    });
    check("tickets: a voided ticket has a Void tag and its amount struck through", vr.tag && vr.line === "line-through" && vr.colour === "rgb(91, 100, 120)", JSON.stringify(vr));
    await shot(page, "ticket-1024x768");
    check("void: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the void right there is no Void button
    const b = await setup(browser, { width: 1024, height: 768 }, { login: false, hash: "#/ticket/30000000-0000-4000-8000-000000000004" });
    await login(b.page, "rep");
    await b.page.waitForSelector("#screen-ticket .tl-row");
    check("void: no button without the void right", !(await b.page.$("#void")) && !!(await b.page.$("#show-receipt")));
    await b.ctx.close();
  });

  // ------------------------------------------------------------------ admin
  await run("admin", async () => {
    const a = await setup(browser, { width: 1024, height: 768 }, { login: false });
    await login(a.page, "rep");
    await a.page.waitForSelector("#screen-sale");
    check("admin: no tab without manage", !(await a.page.$("a.kit-tab[href='#/admin']")));
    await a.page.evaluate(() => { location.hash = "#/admin"; });
    await a.page.waitForTimeout(200);
    check("admin: the screen holds no switch without manage", !(await a.page.$("#mode-live")) && !(await a.page.$("#clear-training")));
    await a.ctx.close();

    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await page.click("a.kit-tab[href='#/admin']");
    await page.waitForSelector("#screen-admin #mode-live");
    check("admin: training now", (await page.getAttribute("#mode-training", "aria-pressed")) === "true");
    check("admin: no go-live date yet", /not yet/i.test(await page.textContent("#go-live")));
    // a test sale and a suspended test sale, to clear
    const tok = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_session")).token);
    const p = mock.state.pieces.find((x) => x.serial === "ZZ.00.30001");
    mock.handle({ action: "post", token: tok, expect_mode: "training", sale: { walk_in: true, seller: "Zz Rep A.", lines: [{ piece_id: p.piece_id, price_uzs: 31500000 }],
      payments: [{ method: "cash", amount: 31500000 }] } });
    const w = mock.state.pieces.find((x) => x.serial === "ZZ.00.40001");
    mock.handle({ action: "suspend", token: tok, expect_mode: "training", sale: { lines: [{ piece_id: w.piece_id, price_uzs: 245000000 }] } });
    await page.click("#clear-training");
    const ki = await cfInfo(page);
    check("admin: clear asks on the kit's confirm, same words, Clear them on a danger button, Cancel focused, no list", ki.title === "Clear every test sale?" &&
      ki.text.includes("Deletes every test ticket and every suspended test sale. Real (Live) sales are never touched.") && ki.text.includes("This cannot be undone.") &&
      ki.ok === "Clear them" && ki.danger && ki.focus && ki.rows.length === 0, JSON.stringify(ki));
    await no(page);
    check("admin: Cancel clears nothing", !mock.state.calls.some((c) => c.action === "clear_training") && !(await page.$("#clear-result")));
    await page.click("#clear-training");
    await yes(page);
    await page.waitForSelector("#clear-result");
    const cr = norm(await page.textContent("#clear-result"));
    check("admin: clear test sales shows what was cleared", /1 test ticket\b/.test(cr) && /1 suspended test sale\b/.test(cr), cr);
    await shot(page, "admin-1024x768");
    await page.click("#mode-live");
    const li = await cfInfo(page);
    check("admin: Live asks on the kit's confirm, Go Live on a danger button, Cancel focused", li.title === "Switch the till to Live?" && li.ok === "Go Live" && li.danger && li.focus, JSON.stringify(li));
    check("admin: Live's list of changes: the till mode, Training → Live", rowsAre(li, [["Till mode", "Training", "Live"]]), JSON.stringify(li.rows));
    const txt = norm(await page.textContent(CF));
    check("admin: Live asks to confirm and says what Live means", /real/i.test(txt) && /sold/i.test(txt) && /CRM/.test(txt), txt);
    await no(page);
    check("admin: saying no keeps training", !!(await page.$(".training-band")) && mock.state.mode === "training");
    await page.click("#mode-live");
    await yes(page);
    await page.waitForSelector(".training-band", { state: "detached" });
    check("admin: Live removes the TRAINING banner", mock.state.mode === "live" && !(await page.$(".training-band")));
    await page.waitForFunction((d) => (document.querySelector("#go-live") || {}).textContent.includes(d), niceDay(mock.tkDate(0))).catch(() => {});
    check("admin: the go-live date is shown", (await page.textContent("#go-live")).includes(niceDay(mock.tkDate(0))),
      await page.textContent("#go-live"));
    await page.click("a.kit-tab[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    check("admin: Live → no test-sales option in the ticket list", !(await page.$$eval("#tk-source option", (os) => os.map((o) => o.value))).includes("training"));
    check("admin: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------- the new screens on iPad
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    const tag = vp.width + "x" + vp.height;
    await run("ipad screens " + tag, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      await openSokolova(page);
      check(`ipad ${tag}: client panel — no sideways scroll`, await noHScroll(page));
      let small = await smallButtons(page);
      check(`ipad ${tag}: client panel — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-client-" + tag);
      await page.click("#client-close");
      await page.click("a.kit-tab[href='#/tickets']");
      await page.waitForSelector("#screen-tickets tr.tk-row");
      check(`ipad ${tag}: tickets — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: tickets — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-tickets-" + tag);
      await page.click("#screen-tickets tr.tk-row >> nth=0");
      await page.waitForSelector("#screen-ticket .tl-row");
      check(`ipad ${tag}: ticket — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: ticket — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-ticket-" + tag);
      await page.click("a.kit-tab[href='#/admin']");
      await page.waitForSelector("#screen-admin #mode-live");
      check(`ipad ${tag}: admin — no sideways scroll`, await noHScroll(page));
      small = await smallButtons(page);
      check(`ipad ${tag}: admin — buttons ≥ 44 px`, small.length === 0, small.join(", "));
      await shot(page, "ipad-admin-" + tag);
      check(`ipad ${tag} screens: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // ------------------------------------- every screen at both iPad sizes
  // No sideways scroll always; named screenshots (SHOTS) for a visual pass.
  for (const vp of [{ width: 1024, height: 768, land: true }, { width: 768, height: 1024, land: false }]) {
    const tag = vp.width + "x" + vp.height;
    await run("screens pass " + tag, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      const calm = () => page.waitForFunction(() => !document.querySelector('#toast.show')).catch(() => {});
      const out = (n1, n2) => (vp.land ? n1 : n2);
      await addLine(page, "2000000000031");
      await addLine(page, "2000000000048");
      check(`screens ${tag}: no watermark monogram`, !(await page.$(".watermark")));
      check(`screens ${tag}: sale — no sideways scroll`, await noHScroll(page));
      await calm(); await shot(page, out("01-sale", "08-sale-portrait"));
      await page.fill("#q", "Messika");
      await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 3);
      check(`screens ${tag}: search — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "02-search"); }
      await page.fill("#q", "");
      await openSokolova(page);
      check(`screens ${tag}: client — no sideways scroll`, await noHScroll(page));
      await calm(); await shot(page, out("05-client", "10-client-portrait"));
      await page.evaluate(() => document.querySelector("#client-panel .panel-scrim").click());
      await page.waitForSelector("#client-panel .panel", { state: "detached" });
      await toPay(page);
      await addPay(page, "cash", "100 000 000");
      check(`screens ${tag}: payment — no sideways scroll`, await noHScroll(page));
      await calm(); await shot(page, out("03-payment", "09-payment-portrait"));
      await page.click("#add-card");
      await page.click("[data-card=visa]");
      await page.fill(".pay-row:nth-child(2) input.amt", "176 500 000");
      await page.dispatchEvent(".pay-row:nth-child(2) input.amt", "change");
      await post(page);
      await page.waitForSelector("#screen-receipt .receipt");
      check(`screens ${tag}: receipt — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "04-receipt"); }
      await page.click("a.kit-tab[href='#/tickets']");
      await page.waitForSelector("#screen-tickets tr.tk-row");
      check(`screens ${tag}: tickets — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "06-tickets"); }
      await page.evaluate(() => lockDown());
      await handedOver(page);
      check(`screens ${tag}: lock — no sideways scroll`, await noHScroll(page));
      if (vp.land) { await calm(); await shot(page, "07-lock"); }
      check(`screens ${tag}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  /* ================================================== final-review fixes */
  // ---------------------------------------------- I2: the till switched elsewhere
  await run("stale mode", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "31 500 000");
    const n0 = mock.state.tickets.length;
    mock.switchModeBehind("live");                       // the administrator goes Live on the PC
    mock.state.calls.length = 0;
    await post(page);
    await waitOutcome(page, /switched to live/);
    const first = mock.state.calls.find((c) => c.action === "post");
    check("stale mode: the post carries the mode the screen shows", first && first.expect_mode === "training", JSON.stringify(first));
    check("stale mode: refused, nothing posted", mock.state.tickets.length === n0);
    check("stale mode: the message is shown in the box", /the till was switched to live — reload/.test(await outcomeText(page)), await outcomeText(page));
    await page.waitForSelector(".training-band", { state: "detached" });
    check("stale mode: the TRAINING banner goes", !(await page.$(".training-band")));
    check("stale mode: the reference is reloaded", mock.state.calls.some((c) => c.action === "reference"));
    check("stale mode: still on the review screen, sale kept", !!(await page.$("#screen-review")) && (await page.evaluate(() => S.sale.payments.length)) === 1);
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const again = mock.state.calls.find((c) => c.action === "post");
    check("stale mode: posting again (now knowingly Live) goes through as D-", /D-000003/.test(await page.textContent("#screen-receipt")) &&
      again && again.expect_mode === "live", JSON.stringify(again && again.expect_mode));
    check("stale mode: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("mode from replies", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("mode from replies: TRAINING at first", !!(await page.$(".training-band")));
    mock.switchModeBehind("live");
    await page.fill("#q", "Messika");
    await page.waitForSelector(".training-band", { state: "detached", timeout: 5000 }).catch(() => {});
    check("mode from replies: a search answer in Live removes the banner", !(await page.$(".training-band")));
    mock.switchModeBehind("training");
    await page.evaluate(() => loadDrafts());
    await page.waitForSelector(".training-band", { timeout: 5000 }).catch(() => {});
    check("mode from replies: a drafts answer in training brings it back", !!(await page.$(".training-band")));
    mock.switchModeBehind("live");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector(".training-band", { state: "detached", timeout: 5000 }).catch(() => {});
    check("mode from replies: a ping answer updates it too", !(await page.$(".training-band")) && await page.evaluate(() => S.mode === "live"));
    mock.switchModeBehind("training");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    mock.switchModeBehind("live");
    mock.state.calls.length = 0;
    await page.click("#suspend");
    await page.waitForFunction(() => /switched to live/.test(document.querySelector("#toast").textContent));
    const sus = mock.state.calls.find((c) => c.action === "suspend");
    check("mode from replies: suspend carries expect_mode and is refused after a switch", sus && sus.expect_mode === "training" &&
      mock.state.drafts.length === 0 && (await page.$$("#lines .line")).length === 1, JSON.stringify(sus && sus.expect_mode));
    check("mode from replies: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------ I3: Sales rights, no CRM view right
  await run("sales only, no crm", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    await login(page, "nocrm");
    await page.waitForSelector("#screen-sale");
    check("sales only: rights.crm is false", await page.evaluate(() => S.rights.crm === false));
    await page.click("a.kit-tab[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    const list = norm(await page.textContent("#screen-tickets"));
    const row = norm(await page.textContent("#screen-tickets tr.tk-row:has(.tk-no:text-is('D-000002')) .tk-client"));
    const phNo = await page.getAttribute("#tk-q", "placeholder");
    check("sales only: the search hint does not promise a client name", !/client|клиент/i.test(phNo) && /ticket|чек/i.test(phNo), phNo);
    check("sales only: the list shows the client reference, not the name", row === "DLD-9001" && !/Соколова/.test(list), row);
    const listCall = mock.state.calls.filter((c) => c.action === "tickets").pop();
    const [, listRes] = mock.handle(Object.assign({}, listCall));
    check("sales only: no client_name in the list answer", listRes.rows.every((r) => !("client_name" in r)), JSON.stringify(listRes.rows[0]));
    await page.click("#screen-tickets tr.tk-row:has(.tk-no:text-is('D-000002'))");
    await page.waitForSelector("#screen-ticket .tl-row");
    await page.click("#show-receipt");
    await page.waitForSelector("#screen-ticket .receipt");
    const det = norm(await page.evaluate(() => document.querySelector("#screen-ticket").innerText));
    check("sales only: the receipt says Client: DLD-9001, without the name", /Client: DLD-9001/.test(det) && !/Соколова/.test(det), det);
    await page.goBack();
    await page.waitForSelector("#screen-tickets tr.tk-row");
    await page.click("#screen-tickets tr.tk-row:has(.tk-no:text-is('C-104230'))");
    await page.waitForSelector("#screen-ticket .tl-row");
    const det2 = norm(await page.evaluate(() => document.querySelector("#screen-ticket").innerText));
    check("sales only: Colibri's raw client text is not shown", !/Zz Invented Buyer/.test(det2), det2);
    // a walk-in receipt is unchanged
    const tok = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_session")).token);
    const [, d1] = mock.handle({ action: "ticket", token: tok, ticket_id: "30000000-0000-4000-8000-000000000003" });
    check("sales only: a Walk-in receipt keeps 'Client: Walk-in'", /Client: Walk-in/.test(d1.ticket.receipt_text));
    const p = mock.state.pieces.find((x) => x.serial === "ZZ.00.30001");
    const [st403, b403] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: { client_id: "DLD-9001", seller: "Zz Rep A.",
      lines: [{ piece_id: p.piece_id, price_uzs: 31500000 }], payments: [{ method: "cash", amount: 31500000 }] } });
    check("sales only: (contract) a post naming a client is 403", st403 === 403 && b403.error === "Your account cannot attach clients — use Walk-in.", b403.error);
    // the page posts Walk-in, which goes through
    await page.click("a.kit-tab[href='#/sale']");
    await page.waitForSelector("#screen-sale");
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("sales only: a Walk-in sale posts", /T-000001/.test(await page.textContent("#screen-receipt")));
    check("sales only: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------- amounts and discounts
  await run("amount input", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    // the price is no longer typed (wave 4.2a): the amounts that are typed (payments, Set total) read the same way
    const inv = (sel) => page.$eval(sel, (n) => n.getAttribute("aria-invalid") === "true");
    const read = (s) => page.evaluate((s) => readAmount(s), s);
    for (const [typed, want] of [["31500000.00", 31500000], ["31 500 000,00", 31500000], ["31.500.000", 31500000],
      ["31 500 000", 31500000], ["31\u00a0500\u00a0000", 31500000], ["31500000.5", 31500000]]) {
      const r = await read(typed);
      check(`amount: "${typed}" → ${want}`, r.value === want && !r.invalid, JSON.stringify(r));
    }
    const minus = await read("-5");
    check("amount: a minus sign is refused (invalid, no amount)", minus.invalid && (minus.value === null || minus.value === undefined), JSON.stringify(minus));
    check("amount: the line's price is Inventory's and cannot be typed", !(await page.$("#lines .line:nth-child(1) input.l-price")) &&
      (await page.evaluate(() => S.sale.lines[0].price_uzs)) === 31500000);
    // discount
    const disc = "#lines .line:nth-child(1) input.l-disc";
    const pctIs = () => page.evaluate(() => S.sale.lines[0].discount_pct);
    await page.fill(disc, "12,5");
    check("discount: a comma works as the decimal separator", (await pctIs()) === 12.5 && !(await inv(disc)), String(await pctIs()));
    await page.fill(disc, "2.1234");
    check("discount: four decimals accepted", (await pctIs()) === 2.1234 && !(await inv(disc)), String(await pctIs()));
    for (const bad of ["2.12345", "1.2.3", "-5", "5%x"]) {
      await page.fill(disc, bad);
      check(`discount: "${bad}" is refused (invalid, To pay disabled)`, (await inv(disc)) && (await page.$eval("#to-pay", (b) => b.disabled)) &&
        (await pctIs()) === 2.1234, String(await pctIs()));
    }
    await page.fill(disc, "5");
    check("discount: a good value clears the invalid mark", !(await inv(disc)) && (await pctIs()) === 5 && !(await page.$eval("#to-pay", (b) => b.disabled)));
    // payment amount
    await toPay(page);
    await addPay(page, "cash", "29925000.00");
    check("payment: \"29925000.00\" is 29 925 000, not ×100", norm(await valOf(page, ".pay-row:nth-child(1) input.amt")) === "29 925 000" &&
      (await postEnabled(page)), await valOf(page, ".pay-row:nth-child(1) input.amt"));
    await page.fill(".pay-row:nth-child(1) input.amt", "-29925000");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("payment: a minus sign is refused", (await inv(".pay-row:nth-child(1) input.amt")) && !(await postEnabled(page)));
    check("amount input: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ----------------------------------------------------- payment and receipt on the kit
  const geo = (page, sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, b: r.bottom, w: r.width }; });
  await run("pay on the kit", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    await toPay(page);
    await addPay(page, "cash", "100 000 000");
    const m = await geo(page, ".pay-main"), sd = await geo(page, ".pay-side");
    check("pay: two columns at 1024 — methods left, summary right", sd.l > m.l + 100 && Math.abs(sd.t - m.t) <= 4, JSON.stringify([m, sd]));
    check("pay: the summary column is on the card ground", await page.$eval(".pay-side", (n) => getComputedStyle(n).backgroundColor) === "rgb(238, 241, 247)");
    const side = norm(await page.textContent(".pay-side"));
    check("pay: summary shows To pay, Paid, Left to pay and Review → (Post is on the review)", /To pay/.test(side) && /Paid/.test(side) && /Left to pay/.test(side) && /Review →/.test(side) &&
      !/Post sale/.test(side) && !(await page.$("#post")) && await page.$eval("#to-review", (b) => b.matches(".btn.primary") && !!b.closest(".pay-side")), side);
    check("pay: the summary lists the lines and the To pay amount is a key number",
      (await page.$$(".pay-side .ps-line")).length === 2 && await page.$eval(".pay-side .keynum", (k) => { const n = (t) => Number(t.replace(/\D/g, "")); return n(k.textContent) === [...document.querySelectorAll(".ps-line .money")].reduce((x, m) => x + n(m.textContent), 0) && n(k.textContent) > 0; }));
    check("pay: Back to the sale sits in the summary", /Back to the sale/.test(norm(await page.textContent("#back"))) && await page.$eval("#back", (b) => !!b.closest(".pay-side")));
    await page.click("#add-card");
    check("pay: the Card menu still opens with Uzcard, Humo, Visa", (await page.$$eval("[data-card]", (bs) => bs.map((b) => b.dataset.card))).join() === "uzcard,humo,visa");
    await page.click("#add-card");
    check("pay: cash notice hidden below the limit", !(await page.isVisible(".cash-notice")));
    await page.fill(".pay-row:nth-child(1) input.amt", "170 000 001");
    await page.dispatchEvent(".pay-row:nth-child(1) input.amt", "change");
    check("pay: cash notice is a .notice box and appears above 170 000 000 cash",
      await page.isVisible(".notice.cash-notice") && /card/i.test(await page.textContent(".notice.cash-notice")));
    await page.setViewportSize({ width: 768, height: 1024 });
    const m2 = await geo(page, ".pay-main"), s2 = await geo(page, ".pay-side");
    check("pay: stacks at 768 wide", s2.t >= m2.b - 1 && s2.w > 600, JSON.stringify([m2, s2]));
    check("pay: no sideways scroll at 768", await noHScroll(page));
    check("pay: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("pay in Russian", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    await toPay(page, { seller: "Zz Rep A." });
    const t = norm(await page.textContent(".pay-side"));
    check("pay (RU): Left to pay, Back to the sale and To pay are translated", /Осталось оплатить/.test(t) && /Вернуться к продаже/.test(t) && !/Left to pay|Back to the sale/.test(t), t);
    await ctx.close();
  });
  for (const mode of ["training", "live"]) {
    await run("receipt on the kit " + mode, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode });
      await addLine(page, "2000000000031");
      await toPay(page);
      await addPay(page, "cash", "31 500 000");
      await post(page);
      await page.waitForSelector("#screen-receipt .receipt");
      const r = await geo(page, "#screen-receipt .receipt"), sv = await geo(page, ".saved-panel");
      check(`receipt ${mode}: preview on the left, Sale saved panel on the right`, sv.l > r.l + r.w - 1 && /Sale saved/.test(await page.textContent(".saved-panel")), JSON.stringify([r, sv]));
      check(`receipt ${mode}: preview sits on a card ground`, await page.$eval(".receipt-stage", (n) => getComputedStyle(n).backgroundColor) === "rgb(238, 241, 247)");
      const sp = norm(await page.textContent(".saved-panel"));
      check(`receipt ${mode}: panel has the ticket, the amount, Print receipt and New sale`, /(T|D)-\d{6}/.test(sp) && /31 500 000/.test(sp) && /Print receipt/.test(sp) && !!(await page.$(".saved-panel #new-sale")), sp);
      check(`receipt ${mode}: "The pieces are now marked as sold." only in Live`,
        mode === "live" ? /marked as sold/.test(sp) : !/marked as sold/.test(sp), sp);
      if (mode === "training") {
        check("receipt training: the note and the TRAINING strip show", /not appear in reports|cleared/i.test(sp) && !!(await page.$(".receipt .rc-train")), sp);
        await page.setViewportSize({ width: 768, height: 1024 });
        const r2 = await geo(page, "#screen-receipt .receipt"), s2 = await geo(page, ".saved-panel");
        check("receipt: stacks under 900 px", s2.t >= r2.b - 1, JSON.stringify([r2, s2]));
        check("receipt: no sideways scroll at 768", await noHScroll(page));
        await page.setViewportSize({ width: 1024, height: 768 });
        await page.emulateMedia({ media: "print" });
        check("receipt print: the side panel and the page chrome do not print, the receipt does",
          !(await page.isVisible(".saved-panel")) && !(await page.isVisible(".top")) && await page.isVisible("#screen-receipt .receipt"));
        await page.emulateMedia({ media: "screen" });
      } else {
        check("receipt: Live shows no TRAINING strip and no empty gap", !(await page.$(".receipt .rc-train")) && !/training/i.test(sp) &&
          await page.$eval(".receipt .rc-body", (b) => { const f = [...b.children].find((c) => c.offsetHeight > 0); return !!f && f.getBoundingClientRect().top - b.getBoundingClientRect().top <= 24; }));
      }
      check(`receipt ${mode}: the date on the receipt is dd.mm.yyyy hh:mm`, /\d\d\.\d\d\.\d{4} \d\d:\d\d/.test(await page.textContent(".receipt .rc-ticket")));
      check(`receipt ${mode}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("receipt reload", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await addLine(page, "2000000000048");
    await toPay(page);
    const due = norm(await page.textContent("#total")).replace(/\s*so'm$/, "");
    await addPay(page, "cash", due);
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const tk = mock.state.tickets[mock.state.tickets.length - 1];
    tk.lines.forEach((l) => { l.net = String(l.net); });          // numerics arrive as strings from the API
    await page.reload();
    await page.waitForSelector("#screen-receipt .saved-panel");
    const sp = norm(await page.textContent(".saved-panel"));
    check("receipt reload: the amount is the grouped total even when net arrives as a string", sp.includes("· " + due + " so'm"), sp + " | due " + due);
    check("receipt reload: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* ============================================== logo and no machine translation (16 Nov) */
  await run("logo and translation", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const h = await page.evaluate(() => ({
      tr: document.documentElement.getAttribute("translate"),
      meta: !!document.querySelector('meta[name="google"][content="notranslate"]'),
      src: document.querySelector(".kit-brand img").getAttribute("src").slice(0, 26),
      hh: document.querySelector(".kit-brand img").getBoundingClientRect().height,
    }));
    check("page: browsers are told not to machine-translate it (translate=no + google notranslate)", h.tr === "no" && h.meta, JSON.stringify(h));
    check("logo: the header wordmark is the vector master (SVG), 18px high", h.src.startsWith("data:image/svg+xml") && Math.round(h.hh) === 18, JSON.stringify(h));
    await page.evaluate(() => lockDown());
    check("logo: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* ============================================== receipt language (16 Nov) */
  await run("receipt language", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await chooseLang(page, "ru");                     // the screen in Russian
    await addLine(page, "2000000000031");
    await toPay(page);
    const due = norm(await page.textContent("#total")).replace(/\s*сум$/, "");
    await addPay(page, "cash", due);
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt .rc-ticket");
    const last = () => mock.state.calls.filter((c) => c.action === "ticket").pop();
    check("receipt language: follows the screen — asks for Russian", last() && last().lang === "ru", JSON.stringify(last()));
    const ru = norm(await page.textContent("#screen-receipt .receipt"));
    check("receipt language: the Russian receipt reads Чек / Продавец / Итого / Наличные", /Чек /.test(ru) && /Продавец: /.test(ru) && /Итого/.test(ru) && /Наличные/.test(ru), ru);
    check("receipt language: Russian lines keep their layout (ticket, detail, total rows)", await page.evaluate(() =>
      !!document.querySelector(".receipt .rc-ticket") && !!document.querySelector(".receipt .rc-detail") && !!document.querySelector(".receipt .rc-total")
      && !!document.querySelector(".receipt .rc-train")));
    check("receipt language: the switch shows RU pressed", await page.evaluate(() => {
      const b = document.querySelector("#rc-lang button[aria-pressed=true]"); return !!b && b.textContent.trim() === "RU"; }));
    await page.click("#rc-lang button[lang=en]");
    await page.waitForFunction(() => /Ticket /.test(document.querySelector("#screen-receipt .receipt") ? document.querySelector("#screen-receipt .receipt").textContent : ""));
    const en = norm(await page.textContent("#screen-receipt .receipt"));
    check("receipt language: EN on the switch prints English, the screen stays Russian",
      /Ticket /.test(en) && /Total/.test(en) && last().lang !== "ru" && (await page.textContent(".saved-panel h1")).trim() === "Продажа сохранена", en);
    // the ticket page offers the same switch for a reprint, starting from the screen language
    const id = mock.state.tickets[mock.state.tickets.length - 1].ticket.ticket_id;
    await page.goto(PAGE_URL + "#/ticket/" + id);
    await page.waitForSelector("#show-receipt");
    await page.click("#show-receipt");
    await page.waitForSelector(".tk-receipt .rc-ticket");
    check("receipt language: a reprint starts in the screen language (RU)", /Чек /.test(await page.textContent(".tk-receipt")) && !!(await page.$(".tk-receipt #rc-lang")));
    await page.click(".tk-receipt #rc-lang button[lang=en]");
    await page.waitForFunction(() => /Ticket /.test(document.querySelector(".tk-receipt").textContent));
    check("receipt language: the reprint switches to English", /Ticket /.test(await page.textContent(".tk-receipt")));
    check("receipt language: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* ============================================== final whole-branch review */
  // F1: the single ticket keeps its layout on the kit
  await run("ticket detail layout", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000002" });
    await page.waitForSelector("#screen-ticket .tl-row");
    const g = await page.evaluate(() => {
      const cs = (n) => getComputedStyle(n);
      const row = document.querySelector(".tl-row"), tag = document.querySelector(".tl-title .tag");
      const pay = document.querySelector(".tl-pay"), [m, a] = pay ? pay.children : [];
      const dl = document.querySelector(".tk-meta"), ol = document.querySelector(".tl-lines");
      return { row: cs(row).display, tag: cs(tag).display, tagW: tag.getBoundingClientRect().width,
        payGap: m && a ? a.getBoundingClientRect().left - m.getBoundingClientRect().right : -1, payText: pay ? pay.textContent : "",
        dl: cs(dl).display, dd: cs(dl.querySelector("dd")).marginLeft, ol: cs(ol).listStyleType,
        loading: !!document.querySelector("#screen-ticket .loading") };
    });
    check("ticket detail: .tl-row is a grid", g.row === "grid", JSON.stringify(g));
    check("ticket detail: the Refund tag is a kit tag (inline, narrower than 200 px)", /^inline/.test(g.tag) && g.tagW < 200, JSON.stringify(g));
    check("ticket detail: payments show the method and the amount apart", g.payGap >= 12 && /Cash/.test(g.payText), JSON.stringify(g));
    check("ticket detail: the facts are a grid, no default <dl> indent, no numbered list", g.dl === "grid" && g.dd === "0px" && g.ol === "none", JSON.stringify(g));
    check("ticket detail: the Loading… line is gone once the ticket shows", !g.loading, JSON.stringify(g));
    await page.goto(PAGE_URL + "#/ticket/30000000-0000-4000-8000-000000000003");
    await page.waitForSelector("#screen-ticket .tl-row");
    const acts = await page.evaluate(() => { const a = document.querySelector(".tk-actions"); const [b1, b2] = a.children;
      return { d: getComputedStyle(a).display, gap: b2.getBoundingClientRect().left - b1.getBoundingClientRect().right }; });
    check("ticket detail: Receipt and Void sit in a row with a gap", acts.d === "flex" && acts.gap >= 8, JSON.stringify(acts));
    await page.click("#void");
    await page.fill("#void-reason", "Checking the layout.");
    await page.click("#void-go");
    await page.waitForSelector(CF);
    await yes(page);
    await page.waitForSelector("#era-reminder");
    const era = await page.$eval("#era-reminder", (n) => { const c = getComputedStyle(n); return { cls: n.className, bg: c.backgroundColor, bd: c.borderTopStyle, fw: c.fontWeight }; });
    check("ticket detail: the Era reminder after a void is a .notice box in bold", /\bnotice\b/.test(era.cls) && era.bg === "rgb(238, 241, 247)" && era.bd === "solid" && Number(era.fw) >= 700, JSON.stringify(era));
    check("ticket detail: no sideways scroll", await noHScroll(page));
    await page.waitForFunction(() => !document.querySelector("#toast.show")).catch(() => {});
    await page.waitForTimeout(300);                 // the toast's fade-out
    await shot(page, "11-ticket");
    check("ticket detail: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // F3: leaving the till asks first while a sale is on screen
  const stubOut = async (page) => {
    await page.route(ROOT + "crm/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p id=away>crm</p>" }));
    await page.route(ROOT, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p id=away>landing</p>" }));
  };
  // With a sale on screen only a way out of the till asks (the wordmark, a tool in the menu); a section and Lock do not.
  const confirmText = async (page) => { await page.waitForSelector(CF); return norm(await page.textContent(CF)); };
  const stay = async (page) => { await no(page); await page.waitForSelector(CF, { state: "detached" }); await page.waitForTimeout(150); };
  await run("leave the till", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    await addLine(page, "2000000000031");
    await openMenu(page);
    await page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    const d = await confirmText(page);
    check("leave: with sale lines a tool in the menu asks first", /Leave the till\?/.test(d) && /The sale on screen will be lost\./.test(d) &&
      norm(await page.textContent(CF + " [data-kit-ok]")) === "Leave" && norm(await page.textContent(CF + " [data-kit-cancel]")) === "Stay" &&
      await page.$eval(CF + " [data-kit-ok]", (b) => b.matches(".btn.primary")), d);
    check("leave: the menu is closed while it asks", !(await page.$("#kit-menu")));
    await stay(page);
    check("leave: Stay keeps the sale and the URL", page.url().startsWith(PAGE_URL) && (await page.$$("#lines .line")).length === 1, page.url());
    // a section in the menu
    await openMenu(page);
    await page.click("#kit-menu [data-part=sections] a[href='#/tickets']");
    await page.waitForFunction(() => location.hash === "#/tickets");
    check("leave: a section in the menu goes straight there, with no question", !(await page.$(CF)) && page.url() === PAGE_URL + "#/tickets", page.url());
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForSelector("#screen-sale");
    check("leave: the sale is kept after going to a section and back", (await page.$$("#lines .line")).length === 1);
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForSelector("#screen-sale");
    // Lock, in the bar and in the menu
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("leave: Lock in the bar locks straight away, with no question", !(await page.$(CF)) && await page.evaluate(() => S.locked));
    await login(page);
    await page.waitForSelector("#screen-sale");
    check("leave: the sale is kept after Lock and sign-in", (await page.$$("#lines .line")).length === 1);
    // and Leave goes
    await openMenu(page);
    await page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    await confirmText(page);
    await yes(page);
    await page.waitForURL(ROOT + "crm/");
    check("leave: Leave goes to the tool", page.url() === ROOT + "crm/", page.url());
    await page.goto(PAGE_URL);
    await page.waitForSelector("#q");
    await addLine(page, "2000000000031");
    await page.click(".kit-head a.kit-brand");
    check("leave: the wordmark asks too", /Leave the till\?/.test(await confirmText(page)));
    await yes(page);
    await page.waitForURL(ROOT);
    check("leave: Leave from the wordmark goes to the landing page", page.url() === ROOT, page.url());
    check("leave: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("leave the till by Lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await openMenu(page);
    await page.click("#kit-menu [data-part=lock]");
    await handedOver(page);
    check("leave: Lock in the menu locks straight away, no question, the menu gone", !(await page.$(CF)) &&await page.evaluate(() => S.locked && !document.querySelector("#kit-menu")) && (await gates(page)).join() === "registry", (await gates(page)).join());
    check("leave by Lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("leave the till, empty sale", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("leave: with no sale lines Lock locks straight away", !(await page.$(CF)) && await page.evaluate(() => S.locked));
    await ctx.close();
    const b = await setup(browser, { width: 1024, height: 768 });
    await stubOut(b.page);
    await openMenu(b.page);
    await b.page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    await b.page.waitForURL(ROOT + "crm/", { timeout: 3000 }).catch(() => {});
    check("leave: with no sale lines a tool in the menu goes straight there", b.page.url() === ROOT + "crm/", b.page.url());
    await b.ctx.close();
  });
  await run("leave the till RU", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    await addLine(page, "2000000000031");
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    await openMenu(page);
    await page.click("#kit-menu [data-part=tools] a[href='../crm/']");
    const d = await confirmText(page);
    check("leave (RU): the question is in Russian", /Уйти из кассы\?/.test(d) && /Продажа на экране будет потеряна\./.test(d) &&
      norm(await page.textContent(CF + " [data-kit-ok]")) === "Уйти" && norm(await page.textContent(CF + " [data-kit-cancel]")) === "Остаться", d);
    await ctx.close();
  });

  // F4 + F9: lock closes the card menu and makes the page behind it inert
  await run("lock resets the card menu and makes #app inert", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await page.click("#add-card");
    await page.waitForSelector(".card-menu");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("lock: the card menu is closed by the lock", await page.evaluate(() => payMenuOpen === false));
    const foc = await page.evaluate(() => { const b = document.querySelector(".kit-head .kit-burger"); b.focus();
      return { inert: document.querySelector("#app").inert === true, focused: document.activeElement === b }; });
    check("lock: #app is inert, Tab cannot reach the menu button", foc.inert && !foc.focused, JSON.stringify(foc));
    await login(page);
    await page.waitForSelector("#screen-pay");
    check("lock: after signing in again #app is not inert and the card menu is shut", await page.evaluate(() => document.querySelector("#app").inert === false) &&
      !(await page.$(".card-menu")));
    await ctx.close();
  });

  // F5: a dialog opened over the client panel is on top of it
  await run("modal above panel", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await page.evaluate(() => { document.body.appendChild(Object.assign(document.createElement("div"), { className: "panel-wrap", id: "probe-panel" })); kitConfirm({ title: "Probe", body: "x", ok: "Probe", lang: "en" }); });
    await page.waitForSelector(CF);
    check("dialogs: a confirm opened over a panel is on top", await page.evaluate(() => {
      const r = document.querySelector(".kit-confirm [data-kit-ok]").getBoundingClientRect();
      return !!document.elementFromPoint(r.left + 4, r.top + 4).closest(".kit-confirm");
    }));
    await ctx.close();
  });

  // F7: Russian at 768 — one header row, the client panel footer fits
  await run("russian header at 768", async () => {
    const { ctx, page } = await setup(browser, { width: 768, height: 1024 });
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-sale");
    await page.evaluate(() => { S.name = "Zz Константиновна Длиннофамильная-Тестова"; renderAll(); });   // a long signed-in name
    await page.waitForSelector("#screen-sale");
    const h = await page.$eval(".kit-head", (n) => n.getBoundingClientRect().height);
    check("RU 768: the header stays one row of 56 px", Math.round(h) === 56, String(h));
    check("RU 768: no sideways scroll", await noHScroll(page));
    check("RU 768: the bar holds wordmark, rule, full name, Lock, burger; the long name is in the menu", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await openMenu(page);
    check("RU 768: the menu shows the long name in full", (await page.textContent("#kit-menu [data-part=person]")).includes("Zz Константиновна Длиннофамильная-Тестова"));
    await closeMenu(page);
    await page.click("#find-client");
    await page.waitForSelector("#client-q");
    await page.fill("#client-q", "Соколова");
    await page.waitForSelector("#client-results .cl-row");
    await page.click("#client-results .cl-row >> nth=0");
    await page.waitForSelector("#client-card .cc-name");
    const o = await page.evaluate(() => { const f = document.querySelector(".cp-foot"), p = f.closest(".panel").getBoundingClientRect();
      return { wrap: getComputedStyle(f).flexWrap, out: [...f.querySelectorAll("button, a")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.right > p.right + 0.5 || r.left < p.left - 0.5); }).map((b) => b.textContent) }; });
    check("RU 768: the client panel footer wraps and its buttons stay inside the panel", o.wrap === "wrap" && o.out.length === 0, JSON.stringify(o));
    await ctx.close();
  });

  // F8: the Overpaid line is plain slate text; no rights → kit .notice
  await run("overpaid and notice", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "99 000 000");
    const o = await page.$eval(".ps-ok.short", (n) => { const c = getComputedStyle(n); return { c: c.color, w: c.fontWeight }; });
    check("pay: Overpaid by … is plain slate text", o.c === "rgb(91, 100, 120)" && Number(o.w) === 400, JSON.stringify(o));
    await ctx.close();
    const b = await setup(browser, { width: 1024, height: 768 }, { login: false, hash: "#/sale" });
    await login(b.page, "look");
    await b.page.waitForSelector("#main .notice");
    check("sale: no right to sell → a kit .notice, not .notice-box", !(await b.page.$(".notice-box")) && /cannot make sales/.test(await b.page.textContent("#main .notice")));
    await b.ctx.close();
  });

  // Phones (guideline v2, section 4): one slim navy row with a menu button, the tabs pinned, nothing wider than the screen.
  for (const [w, h] of [[390, 844], [360, 720]]) {
    await run("phone " + w, async () => {
      const L = "phone " + w;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true });
      const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((x) => (x.id || x.textContent || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      const pinned = () => page.evaluate(() => { window.scrollTo(0, 400); const t = document.querySelector("#app > .top").getBoundingClientRect(); return [Math.round(Math.max(0, t.bottom)), window.innerHeight, window.scrollY]; });
      const TAPS = "#app button, #app a.kit-tab, #app select, #app input:not([type=hidden]):not([type=checkbox])";
      // clipped is as bad as scrolling: nothing drawn in the page may reach past the right edge
      const cut = () => page.$$eval("#main *", (ns) => ns.filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && !n.closest(".kit-tabs"); }).map((n) => (n.className || n.tagName) + " " + n.textContent.trim().slice(0, 16)).slice(0, 4));
      check(L + ": the header is one navy row of 56 px with a menu button", !!(await page.$("header.kit-head .kit-burger")) && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + ": the bar holds the wordmark, the short name and the burger only", (await barParts(page)) === "brand,title,burger" && (await barTitle(page)) === "Registry", await barParts(page));
      check(L + ": tools, language and lock are not in the bar", !(await page.$(".kit-head .kit-lang")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.isVisible(".kit-head [data-part=lock]")));
      check(L + ": the menu button is 44 px and says what it is", (await page.$eval("header.kit-head .kit-burger", (n) => { const r = n.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && n.getAttribute("aria-label") === "Menu" && n.getAttribute("aria-expanded") === "false"; })));
      check(L + ": the sale screen does not scroll sideways", await noH());
      await page.fill("#q", "2000000000031"); await page.press("#q", "Enter"); await page.waitForSelector("#lines .line");
      await page.fill("#q", "ZZ.00.2");
      await openMenu(page);
      check(L + ": the menu holds the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
        /Till Manager/.test(await page.textContent("#kit-menu [data-part=person]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")));
      check(L + ": the open menu is marked on its button", (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "true");
      // the menu is a panel from the side: the page under it does not move
      await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);   // slid in
      const dr = await page.evaluate(() => { const p = document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect(); return { l: Math.round(p.left), r: Math.round(p.right), t: Math.round(p.top), b: Math.round(p.bottom), w: window.innerWidth, h: window.innerHeight,
        head: Math.round(document.querySelector(".kit-head").getBoundingClientRect().height), tabs: Math.round(document.querySelector(".kit-tabs").getBoundingClientRect().top), scrim: !!document.querySelector("#kit-menu .kit-shell-scrim") }; });
      check(L + ": the menu is a panel on the right edge, the full height of the screen", dr.r === dr.w && dr.t === 0 && dr.b === dr.h && dr.l >= dr.w * 0.1 && dr.scrim, JSON.stringify(dr));
      check(L + ": the header and the tabs stay where they were under it", dr.head === 56 && dr.tabs === 56 + (await page.evaluate(() => Math.round(document.querySelector("#app > .top").getBoundingClientRect().top))), JSON.stringify(dr));
      check(L + ": the tools are listed straight away, this one marked", JSON.stringify(await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.filter((l) => l.getBoundingClientRect().height >= 44).map((l) => l.textContent.trim()))) === JSON.stringify(["Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Access"])
        && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Registry");
      check(L + ": the sections are listed, New sale marked", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join())) === "New sale*,Tickets,Admin");
      check(L + ": focus moves into the menu", await page.evaluate(() => !!document.activeElement.closest("#kit-menu")));
      await page.click('#kit-menu [data-kit-key="close"]');
      check(L + ": its close button closes it", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      await openMenu(page);
      await page.mouse.click(12, Math.round(dr.h / 2));
      check(L + ": a tap beside the panel closes it", !(await page.$("#kit-menu")) && (await page.$$("#lines .line")).length === 1 && (await page.inputValue("#q")) === "ZZ.00.2");
      await openMenu(page);
      check(L + ": opening the menu keeps the sale and what is being typed", (await page.$$("#lines .line")).length === 1 && (await page.inputValue("#q")) === "ZZ.00.2");
      check(L + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, (await small("#kit-menu button, #kit-menu a")).join());
      await page.keyboard.press("Escape");
      check(L + ": Escape closes the menu and returns to its button", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      await page.fill("#q", "");
      check(L + ": everything to tap on the sale is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      check(L + ": no text under 11 px on the sale", (await tiny()).length === 0, (await tiny()).join());
      const [pin, vh, sy] = await pinned();
      check(L + ": scrolled, only the tabs and the training line stay pinned (under 15% of the screen)", sy > 0 ? pin > 40 && pin <= vh * 0.15 : true, pin + " of " + vh);
      check(L + ": scrolled, the navy row is gone and the tabs are still there", sy > 0 ? await page.evaluate(() => document.querySelector(".kit-head").getBoundingClientRect().bottom <= 1 && document.querySelector(".kit-tabs").getBoundingClientRect().top >= -1) : true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, "p01-sale-" + w);
      for (const [hash, name] of [["#/pay", "payment"], ["#/tickets", "tickets"], ["#/ticket/30000000-0000-4000-8000-000000000002", "ticket"], ["#/admin", "admin"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(250);
        check(L + ": " + name + " does not scroll sideways", await noH());
        check(L + ": nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        check(L + ": everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        check(L + ": no text under 11 px on " + name, (await tiny()).length === 0, (await tiny()).join());
        await shot(page, "p02-" + name + "-" + w);
      }
      // Russian runs longer: the same screens again
      await openMenu(page); await page.click('#kit-menu [data-kit-key="lang:ru"]'); await page.waitForTimeout(200);
      check(L + ": choosing a language keeps the menu open, now in Russian", (await page.$$("#kit-menu")).length === 1 && /Этот инструмент/.test(await page.textContent("#kit-menu")) && (await barTitle(page)) === "Касса");
      await closeMenu(page);
      check(L + " RU: the header is still one row of 56 px", (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + " RU: the tabs are on one row", (await page.$eval(".kit-tabs", (n) => Math.round(n.getBoundingClientRect().height))) <= 50);
      for (const [hash, name] of [["#/admin", "admin"], ["#/tickets", "tickets"], ["#/sale", "sale"], ["#/pay", "payment"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(250);
        check(L + " RU: " + name + " does not scroll sideways", await noH());
        check(L + " RU: nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        if (name === "sale") check(L + " RU: the sale's foot is not pinned over the lines", await page.evaluate(() => getComputedStyle(document.querySelector(".foot")).position !== "sticky") && await page.$eval("#to-pay", (n) => n.getBoundingClientRect().width > window.innerWidth * 0.8));
        if (name === "tickets") check(L + " RU: each ticket filter has its full width", await page.$$eval(".tk-filters > select", (ns) => ns.every((n) => n.getBoundingClientRect().width > window.innerWidth * 0.8)));
        check(L + " RU: everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        await shot(page, "p03-ru-" + name + "-" + w);
      }
      const [pinR, vhR, syR] = await pinned();
      check(L + " RU: the pinned part stays under 15% of the screen", syR > 0 ? pinR <= vhR * 0.15 : true, pinR + " of " + vhR);
      check(L + ": no script errors", errors.length === 0, errors.join());
      await ctx.close();
    });
  }
  await run("phone to tablet", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await page.fill("#q", "2000000000031"); await page.press("#q", "Enter"); await page.waitForSelector("#lines .line");
    await openMenu(page);
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(200);
    check("phone turned: the full bar comes back, the burger stays, one menu still open", (await barParts(page)) === "brand,rule,title,lock,burger" && (await barTitle(page)) === "Cash Registry" &&
      (await page.$$("#kit-menu")).length === 1, await barParts(page));
    check("phone turned: the sale is still on screen", (await page.$$("#lines .line")).length === 1);
    check("phone turned: no script errors", errors.length === 0, errors.join());
    await ctx.close();
  });

  await run("photos and set total", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    // photos: in the search list and on the line; an empty frame when there is none or the file is missing
    await page.fill("#q", "Armillas");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length === 3);
    check("photo: a piece without one shows an empty frame in the list", (await page.$$("#sugg .sg .thumb.none")).length === 3 && (await page.$$("#sugg .sg .thumb img")).length === 0);
    await page.fill("#q", "");
    await addLine(page, "2000000000031");               // Messika ring, 31 500 000, has a photo
    const src = await page.getAttribute("#lines .line:nth-child(1) .thumb img", "src");
    check("photo: the line shows the design's photo", src === PHOTOS + "ZZ-MS-0301/all/1-zz-400.webp", src);
    await page.fill("#q", "ZZ.00.20001"); await page.press("#q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("photo: a line without one shows an empty frame", !!(await page.$("#lines .line:nth-child(2) .thumb.none")));
    await page.fill("#q", "Vanguard");
    await page.waitForFunction(() => document.querySelectorAll("#sugg .sg").length >= 1);
    await page.waitForFunction(() => !!document.querySelector("#sugg .sg .thumb.none") && !document.querySelector("#sugg .sg .thumb img"));
    check("photo: a missing file falls back to the empty frame", true);
    await page.fill("#q", "");
    await page.waitForSelector("#sugg .sg", { state: "detached" });
    const box = await page.$eval("#lines .line:nth-child(1) .thumb", (n) => { const r = n.getBoundingClientRect(); return [r.width, r.height]; });
    check("photo: the frame is a small square", box[0] === box[1] && box[0] >= 44 && box[0] <= 64, box.join("x"));

    // set total: 31 500 000 + 18 400 000 = 49 900 000 → 47 000 000
    await page.click("#set-total");
    await page.waitForSelector("#set-total-in");
    check("set total: the box says what the prices add up to and starts from the current total",
      /49 900 000/.test(norm(await page.textContent("#set-total-box .modal-body"))) && norm(await valOf(page, "#set-total-in")) === "49 900 000");
    await shot(page, "set-total-box");
    // closing the box without applying leaves the button where it was
    await page.click("#set-total-box-close");
    await page.waitForSelector("#set-total-in", { state: "detached" });
    check("set total: after closing the box the button is still there", !!(await page.$("button#set-total")) && /49 900 000/.test(norm(await page.textContent("#total"))));
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "50 000 000"); await page.click("#set-total-ok");
    check("set total: a total above the prices is refused, with the reason", /cannot be above the prices/.test(await page.textContent("#set-total-err")) && !!(await page.$("#set-total-in")));
    await page.fill("#set-total-in", ""); await page.click("#set-total-ok");
    check("set total: an empty total is refused", /Type the total/.test(await page.textContent("#set-total-err")));
    await page.fill("#set-total-in", "47 000 000"); await page.press("#set-total-in", "Enter");
    await page.waitForSelector("#set-total-in", { state: "detached" });
    const d1 = await valOf(page, "#lines .line:nth-child(1) input.l-disc"), d2 = await valOf(page, "#lines .line:nth-child(2) input.l-disc");
    const n1 = Number(norm(await lineText(page, 1, ".l-net")).replace(/\D/g, "")), n2 = Number(norm(await lineText(page, 2, ".l-net")).replace(/\D/g, ""));
    await shot(page, "set-total-applied");
    check("set total: the total is exactly what was typed", /47 000 000/.test(norm(await page.textContent("#total"))) && n1 + n2 === 47000000, n1 + " + " + n2);
    check("set total: both lines get the same discount (to the rounding)", d1 === "5.8116" && Math.abs(Number(d2) - 5.8116) <= 0.0002, d1 + " / " + d2);
    check("set total: the first line is its price less the discount", n1 === mock.netOf(31500000, "5.8116"), String(n1));
    // typing a discount on a line returns that line to price less discount
    await page.fill("#lines .line:nth-child(2) input.l-disc", "10");
    check("set total: typing a discount on a line recalculates that line", /16 560 000/.test(norm(await lineText(page, 2, ".l-net"))), norm(await lineText(page, 2, ".l-net")));
    // an awkward total, then post it: the server takes the exact line totals
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "46 999 999"); await page.click("#set-total-ok");
    await page.waitForSelector("#set-total-in", { state: "detached" });
    check("set total: an awkward total is met exactly too", /46 999 999/.test(norm(await page.textContent("#total"))), norm(await page.textContent("#total")));
    // suspend and resume keeps the exact total and the photo
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 0);
    await page.click("#suspended"); await page.waitForSelector("#drafts .draft");
    check("set total: the suspended sale shows the exact total", /46 999 999/.test(norm(await page.textContent("#drafts"))), norm(await page.textContent("#drafts")));
    await page.click("#drafts .draft .draft-resume");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("set total: resumed with the exact total and the photo", /46 999 999/.test(norm(await page.textContent("#total"))) && !!(await page.$("#lines .line:nth-child(1) .thumb img")));
    await toPay(page);
    await addPay(page, "cash", "46 999 999");
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#new-sale");
    const sent = mock.state.calls.find((c) => c.action === "post");
    check("set total: the sale posts at the typed total, with the exact line totals sent",
      !!sent && sent.sale.lines.reduce((a, l) => a + (l.net_uzs || mock.netOf(l.price_uzs, String(l.discount_pct))), 0) === 46999999 && sent.sale.lines.some((l) => l.net_uzs > 0),
      JSON.stringify(sent && sent.sale.lines));
    // one line: Set total is offered, Same % is not
    await page.click("#new-sale");
    await addLine(page, "ZZ.00.20002");
    check("set total: offered on a single line, without 'Same %'", !!(await page.$("#set-total")) && !(await page.$("#same-pct")));
    check("photos and set total: nothing foreign asked for, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join());
    await ctx.close();
  });

  await run("colibri receipt number", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    // Admin: the switch, till numbers by default
    await page.click('a[href="#/admin"]'); await page.waitForSelector("#screen-admin");
    check("main numbers: Admin shows the switch, on Till by default", (await page.getAttribute("#main-till", "aria-pressed")) === "true" && (await page.getAttribute("#main-colibri", "aria-pressed")) === "false");
    await page.click("#mode-live"); await yes(page);
    await page.waitForFunction(() => S.mode === "live");
    // till numbers main: the field is optional and kept beside the till number
    await page.click('a[href="#/sale"]');
    await addLine(page, "2000000000031");
    await toPay(page);
    check("pay: the Colibri receipt field is there, marked optional", /Colibri receipt no\. \(optional\)/.test(await page.textContent(".pay-refs")) && !!(await page.$("#colibri-no")));
    await addPay(page, "cash", "31 500 000");
    check("pay: with till numbers main the sale can be posted without it", await postEnabled(page));
    await page.fill("#colibri-no", " c-200001 ");
    mock.state.calls.length = 0;
    await post(page); await page.waitForSelector("#new-sale");
    const sent = mock.state.calls.find((c) => c.action === "post");
    check("pay: the number is sent trimmed", !!sent && sent.sale.colibri_no === "c-200001", JSON.stringify(sent && sent.sale.colibri_no));
    check("receipt: under till numbers the till number is shown", /D-000003/.test(await page.textContent("#screen-receipt")), norm(await page.textContent("#screen-receipt")).slice(0, 160));
    // the list: both numbers, the flag from the Colibri export, found by either number
    await page.click('a[href="#/tickets"]'); await page.waitForSelector("#tk-list");
    const rowOf = async (no) => norm(await page.$$eval("#tk-list tbody tr", (rs, no) => (rs.find((r) => r.querySelector(".tk-no").textContent === no) || { textContent: "" }).textContent, no));
    check("tickets: a till sale shows its Colibri number beside its own", /Colibri c-200001/.test(await rowOf("D-000003")), await rowOf("D-000003"));
    check("tickets: a sale the Colibri export disagreed with is flagged", /Differs from Colibri/.test(await rowOf("D-000002")), await rowOf("D-000002"));
    await page.fill("#tk-q", "C-200001"); await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#tk-list tbody tr").length === 1);
    check("tickets: found by the Colibri number", /D-000003/.test(await page.textContent("#tk-list tbody")));
    await page.fill("#tk-q", "D-000002"); await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => /D-000002/.test(document.querySelector("#tk-list tbody").textContent));
    await page.click("#tk-list .tk-no"); await page.waitForSelector(".tk-meta");
    const meta = norm(await page.textContent(".tk-meta"));
    check("ticket: both numbers and what the Colibri export said", /Till ticket no\.\s*D-000002/.test(meta) && /Colibri receipt no\.\s*C-104240/.test(meta)
      && /Differs from Colibri: total: till 13 500 000, Colibri 13 600 000/.test(meta), meta);
    // Colibri numbers main
    await page.click('a[href="#/admin"]'); await page.waitForSelector("#screen-admin");
    await page.click("#main-colibri");
    check("main numbers: switching asks first", /Make Colibri numbers the main ones\?/.test(await page.textContent(CF)));
    const mi = await cfInfo(page);
    check("main numbers: the kit's confirm, Use Colibri numbers on a primary button, Cancel focused", mi.title === "Make Colibri numbers the main ones?" && mi.ok === "Use Colibri numbers" &&
      mi.primary && !mi.danger && mi.focus && mi.text.includes("From now on a sale cannot be posted without its Colibri receipt number"), JSON.stringify(mi));
    check("main numbers: the list of changes, Till → Colibri", rowsAre(mi, [["Main ticket numbers", "Till", "Colibri"]]), JSON.stringify(mi.rows));
    mock.state.calls.length = 0;
    await no(page);
    check("main numbers: Cancel sends nothing and keeps the till's numbers", !mock.state.calls.some((c) => c.action === "set_main_no") && (await page.getAttribute("#main-till", "aria-pressed")) === "true");
    await page.click("#main-colibri");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#main-colibri").getAttribute("aria-pressed") === "true");
    check("main numbers: the note says a sale needs the number", /cannot be posted without its Colibri receipt number/.test(await page.textContent("#main-no-note")));
    await page.click('a[href="#/sale"]');
    await addLine(page, "ZZ.00.20001");
    await toPay(page);
    await addPay(page, "cash", "18 400 000");
    check("pay: with Colibri numbers main the sale waits for the number", !(await postEnabled(page)) && /Type the Colibri receipt number/.test(await page.textContent("#why"))
      && !/optional/.test(await page.textContent('label[for="colibri-no"]')), await page.textContent("#why"));
    await page.fill("#colibri-no", "C-200001");
    check("pay: typing it frees Post", await postEnabled(page));
    await post(page);
    await waitOutcome(page, /already on sale D-000003/);
    check("pay: a number already on another sale is refused, saying which", !!(await page.$("#screen-review")));
    await page.click("#back-pay"); await page.waitForSelector("#screen-pay");
    await page.fill("#colibri-no", "C-200002");
    await post(page); await page.waitForSelector("#new-sale");
    const rc = norm(await page.textContent("#screen-receipt"));
    check("receipt: under Colibri numbers the Colibri number is shown and printed", /Ticket C-200002/.test(rc) && !/Ticket D-0000/.test(rc), rc.slice(0, 200));
    await page.click('a[href="#/tickets"]'); await page.waitForSelector("#tk-q");
    await page.fill("#tk-q", ""); await page.press("#tk-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#tk-list tbody tr").length > 2);
    check("tickets: that sale goes by its Colibri number, the till number beside it", /Till D-000004/.test(await rowOf("C-200002")), await rowOf("C-200002"));
    check("tickets: an earlier sale keeps the number it was posted under", /Colibri c-200001/.test(await rowOf("D-000003")));
    await shot(page, "colibri-tickets");
    check("colibri receipt number: no script errors", errors.length === 0, errors.join());
    await ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone from the built page.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", hash: "#/admin" });
    await page.waitForSelector("#screen-admin #mode-training");
    // back to Training
    await page.click("#mode-training");
    const ti = await cfInfo(page);
    check("admin: back to Training asks on the kit's confirm, same words, Switch to Training on a primary button, Cancel focused", ti.title === "Switch the till back to Training?" &&
      ti.text.includes("From now on, sales posted here are test sales") && ti.ok === "Switch to Training" && ti.primary && !ti.danger && ti.focus, JSON.stringify(ti));
    check("admin: back to Training's list of changes, Live → Training", rowsAre(ti, [["Till mode", "Live", "Training"]]), JSON.stringify(ti.rows));
    mock.state.calls.length = 0;
    await page.keyboard.press("Enter");                       // Enter on the focused Cancel cancels
    await page.waitForSelector(CF, { state: "detached" });
    check("admin: Enter on the focused Cancel sends nothing, the till stays Live", !mock.state.calls.some((c) => c.action === "set_mode") && mock.state.mode === "live");
    await page.click("#mode-training");
    await page.waitForSelector(CF);
    await page.keyboard.press("Escape");
    await page.waitForSelector(CF, { state: "detached" });
    check("admin: Escape sends nothing", !mock.state.calls.some((c) => c.action === "set_mode") && mock.state.mode === "live");
    await page.click("#mode-training");
    await yes(page);
    await page.waitForSelector(".training-band");
    check("admin: Switch to Training sets training", mock.state.mode === "training");
    // the till's numbers back as the main ones
    await page.click("#main-colibri");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#main-colibri").getAttribute("aria-pressed") === "true");
    await page.click("#main-till");
    const ni = await cfInfo(page);
    check("main numbers: back to the till's, the kit's confirm, Use till numbers, Cancel focused", ni.title === "Make the till's numbers the main ones?" && ni.ok === "Use till numbers" &&
      ni.primary && ni.focus && ni.text.includes("The Colibri receipt number becomes optional."), JSON.stringify(ni));
    check("main numbers: the list of changes, Colibri → Till", rowsAre(ni, [["Main ticket numbers", "Colibri", "Till"]]), JSON.stringify(ni.rows));
    mock.state.calls.length = 0;
    await no(page);
    check("main numbers: Cancel keeps Colibri's", !mock.state.calls.some((c) => c.action === "set_main_no") && (await page.getAttribute("#main-colibri", "aria-pressed")) === "true");
    await page.click("#main-till");
    await yes(page);
    await page.waitForFunction(() => document.querySelector("#main-till").getAttribute("aria-pressed") === "true");
    check("main numbers: Use till numbers sets them", mock.state.calls.some((c) => c.action === "set_main_no" && c.main === "till"));
    // Russian
    await chooseLang(page, "ru");
    await page.waitForSelector("#screen-admin #mode-live");
    await page.click("#mode-live");
    const ru = await cfInfo(page);
    const want = await page.evaluate(() => ({ title: tr("Switch the till to Live?"), ok: tr("Go Live"), rows: [[tr("Till mode"), tr("Training"), tr("Live")]] }));
    check("admin (RU): the confirm in Russian, Отмена beside the verb", ru.title === want.title && ru.ok === want.ok && ru.cancel === "Отмена" && /[а-я]/.test(ru.ok) &&
      JSON.stringify(ru.rows) === JSON.stringify(want.rows) && /[а-я]/.test(ru.rows[0][0]), JSON.stringify({ ru, want }));
    await no(page);
    check("kit confirm: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // the void's list in Russian
    const b = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000003" });
    await chooseLang(b.page, "ru");
    await b.page.waitForSelector("#screen-ticket #void");
    await b.page.click("#void");
    await b.page.fill("#void-reason", "Zz проверка.");
    await b.page.click("#void-go");
    const vr = await cfInfo(b.page);
    const vw = await b.page.evaluate(() => [tr("Ticket"), tr("Total"), tr("Back in stock"), pl(1, "piece"), tr("so'm"), tr("Void this sale")]);
    check("void (RU): the list of changes in Russian", rowsAre(vr, [[vw[0], "", "D-000001"], [vw[1], "", "24 600 000 " + vw[4]], [vw[2], "", vw[3]]]) && vr.ok === vw[5] &&
      /[а-я]/.test(vw[2]) && /[а-я]/.test(vw[3]), JSON.stringify({ rows: vr.rows, vw }));
    await no(b.page);
    await b.ctx.close();
  });

  // ---- unsaved typing (ui/unsaved.js): only the Set the total sheet with a changed value; the sale on screen keeps
  // the till's own rule (above), untouched
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await stubOut(page);
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const q = async () => { await page.waitForSelector(CF); return page.evaluate(() => { const d = document.querySelector(".kit-confirm"), t = (n) => (n ? n.textContent : "").replace(/\s+/g, " ").trim();
      return { n: document.querySelectorAll(".kit-confirm").length, title: t(d.querySelector(".kit-dlg-title")), ok: t(d.querySelector("[data-kit-ok]")), cancel: t(d.querySelector("[data-kit-cancel]")), focus: document.activeElement === d.querySelector("[data-kit-cancel]") }; }); };
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForTimeout(60);
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#screen-sale");
    await addLine(page, "2000000000031");
    await page.fill("#q", "ZZ.00.20001"); await page.press("#q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll("#lines .line").length === 2);
    check("unsaved: the sale on screen is not unsaved typing: beforeunload is not prevented", (await unloadPrevented()) === false);
    const total0 = norm(await page.textContent("#total"));
    // nothing changed: Close and Escape close at once
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    check("unsaved: Set the total, nothing changed: not dirty", (await unloadPrevented()) === false);
    await page.click("#set-total-box-close"); await page.waitForTimeout(100);
    check("unsaved: Set the total, nothing changed: Close closes at once", (await confirms()) === 0 && !(await page.$("#set-total-box")));
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.waitForTimeout(60);
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check("unsaved: Set the total, nothing changed: Escape closes at once", (await confirms()) === 0 && !(await page.$("#set-total-box")));
    // a changed value
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    const start = await valOf(page, "#set-total-in");
    await page.fill("#set-total-in", "47 000 000");
    check("unsaved: Set the total, a changed value: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#set-total-in", start.replace(/\s/g, ""));
    check("unsaved: Set the total, typed back to the same amount: not dirty (by value)", (await unloadPrevented()) === false);
    await page.fill("#set-total-in", "47 000 000");
    await page.focus("#set-total-in");
    for (const [name, how] of [["its Close", () => page.click("#set-total-box-close")], ["Escape", () => page.keyboard.press("Escape")],
      ["its scrim", () => page.mouse.click(10, 10)]]) {
      await how();
      const i = await q();
      check("unsaved: Set the total: " + name + " asks once, with the kit's question", kitQ(i) && (await confirms()) === 1, JSON.stringify(i));
      await no(page);
      check("unsaved: Set the total: Stay on " + name + " keeps the sheet, the value and the focus", !!(await page.$("#set-total-box")) && (await valOf(page, "#set-total-in")) === "47 000 000"
        && (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "set-total-in");
    }
    await page.click("#set-total-box-close"); await q(); await yes(page);
    await page.waitForSelector("#set-total-box", { state: "detached" });
    check("unsaved: Set the total: Leave closes it, the total is as it was", norm(await page.textContent("#total")) === total0 && (await unloadPrevented()) === false && (await page.$$("#lines .line")).length === 2);
    // Cancel is the explicit discard: with a changed value it closes at once, nothing is applied, nothing is asked
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000");
    await page.click("#set-total-box .modal-foot .btn:not(.primary)"); await page.waitForTimeout(100);
    check("unsaved: Set the total: Cancel with a changed value closes at once, nothing applied, no question", (await confirms()) === 0 && !(await page.$("#set-total-box"))
      && norm(await page.textContent("#total")) === total0 && (await unloadPrevented()) === false);
    // the browser's Back with a changed value
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Set the total: Back asks once", kitQ(await q()));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Set the total: Stay on Back keeps the address, the history and the value", afterStay.hash === before.hash && afterStay.len === before.len && (await valOf(page, "#set-total-in")) === "47 000 000", JSON.stringify({ before, afterStay }));
    await page.goBack().catch(() => {});
    await q(); await yes(page);
    await page.waitForFunction(() => location.hash === "#/tickets"); await page.waitForTimeout(150);
    check("unsaved: Set the total: Leave on Back closes it and goes where one Back would have gone", !(await page.$("#set-total-box")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // the sale is still there: the sheet's Leave drops only the typed total
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#screen-sale");
    check("unsaved: the sale is untouched by the sheet's Leave", (await page.$$("#lines .line")).length === 2 && norm(await page.textContent("#total")) === total0);
    // the sheet's scrim covers the bar and the tabs: a click is sent to the element itself, as Enter on it would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    // a tab with the sheet changed: the kit's question once, never the till's
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000"); await page.focus("#set-total-in");
    await tap("a.kit-tab[href='#/tickets']");
    check("unsaved: Set the total: a tab asks once, with the kit's question", kitQ(await q()) && (await confirms()) === 1);
    await no(page);
    check("unsaved: Set the total: Stay on a tab keeps the sheet, the value and the till", !!(await page.$("#set-total-box")) && (await valOf(page, "#set-total-in")) === "47 000 000" && (await page.evaluate(() => location.hash)) === "#/sale");
    await tap("a.kit-tab[href='#/tickets']"); await q(); await yes(page);
    await page.waitForFunction(() => location.hash === "#/tickets"); await page.waitForTimeout(300);
    check("unsaved: Set the total: Leave on a tab goes there with no second question", (await confirms()) === 0 && !(await page.$("#set-total-box")) && (await unloadPrevented()) === false);
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#screen-sale");
    check("unsaved: the sale is untouched by Leave on a tab", (await page.$$("#lines .line")).length === 2 && norm(await page.textContent("#total")) === total0);
    // applied: nothing asks
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "47 000 000"); await page.click("#set-total-ok");
    await page.waitForSelector("#set-total-box", { state: "detached" });
    check("unsaved: Set the total applied: nothing is dirty", (await unloadPrevented()) === false && /47 000 000/.test(norm(await page.textContent("#total"))));
    // a refused value keeps it dirty
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "99 000 000"); await page.click("#set-total-ok");
    check("unsaved: Set the total refused: still dirty", !!(await page.$("#set-total-err:not([hidden])")) && (await unloadPrevented()) === true);
    await page.click("#set-total-box-close");
    check("unsaved: Set the total refused: Close still asks", kitQ(await q()));
    await yes(page); await page.waitForSelector("#set-total-box", { state: "detached" });
    // the wordmark with the sheet changed and lines on the sale: the kit's question, then the till's own. The typed total
    // goes only once the till is left: Stay on the till's question keeps the sheet and the value.
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "48 000 000"); await page.focus("#set-total-in");
    await tap(".kit-head a.kit-brand");
    check("unsaved: the wordmark: the kit's question first", kitQ(await q()));
    await yes(page);
    await page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    check("unsaved: the wordmark: then the till asks, one question at a time", (await confirms()) === 1);
    await no(page); await page.waitForTimeout(150);
    check("unsaved: Stay on the till's question keeps the till, the sheet and the typed total", page.url().startsWith(PAGE_URL) && !!(await page.$("#set-total-box"))
      && (await valOf(page, "#set-total-in")) === "48 000 000" && (await page.$$("#lines .line")).length === 2 && (await unloadPrevented()) === true);
    await tap(".kit-head a.kit-brand");
    check("unsaved: the wordmark again: the kit's question", kitQ(await q()));
    await yes(page);
    await page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    await yes(page);
    await page.waitForURL(ROOT);
    check("unsaved: Leave on both questions goes to the landing page", page.url() === ROOT, page.url());
    // Lock with the sheet changed: the kit's question once, never the till's
    await page.goto(PAGE_URL); await page.waitForSelector("#q");
    await addLine(page, "2000000000031");
    await page.click("#set-total"); await page.waitForSelector("#set-total-in");
    await page.fill("#set-total-in", "1 000"); await page.focus("#set-total-in");
    const lock = async () => {
      if (await page.$("header.kit-head [data-part=lock]")) return tap("header.kit-head [data-part=lock]");
      await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap("#kit-menu [data-part=lock]");
    };
    await lock();
    check("unsaved: Set the total: Lock asks once, with the kit's question", kitQ(await q()) && (await confirms()) === 1);
    await no(page);
    check("unsaved: Set the total: Stay on Lock keeps the sheet and the value", !!(await page.$("#set-total-box")) && (await valOf(page, "#set-total-in")) === "1 000" && (await page.evaluate(() => !S.locked)));
    await lock(); await q(); await yes(page);
    await handedOver(page); await page.waitForTimeout(300);
    check("unsaved: Set the total: Leave on Lock locks with no second question", (await confirms()) === 0 && (await page.evaluate(() => S.locked)) && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- opened from another tool's page, and the link to the client (ui/back.js)
  await run("cross-tool", async () => {
    const CRM = ROOT + "crm/", T4 = "#/ticket/30000000-0000-4000-8000-000000000004", TO = PAGE_URL + T4, FROM = CRM + "#DLD-9001";
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
    // the other tool is a blank page under the same made-up address (the tab's sessionStorage is shared with it)
    await page.route(CRM + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" }));
    const arrive = async (thing) => {
      await page.goto(FROM);
      await page.evaluate(([to, thing]) => {
        if (thing) sessionStorage.setItem("delardi_back", JSON.stringify({ from: "crm", thing, steps: 1, to, len: history.length + 1, at: Date.now() }));
        else sessionStorage.removeItem("delardi_back");
        location.assign(to);
      }, [TO, thing]);
      await page.waitForURL(TO);
      await page.waitForSelector("#screen-ticket .tk-meta");
    };
    const aside = async () => norm(await page.textContent("#screen-ticket .sheet-head .aside"));
    await arrive("client");
    check("cross-tool: a ticket opened from a client's page: Back to client", (await aside()) === "← Back to client" && !!(await page.$("#tk-back")), await aside());
    const box = await page.$eval("#tk-back", (b) => { const r = b.getBoundingClientRect(), cs = getComputedStyle(b); return [r.height, cs.borderRadius, cs.boxShadow]; });
    check("cross-tool: the button is 44 px, square, no shadow", box[0] >= 44 && box[1] === "0px" && box[2] === "none", JSON.stringify(box));
    await chooseLang(page, "ru"); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: Russian: «Назад к клиенту»", (await aside()) === "← Назад к клиенту", await aside());
    await chooseLang(page, "en"); await page.waitForSelector("#screen-ticket .tk-meta");
    await page.reload(); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: after a refresh the way back is still there", (await aside()) === "← Back to client", await aside());
    // further inside the till: the list of tickets, then a ticket: the normal way out
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForSelector("#tk-list .tk-row");
    await page.evaluate((h) => { location.hash = h; }, T4); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: a ticket opened inside the till has ← Tickets", (await aside()) === "← Tickets" && !(await page.$("#tk-back")), await aside());
    await page.goBack(); await page.goBack(); await page.waitForSelector("#tk-back");
    await page.click("#tk-back"); await page.waitForURL(FROM);
    check("cross-tool: Back to client returns to the client's page", page.url() === FROM, page.url());
    // the second trip: the client's page still has the steps ahead of it, so the same link replaces them and the history does not grow
    const len2 = await page.evaluate(() => history.length);
    await page.evaluate(([to, from, thing]) => {
        sessionStorage.setItem("delardi_back", JSON.stringify({ from, thing, steps: 1, to, len: history.length + 1, at: Date.now(), ref: location.href }));
        location.assign(to);
      }, [TO, "crm", "client"]);
    await page.waitForURL(TO); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: the same link a second time (the history no longer): Back to client again", (await aside()) === "← Back to client" && (await page.evaluate(() => history.length)) <= len2, await aside());
    await page.click("#tk-back"); await page.waitForURL(FROM);
    check("cross-tool: and the second trip returns to the client's page too", page.url() === FROM, page.url());
    // no mark, and a mark that does not fit
    await arrive(null);
    check("cross-tool: opened with no mark: ← Tickets", (await aside()) === "← Tickets", await aside());
    await page.goto(FROM);
    await page.evaluate((to) => { sessionStorage.setItem("delardi_back", JSON.stringify({ from: "crm", thing: "client", steps: 1, to, len: history.length, at: Date.now() })); location.assign(to); }, TO);
    await page.waitForURL(TO); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: a mark that does not fit: ← Tickets, and the mark is gone", (await aside()) === "← Tickets" && (await page.evaluate(() => sessionStorage.getItem("delardi_back"))) === null, await aside());
    // leaving: the ticket's client opens the client's page in the CRM, in the same tab, with the mark
    const link = await page.$eval(".tk-meta a.tk-client-link", (a) => { const r = a.getBoundingClientRect(); return [a.getAttribute("href"), a.getAttribute("target"), r.height, a.textContent]; });
    check("cross-tool: the ticket's client is a link to the CRM, 44 px high, same tab", link[0] === "../crm/#DLD-9001" && link[1] === null && link[2] >= 44 && /DLD-9001/.test(link[3]), JSON.stringify(link));
    const len = await page.evaluate(() => history.length);
    await page.click(".tk-meta a.tk-client-link"); await page.waitForURL(FROM);
    const mark = await page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    check("cross-tool: the link writes the mark (from the till, a ticket)", !!mark && mark.from === "registry" && mark.thing === "ticket" && mark.to === FROM && mark.len === len + 1, JSON.stringify(mark));
    await page.goBack(); await page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: Back from the CRM shows the ticket again", /#\/ticket\/30000000-0000-4000-8000-000000000004$/.test(page.url()));
    // with a sale on screen the till asks before it is left
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#q");
    await addLine(page, "2000000000031");
    await page.evaluate((h) => { location.hash = h; }, T4); await page.waitForSelector(".tk-meta a.tk-client-link");
    await page.evaluate(() => sessionStorage.removeItem("delardi_back"));
    await page.click(".tk-meta a.tk-client-link");
    await page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    await no(page);
    check("cross-tool: with a sale on screen the link asks Leave the till?; Stay stays, with no mark", /#\/ticket\//.test(page.url()) && (await page.evaluate(() => sessionStorage.getItem("delardi_back"))) === null
      && (await page.evaluate(() => S.sale.lines.length)) === 1);
    check("cross-tool: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // a person without the CRM right: the client stays plain text
    const b = await setup(browser, { width: 1024, height: 768 }, { login: false, hash: T4 });
    await login(b.page, "nocrm"); await b.page.waitForSelector("#screen-ticket .tk-meta");
    check("cross-tool: without the CRM right the client is not a link", !(await b.page.$(".tk-meta a.tk-client-link")));
    await b.ctx.close();
  });

  // ---------------------------------------------- wave 4.2a: price, reason, 40%, review
  // GUARD_SHOTS: a folder for the slice's screenshots (sale with a line above 10%, the review; 1280 EN and 390 RU).
  const GUARD_SHOTS = process.env.GUARD_SHOTS || "";
  // the whole screen in one picture: the viewport is made as tall as the page for the shot (the bar and the sale's foot
  // are sticky, so a full-page capture of a shorter viewport would draw them over the middle), then put back
  const gshot = async (page, name) => {
    if (!GUARD_SHOTS) return;
    fs.mkdirSync(GUARD_SHOTS, { recursive: true });
    const vp = page.viewportSize(), hh = await page.evaluate(() => document.documentElement.scrollHeight);
    if (hh > vp.height) { await page.setViewportSize({ width: vp.width, height: hh }); await page.waitForTimeout(100); }
    await page.screenshot({ path: path.join(GUARD_SHOTS, name + ".png") });
    if (hh > vp.height) await page.setViewportSize(vp);
  };
  const appText = (page) => page.evaluate(() => document.querySelector("#app").innerText);
  const stray = (txt) => /\bnull\b|\bundefined\b|NaN|\[object/.test(txt);
  const discOn = async (page, i, pct) => { const s = `#lines .line:nth-child(${i}) input.l-disc`; await page.fill(s, pct); await page.dispatchEvent(s, "change"); };
  await run("guardrails: a seller without Manage the till", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" });
    await addLine(page, "2000000000031");
    await addLine(page, "ZZ.00.20001");
    check("guard: the line shows the Inventory price; there is nothing to type it in", norm(await lineText(page, 2, ".l-price-v")) === "18 400 000" &&
      (await page.$$("#lines input")).length === 2 && /Inventory/.test(await page.getAttribute("#lines .line:nth-child(1) .l-price-v", "title")));
    check("guard: at 0% no reason box and no 40% message", !(await page.isVisible("#discount-reason")) && !(await page.isVisible("#over40")));
    await discOn(page, 1, "15");
    check("guard: above 10% the reason box shows, Payment waits, the line under the total says why",
      await page.isVisible("#discount-reason") && (await page.$eval("#to-pay", (b) => b.disabled)) && norm(await page.textContent("#sale-why")) === "Write why the discount is above 10%.");
    check("guard: the box says the administrator sees it", /administrator sees it/.test(await page.textContent("#reason-box")));
    await page.fill("#discount-reason", "Zz birthday of a regular client");
    check("guard: with a reason, Payment is free", !(await page.$eval("#to-pay", (b) => b.disabled)));
    await discOn(page, 2, "45");
    check("guard: above 40% the plain message shows for a person without the right, Payment stays open",
      await page.isVisible("#over40") && norm(await page.textContent("#over40")) === "A discount above 40% can be posted only by the administrator. You can still suspend this sale." &&
      !(await page.$eval("#to-pay", (b) => b.disabled)));
    check("guard: no stray null or undefined on the sale", !stray(await appText(page)), await appText(page));
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#walk-in");
    // payment and the review: Post is held, with the same message
    await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
    const total = await page.evaluate(() => saleTotal());
    check("guard: the total is the Inventory prices less the discounts", total === mock.netOf(31500000, "15") + mock.netOf(18400000, "45"), String(total));
    await addPay(page, "cash", String(total));
    check("guard: the payment shows the 40% message too", await page.isVisible("#screen-pay #over40"));
    await toReview(page);
    const rv = norm(await page.textContent("#screen-review"));
    check("review: pieces, list prices, discounts, nets, the reason, total, seller, client, payment",
      (await page.$$("#review-lines tbody tr")).length === 2 && /Messika · Move Uno Pavé Ring/.test(rv) && /ZZ\.00\.30001/.test(rv) && /31 500 000/.test(rv) && /18 400 000/.test(rv) &&
      /15%/.test(rv) && /45%/.test(rv) && rv.includes(fmtN(mock.netOf(31500000, "15"))) && rv.includes(fmtN(mock.netOf(18400000, "45"))) &&
      norm(await page.textContent("#review-reason dd")) === "Zz birthday of a regular client" && norm(await page.textContent("#review-total")).startsWith(fmtN(total)) &&
      norm(await page.textContent("#review-seller dd")) === "Zz Rep A." && norm(await page.textContent("#review-client dd")) === "Walk-in" &&
      /Cash/.test(await page.textContent("#review-pays")) && norm(await page.textContent("#review-pays")).includes(fmtN(total)), rv);
    check("review: Post is disabled for a person without Manage the till, saying why",
      (await page.$eval("#post", (b) => b.disabled)) && /can be posted only by the administrator/.test(await page.textContent("#screen-review #over40")) &&
      (await page.$$("#screen-review #over40")).length === 1 && norm(await page.textContent("#review-why")) === "");
    check("review: no stray null or undefined", !stray(await appText(page)), await appText(page));
    await gshot(page, "review-over-40pct-no-right-1280-en");
    // Back keeps everything
    await page.click("#back"); await page.waitForSelector("#screen-sale");
    check("review: Back returns to the sale with everything kept",
      (await page.$$("#lines .line")).length === 2 && (await valOf(page, "#lines .line:nth-child(1) input.l-disc")) === "15" && (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "45" &&
      (await valOf(page, "#discount-reason")) === "Zz birthday of a regular client" && (await valOf(page, "#seller")) === "Zz Rep A." &&
      (await page.getAttribute("#walk-in", "aria-pressed")) === "true" && (await page.evaluate(() => S.sale.payments.length)) === 1);
    // a person without the right can still suspend, resume and edit such a sale
    mock.state.calls.length = 0;
    await page.click("#suspend");
    await page.waitForFunction(() => S.sale.lines.length === 0);
    const susp = mock.state.calls.find((c) => c.action === "suspend");
    check("guard: Suspend works above 40%, with the reason and the Inventory prices", !!susp && susp.sale.discount_reason === "Zz birthday of a regular client" &&
      susp.sale.lines[0].price_uzs === 31500000 && susp.sale.lines[1].discount_pct === 45, JSON.stringify(susp && susp.sale));
    await page.click("#suspended"); await page.waitForSelector(".draft-resume");
    await page.click(".draft-resume"); await page.waitForFunction(() => S.sale.lines.length === 2);
    await page.waitForSelector("#discount-reason");
    check("guard: Resume brings back the reason and the discounts", (await valOf(page, "#discount-reason")) === "Zz birthday of a regular client" &&
      (await valOf(page, "#lines .line:nth-child(2) input.l-disc")) === "45" && await page.isVisible("#over40"));
    await discOn(page, 2, "30");
    check("guard: at 40% or under the message goes", !(await page.isVisible("#over40")));
    await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
    await page.evaluate(() => { S.sale.payments = [{ method: "cash", card_type: null, amount: saleTotal() }]; renderAll(); });
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post");
    check("guard: the post carries the reason once, the Inventory prices and the draft", !!sent && sent.sale.discount_reason === "Zz birthday of a regular client" &&
      sent.sale.lines.every((l, i) => l.price_uzs === [31500000, 18400000][i]) && sent.sale.draft_id > 0, JSON.stringify(sent && sent.sale));
    check("guard: the reason is not on the receipt", !/birthday/.test(await page.textContent("#screen-receipt")));
    const tid = mock.state.tickets[mock.state.tickets.length - 1].ticket.ticket_id;
    await page.evaluate((id) => { location.hash = "#/ticket/" + id; }, tid);
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("guard: the ticket view shows the reason", /Discount reason\s*Zz birthday of a regular client/.test(norm(await page.textContent("#screen-ticket .tk-meta"))), norm(await page.textContent("#screen-ticket .tk-meta")));
    check("guard: the receipt text has no reason", !/birthday/.test(mock.state.tickets[mock.state.tickets.length - 1].ticket.receipt_text));
    check("guard (rep): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("guardrails: the administrator, a changed price, no price", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await addLine(page, "2000000000031");
    await discOn(page, 1, "50");
    check("guard: with Manage the till no 40% message", !(await page.isVisible("#over40")));
    await page.fill("#discount-reason", "Zz display piece");
    await toPay(page);
    await addPay(page, "cash", String(mock.netOf(31500000, "50")));
    await toReview(page);
    check("review: Post is open for the administrator", !(await page.$eval("#post", (b) => b.disabled)) && norm(await page.textContent("#review-why")) === "");
    await page.click("#post"); await page.waitForSelector("#screen-receipt .receipt");
    check("guard: the administrator posts above 40%", mock.state.tickets.some((x) => x.ticket.discount_reason === "Zz display piece"));
    // the price changed in Inventory while the piece was on the sale: refused, saying so, the sale kept
    await page.click("#new-sale"); await page.waitForSelector("#screen-sale");
    await addLine(page, "ZZ.00.20001");
    mock.repriceBehind("ZZ.00.20001", 19000000);
    await toPay(page);
    await addPay(page, "cash", "18 400 000");
    await post(page);
    await waitOutcome(page, /in Inventory/);
    check("guard: a price changed in Inventory is refused with a plain sentence, the review kept",
      /The price of piece ZZ\.00\.20001 is 19 000 000 so'm in Inventory\. Remove the piece and add it again\./.test(await outcomeText(page)) && !!(await page.$("#screen-review")), await outcomeText(page));
    // a piece without a price cannot go on
    await page.click("#back"); await page.waitForSelector("#screen-sale");
    await page.click("#lines .line:nth-child(1) .l-x");
    await addLine(page, "ZZ.00.70001");
    check("guard: a piece without a price says so and holds Payment back", norm(await lineText(page, 1, ".l-price-v")) === "no price" &&
      (await page.$eval("#to-pay", (b) => b.disabled)) && /no price in Inventory/.test(await page.textContent("#sale-why")));
    check("guard (admin): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("guardrails: contract", async () => {
    mock.reset();
    const tok = mock.signIn("rep").token, p = mock.state.pieces.find((x) => x.serial === "ZZ.00.30001");
    const sale = (pct, reason, price) => ({ walk_in: true, seller: "Zz Rep A.", discount_reason: reason, lines: [{ piece_id: p.piece_id, price_uzs: price || 31500000, discount_pct: pct }],
      payments: [{ method: "cash", amount: mock.netOf(price || 31500000, String(pct)) }] });
    let [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(12) });
    check("contract: above 10% without a reason is refused", s === 400 && /needs a reason/.test(b.error), JSON.stringify(b));
    [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(41, "Zz") });
    check("contract: above 40% without Manage the till is refused", s === 403 && /Only the administrator/.test(b.error), JSON.stringify(b));
    [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(0, null, 30000000) });
    check("contract: a typed price is refused", s === 409 && /in Inventory/.test(b.error), JSON.stringify(b));
    [s, b] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: sale(40, "Zz") });
    check("contract: 40% exactly with a reason posts for anyone", s === 200, JSON.stringify(b));
  });
  // every width, English and Russian: the sale with a line above 10% (and above 40%, no right) and the review
  for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
    for (const lang of ["en", "ru"]) {
      await run(`guardrails layout ${w} ${lang}`, async () => {
        const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "rep" });
        if (lang === "ru") await chooseLang(page, "ru");
        await addLine(page, "2000000000031");
        await addLine(page, "ZZ.00.20001");
        await discOn(page, 1, "15");
        await discOn(page, 2, "45");
        await page.fill("#discount-reason", lang === "ru" ? "Zz день рождения постоянного клиента" : "Zz birthday of a regular client");
        await page.selectOption("#seller", "Zz Rep A.");
        await page.click("#walk-in");
        const L = `${w} ${lang}: `;
        const label = norm(await page.textContent("#reason-box .lbl"));
        check(L + "the reason box and the 40% message, in the screen's language", await page.isVisible("#discount-reason") && await page.isVisible("#over40") &&
          (lang === "ru" ? label === "Почему скидка больше 10%?" && /только администратор/.test(await page.textContent("#over40")) : label === "Why is the discount above 10%?"), label);
        check(L + "sale: no sideways scroll", await noHScroll(page));
        check(L + "sale: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "sale: the reason box is at least 44 px high", await page.$eval("#discount-reason", (n) => n.getBoundingClientRect().height >= 44));
        check(L + "sale: no stray null or undefined", !stray(await appText(page)), await appText(page));
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) await gshot(page, `sale-over-10pct-${w}-${lang}`);
        await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
        await page.evaluate(() => { S.sale.payments = [{ method: "card", card_type: "humo", amount: saleTotal() }]; renderAll(); });
        await toReview(page);
        const head = norm(await page.textContent("#screen-review h1"));
        check(L + "review: the heading in the screen's language", head === (lang === "ru" ? "Проверьте продажу" : "Review the sale"), head);
        check(L + "review: Post in the screen's language, held back by the 40% rule", norm(await page.textContent("#post")) === (lang === "ru" ? "Провести продажу" : "Post sale") &&
          (await page.$eval("#post", (b) => b.disabled)));
        check(L + "review: no sideways scroll", await noHScroll(page));
        check(L + "review: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "review: no stray null or undefined", !stray(await appText(page)), await appText(page));
        check(L + "review: every line's list price, discount and net are on screen", await page.$$eval("#review-lines tbody tr", (rs) => rs.every((r) => {
          const tds = [...r.querySelectorAll("td")], rr = r.getBoundingClientRect();
          return tds.length === 4 && tds.every((d) => { const b = d.getBoundingClientRect(); return b.width > 0 && b.right <= window.innerWidth + 1 && b.top >= rr.top - 1 && b.bottom <= rr.bottom + 1; }); })));
        check(L + "review: the lines do not overlap one another", await page.$$eval("#review-lines tbody tr", (rs) => rs.every((r, i) => i === 0 || r.getBoundingClientRect().top >= rs[i - 1].getBoundingClientRect().bottom - 1)));
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) await gshot(page, `review-${w}-${lang}`);
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  // ---------------------------------------------- wave 4.2b: View in CRM keeps the sale; the post right opens a ticket; notes
  await run("view in CRM keeps the sale", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    // the CRM's page, as a stand-in: its own Back steps back in the history (ui/back.js kitBackGo)
    await page.route(ROOT + "crm/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>crm</title><p id=crm>CRM</p>" }));
    await addLine(page, "2000000000031");
    await addLine(page, "ZZ.00.20001");
    await page.selectOption("#seller", "Zz Rep B.");
    await openSokolova(page);
    const a = await page.$("#client-card a.cc-crm");
    check("view in CRM: opens in the same tab (no target), at the CRM's card", (await a.getAttribute("target")) === null && /^\.\.\/crm\/#DLD-9001$/.test(await a.getAttribute("href")));
    await page.click("#client-card .cc-crm");
    await page.waitForURL(ROOT + "crm/#DLD-9001");
    const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_kept_sale") || "null"));
    const mark = await page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    check("view in CRM: the sale was set aside in this tab", kept && kept.sale.lines.length === 2 && kept.sale.seller === "Zz Rep B.", JSON.stringify(kept));
    check("view in CRM: the way back was marked for the CRM page (from the till)", mark && mark.from === "registry" && /crm\/#DLD-9001$/.test(mark.to), JSON.stringify(mark));
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref && document.querySelectorAll("#lines .line").length === 2);
    check("view in CRM: back in the till, the sale is as it was", await page.evaluate(() => S.sale.lines.map((l) => l.serial).join() === "ZZ.00.30001,ZZ.00.20001" && S.sale.seller === "Zz Rep B."));
    check("view in CRM: what was set aside is used once", await page.evaluate(() => sessionStorage.getItem("sales_kept_sale") === null));
    // with a client chosen and a new client held, both come back too
    await holdNew(page, "Zz Round Trip");
    await openSokolova(page);
    await page.click("#client-card .cc-crm");
    await page.waitForURL(ROOT + "crm/#DLD-9001");
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref && document.querySelectorAll("#lines .line").length === 2);
    check("view in CRM: a held new client comes back with the sale", await page.evaluate(() => S.sale.new_client && S.sale.new_client.name === "Zz Round Trip"));
    check("view in CRM: only the page, the APIs and the CRM page are asked", foreign.length === 0, foreign.join(" "));
    check("view in CRM: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("post right alone opens a ticket", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "poster", hash: "#/ticket/30000000-0000-4000-8000-000000000004" });
    await page.waitForSelector("#screen-ticket .tk-meta");
    const txt = norm(await page.textContent("#screen-ticket"));
    check("poster: the ticket the CRM's Ticket button points to opens (D-000002)", /D-000002/.test(txt) && !/cannot look up sales/.test(txt), txt);
    check("poster: no Tickets tab; the way out is the sale", !(await page.$('.kit-tabs a[href="#/tickets"]')) && norm(await page.textContent("#screen-ticket .aside")) === "← New sale");
    check("poster: the note shows with the Clients right", /Note Zz gift for her sister, wrapped/i.test(norm(await page.innerText("#screen-ticket .tk-meta"))));
    // the client panel's purchase opens it as well
    await page.goto(PAGE_URL + "#/sale");
    await page.waitForSelector("#screen-sale");
    await addLine(page, "2000000000031");
    await openSokolova(page);
    check("poster: the purchase with a ticket is a link", (await page.$$("#client-card .purchase.link")).length === 1);
    check("poster: no + New client without the CRM edit right", !(await page.$("#new-client")));
    check("poster: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // neither view nor post: still refused
    const t2 = await setup(browser, { width: 1024, height: 768 }, { login: false });
    const [st] = mock.handle({ action: "ticket", token: mock.signIn("none").token, ticket_id: "30000000-0000-4000-8000-000000000004" });
    check("nobody: the ticket stays closed without view and post", st === 403);
    await t2.ctx.close();
  });

  await run("ticket notes for the Clients right only", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/ticket/30000000-0000-4000-8000-000000000004" });
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("notes: with the Clients right the note shows", /Note Zz gift for her sister, wrapped/i.test(norm(await page.innerText("#screen-ticket .tk-meta"))), norm(await page.innerText("#screen-ticket .tk-meta")));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "nocrm", hash: "#/ticket/30000000-0000-4000-8000-000000000004" }));
    const answers = [];
    page.on("response", async (r) => { if (r.url() === API) { try { answers.push(await r.text()); } catch (e) { /* ignore */ } } });
    await page.reload();
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("notes: without the Clients right no note on the page", !/Zz gift|\bnote\b/i.test(norm(await page.innerText("#screen-ticket"))));
    check("notes: and none in the service's answer", answers.some((x) => /"ticket_no":"D-000002"/.test(x)) && !answers.some((x) => /Zz gift/.test(x)), answers.length);
    check("notes: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The new screens at every width, EN and RU; the slice's screenshots (W42B_SHOTS: the resume list and the review with a new client)
  const W42B_SHOTS = process.env.W42B_SHOTS || "";
  const bshot = async (page, name) => {
    if (!W42B_SHOTS) return;
    fs.mkdirSync(W42B_SHOTS, { recursive: true });
    await page.evaluate(() => document.querySelector("#toast").classList.remove("show"));   // the toast is not part of the screen
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(W42B_SHOTS, name + ".png") });
  };
  for (const w of [360, 390, 768, 1024, 1280]) {
    for (const lang of ["en", "ru"]) {
      await run(`4.2b screens ${w} ${lang}`, async () => {
        const L = `${w} ${lang}: `;
        const { ctx, page, errors } = await setup(browser, { width: w, height: w < 600 ? 844 : 800 }, { mode: "live" });
        if (lang === "ru") await chooseLang(page, "ru");
        // two suspended sales, one by another person with a client on file, one with a new client
        await addLine(page, "2000000000031");
        await page.selectOption("#seller", "Zz Rep A.");
        await holdNew(page, "Zz Ахмедова Дилноза", "+998 93 111 22 33");
        await page.click("#suspend");
        await page.waitForFunction(() => S.drafts && S.drafts.length === 1);
        mock.state.drafts.push({ draft_id: 20, mode: "live", created_by: "Zz Rep B.", created_at: "2026-11-15T09:05:00Z", client_id: "DLD-9002", walk_in: false,
          seller: "Zz Rep B.", new_client: null, lines: [{ piece_id: mock.state.pieces.find((p) => p.serial === "ZZ.00.40001").piece_id, price_uzs: 245000000, discount_pct: 10, net_uzs: null, seller: null },
            { piece_id: mock.state.pieces.find((p) => p.serial === "ZZ.00.80001").piece_id, price_uzs: 99000000, discount_pct: 0, net_uzs: null, seller: null }] });
        await page.click("#suspended");
        await page.waitForFunction(() => document.querySelectorAll("#drafts .draft").length === 2);
        const list = norm(await page.innerText("#drafts"));
        check(L + "list: in the screen's language", lang === "ru" ? /Отложил\(а\) Zz Rep B\./.test(list) && /Новый клиент: Zz Ахмедова Дилноза/.test(list) && /2 изделия/.test(list)
          : /Suspended by Zz Rep B\./.test(list) && /New client: Zz Ахмедова Дилноза/.test(list) && /2 pieces/.test(list), list);
        check(L + "list: no sideways scroll", await noHScroll(page));
        check(L + "list: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "list: no stray null or undefined", !/\bnull\b|\bundefined\b|NaN/.test(list), list);
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) await bshot(page, `resume-list-${w}-${lang}`);
        // resume the one with the new client, and review it
        await page.click(`#drafts .draft:not([data-draft="20"]) .draft-resume`);
        await page.waitForFunction(() => S.sale.draft_id !== null && S.sale.new_client);
        await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
        await page.evaluate(() => { S.sale.payments = [{ method: "card", card_type: "humo", amount: saleTotal() }]; renderAll(); });
        await toReview(page);
        const rv = norm(await page.innerText("#screen-review"));
        check(L + "review: the new client and when it is saved, in the screen's language", lang === "ru"
          ? /Zz Ахмедова Дилноза · Новый клиент/.test(rv) && /сохранится в клиентской базе, когда вы нажмёте «Провести продажу»/.test(rv)
          : /Zz Ахмедова Дилноза · New client/.test(rv) && /New client, saved in the CRM when you press Post sale\./.test(rv), rv);
        check(L + "review: no sideways scroll", await noHScroll(page));
        check(L + "review: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        if ((w === 1280 && lang === "en") || (w === 390 && lang === "ru")) {
          const vp = page.viewportSize(), hh = await page.evaluate(() => document.documentElement.scrollHeight);
          if (hh > vp.height) await page.setViewportSize({ width: vp.width, height: hh });
          await bshot(page, `review-new-client-${w}-${lang}`);
          await page.setViewportSize(vp);
        }
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  /* ========================================= slice 6.0, U1-1: the posting outcome (step A)
     Usability_U1_Plan_20Dec2026.md, "U1-1 Till". The till never posts an uncertain sale a second time, and a search that
     finds nothing never turns that sale back into a postable one. Mock answers only; every ticket is invented. */
  const CORS = { "Access-Control-Allow-Origin": "*" };
  // Every post request passes here first. how(body, n) (may be async) says what happens to the n-th one: "pass" (the
  // stand-in answers), "hold" (kept until tap.release), "abort" (the connection is cut, nothing posted), "commit-abort"
  // (the stand-in posts it, then the answer is lost), or { status, body } (that raw answer, nothing posted).
  async function postTap(page, how) {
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
  // One action of the API answered by `answer(body)` (null: as usual).
  async function tapAction(page, action, answer) {
    await page.route(API, async (r) => {
      let b = {};
      try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* ignore */ }
      const a = b.action === action ? answer(b) : null;
      if (!a) return r.fallback();
      return r.fulfill({ status: a.status, contentType: "application/json", headers: CORS, body: a.body });
    });
  }
  const UNKNOWN_EN = "Sale status unknown. Do not post it again until Tickets has been checked.";
  const UNKNOWN_RU = "Статус продажи неизвестен. Не проводите продажу повторно, пока не проверите Чеки.";
  const lastTicket = () => mock.state.tickets[mock.state.tickets.length - 1];
  const cloneTicket = (x, patch) => { const c = JSON.parse(JSON.stringify(x)); Object.assign(c.ticket, patch); mock.state.tickets.push(c); return c; };
  const tid = (n) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const attemptIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_post_attempt") || "null"));
  const casesIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_open_cases") || "null"));
  const posts = () => mock.state.calls.filter((c) => c.action === "post").length;   // what reached the stand-in
  const unknownNow = (page) => page.waitForSelector("#post-outcome.unknown");
  const checkDone = (page) => page.waitForFunction(() => S.check && S.check.state !== "running");
  const bandText = (page) => page.textContent("#check-band").then(norm);
  const ids = (page, sel) => page.$$eval(sel, (ns) => ns.map((n) => n.id).join());
  async function yesClock(page) { await page.waitForSelector(CF + " [data-kit-ok]"); await page.clock.fastForward(400); await page.click(CF + " [data-kit-ok]"); }
  async function readyToPost(page) { await addLine(page, "2000000000031"); await toPay(page); await addPay(page, "cash", "31 500 000"); await toReview(page); }
  // Live, posted by the stand-in and the answer lost: status unknown, with one ticket that agrees.
  async function lostAfterPosting(opts = {}) {
    const s = await setup(browser, opts.vp || { width: 1024, height: 768 }, Object.assign({ mode: "live" }, opts));
    const tap = await postTap(s.page, opts.how || "commit-abort");
    if (opts.before) await opts.before(s.page);
    await readyToPost(s.page);
    await s.page.click("#post");
    await unknownNow(s.page);
    return Object.assign(s, { tap, sent: lastTicket() });
  }
  async function runCheckUI(page) {
    await page.click("#oc-check");
    await page.waitForSelector("#screen-tickets #check-band");
    await checkDone(page);
    return bandText(page);
  }
  // U1-1 review P2-3: in Live, the hand-off is offered only once a check of this attempt has finished
  async function checkThenBack(page) {
    await runCheckUI(page);
    await page.click("#oc-back");
    await page.waitForSelector("#screen-review #post-outcome.unknown");
  }
  const unloadAsks = (page) => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });

  await run("u1 refusal stays", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    mock.sellBehind("ZZ.00.30001");
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    await page.clock.fastForward(11000);
    const t = await outcomeText(page);
    check("u1 refused: the refusal is still beside the total after 10 s, saying this attempt was not posted",
      /piece ZZ\.00\.30001 is not in stock/.test(t) && /This attempt was not posted\./.test(t) && !!(await page.$("#review-total + .ps-block + #post-outcome")), t);
    check("u1 refused: not in a toast", !(await page.$eval("#toast", (n) => n.classList.contains("show") && /not in stock/.test(n.textContent))));
    check("u1 refused: the sale is editable again, nothing kept as sent", (await page.evaluate(() => S.sale.lines.length)) === 1 &&
      !!(await page.$("#back")) && !!(await page.$("#post")) && (await attemptIn(page)) === null);
    check("u1 refused: one post request", tap.n === 1, String(tap.n));
    check("u1 refused: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 pending at 31 s", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true, mode: "live" });
    let keptAtSend = null;
    const tap = await postTap(page, async () => { keptAtSend = await attemptIn(page); return "hold"; });
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    const k = keptAtSend || {};
    check("u1 sending: kept in the tab and marked sending before the request went (lines, payments, client, mode, total, account, time)",
      k.state === "sending" && k.mode === "live" && k.total === 31500000 && k.sale.lines.length === 1 && k.sale.lines[0].serial === "ZZ.00.30001" &&
      k.sale.payments.length === 1 && k.sale.walk_in === true && k.sale.seller === "Zz Rep A." && k.account === "Till Manager" && !!k.at && k.draft_id === null, JSON.stringify(k).slice(0, 300));
    await page.evaluate(() => postSale());
    check("u1 sending: no Post button, and another tap sends nothing", !(await page.$("#post")) && tap.n === 1, String(tap.n));
    check("u1 sending: closing or reloading the tab asks first (P2-4)", (await unloadAsks(page)) === true);
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForFunction(() => location.hash === "#/review" && !!document.querySelector("#post-outcome"));
    await page.evaluate(() => { location.hash = "#/pay"; });
    await page.waitForFunction(() => location.hash === "#/review" && !!document.querySelector("#post-outcome"));
    check("u1 sending: the sale cannot be edited, suspended or replaced: New sale and Payment lead back to it",
      !(await page.$("#q")) && !(await page.$("#suspend")) && !(await page.$("#back")) && !(await page.$("#back-pay")) && (await page.evaluate(() => S.sale.lines.length)) === 0);
    await page.clock.fastForward(31000);
    await unknownNow(page);
    const t = await outcomeText(page);
    check("u1 31 s: status unknown, in the approved words, saying why", t.includes(UNKNOWN_EN) && /No answer came within 30 seconds\./.test(t), t);
    check("u1 31 s: kept as unknown in the tab", (await attemptIn(page)).state === "unknown");
    check("u1 31 s: the approved sentence once, no second Status unknown label (P3-13)",
      !(await page.$("#post-outcome.unknown > .lbl")) && t.split("Sale status unknown").length === 2 && !/Status unknown/.test(t.replace("Sale status unknown", "")), t);
    check("u1 31 s: status unknown: closing or reloading the tab asks first (P2-4)", (await unloadAsks(page)) === true);
    check("u1 31 s: no hand-off before a check of this attempt has finished (P2-3)", !(await page.$("#oc-handoff")));
    await page.click("#oc-check");
    await page.waitForSelector("#screen-tickets #check-band");
    const f = await page.evaluate(() => S.tk.f);
    check("u1 check: the list opens with fresh filters: the attempt's day to today, posted, this till",
      f.from === mock.tkDate(0) && f.to === mock.tkDate(-1) && f.status === "posted" && f.source === "delardi" && f.q === "" && f.seller === "", JSON.stringify(f));
    const band = await bandText(page);
    check("u1 check: a band names the pieces and the total being checked", /ZZ\.00\.30001/.test(band) && /31 500 000/.test(band), band);
    await checkDone(page);
    check("u1 check: nothing found: no ticket agrees, and the sale stays unresolved", /No ticket agrees with this sale\./.test(await bandText(page)) && (await attemptIn(page)).state === "unknown", await bandText(page));
    await page.click("#oc-back");
    await page.waitForSelector("#screen-review #post-outcome.unknown");
    check("u1 check: Back returns to the frozen review, no Post, no This is the sale", !!(await page.$("#frozen-sale")) && !(await page.$("#post")) && !(await page.$("#oc-match")));
    await tap.release("answer");         // the first attempt commits now; its answer comes back late, in the same session
    await page.waitForSelector("#screen-receipt");
    check("u1 late answer: a verified ticket clears the sale and shows its receipt", /D-000003/.test(await page.textContent("#screen-receipt")) && (await attemptIn(page)) === null);
    check("u1 31 s: one post request only", tap.n === 1 && posts() === 1, tap.n + "/" + posts());
    check("u1 31 s: once posted, nothing asks on unload", (await unloadAsks(page)) === false);
    check("u1 31 s: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 reload while sending", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    await page.waitForSelector("#screen-review #post-outcome.unknown");
    const t = await outcomeText(page);
    check("u1 reload: a sale still sending comes back as status unknown", t.includes(UNKNOWN_EN) && /reloaded or locked/.test(t), t);
    check("u1 reload: the frozen sale is shown, with no Post", /ZZ\.00\.30001/.test(await page.textContent("#frozen-sale")) && !(await page.$("#post")));
    await page.dblclick("#post-outcome .oc-main");
    await tap.release("answer");          // the first attempt commits after the reload: its answer has nowhere to go
    await page.waitForTimeout(300);
    check("u1 reload: the late answer changes nothing on the reloaded page", !!(await page.$("#post-outcome.unknown")) && !(await page.$("#screen-receipt")));
    const band = await runCheckUI(page);
    check("u1 reload: the till's own search finds the one ticket that agrees", /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.click("#oc-back");
    await page.waitForSelector("#oc-match");
    check("u1 hand-off (UX-03 F6): after one verified match the button reads Hand off unresolved sale, not Not found in Tickets",
      norm(await page.textContent("#oc-handoff")) === "Hand off unresolved sale", await page.textContent("#oc-handoff"));
    await page.click("#oc-handoff");
    const hcf = await cfInfo(page);
    check("u1 hand-off (UX-03 F6): its confirm says one ticket agrees", hcf.title === "Hand off this unresolved sale?" && /One ticket agrees with this sale: D-000003\./.test(hcf.text), JSON.stringify(hcf));
    check("u1 hand-off: the ticket number in its confirm keeps to one line",
      await page.evaluate(() => [...document.querySelectorAll(".kit-confirm .oc-no")].some((n) => n.textContent === "D-000003" && getComputedStyle(n).whiteSpace === "nowrap")));
    await no(page);
    await page.click("#oc-match");
    const cf = await cfInfo(page);
    check("u1 match: the confirm names the ticket, the pieces and the total", /D-000003/.test(cf.title) && /ZZ\.00\.30001/.test(cf.text) && /31 500 000/.test(cf.text), JSON.stringify(cf));
    const before = mock.state.calls.length;
    await yes(page);
    await page.waitForSelector("#screen-receipt");
    check("u1 match: Yes reads that ticket once more, then clears the sale and shows its receipt",
      mock.state.calls.slice(before).some((c) => c.action === "ticket" && c.ticket_id === lastTicket().ticket.ticket_id) &&
      /D-000003/.test(await page.textContent("#screen-receipt")) && (await attemptIn(page)) === null);
    check("u1 reload: one post request in all, also after the reload", tap.n === 1 && posts() === 1, tap.n + "/" + posts());
    await page.click("#new-sale");
    await page.waitForSelector("#screen-sale #q");
    check("u1 match: the till is free for a new sale", (await page.$$("#lines .line")).length === 0);
    check("u1 reload: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  const ODD = [
    ["an unreadable 200", { status: 200, body: "<html>proxy</html>" }, /The answer could not be read\./],
    ["a 200 without a ticket id", { status: 200, body: "{}" }, /The answer could not be read\./],
    ["a 200 with a malformed id", { status: 200, body: JSON.stringify({ ticket_id: "T-000001", mode: "training", total: 31500000 }) }, /did not match this sale/],
    ["a 200 with another total", { status: 200, body: JSON.stringify({ ticket_id: tid(99), mode: "training", total: 1 }) }, /did not match this sale/],
    ["a 200 in the other mode", { status: 200, body: JSON.stringify({ ticket_id: tid(99), mode: "live", total: 31500000 }) }, /did not match this sale/],
    ["a 408", { status: 408, body: "" }, /took too long to answer \(408\)/],
    ["a 500", { status: 500, body: JSON.stringify({ error: "Something went wrong on the server." }) }, /answered with an error \(500\)/],
    ["a 502 page", { status: 502, body: "Bad gateway" }, /answered with an error \(502\)/],
    ["a 409 the till does not know", { status: 409, body: JSON.stringify({ error: "deadlock detected" }) }, /did not recognise the answer \(409\)/],
    ["a cut connection", "abort", /connection was lost/],
    ["posted, then the answer lost", "commit-abort", /connection was lost/],
  ];
  for (const [name, how, re] of ODD) {
    await run("u1 " + name, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      const tap = await postTap(page, how);
      await readyToPost(page);
      await page.click("#post");
      await unknownNow(page);
      const t = await outcomeText(page);
      check(`u1 ${name}: status unknown, saying why`, t.includes(UNKNOWN_EN) && re.test(t), t);
      check(`u1 ${name}: no receipt, no Post, the sale frozen in the tab`, !(await page.$("#screen-receipt")) && !(await page.$("#post")) && (await attemptIn(page)).state === "unknown");
      await page.evaluate(() => postSale());
      check(`u1 ${name}: nothing can send it again`, tap.n === 1, String(tap.n));
      check(`u1 ${name}: no toast`, !(await page.$eval("#toast", (n) => n.classList.contains("show"))));
      check(`u1 ${name}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("u1 401", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    mock.state.sessions.clear();
    await page.click("#post");
    await handedOver(page);
    check("u1 401: refused (the session): the page locks, nothing is kept as sent", (await attemptIn(page)) === null && tap.n === 1 && mock.state.tickets.length === 5);
    await login(page, "demo");
    await page.waitForSelector("#screen-review #post");
    check("u1 401: after signing in the sale is back and can be posted", (await page.evaluate(() => S.sale.lines.length)) === 1 && !(await page.$("#post-outcome.unknown")));
    check("u1 401: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 receipt load failure", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    let fails = 1;
    await tapAction(page, "ticket", () => (fails-- > 0 ? { status: 503, body: "{}" } : null));
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#receipt-again");
    const t = norm(await page.textContent("#screen-receipt"));
    check("u1 receipt: posted, the receipt did not load: still Posted, with Load the receipt again", /Sale saved/.test(t) && /Could not load the receipt/.test(t) && /T-000001/.test(t), t);
    await page.click("#receipt-again");
    await page.waitForSelector("#screen-receipt .rc-body .rc-ticket");
    check("u1 receipt: it loads the second time, and nothing was sent again", tap.n === 1 && posts() === 1);
    check("u1 receipt: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 double tap", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    await page.dblclick("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    await page.waitForTimeout(200);
    check("u1 double tap: one post request", tap.n === 1 && posts() === 1, tap.n + "/" + posts());
    check("u1 outcome.js: no generic globals btn and stamp (P3-12)", await page.evaluate(() => typeof btn === "undefined" && typeof stamp === "undefined" && typeof ocBtn === "function" && typeof ocStamp === "function"));
    check("u1 double tap: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 storage not available", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    await page.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_post_attempt") throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    check("u1 storage: the tab cannot keep the copy: it says so, and nothing is sent",
      /could not keep a copy of the sale, so it was not sent/.test(await outcomeText(page)) && tap.n === 0 && posts() === 0, await outcomeText(page));
    check("u1 storage: the sale is still on screen", (await page.evaluate(() => S.sale.lines.length)) === 1 && !!(await page.$("#post")));
    check("u1 storage: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 frozen", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    await page.click("a.kit-tab[href='#/tickets']");
    const cf = await cfInfo(page);
    check("u1 frozen: leaving the review asks first", cf.title === "Leave the review?", cf.title);
    await no(page);
    check("u1 frozen: Stay keeps the review", /#\/review$/.test(page.url()) && !!(await page.$("#post-outcome.unknown")));
    await page.click("a.kit-tab[href='#/sale']");
    await page.waitForTimeout(300);
    check("u1 frozen: New sale leads back to the same review", /#\/review$/.test(page.url()) && !!(await page.$("#post-outcome.unknown")) && !(await page.$("#q")));
    await page.evaluate(() => suspendSale());
    await page.waitForTimeout(100);
    check("u1 frozen: nothing to suspend", !mock.state.calls.some((c) => c.action === "suspend"));
    await page.evaluate(() => resumeDraft({ draft_id: 99, mode: S.mode, lines: [], payments: [] }, false));
    await page.waitForTimeout(100);
    check("u1 frozen: nothing can be resumed over it", (await page.evaluate(() => S.sale.lines.length + "/" + S.sale.draft_id)) === "0/null" &&
      (await attemptIn(page)).state === "unknown" && !!(await page.$("#post-outcome.unknown")));
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 history: a page restored from history (pageshow) keeps the frozen sale", (await attemptIn(page)).state === "unknown" && !(await page.$("#post")) && tap.n === 1);
    check("u1 frozen: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 draft cancelled meanwhile", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "pass");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
    await page.click("#suspended");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 8);
    mock.state.drafts.length = 0;            // cancelled on another iPad
    await toPay(page, { seller: null });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    check("u1 draft: a resumed sale whose suspended sale was cancelled meanwhile is refused, saying so", /suspended sale 8 no longer exists/.test(await outcomeText(page)), await outcomeText(page));
    check("u1 draft: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  for (const kind of ["consumed", "changed"]) {
    await run("u1 draft " + kind, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      await postTap(page, kind === "consumed" ? "commit-abort" : "abort");
      await addLine(page, "2000000000031");
      await page.selectOption("#seller", "Zz Rep A.");
      await page.click("#suspend");
      await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
      await page.click("#suspended");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 8);
      await toPay(page, { seller: null });
      await addPay(page, "cash", "31 500 000");
      await toReview(page);
      await page.click("#post");
      await unknownNow(page);
      check(`u1 draft ${kind}: the box says the suspended sale is kept with this sale`, /Suspended sale #8 is kept with this sale/.test(await outcomeText(page)));
      if (kind === "changed") {
        const d = mock.state.drafts.find((x) => x.draft_id === 8), p = mock.state.pieces.find((x) => x.serial === "ZZ.00.20001");
        d.lines.push({ piece_id: p.piece_id, price_uzs: p.price_uzs, discount_pct: 0, net_uzs: null, seller: null });
      }
      await runCheckUI(page);
      await page.click("#oc-back");
      await page.waitForSelector("#post-outcome.unknown");
      const t = await outcomeText(page);
      check(`u1 draft ${kind}: read afresh, reported, and it proves nothing`, kind === "consumed"
        ? /Suspended sale #8 is no longer on file\. That does not prove this sale was posted\./.test(t)
        : /Suspended sale #8 is on file but differs from this sale\. That does not prove anything about this sale\./.test(t), t);
      check(`u1 draft ${kind}: the draft is never re-created or cancelled`, !mock.state.calls.some((c) => c.action === "suspend" && c.sale && c.sale.draft_id === 8 && c !== mock.state.calls.find((x) => x.action === "suspend")) &&
        !mock.state.calls.some((c) => c.action === "cancel_draft"));
      if (kind === "consumed") check("u1 draft consumed: the ticket that was posted is found", !!(await page.$("#oc-match")));
      else {
        await page.click("#oc-handoff"); await yes(page);
        await page.waitForSelector("#screen-sale #case-band");
        await page.click("#suspended");
        await page.waitForSelector('#drafts .draft[data-draft="8"]');
        check("u1 draft changed: handed off, its suspended sale cannot be resumed or cancelled here",
          !(await page.$('#drafts .draft[data-draft="8"] .draft-resume')) && !(await page.$('#drafts .draft[data-draft="8"] .draft-cancel')) &&
          /Part of a sale with unknown status/.test(await page.textContent('#drafts .draft[data-draft="8"]')));
        check("u1 draft changed: the case keeps the draft id", (await casesIn(page))[0].draft_id === 8);
        await page.click("#drafts-panel-close");
        await page.waitForSelector("#drafts", { state: "detached" });
        const before = mock.state.calls.length;
        await page.click("#case-close");
        await page.waitForSelector("#close-case-ok");
        check("u1 draft changed: Close the case reads the suspended sale afresh first, and says what it found",
          mock.state.calls.slice(before).some((c) => c.action === "drafts") && /Suspended sale #8 is on file but differs/.test(await page.textContent("#close-case")),
          await page.textContent("#close-case"));
        await page.check('#close-case input[value="other"]');
        await page.click("#close-case-ok");
        await page.waitForSelector("#case-band", { state: "hidden" });
        check("u1 draft changed: closing the case never cancels the suspended sale", !mock.state.calls.some((c) => c.action === "cancel_draft") &&
          mock.state.drafts.some((x) => x.draft_id === 8));
      }
      check(`u1 draft ${kind}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("u1 compare: other payments, another operator", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting({ pass: "label" });
    sent.payments = [{ payment_id: 900, method: "card", amount: 31500000, raw: null, card_type: "visa" }];
    const other = cloneTicket(sent, { ticket_id: tid(77), ticket_no: "D-000077", display_no: "D-000077", entered_by: "Zz Rep B." });
    other.payments = [{ payment_id: 901, method: "cash", amount: 31500000, raw: null, card_type: null }];
    const band = await runCheckUI(page);
    check("u1 compare: both tickets with the same total are read in full; neither agrees",
      /2 tickets read since .*; 2 with the same total\./.test(band) && /No ticket agrees with this sale\./.test(band) &&
      mock.state.calls.filter((c) => c.action === "ticket").length >= 2, band);
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    let keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    check("u1 compare: same pieces, other payments: only the payments are marked", keys === "payments" && /Differs from the sale in 1 point\./.test(await page.textContent("#oc-compare")), keys);
    await page.evaluate((id) => { location.hash = "#/ticket/" + id; }, tid(77));
    await page.waitForFunction(() => /D-000077/.test(document.querySelector("#screen-ticket h1") ? document.querySelector("#screen-ticket h1").textContent : ""));
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    check("u1 compare: another operator with identical amounts: the operator is marked", keys === "operator", keys);
    await page.evaluate(() => go("#/review"));
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 compare: nothing agrees: no This is the sale", !(await page.$("#oc-match")) && (await attemptIn(page)).state === "unknown");
    check("u1 compare: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 compare: sellers, discounts and the client", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting();
    // the same pieces, nets and payments, but another line seller, another discount and a client instead of Walk-in
    const other = cloneTicket(sent, { ticket_id: tid(78), ticket_no: "D-000078", display_no: "D-000078", walk_in: false, client_id: "DLD-9001" });
    other.lines[0].seller = "Zz Rep B."; other.lines[0].discount_pct = 5;
    const band = await runCheckUI(page);
    check("u1 compare: a ticket with another line seller, discount or client does not agree; only the sale itself does",
      /2 with the same total\./.test(band) && /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.evaluate((id) => { location.hash = "#/ticket/" + id; }, tid(78));
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    const keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    check("u1 compare: the line (seller, discount) and the client are marked", keys === "line,client", keys);
    check("u1 compare: sellers, discounts, client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a list page fails", async () => {
    const { ctx, page, errors } = await lostAfterPosting();
    let failList = true;
    await tapAction(page, "tickets", () => (failList ? { status: 503, body: "Service unavailable" } : null));
    let band = await runCheckUI(page);
    check("u1 list fails: the check could not finish, with Retry; the sale stays unresolved",
      /The check could not finish/.test(band) && !!(await page.$("#oc-retry")) && !/agrees/.test(band) && (await attemptIn(page)).state === "unknown", band);
    await page.click("#oc-back");
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 list fails: the box says so too, and offers no This is the sale", /The check could not finish/.test(await outcomeText(page)) && !(await page.$("#oc-match")), await outcomeText(page));
    await page.click("#oc-handoff");
    const hcf = await cfInfo(page);
    check("u1 hand-off (UX-03 F6): after a failed lookup the confirm says the check could not finish",
      hcf.title === "Hand off this unresolved sale?" && /The check could not finish/.test(hcf.text) && norm(await page.textContent("#oc-handoff")) === "Hand off unresolved sale", JSON.stringify(hcf));
    await no(page);
    failList = false;
    await page.click("#oc-retry");
    await page.waitForSelector("#oc-match");
    check("u1 list fails: Retry reads every page again and finds the one that agrees", /One ticket agrees with this sale: D-000003 ?\./.test(await outcomeText(page)), await outcomeText(page));
    check("u1 list fails: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 refused: a missing right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, { status: 403, body: JSON.stringify({ error: "Your account cannot make sales." }) });
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    const t = await outcomeText(page);
    check("u1 refused (403): the box repeats the refusal and says this attempt was not posted; the sale is editable again",
      /Your account cannot make sales\./.test(t) && /This attempt was not posted\./.test(t) && (await attemptIn(page)) === null && !!(await page.$("#back")) && tap.n === 1, t);
    check("u1 refused (403): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 compare: page two, two agreeing, a list filtered earlier", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting({ before: async (page) => {
      await page.click("a.kit-tab[href='#/tickets']");
      await page.waitForSelector("#tk-q");
      await page.fill("#tk-q", "C-104233"); await page.press("#tk-q", "Enter");
      await page.selectOption("#tk-status", "void");
      await page.click("a.kit-tab[href='#/sale']");
      await page.waitForSelector("#q");
    } });
    // sixty other sales of the day, with other totals, put this one on page two
    for (let i = 0; i < 60; i++) {
      const c = cloneTicket(sent, { ticket_id: tid(500 + i), ticket_no: "D-9000" + String(i).padStart(2, "0"), display_no: "D-9000" + String(i).padStart(2, "0") });
      c.lines[0].net = 1000000 + i; c.payments[0].amount = 1000000 + i;
    }
    let band = await runCheckUI(page);
    const f = await page.evaluate(() => S.tk.f);
    check("u1 filtered earlier: the check starts from fresh filters", f.q === "" && f.status === "posted" && f.source === "delardi" &&
      (await page.$eval("#tk-q", (n) => n.value)) === "" && (await page.$eval("#tk-status", (n) => n.value)) === "posted", JSON.stringify(f));
    check("u1 page two: every page is read and the one that agrees is found there",
      /One ticket agrees with this sale: D-000003\./.test(band) && mock.state.calls.some((c) => c.action === "tickets" && c.filters.page === 2 && c.filters.status === "posted"), band);
    await page.waitForSelector("#tk-list");
    check("u1 page two: the list on screen is page one (the cashier never opened page two)", !/D-000003/.test(await page.textContent("#tk-list")));
    // a second ticket that agrees, on page one
    cloneTicket(sent, { ticket_id: tid(999), ticket_no: "D-999999", display_no: "D-999999" });
    await page.click("#oc-back");
    await page.waitForSelector("#oc-match");
    band = await runCheckUI(page);
    check("u1 two agree: the till cannot tell which, and says so", /2 tickets agree with this sale, so the till cannot tell which one it is\./.test(band), band);
    await page.click("#oc-back");
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 two agree: no This is the sale; still unresolved", !(await page.$("#oc-match")) && (await attemptIn(page)).state === "unknown");
    await page.click("#oc-handoff");
    const hcf = await cfInfo(page);
    check("u1 hand-off (UX-03 F6): with two candidates the confirm says the till cannot tell which",
      hcf.title === "Hand off this unresolved sale?" && /2 tickets agree with this sale, so the till cannot tell which one it is\./.test(hcf.text), JSON.stringify(hcf));
    await no(page);
    check("u1 page two: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a detail fails, then a void before the confirm", async () => {
    const { ctx, page, errors, sent } = await lostAfterPosting();
    let failDetail = true;
    await tapAction(page, "ticket", () => (failDetail ? { status: 500, body: JSON.stringify({ error: "Something went wrong on the server." }) } : null));
    let band = await runCheckUI(page);
    check("u1 detail fails: the check could not finish, with Retry; the sale stays unresolved",
      /The check could not finish: Something went wrong on the server\./.test(band) && !!(await page.$("#oc-retry")) && (await attemptIn(page)).state === "unknown", band);
    failDetail = false;
    await page.click("#oc-retry");
    await page.waitForFunction(() => S.check && S.check.state === "done");
    band = await bandText(page);
    check("u1 detail fails: Retry finishes the check", /One ticket agrees with this sale: D-000003\./.test(band), band);
    // the cashier opens it; it is voided on another device before the confirm
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#screen-ticket .tk-status");
    sent.ticket.status = "void";
    await page.evaluate(() => go("#/review"));
    await page.waitForSelector("#oc-match");
    await page.click("#oc-match");
    await yes(page);
    await page.waitForSelector("#oc-note");
    check("u1 void: a ticket voided before the confirm leaves the sale unresolved, saying why",
      /D-000003 has been voided\. It cannot be this sale\./.test(await outcomeText(page)) && !(await page.$("#oc-match")) &&
      !(await page.$("#screen-receipt")) && (await attemptIn(page)).state === "unknown", await outcomeText(page));
    check("u1 void: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 mode switched during a Live case", async () => {
    const { ctx, page, errors } = await lostAfterPosting();
    await runCheckUI(page);
    await page.click("#oc-back");
    await page.waitForSelector("#oc-match");
    mock.switchModeBehind("training");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector("#oc-mode");
    check("u1 mode (Live case): after a switch only Switch back or the hand-off; nothing is matched or discarded",
      /The till is now in Training; this sale was sent in Live\. It can be checked only in Live\./.test(await outcomeText(page)) &&
      (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-switch,oc-handoff" && /Switch back to Live to check/.test(await page.textContent("#oc-switch")), await ids(page, "#post-outcome .oc-acts .btn"));
    check("u1 mode (Live case): the case keeps its mode", (await attemptIn(page)).mode === "live");
    await page.click("#oc-switch");
    await yes(page);
    await page.waitForFunction(() => S.mode === "live");
    await page.waitForSelector("#oc-check");
    check("u1 mode (Live case): switched back (Manage the till, its own confirm), it can be checked again", (await attemptIn(page)).state === "unknown");
    check("u1 mode (Live case): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 an attempt at 23:59 checked at 00:05", async () => {
    const y = mock.tkDate(1), start = Date.parse(y + "T18:59:00Z");      // 23:59 in Tashkent, yesterday
    const { ctx, page, errors, sent } = await lostAfterPosting({ clock: true, clockTime: start });
    sent.ticket.sold_at = y;
    await page.clock.setSystemTime(start + 6 * 60000);                     // 00:05
    const band = await runCheckUI(page);
    const f = await page.evaluate(() => S.tk.f);
    check("u1 midnight: the search runs from the attempt's own day through today, and finds it",
      f.from === y && f.to === mock.tkDate(-1) && /One ticket agrees with this sale: D-000003\./.test(band), JSON.stringify(f) + " " + band);
    check("u1 midnight: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 training: two identical test tickets", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "commit-abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    cloneTicket(lastTicket(), { ticket_id: tid(88), ticket_no: "T-000088", display_no: "T-000088" });
    check("u1 training: Check Tickets and Discard this test sale only; never This is the sale, no hand-off",
      (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check,oc-discard", await ids(page, "#post-outcome .oc-acts .btn"));
    await page.click("#oc-check");
    await page.waitForSelector("#check-band");
    await page.waitForFunction(() => document.querySelectorAll("#tk-list tbody tr").length === 2);
    check("u1 training: the list shows the test sales; the till does not match them", (await page.evaluate(() => S.tk.f.source)) === "training" &&
      (await page.evaluate(() => S.check)) === null);
    await page.click("#oc-back");
    await page.waitForSelector("#oc-discard");
    await page.click("#oc-discard");
    const cf = await cfInfo(page);
    check("u1 training: discard asks, naming the pieces and the total", cf.title === "Discard this test sale?" && /ZZ\.00\.30001/.test(cf.text) && /31 500 000/.test(cf.text), JSON.stringify(cf));
    await yes(page);
    await page.waitForSelector("#screen-sale #q");
    check("u1 training: discarded, the till is free; nothing was sent again", (await attemptIn(page)) === null && tap.n === 1 && posts() === 1);
    check("u1 training: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 mode switched during a Training case", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    mock.switchModeBehind("live");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector("#oc-mode");
    check("u1 mode (Training case): a switch to Live never makes it a Live one; no discard; Switch back to Training or hand off",
      (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-switch,oc-handoff" && /Switch back to Training to check/.test(await page.textContent("#oc-switch")) &&
      (await attemptIn(page)).mode === "training", await ids(page, "#post-outcome .oc-acts .btn"));
    check("u1 mode (Training case): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 mode switched: a resumed sale handed off", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "abort");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
    await page.click("#suspended");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 8);
    await toPay(page, { seller: null });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    mock.switchModeBehind("live");
    await page.evaluate(() => api("ping"));
    await page.waitForSelector("#oc-handoff");
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForSelector("#screen-sale #case-band");
    const cb = norm(await page.textContent("#case-band"));
    check("u1 mode + draft: the hand-off goes ahead; the suspended sale is said to be readable only in its own mode, and kept",
      /Suspended sale #8 belongs to Training: it can be read only in that mode\./.test(cb) && (await casesIn(page))[0].draft_id === 8 && (await casesIn(page))[0].mode === "training", cb);
    check("u1 mode + draft: in the other mode the case can only wait (no Check, no Close: its suspended sale cannot be read here)",
      (await ids(page, "#case-band .btn")) === "", await ids(page, "#case-band .btn"));
    check("u1 mode + draft: nothing cancelled", !mock.state.calls.some((c) => c.action === "cancel_draft"));
    check("u1 mode + draft: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 lock during sending", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await tap.release("answer");              // the first attempt commits; its answer reaches a locked page
    await page.waitForTimeout(300);
    check("u1 lock: a late answer to a locked page changes nothing", (await attemptIn(page)).state === "sending" && (await page.evaluate(() => S.lastPosted)) === null);
    await login(page, "demo");
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 lock: the same account gets the frozen review back, status unknown", /reloaded or locked/.test(await outcomeText(page)) && !!(await page.$("#frozen-sale")));
    const band = await runCheckUI(page);
    check("u1 lock: Check Tickets finds the sale", /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.click("#oc-back"); await page.waitForSelector("#oc-match"); await page.click("#oc-match"); await yes(page);
    await page.waitForSelector("#screen-receipt");
    check("u1 lock: resolved by the match, one post request", tap.n === 1 && posts() === 1 && (await attemptIn(page)) === null);
    check("u1 lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 late success after another sign-in", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "nocrm");               // an ordinary seller: no Manage the till
    await page.waitForSelector("#unknown-notice");
    await tap.release("answer");              // the first attempt commits only now
    await page.waitForTimeout(300);
    const n = norm(await page.textContent("#unknown-notice"));
    check("u1 others: an ordinary seller sees only that a sale by its owner has an unknown status",
      /^A sale by Till Manager has an unknown status\./.test(n) && !(await page.$("#frozen-sale")) && !(await page.$("#post-outcome")) && !/ZZ\.00\.30001/.test(await page.textContent("#app")), n);
    await page.evaluate(() => { location.hash = "#/sale"; });
    await page.waitForTimeout(300);
    check("u1 others: and cannot start a sale", !!(await page.$("#unknown-notice")) && !(await page.$("#q")));
    check("u1 others: the late success shows nothing without a verified ticket", !(await page.$("#screen-receipt")) && (await attemptIn(page)).state === "unknown" && tap.n === 1);
    check("u1 others: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 manager without the Clients right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", pass: "rep" });
    await postTap(page, "abort");
    await addLine(page, "2000000000031");
    await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); });
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    check("u1 owner: the seller who sent it sees the client; without Manage the till, no hand-off",
      /Соколова/.test(await page.textContent("#review-client")) && (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "boss");
    await page.waitForSelector("#frozen-sale");
    const txt = norm(await page.textContent("#screen-review"));
    check("u1 reconciliation: another manager sees the frozen sale read-only, without the client (no Clients right)",
      /A sale by Zz Rep A\./.test(txt) && /ZZ\.00\.30001/.test(txt) && !/Соколова/.test(txt) && !/DLD-9001/.test(txt) && !(await page.$("#review-client")) && !(await page.$("#post")), txt.slice(0, 300));
    check("u1 reconciliation: Check Tickets first; no hand-off before the check (P2-3)", (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check");
    await checkThenBack(page);
    check("u1 reconciliation: Check Tickets and the hand-off; a manager never posts as the seller", (await ids(page, "#post-outcome .oc-acts .btn")) === "oc-check,oc-handoff");
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForSelector("#screen-sale #case-band");
    const cb = norm(await page.textContent("#case-band"));
    check("u1 reconciliation: handed off by this manager; the till is free", /Handed off by Zz Floor Manager/.test(cb) && /Sent by Zz Rep A\./.test(cb) && !/Соколова/.test(cb) && !!(await page.$("#q")), cb);
    check("u1 reconciliation: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 post without Tickets", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "poster" });
    await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    check("u1 no Tickets right: the fallback text, no Check Tickets, no hand-off",
      /Your account cannot look up sales\. Ask a manager to check Tickets\./.test(await outcomeText(page)) && !(await page.$("#post-outcome .oc-acts")), await outcomeText(page));
    check("u1 no Tickets right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 hand-off at 31 s", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true, mode: "live" });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.clock.fastForward(31000);
    await unknownNow(page);
    check("u1 hand-off: not offered before a check (P2-3)", !(await page.$("#oc-handoff")));
    await checkThenBack(page);
    await page.click("#oc-handoff");
    const cf = await cfInfo(page);
    check("u1 hand-off: asks, naming the pieces and the total", cf.title === "Hand off this unresolved sale?" && /ZZ\.00\.30001/.test(cf.text) && /31 500 000/.test(cf.text), JSON.stringify(cf));
    check("u1 hand-off (UX-03 F6): the confirm says what the check found", /No ticket agrees with this sale\./.test(cf.text), cf.text);
    await yesClock(page);
    await page.waitForSelector("#screen-sale #case-band");
    const cb = norm(await page.textContent("#case-band"));
    check("u1 hand-off: the till is free; a band says 1 sale with unknown status, by whom and when",
      (await page.$$("#lines .line")).length === 0 && /^1 sale with unknown status/.test(cb) && /ZZ\.00\.30001/.test(cb) && /31 500 000/.test(cb) && /Handed off by Till Manager/.test(cb), cb);
    check("u1 hand-off: an open case in the tab, nothing left to send", (await casesIn(page)).length === 1 && (await attemptIn(page)) === null);
    check("u1 hand-off: the case can only be checked or closed", (await ids(page, "#case-band .btn")) === "case-check,case-close", await ids(page, "#case-band .btn"));
    await page.evaluate(() => postSale());
    await page.evaluate(() => { location.hash = "#/review"; });
    await page.waitForTimeout(200);
    check("u1 hand-off: the handed-off sale cannot be edited or posted", tap.n === 1 && (await page.evaluate(() => S.sale.lines.length)) === 0 && !(await page.$("#post")));
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    await page.waitForSelector("#case-band");
    await tap.release("answer");               // the first attempt commits after the reload
    await page.waitForTimeout(300);
    check("u1 hand-off: after the reload the first attempt commits: one post request in all, no success shown",
      tap.n === 1 && posts() === 1 && !(await page.$("#screen-receipt")) && !/Sale saved/.test(await page.textContent("#app")) && !!(await page.$("#case-band")));
    await page.click("#case-check");
    await page.waitForSelector("#screen-tickets #check-band");
    await checkDone(page);
    check("u1 case: Check Tickets again runs the same search", /One ticket agrees with this sale: D-000003\./.test(await bandText(page)), await bandText(page));
    await page.click("#oc-back");
    await page.waitForSelector("#case-band");
    await page.click("#case-close");
    await page.waitForSelector("#close-case-ok");
    await page.click("#close-case-ok");
    check("u1 case: closing needs a reason", await page.isVisible("#close-case-err") && !!(await casesIn(page)));
    await page.check('#close-case input[value="found"]');
    await page.click("#close-case-ok");
    await page.waitForSelector("#case-band", { state: "hidden" });
    check("u1 case: closed with a reason, the band goes", (await casesIn(page)) === null);
    check("u1 hand-off: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 the neutral text", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await postTap(page, (b, n) => (n === 1 ? "abort" : "pass"));
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    await checkThenBack(page);
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForSelector("#screen-sale #case-band");
    await readyToPost(page);                   // a new sale, entered from scratch, with the same piece
    mock.sellBehind("ZZ.00.30001");            // an unrelated sale takes the piece
    await page.click("#post");
    await page.waitForSelector("#post-outcome.refused");
    check("u1 neutral: refused, never saying which sale took the piece",
      /Piece ZZ\.00\.30001 is not in stock\. It may have been sold by the unknown sale or by another sale\. Check Tickets\./.test(await outcomeText(page)), await outcomeText(page));
    check("u1 neutral: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 operator by seller label", async () => {
    // P1-1: the API names who entered a ticket by that person's seller label, here other than the sign-in name
    const { ctx, page, errors, sent } = await lostAfterPosting({ pass: "label" });
    const a = await attemptIn(page);
    check("u1 label: the account's seller label is kept with the attempt", a.account === "Zz Login Name" && a.label === "Zz Rep L." && sent.ticket.entered_by === "Zz Rep L.", JSON.stringify([a.account, a.label, sent.ticket.entered_by]));
    cloneTicket(sent, { ticket_id: tid(79), ticket_no: "D-000079", display_no: "D-000079", entered_by: "Zz Rep B." });
    const band = await runCheckUI(page);
    check("u1 label: the ticket entered under the seller label agrees; one entered by someone else does not",
      /2 with the same total\./.test(band) && /One ticket agrees with this sale: D-000003\./.test(band), band);
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    check("u1 label: Compare shows no difference for the operator", (await page.$$("#oc-compare tr.diff")).length === 0 && !(await page.$("#oc-op-note")));
    check("u1 label: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 operator label not known", async () => {
    // UX-03 F1 (replaces P1-1's "not counted"): without the seller label the page cannot tell that another "entered by" is
    // this account: a different cashier could have sold the same piece. The ticket is not taken as this sale.
    const { ctx, page, errors, sent } = await lostAfterPosting();
    sent.ticket.entered_by = "Zz Rep Q.";
    check("u1 label unknown: no label kept with the attempt", (await attemptIn(page)).label === null);
    const band = await runCheckUI(page);
    check("u1 label unknown: a ticket entered by another name does not agree; the band says the operator is unverified",
      /No ticket agrees with this sale\./.test(band) && /Operator unverified/.test(band) && !/One ticket agrees/.test(band), band);
    await page.click(`#check-band a[href="#/ticket/${sent.ticket.ticket_id}"]`);
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
    const keys = await page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
    const cmp = norm(await page.textContent("#oc-compare"));
    check("u1 label unknown: Compare marks the operator Operator unverified, with a note, and never says it agrees in every point",
      keys === "operator" && /Operator unverified/.test(await page.textContent('#oc-compare tr[data-key="operator"]')) &&
      /Zz Rep Q\./.test(await page.textContent("#oc-op-note")) && !/Agrees with the sale in every point/.test(cmp), keys + " " + cmp);
    await page.evaluate(() => go("#/review"));
    await page.waitForSelector("#post-outcome.unknown");
    check("u1 label unknown: no This is the sale; the manager hand-off stays", !(await page.$("#oc-match")) && !!(await page.$("#oc-handoff")) && (await attemptIn(page)).state === "unknown");
    check("u1 label unknown: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 new sale after a hand-off while the first is in flight", async () => {
    // P2-2: the first request is still on its way after the hand-off; the new sale can be posted, the first is not sent again
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true, mode: "live" });
    const tap = await postTap(page, (b, n) => (n === 1 ? "hold" : "pass"));
    await readyToPost(page);
    await page.click("#post");
    await page.clock.fastForward(31000);
    await unknownNow(page);
    await checkThenBack(page);
    await page.click("#oc-handoff");
    await yesClock(page);
    await page.waitForSelector("#screen-sale #case-band");
    await addLine(page, "2000000000086");
    await toPay(page);
    await addPay(page, "cash", "99 000 000");
    await toReview(page);
    check("u1 in flight: the new sale's Post is enabled", await page.$eval("#post", (b) => !b.disabled));
    check("u1 in flight: still exactly one request for the first sale", tap.n === 1, String(tap.n));
    await page.click("#post");
    await page.waitForSelector("#screen-receipt");
    check("u1 in flight: the new sale posts; the first is never sent again", tap.n === 2 && posts() === 1 &&
      mock.state.calls.filter((c) => c.action === "post" && c.sale.lines[0].price_uzs === 31500000).length === 0, tap.n + "/" + posts());
    check("u1 in flight: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 manager without the post right", async () => {
    // P3-5: the suspended sale cannot be read without the post right: the box says so, the hand-off goes ahead
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", pass: "rep" });
    await postTap(page, "abort");
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
    await page.click("#suspended");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 8);
    await toPay(page, { seller: null });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "keeper");
    await page.waitForSelector("#frozen-sale");
    await checkThenBack(page);
    const t = await outcomeText(page);
    check("u1 no post right: the box says the suspended sale could not be read", /Suspended sale #8 could not be read/.test(t), t);
    await page.click("#oc-handoff");
    await yes(page);
    await page.waitForFunction(() => !S.attempt);
    const c = await casesIn(page);
    check("u1 no post right: the hand-off is not blocked; the case keeps the draft id", !!c && c.length === 1 && c[0].draft_id === 8 && (await attemptIn(page)) === null, JSON.stringify(c));
    check("u1 no post right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 the attempt's Tashkent day", async () => {
    // P3-6: 19:30 UTC is already the next day in Tashkent; the search runs from that day through tomorrow
    const at = Date.parse(mock.tkDate(1) + "T19:30:00Z");
    const day = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
    const { ctx, page, errors } = await lostAfterPosting({ clock: true, clockTime: at });
    const a = await attemptIn(page);
    await runCheckUI(page);
    const f = await page.evaluate(() => S.tk.f);
    check("u1 Tashkent day: from the attempt's Tashkent day (the next calendar day) through tomorrow",
      a.at.slice(0, 10) === mock.tkDate(1) && f.from === day(at) && f.from !== mock.tkDate(1) && f.to === day(at + 86400e3), JSON.stringify([a.at, f]));
    check("u1 Tashkent day: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 client name with the CRM right", async () => {
    // P3-7: with the Clients right, a new client's name missing from the ticket counts as a difference
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const r = await page.evaluate(() => {
      const subj = { mode: "live", account: S.name, label: null, total: 0, sale: { lines: [], payments: [], new_client: { name: "Zz New Person" } } };
      const doc = (name) => ({ ticket: { source: "delardi", status: "posted", client_id: "PRS-1", walk_in: false, entered_by: S.name }, lines: [], payments: [], client_name: name });
      const same = (d) => compareRows(subj, d).find((x) => x.key === "client").same;
      return [S.rights.crm, same(doc(null)), same(doc("Zz New Person")), same(doc("Zz Other"))];
    });
    check("u1 client: with the Clients right a missing name differs; the same name agrees", JSON.stringify(r) === "[true,false,true,false]", JSON.stringify(r));
    check("u1 client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 401 refused sale and the Clients right now", async () => {
    // review P2-1: a sale a 401 refused comes back only with the client fields this account may see now (as draftToSale);
    // P3-2: it is taken only once the tab has let it go, and a kept sale from another account is dropped with it
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    const r = await page.evaluate(() => {
      const line = { piece_id: "p1", serial: "ZZ.00.30001", price_uzs: 1 };
      const put = (sale) => sessionStorage.setItem("sales_refused_sale", JSON.stringify({ account: S.name, mode: S.mode,
        sale: Object.assign(newSale(), { lines: [line], payments: [] }, sale), lastPct: null, text: "x" }));
      const out = [];
      put({ client_id: "DLD-9001", client_name: "Zz Secret Name" });
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, sale: { lines: [{ serial: "OTHER" }], payments: [] }, lastPct: null }));
      out.push([takeRefused(), S.sale.client_id, S.sale.client_name, sessionStorage.getItem("sales_kept_sale")]);
      put({ new_client: { name: "Zz New Person", phone: "+998901112233" } });
      takeRefused();
      out.push([S.sale.new_client || null, S.sale.held_new]);
      const rights = S.rights;
      S.rights = Object.assign({}, rights, { crm: true, crm_edit: false });
      put({ new_client: { name: "Zz New Person", phone: "+998901112233" } });
      takeRefused();
      out.push([S.sale.new_client || null, S.sale.held_new]);
      S.rights = rights;
      // the tab cannot let it go: it is not taken (it would come back a second time)
      S.sale = newSale();
      put({});
      const orig = storeJSON;
      window.storeJSON = (k, v) => (k === "sales_refused_sale" && v === null ? false : orig(k, v));
      out.push([takeRefused(), S.sale.lines.length]);
      window.storeJSON = orig;
      sessionStorage.removeItem("sales_refused_sale");
      return out;
    });
    check("u1 401 refused, no Clients right: the client reference comes back, its name does not; the other kept sale is dropped",
      JSON.stringify(r[0]) === JSON.stringify([1, "DLD-9001", null, null]), JSON.stringify(r[0]));
    check("u1 401 refused, no Clients right: a new client is only said to be held, with no name and no form",
      JSON.stringify(r[1]) === JSON.stringify([null, { name: null }]), JSON.stringify(r[1]));
    check("u1 401 refused, Clients view right only: held with its name, no form",
      JSON.stringify(r[2]) === JSON.stringify([null, { name: "Zz New Person" }]), JSON.stringify(r[2]));
    check("u1 401 refused: not taken when the tab cannot clear it", JSON.stringify(r[3]) === JSON.stringify([0, 0]), JSON.stringify(r[3]));
    check("u1 401 refused and the Clients right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 401 refused with a client, back to an account without the Clients right", async () => {
    // review P2-1, end to end: posted with a client by the owner with the Clients right; the 401 locks the page; the owner
    // signs in again after the right was taken away: the sale comes back with the reference only
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    const tap = await postTap(page, "hold");
    await addLine(page, "2000000000031");
    await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); });
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    mock.state.sessions.clear();
    await tap.release("answer");
    await page.waitForTimeout(300);
    await login(page, "repnocrm");
    await page.waitForFunction(() => S.sale.lines.length === 1);
    const st = await page.evaluate(() => [S.sale.client_id, S.sale.client_name, !S.attempt]);
    check("u1 401 refused, right taken away: the sale is back with the reference, without the client's name",
      JSON.stringify(st) === JSON.stringify(["DLD-9001", null, true]) && !/Соколова/.test(await page.textContent("#app")), JSON.stringify(st));
    check("u1 401 refused, right taken away: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 draft compared: what could be compared", async () => {
    // review P3-3: new clients are compared by name where both are known and the Clients right allows; a field that
    // could not be compared is never said to agree
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const r = await page.evaluate(() => {
      const l = { piece_id: "p1", serial: "ZZ1", price_uzs: 100, discount_pct: 0, seller: null };
      const s = (o) => Object.assign(newSale(), { seller: "Zz Rep A.", lines: [l] }, o);
      const d = (o) => Object.assign({ draft_id: 8, seller: "Zz Rep A.", client_id: null, walk_in: false, lines: [Object.assign({}, l)] }, o);
      const out = {};
      out.otherName = draftDiffs(d({ has_new_client: true, new_client: { name: "Zz Other" } }), s({ new_client: { name: "Zz New Person" } }));
      out.sameName = draftDiffs(d({ has_new_client: true, new_client: { name: " zz new person" } }), s({ new_client: { name: "Zz New Person" } }));
      const rights = S.rights;
      S.rights = Object.assign({}, rights, { crm: false, crm_edit: false });
      out.noRight = draftDiffs(d({ has_new_client: true, new_client: { name: "Zz Other" } }), s({ new_client: { name: "Zz New Person" } }));
      out.heldNoName = draftDiffs(d({ has_new_client: true }), s({ held_new: { name: null } }));
      S.rights = rights;
      out.noPrice = draftDiffs(d({ walk_in: true, lines: [Object.assign({}, l, { price_uzs: null })] }), s({ walk_in: true }));
      out.textAll = draftNoteText(8, { off: [], unchecked: [] });
      out.textSome = draftNoteText(8, { off: [], unchecked: ["prices", "client"] });
      out.textOff = draftNoteText(8, { off: ["discount"], unchecked: ["client"] });
      return out;
    });
    const j = (x) => JSON.stringify(x);
    check("u1 draft compared: another new client's name differs", j(r.otherName) === j({ off: ["client"], unchecked: [] }), j(r.otherName));
    check("u1 draft compared: the same new client's name agrees", j(r.sameName) === j({ off: [], unchecked: [] }), j(r.sameName));
    check("u1 draft compared: without the Clients right a new client cannot be compared by name", j(r.noRight) === j({ off: [], unchecked: ["client"] }) && j(r.heldNoName) === j({ off: [], unchecked: ["client"] }), j(r.noRight) + j(r.heldNoName));
    check("u1 draft compared: a piece with no price in Inventory: prices not compared", j(r.noPrice) === j({ off: [], unchecked: ["prices"] }), j(r.noPrice));
    check("u1 draft compared: every field compared: the full sentence",
      r.textAll === "Suspended sale #8 is still on file and agrees with this sale in pieces, prices, discounts, sellers and client.", r.textAll);
    check("u1 draft compared: what was not compared is left out of agreement and said",
      r.textSome === "Suspended sale #8 is still on file and agrees with this sale in pieces, discounts and sellers. Could not be compared: the prices, the client.", r.textSome);
    check("u1 draft compared: differs, and what could not be compared",
      r.textOff === "Suspended sale #8 is on file but differs from this sale. That does not prove anything about this sale. Differs in: the discount. Could not be compared: the client.", r.textOff);
    check("u1 draft compared (what could be): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 compare: a ticket with no operator", async () => {
    // review P3-4: a blank "entered by" is a plain difference, never "Operator unverified"
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const r = await page.evaluate(() => {
      const subj = { mode: "live", account: S.name, label: null, total: 0, sale: { lines: [], payments: [], walk_in: true } };
      const doc = (by) => ({ ticket: { source: "delardi", status: "posted", walk_in: true, entered_by: by }, lines: [], payments: [] });
      const op = (d) => { const x = compareRows(subj, d).find((y) => y.key === "operator"); return [x.same, x.unverified]; };
      return [op(doc(null)), op(doc("  ")), op(doc("Zz Someone Else"))];
    });
    check("u1 compare: no operator on the ticket: a plain difference; another name: unverified",
      JSON.stringify(r) === JSON.stringify([[false, false], [false, false], [false, true]]), JSON.stringify(r));
    check("u1 compare (no operator): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 RU wording", async () => {
    // P3-10: counted words agree with the number; "sent" rather than "posted"; "read since"
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const r = await page.evaluate(() => {
      setLang("ru");
      const agree = (n) => tr("{n} agree with this sale, so the till cannot tell which one it is.", { n: pl(n, "tkRead") });
      const out = [agree(2), agree(5), tr("A sale by {name} has an unknown status.", { name: "X" }),
        tr("{n} read since {d}; {m} with the same total.", { n: pl(5, "tkRead"), d: "20.12.2026", m: 1 })];
      setLang("en");
      out.push(agree(2));
      return out;
    });
    check("u1 RU: 2 чека, 5 чеков", /совпадают 2 чека,/.test(r[0]) && /совпадают 5 чеков,/.test(r[1]), r.join(" | "));
    check("u1 RU: отправил(а), not провёл(а)", /отправил\(а\) X/.test(r[2]) && !/провёл/.test(r[2]), r[2]);
    check("u1 RU: Прочитано … начиная с", /^Прочитано 5 чеков начиная с 20\.12\.2026; с той же суммой: 1\.$/.test(r[3]), r[3]);
    check("u1 EN: 2 tickets agree", /^2 tickets agree with this sale, so the till cannot tell which one it is\.$/.test(r[4]), r[4]);
    check("u1 RU wording: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a kept sale that cannot be read", async () => {
    // P3-11: an attempt in the tab that cannot be read is dropped at boot, and the till says so in one line
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("u1 unreadable: nothing to say on a clean start", !(await page.$("#oc-lost")));
    await page.evaluate(() => sessionStorage.setItem("sales_post_attempt", "{broken"));
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    await page.waitForSelector("#screen-sale #oc-lost");
    const t = norm(await page.textContent("#oc-lost"));
    check("u1 unreadable: one line says a kept sale could not be read; check Tickets",
      /A sale kept in this tab could not be read\./.test(t) && /check Tickets/.test(t) && (await attemptIn(page)) === null && !!(await page.$("#q")), t);
    await page.click("#oc-lost-ok");
    await page.waitForSelector("#oc-lost", { state: "detached" });
    check("u1 unreadable: the line can be closed", !(await page.$("#oc-lost")));
    check("u1 unreadable: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 frozen: unload asks", async () => {
    // P2-4: closing or reloading the tab while a sale's status is unknown asks first; with nothing sent it does not
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await postTap(page, "abort");
    await readyToPost(page);
    check("u1 unload: a sale on screen, nothing sent: no question", (await unloadAsks(page)) === false);
    await page.click("#post");
    await unknownNow(page);
    check("u1 unload: status unknown: the browser asks", (await unloadAsks(page)) === true);
    check("u1 unload: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 frozen: leaving to another tool asks once", async () => {
    // review P2: Leave on the till's own question is the answer; the browser's unload question is not asked again
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await postTap(page, "abort");
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    const leaveQ = () => page.waitForFunction(() => { const t = document.querySelector(".kit-confirm .kit-dlg-title"); return t && /Leave the till\?/.test(t.textContent); });
    await page.click(".kit-head a.kit-brand");
    await leaveQ();
    await no(page); await page.waitForTimeout(150);
    check("u1 leave once: Stay keeps the till, and closing or reloading the tab still asks", page.url().startsWith(PAGE_URL) && (await unloadAsks(page)) === true);
    // the till's unload question runs first (registered at load); a later listener records what it decided
    await page.evaluate(() => window.addEventListener("beforeunload", (e) => { sessionStorage.setItem("qa_unload", e.defaultPrevented ? "asked" : "quiet"); }));
    await page.click(".kit-head a.kit-brand");
    await leaveQ();
    await yes(page);
    let left = true;
    try { await page.waitForURL(ROOT, { timeout: 4000 }); } catch (e) { left = false; }
    const rec = await page.evaluate(() => sessionStorage.getItem("qa_unload"));
    check("u1 leave once: Leave goes to the landing page and the browser does not ask a second time", left && rec === "quiet", page.url() + " " + rec);
    check("u1 leave once: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* ---------------- UX-03 (GPT's review of slice 6.0): F2 to F5 and the screenshot points */
  await run("u1 401 then another seller signs in", async () => {
    // F2: the 401 is this request's own refusal; the sale goes back only to the account that sent it
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "pass");
    await readyToPost(page);
    mock.state.sessions.clear();
    await page.click("#post");
    await handedOver(page);
    await login(page, "nocrm");                // another seller signs in right after the 401
    await page.waitForTimeout(300);
    check("u1 401 other seller: does not inherit the basket and cannot post it",
      (await page.evaluate(() => S.sale.lines.length)) === 0 && !(await page.$("#post")) && !/ZZ\.00\.30001/.test(await page.textContent("#app")) && tap.n === 1,
      String(await page.evaluate(() => S.sale.lines.length)));
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "demo");                 // the account that sent it
    await page.waitForFunction(() => S.sale.lines.length === 1);
    check("u1 401 other seller: the original account still gets its sale back, editable, not posted",
      (await page.evaluate(() => S.sale.lines[0].serial + "/" + !S.attempt)) === "ZZ.00.30001/true" && tap.n === 1 && posts() === 1);
    check("u1 401 other seller: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a late 401 after a lock", async () => {
    // F2: the page locked while sending; the 401 comes back late. A different seller signs in: nothing of it
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    mock.state.sessions.clear();
    const late = await tap.release("answer");          // the stand-in answers 401: that session is not valid
    await page.waitForTimeout(300);
    const kept = await page.evaluate(() => sessionStorage.getItem("sales_kept_sale"));
    check("u1 late 401: the answer was a 401, and the ordinary kept-sale slot holds nothing", /session is not valid/.test(JSON.stringify(late)) && kept === null, String(kept));
    await login(page, "nocrm");
    await page.waitForTimeout(300);
    check("u1 late 401: a different seller does not inherit the basket and cannot post it",
      (await page.evaluate(() => S.sale.lines.length)) === 0 && !(await page.$("#post")) && !/ZZ\.00\.30001/.test(await page.textContent("#app")) && tap.n === 1);
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "demo");
    await page.waitForFunction(() => S.sale.lines.length === 1);
    check("u1 late 401: the original account gets its sale back, editable (the 401 posted nothing)",
      (await page.evaluate(() => S.sale.lines[0].serial + "/" + !S.attempt)) === "ZZ.00.30001/true" && tap.n === 1 && posts() === 1);
    check("u1 late 401: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 a late 401 after another sign-in on the same page", async () => {
    // F2: the answer to the first session's post comes back after another person signed in on this page: it is stale.
    // It neither locks the new session nor ends the attempt or hands its basket to anyone.
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const tap = await postTap(page, "hold");
    await readyToPost(page);
    await page.click("#post");
    await page.waitForSelector("#post-outcome.sending");
    const first = await page.evaluate(() => S.token);
    const other = mock.signIn("nocrm");
    await page.evaluate((o) => { S.token = o.token; S.name = o.name; S.rights = o.rights; }, other);   // as a sign-in in this page would
    mock.state.sessions.delete(first);
    await tap.release("answer");
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => [S.locked, S.attempt && S.attempt.state, S.sale.lines.length, sessionStorage.getItem("sales_refused_sale"), sessionStorage.getItem("sales_kept_sale")]);
    check("u1 stale 401: the new session is not locked, the attempt is not ended (status unknown), no basket handed on",
      JSON.stringify(st) === JSON.stringify([false, "unknown", 0, null, null]), JSON.stringify(st));
    check("u1 stale 401: the ignored answer leaves the attempt unknown, not stuck sending (review P3-1)",
      (await page.evaluate(() => S.attempt && S.attempt.why)) === "unexpected");
    check("u1 stale 401: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* UX-03 F9: two 401 refusals in one tab. Each refused sale is kept in the tab for its own account and mode; a second
     refusal never replaces the first. A: Till Manager (demo), B: Zz Rep A. (rep), with baskets that can be told apart. */
  for (const order of [["demo", "rep"], ["rep", "demo"]]) {
    await run("u1 two 401 refusals, restored " + order.join(" then "), async () => {
      const SER = { demo: "ZZ.00.30001", rep: "ZZ.00.40001" };
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      const tap = await postTap(page, "pass");
      const tickets = mock.state.tickets.length;
      await readyToPost(page);                        // A's basket: ZZ.00.30001
      mock.state.sessions.clear();
      await page.click("#post");
      await handedOver(page);
      await login(page, "rep");                       // B signs in: the till is empty
      await page.waitForTimeout(300);
      const empty = await page.evaluate(() => S.sale.lines.length);
      await addLine(page, "2000000000048");           // B's basket: ZZ.00.40001
      await toPay(page);
      await addPay(page, "transfer", "245 000 000");
      await toReview(page);
      mock.state.sessions.clear();
      await page.click("#post");
      await page.waitForFunction(() => S.locked && !S.attempt);
      const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_refused_sale") || "null"));
      check(`u1 two 401 (${order.join(" then ")}): B saw an empty till; both refused sales are kept, each for its own account`,
        empty === 0 && Array.isArray(kept) && kept.length === 2 &&
        JSON.stringify(kept.map((k) => [k.account, k.sale.lines.map((l) => l.serial).join()])) === JSON.stringify([["Till Manager", SER.demo], ["Zz Rep A.", SER.rep]]),
        JSON.stringify(kept && kept.map ? kept.map((k) => [k.account, k.sale.lines.map((l) => l.serial)]) : kept));
      const got = [];
      for (const who of order.concat(order)) {        // each account twice: the second time nothing comes back
        await page.evaluate(() => { if (!S.locked) { S.sale = newSale(); lockDown(); } });
        await login(page, who);
        await page.waitForTimeout(300);
        got.push(await page.evaluate(() => [S.name, S.sale.lines.map((l) => l.serial).join(), !S.attempt, !!(S.refusal && S.refusal.sale === S.sale)]));
      }
      const want = order.concat(order).map((who, i) => [who === "demo" ? "Till Manager" : "Zz Rep A.", i < 2 ? SER[who] : "", true, i < 2]);
      check(`u1 two 401 (${order.join(" then ")}): each sale comes back once, to its own account only, with its refusal`,
        JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
      check(`u1 two 401 (${order.join(" then ")}): nothing posted, nothing left in the tab`,
        tap.n === 2 && mock.state.tickets.length === tickets && (await page.evaluate(() => sessionStorage.getItem("sales_refused_sale"))) === null,
        JSON.stringify([tap.n, mock.state.tickets.length - tickets]));
      check(`u1 two 401 (${order.join(" then ")}): no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("u1 two refused sales, Russian", async () => {
    // the refusal is kept as sent; with the second sentence joined to it, both are still in Russian on the Russian till
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    const t = await page.evaluate(() => {
      setLang("ru");
      const ent = (serial) => ({ account: S.name, mode: S.mode, lastPct: null, text: "Your session has expired. Enter your passcode again.",
        sale: Object.assign(newSale(), { lines: [{ piece_id: serial, serial, price_uzs: 1 }], payments: [] }) });
      sessionStorage.setItem("sales_refused_sale", JSON.stringify([ent("B1"), ent("B2")]));
      takeRefused();
      return refusalBox().querySelector(".oc-main").textContent;
    });
    check("u1 two refused sales, Russian: no English in the box", /[а-я]/.test(t) && !/[A-Za-z]/.test(t) && /Ещё одна/.test(t), t);
    check("u1 two refused sales, Russian: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 refused sales kept as a list", async () => {
    // F9: takeRefused takes only the entry it restores; a write that fails leaves every entry; an unreadable entry is
    // dropped alone; the old single-entry form is still read; the same account refused twice in a mode keeps both
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    const r = await page.evaluate(() => {
      const K = "sales_refused_sale";
      const ent = (account, serial, extra) => Object.assign({ account, mode: S.mode, lastPct: null, text: "refused " + serial,
        sale: Object.assign(newSale(), { lines: [{ piece_id: serial, serial, price_uzs: 1 }], payments: [] }) }, extra || {});
      const list = () => JSON.parse(sessionStorage.getItem(K) || "null");
      const sers = () => (list() || []).map((k) => k.account + ":" + k.sale.lines[0].serial).join();
      const out = [];
      // [0] a write that fails: nothing taken, both entries still there
      sessionStorage.setItem(K, JSON.stringify([ent("Till Manager", "A1"), ent(S.name, "B1")]));
      const orig = storeJSON;
      window.storeJSON = (k, v) => (k === K ? false : orig(k, v));
      out.push([takeRefused(), S.sale.lines.length, sers()]);
      window.storeJSON = orig;
      // [1] taken: only its own entry goes
      out.push([takeRefused(), S.sale.lines[0].serial, sers()]);
      // [2] an unreadable entry is dropped, the good ones stay
      S.sale = newSale();
      sessionStorage.setItem(K, JSON.stringify([{ account: S.name }, ent("Till Manager", "A1"), ent(S.name, "B2")]));
      out.push([takeRefused(), S.sale.lines[0].serial, sers()]);
      // [3] the single entry an earlier till kept (one object, not a list) is still read
      S.sale = newSale();
      sessionStorage.setItem(K, JSON.stringify(ent(S.name, "B3")));
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      // [4] the same account and mode refused twice: the older comes back first, and the box says another is waiting
      S.sale = newSale();
      sessionStorage.setItem(K, JSON.stringify([ent(S.name, "B4"), ent(S.name, "B5")]));
      out.push([takeRefused(), S.sale.lines[0].serial, sers(), /Another sale refused/.test(refusalBox().textContent)]);
      // [5] the waiting one does not come back over a sale kept on screen at the lock; it stays, and is said to wait
      S.sale = newSale();
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, sale: { lines: [{ serial: "ON-SCREEN" }], payments: [] }, lastPct: null }));
      out.push([takeRefused(), sers(), sessionStorage.getItem("sales_kept_sale") !== null]);
      // [6] with nothing kept on screen, it comes back
      sessionStorage.removeItem("sales_kept_sale");
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      // [7] a sale kept in the other mode does not hold the waiting one back (takeKeptSale would not bring it back)
      S.sale = newSale();
      const other = S.mode === "live" ? "training" : "live";
      sessionStorage.setItem(K, JSON.stringify([ent(S.name, "B7", { waiting: true })]));
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: other, sale: { lines: [{ serial: "OTHER" }], payments: [] }, lastPct: null }));
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      // [8] nor does a kept value that cannot be read, or one with no lines
      for (const bad of ["{broken", JSON.stringify({ mode: S.mode, sale: {} })]) {
        S.sale = newSale();
        sessionStorage.setItem(K, JSON.stringify([ent(S.name, "B8", { waiting: true })]));
        sessionStorage.setItem("sales_kept_sale", bad);
        out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K)]);
      }
      // [10] an entry with a blank account is not read: dropped, the good one comes back
      S.sale = newSale();
      sessionStorage.removeItem("sales_kept_sale");
      sessionStorage.setItem(K, JSON.stringify([ent("", "X1"), ent("   ", "X2"), ent(S.name, "B9")]));
      out.push([takeRefused(), S.sale.lines[0].serial, sessionStorage.getItem(K), validRefused(ent("", "X3"))]);
      return out;
    });
    check("u1 refused list: a write that fails takes nothing and keeps both entries",
      JSON.stringify(r[0]) === JSON.stringify([0, 0, "Till Manager:A1,Zz Rep A.:B1"]), JSON.stringify(r[0]));
    check("u1 refused list: only the restored entry is taken", JSON.stringify(r[1]) === JSON.stringify([1, "B1", "Till Manager:A1"]), JSON.stringify(r[1]));
    check("u1 refused list: an unreadable entry is dropped alone", JSON.stringify(r[2]) === JSON.stringify([1, "B2", "Till Manager:A1"]), JSON.stringify(r[2]));
    check("u1 refused list: the earlier single-entry form is read", JSON.stringify(r[3]) === JSON.stringify([1, "B3", null]), JSON.stringify(r[3]));
    check("u1 refused list: same account twice, the older first and another said to wait",
      JSON.stringify(r[4]) === JSON.stringify([1, "B4", "Zz Rep A.:B5", true]), JSON.stringify(r[4]));
    check("u1 refused list: the waiting one never comes back over a sale kept on screen",
      JSON.stringify(r[5]) === JSON.stringify([0, "Zz Rep A.:B5", true]), JSON.stringify(r[5]));
    check("u1 refused list: then it comes back, and the tab holds nothing", JSON.stringify(r[6]) === JSON.stringify([1, "B5", null]), JSON.stringify(r[6]));
    check("u1 refused list: a sale kept in the other mode does not hold the waiting one back",
      JSON.stringify(r[7]) === JSON.stringify([1, "B7", null]), JSON.stringify(r[7]));
    check("u1 refused list: a kept value that cannot be read does not hold it back", JSON.stringify(r[8]) === JSON.stringify([1, "B8", null]), JSON.stringify(r[8]));
    check("u1 refused list: a kept value with no lines does not hold it back", JSON.stringify(r[9]) === JSON.stringify([1, "B8", null]), JSON.stringify(r[9]));
    check("u1 refused list: an entry with a blank account is dropped", JSON.stringify(r[10]) === JSON.stringify([1, "B9", null, false]), JSON.stringify(r[10]));
    check("u1 refused list: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 refused sale waits: one toast", async () => {
    // the waiting refused sale is held back by the sale kept on screen: one toast says both, neither overwrites the other
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "repnocrm" });
    await page.evaluate(() => {
      sessionStorage.setItem("sales_refused_sale", JSON.stringify([{ account: S.name, mode: S.mode, lastPct: null, waiting: true, text: "refused W1",
        sale: Object.assign(newSale(), { lines: [{ piece_id: "W1", serial: "W1", price_uzs: 1 }], payments: [] }) }]));
      sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, lastPct: null,
        sale: Object.assign(newSale(), { lines: [{ piece_id: "K1", serial: "K1", price_uzs: 1 }], payments: [] }) }));
    });
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    const t = await page.textContent("#toast");
    const st = await page.evaluate(() => [S.sale.lines[0].serial, JSON.parse(sessionStorage.getItem("sales_refused_sale")).length]);
    check("u1 refused waits: the kept sale is back, the refused one still in the tab", JSON.stringify(st) === JSON.stringify(["K1", 1]), JSON.stringify(st));
    check("u1 refused waits: one toast says the kept sale and the waiting one",
      /sale in progress is kept: 1 piece/.test(t) && /Another sale refused when the session ended is still kept/.test(t), t);
    check("u1 refused waits: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // F3: the database keeps a Visa card as method "visa" (pos_post_sale); the till sent "card" + "visa"
  async function postPaid(pays, opts = {}) {
    const s = await setup(browser, opts.vp || { width: 1024, height: 768 }, { mode: "live" });
    const tap = await postTap(s.page, "commit-abort");
    await addLine(s.page, "2000000000031");
    await toPay(s.page);
    for (const [k, amt] of pays) await addPay(s.page, k, amt);
    await toReview(s.page);
    await s.page.click("#post");
    await unknownNow(s.page);
    return Object.assign(s, { tap, sent: lastTicket() });
  }
  const openCompare = async (page, id) => {
    await page.evaluate((x) => { location.hash = "#/ticket/" + x; }, id);
    await page.waitForSelector("#compare");
    await page.click("#compare");
    await page.waitForSelector("#oc-compare");
  };
  const diffKeys = (page) => page.$$eval("#oc-compare tr.diff", (rs) => rs.map((r) => r.getAttribute("data-key")).join());
  await run("u1 Visa alone", async () => {
    const { ctx, page, errors, sent } = await postPaid([["visa", "31 500 000"]]);
    check("u1 Visa: the stand-in keeps a Visa card as the database does (method visa)", sent.payments.length === 1 && sent.payments[0].method === "visa" && sent.payments[0].card_type === "visa", JSON.stringify(sent.payments));
    const band = await runCheckUI(page);
    check("u1 Visa: a real Visa sale agrees", /One ticket agrees with this sale: D-000003\./.test(band), band);
    await openCompare(page, sent.ticket.ticket_id);
    const pr = await page.$$eval('#oc-compare tr[data-key="payments"] td', (ts) => ts.map((t) => t.textContent));
    check("u1 Visa: Compare shows Card · Visa on both sides, no difference", (await diffKeys(page)) === "" && pr[0] === pr[1] && /^Card · Visa 31 500 000$/.test(norm(pr[0])), JSON.stringify(pr));
    const line = norm(await page.textContent('#oc-compare tr[data-key="line"]'));
    check("u1 compare (screenshot b): no discount, no −0% in the line", !/0%/.test(line) && !/−/.test(line), line);
    check("u1 compare (screenshot a): the ticket has Back to the sale while a sale is checked", !!(await page.$("#tk-back-sale")));
    await page.click("#tk-back-sale");
    await page.waitForSelector("#screen-review #frozen-sale");
    check("u1 compare (screenshot a): Back to the sale returns to the frozen review", /#\/review$/.test(page.url()) && !!(await page.$("#oc-match")));
    check("u1 Visa: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const order of [["cash", "visa"], ["visa", "cash"]]) {
    await run("u1 split " + order.join(" + "), async () => {
      const amts = { cash: "20 000 000", visa: "11 500 000" };
      const { ctx, page, errors, sent } = await postPaid(order.map((k) => [k, amts[k]]));
      let band = await runCheckUI(page);
      check(`u1 split ${order.join(" + ")}: agrees as stored`, /One ticket agrees with this sale: D-000003\./.test(band), band);
      sent.payments.reverse();                     // the database's order need not be the till's
      await page.click("#oc-back");
      await page.waitForSelector("#post-outcome.unknown");
      band = await runCheckUI(page);
      check(`u1 split ${order.join(" + ")}: agrees in the other order too`, /One ticket agrees with this sale: D-000003\./.test(band), band);
      check(`u1 split ${order.join(" + ")}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  await run("u1 another card type", async () => {
    const { ctx, page, errors, sent } = await postPaid([["visa", "31 500 000"]]);
    const humo = cloneTicket(sent, { ticket_id: tid(81), ticket_no: "D-000081", display_no: "D-000081" });
    humo.payments = [{ payment_id: 902, method: "card", amount: 31500000, raw: "card", card_type: "humo" }];
    sent.payments = [{ payment_id: 903, method: "card", amount: 31500000, raw: "card", card_type: "uzcard" }];
    const band = await runCheckUI(page);
    check("u1 card type: a Humo or an Uzcard ticket does not agree with a Visa sale", /No ticket agrees with this sale\./.test(band), band);
    await openCompare(page, tid(81));
    check("u1 card type: Compare marks only the payments", (await diffKeys(page)) === "payments", await diffKeys(page));
    check("u1 card type: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("u1 client hidden without the Clients right", async () => {
    // F4: the CURRENT Clients right decides every client field, in the frozen review and in Compare, for owner and manager
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live", pass: "rep" });
    await postTap(page, "commit-abort");
    await addLine(page, "2000000000031");
    await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); });
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    await page.click("#post");
    await unknownNow(page);
    const sent = lastTicket();
    const hidden = async (who) => {
      const rv = norm(await page.textContent("#screen-review"));
      check(`u1 no Clients right (${who}): the frozen review shows no client name or id`, !/DLD-9001/.test(rv) && !/Соколова/.test(rv) && !(await page.$("#review-client")), rv.slice(0, 300));
      await runCheckUI(page);
      await openCompare(page, sent.ticket.ticket_id);
      const cells = await page.$$eval('#oc-compare tr[data-key="client"] td', (ts) => ts.map((t) => t.textContent));
      const cmp = norm(await page.textContent("#oc-compare"));
      check(`u1 no Clients right (${who}): Compare shows no client id or name, in the cells or the summary`,
        !/DLD-9001/.test(cmp) && !/Соколова/.test(cmp) && cells.length >= 2 && cells[0] === cells[1] && /Client not shown/.test(cells[0]), JSON.stringify(cells) + " " + cmp);
      check(`u1 no Clients right (${who}): the client still counts by reference (no difference)`, !/client/.test(await diffKeys(page)), await diffKeys(page));
      await page.evaluate(() => go("#/review"));
      await page.waitForSelector("#post-outcome.unknown");
    };
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "boss");                 // a manager without the Clients right
    await page.waitForSelector("#frozen-sale");
    await hidden("manager");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    await login(page, "repnocrm");             // the owner, whose Clients right was taken away before signing in again
    await page.waitForSelector("#frozen-sale");
    check("u1 no Clients right (owner): it is the owner's own review", /Review the sale/.test(await page.textContent("#screen-review h1")));
    await hidden("owner");
    check("u1 no Clients right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  for (const kind of ["unchanged", "discount", "client"]) {
    await run("u1 draft compared: " + kind, async () => {
      // F5: "as it was sent" only when every field the suspended sale holds agrees; it never proves the sale was posted
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      await postTap(page, "abort");
      await addLine(page, "2000000000031");
      await page.selectOption("#seller", "Zz Rep A.");
      await page.click("#walk-in");
      await page.click("#suspend");
      await page.waitForFunction(() => S.drafts && S.drafts.length === 1 && !S.sale.lines.length);
      await page.click("#suspended");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 8);
      let amount = "31 500 000";
      if (kind === "discount") { await page.fill("#lines .line:nth-child(1) input.l-disc", "5"); await page.dispatchEvent("#lines .line:nth-child(1) input.l-disc", "change"); amount = "29 925 000"; }
      if (kind === "client") await page.evaluate(() => { Object.assign(S.sale, { client_id: "DLD-9001", client_name: "Zz Соколова Мария Андреевна", walk_in: false }); renderAll(); });
      await toPay(page, { seller: null, walkIn: false });
      await addPay(page, "cash", amount);
      await toReview(page);
      await page.click("#post");
      await unknownNow(page);
      await runCheckUI(page);
      await page.click("#oc-back");
      await page.waitForSelector("#post-outcome.unknown");
      const t = await outcomeText(page);
      if (kind === "unchanged") check("u1 draft compared: unchanged: on file and agreeing, saying what was compared",
        /Suspended sale #8 is still on file and agrees with this sale in pieces, prices, discounts, sellers and client\./.test(t), t);
      else check(`u1 draft compared: same pieces and seller, other ${kind}: reported as different, proving nothing`,
        /Suspended sale #8 is on file but differs from this sale\. That does not prove anything about this sale\./.test(t) && new RegExp("Differs in: [^.]*" + (kind === "discount" ? "discount" : "client")).test(t) && !/as it was sent/.test(t), t);
      check(`u1 draft compared: ${kind}: the draft id is kept`, (await attemptIn(page)).draft_id === 8);
      check(`u1 draft compared: ${kind}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("lines tools", async () => {
    // the equal-discount button and Set total: each label inside its own button, the buttons apart, all on the screen
    for (const lang of ["en", "ru"]) for (const w of [360, 390]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: 740 }, { touch: true });
      if (lang === "ru") await chooseLang(page, "ru");
      await addLine(page, "2000000000031");
      await addLine(page, "ZZ.00.20001");
      await page.waitForSelector("#same-pct");
      const g = await page.evaluate(() => ["#same-pct", "#set-total"].map((s) => { const n = document.querySelector(s), r = n.getBoundingClientRect(), k = document.createRange(); k.selectNodeContents(n); const t = k.getBoundingClientRect(); return { w: r.width, l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height, tl: t.left - r.left, tr: r.right - t.right, tt: t.top - r.top, tb: r.bottom - t.bottom }; }));
      const [a, b] = g, apart = b.l - a.r >= 7.5 || b.t - a.b >= 7.5;
      check(`lines tools ${w} ${lang}: both labels inside their buttons, 8 px apart, 44 px high, on the screen`,
        apart && g.every((x) => x.h >= 44 && x.l >= 16 && x.r <= w - 16 + 0.5 && x.tl >= 8 && x.tr >= 8 && x.tt >= 0 && x.tb >= 0) && await noHScroll(page), JSON.stringify(g));
      check(`lines tools ${w} ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("u1 390 ru: the ticket number on one line", async () => {
    // screenshot c: at 390 px in Russian the number broke at its hyphen in the check band
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { mode: "live", touch: true });
    await postTap(page, "commit-abort");
    await page.evaluate(() => setLang("ru"));
    await readyToPost(page);
    await page.click("#post");
    await unknownNow(page);
    await runCheckUI(page);
    const nos = await page.$$eval("#check-band .oc-no", (ns) => ns.map((n) => [n.textContent, getComputedStyle(n).whiteSpace, n.getClientRects().length]));
    check("u1 390 ru: every ticket number in the check band keeps to one line", nos.length >= 2 && nos.every(([t, ws, n]) => t === "D-000003" && ws === "nowrap" && n === 1), JSON.stringify(nos));
    check("u1 390 ru: no sideways scroll", await noHScroll(page));
    check("u1 390 ru: the hand-off reads in Russian", norm(await page.textContent("#check-band").catch(() => "")).length > 0 &&
      (await page.evaluate(() => go("#/review")), await page.waitForSelector("#oc-handoff"), norm(await page.textContent("#oc-handoff"))) === "Передать нерешённую продажу");
    await shot(page, "u1-check-390-ru");
    check("u1 390 ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  for (const vp of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1280, height: 800 }]) {
    for (const lang of ["en", "ru"]) {
      const L = `u1 ${vp.width} ${lang}: `;
      await run(L + "outcome", async () => {
        const { ctx, page, errors } = await setup(browser, vp, { mode: "live", touch: vp.width < 1280 });
        await postTap(page, "abort");
        if (lang === "ru") await page.evaluate(() => setLang("ru"));
        await readyToPost(page);
        await page.click("#post");
        await unknownNow(page);
        const t = await outcomeText(page);
        check(L + "the box in the screen's language", lang === "ru" ? t.includes(UNKNOWN_RU) && /Проверить Чеки/.test(t) : t.includes(UNKNOWN_EN) && /Check Tickets/.test(t), t);
        check(L + "frozen review: no sideways scroll", await noHScroll(page));
        check(L + "frozen review: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        await shot(page, `u1-unknown-${vp.width}-${lang}`);
        await checkThenBack(page);
        await page.click("#oc-handoff");
        await yes(page);
        await page.waitForSelector("#screen-sale #case-band");
        const cb = norm(await page.textContent("#case-band"));
        check(L + "the case band in the screen's language", lang === "ru" ? /^1 продажа с неизвестным статусом/.test(cb) : /^1 sale with unknown status/.test(cb), cb);
        check(L + "case band: no sideways scroll", await noHScroll(page));
        check(L + "case band: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        await shot(page, `u1-case-${vp.width}-${lang}`);
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  // ---------------------------------------------- wave 6, slice 6.4, part A: five faults of the live till
  // F1: every column of Tickets is whole in its box, at every width the table is drawn as a table, and the page and the
  // box have no sideways scroll. The rows carry a long client, a long piece, a long seller, a refund and every tag.
  const longTickets = () => {
    const base = mock.state.tickets.find((x) => x.ticket.ticket_no === "D-000002");
    const add = (n, o, line) => mock.state.tickets.push({ ...base, ...(o.client_name !== undefined ? { client_name: o.client_name } : {}),
      ticket: { ...base.ticket, ticket_id: "30000000-0000-4000-8000-0000000001" + String(n).padStart(2, "0"), ...o.ticket }, lines: [{ ...base.lines[0], ...line }] });
    add(1, { client_name: "Zz Вымышленная-Длиннофамильная Александра-Виктория Константиновна", ticket: { ticket_no: "D-000101", colibri_no: "C-104901", seller: "Zz Продавец Длинноимённый В." } },
      { brand_raw: "Invented Maison", item_name: "Grand Heritage Perpetual Calendar Skeleton Tourbillon Piece", net: 1245600000 });
    add(2, { client_name: "ZzНеразрывноеВымышленноеИмяБезЕдиногоПробелаВСередине", ticket: { ticket_no: "D-000102", colibri_no: null, colibri_check: null, status: "void" } },
      { brand_raw: "Invented Maison", item_name: "Unbrokenpiecenamewithoutasinglespaceinthemiddleofit", net: 24600000 });
    add(3, { client_name: "Zz Invented Buyer With A Rather Long Family Name", ticket: { ticket_no: "C-104902", source: "colibri", colibri_no: null, colibri_check: null } },
      { kind: "refund", brand_raw: "Pomellato", item_name: "Nudo Ring", net: 24600000 });
  };
  // What is wrong with the list as drawn now: cells whose text is not whole inside their own cell and the box.
  const tkFaults = (page) => page.evaluate(() => {
    const out = [], box = document.querySelector("#tk-body .tk-scroll"), b = box.getBoundingClientRect(), w = innerWidth;
    if (document.documentElement.scrollWidth > w + 1) out.push(w + ": the page scrolls sideways");
    if (box.scrollWidth > box.clientWidth) out.push(`${w}: the box scrolls sideways by ${box.scrollWidth - box.clientWidth}`);
    for (const c of box.querySelectorAll("th, td")) {
      if (c.offsetParent === null) continue;
      const r = document.createRange(); r.selectNodeContents(c);
      const t = r.getBoundingClientRect(), d = c.getBoundingClientRect(), name = c.className.replace(/tk-h |money| r\b/g, "").trim();
      if (!t.width) { out.push(`${w}: ${c.tagName} ${name} is empty`); continue; }
      if (t.right > Math.min(b.right, d.right) + 1 || t.left < Math.max(b.left, d.left) - 1) out.push(`${w}: ${c.tagName} ${name} "${c.textContent.slice(0, 20)}" is cut`);
      if (/tk-net/.test(name) && c.tagName === "TD" && r.getClientRects().length > 1) out.push(`${w}: the net is on two lines`);
    }
    return [...new Set(out)];
  });
  for (const lang of ["en", "ru"]) {
    await run(`tickets fit ${lang}`, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
      longTickets();
      await page.evaluate((l) => { setLang(l); location.hash = "#/tickets"; }, lang);
      await page.waitForFunction(() => document.querySelectorAll("#tk-list tr.tk-row").length === 7);
      const nets = (await page.$$eval("#tk-list td.tk-net", (ns) => ns.map((n) => n.textContent))).map(norm);
      check(`tickets fit ${lang}: the refund and the large sale are listed`, nets.includes("-24 600 000") && nets.includes("1 245 600 000"), nets.join());
      const bad = [];
      for (let w = 901; w < 1875; w += 25) {
        await page.setViewportSize({ width: Math.min(w, 1850), height: 800 });
        const heads = await page.$$eval("#tk-list thead th", (ns) => ns.filter((n) => n.offsetParent !== null).length);
        if (heads !== 8) bad.push(`${w}: ${heads} columns`);
        bad.push(...await tkFaults(page));
      }
      check(`tickets fit ${lang}: 901 to 1850 px: eight columns, each text whole, no sideways scroll`, bad.length === 0, bad.slice(0, 6).join(" | ") + " (" + bad.length + ")");
      // up to 900 px the rows are folded as before: no head, the net at the right of the number, on one line
      const folded = [];
      for (const w of [360, 390, 599, 600, 768, 900]) {
        await page.setViewportSize({ width: w, height: 800 });
        folded.push(...await page.evaluate(() => { const out = [], w = innerWidth;
          if (document.querySelector("#tk-list thead").offsetParent !== null) out.push(w + ": a table head");
          if (document.documentElement.scrollWidth > w + 1 || document.querySelector(".tk-scroll").scrollWidth > document.querySelector(".tk-scroll").clientWidth) out.push(w + ": sideways scroll");
          for (const r of document.querySelectorAll("#tk-list tr.tk-row")) {
            const n = r.querySelector(".tk-net").getBoundingClientRect(), no = r.querySelector(".tk-numcell").getBoundingClientRect();
            if (n.right > w || n.left < no.left || Math.abs(n.top - no.top) > 12) out.push(w + ": the net is not at the right of the number");
          }
          return out; }));
      }
      check(`tickets fit ${lang}: up to 900 px folded, the net beside the number`, folded.length === 0, folded.slice(0, 6).join(" | "));
      check(`tickets fit ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // F2: the reason box is in sight the moment the till asks for it, and stays clear of the bottom bar.
  // Every corner and the middle of the box is what a finger there would touch, inside the window.
  const inSight = async (page, sel) => { await page.waitForTimeout(60); return page.$eval(sel, (n) => {
    const r = n.getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return `off the screen: ${Math.round(r.top)} to ${Math.round(r.bottom)} of ${innerHeight}`;
    for (const [x, y] of [[r.left + 3, r.top + 3], [r.right - 3, r.top + 3], [r.left + 3, r.bottom - 3], [r.right - 3, r.bottom - 3], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]) {
      const h = document.elementFromPoint(x, y);
      if (h !== n && !n.contains(h)) return "covered by " + (h && (h.id || h.className || h.tagName));
    }
    return "";
  }); };
  const D1 = "#lines .line:nth-child(1) input.l-disc";
  for (const [w, h] of [[768, 1024], [1024, 768], [1180, 820], [390, 844]]) {
    for (const lang of ["en", "ru"]) {
      await run(`reason in sight ${w} ${lang}`, async () => {
        const L = `reason in sight ${w} ${lang}: `;
        const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: w < 1180 });
        if (lang === "ru") await page.evaluate(() => setLang("ru"));
        await addLine(page, "2000000000031");
        await page.click(D1);
        await page.keyboard.type("15");
        const s1 = await inSight(page, "#discount-reason"), s2 = await inSight(page, "#reason-box .lbl");
        check(L + "one piece: the box and its question are in sight as soon as 15% is typed", !s1 && !s2, s1 + " / " + s2);
        check(L + "the focus and what was typed stay in the discount field", await page.$eval(D1, (n) => n === document.activeElement && n.value === "15"));
        check(L + "the discount field is still in sight", !(await inSight(page, D1)), await inSight(page, D1));
        await page.keyboard.type(".5");
        check(L + "typing goes on in the same field", (await valOf(page, D1)) === "15.5" && await page.evaluate(() => S.sale.lines[0].discount_pct === 15.5));
        await page.click("#discount-reason");
        await page.keyboard.type("Zz regular client");
        check(L + "the reason typed: Payment opens", !(await page.$eval("#to-pay", (b) => b.disabled)));
        await page.fill(D1, "5");
        check(L + "10% or less: the box goes", !(await page.isVisible("#reason-box")));
        await page.fill(D1, "12");
        check(L + "above 10% again: the box is back in sight with the same words", !(await inSight(page, "#discount-reason")) && (await valOf(page, "#discount-reason")) === "Zz regular client", await inSight(page, "#discount-reason"));
        // several pieces, the discount on the first
        await page.fill(D1, ""); await page.dispatchEvent(D1, "change");
        await page.evaluate(() => { S.sale.discount_reason = ""; });
        for (const c of ["ZZ.00.20001", "ZZ.00.80001"]) await addLine(page, c);
        await page.evaluate(() => scrollTo(0, 0));
        await page.click(D1);
        await page.keyboard.type("20");
        if (w < 600) {   // a phone: the page never leaves the field being typed in; the box comes once the typing is over
          const y0 = await page.evaluate(() => scrollY);
          check(L + "three pieces: the discount field stays in sight while it is typed in", !(await inSight(page, D1)), await inSight(page, D1));
          await page.keyboard.type(".5"); await page.waitForTimeout(80);
          check(L + "three pieces: typing on moves nothing", (await page.evaluate(() => scrollY)) === y0 && (await valOf(page, D1)) === "20.5");
          await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
          check(L + "three pieces: the focus stays in the field", await page.$eval(D1, (n) => n === document.activeElement && n.value === "20"));
          await page.$eval(D1, (n) => n.blur()); await page.waitForTimeout(320);
        }
        const s3 = await inSight(page, "#discount-reason");
        check(L + "three pieces, the discount on the first: the box is in sight", !s3, s3);
        if (w >= 600) check(L + "three pieces: the focus stays in the discount field", await page.$eval(D1, (n) => n === document.activeElement && n.value === "20"));
        if (w >= 600) check(L + "three pieces: the discount field is still in sight", !(await inSight(page, D1)), await inSight(page, D1));
        // the bar never covers it, wherever the page is scrolled to (on a phone the bar is not pinned and scrolls with it)
        if (w >= 600) {
          const covered = [];
          for (let y = 0; y <= 1200; y += 100) { await page.evaluate((y) => scrollTo(0, y), y); const c = await inSight(page, "#discount-reason"); if (c) covered.push(y + ": " + c); }
          check(L + "wherever the page is scrolled, the bar does not cover the box", covered.length === 0, covered.join(" | "));
        }
        // the same discount given to every line by the button draws the screen again: in sight as well
        await page.evaluate(() => { S.sale.lines.forEach((l) => { l.discount_pct = 0; }); renderAll(); S.lastPct = 20; scrollTo(0, 0); });
        await page.click("#same-pct");
        check(L + "Same % for all lines: the box is in sight", !(await inSight(page, "#discount-reason")), await inSight(page, "#discount-reason"));
        check(L + "no sideways scroll", await noHScroll(page));
        check(L + "buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
        check(L + "no script errors", errors.length === 0, errors.join(" | "));
        await ctx.close();
      });
    }
  }

  // F3: every sentence the server can refuse with has a Russian one. The list is read from the sources themselves: what
  // sales-api answers with (api/index.ts), what the pos_* functions, crm_client_add and the two they call raise
  // (db/functions), and the patterns of POST_REFUSALS, so a refusal added there without its Russian fails here.
  const REPO = path.join(__dirname, "..", "..", "..");
  const SAMPLE = { serial: "ZZ.00.30001", v_held: "7", v_cno: "104233", v_other: "D-000002", v_draft: "8", p_draft: "8", v_client: "DLD-9001", v_mode: "live",
    price: "33 000 000", v_paid: "31500000", v_total: "33000000", id: "30000000-0000-4000-8000-000000000001", seller: "Zz Rep B." };
  function knownRefusalSentences() {
    const out = new Map(), missing = [];      // sentence → the values it must keep
    const add = (s, keep) => out.set(s, (keep || []).filter(Boolean));
    const argSample = (a) => /serial/.test(a) ? SAMPLE.serial : /p_label/.test(a) ? SAMPLE.seller : /pos_fmt_uzs/.test(a) ? SAMPLE.price : /v_label/.test(a) ? SAMPLE.seller : /^p_(ticket|line)$/.test(a) ? SAMPLE.id : SAMPLE[a];
    // the literal's % in turn (%% is one %)
    const fill = (lit, args, where) => {
      const keep = []; let i = 0;
      const s = lit.replace(/''/g, "'").replace(/%%|%s?/g, (m) => {
        if (m === "%%") return "%";
        const a = (args[i++] || "").trim(), v = argSample(a);
        if (v === undefined) { missing.push(where + ": " + lit + " [" + a + "]"); return "?"; }
        if (!/^p_(ticket|line)$/.test(a) && a !== "v_mode") keep.push(v);
        return v;
      });
      add(s, keep);
    };
    const dir = path.join(REPO, "db", "functions");
    const files = fs.readdirSync(dir).filter((f) => /^pos_.*\.sql$/.test(f)).concat("crm_client_add.sql", "acc_seller_pick.sql", "ops_apply_ticket_line.sql");
    for (const f of files) {
      const sql = fs.readFileSync(path.join(dir, f), "utf8").replace(/^\s*--.*$/gm, "");
      for (const m of sql.matchAll(/raise exception\s+'((?:[^']|'')*)'\s*(?:,([\s\S]*?))?;/gi)) {
        if (m[1] === "%") continue;                              // passes on a sentence made elsewhere (read there)
        if (/replace\(k, '_', ' '\)/.test(m[2] || "")) { for (const k of ["name", "phone", "gender", "dob", "owner", "how met", "note"]) add(m[1].replace(/''/g, "'").replace("%", k)); continue; }
        fill(m[1], (m[2] || "").split(/,(?![^(]*\))/), f);
      }
      for (const m of sql.matchAll(/crm_fail\('((?:[^']|'')*)'\s*(\|\|)?/g)) if (!m[2]) add(m[1].replace(/''/g, "'"));
      for (const m of sql.matchAll(/acc_seller_pick\([^,()]+,\s*(?:format\()?'((?:[^']|'')*)'(?:,\s*([\w.()]+?)\))?\)/g)) fill(m[1], [m[2] || ""], f);
    }
    const dups = "DLD-9001, PRS-0002";
    add(`Already on file: ${dups}. Open that record, or say it is a different person.`, dups.split(", "));
    add(`Already on file: ${dups}. Choose that client for this sale, or say it is a different person.`, dups.split(", "));
    const ts = fs.readFileSync(path.join(__dirname, "..", "api", "index.ts"), "utf8");
    const consts = {};
    for (const m of ts.matchAll(/^const (\w+) = ("(?:[^"\\]|\\.)*"|\d+);/gm)) consts[m[1]] = JSON.parse(m[2]);
    const used = (fns) => [...ts.matchAll(new RegExp(`\\b(?:${fns})\\([^;\\n]*?"([a-z_ ]+)"\\)`, "g"))].map((m) => m[1]);
    const values = { field: { number: used("num"), "true or false": used("bool"), "a date": used("dateOrNull"), "an object": used("obj"), "one of": used("enumOrNull") } };
    const tpl = (s) => {
      if (/\$\{field\}/.test(s)) { const k = Object.keys(values.field).find((k) => s.includes(k)); return values.field[k].map((v) => s.replace("${field}", v).replace(/\$\{allowed[^}]*\}/, "live, training")); }
      if (/\$\{what\}/.test(s)) return used(/reference/.test(s) ? "uuid" : "posInt").map((v) => s.replace("${what}", v));
      if (/\$\{k\.replace/.test(s)) return ["name", "phone", "gender", "dob", "owner", "how met", "note"].map((v) => s.replace(/\$\{k\.replace\("_", " "\)\}/, v));
      return [s.replace(/\$\{(\w+)\}/g, (m, n) => (n in consts ? consts[n] : n === "draftId" ? "8" : n === "action" ? "zz_action" : (missing.push("index.ts: " + s), "?")))];
    };
    for (const m of ts.matchAll(/new HttpErr\(4\d\d, (?:"((?:[^"\\]|\\.)*)"|`([^`]*)`)/g)) tpl(m[1] !== undefined ? m[1] : m[2]).forEach((s) => add(s));
    for (const m of ts.matchAll(/json\(\{ error: "([^"]+)" \}/g)) add(m[1]);
    for (const [k, v] of Object.entries(consts)) if (/^(MSG_|NO_ACCESS|OPEN_FROM_PAGE)/.test(k)) add(v);
    for (const m of ts.match(/const NEED_MESSAGES[\s\S]*?\n\};/)[0].matchAll(/: "([^"]+)"/g)) add(m[1]);
    add("Something went wrong on the server.");
    // in POST_REFUSALS for a service or a database of before, or for this suite's stand-in: no source has them now
    add("Enter your passcode again."); add("payments must be a list."); add("new_client must be text.");
    add("piece ZZ.00.30001 is twice in the sale", ["ZZ.00.30001"]); add("seller Zz Rep B. is not a current sales rep", ["Zz Rep B."]); add("No sales rep with that name.");
    add("discount of ZZ.00.30001 must be between 0 and 99.9999", ["ZZ.00.30001"]); add("price of ZZ.00.30001 must be a whole positive number", ["ZZ.00.30001"]);
    add("unknown payment method cheque"); add("card payments need a card type"); add("a payment must be a whole positive amount");
    // crm-api, for the search and the card of a client
    add("This account does not have access to the CRM."); add("Your account can view client records but not change them."); add("That is not a valid client reference."); add("No record with that reference.");
    return { list: [...out], missing };
  }
  await run("refusals in Russian", async () => {
    const { list, missing } = knownRefusalSentences();
    check("refusals: every value in the sources' sentences has a sample here", missing.length === 0, missing.join(" | "));
    // the reading itself: a sentence of each source is in the list, so an empty list cannot pass
    const has = (s) => list.some(([x]) => x === s);
    check("refusals: the list holds the sources' sentences", list.length > 90 && has("piece ZZ.00.30001 is not in stock") && has("piece ZZ.00.30001 is in suspended sale 7") && has("That is not a phone number.") &&
      has("The price of piece ZZ.00.30001 is 33 000 000 so'm in Inventory. Remove the piece and add it again.") && has("choose a seller: Zz Rep B. is not a current sales rep") &&
      has("Colibri receipt 104233 is already on sale D-000002") && has("A sale can hold at most 50 pieces.") && has("price_uzs must be a number.") && has("That is not a valid piece reference.") &&
      has("Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount."), list.length + ": " + list.map(([s]) => s).join(" | "));
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    const uncovered = await page.evaluate((all) => POST_REFUSALS.concat(SESSION_REFUSALS).filter((re) => !all.some((s) => re.test(s))).map(String), list.map(([s]) => s));
    check("refusals: every pattern of POST_REFUSALS has a sentence in the list", uncovered.length === 0, uncovered.join(" | "));
    const said = (l) => page.evaluate(([l, all]) => { setLang(l); return all.map((s) => serverText(s)); }, [l, list.map(([s]) => s)]);
    const ru = await said("ru"), en = await said("en");
    const latin = (t, keep) => keep.reduce((x, k) => x.split(k).join(""), t).replace(/Colibri|CRM|Delardi/g, "").match(/[A-Za-z]+/g);
    const bad = list.map(([s, keep], i) => [s, ru[i], keep]).filter(([s, t, keep]) => t === s || !/[а-яё]/i.test(t) || latin(t, keep) || /[{}]|undefined|null/.test(t));
    check("refusals: every one of them is in Russian on the Russian till", bad.length === 0, bad.length + ": " + bad.map(([s, t]) => s + " → " + t).join(" | "));
    const lost = list.map(([s, keep], i) => [s, ru[i], keep]).filter(([, t, keep]) => keep.some((k) => !t.includes(k) && !t.includes(fmtN(k))));
    check("refusals: the serial, number, price or name in it is kept", lost.length === 0, lost.map(([s, t]) => s + " → " + t).join(" | "));
    check("refusals: in English as the server sent them", list.every(([s], i) => en[i] === s || s.startsWith("the till was switched")), list.filter(([s], i) => en[i] !== s).map(([s]) => s).join(" | "));
    // what decides the outcome is the sentence as sent
    const got = await page.evaluate(async () => { setLang("ru"); try { await api("cancel_draft", { draft_id: 99 }); } catch (e) { return { m: e.message, raw: e.raw, st: e.status, known: knownRefusal(e) }; } });
    check("refusals: e.raw stays exactly as sent, and decides", got && got.raw === "suspended sale 99 not found" && got.known === true && got.m === "Отложенная продажа №99 не найдена.", JSON.stringify(got));
    check("refusals: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("refusals on the Russian screens", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await page.evaluate(() => setLang("ru"));
    await addLine(page, "2000000000031");
    // Suspend refused: the toast
    mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").held = { draft_id: 7 };
    await page.click("#suspend");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    check("refusals ru: Suspend says in Russian which sale holds the piece", norm(await page.textContent("#toast")) === "Изделие ZZ.00.30001 уже в отложенной продаже №7.", await page.textContent("#toast"));
    delete mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").held;
    // Post refused: the box, and the same box after the language is changed
    await toPay(page); await addPay(page, "cash", "31500000"); await toReview(page);
    mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").price_uzs = 33000000;
    await page.click("#post");
    await waitOutcome(page, /33 000 000/);
    const t = await outcomeText(page);
    check("refusals ru: a changed price is said in Russian, with the piece and the price", t.includes("Цена изделия ZZ.00.30001 на Складе — 33 000 000 сум. Уберите изделие и добавьте его снова.") && !/Inventory|Remove/.test(t), t);
    await page.evaluate(() => setLang("en"));
    check("refusals: the box follows the language", /The price of piece ZZ\.00\.30001 is 33 000 000 so'm in Inventory\./.test(await outcomeText(page)), await outcomeText(page));
    await page.evaluate(() => setLang("ru"));
    check("refusals: and back", /Цена изделия ZZ\.00\.30001 на Складе/.test(await outcomeText(page)), await outcomeText(page));
    check("refusals ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // F4: the verb on the button, the state on the ticket
  await run("void in Russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await page.evaluate(() => { setLang("ru"); location.hash = "#/tickets"; });
    await page.waitForSelector("#tk-status");
    check("void ru: the filter names the state", norm(await page.textContent("#tk-status option[value=void]")) === "Аннулирован");
    await page.evaluate(() => { location.hash = "#/ticket/30000000-0000-4000-8000-000000000003"; });
    await page.waitForSelector("#void");
    check("void ru: the button is the verb", norm(await page.textContent("#void")) === "Аннулировать", await page.textContent("#void"));
    await page.click("#void"); await page.fill("#void-reason", "Zz проверка."); await page.click("#void-go");
    const c = await cfInfo(page);
    check("void ru: the last button of the confirm is the verb", c.ok === "Аннулировать" && c.title === "Аннулировать D-000001?", JSON.stringify(c));
    await yes(page);
    await page.waitForSelector("#era-reminder");
    check("void ru: the ticket then says the state", norm(await page.textContent("#screen-ticket .tk-status")) === "АННУЛИРОВАН" && !(await page.$("#void")));
    check("void ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // F5: a new client on the sale: one button edits the form, the other changes the client
  for (const lang of ["en", "ru"]) {
    await run(`new client buttons ${lang}`, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
      await page.evaluate((l) => { setLang(l); S.sale.new_client = { name: "Zz Новикова Елена", phone: null, gender: null, dob: null, dobText: "", owner: null, how_met: null, note: null }; renderAll(); }, lang);
      const t = async (sel) => norm(await page.textContent(sel));
      const edit = await t("#edit-new-client"), change = await t("#find-client");
      check(`new client ${lang}: two buttons, two words`, edit !== change && edit === (lang === "ru" ? "Изменить" : "Edit") && change === (lang === "ru" ? "Сменить клиента" : "Change client"), edit + " / " + change);
      await page.click("#edit-new-client");
      check(`new client ${lang}: the first opens the form as typed`, (await valOf(page, "#add-name")) === "Zz Новикова Елена" && !(await page.$("#client-panel")));
      await page.evaluate(() => closeAddClient(true));
      await page.click("#find-client");
      check(`new client ${lang}: the second opens the search for another client`, !!(await page.$("#client-panel")) && !(await page.$("#add-name")));
      check(`new client ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await browser.close();
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
