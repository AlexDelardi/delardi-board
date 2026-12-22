// Checks for the Delardi Catalogue page, offline, in Chromium through
// Playwright. catalogue-api is replaced by qa/mock.js (invented data).
//   cd catalogue/src && python3 build.py && node qa/test.js
const path = require("path");
const { chromium } = require("playwright");
const { handle, signIn, MODELS, setV2, setGone, setHeld, holdFacets, facetsWaiting, releaseFacets, failFacets, facetsGate } = require("./mock");

const BUILT = require("fs").readFileSync(path.resolve(__dirname, "..", "..", "index.html"), "utf8");
const PAGE = "https://alexdelardi.github.io/delardi-board/catalogue/";   // the built page is served under this made-up address
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/catalogue-api";
let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); } };

// The recorder of calls to kitHubGate: the test fails loudly if the line it hooks was reworded (else it would test nothing).
function recordGates(html) {
  const out = html.replace("function kitHubGate(tool, why) {", "function kitHubGate(tool, why) { (window.__gates = window.__gates || []).push(tool); (window.__targets = window.__targets || []).push(kitHubNext(tool, why));");
  if (out === html) throw new Error("recordGates: function kitHubGate(tool, why) { not found in the built page");
  return out;
}
async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 900 }, hasTouch: !!opts.touch, isMobile: !!opts.mobile, locale: opts.locale || "en-GB" });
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
  await page.goto(PAGE + (opts.hash || ""));
  return { ctx, page, log, errors };
}
// Signs in as the home page would have, then loads the page again: the session is kept on the device.
async function unlock(page, pass = "1234") {
  const s = signIn(pass);
  await page.evaluate((v) => localStorage.setItem("cat_session", v), JSON.stringify(s));
  await page.reload();
  await page.waitForFunction(() => typeof S !== "undefined" && (!S.locked || S.offlineBoot || (window.__gates || []).length > 0));
}
const gates = (page) => page.evaluate(() => [...new Set(window.__gates || [])]);   // each tool name once: a locked page may ask twice
const handedOver = (page) => page.waitForFunction(() => (window.__gates || []).length > 0);
const gated = async (page) => (await gates(page)).length > 0;
const count = (page, sel) => page.locator(sel).count();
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

(async () => {
  const browser = await chromium.launch();
  const total = MODELS.length, inStock = MODELS.filter((m) => m.in_stock).length;
  const transitN = MODELS.filter((m) => !m.in_stock && m.qty_transit > 0).length;
  const shipped = MODELS.find((m) => !m.in_stock && m.qty_transit > 0);
  // v19: designs that can be ordered (invented ZZ designs in the mock)
  const orderN = MODELS.filter((m) => m.to_order).length;
  const orderOnlyN = MODELS.filter((m) => m.to_order && !m.in_stock && !m.qty_transit).length;

  // ---------------------------------------------------------------- the gate
  {
    const { ctx, page, log, errors } = await open(browser);
    ok((await gates(page)).join() === "catalogue", "no session: the page hands over to the home page's sign-in");
    ok(log.length === 0, "nothing is asked of the API before there is a session", log);
    ok(!(await page.$("#gate")) && !(await page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !log.some((b) => b.action === "unlock"), "the page has no passcode card of its own, and never calls unlock");
    await unlock(page, "0000");
    ok((await gates(page)).join() === "catalogue" && await page.evaluate(() => S.locked && S.session === null && !localStorage.getItem("cat_session")), "a login without catalogue access is handed to the home page, which tells it, and the session is dropped");
    await unlock(page);
    ok(!(await gated(page)) && await page.evaluate(() => !S.locked), "a session opens the catalogue");
    ok(await page.evaluate(() => !!localStorage.getItem("cat_session")), "the session is kept on the device");

    // --------------------------------------------------------------- start
    ok(await count(page, ".entry a") === 4 && await count(page, ".entry a[href='#/types']") === 0 && await count(page, ".entry a[href='#/selection']") === 1,
      "the start screen offers brands, category, collections and the selection; Retail category is gone");
    await page.waitForSelector(".cards .card");
    ok(await count(page, ".cards .card") === 8, "eight new arrivals");
    ok((await page.textContent(".hero p")).includes(String(inStock)), "the start screen counts the pieces in stock");
    ok(await count(page, ".foot-note") === 0 && !/Data as of|23 October 2026/.test(await page.textContent("#app")), "no date of the last load on the start screen: stock and sales are live");

    // -------------------------------------------------------------- brands
    await page.click(".entry a[href='#/brands']"); await settle(page);
    ok(await count(page, ".tile") === new Set(MODELS.filter((m) => m.in_stock || m.qty_transit > 0 || m.to_order).map((m) => m.brand)).size,
      "one tile per brand with something in stock, in transit or to order");
    // 3 Dec 2026: a new brand whose first order is on its way has a tile, counted and opening on its pieces in transit
    const nv = await page.$eval(".tile:has-text('Nordvik')", (n) => [n.getAttribute("href"), n.querySelector(".meta").textContent]);
    ok(/avail=transit/.test(nv[0]) && nv[1] === "0 in stock · 2 in transit · 2 models", "a brand with only pieces in transit gets a tile that opens on them", nv);
    await page.click(".tile:has-text('Nordvik')"); await page.waitForSelector(".cards .card");
    ok(lastF(log).availability === "transit" && await count(page, ".cards .card") === 2, "the new brand's tile lists its two designs in transit", lastF(log));
    await page.goto(PAGE + "#/brands"); await settle(page);
    const au = await page.$eval(".tile:has-text('Aurelle')", (n) => n.querySelector(".meta").textContent);
    ok(/ · \d+ in transit · \d+ to order · \d+ models$/.test(au), "a brand's tile counts its designs in transit and to order beside those in stock", au);
    ok(await count(page, ".tile.dim") === 0, "no dimmed tiles: a brand with nothing in stock has no tile");
    await page.click(".tile:has-text('Aurelle')"); await page.waitForSelector(".cards .card");
    ok((await page.textContent("h1.page")) === "Aurelle", "a brand tile opens that brand's list");
    // F10: a list opened with no availability shows what is in the boutique, and "In stock" on the tile means the same
    ok(lastF(log).availability === "boutique" && (await page.textContent(".count-line")).startsWith(MODELS.filter((m) => m.brand === "Aurelle" && m.in_stock).length + " models"), "the count matches the brand's pieces in the boutique", lastF(log));
    ok(au.startsWith((await page.textContent(".count-line")).split(" ")[0] + " in stock"), "the tile's In stock count is the number of designs its list shows", [au, await page.textContent(".count-line")]);
    ok(await count(page, ".pills .chip") === 2 && (await page.textContent(".pills")).includes("In stock"), "the brand shows as a pill, beside In stock");

    // ---------------------------------------------------- categories, types
    await page.goto(PAGE + "#/categories"); await settle(page);
    ok(await count(page, ".tile") === 3, "three categories");
    await page.goto(PAGE + "#/types"); await settle(page);
    ok(await count(page, "h2.group-h") === 0 && (await page.textContent("h1.page")) === "Category", "the old Retail category address opens Category");
    await page.goto(PAGE + "#/list?type=watch"); await page.waitForSelector(".cards .card");
    ok(lastF(log).types && lastF(log).types[0] === "watch", "a type address filters on that type", lastF(log));

    // --------------------------------------------------------- collections
    await page.goto(PAGE + "#/collections"); await settle(page);
    const allColl = await count(page, ".tile");
    await page.click(".chiprow a:has-text('Orsino')"); await settle(page);
    ok(await count(page, ".tile") === 1 && allColl > 1, "the brand chips narrow the collections", allColl);
    await page.click(".tile:has-text('Corsa')"); await page.waitForSelector(".cards .card");
    ok((await page.textContent("h1.page")) === "Corsa", "a collection tile opens that collection");
    const req = lastF(log);
    ok(req.collections[0].collection === "Corsa" && req.collections[0].brand === "Orsino" && req.brands[0] === "Orsino", "a collection is asked for with its brand", req);

    // ------------------------------------------------------------- search
    await page.goto(PAGE + "#/"); await settle(page);
    await page.fill("#q-start", "glacier"); await page.press("#q-start", "Enter"); await page.waitForSelector("h1.page:has-text('glacier')"); await page.waitForSelector(".cards .card");
    ok(lastF(log).q === "glacier", "the start search goes to the list", lastF(log));
    ok((await page.textContent("h1.page")).includes("glacier"), "the list says what was searched");
    await page.fill("#q-list", "glacier uno"); await page.waitForTimeout(700);
    ok(lastF(log).q === "glacier uno", "the list search narrows in place", lastF(log));
    ok((await page.evaluate(() => location.hash)).includes("q=glacier+uno"), "the address follows the search");
    await page.fill("#q-list", "nothing-like-this"); await page.waitForTimeout(700);
    ok(await page.isVisible(".empty"), "an empty result says so");

    // ----------------------------------------------------- the full list
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".cards .card") === 60, "the first 60 models");
    await page.click(".more .btn"); await page.waitForFunction((n) => document.querySelectorAll(".cards .card").length === n, total);
    ok(await count(page, ".cards .card") === total, "show more loads the rest");
    ok(!(await page.isVisible(".more")), "nothing more to show at the end");
    ok(await count(page, ".card.out") === total - inStock - transitN - orderOnlyN, "sold-out models are greyed, those to order are not");
    ok(transitN > 0 && await count(page, ".card .stock.transit") === transitN, "models on their way say In transit, not Sold out", transitN);
    ok(await count(page, ".card .dots") > 0, "models in several colours show their colours");
    ok(await count(page, ".card .ph.photo img") === MODELS.filter((m) => m.image_key).length, "models with a photo show it on the card", await count(page, ".card .ph.photo img"));
    ok(await count(page, ".card .ph:not(.photo)") === total - MODELS.filter((m) => m.image_key).length, "the rest keep the placeholder");
    ok(await count(page, ".card .flagmark") === MODELS.filter((m) => m.missing_crucial.length).length, "incomplete models carry the mark");
    const firstOut = await page.evaluate(() => [...document.querySelectorAll(".cards .card")].findIndex((c) => c.classList.contains("out")));
    ok(firstOut === inStock + transitN + orderOnlyN, "newest first puts the pieces in stock first, then those in transit, then those to order", firstOut);

    await page.click(".seg button:has-text('In stock')"); await page.waitForFunction(() => location.hash.includes("avail=boutique"));
    await page.waitForFunction((n) => document.querySelectorAll(".cards .card").length === Math.min(60, n), inStock);
    ok(await count(page, ".card.out") === 0 && await count(page, ".card .stock.transit") === 0, "In stock is what is in the boutique: the sold-out models and those in transit are left out");

    await page.selectOption("select.btn", "price_asc"); await page.waitForFunction(() => location.hash.includes("sort=price_asc"));
    await settle(page);
    const prices = await page.$$eval(".card .price", (ns) => ns.map((n) => Number(n.textContent.replace(/[^0-9]/g, ""))));
    ok(prices.every((p, i) => i === 0 || p >= prices[i - 1]), "price low to high is in order");

    // ----------------------------------------------------------- filters
    await page.click(".listbar .btn:has-text('Filters')");
    ok(await page.isVisible(".sheet"), "the filters open");
    await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    await page.click(".sheet .grp:has-text('Category') .chip:has-text('Watches')"); await page.waitForTimeout(450);
    await page.click(".sheet .grp:has-text('Gender') .chip:has-text('Men'):not(:has-text('Women'))"); await page.waitForTimeout(450);
    await page.fill(".sheet .grp:has-text('Price') .range input >> nth=0", "50 000 000");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("gender=men"));
    await page.waitForSelector(".cards .card, .empty");
    const fr = lastF(log);
    ok(fr.category === "watch" && fr.genders[0] === "men" && fr.price_min_uzs === 50_000_000, "the filters reach the API (price in full UZS, grouped entry accepted)", fr);
    ok((await page.textContent(".listbar .badge")) === "4", "the filter button counts what is on (In stock too)");
    ok(await count(page, ".pills .chip") === 4, "each filter shows as a pill (and In stock, chosen above)");
    await page.click(".pills .chip:has-text('Men'):not(:has-text('Women'))"); await page.waitForFunction(() => !location.hash.includes("gender") && document.querySelectorAll(".pills .chip").length === 3);
    ok(await count(page, ".pills .chip") === 3, "a pill takes its filter off");
    await page.click(".listbar .btn:has-text('Filters')");
    await page.evaluate(() => kitShellOpen()); await page.waitForSelector("#kit-menu");
    await page.keyboard.press("Escape");
    ok(!(await page.$("#kit-menu")) && await page.isVisible(".sheet"), "Escape with the kit menu open closes the menu, not the filters");
    await page.keyboard.press("Escape");
    ok(!(await page.isVisible(".sheet")), "Escape closes the filters");

    // --------------------------------------------------- amounts, model
    await page.goto(PAGE + "#/list?brand=Montvert"); await page.waitForSelector(".cards .card");
    await page.click("header.kit-head [data-part=switches] [aria-label='Hide amounts']");
    ok((await page.textContent(".card .price")) === "•••", "the eye hides the prices");
    ok(await page.evaluate(() => localStorage.getItem("cat_hide_amounts") === "1"), "the device remembers hidden amounts");
    await page.click("header.kit-head [data-part=switches] [aria-label='Show amounts']");
    const firstId = await page.$eval(".cards .card", (a) => decodeURIComponent(a.getAttribute("href").split("/").pop()));
    await page.click(".cards .card >> nth=0"); await page.waitForSelector(".mp-top");
    ok(log.at(-1).action === "model" && log.at(-1).model_id === firstId, "a card opens its model", log.at(-1));
    ok(await page.isVisible(".crumbs a:has-text('Montvert')"), "the model page leads back to the brand");
    await page.goBack(); await page.waitForSelector(".cards .card");
    ok((await page.textContent("h1.page")) === "Montvert", "back returns to the list");

    // ---------------------------------------------------------- model page
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-title")) === ring.model_name, "the title is the model name", await page.textContent(".mp-title"));
    ok(await count(page, ".mp-colour") === 3, "one switch per colour");
    ok(await page.getAttribute(".mp-colour >> nth=0", "aria-pressed") === "true", "the first colour in stock is shown");
    ok((await page.textContent(".mp-price")).replace(/\D/g, "") === String(ring.price_min_uzs), "the price of that colour", await page.textContent(".mp-price"));
    ok((await page.textContent(".mp-stock")).includes(ring.size_keys[0]), "the sizes in stock", ring.size_keys);
    ok((await count(page, ".facts .fact")) === 7, "seven crucial facts at the top");
    ok((await page.textContent(".facts")).includes("White gold, 750 (18K)"), "material reads as metal and fineness", await page.textContent(".facts"));
    ok((await page.textContent(".facts")).includes("Diamonds, 0.55 ct"), "stones read with their weight");
    const links = await page.$$eval(".facts a.fact-link", (ns) => ns.map((n) => [n.textContent, n.getAttribute("href")]));
    const has = (re) => links.some(([, h]) => re.test(decodeURIComponent(h)));
    ok(has(/coll=[^&]+::/) && has(/brand=/), "the collection opens its list, named with its brand", links);
    ok(has(/category=jewellery$/) && has(/type=ring/), "category and type open their lists", links);
    ok(has(/metal=white_gold/), "the material opens the same metal", links);
    ok(has(/gender=/), "the gender opens its list", links);
    await page.click(".facts a.fact-link:has-text('White gold')");
    await page.waitForFunction(() => location.hash.includes("metal=white_gold")); await page.waitForSelector(".cards .card, .empty");
    for (let i = 0; i < 30 && !(lastF(log).materials || []).length; i++) await page.waitForTimeout(100);
    ok((lastF(log).materials || [])[0] === "white_gold", "the metal list asks for that metal", log.slice(-3));
    await page.goBack(); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".advisor .story"), "the advisor's story shows");
    ok((await page.textContent(".advisor")).includes("Signature line"), "a signature line is called out");
    ok((await page.textContent(".advisor")).includes("Polished by hand"), "in English the value stays English");
    ok(await count(page, ".spec .unv") === 2, "unconfirmed and conflicting values carry the mark", await count(page, ".spec .unv"));
    ok(await count(page, ".spec .unv.conflict") === 1, "a conflict has its own mark");
    ok(await count(page, ".spec .tbc") > 0, "missing details read TBC");
    ok(await page.isVisible("details.owner"), "the owner sees the data and sources block");
    ok(await count(page, ".mp-body ~ .cards .card, .cards .card") > 0, "matching pieces are listed");
    // who bought it
    ok(await page.isVisible(".buyers h2:has-text('Who bought it')"), "the item page has a 'Who bought it' block");
    ok((await page.textContent(".buyers .section-h .muted")).includes("Sold 8 times") && (await page.textContent(".buyers .section-h .muted")).includes("all colours"), "it counts pieces across all colours", await page.textContent(".buyers .section-h"));
    ok(await count(page, ".buyer") === 5, "the five latest show first");
    ok((await page.textContent(".buyer >> nth=0")).includes("Return") && await page.isVisible(".buyer.refund >> nth=0"), "a return is its own line, labelled");
    ok((await page.textContent(".buyer >> nth=1")).includes("Zz Test Client One") && (await page.textContent(".buyer >> nth=2")).includes("Zz Test Owner Family"), "newest first");
    ok(await page.getAttribute(".buyer >> nth=1 >> a.b-client", "href") === "../crm/#CL-TEST-1", "the client opens in CRM");
    ok(await page.getAttribute(".buyer >> nth=1 >> a.b-ticket", "href") === "../registry/#/ticket/00000000-0000-4000-8000-000000000001", "the ticket opens in the Registry");
    ok((await page.textContent(".buyer >> nth=1")).includes("SER-T-1") && (await page.textContent(".buyer >> nth=1")).includes("size 54") && (await page.textContent(".buyer >> nth=1")).includes("Seller A."), "serial, size and seller from the ticket");
    ok((await page.textContent(".buyer >> nth=1 >> .b-price")).replace(/\D/g, "") === "31000000", "the price paid");
    ok(await page.isVisible(".buyer.here >> nth=0") && (await page.textContent(".buyer.here")).includes("This colour"), "a purchase of the colour on screen is marked");
    ok((await page.textContent(".buyer >> nth=2")).includes("Related party") && (await page.textContent(".buyer >> nth=2")).includes("2 pcs"), "a related-party purchase is marked, with its quantity");
    ok(await count(page, ".buyer >> nth=2 >> a.b-ticket") === 0, "no ticket link where there was no ticket");
    await page.click(".buyers .linkbtn:has-text('Show all 8')");
    ok(await count(page, ".buyer") === 8, "'Show all' lists every purchase and return");
    await page.click("header.kit-head [data-part=switches] [aria-label='Hide amounts']");
    ok((await page.textContent(".buyer >> nth=1 >> .b-price")).includes("•••"), "the eye button hides what was paid");
    await page.click("header.kit-head [data-part=switches] [aria-label='Show amounts']");
    ok(!(await page.textContent("main")).includes("SN" + ring.model_id), "serial numbers are not on the page");
    ok(await count(page, ".mp-gallery .g-strip img") === 2, "the colour on screen shows its own photos", await count(page, ".mp-gallery .g-strip img"));
    ok(await count(page, ".g-thumb") === 2, "one thumbnail per photo");
    ok((await page.getAttribute(".g-strip img >> nth=0", "src")).startsWith("https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/"), "photos come from the catalogue's storage");
    await page.click(".g-thumb >> nth=1"); await page.waitForTimeout(600);
    ok(await page.getAttribute(".g-thumb >> nth=1", "aria-current") === "true", "a thumbnail moves the gallery");
    // a sibling colour: its own metal colour, the rest carried over
    await page.click(".mp-colour >> nth=2"); await settle(page);
    ok((await page.evaluate(() => location.hash)).includes("?v="), "the colour is in the address");
    ok(await page.getAttribute(".mp-colour >> nth=2", "aria-pressed") === "true", "the switch moves");
    ok((await page.textContent(".facts")).includes("Rose gold"), "metal follows the colour", await page.textContent(".facts"));
    ok(await count(page, ".val.inh") > 0, "facts from another colour are marked as carried over");
    ok((await page.textContent(".mp-stock")).includes("Sold out"), "a sold-out colour says so");
    ok(await page.isVisible(".g-note"), "a colour without photos borrows another colour's, marked");
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".advisor h2")) === "Для консультанта", "the advisor block in Russian");
    ok((await page.textContent(".advisor .story")).includes("Выдуманная"), "the Russian story in Russian");
    ok((await page.textContent(".advisor")).includes("Отполировано вручную") && !(await page.textContent(".advisor")).includes("Polished by hand"), "a value with its own Russian shows it in Russian");
    ok((await page.textContent(".desc")).includes("Colibri"), "the Russian description is Colibri's");
    await setLangUI(page, "en"); await settle(page);
    const watch = MODELS.find((m) => m.category === "watch" && m.in_stock);
    await page.goto(PAGE + "#/model/" + watch.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".facts")).includes(watch.case_mm + " mm"), "a watch shows its case size", await page.textContent(".facts"));
    ok((await page.textContent(".spec-grid")).includes("Movement"), "a watch has its movement section");
    const stony = MODELS.find((m) => m.category === "jewellery" && m.stone_keys.length > 1 && m.in_stock);
    await page.goto(PAGE + "#/model/" + stony.model_id); await page.waitForSelector(".mp-top");
    const sl = await page.$$eval(".facts a.fact-link", (ns) => ns.map((n) => n.getAttribute("href")));
    ok(sl.some((h) => h.includes("stone=diamond")) && sl.some((h) => h.includes("stone=sapphire")), "each stone opens its own list", sl);
    // v13: a stoneless piece reads "No stones" instead of a wall of empty stone rows
    const plain = MODELS.find((m) => m.category === "jewellery" && m.stone_keys.length === 0 && m.in_stock);
    await page.goto(PAGE + "#/model/" + plain.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".facts")).includes("No stones"), "a stoneless piece reads No stones at the top", await page.textContent(".facts"));
    const stoneRows = await page.evaluate(() => {
      const h = [...document.querySelectorAll(".spec-sec h3")].find((x) => x.textContent === "Stones");
      return h ? h.parentElement.querySelectorAll(".spec").length : -1;
    });
    ok(stoneRows === 1, "the stones block collapses to a single line", stoneRows);
    ok((await page.textContent(".spec-grid")).includes("No stones"), "the single line reads No stones");
    // v13: a spec row that does not apply to the kind of piece is dropped when empty
    const earr = MODELS.find((m) => m.retail_category === "earrings" && m.in_stock);
    await page.goto(PAGE + "#/model/" + earr.model_id); await page.waitForSelector(".mp-top");
    ok(!(await page.textContent(".spec-grid")).includes("Ring size"), "ring size is not shown on earrings");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".spec-grid")).includes("Ring size"), "ring size is shown on a ring");
    // v9: brand logos
    const logos = await page.evaluate(() => BRAND_LOGOS.map((b) => brandLogo(b)));
    const fs = require("fs");
    ok(logos.length === 17 && logos.every((l) => l && fs.existsSync(path.resolve(__dirname, "..", "..", l))), "every brand logo named in the page is in catalogue/brands", logos.filter((l) => !fs.existsSync(path.resolve(__dirname, "..", "..", l))));
    ok(await page.evaluate(() => brandLogo("Aurelle") === null && brandLogo("Fabio Collection") === "brands/fabio-collection.png"), "a brand without a logo keeps its name");
    // v8: in transit
    await page.goto(PAGE + "#/model/" + shipped.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.transit"), "a model on its way says In transit");
    ok((await page.textContent(".mp-stock")).includes("2 in transit") && (await page.textContent(".mp-stock")).includes("Shipped 14.10.2026"), "the model page counts the pieces on their way and the shipping date", await page.textContent(".mp-stock"));
    ok(!(await page.textContent(".mp-stock")).includes("Sold out"), "in transit is not sold out");
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".mp-stock")).includes("В пути"), "in transit in Russian");
    await setLangUI(page, "en"); await settle(page);
    await page.goto(PAGE + "#/list?avail=transit"); await page.waitForSelector(".cards .card");
    ok(lastF(log).availability === "transit" && await count(page, ".cards .card") === transitN, "the In transit filter lists only them", lastF(log));

    // v19: To order
    await page.goto(PAGE + "#/list?avail=order"); await page.waitForSelector(".cards .card");
    ok(lastF(log).availability === "order" && await count(page, ".cards .card") === orderN && orderN === 5, "the To order filter lists the marked designs", [lastF(log), await count(page, ".cards .card")]);
    ok((await page.textContent("h1.page")) === "To order", "the To order list is titled To order", await page.textContent("h1.page"));
    await openFilters(page);
    ok(JSON.stringify(await page.$$eval(".sheet .grp:has-text('Stock') .chip", (ns) => ns.map((n) => n.firstChild.textContent.trim()))) === JSON.stringify(["All", "In stock", "In transit", "To order", "Sold out"]), "the Stock group: All, In stock, In transit, To order, Sold out", await page.$$eval(".sheet .grp:has-text('Stock') .chip", (ns) => ns.map((n) => n.firstChild.textContent.trim())));
    ok(await page.getAttribute(".sheet .grp:has-text('Stock') .chip:has-text('To order')", "aria-pressed") === "true", "the address avail=order opens with To order chosen");
    await pickChip(page, "Stock", "Sold out"); await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("avail=out")); await page.waitForSelector(".cards .card.out");
    ok(lastF(log).availability === "out" && await count(page, ".cards .card[href*='ZZ']") === 0, "Sold out leaves the marked designs out", lastF(log));
    ok(await count(page, ".card.out") === Math.min(60, total - inStock - transitN - orderOnlyN), "Sold out lists only the unmarked ones", await count(page, ".card.out"));
    await openFilters(page);
    await pickChip(page, "Stock", "To order"); await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("avail=order")); await page.waitForSelector(".cards .card");
    ok(lastF(log).availability === "order", "the To order chip asks for availability order", lastF(log));
    // F3: the price filter and price sorts read the order price of a design to order (no piece)
    {
      const ids = () => page.$$eval(".cards .card", (ns) => ns.map((n) => n.getAttribute("href").split("/").pop()));
      await page.goto(PAGE + "#/list?avail=all&pmin=7500000&pmax=8500000"); await page.waitForSelector(".cards .card");
      ok(lastF(log).price_min_uzs === 7500000 && (await ids()).includes("ZZ0001") && !(await ids()).includes("ZZ0002"), "a price range around its order price finds a design to order", [lastF(log), await ids()]);
      await page.goto(PAGE + "#/list?avail=order&sort=price_asc"); await page.waitForSelector(".cards .card");
      ok(JSON.stringify(await ids()) === JSON.stringify(["ZZ0001", "ZZ0004", "ZZ0003", "ZZ0002", "ZZ0005"]), "price ascending places a design to order by its order price", await ids());
      await page.goto(PAGE + "#/list?avail=order&sort=price_desc"); await page.waitForSelector(".cards .card");
      ok(JSON.stringify(await ids()) === JSON.stringify(["ZZ0003", "ZZ0004", "ZZ0001", "ZZ0002", "ZZ0005"]), "price descending likewise", await ids());
    }
    // the cards
    const zc = (id) => ".card[href='#/model/" + id + "']";
    ok((await page.textContent(zc("ZZ0001") + " .stock.order")) === "To order" && !(await page.getAttribute(zc("ZZ0001"), "class")).includes("out"), "a marked design with nothing in stock reads To order, not greyed");
    ok(/^Recommended price .*8 000 000/.test(await page.textContent(zc("ZZ0001") + " .price[data-order-price]")), "its card shows the order price as a recommended price", await page.textContent(zc("ZZ0001") + " .price"));
    ok((await page.textContent(zc("ZZ0002") + " .price[data-order-price]")) === "Price on request", "without an order price the card says Price on request", await page.textContent(zc("ZZ0002") + " .price"));
    ok((await page.textContent(zc("ZZ0003") + " .stock.in")) === "In stock" && (await page.textContent(zc("ZZ0003") + " .price")).includes("20 000 000") && await count(page, zc("ZZ0003") + " .stock.order") === 0 && await count(page, zc("ZZ0003") + " .price[data-order-price]") === 0, "a marked design with a piece in stock shows In stock and the piece price");
    await page.click("header.kit-head [data-part=switches] [aria-label='Hide amounts']");
    ok((await page.textContent(zc("ZZ0001") + " .price")) === "•••" && (await page.textContent(zc("ZZ0002") + " .price")) === "•••", "the eye hides the order price and Price on request");
    await page.click("header.kit-head [data-part=switches] [aria-label='Show amounts']");
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(zc("ZZ0001") + " .stock.order")) === "Под заказ" && (await page.textContent(zc("ZZ0002") + " .price")) === "Цена по запросу", "the card in Russian", await page.textContent(zc("ZZ0002") + " .price"));
    await page.click(".listbar .btn:has-text('Фильтры')"); await page.waitForSelector(".sheet .grp .chip .cnt");
    ok(await count(page, ".sheet .grp .chip:has-text('Под заказ')") === 1, "the To order chip in Russian");
    await page.click(".sheet header .btn >> nth=0"); await setLangUI(page, "en"); await settle(page);
    // the design page
    await page.goto(PAGE + "#/model/ZZ0001"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-stock .stock.order")) === "To order" && await count(page, ".mp-stock .stock.out") === 0, "a marked colour without pieces says To order");
    ok((await page.textContent(".mp-order")).includes("Sizes to order: 50-60"), "the sizes to order", await page.textContent(".mp-order"));
    ok(/^Recommended price .*8 000 000/.test(await page.textContent(".mp-price")), "its order price, as a recommended price", await page.textContent(".mp-price"));
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".mp-stock .stock.order")) === "Под заказ" && (await page.textContent(".mp-order")).includes("Размеры под заказ: 50-60"), "to order and its sizes in Russian", await page.textContent(".mp-order"));
    await setLangUI(page, "en"); await settle(page);
    await page.goto(PAGE + "#/model/ZZ0002"); await page.waitForSelector(".mp-top");
    ok(await count(page, ".mp-order") === 0, "no sizes line without sizes", await page.textContent(".mp-top"));
    ok((await page.textContent(".mp-price")) === "Price on request", "no order price reads Price on request", await page.textContent(".mp-price"));
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".mp-price")) === "Цена по запросу", "Price on request in Russian");
    await setLangUI(page, "en"); await settle(page);
    await page.click("header.kit-head [data-part=switches] [aria-label='Hide amounts']");
    ok((await page.textContent(".mp-price")) === "•••", "the eye hides Price on request on the design page");
    await page.click("header.kit-head [data-part=switches] [aria-label='Show amounts']");
    await page.goto(PAGE + "#/model/ZZ0003"); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.in") && await count(page, ".mp-stock .stock.order") === 0 && (await page.textContent(".mp-price")).includes("20 000 000"), "a marked colour with a piece keeps today's view and the piece price");
    ok((await page.textContent(".mp-order")) === "Can also be ordered: sizes 52-56", "plus the line Can also be ordered with the sizes", await page.textContent(".mp-order"));
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".mp-order")) === "Также можно заказать: размеры 52-56", "the line in Russian", await page.textContent(".mp-order"));
    await setLangUI(page, "en"); await settle(page);
    ok(!(await page.getAttribute(".mp-price", "class")).includes("out"), "the stock price is not greyed");
    await page.goto(PAGE + "#/model/ZZ0005"); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.transit") && (await page.textContent(".mp-order")) === "Can also be ordered: sizes 50-60", "a marked colour only in transit also reads Can also be ordered", await page.textContent(".mp-stock"));
    // F6: the line shows on the design page whenever a colour of the design is marked and the colour shown has stock,
    // naming the colours to order (here: White gold in stock, not marked; Yellow gold marked, no piece)
    {
      const z3 = MODELS.find((m) => m.model_id === "ZZ0003");
      const keep = { colours: z3.colours, variant_count: z3.variant_count };
      Object.assign(z3, { variant_count: 2, colours: [{ variant_id: "ZZ0003-WG", colour_code: "WG", in_stock: true, qty_transit: 0, to_order: false, order_price_uzs: null, order_sizes: null },
        { variant_id: "ZZ0003-YG", colour_code: "YG", in_stock: false, qty_transit: 0, to_order: true, order_price_uzs: 9_000_000, order_sizes: "52-56" }] });
      await page.goto(PAGE + "#/model/ZZ0003?v=ZZ0003-WG"); await page.reload(); await page.waitForSelector(".mp-top");
      ok(await page.isVisible(".mp-stock .stock.in") && (await page.textContent(".mp-order")) === "Can also be ordered: Yellow gold, sizes 52-56", "F6: a colour in stock names another colour that can be ordered", await page.textContent(".mp-stock"));
      await setLangUI(page, "ru"); await settle(page);
      ok((await page.textContent(".mp-order")) === "Также можно заказать: Жёлтое золото, размеры 52-56", "F6: in Russian", await page.textContent(".mp-order"));
      await setLangUI(page, "en"); await settle(page);
      await page.click(".mp-colour >> nth=1"); await settle(page);
      ok(await page.isVisible(".mp-stock .stock.order") && (await page.textContent(".mp-order")) === "Sizes to order: 52-56", "F6: the marked colour itself still reads To order with its sizes", await page.textContent(".mp-stock"));
      Object.assign(z3, keep);
    }
    await page.goto(PAGE + "#/model/ZZ0001"); await page.waitForSelector(".mp-top");
    ok(!(await page.getAttribute(".mp-price", "class")).includes("out"), "the order price is not greyed like a sold-out price", await page.getAttribute(".mp-price", "class"));
    await page.goto(PAGE + "#/model/ZZ0004"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-colour >> nth=0")).includes("to order") && (await page.textContent(".mp-colour >> nth=1")).includes("sold out"), "colour chips: a marked colour reads to order, the other sold out", await page.textContent(".mp-colours"));
    ok((await page.textContent(".mp-order")).includes("14-18") && (await page.textContent(".mp-price")).includes("12 000 000"), "the marked colour's own sizes and price");
    await page.click(".mp-colour >> nth=1"); await settle(page);
    ok(await count(page, ".mp-order") === 0 && await page.isVisible(".mp-stock .stock.out"), "the other colour is simply sold out");
    await setLangUI(page, "ru"); await settle(page);
    await page.click(".mp-colour >> nth=0"); await settle(page);
    ok((await page.textContent(".mp-colour >> nth=0")).includes("под заказ"), "the colour chip in Russian", await page.textContent(".mp-colour >> nth=0"));
    await setLangUI(page, "en"); await settle(page);
    await page.goto(PAGE + "#/model/NOPE"); await page.waitForSelector(".empty");
    ok((await page.textContent(".empty")).includes("not in the catalogue"), "an unknown model says so");

    // ------------------------------------------------------- facet filters
    // (the Stock choices made above hold for the session: back to the default, in the boutique)
    await page.evaluate(() => sessionStorage.removeItem("cat_avail"));
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    // (the sheet offers only what has something behind it: a metal and a stone go together on jewellery, a movement on watches)
    await openFilters(page);
    await pickChip(page, "Metal", "Rose gold");
    await pickChip(page, "Stone type", "Sapphires");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("stone=sapphire")); await page.waitForSelector(".cards .card, .empty");
    const ff = lastF(log);
    ok(ff.materials[0] === "rose_gold" && ff.stone_types[0] === "sapphire", "metal and stone reach the API", ff);
    ok(await count(page, ".pills .chip") === 3, "each shows as a pill (and In stock, the default)");
    await page.goto(PAGE + "#/list?category=watch"); await page.waitForSelector(".cards .card");
    await openFilters(page);
    await pickChip(page, "Movement", "Automatic");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("movement=automatic")); await page.waitForSelector(".cards .card, .empty");
    ok(lastF(log).movements[0] === "automatic" && await count(page, ".pills .chip:has-text('Automatic')") === 1, "a movement reaches the API and shows as a pill", lastF(log));
    await page.goto(PAGE + "#/list?type=ring"); await page.waitForSelector(".cards .card");
    await openFilters(page);
    ok(!(await page.isVisible(".sheet .grp:has-text('Movement')")), "watch filters stay out of a ring list");
    await page.keyboard.press("Escape");

    // ----------------------------------------- sub-category drill-down (1)
    await page.goto(PAGE + "#/categories"); await settle(page);
    ok(await count(page, ".tiles .tile .catimg") >= 3, "category tiles show an illustration", await count(page, ".tiles .tile .catimg"));
    await page.click(".tile .name:text-is('Jewellery')"); await settle(page);
    ok((await page.evaluate(() => location.hash)) === "#/cat/jewellery", "a category with several kinds opens a sub-page", await page.evaluate(() => location.hash));
    ok(await count(page, ".tiles .tile .catimg") >= 4, "kind tiles show an illustration", await count(page, ".tiles .tile .catimg"));
    ok(await count(page, ".tiles .tile") === 4, "the jewellery sub-page shows its kinds of piece", await count(page, ".tiles .tile"));
    await page.click(".tile .name:text-is('Rings')"); await page.waitForSelector(".cards .card");
    const dd = lastF(log);
    ok(dd.category === "jewellery" && (dd.types || [])[0] === "ring", "a kind tile opens that list inside the category", dd);
    // v13: Watches split by movement (Automatic / Quartz / Hand-wound), not by kind.
    await page.goto(PAGE + "#/categories"); await settle(page);
    await page.click(".tile .name:text-is('Watches')"); await settle(page);
    ok((await page.evaluate(() => location.hash)) === "#/cat/watch", "Watches open a movement sub-page", await page.evaluate(() => location.hash));
    const wt = await page.$$eval(".tiles .tile", (ns) => ns.map((n) => [n.querySelector(".name").textContent, n.getAttribute("href")]));
    ok(wt[0][0] === "All watches" && wt[0][1] === "#/list?category=watch", "an All watches tile comes first", wt);
    ok(wt.some(([t, h]) => t === "Automatic" && /movement=automatic/.test(h))
       && wt.some(([t, h]) => t === "Quartz" && /movement=quartz/.test(h))
       && wt.some(([t, h]) => t === "Hand-wound" && /movement=manual/.test(h)), "a tile per movement, each filtering the watch list", wt);
    await page.click(".tile .name:text-is('Automatic')"); await page.waitForSelector(".cards .card");
    ok(lastF(log).category === "watch" && (lastF(log).movements || [])[0] === "automatic", "a movement tile opens that filtered watch list", lastF(log));
    // Accessories are one kind, so they still go straight to the list.
    await page.goto(PAGE + "#/categories"); await settle(page);
    await page.click(".tile .name:text-is('Accessories')"); await page.waitForSelector(".cards .card");
    ok(lastF(log).category === "accessory" && !(await page.evaluate(() => location.hash)).includes("/cat/"), "a one-kind category goes straight to the list", lastF(log));

    // ------------------------------------------------ size filter (2)
    await page.goto(PAGE + "#/list?type=ring"); await page.waitForSelector(".cards .card");
    await openFilters(page);
    ok(await count(page, ".sheet .grp .lbl:text-is('Size')") === 1, "a ring list offers a size filter");
    await pickChip(page, "Size", "54");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("size=sz_")); await page.waitForSelector(".cards .card, .empty");
    const szf = lastF(log);
    ok((szf.sizes || []).length === 1 && /^sz_[a-f0-9]{32}$/.test(szf.sizes[0]), "the chosen size reaches the API, as the server's size key", szf);
    const ring54 = MODELS.filter((m) => (m.size_keys || []).includes("54")).length;
    ok(await count(page, ".cards .card") === Math.min(60, ring54) && ring54 > 0, "the list narrows to that size", [ring54, await count(page, ".cards .card")]);
    ok(await count(page, ".pills .chip:has-text('54')") === 1, "the size shows as a pill");
    await page.goto(PAGE + "#/list?category=watch"); await page.waitForSelector(".cards .card");
    await openFilters(page);
    ok(await count(page, ".sheet .grp .lbl:text-is('Size')") === 0, "watches use case size, not the size filter");
    await page.keyboard.press("Escape");

    // ------------------------------------- back button + scroll (3)
    await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card");
    await page.click(".cards .card >> nth=0"); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-back"), "the model page has a Back button");
    await page.click(".mp-back"); await page.waitForSelector(".cards .card");
    ok((await page.evaluate(() => location.hash)).includes("brand=Aurelle"), "Back keeps the list's filters", await page.evaluate(() => location.hash));
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    await page.evaluate(() => window.scrollTo(0, 600)); await settle(page);
    // a card in the third row: at 600 px it is clear of the pinned header, so the click itself does not scroll the page
    // (the second row sits half under the header, and Playwright then scrolls before it clicks)
    await page.click(".cards .card >> nth=10"); await page.waitForSelector(".mp-top");
    await page.click(".mp-back"); await page.waitForSelector(".cards .card");
    ok(await page.evaluate(() => window.scrollY) === 600, "Back restores the scroll position", await page.evaluate(() => window.scrollY));

    // --------------------------------------- price range (full UZS)
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    await openFilters(page);
    // reversed from/to, grouped digits — should still narrow correctly
    await page.fill(".sheet .grp:has-text('Price') .range input >> nth=0", "120 000 000");
    await page.fill(".sheet .grp:has-text('Price') .range input >> nth=1", "40000000");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("pmin") || location.hash.includes("pmax"));
    await page.waitForSelector(".cards .card, .empty");
    const pf = lastF(log);
    ok(pf.price_min_uzs === 40_000_000 && pf.price_max_uzs === 120_000_000, "price is full UZS and a reversed from/to is corrected", pf);
    const inBand = MODELS.filter((m) => m.price_max_uzs >= 40_000_000 && m.price_min_uzs <= 120_000_000).length;
    ok(await count(page, ".cards .card") === Math.min(60, inBand) && inBand < total, "the list narrows to the price band", [inBand, await count(page, ".cards .card")]);
    ok(await count(page, ".pills .chip") === 2, "price shows as from/to pills");

    await page.goto(PAGE + "#/model/" + firstId); await page.waitForSelector(".mp-top");   // the list keeps the last twelve opened, and the To order checks opened several
    await page.goto(PAGE + "#/"); await page.waitForSelector(".section-h h2:has-text('Opened recently')");
    const recent = await page.evaluate(() => JSON.parse(localStorage.getItem("cat_recent")));
    ok(recent.includes(firstId) && recent.every((x) => typeof x === "string") && !recent.includes("NOPE"), "only references of models opened are kept", recent);
    ok(await page.isVisible(".section-h h2:has-text('Opened recently')"), "the start screen shows what was opened");

    // ------------------------------------------------------------ a late answer does not replace the view the person moved on to
    {
      const idA = MODELS[0].model_id, idB = MODELS[1].model_id;
      await page.evaluate(() => localStorage.removeItem("cat_recent"));
      let release, aHeld = 0; const held = new Promise((r) => { release = r; });
      const holdA = async (route) => {
        const body = JSON.parse(route.request().postData() || "{}");
        if (body.action === "model" && body.model_id === idA) { aHeld++; await held; }   // A answers only when told to
        await route.fallback();
      };
      await page.route(API, holdA);
      const aAnswer = page.waitForResponse((r) => r.url() === API && (r.request().postData() || "").includes('"model_id":"' + idA + '"'));
      await page.evaluate((id) => { location.hash = "#/model/" + id; }, idA);
      await page.waitForFunction(() => S.model && S.model.id && !S.model.data);   // A is asked for and still waiting
      while (aHeld === 0) await page.waitForTimeout(20);
      await page.evaluate((id) => { location.hash = "#/model/" + id; }, idB);
      await page.waitForSelector(".mp-top");
      const shownB = await page.evaluate(() => S.model && S.model.id + ":" + (S.model.data && S.model.data.model.model_id));
      ok(aHeld === 1, "model A's request was made and is held while B is shown", aHeld);
      release(); await aAnswer; await settle(page);   // A's answer has now arrived, late
      const after = await page.evaluate(() => ({ model: S.model.id + ":" + (S.model.data && S.model.data.model.model_id), recent: JSON.parse(localStorage.getItem("cat_recent") || "[]") }));
      ok(shownB === idB + ":" + idB && after.model === idB + ":" + idB, "model A then B, B answers first, then A: B stays on screen (regression guard: the old code kept it too)", [shownB, after.model]);
      ok(after.recent.includes(idB) && !after.recent.includes(idA), "...and A is not remembered as opened", after.recent);
      await page.unroute(API, holdA); await page.goto(PAGE + "#/"); await page.waitForSelector(".section-h h2");
    }

    // ------------------------------------------------------------ the wordmark goes to the tools home, as in the other tools
    ok((await page.getAttribute("header.kit-head a[data-part=brand]", "href")) === "../", "the wordmark in the header links to the tools home (../)", await page.$$eval("header.kit-head a", (ns) => ns.map((n) => n.getAttribute("href"))));
    ok((await page.getAttribute("header.kit-head [data-part=brand] img", "alt")) === "Delardi — All tools", "the wordmark says where it goes", await page.getAttribute("header.kit-head [data-part=brand] img", "alt"));
    ok((await page.getAttribute("header.kit-head a[data-part=title]", "href")) === "#/", "the name beside it still opens the catalogue's start screen");

    // ------------------------------------------------------------ russian
    await setLangUI(page, "ru"); await settle(page);
    ok((await barTitle(page)) === "Каталог", "the page follows the language switch");
    ok((await page.textContent(".entry a >> nth=0")).includes("Бренды"), "the start screen is in Russian");
    await page.goto(PAGE + "#/cat/jewellery"); await settle(page);
    ok(await page.isVisible(".tile:has-text('Кольца')"), "types are named in Russian");
    await page.goto(PAGE + "#/list?type=ring"); await page.waitForSelector(".cards .card");
    ok((await page.textContent(".card .stock")).match(/наличии|Нет/), "stock badges are in Russian");
    await setLangUI(page, "en");

    // -------------------------------------------------------------- lock
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    ok(await gated(page), "the lock button hands over to the home page's sign-in");
    ok((await page.evaluate(() => window.__targets.at(-1))) === "next=catalogue", "the lock button hands over without the place", await page.evaluate(() => window.__targets));
    await unlock(page);
    await page.evaluate(() => { history.replaceState(null, "", "#/piece/zz1"); lockDown(); });
    await handedOver(page);
    ok((await page.evaluate(() => window.__targets.at(-1))) === "next=catalogue#at=%23%2Fpiece%2Fzz1", "the idle lock and a refused session keep the place", await page.evaluate(() => window.__targets));
    ok(await page.evaluate(() => !localStorage.getItem("cat_session")), "locking forgets the session");
    ok(errors.length === 0, "no script errors", errors);
    await ctx.close();
  }

  // -------------------------------------------------- part 4: the floor
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);

    // the tools, in the kit's menu, as in every tool
    await openMenu(page);
    const toolItems = await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()).join("|"));
    ok(toolItems === "Registry|Inventory|CRM|Catalogue|Tasks|Performance|Access" && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Catalogue"
      && (await page.getAttribute('#kit-menu a[href="../crm/"]', "href")) === "../crm/", "the menu lists every tool, this one marked: " + toolItems);
    await page.keyboard.press("Escape");
    ok(!(await page.$("#kit-menu")), "Escape closes the menu");
    ok(await page.title() === "Delardi Catalogue" && (await barTitle(page)) === "Catalogue", "the tab title and the top bar name the tool from the registry");
    await page.evaluate(() => setLang("ru"));
    ok(await page.title() === "Delardi Каталог" && (await barTitle(page)) === "Каталог", "Russian: the tab title and the top bar follow the language");
    await page.evaluate(() => setLang("en"));

    // client view
    await page.click("header.kit-head [data-part=switches] [aria-label='Show to a client']");
    ok(await page.isVisible(".client-band"), "client view says it is on");
    const bandContrast = await page.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const band = document.querySelector(".client-band"), bg = lum(getComputedStyle(band).backgroundColor);
      return [band, band.querySelector(".btn")].map((n) => { const f = lum(getComputedStyle(n).color); return (Math.max(f, bg) + 0.05) / (Math.min(f, bg) + 0.05); });
    });
    ok(bandContrast.every((c) => c >= 4.5), "client view's line can be read (contrast 4.5 or more)", bandContrast);
    ok(!(await page.$("header.kit-head .kit-burger")) && !(await page.$("#kit-menu")), "client view: no menu, so no way to the other tools");
    ok(!(await page.$("header.kit-head a")) && !(await page.$$eval("[href]", (ns) => ns.some((n) => /^\.\.\//.test(n.getAttribute("href"))))), "client view: the wordmark is no link, and nothing links to the tools home");
    ok(!(await page.isVisible(".hero p:has-text('in stock')")), "client view hides the stock counts on the start screen");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".card .flagmark") === 0, "client view hides the TBC tags");
    ok(!(await page.$$eval("select.btn option", (os) => os.map((o) => o.value))).includes("completeness"), "client view drops the completeness sort");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok(await count(page, ".tbc") === 0, "client view: no TBC on the model page");
    ok(await count(page, ".unv") === 0, "client view: no quality marks");
    ok(!(await page.isVisible("details.owner")), "client view: no owner's block");
    ok(await count(page, ".buyers") === 0, "client view: no 'Who bought it'");
    ok(!(await page.isVisible(".report-btn")), "client view: no report button");
    ok(!(await page.textContent(".mp-stock")).match(/piece/), "client view: no piece count");
    await page.goto(PAGE + "#/model/" + shipped.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.transit") && !(await page.isVisible(".mp-transit")), "client view: In transit shows, the shipment details do not");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".advisor .story"), "client view keeps the story");
    await page.reload(); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".client-band"), "client view survives a reload");
    await page.click(".client-band .btn");
    ok(!(await page.isVisible(".client-band")), "leaving client view");
    ok(await count(page, ".tbc") > 0, "TBC is back after client view");

    // report an error
    await page.click(".report-btn");
    ok(await page.isVisible(".sheet.report"), "the report panel opens");
    await page.click(".sheet.report button[type=submit]");
    ok((await page.textContent(".sheet.report .err")).includes("Say what is wrong"), "an empty report is refused");
    await page.selectOption("#rep-field", "metal_colour");
    await page.fill("#rep-msg", "This one is rose gold.");
    await page.click(".sheet.report button[type=submit]");
    await page.waitForSelector(".sheet.report", { state: "detached" });
    const rep = log.filter((x) => x.action === "report_create").at(-1);
    ok(rep && rep.field_key === "metal_colour" && rep.message === "This one is rose gold." && rep.model_id === ring.model_id, "the report reaches the API", rep);
    ok((await page.textContent("#toast")).includes("report is in"), "the report is thanked");
    await page.click(".report-btn"); await page.goBack(); await settle(page);
    ok(!(await page.isVisible(".sheet.report")), "back closes the report panel");
    ok(await page.isVisible(".mp-top"), "and stays on the model page");

    // the owner's review
    await page.goto(PAGE + "#/"); await page.waitForSelector(".reports-link");
    ok((await page.textContent(".reports-link")).includes("1"), "the start screen counts the open reports");
    await page.click(".reports-link"); await page.waitForSelector(".rep");
    ok(await count(page, ".rep") === 1, "the report is listed");
    ok((await page.textContent(".rep")).includes("rose gold"), "with what was said");
    await page.click(".rep button:has-text('Fixed')"); await page.waitForSelector(".empty");
    ok(await count(page, ".rep") === 0, "a fixed report leaves the open list");
    await page.click(".seg a:has-text('Fixed')"); await page.waitForSelector(".rep");
    ok(await page.isVisible(".rep button:has-text('Reopen')"), "a fixed report can be reopened");
    await page.click(".rep .rep-model"); await page.waitForSelector(".mp-top");
    ok((await page.evaluate(() => location.hash)).includes(ring.model_id), "a report leads to its model");

    // back closes the filter panel
    await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')");
    await page.goBack(); await settle(page);
    ok(!(await page.isVisible(".sheet")), "back closes the filters");
    ok((await page.evaluate(() => location.hash)).includes("brand=Aurelle"), "and keeps the list");
    await openFilters(page);
    await pickChip(page, "Gender", "Women");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("gender=women"));
    await page.goBack(); await page.waitForFunction(() => !location.hash.includes("gender"));
    ok((await page.evaluate(() => location.hash)).includes("brand=Aurelle"), "back after the filters returns to the list before them");

    // manifest
    ok(await page.$eval("link[rel=manifest]", (l) => l.getAttribute("href")) === "app/manifest.webmanifest", "the page names its home-screen manifest");

    // locking ends client view
    await page.click("header.kit-head [data-part=switches] [aria-label='Show to a client']");
    ok(!(await page.$("header.kit-head [data-part=lock]")), "client view: no Lock in the bar (language and leave only)");
    await page.evaluate(() => lockDown());   // the idle lock
    await unlock(page);
    ok(!(await page.isVisible(".client-band")), "the next person does not inherit client view");
    ok(errors.length === 0, "part 4: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------------------------ idle lock
  {
    const { ctx, page } = await open(browser, { viewport: { width: 810, height: 1080 }, touch: true, mobile: true });
    await unlock(page);
    await page.waitForSelector(".cards .card");
    await page.evaluate(() => { localStorage.setItem("cat_idle", String(Date.now() - 16 * 60000)); S.lastActive = 0; document.dispatchEvent(new Event("visibilitychange")); });
    await handedOver(page);
    ok(await gated(page), "an idle iPad is locked after 15 minutes and handed to the home page");
    await unlock(page);
    await page.evaluate(() => localStorage.setItem("cat_idle", String(Date.now() - 16 * 60000)));
    await page.reload(); await handedOver(page);
    ok(await gated(page), "the idle lock holds across a closed page");
    await unlock(page);
    await page.evaluate(() => localStorage.setItem("cat_idle", String(Date.now() - 5 * 60000)));
    await page.reload(); await page.waitForTimeout(400);
    ok(!(await gated(page)), "five minutes is not idle");
    await ctx.close();
  }
  {
    // a desk computer does not lock on its own
    const { ctx, page } = await open(browser);
    await unlock(page);
    await page.evaluate(() => localStorage.setItem("cat_idle", String(Date.now() - 60 * 60000)));
    await page.reload(); await page.waitForTimeout(400);
    ok(!(await gated(page)), "a desk computer keeps its session");
    await ctx.close();
  }

  // -------------------------------------------------------- no connection
  {
    const { ctx, page } = await open(browser);
    await unlock(page);
    await page.unroute(API);
    await page.route(API, (route) => route.abort("internetdisconnected"));
    await page.reload(); await page.waitForSelector(".offline");
    ok(!(await gated(page)), "no connection does not ask for the passcode");
    ok(await page.isVisible(".netbar"), "no connection says so at the top");
    await page.unroute(API);
    await page.route(API, async (route) => { const [st, j] = handle(JSON.parse(route.request().postData() || "{}"), []); await route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(j) }); });
    await page.click(".offline .btn"); await page.waitForSelector(".entry a");
    ok(await page.isVisible(".entry a"), "the catalogue opens when the connection is back");
    ok(!(await page.isVisible(".netbar")), "and the banner goes");
    await ctx.close();
  }

  // -------------------------------------------------------- session expiry
  {
    const { ctx, page } = await open(browser, { expire: true });
    await unlock(page);
    await page.goto(PAGE + "#/list"); await handedOver(page);
    ok(await gated(page), "an expired session goes back to the home page's sign-in");
    await ctx.close();
  }

  // ---------------------------------------------- iPad portrait and phone
  for (const [name, vp] of [["iPad portrait", { width: 810, height: 1080 }], ["phone", { width: 390, height: 844 }]]) {
    const { ctx, page, errors } = await open(browser, { viewport: vp, touch: true, mobile: name === "phone" });
    await unlock(page);
    await page.waitForSelector(".cards .card");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), name + ": nothing scrolls sideways on the start screen");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), name + ": nothing scrolls sideways on the list");
    const cols = await page.evaluate(() => getComputedStyle(document.querySelector(".cards")).gridTemplateColumns.split(" ").length);
    ok(cols === (name === "phone" ? 2 : 3), name + ": cards per row", cols);
    const small = await page.$$eval("header button, header a, .listbar button, .listbar select, .listbar input", (ns) => ns.filter((n) => n.offsetParent).filter((n) => n.getBoundingClientRect().height < 36).map((n) => n.className + ":" + Math.round(n.getBoundingClientRect().height)));
    ok(small.length === 0, name + ": tap targets at least 36px high", small);
    await openFilters(page);
    const sheet = await page.$eval(".sheet", (s) => s.getBoundingClientRect());
    ok(name === "phone" ? sheet.width >= 389 : sheet.width <= 421, name + ": the filters sheet fits", sheet);
    {
      const r = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
      await page.goto(PAGE + "#/model/" + r.model_id); await page.waitForSelector(".buyers .buyer");
      const over = await page.evaluate(() => [...document.querySelectorAll(".buyers, .buyers *")].some((n) => n.getBoundingClientRect().right > innerWidth + 1));
      ok(!over, name + ": 'Who bought it' fits the screen");
      if (name === "phone") await page.screenshot({ path: "/tmp/buyers-phone.png", fullPage: true, clip: await page.evaluate(() => { const b = document.querySelector(".buyers").getBoundingClientRect(); return { x: 0, y: b.top + scrollY, width: innerWidth, height: Math.min(b.height, 700) }; }) });
      await page.evaluate(() => localStorage.setItem("delardi_lang", "ru")); await page.reload(); await page.waitForSelector(".buyers .buyer");
      ok((await page.textContent(".buyers h2")) === "Кто купил" && (await page.textContent(".buyers")).includes("Чек T-100"), name + ": the block in Russian", await page.textContent(".buyers .section-h"));
      await page.evaluate(() => localStorage.setItem("delardi_lang", "en"));
    }
    ok(errors.length === 0, name + ": no script errors", errors);
    await ctx.close();
  }

  // ----------------------------------------------------------- dark theme
  {
    const { ctx, page } = await open(browser);
    await page.evaluate(() => localStorage.setItem("board_theme", "dark"));
    await page.reload(); await unlock(page);
    ok(await page.evaluate(() => document.documentElement.getAttribute("data-theme")) === "light", "an old dark choice is ignored: the catalogue is light");
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    ok(bg === "rgb(243, 241, 236)", "light page background", bg);
    ok(await count(page, "header.kit-head [aria-label='Switch between light and dark']") === 0, "no theme switch in the header");
    await ctx.close();
  }

  // ============================================ the filter sheet (U1-3, slice 6.0)
  // Every edit raises the request token at once; one pause for every edit; an answer updates the counts, the chips and
  // the button in place; the button is off from the first keystroke, reads "Updating…", applies only the count of the
  // last edit, says "Could not count. Retry" after a failure and "Show 0" for a true zero. iPad and phone widths.
  for (const [vw, dev] of [["iPad", { viewport: { width: 1024, height: 768 }, touch: true }], ["phone", { viewport: { width: 390, height: 844 }, touch: true, mobile: true }]]) {
    const T = (s) => "sheet " + vw + ": " + s;
    const { ctx, page, log, errors } = await open(browser, dev);
    await unlock(page);
    const until = async (f, what, ms = 4000) => { const t0 = Date.now(); while (!(await f())) { if (Date.now() - t0 > ms) throw new Error("timed out: " + what); await page.waitForTimeout(15); } };
    const waitHeld = (n) => until(async () => facetsWaiting().length >= n, n + " facets call(s) held");
    const go = () => page.$eval(".sheet footer .btn.primary", (b) => ({ text: b.textContent.trim(), off: b.getAttribute("aria-disabled") === "true", state: b.dataset.state }));
    const goState = (st) => page.waitForFunction((x) => { const b = document.querySelector(".sheet footer .btn.primary"); return b && b.dataset.state === x; }, st);
    const tapGo = () => page.$eval(".sheet footer .btn.primary", (b) => b.click());   // a tap that does not wait for the button to be on
    const pmin = ".sheet .grp:has-text('Price') .range input >> nth=0", pmax = ".sheet .grp:has-text('Price') .range input >> nth=1";
    const setTotal = (n) => (j) => { j.total = n; };
    const listN = () => log.filter((r) => r.action === "list" && r.filter_version === 2).length;
    const fresh = async () => {
      holdFacets(false);
      if (await page.$(".sheet")) { await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" }); }
      await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    };
    const openHeld = async () => { holdFacets(true); await page.click(".listbar .btn:has-text('Filters')"); await waitHeld(1); };
    const openReady = async () => { await page.click(".listbar .btn:has-text('Filters')"); await goState("ready"); };

    // opening: off and "Updating…" until the first count is in
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    await openHeld();
    let g = await go();
    ok(g.off && g.text === "Updating…", T("opening: the button is off and reads Updating… until the count is in"), g);
    releaseFacets(0); await goState("ready");
    g = await go();
    ok(!g.off && g.text === "Show " + MODELS.length, T("the count in: Show N, on"), g);

    // Apply pressed straight after typing: the first keystroke turns the button off; a press then applies nothing
    await page.click(pmin); await page.keyboard.type("5");
    g = await go();
    ok(g.off && g.text === "Updating…" && facetsWaiting().length === 0, T("the first keystroke turns the button off before any request starts"), [g, facetsWaiting().length]);
    await page.keyboard.type("0000000");
    const hashBefore = page.url(); const listsBefore = listN();
    await tapGo();
    ok(await page.isVisible(".sheet") && page.url() === hashBefore && listN() === listsBefore, T("Apply pressed straight after typing applies nothing while the count runs"));
    await waitHeld(1);
    ok(facetsWaiting()[0].filters.price_min_uzs === 50_000_000, T("one request, after the pause, for the whole amount"), facetsWaiting().map((b) => b.filters.price_min_uzs));
    releaseFacets(0); await goState("ready");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("pmin=50000000"));
    ok(lastF(log).price_min_uzs === 50_000_000, T("once the count is in, Apply applies the typed amount"), lastF(log));

    // focus, caret, keyboard and scroll unchanged after an answer; the price fields and chips are not rebuilt
    await fresh(); await openHeld(); releaseFacets(0); await goState("ready");
    await page.click(pmax); await page.keyboard.type("90000000");
    await page.evaluate(() => { const i = document.activeElement; i.setSelectionRange(2, 2); window.__f = i; window.__chip = document.querySelector(".sheet .grp .chip"); const s = document.querySelector(".sheet .scroll"); s.scrollTop = 40; window.__st = s.scrollTop; });
    await waitHeld(1); releaseFacets(0, "ok", setTotal(17)); await goState("ready");
    const kept = await page.evaluate(() => ({ same: document.activeElement === window.__f, caret: document.activeElement.selectionStart, chip: document.querySelector(".sheet .grp .chip") === window.__chip && window.__chip.isConnected, scroll: document.querySelector(".sheet .scroll").scrollTop === window.__st, value: window.__f.value }));
    ok(kept.same && kept.caret === 2 && kept.value === "90000000", T("after an answer the price field keeps focus, caret and its typed value"), kept);
    ok(kept.chip && kept.scroll, T("after an answer the chips are updated in place and the sheet keeps its scroll"), kept);
    ok((await go()).text === "Show 17", T("the answer updates the button in place"), await go());

    // blur from the price to a chip: the typed amount stays the source after the field loses focus
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')");
    await waitHeld(1);
    ok(facetsWaiting().length === 1 && facetsWaiting()[0].filters.price_max_uzs === 90_000_000 && (facetsWaiting()[0].filters.brands || []).includes("Aurelle"), T("blur from the price to a chip: one request with both"), facetsWaiting().map((b) => b.filters));
    releaseFacets(0, "ok", (j) => { j.normalised_filters = { ...j.normalised_filters, price_max_uzs: 91_000_000 }; }); await goState("ready");
    ok(await page.inputValue(pmax) === "90000000" && await page.evaluate(() => S.sheet.price_max_uzs) === 90_000_000, T("the server's tidied price changes neither the field nor the filter: the typed amount stays"), [await page.inputValue(pmax), await page.evaluate(() => S.sheet.price_max_uzs)]);
    ok(await page.getAttribute(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')", "aria-pressed") === "true", T("the chip chosen stays on"));

    // a second edit after the server tidied the filters: the handlers write to the current filters
    await page.click(".sheet .grp:has-text('Gender') .chip:has-text('Men'):not(:has-text('Women'))");
    await waitHeld(1);
    releaseFacets(0, "ok", (j) => { j.normalised_filters = { ...j.normalised_filters, category: "jewellery" }; }); await goState("ready");
    await page.fill(pmin, "1000000");
    await waitHeld(1); releaseFacets(0); await goState("ready");
    const tidy = await page.evaluate(() => ({ ...S.sheet }));
    ok(tidy.category === "jewellery" && tidy.genders.includes("men") && tidy.brands.includes("Aurelle") && tidy.price_min_uzs === 1_000_000 && tidy.price_max_uzs === 90_000_000, T("a second edit after the server tidied the filters keeps the tidy and the edit"), tidy);
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => !document.querySelector(".sheet"));
    const tf = lastF(log);
    ok(tf.category === "jewellery" && (tf.genders || []).includes("men") && tf.price_min_uzs === 1_000_000 && tf.price_max_uzs === 90_000_000, T("and Apply applies all of it"), tf);

    // answers in reverse order: only the answer to the last edit counts
    await fresh(); await openHeld(); releaseFacets(0); await goState("ready");
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')"); await waitHeld(1);
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Orsino')"); await waitHeld(2);
    releaseFacets(1, "ok", setTotal(222)); await goState("ready");
    releaseFacets(0, "ok", setTotal(111)); await page.waitForTimeout(150);
    ok((await go()).text === "Show 222", T("answers in reverse order: the older answer is ignored"), await go());
    // a stale failure after a newer success
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Montvert')"); await waitHeld(1);
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Montvert')"); await waitHeld(2);
    releaseFacets(1, "ok", setTotal(33)); await goState("ready");
    releaseFacets(0, "fail"); await page.waitForTimeout(150);
    g = await go();
    ok(g.text === "Show 33" && g.state === "ready", T("a stale failure after a newer success is ignored"), g);

    // an unreadable count against a true zero
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Orsino')"); await waitHeld(1);
    releaseFacets(0, "unreadable"); await goState("error");
    g = await go();
    ok(g.text === "Could not count. Retry" && g.text !== "Show 0", T("an unreadable count is a failed count, not a zero"), g);
    await page.fill(pmin, "999000000000"); await waitHeld(1);
    releaseFacets(0); await goState("ready");
    g = await go();
    ok(g.text === "Show 0" && !g.off, T("a true zero reads Show 0, and it is on"), g);
    await page.click(".sheet footer .btn.primary");
    await page.waitForSelector(".empty");
    ok(await count(page, ".cards .card") === 0, T("zero matches: Show 0 opens the empty list"));

    // a failed count, then Retry by keyboard and by touch, without applying
    await fresh(); await openHeld(); releaseFacets(0); await goState("ready");
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')"); await waitHeld(1);
    releaseFacets(0, "fail"); await goState("error");
    g = await go();
    ok(g.text === "Could not count. Retry" && !g.off, T("a failed count reads Could not count. Retry"), g);
    const before = page.url(); const lb = listN();
    await page.focus(".sheet footer .btn.primary"); await page.keyboard.press("Enter");
    await waitHeld(1);
    g = await go();
    ok(await page.isVisible(".sheet") && page.url() === before && listN() === lb && g.state === "busy", T("Retry by keyboard asks again and applies nothing"), g);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.matches(".sheet footer .btn.primary")), T("the focus stays on the button while it counts"));
    await page.keyboard.press("Enter");   // a second press while it counts does nothing
    ok(await page.isVisible(".sheet") && facetsWaiting().length === 1, T("a press while it counts does nothing"));
    releaseFacets(0, "offline"); await goState("error");
    await page.tap(".sheet footer .btn.primary");
    await waitHeld(1);
    ok(await page.isVisible(".sheet") && page.url() === before && listN() === lb, T("Retry by touch asks again and applies nothing"));
    releaseFacets(0); await goState("ready");
    g = await go();
    ok(/^Show \d+$/.test(g.text) && !g.off, T("a failed count then a retry: the count is back"), g);
    ok(await count(page, "#net .netbar") === 0, T("and the no-connection bar is gone again"));

    // a long amount typed with a pause: the count for the first part is not applied
    await page.click(pmin); await page.keyboard.type("12"); await waitHeld(1);
    await page.keyboard.type("000000"); await waitHeld(2);
    ok(facetsWaiting()[1].filters.price_min_uzs === 12_000_000, T("a long amount typed with a pause: the last request carries the whole amount"), facetsWaiting().map((b) => b.filters.price_min_uzs));
    releaseFacets(1, "ok", setTotal(44)); await goState("ready");
    releaseFacets(0, "ok", setTotal(55)); await page.waitForTimeout(150);
    ok((await go()).text === "Show 44" && await page.inputValue(pmin) === "12000000", T("and the count of the first part is ignored"), [await go(), await page.inputValue(pmin)]);

    // a colour changed during typing
    await page.fill(pmin, ""); await page.click(pmin); await page.keyboard.type("30");
    await page.click(".sheet .grp:has-text('Metal') .chip:has-text('White gold')");
    await page.click(pmin); await page.keyboard.press("End"); await page.keyboard.type("000000");
    await page.waitForTimeout(500);
    const held = facetsWaiting();
    const lastReq = held.at(-1).filters;
    ok(lastReq.price_min_uzs === 30_000_000 && (lastReq.materials || []).includes("white_gold"), T("a colour changed during typing: the last request has both"), lastReq);
    releaseFacets(held.length - 1); await goState("ready");
    holdFacets(false);
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("pmin=30000000"));
    ok((lastF(log).materials || []).includes("white_gold") && lastF(log).price_min_uzs === 30_000_000, T("and Apply applies both"), lastF(log));

    // Clear all during a request
    await fresh(); await openHeld(); releaseFacets(0); await goState("ready");
    await page.fill(pmax, "70000000");
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')"); await waitHeld(1);
    await page.click(".sheet footer .btn:has-text('Clear all')");
    g = await go();
    ok(g.off && g.text === "Updating…" && await page.inputValue(pmax) === "", T("Clear all during a request: off at once, the price fields empty"), g);
    releaseFacets(0, "ok", setTotal(7)); await page.waitForTimeout(150);
    ok((await go()).state === "busy", T("the answer from before Clear all is ignored"), await go());
    await waitHeld(1); releaseFacets(0); await goState("ready");
    ok((await go()).text === "Show " + inStock && await page.getAttribute(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')", "aria-pressed") === "false", T("then the count of the cleared filters (In stock, the default)"), await go());

    // close and reopen during a request
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Orsino')"); await waitHeld(1);
    await page.click(".sheet header .btn:has-text('Close')");
    await page.click(".listbar .btn:has-text('Filters')"); await waitHeld(2);
    releaseFacets(0, "ok", setTotal(9)); await page.waitForTimeout(150);
    g = await go();
    ok(g.state === "busy" && g.text === "Updating…", T("close and reopen during a request: the earlier answer is ignored"), g);
    releaseFacets(0); await goState("ready");
    ok((await go()).text === "Show " + MODELS.length, T("and the reopened sheet counts its own filters"), await go());
    // a failure that arrives after the sheet closed changes nothing
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Orsino')"); await waitHeld(1);
    await page.keyboard.press("Escape"); releaseFacets(0, "fail"); await page.waitForTimeout(150);
    ok(!(await page.$(".sheet")) && errors.length === 0, T("an answer after the sheet closed is ignored"), errors);

    // a chip in focus stays in focus when an answer takes away a group above it (the groups after it are not moved)
    await fresh(); await openHeld(); releaseFacets(0); await goState("ready");
    {
      const men = ".sheet .grp:has-text('Gender') .chip:has-text('Men'):not(:has-text('Women'))";
      await page.focus(men); await page.evaluate(() => { window.__c = document.activeElement; });
      await page.keyboard.press("Enter"); await waitHeld(1);
      releaseFacets(0, "ok", (j) => { j.facets = j.facets.filter((f) => f.key !== "brands"); }); await goState("ready");
      const f = await page.evaluate(() => ({ same: document.activeElement === window.__c, on: window.__c.isConnected && window.__c.getAttribute("aria-pressed"), brands: !!document.querySelector(".sheet .grp .lbl") && [...document.querySelectorAll(".sheet .grp .lbl")].some((l) => l.textContent === "Brands") }));
      ok(f.same && f.on === "true" && !f.brands, T("an answer that takes away an earlier group: the chip in focus keeps the focus"), f);
    }

    // anything that draws the page again while the sheet is open (here the connection coming back) leaves the sheet as it is
    await fresh(); await openHeld(); releaseFacets(0); await goState("ready");
    await page.click(pmax); await page.keyboard.type("4500000"); await waitHeld(1); releaseFacets(0); await goState("ready");
    await page.evaluate(() => { const i = document.activeElement; i.setSelectionRange(3, 3); window.__f = i; window.__sheet = document.querySelector(".sheet"); S.offline = true; window.dispatchEvent(new Event("online")); });
    await settle(page);
    {
      const k = await page.evaluate(() => ({ same: document.activeElement === window.__f && window.__f.isConnected, caret: window.__f.selectionStart, value: window.__f.value, sheet: document.querySelector(".sheet") === window.__sheet }));
      ok(k.same && k.caret === 3 && k.value === "4500000" && k.sheet, T("the page drawn again (back online) while typing a price: the sheet, the focus, the caret and the value stay"), k);
      await page.evaluate(() => { S.offline = false; });
    }

    // the button's words are said by a polite status line (a screen reader hears Updating…, the count, a failed count)
    {
      const live = await page.evaluate(() => { const s = document.querySelector(".sheet footer [role=status][aria-live=polite]"); const b = document.querySelector(".sheet footer .btn.primary"); return s && { text: s.textContent, btn: b.textContent, hidden: s.getBoundingClientRect().width <= 1 }; });
      ok(live && live.text === live.btn && live.hidden, T("a hidden status line in the footer says what the button says"), live);
    }
    // a sheet closed by the back gesture after a failed count opens again as Updating…, never Could not count first
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')"); await waitHeld(1);
    releaseFacets(0, "fail"); await goState("error");
    await page.goBack(); await page.waitForSelector(".sheet", { state: "detached" });
    await page.evaluate(() => { window.__states = []; new MutationObserver((rs) => { for (const r of rs) window.__states.push(r.oldValue, r.target.dataset.state); }).observe(document.querySelector("#layer"), { subtree: true, attributes: true, attributeFilter: ["data-state"], attributeOldValue: true }); });
    await page.click(".listbar .btn:has-text('Filters')"); await waitHeld(1);
    {
      const seen = await page.evaluate(() => window.__states);
      ok(!seen.includes("error") && (await go()).state === "busy", T("reopened after a failed count: never shown as Could not count"), seen);
    }
    releaseFacets(0); await goState("ready");
    await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" });

    // nothing sideways, and the button fits
    holdFacets(false); await openReady();
    const fit = await page.evaluate(() => { const b = document.querySelector(".sheet footer .btn.primary").getBoundingClientRect(); return { sw: document.documentElement.scrollWidth <= innerWidth, h: b.height, r: b.right <= innerWidth + 0.5 }; });
    ok(fit.sw && fit.r && fit.h >= 44, T("the sheet and its button fit the width"), fit);

    // Russian
    await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" });
    await setLangUI(page, "ru"); await page.waitForSelector(".cards .card");
    holdFacets(true); await page.click(".listbar .btn:has-text('Фильтры')"); await waitHeld(1);
    ok((await go()).text === "Обновление…", T("Russian: Обновление…"), await go());
    releaseFacets(0, "fail"); await goState("error");
    ok((await go()).text === "Не удалось посчитать. Повторить", T("Russian: Не удалось посчитать. Повторить"), await go());
    {
      const fit = await page.evaluate(() => { const s = document.querySelector(".sheet").getBoundingClientRect(), b = document.querySelector(".sheet footer .btn.primary").getBoundingClientRect(); return { sw: document.documentElement.scrollWidth <= innerWidth, sheet: s.left >= -0.5 && s.right <= innerWidth + 0.5, r: b.right <= innerWidth + 0.5, h: b.height }; });
      ok(fit.sw && fit.sheet && fit.r && fit.h >= 44, T("Russian, a failed count: the sheet and its button fit the width"), fit);
    }
    await page.fill(".sheet .range input >> nth=0", "999000000000"); await waitHeld(1); releaseFacets(0); await goState("ready");
    ok((await go()).text === "Показать: 0", T("Russian: Показать: 0"), await go());
    holdFacets(false);
    await page.keyboard.press("Escape"); await setLangUI(page, "en");
    ok(errors.length === 0, T("no script errors"), errors);
    await ctx.close();
  }

  // ======================================================= server filtering
  // The list and the sheet on the facets/list contract of catalogue-api filter_version 2
  // (the page's one list engine): pages, card batches, facets, availability.
  {
    const whiteGold = MODELS.filter((m) => m.metal_keys.includes("white_gold")).length;
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    const firstList = log.filter((r) => r.action === "list").slice(-2);
    ok(log.some((r) => r.filter_version === 2 && r.action === "list"), "v2: the list asks the server with filter_version 2");
    ok(log.some((r) => r.action === "list" && r.ids && r.filter_version !== 2), "v2: the cards are fetched through the plain list by ids");
    ok(await count(page, ".cards .card") === 60, "v2: the first 60 matches render as cards");
    // wave 3, slice 3.1: the cards are fetched in batches the API accepts (40 ids), so a page of 60 is whole, and the
    // line at the foot counts designs, then goes when nothing is left to load.
    ok(log.filter((r) => r.action === "list" && r.ids).every((r) => r.ids.length <= 40), "v2: no card request carries more than 40 ids", log.filter((r) => r.action === "list" && r.ids).map((r) => r.ids.length));
    ok((await page.textContent(".more .count-line")) === "Showing 60 of " + MODELS.length, "v2: the foot line says 60 of all", await page.textContent(".more .count-line"));
    await page.click(".more .btn"); await page.waitForFunction((n) => document.querySelectorAll(".cards .card").length === n, MODELS.length);
    ok(await count(page, ".more") === 0, "v2: with every design loaded, the foot line and Show more are gone");
    {
      const hrefs = await page.$$eval(".cards .card", (ns) => ns.map((n) => n.getAttribute("href") || n.querySelector("a")?.getAttribute("href")));
      ok(new Set(hrefs).size === MODELS.length, "v2: every design shows once", { cards: hrefs.length, distinct: new Set(hrefs).size });
      const want = log.filter((r) => r.filter_version === 2 && r.action === "list").length;
      ok(want >= 2, "v2: Show more asked the server for the next page");
    }
    // a design that left the Catalogue after the filter was built has no card: it is taken off the total, not promised
    setGone([MODELS[3].model_id, MODELS[70].model_id]);
    await page.goto(PAGE + "#/list?avail=all&sort=reference"); await page.waitForSelector(".more .count-line");
    {
      const line = await page.textContent(".more .count-line"); const cards = await count(page, ".cards .card");
      ok(line === "Showing " + cards + " of " + (MODELS.length - (60 - cards)), "v2: a design with no card lowers the total in the foot line", { line, cards });
      await page.click(".more .btn"); await page.waitForFunction(() => !document.querySelector(".more"));
      ok((await page.textContent(".count-line")).startsWith((MODELS.length - 2) + " models"), "v2: the top line counts the designs that have a card", await page.textContent(".count-line"));
      ok(await count(page, ".cards .card") === MODELS.length - 2, "v2: the rest load, and the line goes although two designs have no card", await count(page, ".cards .card"));
    }
    setGone([]);
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");

    // the filter sheet runs on live facets
    await page.click(".listbar .btn:has-text('Filters')");
    await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    ok(log.some((r) => r.action === "facets"), "v2: opening the filters asks for facets");
    ok(await count(page, ".sheet .grp") >= 6, "v2: the sheet shows the facet groups");
    ok(await count(page, ".sheet .chip .cnt") > 0, "v2: facet options carry live counts");
    ok(await count(page, ".sheet .grp:has-text('Stock') .chip") === 5, "v2: availability offers all five states");
    // v19: To order, v2 engine
    ok(JSON.stringify(await page.$$eval(".sheet .grp:has-text('Stock') .chip", (ns) => ns.map((n) => n.firstChild.textContent.trim()))) === JSON.stringify(["All", "In stock", "In transit", "To order", "Sold out"]), "v2: the Stock group: All, In stock, In transit, To order, Sold out");
    ok((await page.textContent(".sheet .grp:has-text('Stock') .chip:has-text('To order') .cnt")) === String(orderN), "v2: To order carries its facet count", await page.textContent(".sheet .grp:has-text('Stock') .chip:has-text('To order') .cnt"));

    // pick a metal, apply, and the list narrows through v2
    await page.click(".sheet .grp:has-text('Metal') .chip:has-text('White gold')");
    await page.waitForTimeout(450);
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("metal=white_gold"));
    await page.waitForSelector(".cards .card");
    const mr = log.filter((r) => r.filter_version === 2 && r.action === "list").at(-1);
    ok(mr.filters.materials && mr.filters.materials[0] === "white_gold", "v2: a chosen metal reaches the server as filters.materials", mr.filters);
    ok(await count(page, ".cards .card") === Math.min(60, whiteGold), "v2: the list shows only the matching models", { shown: await count(page, ".cards .card"), whiteGold });
    ok(await count(page, ".pills .chip") === 1, "v2: the metal shows as a pill");
    await page.click(".pills .chip:has-text('White gold')");
    await page.waitForFunction(() => !location.hash.includes("metal=") && document.querySelectorAll(".pills .chip").length === 0);
    ok(await count(page, ".pills .chip") === 0, "v2: a pill takes its filter off");

    // the availability segment maps to the v2 availability
    await page.click(".listbar .seg button:has-text('In stock')");
    await page.waitForFunction(() => location.hash.includes("avail=boutique"));
    await page.waitForTimeout(400);
    const ar = log.filter((r) => r.filter_version === 2 && r.action === "list" && r.filters && r.filters.availability === "boutique").at(-1);
    ok(ar && ar.filters.availability === "boutique", "v2: In stock maps to availability=boutique", log.filter((r) => r.filter_version === 2 && r.action === "list").at(-1));

    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    await page.click(".sheet .grp:has-text('Stock') .chip:has-text('To order')"); await page.waitForTimeout(450);
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("avail=order")); await page.waitForSelector(".cards .card");
    const orq = log.filter((r) => r.filter_version === 2 && r.action === "list").at(-1);
    ok(orq.filters.availability === "order", "v2: To order sends availability=order", orq.filters);
    ok(await count(page, ".cards .card") === orderN && (await page.textContent("h1.page")) === "To order", "v2: the list shows the marked designs under the title To order", await count(page, ".cards .card"));
    ok(await count(page, ".pills .chip:has-text('To order')") === 1, "v2: the choice shows as a pill");
    ok((await page.textContent(".card[href='#/model/ZZ0001'] .stock.order")) === "To order" && (await page.textContent(".card[href='#/model/ZZ0001'] .price[data-order-price]")).includes("8 000 000") && (await page.textContent(".card[href='#/model/ZZ0002'] .price")) === "Price on request", "v2: the cards read To order with the order price or Price on request");
    ok((await page.textContent(".card[href='#/model/ZZ0003'] .stock.in")) === "In stock" && (await page.textContent(".card[href='#/model/ZZ0003'] .price")).includes("20 000 000") && await count(page, ".card[href='#/model/ZZ0003'] .price[data-order-price]") === 0, "v2: a marked design with a piece shows In stock and the piece price, not the order price");
    await page.goto(PAGE + "#/list?avail=out"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".cards .card[href*='ZZ']") === 0 && await count(page, ".card.out") === Math.min(60, total - inStock - transitN - orderOnlyN), "v2: Sold out leaves the marked designs out", await count(page, ".cards .card"));
    await page.goto(PAGE + "#/list?avail=order"); await page.waitForSelector(".cards .card");
    await setLangUI(page, "ru"); await settle(page);
    ok(await count(page, ".pills .chip:has-text('Под заказ')") === 1, "v2: the pill in Russian");
    // F3: the price range and order through addresses, in Russian
    {
      const ids = () => page.$$eval(".cards .card", (ns) => ns.map((n) => n.getAttribute("href").split("/").pop()));
      await page.goto(PAGE + "#/list?avail=all&pmin=7500000&pmax=8500000"); await page.waitForSelector(".cards .card");
      ok((await ids()).includes("ZZ0001") && !(await ids()).includes("ZZ0002"), "v2: a price range around its order price finds a design to order", await ids());
      await page.goto(PAGE + "#/list?avail=order&sort=price_asc"); await page.waitForSelector(".cards .card");
      ok(JSON.stringify(await ids()) === JSON.stringify(["ZZ0001", "ZZ0004", "ZZ0003", "ZZ0002", "ZZ0005"]), "v2: price ascending, by the order price", await ids());
    }
    await setLangUI(page, "en"); await settle(page);

    // case size shows for watches, not for rings (the To order choice above held for the session: back to the default)
    await page.evaluate(() => sessionStorage.removeItem("cat_avail"));
    await page.goto(PAGE + "#/list?category=watch"); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    ok(await count(page, ".sheet .grp:has-text('Case size')") === 1, "v2: watches get a case-size facet");
    await page.click(".sheet header .btn:has-text('Close')");
    await page.goto(PAGE + "#/list?type=ring"); await page.waitForSelector(".cards .card, .empty");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    ok(await count(page, ".sheet .grp:has-text('Size') .chip") > 0 && await count(page, ".sheet .grp:has-text('Case size')") === 0, "v2: rings get a size facet and no case size");

    ok(errors.length === 0, "v2: no script errors through the flow", errors);
    await ctx.close();
  }

  // F10: the Catalogue opens on what is in the boutique (through the pill, a brand tile, the start search)
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(lastF(log).availability === "boutique" && (await page.textContent("h1.page")) === "Everything in stock", "F10, by hand: opened with no filter, the list shows what is in the boutique", lastF(log));
    ok(await page.getAttribute(".seg button:has-text('In stock')", "aria-pressed") === "true" && await count(page, ".pills .chip:has-text('In stock')") === 1, "F10, by hand: In stock shows as the active choice and as a pill");
    ok(!(await page.evaluate(() => location.hash)).includes("avail="), "F10, by hand: the default is not written in the address", await page.evaluate(() => location.hash));
    await page.click(".pills .chip:has-text('In stock')"); await page.waitForFunction(() => location.hash.includes("avail=all")); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(!lastF(log).availability && await count(page, ".pills .chip") === 0, "F10, by hand: taking the pill off shows everything", lastF(log));
    await page.goto(PAGE + "#/brands"); await settle(page); await page.click(".tile:has-text('Aurelle')"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(!lastF(log).availability && lastF(log).brands[0] === "Aurelle", "F10, by hand: the choice holds for the session: a brand opened later shows everything", lastF(log));
    await openFilters(page); await pickChip(page, "Stock", "To order"); await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("avail=order")); await page.waitForSelector(".cards .card");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(lastF(log).availability === "order" && await count(page, ".cards .card") === orderN, "F10, by hand: a choice in the filters holds too", lastF(log));
    await ctx.close();
  }
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // a search by reference looks in everything: a design that is not in stock is found
    await page.goto(PAGE + "#/"); await settle(page);
    await page.fill("#q-start", "ZZ0002"); await page.press("#q-start", "Enter"); await page.waitForSelector(".card[href='#/model/ZZ0002']");
    ok(lastF(log).q === "ZZ0002" && !lastF(log).availability && await count(page, ".card[href='#/model/ZZ0002']") === 1, "F10, by hand: a search with text looks in everything", lastF(log));
    await page.fill("#q-list", ""); await page.waitForTimeout(700); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(lastF(log).availability === "boutique", "F10, by hand: the search cleared, the list is back to what is in the boutique", lastF(log));
    // a deep link to a design that is not in stock still opens it
    await page.goto(PAGE + "#/model/ZZ0002"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-stock .stock.order")) === "To order", "F10, by hand: a link to a design not in stock opens it");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    await setLangUI(page, "ru"); await settle(page);
    ok(await count(page, ".pills .chip:has-text('В наличии')") === 1, "F10, by hand: the pill in Russian");
    await setLangUI(page, "en"); await settle(page);
    ok(errors.length === 0, "F10, by hand: no script errors", errors);
    await ctx.close();
  }
  // F10, through addresses and the sheet's Clear all
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const v2l = () => log.filter((r) => r.filter_version === 2 && r.action === "list").at(-1);
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    ok(v2l().filters.availability === "boutique" && await count(page, ".pills .chip:has-text('In stock')") === 1
       && await page.getAttribute(".listbar .seg button:has-text('In stock')", "aria-pressed") === "true", "F10 v2: opened with no filter, availability is boutique, shown as a pill", v2l());
    await page.click(".pills .chip:has-text('In stock')"); await page.waitForFunction(() => location.hash.includes("avail=all")); await page.waitForFunction(() => !document.querySelector(".pills .chip")); await page.waitForSelector(".cards .card"); await page.waitForTimeout(300);
    ok(!v2l().filters.availability && await count(page, ".pills .chip") === 0, "F10 v2: taking the pill off shows everything", v2l());
    await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(!v2l().filters.availability, "F10 v2: the choice holds for the session", v2l());
    await page.evaluate(() => sessionStorage.removeItem("cat_avail"));
    await page.goto(PAGE + "#/list?q=ZZ0002"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(!v2l().filters.availability && await count(page, ".card[href='#/model/ZZ0002']") === 1, "F10 v2: a search with text looks in everything", v2l());
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    await page.click(".sheet .grp:has-text('Stock') .chip:has-text('Sold out')"); await page.waitForTimeout(450);
    await page.click(".sheet footer .btn.primary"); await page.waitForFunction(() => location.hash.includes("avail=out"));
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(350);
    ok(v2l().filters.availability === "out", "F10 v2: a choice in the filters holds for the session", v2l());
    await page.evaluate(() => sessionStorage.removeItem("cat_avail"));
    await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    await page.click(".sheet footer .btn:has-text('Clear all')"); await page.waitForTimeout(450);
    ok(await page.getAttribute(".sheet .grp:has-text('Stock') .chip:has-text('In stock')", "aria-pressed") === "true"
       && log.filter((r) => r.action === "facets").at(-1).filters.availability === "boutique", "F10 v2: Clear all counts what the list will open on (in the boutique)", log.filter((r) => r.action === "facets").at(-1));
    await page.click(".sheet footer .btn.primary"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(300);
    ok(v2l().filters.availability === "boutique" && !(v2l().filters.brands || []).length, "F10 v2: after Clear all the list is the default one", v2l());
    ok(errors.length === 0, "F10 v2: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------------- old addresses: links and bookmarks from before the one list engine
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const hash = () => page.evaluate(() => decodeURIComponent(location.hash));
    const openOld = async (h) => { await page.goto(PAGE + "#/"); await settle(page); await page.goto(PAGE + h); await page.waitForSelector(".cards .card, .empty"); await page.waitForTimeout(200); };
    await openOld("#/list?stock=in&brand=Aurelle");
    ok(lastF(log).availability === "boutique" && lastF(log).brands[0] === "Aurelle", "old address: stock=in opens what is in the boutique", lastF(log));
    ok((await hash()) === "#/list?brand=Aurelle&avail=boutique", "old address: the address is rewritten in the new form", await hash());
    ok(await count(page, ".cards .card") === MODELS.filter((m) => m.brand === "Aurelle" && m.in_stock).length && await count(page, ".card .stock.transit") === 0
       && await count(page, ".pills .chip:has-text('In stock')") === 1, "old address: In stock is the boutique only, shown as the pill", await count(page, ".cards .card"));
    for (const [old, now] of [["transit", "transit"], ["order", "order"], ["out", "out"], ["all", undefined]]) {
      await openOld("#/list?stock=" + old);
      ok(lastF(log).availability === now && (await hash()) === "#/list?avail=" + old, "old address: stock=" + old + " becomes avail=" + old, [lastF(log), await hash()]);
    }
    await openOld("#/list?brand=Orsino&collection=Corsa");
    ok(JSON.stringify(lastF(log).collections) === JSON.stringify([{ brand: "Orsino", collection: "Corsa" }]) && (await page.textContent("h1.page")) === "Corsa"
       && (await hash()).includes("coll=Orsino::Corsa") && !(await hash()).includes("collection="), "old address: a collection by name is asked for with its brand", [lastF(log), await hash()]);
    await openOld("#/list?collection=Corsa&stock=all");
    ok(JSON.stringify(lastF(log).collections) === JSON.stringify([{ brand: "Orsino", collection: "Corsa" }]), "old address: a collection with no brand named finds its brand in the reference", lastF(log));
    await openOld("#/list?category=jewellery&nostones=1");
    ok(lastF(log).stone_presence === "without_stones" && (await hash()).includes("stonep=without_stones") && await count(page, ".pills .chip:has-text('No stones')") === 1, "old address: nostones=1 becomes No stones", [lastF(log), await hash()]);
    await openOld("#/list?type=ring&size=54");
    ok((lastF(log).sizes || []).length === 1 && /^sz_[a-f0-9]{32}$/.test(lastF(log).sizes[0]) && /size=sz_/.test(await hash()) && await count(page, ".pills .chip:has-text('Size 54')") === 1
       && await count(page, ".cards .card") === MODELS.filter((m) => m.in_stock && (m.size_keys || []).includes("54")).length, "old address: a size by its label becomes the server's size key", [lastF(log), await hash()]);
    const cases = [...new Set(MODELS.filter((m) => m.category === "watch" && m.case_mm >= 38 && m.case_mm <= 40).map((m) => m.case_mm))].sort((a, b) => a - b);
    await openOld("#/list?category=watch&stock=all&cmin=38&cmax=40");
    ok(cases.length > 1 && JSON.stringify(lastF(log).case_diameters_mm) === JSON.stringify(cases) && !/cmin|cmax/.test(await hash())
       && await count(page, ".cards .card") === MODELS.filter((m) => m.category === "watch" && m.case_mm >= 38 && m.case_mm <= 40).length, "old address: a case range becomes the case sizes within it", [lastF(log), await hash()]);
    await openOld("#/list?stock=all&type=ring&gender=women&metal=white_gold&stone=diamond&q=zed&pmin=7000000&pmax=30000000&incomplete=1&sort=price_asc");
    {
      const f = lastF(log);
      ok(!f.availability && f.types[0] === "ring" && f.genders[0] === "women" && f.materials[0] === "white_gold" && f.stone_types[0] === "diamond" && f.q === "zed"
         && f.price_min_uzs === 7000000 && f.price_max_uzs === 30000000 && f.incomplete === true && f.sort === "price_asc", "old address: type, gender, metal, stone, search, price, incomplete and sort carry over", f);
    }
    await openOld("#/list?category=watch&stock=all&movement=quartz");
    ok(lastF(log).category === "watch" && lastF(log).movements[0] === "quartz", "old address: category and movement carry over", lastF(log));
    await openOld("#/list?type=ring&size=99");
    ok(!(lastF(log).sizes || []).length && (await page.textContent("#toast")) === "Not carried over from the old link: Size 99" && await count(page, ".cards .card") > 0,
      "old address: a size that is no longer there is named, not dropped unseen", await page.textContent("#toast"));
    // the question about sizes fails: that says nothing about the size, so the old address stays and is read again next time
    {
      const refuse = async (route) => { const b = JSON.parse(route.request().postData() || "{}"); if (b.action === "facets") return route.fulfill({ status: 503, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "Busy." }) }); return route.fallback(); };
      await page.route(API, refuse);
      await page.goto(PAGE + "#/"); await page.goto(PAGE + "#/list?type=ring&size=54&stock=all"); await page.waitForSelector(".cards .card");
      ok(page.url().includes("size=54") && page.url().includes("stock=all") && (await page.textContent("#toast")) === "Could not read every filter of the old link. Open it again in a moment.",
        "old address: when the size lookup fails the address is kept and the page says so", { url: page.url(), toast: await page.textContent("#toast") });
      await page.unroute(API, refuse);
      await page.goto(PAGE + "#/"); await page.goto(PAGE + "#/list?type=ring&size=54&stock=all"); await page.waitForSelector(".cards .card");
      await page.waitForFunction(() => !location.hash.includes("stock="));
      ok(/[?&]size=sz_/.test(page.url()) && !page.url().includes("stock="), "old address: opened again, the size carries over and the address is rewritten", { url: page.url() });
    }
    ok(errors.length === 0, "old address: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------------- the server answers filter_version 1 (its setting is off)
  {
    setV2(false);
    try {
      const { ctx, page, log, errors } = await open(browser);
      await unlock(page);
      await page.waitForSelector(".entry a");
      ok(await count(page, ".entry a") === 4 && await count(page, ".section-h h2:has-text('New arrivals')") === 0, "version 1: the start screen opens, without the head of the list");
      await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector("#list-off");
      ok((await page.textContent("#list-off")) === "The catalogue list is being updated.Please try again in a few minutes, or tell the administrator.", "version 1: the list area says the list is being updated", await page.textContent("#list-off"));
      ok(await count(page, ".listbar") === 0 && await count(page, ".cards .card") === 0 && !log.some((b) => b.action === "list" || b.action === "facets"), "version 1: no list is asked for, and no other engine steps in", log.map((b) => b.action));
      await setLangUI(page, "ru"); await settle(page);
      ok((await page.textContent("#list-off")) === "Список каталога обновляется.Попробуйте через несколько минут или сообщите администратору.", "version 1: the message in Russian", await page.textContent("#list-off"));
      await setLangUI(page, "en"); await settle(page);
      await page.goto(PAGE + "#/"); await page.waitForSelector("#q-start");
      await page.fill("#q-start", "glacier"); await page.press("#q-start", "Enter"); await page.waitForSelector("#list-off");
      ok(await page.isVisible("#list-off"), "version 1: the start search lands on the same message");
      await page.goto(PAGE + "#/brands"); await settle(page);
      ok(await count(page, ".tile") > 0, "version 1: the brand tiles still show");
      const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
      await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
      ok((await page.textContent(".mp-title")) === ring.model_name, "version 1: a model page opens");
      await page.goto(PAGE + "#/"); await page.waitForSelector(".section-h h2:has-text('Opened recently')"); await page.waitForSelector(".cards .card");
      ok(await count(page, ".cards .card") === 1, "version 1: opened recently still shows its card");
      await page.goto(PAGE + "#/selection?p=" + ring.model_id); await page.waitForSelector(".sel-row");
      ok(await count(page, ".sel-row") === 1, "version 1: the selection opens");
      // the setting turned on while the page is open: the next list asks the reference again and loads
      setV2(true);
      await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card");
      ok(await count(page, "#list-off") === 0 && lastF(log).brands[0] === "Aurelle", "version 1: once the server has the filters on, the list loads without a reload", lastF(log));
      ok(errors.length === 0, "version 1: no script errors", errors);
      await ctx.close();
    } finally { setV2(true); }
  }

  // ------------------------------------------------- the shared top bar and menu (ui/shell.js kitHeader)
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1024, height: 768 } });
    await unlock(page); await page.waitForSelector(".cards .card");
    const h = await page.evaluate(() => ({ bars: document.querySelectorAll("header.kit-head.kit-bar").length, bg: getComputedStyle(document.querySelector("header.kit-head")).backgroundColor,
      old: [...document.querySelectorAll(".top-row, .brand, .hbtn, .lang, #menu-btn, #head-menu, .kit-tool-wrap, [data-kit-menu], .words, .sub")].map((n) => n.className || n.id) }));
    ok(h.bars === 1 && h.bg === "rgb(0, 26, 74)" && !h.old.length, "bar: one kit bar, navy-deep, none of the catalogue's own bar left", h);
    ok(!/\.top-row|\.brand \.sub|\.hbtn\b|\.head-panel|\.menu-btn/.test(BUILT), "bar: the catalogue's own bar styles are gone from the built page", (BUILT.match(/.{30}(\.top-row|\.brand \.sub|\.hbtn\b|\.head-panel|\.menu-btn).{30}/) || [""])[0]);
    // staff view
    for (const [w, want] of [[1024, "brand,rule,title,switches,person,lock,burger"], [768, "brand,rule,title,switches,lock,burger"], [390, "brand,title,burger"]]) {
      await page.setViewportSize({ width: w, height: 800 }); await settle(page);
      ok((await barParts(page)) === want, `staff ${w}: the bar holds ` + want, await barParts(page));
      const g = await barRow(page);
      ok(g.h === 56 && g.inside && g.sw, `staff ${w}: one 56 px row, nothing sideways`, g);
      const look = await barLook(page);
      ok(look.length === 0, `staff ${w}: the bar's controls are 44 px and square, and no rule gives them a radius`, look);
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await settle(page);
    const sw = await page.$$eval("header.kit-head [data-part=switches] > *", (ns) => ns.map((n) => n.tagName + ":" + (n.getAttribute("aria-label") || "") + ":" + (n.getAttribute("href") || "")));
    ok(sw.join("|") === "A:Selection:#/selection|BUTTON:Show to a client:|BUTTON:Hide amounts:", "staff: the switches are the selection, client view and hide amounts", sw);
    ok(!(await page.$("header.kit-head [id]")), "staff: nothing in the bar carries an id (the switches are built twice)");
    ok(await page.textContent("header.kit-head [data-part=person]") === "Tester", "staff 1024: the person is in the bar");
    ok((await page.getAttribute("header.kit-head a[data-part=title]", "href")) === "#/" && (await page.getAttribute("header.kit-head a[data-part=brand]", "href")) === "../", "staff: the wordmark goes to the tools home, the name to the catalogue's start");
    // the menu: the catalogue's sections
    await openMenu(page);
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    ok((await secs()) === "Home*,Brands,Category,Collections,Selection,Error reports", "menu: this tool's sections, the start current", await secs());
    ok(!(await page.isVisible("#kit-menu [data-part=switches]")), "menu 1024: the switches are not repeated in the menu");
    ok((await barLook(page)).length === 0, "menu 1024: 44 px, square", await barLook(page));
    await page.click("#kit-menu [data-part=sections] a >> text=Brands"); await settle(page);
    ok(!(await page.$("#kit-menu")) && (await page.evaluate(() => location.hash)) === "#/brands" && await count(page, ".tile") > 0, "menu: a section chosen opens it, and the menu closes");
    await openMenu(page);
    ok((await secs()) === "Home,Brands*,Category,Collections,Selection,Error reports", "menu: the section shown is marked", await secs());
    await page.keyboard.press("Escape");
    // a phone: the three switches are in the menu
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page);
    await openMenu(page);
    const msw = await page.$$eval("#kit-menu [data-part=switches] > *", (ns) => ns.filter((n) => n.getClientRects().length).map((n) => n.textContent.trim()));
    ok(msw.join("|") === "Selection|Show to a client|Hide amounts", "menu 390: the three switches, spelled out", msw);
    ok((await barLook(page)).length === 0, "menu 390: 44 px, square", await barLook(page));
    await page.click("#kit-menu [data-part=switches] [aria-label='Hide amounts']"); await settle(page);
    ok(await page.evaluate(() => S.hide) && (await page.$$("#kit-menu")).length === 1 && (await page.getAttribute("#kit-menu [data-part=switches] [aria-label='Show amounts']", "aria-pressed")) === "true", "menu 390: hide amounts works from the menu, which stays open");
    await page.click("#kit-menu [data-part=switches] [aria-label='Show amounts']"); await settle(page);
    ok(await page.evaluate(() => !S.hide), "menu 390: and shows them again");
    await page.click("#kit-menu [data-part=switches] a[href='#/selection']");
    await page.waitForFunction(() => location.hash === "#/selection"); await settle(page);
    ok(!(await page.$("#kit-menu")) && (await page.getAttribute("header.kit-head .kit-burger", "aria-expanded")) === "false" && await count(page, ".sel-empty, .sel-row, .sel-actions") > 0,
      "menu 390: the Selection switch opens the selection, and the menu closes");
    await openMenu(page);
    await page.click("#kit-menu [data-part=switches] [aria-label='Show to a client']"); await settle(page);
    ok(await page.evaluate(() => S.client) && !(await page.$("#kit-menu")) && !(await page.$(".kit-burger")), "menu 390: client view from the menu; the menu goes with the burger");

    // client view: wordmark, (name,) language and leave; nothing else reachable
    for (const [w, want] of [[390, "brand,lang,leave"], [768, "brand,rule,title,lang,leave"], [1024, "brand,rule,title,lang,leave"]]) {
      await page.setViewportSize({ width: w, height: 800 }); await settle(page);
      ok((await barParts(page)) === want, `client ${w}: the bar holds ` + want, await barParts(page));
      const g = await barRow(page);
      ok(g.h === 56 && g.inside && g.sw, `client ${w}: one 56 px row, nothing sideways`, g);
      ok((await barLook(page)).length === 0, `client ${w}: 44 px, square, no radius`, await barLook(page));
      const c = await page.evaluate(() => ({ burger: document.querySelectorAll(".kit-burger, #kit-menu").length, brand: document.querySelector("header.kit-head [data-part=brand]").tagName,
        links: [...document.querySelectorAll("body [href]")].map((n) => n.getAttribute("href")).filter((x) => !x.startsWith("#")) }));
      ok(c.burger === 0 && c.brand !== "A" && c.links.length === 0, `client ${w}: no burger, the wordmark is no link, nothing links out of the catalogue`, c);
    }
    for (const where of ["#/list", "#/model/" + MODELS.find((m) => m.in_stock).model_id]) {
      await page.goto(PAGE + where); await page.waitForSelector(where === "#/list" ? ".cards .card" : ".mp-top");
      const out = await page.evaluate(() => [...document.querySelectorAll("body [href]")].map((n) => n.getAttribute("href")).filter((x) => !x.startsWith("#")));
      ok(out.length === 0 && !(await page.$(".kit-burger")), "client " + where + ": nothing links out of the catalogue", out);
    }
    await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card");
    // the keyboard: the language, the leave button and the catalogue's own content only
    await page.evaluate(() => { scrollTo(0, 0); document.activeElement && document.activeElement.blur(); });
    const keys = [];
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      keys.push(await page.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return "body";
        if (a.closest("#kit-menu")) return "menu"; if (a.closest("header.kit-head")) return "bar:" + (a.closest("[data-part]") || a).getAttribute("data-part");
        const href = a.getAttribute("href"); return href && !href.startsWith("#") ? "out:" + href : "page"; }));
    }
    const barKeys = keys.filter((k) => k.startsWith("bar:"));
    ok(keys.slice(0, 3).join() === "bar:lang,bar:lang,bar:leave" && barKeys.every((k) => k === "bar:lang" || k === "bar:leave") && !keys.some((k) => k === "menu" || k.startsWith("out:")) && keys.includes("page"),
      "client: Tab reaches the language, the leave button, then the catalogue's own content, nothing else", keys);
    // Russian at the narrowest: the leave button reads in full
    await page.evaluate(() => setLang("ru"));
    for (const [w, text] of [[360, "Выйти"], [390, "Выйти"], [768, "Выйти из режима клиента"], [1024, "Выйти из режима клиента"]]) {
      await page.setViewportSize({ width: w, height: 800 }); await settle(page);
      const l = await page.evaluate(() => { const b = document.querySelector("header.kit-head [data-part=leave]");
        return { name: b.getAttribute("aria-label"), shown: [...b.querySelectorAll("span")].filter((n) => n.getClientRects().length).map((n) => ({ t: n.textContent, cut: n.scrollWidth > n.clientWidth })) }; });
      const g = await barRow(page);
      ok(l.name === "Выйти из режима клиента" && l.shown.length === 1 && l.shown[0].t === text && !l.shown[0].cut && g.h === 56 && g.inside && g.sw, `client RU ${w}: «${text}» in full, one 56 px row`, [l, g]);
    }
    await page.evaluate(() => setLang("en"));
    // one tap leaves
    await page.click("header.kit-head [data-part=leave]"); await settle(page);
    ok(await page.evaluate(() => !S.client) && !(await page.isVisible(".client-band")) && await count(page, "header.kit-head .kit-burger") === 1, "client: one tap on the leave button leaves client view");
    ok(errors.length === 0, "bar: no script errors", errors);
    await ctx.close();
  }
  // ------------------------------------------- client view: the browser's Back stays in the catalogue's client view
  {
    const HOME = new URL("../", PAGE).href;
    const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 844 } });
    await ctx.route(HOME, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>home</title><p id=home>the tools</p>" }));
    await unlock(page); await page.waitForSelector(".cards .card");
    // the reviewer's way: the home page, the catalogue, the selection, client view from the menu
    const fresh = async () => {
      await page.goto(HOME); await page.waitForSelector("#home");
      await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card");
      await page.evaluate(() => { location.hash = "#/selection"; }); await page.waitForFunction(() => document.querySelector(".sel-empty, .sel-row"));
      await openMenu(page);
      await page.click("#kit-menu [data-part=switches] [aria-label='Show to a client']"); await settle(page);
    };
    const back = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(350); };
    const where = () => page.evaluate(() => typeof S === "undefined" ? { home: true, url: location.href }
      : { url: location.href, client: !!S.client, band: !!document.querySelector(".client-band"), menu: document.querySelectorAll(".kit-burger, #kit-menu").length,
          out: [...document.querySelectorAll("body [href]")].map((n) => n.getAttribute("href")).filter((x) => !x.startsWith("#")).length, sheet: !!document.querySelector(".sheet") });
    const inClient = (w) => !w.home && w.url.startsWith(PAGE) && w.client && w.band && w.menu === 0 && w.out === 0;
    await fresh();
    ok(inClient(await where()), "client Back: client view is on", await where());
    const seen = [];
    for (let i = 0; i < 3; i++) { await back(); seen.push(await where()); }
    ok(seen.every(inClient), "client Back ×3: still the catalogue's client view, no menu, nothing out", seen);
    // from an overlay opened in client view: Back closes it, then stays
    await page.evaluate(() => { location.hash = "#/list"; }); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    const seen2 = [];
    for (let i = 0; i < 3; i++) { await back(); seen2.push(await where()); }
    ok(!seen2[0].sheet && seen2.every(inClient), "client Back ×3 from the filters: the panel closes, then client view stays", seen2);
    // leaving by the button: one tap, and no step of history is left behind to hold staff in
    await page.click("header.kit-head [data-part=leave]"); await settle(page);
    let w = await where();
    ok(!w.client && w.menu === 1, "client Back: the leave button still leaves in one tap", w);
    await fresh();
    await page.click("header.kit-head [data-part=leave]"); await settle(page);
    await back(); w = await where();
    ok(!w.home && w.url === PAGE + "#/" && !w.client, "after leaving: Back goes to the step before the selection, not a copy of it", w);
    await back(); w = await where();
    ok(w.home, "after leaving: and Back again reaches the home page", w);
    // a reload in client view keeps the hold
    await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card");
    await openMenu(page); await page.click("#kit-menu [data-part=switches] [aria-label='Show to a client']"); await settle(page);
    await page.reload(); await page.waitForSelector(".client-band");
    const seen3 = [];
    for (let i = 0; i < 3; i++) { await back(); seen3.push(await where()); }
    ok(seen3.every(inClient), "client Back ×3 after a reload: still client view", seen3);
    ok(errors.length === 0, "client Back: no script errors", errors);
    await ctx.close();
  }
  // ------------------------------------------- a design the stock upload created: marked new until its details are complete
  {
    const fresh = MODELS.find((m) => m.in_stock && m.brand === "Aurelle");
    fresh.is_new = true;
    // the floor: the mark on the card and the page, no button
    let { ctx, page, log, errors } = await open(browser);
    await unlock(page, "5678");
    await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card");
    const cardOf = (id) => `.card[href='#/model/${id}']`;
    ok(await count(page, cardOf(fresh.model_id) + " .newmark") === 1 && (await page.textContent(cardOf(fresh.model_id) + " .newmark")).trim() === "New — details incomplete"
      && await count(page, ".card .newmark") === 1, "a new design's card is marked New — details incomplete, and only that one");
    ok(await page.$eval(cardOf(fresh.model_id) + " .newmark", (n) => n.classList.contains("tag") && n.classList.contains("info")), "the mark is the kit's info tag");
    await page.goto(PAGE + "#/model/" + fresh.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-info .newmark")).trim() === "New — details incomplete", "the design page shows the mark");
    ok(await count(page, "#clear-new") === 0, "a floor login does not see Details complete");
    await page.evaluate(() => setLang("ru")); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-info .newmark")).trim() === "Новая — данные не заполнены", "the mark in Russian");
    await page.evaluate(() => setLang("en"));
    ok(errors.length === 0, "new mark, floor: no script errors", errors);
    await ctx.close();
    // the catalogue owner: Details complete clears it
    ({ ctx, page, log, errors } = await open(browser));
    await unlock(page);
    await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".card .newmark") === 1, "the owner sees the mark on the card too");
    await page.goto(PAGE + "#/model/" + fresh.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent("#clear-new")).trim() === "Details complete", "the catalogue owner sees Details complete");
    await page.evaluate(() => setLang("ru")); await page.waitForSelector("#clear-new");
    ok((await page.textContent("#clear-new")).trim() === "Данные заполнены", "Details complete in Russian");
    await page.evaluate(() => setLang("en")); await page.waitForSelector("#clear-new");
    await page.click("#clear-new");
    await page.waitForFunction(() => !document.querySelector(".mp-info .newmark") && !document.querySelector("#clear-new"));
    const sent = log.filter((b) => b.action === "clear_new");
    ok(sent.length === 1 && sent[0].model_id === fresh.model_id, "Details complete calls clear_new with the model", sent);
    ok(!fresh.is_new, "the mark is cleared on the server");
    await page.goto(PAGE + "#/list?brand=Aurelle"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".card .newmark") === 0, "the card has lost the mark");
    ok(errors.length === 0, "new mark, owner: no script errors", errors);
    await ctx.close();
    fresh.is_new = false;
  }
  // ------------------------------------------- owner-only tools, and tiles with nothing in stock
  {
    const { ctx, page } = await open(browser);
    await unlock(page, "5678");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    ok(!(await page.$$eval("select.btn option", (os) => os.map((o) => o.value))).includes("completeness"), "a floor login has no 'least complete first' sort");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    ok(await count(page, ".sheet label.check") === 0, "a floor login has no 'details still TBC' filter");
    await page.keyboard.press("Escape");
    const sold = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    await page.goto(PAGE + "#/model/" + sold.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".buyers .section-h")).includes("Sold 8 times"), "without client access: the count", await page.textContent(".buyers"));
    ok(await count(page, ".buyer") === 0 && !(await page.textContent("main")).includes("Zz Test Client One"), "without client access: no names");
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    ok((await page.$$eval("select.btn option", (os) => os.map((o) => o.value))).includes("completeness"), "the catalogue owner keeps the 'least complete first' sort");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    ok(await count(page, ".sheet label.check") === 1, "the catalogue owner keeps the 'details still TBC' filter");
    // a reference where one brand, one kind and one collection have nothing in stock
    await page.evaluate(() => {
      S.ref.brands[0].in_stock = 0; S.ref.brands[0].in_transit = 0; S.ref.brands[0].to_order = 0;
      const ring = S.ref.categories.find((c) => c.retail_category === "ring"); ring.in_stock = 0;
      S.ref.collections[0].in_stock = 0;
      closeAllLayers();
    });
    const nb = await page.evaluate(() => S.ref.brands.length), gone = await page.evaluate(() => S.ref.brands[0].brand);
    await page.evaluate(() => { location.hash = "#/brands"; }); await settle(page);
    ok(await count(page, ".tile") === nb - 1 && await count(page, `.tile:has-text('${gone}')`) === 0, "a brand with nothing in stock, in transit or to order has no tile");
    await page.evaluate(() => { location.hash = "#/cat/jewellery"; }); await settle(page);
    ok(await count(page, ".tile .name:text-is('Rings')") === 0 && await count(page, ".tile") > 0, "a kind of piece with nothing in stock has no tile");
    const nc = await page.evaluate(() => S.ref.collections.length), ncIn = await page.evaluate(() => S.ref.collections.filter((c) => c.in_stock > 0).length);
    await page.evaluate(() => { location.hash = "#/collections"; }); await settle(page);
    ok(await count(page, ".tile") === ncIn && ncIn < nc, "a collection with nothing in stock has no tile");
    await page.evaluate(() => { for (const b of S.ref.brands) { b.in_stock = 0; b.in_transit = 0; b.to_order = 0; } location.hash = "#/"; }); await settle(page);
    await page.evaluate(() => { location.hash = "#/brands"; }); await settle(page);
    ok(await count(page, ".tile") === 0 && (await page.textContent(".empty")).includes("Nothing in stock"), "with nothing in stock the screen says so, and offers every model");
    await ctx.close();
  }

  // ----------------------------------------------- filter options with nothing behind them
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list?type=ring"); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp .chip .cnt");
    const zeros = await page.$$eval(".sheet .chip .cnt", (ns) => ns.filter((n) => n.textContent.trim() === "0").map((n) => n.parentElement.textContent));
    ok(zeros.length === 0, "no filter option is offered with 0 behind it", zeros);
    ok(await count(page, ".sheet .chip[aria-disabled='true']") === 0, "nothing greyed out in the sheet");
    // one option falls to 0, then its whole group
    const before = await page.evaluate(() => ({ chips: document.querySelectorAll(".sheet .grp:has(.lbl) .chip").length, brands: [...document.querySelectorAll(".sheet .grp")].filter((g) => g.querySelector(".lbl") && g.querySelector(".lbl").textContent === "Brands").length }));
    await page.evaluate(() => { const f = S.sheetF.facets.find((x) => x.key === "brands"); f.options[0].count = 0; f.options[0].disabled = true; renderSheetV2(); });
    const gone1 = await page.evaluate(() => S.sheetF.facets.find((x) => x.key === "brands").options[0].value);
    ok(before.brands === 1 && await count(page, `.sheet .chip:has-text('${gone1}')`) === 0, "an option that falls to 0 leaves the sheet");
    await page.evaluate(() => { const f = S.sheetF.facets.find((x) => x.key === "brands"); for (const o of f.options) { o.count = 0; o.disabled = true; } renderSheetV2(); });
    ok(await page.evaluate(() => [...document.querySelectorAll(".sheet .grp .lbl")].every((l) => l.textContent !== "Brands")), "a group left with no options is not shown");
    // a chosen option that falls to 0 stays, so it can be taken off
    await page.evaluate(() => {
      const f = S.sheetF.facets.find((x) => x.key === "materials"); const op = f.options.find((o) => o.count > 0);
      S.sheet.materials = [op.value]; op.count = 0; op.disabled = false; renderSheetV2();
    });
    const kept = await page.$$eval(".sheet .chip[aria-pressed='true'] .cnt", (ns) => ns.map((n) => n.textContent.trim()));
    ok(kept.includes("0"), "a chosen option stays on screen at 0 so it can be taken off", kept);
    ok(errors.length === 0, "zeros: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------------------------ the selection
  {
    const { ctx, page, log, errors } = await open(browser);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await unlock(page);
    await page.goto(PAGE + "#/selection"); await settle(page);
    ok((await page.textContent(".sel-empty")).includes("empty") && await count(page, "header.kit-head .sel-btn .sel-badge") === 0, "an empty selection says so, and the header shows no count");
    await page.goto(PAGE + "#/list?brand=Aurelle&avail=boutique"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".cards .card-wrap > .pick") === await count(page, ".cards .card") && await count(page, ".cards a.card .pick") === 0, "every card has a pick button beside its link, not inside it");
    const ids = await page.$$eval(".cards a.card", (as) => as.slice(0, 3).map((a) => decodeURIComponent(a.getAttribute("href").split("/").pop())));
    await page.click(".cards .card-wrap >> nth=0 >> .pick"); await page.click(".cards .card-wrap >> nth=1 >> .pick");
    ok(page.url().includes("#/list"), "picking a piece stays on the list");
    ok((await page.textContent("header.kit-head .sel-btn .sel-badge")) === "2" && await count(page, ".cards .pick[aria-pressed='true']") === 2, "the header counts the picks and the cards show them");
    const kept = await page.evaluate(() => localStorage.getItem("cat_cart"));
    ok(kept === JSON.stringify([{ m: ids[0], v: null }, { m: ids[1], v: null }]), "the device keeps references only", kept);
    await page.click(".cards .card-wrap >> nth=1 >> .pick");
    ok((await page.textContent("header.kit-head .sel-btn .sel-badge")) === "1", "a second tap takes the piece out");
    // from a model page: the colour on screen
    const multi = MODELS.find((m) => m.in_stock && m.colours && m.colours.length > 1 && m.model_id !== ids[0]);
    await page.goto(PAGE + "#/model/" + encodeURIComponent(multi.model_id) + "?v=" + encodeURIComponent(multi.colours[1].variant_id)); await page.waitForSelector(".mp-top");
    await page.click(".mp-actions .pick-page");
    ok(await page.getAttribute(".mp-actions .pick-page", "aria-pressed") === "true" && (await page.textContent(".mp-actions .pick-page")).includes("In the selection"), "a model page adds the colour on screen");
    ok(JSON.parse(await page.evaluate(() => localStorage.getItem("cat_cart")))[1].v === multi.colours[1].variant_id, "the colour is kept with the model");
    // the page
    log.length = 0;
    await page.click("header.kit-head .sel-btn"); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, ".sel-row") === 2 && log.filter((r) => r.action === "model").length === 2, "the selection lists both pieces, with one request for each", log.filter((r) => r.action === "model").length);
    const first = MODELS.find((m) => m.model_id === ids[0]);
    const rowText = await page.textContent(".sel-row >> nth=0");
    ok(rowText.includes(first.brand) && rowText.includes("Ref. " + first.article) && rowText.includes("UZS"), "a line carries the brand, the reference and the price", rowText);
    ok((await page.textContent(".sel-row >> nth=1")).includes(multi.colours[1].variant_id), "a line added from a model page shows its colour's reference");
    ok(!(await page.textContent("#sel-list")).match(/SN[A-Z0-9-]+\d|TBC|\d+ pieces?\b/), "no serial numbers, TBC marks or stock counts on the selection", await page.textContent("#sel-list"));
    const sum = Number((await page.textContent("#sel-sum")).replace(/[^0-9]/g, ""));
    const lineSum = (await page.$$eval(".sel-row .price", (ns) => ns.map((n) => Number(n.textContent.replace(/[^0-9]/g, ""))))).reduce((a, b) => a + b, 0);
    ok(sum === lineSum && sum > 0, "the total is the sum of the lines", { sum, lineSum });
    // the eye
    await page.click("header.kit-head [data-part=switches] [aria-label='Hide amounts']"); await settle(page);
    ok((await page.textContent("#sel-sum")) === "•••" && (await page.$$eval(".sel-row .price", (ns) => ns.every((n) => n.textContent === "•••"))), "the eye hides the prices on the selection too");
    await page.click("header.kit-head [data-part=switches] [aria-label='Show amounts']"); await settle(page);
    // the message
    await page.click(".sel-actions .btn:has-text('Copy as a message')"); await settle(page);
    const msg = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (msg !== null) ok(msg.includes(first.brand) && msg.includes("Ref. " + first.article) && msg.includes("Bukhara 26") && msg.includes("Tester") && msg.includes("Total"), "the message carries the pieces, the total, the address and who prepared it", msg);
    // the link
    await page.click(".sel-actions .btn:has-text('Copy the link')"); await settle(page);
    const link = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (link !== null) ok(link.includes("#/selection?p=") && decodeURIComponent(link).includes(multi.model_id + "~" + multi.colours[1].variant_id), "the link carries the references", link);
    // the sheet
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; window.__sheet = document.querySelector("#print").textContent; window.__logo = !!document.querySelector("#print .ps-mark"); }; });
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet");
    await page.fill("#sheet-who", "A client"); await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 1);
    const printed = await page.evaluate(() => ({ n: window.__printed, text: window.__sheet, logo: window.__logo }));
    ok(printed.n === 1 && printed.logo, "the sheet goes to print once, with the Delardi mark", printed.n);
    ok(printed.text.includes("A client") && printed.text.includes("Prepared by Tester") && printed.text.includes("Bukhara 26") && printed.text.includes(first.brand) && printed.text.includes("UZS"),
      "the sheet names the client, who prepared it, the address, the pieces and the prices", printed.text);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector("#print")).visibility) === "hidden" && await page.evaluate(() => document.querySelector("#print").getBoundingClientRect().right < 0), "the sheet is not on screen");
    await page.emulateMedia({ media: "print" });
    ok(await page.evaluate(() => getComputedStyle(document.querySelector("#print")).visibility === "visible" && getComputedStyle(document.querySelector("#print")).position === "static" && getComputedStyle(document.querySelector("#app")).display === "none"), "on paper the sheet is the only thing");
    await page.emulateMedia({ media: "screen" });
    await page.uncheck("#sheet-prices"); await page.fill("#sheet-who", "   "); await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 2);
    ok(!(await page.evaluate(() => window.__sheet)).includes("UZS"), "prices can be left off the sheet");
    ok((await page.evaluate(() => window.__sheet)).includes("Prepared for: Delardi client") && (await page.textContent("#sheet-who-hint")).includes("Delardi client"),
      "with no name typed the sheet says 'Prepared for: Delardi client', and the panel says so beforehand", await page.evaluate(() => window.__sheet));
    ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes("A client"), "the client's name is not kept on the device");
    const sheetNow = () => page.evaluate(() => document.querySelector("#print").textContent);
    await page.check("#sheet-prices"); await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 3);
    ok((await sheetNow()).includes("Prices are indicative only") && await count(page, "#print .ps-disc") === 0 && await count(page, "#sheet-discount") === 0,
      "a sheet with prices says they are indicative only; the panel has no discount box of its own");
    ok(!(await sheetNow()).includes("To order") && !(await sheetNow()).includes("made to order"), "a sheet without designs to order says nothing about ordering", await sheetNow());
    await page.click(".sel-sheet header .btn");
    // client view, remove, lock
    await page.click(".sel-actions .btn:has-text('Show to a client')"); await settle(page);
    ok(await count(page, ".client-band") === 1 && await count(page, ".sel-row") === 2, "the selection can be turned to the client");
    await page.click(".client-band .btn");
    await page.click(".sel-row >> nth=0 >> .sel-remove"); await settle(page);
    ok(await count(page, ".sel-row") === 1 && (await page.textContent("header.kit-head .sel-btn .sel-badge")) === "1", "a piece can be taken out on the page");
    await page.click("header.kit-head [data-part=lock]"); await unlock(page);
    ok((await page.textContent("header.kit-head .sel-btn .sel-badge")) === "1", "the selection outlives a lock, like 'opened recently'");
    ok(errors.length === 0, "selection: no script errors", errors);
    await ctx.close();
  }
  // the selection: designs to order (v19)
  {
    const { ctx, page, errors } = await open(browser);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await unlock(page);
    const gone = MODELS.find((m) => !m.in_stock && !m.qty_transit && !m.to_order);
    await page.evaluate((ids) => localStorage.setItem("cat_cart", JSON.stringify(ids.map((m) => ({ m, v: null })))), ["ZZ0001", "ZZ0002", gone.model_id]);
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm"); await settle(page);
    const row = (id) => ".sel-row:has(a.nm[href='#/model/" + id + "'])";
    ok((await page.textContent(row("ZZ0001") + " .stock.order")) === "To order" && !(await page.getAttribute(row("ZZ0001"), "class")).includes("out"), "selection: a design to order reads To order and is not greyed");
    ok((await page.textContent(row("ZZ0001") + " .price")).includes("8 000 000"), "selection: its order price", await page.textContent(row("ZZ0001") + " .price"));
    ok((await page.textContent(row("ZZ0002") + " .price")) === "Price on request", "selection: without an order price, Price on request");
    ok((await page.textContent(row(gone.model_id) + " .stock.out")) === "Sold out" && (await page.getAttribute(row(gone.model_id), "class")).includes("out"), "selection: an unmarked sold-out design still reads Sold out");
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(row("ZZ0001") + " .stock.order")) === "Под заказ" && (await page.textContent(row("ZZ0002") + " .price")) === "Цена по запросу", "selection: in Russian");
    await setLangUI(page, "en"); await settle(page);
    await page.click(".sel-actions .btn:has-text('Copy as a message')"); await settle(page);
    const msg = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (msg !== null) ok(msg.includes("Ref. ZZ0001 · To order · 8 000 000 UZS (recommended price)") && msg.includes("Ref. ZZ0002 · To order · Price on request"), "selection: the message says To order on the reference line, with the order price or Price on request", msg);
    if (msg !== null) ok(msg.includes("Sizes to order 50-60") && msg.includes("Items marked To order are made to order and are not in the boutique."), "selection: the message gives the sizes to order and says what To order means", msg);
    if (msg !== null) ok(!msg.includes("Ref. " + gone.article + " · To order"), "selection: a sold-out design is not called To order in the message", msg);
    ok((await page.textContent(row("ZZ0001") + " .sel-specs")).includes("Sizes to order") && (await page.textContent(row("ZZ0001") + " .sel-specs")).includes("50-60"), "selection: the row shows the sizes to order where the size would be", await page.textContent(row("ZZ0001") + " .sel-specs"));
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; window.__sheet = document.querySelector("#print").textContent; }; });
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet");
    await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 1);
    const sheet = await page.evaluate(() => window.__sheet);
    ok(sheet.includes("8 000 000 UZS") && sheet.includes("Price on request"), "selection: the printed sheet carries the order price and Price on request", sheet);
    ok(await page.evaluate(() => [...document.querySelectorAll("#print .ps-item")].filter((n) => n.querySelector(".ps-order")).length) === 2
       && (await page.evaluate(() => document.querySelector("#print .ps-item .ps-order").textContent)) === "To order", "selection: the sheet marks each design to order To order next to its reference");
    ok(sheet.includes("Sizes to order 50-60"), "selection: the sheet gives the sizes to order", sheet);
    ok(sheet.includes("Items marked To order are made to order and are not in the boutique.") && sheet.includes("Pieces are single items"), "selection: the sheet footer says what To order means, besides the single-items line", sheet);
    await page.click(".sel-sheet header .btn");
    await setLangUI(page, "ru"); await settle(page);
    await page.click(".sel-actions .btn:has-text('PDF')"); await page.waitForSelector(".sel-sheet");
    await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 2);
    const sheetRu = await page.evaluate(() => window.__sheet);
    ok(sheetRu.includes("Под заказ") && sheetRu.includes("Размеры под заказ 50-60") && sheetRu.includes("Изделия с пометкой «Под заказ» изготавливаются под заказ, их нет в бутике."), "selection: the sheet's To order lines in Russian", sheetRu);
    await page.click(".sel-sheet header .btn");
    await setLangUI(page, "en"); await settle(page);
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet");
    // a design with no colour chosen opens on its marked colour
    await page.click(".sel-sheet header .btn");
    await page.evaluate(() => localStorage.setItem("cat_cart", JSON.stringify([{ m: "ZZ0004", v: null }])));
    await page.reload(); await page.waitForSelector(".sel-row .nm"); await settle(page);
    ok((await page.textContent(".sel-row .stock.order")) === "To order" && (await page.textContent(".sel-row .price")).includes("12 000 000"), "selection: with no colour chosen, the marked colour is used", await page.textContent(".sel-row"));
    ok(errors.length === 0, "selection to order: no script errors", errors);
    await ctx.close();
  }

  // a selection that comes by link, and a piece that is gone
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const a = MODELS.find((m) => m.in_stock), b2 = MODELS.filter((m) => m.in_stock)[3];
    await page.evaluate((id) => localStorage.setItem("cat_cart", JSON.stringify([{ m: id, v: null }])), b2.model_id);
    await page.goto(PAGE + "#/selection?p=" + encodeURIComponent(a.model_id) + "&p=NOPE-1"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    ok((await page.textContent("h1.page")) === "A colleague's selection" && await count(page, ".sel-row") === 2, "a link opens the colleague's list");
    ok(await count(page, ".sel-row.gone") === 1 && await count(page, ".sel-remove") === 0, "a piece no longer in the catalogue is named as such, and the list is not edited here");
    ok(JSON.parse(await page.evaluate(() => localStorage.getItem("cat_cart"))).length === 1, "opening a link leaves my own selection alone");
    await page.click(".sel-actions .btn:has-text('Keep as my selection')"); await settle(page);
    ok((await page.textContent("h1.page")) === "Your selection" && JSON.parse(await page.evaluate(() => localStorage.getItem("cat_cart")))[0].m === a.model_id, "it can be kept as my own");
    await page.click(".sel-actions .linkbtn"); await settle(page);
    ok(await count(page, ".sel-empty") === 1 && await page.evaluate(() => localStorage.getItem("cat_cart")) === null, "clearing empties it on the device too");
    ok(errors.length === 0, "shared selection: no script errors", errors);
    await ctx.close();
  }
  // Codex on #39: a sheet left open at a lock, a failed model page, a request that fails for a moment
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.in_stock && m.retail_category === "ring"), other = MODELS.find((m) => m.in_stock && m.retail_category !== "ring");
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), [{ m: ring.model_id, v: null }, { m: other.model_id, v: null }]);
    // a model page that failed leaves S.model without data; the selection must not lean on it
    await page.goto(PAGE + "#/model/NOPE-9"); await page.reload(); await page.waitForSelector(".empty");
    await page.evaluate(() => { location.hash = "#/selection"; }); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, ".sel-row .nm") === 2 && errors.length === 0, "the selection renders after a model page failed to load", errors);
    ok((await page.textContent(".sel-row >> nth=0")).includes("Size"), "a ring's size comes from the line's own model");
    // a sheet made, then the lock: nothing is left to print from the gate
    await page.evaluate(() => { window.print = () => {}; });
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.fill("#sheet-who", "A client"); await page.click("#sheet-print");
    ok((await page.evaluate(() => document.querySelector("#print").textContent)).includes("A client"), "the sheet is built while its panel is open");
    await page.evaluate(() => lockDown());
    ok(await gated(page) && await page.evaluate(() => document.querySelector("#print").innerHTML) === "", "locking empties the sheet");
    await ctx.close();
  }
  {
    let failing = true;
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const a = MODELS.find((m) => m.in_stock);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), [{ m: a.model_id, v: null }]);
    await page.route(API, async (route) => {
      const body = JSON.parse(route.request().postData() || "{}");
      if (body.action === "model" && failing) return route.fulfill({ status: 500, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "Something went wrong on the server." }) });
      return route.fallback();
    });
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row.gone");
    ok(await count(page, ".sel-again") === 1, "a piece that failed to load offers 'Try again'");
    failing = false;
    await page.click(".sel-again"); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, ".sel-row.gone") === 0, "trying again loads it once the server answers");
    failing = true;
    await page.evaluate(() => { S.cartData = {}; render(); }); await page.waitForSelector(".sel-row.gone");
    failing = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online"))); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, ".sel-row.gone") === 0, "coming back online loads it without a tap");
    await page.goto(PAGE + "#/selection?p=NOPE-1"); await page.reload(); await page.waitForSelector(".sel-row.gone");
    ok(await count(page, ".sel-again") === 0, "a piece that is gone from the catalogue offers no retry");
    await ctx.close();
  }
  // ------------------------------------------- a discount per piece, typed on the selection
  {
    const { ctx, page, errors } = await open(browser);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await unlock(page);
    const three = MODELS.filter((m) => m.in_stock && (!m.colours || m.colours.length === 1)).slice(0, 3);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), three.map((m) => ({ m: m.model_id, v: null })));
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    const digits = (t) => Number(String(t).replace(/[^0-9]/g, ""));
    const P = three.map((m) => m.price_min_uzs), gross = P[0] + P[1] + P[2];
    ok(await count(page, "#sel-list .sel-disc input") === 3 && await count(page, "#sel-disc-all") === 1, "every piece has a discount box, and there is one for all pieces");
    ok(digits(await page.textContent("#sel-sum")) === gross && await count(page, "#sel-off") === 0, "with no discount the total is the list total and no discount line shows");
    // one piece: typed with a comma, the cursor stays in the box
    await page.click("#sel-list .sel-row >> nth=1 >> .sel-disc input"); await page.keyboard.type("7,5");
    ok(await page.evaluate(() => document.activeElement && document.activeElement.closest(".sel-disc") !== null && document.activeElement.value === "7,5"), "typing a discount keeps the cursor in the box");
    const off1 = Math.round(P[1] * 0.075);
    ok(digits(await page.textContent("#sel-list .sel-row >> nth=1 >> .sel-price .price")) === P[1] - off1 && digits(await page.textContent("#sel-list .sel-row >> nth=1 >> .sel-price s")) === P[1]
      && (await page.textContent("#sel-list .sel-row >> nth=1 >> .pct")) === "−7.5%", "the line shows the list price struck through, the percentage and the price after it");
    ok(await count(page, "#sel-list .sel-row >> nth=0 >> .sel-price s") === 0, "the other lines are untouched");
    ok(digits(await page.textContent("#sel-gross")) === gross && digits(await page.textContent("#sel-off")) === off1 && digits(await page.textContent("#sel-sum")) === gross - off1,
      "the totals show the list total, the discount and what is left");
    // the message and the sheet carry it
    await page.click(".sel-actions .btn:has-text('Copy as a message')"); await settle(page);
    const msg = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (msg !== null) ok(msg.includes("− 7.5% = ") && msg.includes("With the discount") && msg.includes("Prices and the discount are indicative only"), "the message carries the discount and says the prices are indicative", msg);
    await page.evaluate(() => { window.__n = 0; window.print = () => { window.__n++; }; });
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet"); await page.click("#sheet-print"); await page.waitForFunction(() => window.__n === 1);
    ok(digits(await page.textContent("#print .ps-item >> nth=1 >> .ps-price")) === P[1] - off1 && (await page.textContent("#print .ps-item >> nth=1 >> .ps-was")).includes("−7.5%")
      && await count(page, "#print .ps-item >> nth=0 >> .ps-was") === 0, "on the sheet the discounted line shows both prices, the others one");
    ok(digits(await page.textContent("#print .ps-total.before b")) === gross && digits(await page.textContent("#print .ps-off")) === off1 && digits(await page.textContent("#print .ps-net b")) === gross - off1
      && (await page.evaluate(() => document.querySelector("#print").textContent)).includes("Prices and the discount are indicative only"), "the sheet totals the discount and says prices and discount are indicative");
    await page.click(".sel-sheet header .btn");
    // all pieces at once
    await page.fill("#sel-disc-all", "10");
    const offAll = P.reduce((a, x) => a + Math.round(x * 0.10), 0);
    ok((await page.$$eval("#sel-list .sel-disc input", (xs) => xs.map((x) => x.value))).every((v) => v === "10") && digits(await page.textContent("#sel-off")) === offAll && digits(await page.textContent("#sel-sum")) === gross - offAll,
      "the box for all pieces sets every line and the totals follow");
    for (const bad of ["abc", "0", "100", "-5"]) {
      await page.fill("#sel-list .sel-row >> nth=0 >> .sel-disc input", bad);
      ok(await count(page, "#sel-list .sel-row >> nth=0 >> .sel-price s") === 0, "a discount of '" + bad + "' is no discount");
    }
    // not the client's to see or to change; not kept
    await page.click(".sel-actions .btn:has-text('Show to a client')"); await settle(page);
    ok(await count(page, ".sel-disc") === 0 && await count(page, "#sel-list .sel-price s") === 2 && await count(page, "#sel-off") === 1, "client view hides the boxes and keeps the discounted prices");
    await page.click(".client-band .btn");
    await page.click("header.kit-head [data-part=switches] [aria-label='Hide amounts']"); await settle(page);
    ok(await count(page, ".sel-disc") === 0 && (await page.textContent("#sel-sum")) === "•••" && await count(page, "#sel-off") === 0, "with the eye closed there are no boxes and no figures");
    await page.click("header.kit-head [data-part=switches] [aria-label='Show amounts']"); await settle(page);
    ok(!(await page.evaluate(() => JSON.stringify(localStorage))).match(/disc/i), "discounts are not kept on the device");
    await page.click("#sel-list .sel-row >> nth=1 >> .sel-remove"); await settle(page);
    ok(await count(page, "#sel-list .sel-price s") === 1, "taking a piece out takes its discount with it");
    await page.click("header.kit-head [data-part=lock]"); await unlock(page); await page.goto(PAGE + "#/selection"); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, "#sel-list .sel-price s") === 0 && await count(page, "#sel-off") === 0, "a lock clears the discounts; the pieces stay");
    ok(errors.length === 0, "discounts: no script errors", errors);
    await ctx.close();
  }
  // Codex on #41: a linked list's discounts are its own; a piece taken out by any button loses its discount
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const two = MODELS.filter((m) => m.in_stock && (!m.colours || m.colours.length === 1)).slice(0, 2);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), two.map((m) => ({ m: m.model_id, v: null })));
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    await page.fill("#sel-list .sel-row >> nth=0 >> .sel-disc input", "10");
    // the same piece arrives by link
    await page.evaluate((id) => { location.hash = "#/selection?p=" + encodeURIComponent(id); }, two[0].model_id); await page.waitForSelector("h1.page:has-text('colleague')"); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, "#sel-list .sel-price s") === 0 && (await page.inputValue("#sel-list .sel-disc input")) === "", "a linked list does not inherit my discount on the same piece");
    await page.fill("#sel-list .sel-disc input", "25");
    await page.evaluate(() => { location.hash = "#/selection"; }); await page.waitForSelector("h1.page:has-text('Your')");
    ok((await page.inputValue("#sel-list .sel-row >> nth=0 >> .sel-disc input")) === "10", "a discount typed on the linked list leaves mine as it was");
    ok(JSON.parse(await page.evaluate(() => localStorage.getItem("cat_cart"))).every((x) => Object.keys(x).join() === "m,v"), "the device still keeps references only");
    // taken out on a card, put back: at list price
    await page.evaluate(() => { location.hash = "#/list?avail=boutique"; }); await page.waitForSelector(".cards .card");
    const wrap = `.cards .card-wrap:has(a.card[href="#/model/${encodeURIComponent(two[0].model_id)}"])`;
    await page.click(wrap + " .pick"); await page.click(wrap + " .pick");
    await page.evaluate(() => { location.hash = "#/selection"; }); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, ".sel-row") === 2 && await count(page, "#sel-list .sel-price s") === 0, "a piece taken out on its card and put back comes in at list price");
    // taken out on its model page, put back
    await page.fill("#sel-list .sel-row >> nth=0 >> .sel-disc input", "15");
    await page.evaluate((m) => { S.cart = []; S.cartDisc = {}; cartSave(); location.hash = "#/model/" + encodeURIComponent(m); }, two[1].model_id);
    await page.waitForSelector(".mp-actions .pick-page");
    await page.click(".mp-actions .pick-page"); await page.waitForSelector(".mp-actions .pick-page.on");
    await page.evaluate(() => { S.cartDisc[discKey(S.cart[0])] = 15; });
    await page.click(".mp-actions .pick-page"); await page.click(".mp-actions .pick-page"); await page.waitForSelector(".mp-actions .pick-page.on");
    ok(await page.evaluate(() => Object.keys(S.cartDisc).length) === 0 && await page.evaluate(() => S.cart.length) === 1, "the same on a model page: out and back in, no discount comes back");
    ok(errors.length === 0, "discount scope: no script errors", errors);
    await ctx.close();
  }
  // the discount boxes on a phone
  {
    const { ctx, page } = await open(browser, { viewport: { width: 390, height: 780 }, touch: true, mobile: true });
    await unlock(page);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), MODELS.filter((m) => m.in_stock).slice(0, 2).map((m) => ({ m: m.model_id, v: null })));
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    await page.fill("#sel-disc-all", "12.5");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "phone: the selection with discounts does not scroll sideways");
    const small = await page.$$eval(".sel-disc input", (xs) => xs.filter((x) => x.getBoundingClientRect().height < 44).length);
    ok(small === 0, "phone: the discount boxes are 44 px tall");
    await ctx.close();
  }

  // the sheet waits for its pictures: the print window takes the page as it is at that instant
  {
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    const { ctx, page, errors } = await open(browser);
    const withPhoto = MODELS.filter((m) => m.in_stock && m.image_key).slice(0, 2), bare = MODELS.find((m) => m.in_stock && !m.image_key);
    let n = 0;
    await page.route("**/catalogue-photos/**", async (route) => {
      if (route.request().url().includes(encodeURIComponent(withPhoto[1].model_id) + "/")) return route.fulfill({ status: 404, body: "" });   // one photo is missing
      n++; await new Promise((r) => setTimeout(r, 700));                                                                                       // the other is slow
      return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    });
    await unlock(page);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), [withPhoto[0], withPhoto[1], bare].map((m) => ({ m: m.model_id, v: null })));
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    await page.evaluate(() => { window.print = () => { window.__at = [...document.querySelectorAll("#print img")].map((i) => ({ cls: i.className, done: i.complete, w: i.naturalWidth })); }; });
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet");
    await page.click("#sheet-print");
    ok((await page.textContent("#sheet-print")).includes("Preparing") && await page.evaluate(() => window.__at === undefined), "the sheet does not print before its pictures are in");
    ok(await page.$$eval(".sel-sheet input", (xs) => xs.length === 2 && xs.every((x) => x.disabled)), "while the sheet is prepared its options cannot be changed");
    await page.waitForFunction(() => window.__at);
    const at = await page.evaluate(() => window.__at);
    ok(at.length >= 4 && at.every((i) => i.done && i.w > 0), "at the moment of printing every picture on the sheet is loaded: the mark, the photos, the logos", at);
    // brand logos on the sheet are sized by shape, not all to one height
    const boxes = await page.evaluate(() => ({ wide: logoBox(700 / 68), mid: logoBox(700 / 235), square: logoBox(271 / 240), bad: logoBox(NaN) }));
    ok(boxes.wide.h === 9 && boxes.wide.w < 96 && Math.abs(boxes.mid.h - 16) < 0.2 && Math.abs(boxes.mid.w - 47.8) < 0.3 && boxes.square.h === 20 && boxes.square.w < 24 && boxes.bad.h === 16,
      "a long one-line logo is printed lower and a stacked one taller, about the same area each", boxes);
    const sized = await page.evaluate(async () => {
      const host = document.querySelector("#print"), row = document.createElement("div");
      row.className = "ps-logos";
      for (const b of ["Bulgari", "Dinh Van", "Cyrus"]) { const i = document.createElement("img"); i.src = brandLogo(b); row.append(i); }
      host.append(row);
      await sheetPictures();
      const out = [...row.querySelectorAll("img")].map((i) => ({ h: parseFloat(i.style.height), w: parseFloat(i.style.width), r: i.naturalWidth / i.naturalHeight }));
      row.remove();
      return out;
    });
    ok(sized.length === 3 && sized.every((i) => i.r > 0 && Math.abs(i.w / i.h - i.r) < 0.15 && i.w <= 96 && i.h >= 9 && i.h <= 20) && sized[0].h < sized[1].h && sized[1].h < sized[2].h,
      "each brand logo on the sheet gets its own size once it has loaded: Bulgari lowest, Cyrus tallest", sized);
    ok(!/null|undefined/.test(await page.evaluate(() => document.querySelector("#print").textContent)), "the sheet has no stray null or undefined in its text");
    ok(at.filter((i) => i.cls === "mono").length === 2, "a piece with no photo, and one whose photo will not load, show the monogram", at);
    ok(n > 0 && errors.length === 0, "the slow photo was waited for, without script errors", { n, errors });
    ok(await page.$$eval(".sel-sheet input", (xs) => xs.every((x) => !x.disabled)), "once it has gone to print the options open again");
    await ctx.close();
  }
  // ------------------------------------------------ the selection as a PDF file
  // The sheet leaves as a real PDF: shared where the device can share a file, saved to the downloads elsewhere.
  {
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    const PHOTOS = "https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/";
    const stock = MODELS.filter((m) => m.in_stock);
    const withPhoto = stock.find((m) => m.image_key), bare = stock.find((m) => !m.image_key && m.model_id !== withPhoto.model_id);
    const two = (n) => String(n).padStart(2, "0"), now = new Date();
    const day = two(now.getDate()) + "." + two(now.getMonth() + 1) + "." + now.getFullYear();
    // what a test reads of the file on hand: its bytes (as text, a character a byte) and what the panel keeps beside it
    const pdfNow = (page) => page.evaluate(async () => {
      const o = S.selSheet, b = new Uint8Array(await o.file.arrayBuffer());
      let s = "";
      for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      return { bytes: s, name: o.file.name, type: o.file.type, isFile: o.file instanceof File, text: o.pdfText, pages: o.pdfPages, photos: o.pdfPhotos };
    });
    const ready = (page, label) => page.waitForFunction((l) => { const b = document.querySelector("#sheet-go"); return b && !b.disabled && b.textContent === l && S.selSheet && S.selSheet.file; }, label, { timeout: 20000 });
    const wellMade = (f) => {
      const at = Number((f.bytes.match(/startxref\n(\d+)\n%%EOF\n$/) || [])[1]);
      const table = f.bytes.slice(at).match(/^xref\n0 (\d+)\n((?:\d{10} \d{5} [fn] \n)+)trailer\n<< \/Size (\d+) \/Root 1 0 R \/Info 3 0 R >>\n/);
      const rows = table ? table[2].match(/.{18}\n/g) : [];
      // every row of the table points at the object it names
      const points = rows.slice(1).every((r, i) => f.bytes.startsWith((i + 1) + " 0 obj\n", Number(r.slice(0, 10))));
      return { head: f.bytes.startsWith("%PDF-1.4\n"), end: f.bytes.endsWith("%%EOF\n"), xref: f.bytes.startsWith("xref\n", at), table: !!table && Number(table[1]) === rows.length && table[1] === table[3], points,
        pages: (f.bytes.match(/\/Type \/Page(?!s)/g) || []).length, images: (f.bytes.match(/\/Filter \/DCTDecode/g) || []).length, count: Number((f.bytes.match(/\/Type \/Pages \/Count (\d+)/) || [])[1]),
        a4: f.bytes.includes("/MediaBox [0 0 595 842]"), info: f.bytes.includes("/Title (Delardi selection)") && f.bytes.includes("/Producer (Delardi Catalogue)"), jpeg: f.bytes.includes("stream\n\xFF\xD8\xFF") };
    };
    const good = (w, n) => w.head && w.end && w.xref && w.table && w.points && w.a4 && w.info && w.jpeg && w.pages === n && w.images === n && w.count === n;
    const openSel = async (page, models) => {
      await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), models.map((m) => ({ m: m.model_id, v: null })));
      await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    };
    const openPanel = async (page) => { await page.click(".sel-actions .btn.primary"); await page.waitForSelector(".sel-sheet"); };

    // ---- a device that cannot share a file (a desk computer): the PDF is saved
    {
      const { ctx, page, errors } = await open(browser, { init: () => { delete Navigator.prototype.share; delete Navigator.prototype.canShare; } });
      const asked = [];
      page.on("request", (r) => asked.push(r.url()));
      let slow = 0;
      await page.route("**/catalogue-photos/**", async (route) => {
        if (route.request().resourceType() === "fetch") slow++;            // the PDF's own asking; the selection page shows the same photo as a picture
        await new Promise((r) => setTimeout(r, 600));                      // the photo takes its time: the button has to wait for it
        return route.fulfill({ status: 200, contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" }, body: PNG });
      });
      await unlock(page);
      await openSel(page, [withPhoto]);
      await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
      asked.length = 0;
      await openPanel(page);
      ok(await page.isDisabled("#sheet-go") && (await page.textContent("#sheet-go")) === "Preparing…" && await page.evaluate(() => S.selSheet.file === null), "pdf: while the file is made the main button waits, disabled");
      ok((await page.textContent("#sheet-hint")) === "The PDF is saved to your downloads.", "pdf: without sharing the panel says the PDF goes to the downloads", await page.textContent("#sheet-hint"));
      await ready(page, "Save PDF");
      const f1 = await pdfNow(page), w1 = wellMade(f1);
      ok(good(w1, 1), "pdf: one piece makes a well-formed one-page PDF 1.4 (header, %%EOF, startxref at the xref table, every object where the table says, one JPEG a page, A4)", w1);
      ok(f1.isFile && f1.type === "application/pdf" && f1.name === "Delardi_Selection_" + day + ".pdf", "pdf: with no name typed the file is Delardi_Selection_<day>.pdf", f1.name);
      ok(f1.photos === 1 && slow > 0, "pdf: the piece's photo is fetched and drawn", { photos: f1.photos, slow });
      ok(f1.text.includes(withPhoto.brand.toUpperCase()) && f1.text.includes("Ref. " + withPhoto.article) && f1.text.some((t) => t.includes("UZS")) && f1.text.includes("Prepared for: Delardi client")
        && f1.text.includes("Prepared by Tester") && f1.text.includes("A selection for you") && f1.text.includes("Bukhara 26, Tashkent") && f1.text.includes("Prices are indicative only and are confirmed at the boutique."),
        "pdf: it says what the printed sheet says: the boutique, the title, who it is for, the piece, its price, who prepared it", f1.text);
      ok(!f1.text.some((t) => /null|undefined/.test(t)) && !f1.text.some((t) => t.includes("Total")), "pdf: no stray null or undefined, and no total for a single piece", f1.text);
      // the tap saves it
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#sheet-go")]);
      ok(dl.suggestedFilename() === f1.name && dl.url().startsWith("blob:"), "pdf: Save PDF puts the file in the downloads under its name", dl.suggestedFilename());
      const saved = require("fs").readFileSync(await dl.path());
      ok(saved.length === f1.bytes.length && saved.subarray(0, 8).toString("latin1") === "%PDF-1.4", "pdf: the saved file is the one that was prepared", saved.length);
      // a name typed: the file on hand is out of date at once, a new one follows
      await page.evaluate(() => { window.__f1 = S.selSheet.file; });
      const heldBack = await page.evaluate(() => { const i = document.querySelector("#sheet-who"); i.value = "Zz Test Client One"; i.dispatchEvent(new Event("input", { bubbles: true })); const b = document.querySelector("#sheet-go"); return b.disabled && b.textContent === "Preparing…" && S.selSheet.file === null; });
      ok(heldBack, "pdf: typing a name disables the button until the new file is ready");
      await ready(page, "Save PDF");
      const f2 = await pdfNow(page);
      ok(await page.evaluate(() => S.selSheet.file !== window.__f1) && f2.name === "Delardi_Selection_Zz_Test_Client_One_" + day + ".pdf" && f2.text.includes("Prepared for: Zz Test Client One") && f2.bytes !== f1.bytes,
        "pdf: the new file carries the name, in the sheet and in its own name", f2.name);
      ok(slow === 1, "pdf: the photo is not fetched again for the second file", slow);
      // prices off
      const heldBack2 = await page.evaluate(() => { document.querySelector("#sheet-prices").click(); const b = document.querySelector("#sheet-go"); return b.disabled && S.selSheet.file === null; });
      await ready(page, "Save PDF");
      const f3 = await pdfNow(page);
      ok(heldBack2 && !f3.text.some((t) => /UZS|indicative/.test(t)) && f3.bytes !== f2.bytes && good(wellMade(f3), 1), "pdf: Show prices off makes a new file without a price in it", f3.text);
      // two quick changes: only the last one counts
      await page.evaluate(() => { document.querySelector("#sheet-prices").click(); const i = document.querySelector("#sheet-who"); i.value = "Зз Тест Клиент"; i.dispatchEvent(new Event("input", { bubbles: true })); });
      await ready(page, "Save PDF");
      const f4 = await pdfNow(page);
      ok(f4.name === "Delardi_Selection_Зз_Тест_Клиент_" + day + ".pdf" && f4.text.includes("Prepared for: Зз Тест Клиент") && f4.text.some((t) => t.includes("UZS")), "pdf: after two quick changes the file is of the last state; a Cyrillic name is kept", f4.name);
      const names = await page.evaluate(() => [sheetFileName("  Zz  Test/Client: №1?  "), sheetFileName("Zz-Test_" + "x".repeat(60)), sheetFileName("  "), sheetFileName("../..\\")]);
      ok(names[0] === "Delardi_Selection_Zz_TestClient_1_" + day + ".pdf" && names[1] === "Delardi_Selection_Zz-Test_" + "x".repeat(32) + "_" + day + ".pdf" && names[2] === "Delardi_Selection_" + day + ".pdf" && names[3] === names[2],
        "pdf: the name in the file's name is made safe: letters, digits, - and _ only, spaces as _, 40 characters at most", names);
      // printing stays on a desk computer
      ok(await count(page, "#sheet-print") === 1 && (await page.textContent("#sheet-print")) === "Print", "pdf: a desk computer keeps a Print button");
      await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 1);
      ok(await page.evaluate(() => document.querySelector("#print").textContent.includes("Зз Тест Клиент")), "pdf: Print still builds the sheet and opens the print window");
      // nothing was asked of anyone but the page, its API and the catalogue's photo storage
      const odd = asked.filter((u) => !u.startsWith(PAGE) && u !== API && !u.startsWith(PHOTOS) && !u.startsWith("data:") && !u.startsWith("blob:"));
      ok(odd.length === 0 && asked.some((u) => u.startsWith(PHOTOS)), "pdf: making the file asks nothing of any other address", odd);
      // closing while a file is being made: it is dropped, nothing comes back to a closed panel
      const left = await page.evaluate(async () => {
        const o = S.selSheet; document.querySelector("#sheet-prices").click(); const job = o.job;
        closeSheetOptions();
        await new Promise((r) => setTimeout(r, 700));
        return { stopped: job.signal.aborted, file: o.file, urls: o.urls.length, pics: o.pics.size, panel: !!document.querySelector(".sel-sheet"), state: S.selSheet };
      });
      ok(left.stopped && left.file === null && left.urls === 0 && left.pics === 0 && !left.panel && left.state === null, "pdf: closing the panel stops the making and gives back what it held", left);
      // a canvas that refuses to be read (a foreign picture got onto it): the page is drawn again without photos, and the file is still made
      await page.evaluate(() => { const real = HTMLCanvasElement.prototype.toBlob; window.__refused = 0; HTMLCanvasElement.prototype.toBlob = function (...a) { if (!window.__refused) { window.__refused++; throw new DOMException("tainted", "SecurityError"); } return real.apply(this, a); }; });
      await openPanel(page); await ready(page, "Save PDF");
      ok(await page.evaluate(() => window.__refused) === 1 && good(wellMade(await pdfNow(page)), 1), "pdf: a page that cannot be read off its canvas is drawn again plainly rather than leaving no file");
      await page.click(".sel-sheet header .btn");
      // a full selection runs over several pages
      await openSel(page, stock.slice(0, 24));
      await openPanel(page); await ready(page, "Save PDF");
      const big = await pdfNow(page), wb = wellMade(big);
      ok(await count(page, ".sel-row") === 24 && big.pages > 1 && good(wb, big.pages), "pdf: 24 pieces run over several pages, each page one JPEG", wb);
      ok(big.text.includes("24") && big.text.includes("1 / " + big.pages) && big.text.includes(big.pages + " / " + big.pages) && big.text.some((t) => t.startsWith("Total")), "pdf: every piece is numbered, the pages too, and the total is there", big.text.slice(-12));
      await page.click(".sel-sheet header .btn");
      // Russian
      await setLangUI(page, "ru"); await settle(page);
      await openPanel(page);
      ok((await page.textContent("#sheet-hint")) === "PDF сохранится в загрузках." && (await page.textContent("#sheet-print")) === "Печать", "pdf: the hint and Print in Russian", await page.textContent("#sheet-hint"));
      await ready(page, "Сохранить PDF");
      const ru = await pdfNow(page);
      ok(ru.text.includes("Подборка для вас") && ru.text.includes("Для кого: Клиент Delardi") && ru.text.some((t) => t.includes("сум")) && !ru.text.some((t) => /UZS|Prepared|Total/.test(t)), "pdf: the Russian sheet is in Russian", ru.text.slice(0, 8));
      ok(errors.length === 0, "pdf: no script errors on the way", errors);
      await ctx.close();
    }

    // ---- a device that can share a file (the boutique's iPads): the PDF goes to the share sheet, straight from the tap
    {
      const shareStub = () => {
        window.__shares = []; window.__shareFail = null;
        Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: (d) => !!(d && d.files && d.files.length && d.files.every((f) => f.type === "application/pdf")) });
        Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: (d) => {
          window.__shares.push({ n: d.files.length, type: d.files[0].type, name: d.files[0].name, size: d.files[0].size, isFile: d.files[0] instanceof File, title: d.title, same: d.files[0] === S.selSheet.file });
          return window.__shareFail ? Promise.reject(new DOMException("no", window.__shareFail)) : Promise.resolve();
        } });
      };
      const { ctx, page, errors } = await open(browser, { viewport: { width: 820, height: 1180 }, touch: true, mobile: true, init: shareStub });
      const downloads = [];
      page.on("download", (d) => downloads.push(d.suggestedFilename()));
      await page.route("**/catalogue-photos/**", (route) => route.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));   // no photo comes: the monogram stands in
      await unlock(page);
      await openSel(page, [withPhoto, bare]);
      await openPanel(page);
      ok((await page.textContent("#sheet-hint")) === "The PDF can be sent straight to Telegram or saved to Files.", "share: the panel says the PDF can go straight to Telegram or Files", await page.textContent("#sheet-hint"));
      ok(await page.evaluate(() => !matchMedia("(hover: hover) and (pointer: fine)").matches) && await count(page, "#sheet-print") === 0 && await count(page, ".sel-sheet footer .btn") === 2, "share: a touch device has no Print button");
      await ready(page, "Share PDF");
      const f = await pdfNow(page);
      ok(f.photos === 0 && good(wellMade(f), 1) && f.text.some((t) => t.startsWith("Total")), "share: with no photo to be had the file is still made, with monograms", { photos: f.photos });
      await page.click("#sheet-go"); await settle(page);
      let shares = await page.evaluate(() => window.__shares);
      ok(shares.length === 1 && shares[0].n === 1 && shares[0].type === "application/pdf" && shares[0].isFile && shares[0].same && shares[0].size === f.bytes.length && shares[0].name === "Delardi_Selection_" + day + ".pdf" && /Delardi/.test(shares[0].title),
        "share: the tap shares once, one PDF file, the one prepared, under its name", shares);
      ok(downloads.length === 0 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show"))), "share: a share that went through saves nothing and says nothing", downloads);
      // a name in Cyrillic
      await page.fill("#sheet-who", "Зз Тестовый Клиент");
      ok(await page.isDisabled("#sheet-go"), "share: a typed name disables the button until the new file is ready");
      await page.click("#sheet-go", { force: true }).catch(() => {});
      ok((await page.evaluate(() => window.__shares.length)) === 1, "share: nothing is shared while the file is being made");
      await ready(page, "Share PDF");
      await page.click("#sheet-go"); await settle(page);
      shares = await page.evaluate(() => window.__shares);
      ok(shares.length === 2 && shares[1].name === "Delardi_Selection_Зз_Тестовый_Клиент_" + day + ".pdf" && shares[1].same, "share: the shared file carries the Cyrillic name", shares[1]);
      // the share is asked for within the tap itself (Safari opens the share sheet only then), and a second tap while
      // the first share is still open asks for nothing more
      {
        const r = await page.evaluate(() => {
          const before = window.__shares.length, real = navigator.share;
          let open; const held = new Promise((done) => { open = done; });
          Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: (d) => { window.__shares.push({ n: 1 }); return held; } });
          const btn = document.querySelector("#sheet-go");
          btn.click(); const inTap = window.__shares.length - before;
          btn.click(); const twice = window.__shares.length - before;
          open();
          return held.then(() => new Promise((done) => setTimeout(done, 0))).then(() => {
            Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: real });
            return { inTap, twice };
          });
        });
        ok(r.inTap === 1, "share: navigator.share is called inside the tap, with nothing awaited before it", r);
        ok(r.twice === 1, "share: a second tap while the share sheet is open shares nothing more", r);
        await page.evaluate(() => { window.__shares.pop(); });
      }
      // a share the browser refuses because one is already open is not an error either
      await page.evaluate(() => { window.__shareFail = "InvalidStateError"; });
      await page.click("#sheet-go"); await page.waitForTimeout(400);
      ok(downloads.length === 0 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show"))), "share: a share refused as already open saves nothing and says nothing");
      await page.evaluate(() => { window.__shares.pop(); });
      ok((await page.getAttribute("#sheet-go", "aria-busy")) === "false", "share: the ready button is not marked busy");
      // the person closes the share sheet: not an error
      await page.evaluate(() => { window.__shareFail = "AbortError"; });
      await page.click("#sheet-go"); await page.waitForTimeout(400);
      ok((await page.evaluate(() => window.__shares.length)) === 3 && downloads.length === 0 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show")))
        && (await page.textContent("#sheet-go")) === "Share PDF" && !(await page.isDisabled("#sheet-go")), "share: closing the share sheet shows no error and saves nothing; the button stays ready");
      // sharing refused for another reason: the file is saved instead, and the page says so
      // (a Latin name here: what the test browser calls a saved file with Cyrillic letters depends on the machine's locale)
      await page.fill("#sheet-who", "Zz Test Client One"); await ready(page, "Share PDF");
      await page.evaluate(() => { window.__shareFail = "NotAllowedError"; });
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#sheet-go")]);
      ok(dl.suggestedFilename() === "Delardi_Selection_Zz_Test_Client_One_" + day + ".pdf" && (await page.textContent("#toast")).includes("Sharing did not work"), "share: when sharing fails the PDF is saved instead, with a word about it", dl.suggestedFilename());
      // locking with the panel open drops the file
      const held = await page.evaluate(() => { const o = S.selSheet; lockDown(); return { file: o.file, pics: o.pics.size, state: S.selSheet }; });
      ok(held.file === null && held.pics === 0 && held.state === null, "share: locking lets go of the prepared file", held);
      ok(errors.length === 0, "share: no script errors on the way", errors);
      await ctx.close();
    }
    // Russian labels where sharing is on hand
    {
      const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 780 }, touch: true, mobile: true, init: () => {
        Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: () => true });
        Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: () => Promise.resolve() });
      } });
      await page.route("**/catalogue-photos/**", (route) => route.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }));
      await unlock(page);
      await openSel(page, [bare]);
      await setLangUI(page, "ru"); await settle(page);
      await openPanel(page);
      ok((await page.textContent("#sheet-go")) === "Готовим…" || (await page.textContent("#sheet-go")) === "Поделиться PDF", "share, Russian: the button waits or offers to share", await page.textContent("#sheet-go"));
      await ready(page, "Поделиться PDF");
      ok((await page.textContent("#sheet-hint")) === "PDF можно сразу отправить в Telegram или сохранить в „Файлы“.", "share, Russian: the hint", await page.textContent("#sheet-hint"));
      const fit = await page.evaluate(() => { const p = document.querySelector(".sel-sheet").getBoundingClientRect(); return [...document.querySelectorAll(".sel-sheet footer .btn")].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.left >= p.left && r.right <= p.right + 0.5 && b.scrollWidth <= b.clientWidth + 1; }) && document.documentElement.scrollWidth <= innerWidth; });
      ok(fit, "share, phone: the panel's buttons are 44 px tall and fit, in Russian");
      ok(errors.length === 0, "share, Russian: no script errors", errors);
      await ctx.close();
    }
  }
  // the selection: Remove and Clear happen at once, with the kit's undo bar (ui/undo.js) in place of the toasts
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list?brand=Aurelle&avail=boutique"); await page.waitForSelector(".cards .card");
    const onList = await page.$$eval(".cards a.card", (as) => as.slice(0, 2).map((a) => decodeURIComponent(a.getAttribute("href").split("/").pop().split("?")[0])));
    const [E, F] = onList;
    const P = MODELS.filter((m) => m.in_stock && m.price_min_uzs != null && m.brand !== "Aurelle").map((m) => m.model_id);
    const [A, B, C, D] = P;
    const seed = async (ids) => {
      await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), ids.map((m) => ({ m, v: null })));
      await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
      await page.waitForFunction(() => !document.querySelector(".sel-row .skel"));
    };
    const cart = () => page.evaluate(() => S.cart.map((x) => x.m).join());
    const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("cat_cart") || "[]").map((x) => x.m).join());
    const discs = () => page.evaluate(() => JSON.stringify(Object.keys(S.cartDisc).sort().map((k) => [k, S.cartDisc[k]])));
    const rows = () => page.$$eval("#sel-list .sel-row .ref", (ns) => ns.map((n) => n.textContent.replace(/^\S+\s+/, "")).join());
    // the bar as it stands, once its text has come (the kit fills the live region a moment after it shows)
    const bar = async () => {
      await page.waitForFunction(() => { const t = document.querySelector(".kit-undo .kit-undo-text"); return !t || t.textContent !== ""; }, null, { timeout: 1000 }).catch(() => {});
      return page.evaluate(() => {
        const all = document.querySelectorAll(".kit-undo"), b = all[0], t = document.querySelector("#toast");
        if (!b) return null;
        const btn = b.querySelector("button"), s = getComputedStyle(b), r = b.getBoundingClientRect(), tr = t.getBoundingClientRect();
        return { n: all.length, text: b.querySelector(".kit-undo-text").textContent, btn: btn ? btn.textContent : null, secs: (b.querySelector(".kit-undo-secs") || {}).textContent || null,
          role: b.getAttribute("role"), bg: s.backgroundColor, radius: s.borderTopLeftRadius + (btn ? getComputedStyle(btn).borderTopLeftRadius : ""), shadow: s.boxShadow,
          box: [r.left, r.top, r.right, r.bottom], toast: t.classList.contains("show") ? t.textContent : "", toastBottom: tr.bottom };
      });
    };
    const toastNow = () => page.evaluate(() => { const t = document.querySelector("#toast"); return t.classList.contains("show") ? t.textContent : ""; });
    const remove = async (i) => { await page.click("#sel-list .sel-row >> nth=" + i + " >> .sel-remove"); await settle(page); };
    const undo = async () => { await page.click(".kit-undo button"); await page.waitForTimeout(80); };
    const toList = async () => { await page.evaluate(() => { location.hash = "#/list?brand=Aurelle&avail=boutique"; }); await page.waitForSelector(".cards .card"); };
    const toSelection = async () => { await page.evaluate(() => { location.hash = "#/selection"; }); await page.waitForFunction(() => document.querySelector(".sel-empty, .sel-row .nm") && !document.querySelector(".sel-row .skel")); };
    const tick = async (id) => {
      await page.evaluate((id) => {
        const a = [...document.querySelectorAll(".cards a.card")].find((x) => decodeURIComponent(x.getAttribute("href").split("/").pop().split("?")[0]) === id);
        a.closest(".card-wrap").querySelector(".pick").click();
      }, id);
      await settle(page);
    };
    const NAVY = ["rgb(0, 26, 74)", "rgb(8, 41, 102)"];

    // Remove, then Undo: the line is back at its place, with its discount
    await seed([A, B, C, D]);
    await page.fill("#sel-list .sel-row >> nth=1 >> .sel-disc input", "10");
    const disc0 = await discs(), rows0 = await rows();
    await remove(1);
    let u = await bar();
    ok(await count(page, "#sel-list .sel-row") === 3 && (await cart()) === [A, C, D].join() && (await kept()) === [A, C, D].join() && (await discs()) === "[]", "undo: Remove takes the line out at once, with its discount, and saves", { cart: await cart(), kept: await kept(), d: await discs() });
    ok(u && u.n === 1 && u.text === "Removed from the selection." && u.btn === "Undo" && u.secs === "15 s" && u.role === "status", "undo: Remove shows the undo bar for 15 seconds", u);
    ok(u && u.toast === "" && (await page.textContent("#toast")) === "", "undo: the old 'Removed' toast is gone", u && u.toast);
    ok(u && NAVY.includes(u.bg) && u.radius === "0px0px" && u.shadow === "none", "undo: the bar is navy, square, without a shadow in the Catalogue too", u);
    await undo();
    u = await bar();
    ok((await cart()) === [A, B, C, D].join() && (await kept()) === [A, B, C, D].join() && (await rows()) === rows0, "undo: Undo puts the line back at its place, on the page and on the device", { cart: await cart(), rows: await rows(), rows0 });
    ok((await discs()) === disc0 && disc0.includes("10") && await count(page, "#sel-list .sel-row >> nth=1 >> .sel-price s") === 1 && (await page.inputValue("#sel-list .sel-row >> nth=1 >> .sel-disc input")) === "10",
      "undo: its discount is back, in the box and in the price", { now: await discs(), disc0 });
    ok(u && u.text === "Undone." && u.btn === null && (await page.textContent("header.kit-head .sel-btn .sel-badge")) === "4", "undo: the bar says Undone. and the header counts four again", u);

    // a second Remove replaces the bar; the first stays removed
    await remove(0);
    await bar();
    await page.evaluate(() => { window.__bar1 = document.querySelector(".kit-undo"); });
    await remove(0);
    u = await bar();
    ok(u && u.n === 1 && u.secs === "15 s" && await page.evaluate(() => !window.__bar1.isConnected) && (await cart()) === [C, D].join(), "undo: a second Remove replaces the bar", { u, cart: await cart() });
    await undo();
    ok((await cart()) === [B, C, D].join() && (await rows()).split(",").length === 3 && (await discs()) === disc0, "undo: only the second comes back (with its discount); the first stays removed", { cart: await cart(), d: await discs() });

    // on another page of the Catalogue, after another piece was added: back at its place, the new piece kept
    await page.evaluate(() => kitUndoClear());
    await remove(1);
    await toList();
    u = await bar();
    ok(u && u.n === 1 && u.text === "Removed from the selection.", "undo: the bar stays while moving inside the Catalogue", u);
    await tick(E);
    // the toast slides in: measured once it has come to rest above the bar
    await page.waitForFunction(() => { const t = document.querySelector("#toast.show"), b = document.querySelector(".kit-undo"); return t && b && t.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 0.5; }, null, { timeout: 3000 }).catch(() => {});
    u = await bar();
    ok(u && u.toast === "Added to the selection." && u.toastBottom <= u.box[1] + 0.5, "undo: a toast shows above the bar, not under it", u);
    await undo();
    ok((await cart()) === [B, C, D, E].join() && (await kept()) === [B, C, D, E].join() && page.url().includes("#/list") && (await page.textContent("header.kit-head .sel-btn .sel-badge")) === "4",
      "undo: from the list, after a piece was added, the line returns to its place and the list stays on screen", { cart: await cart(), url: page.url() });
    // the piece was put back by hand in the meantime: Undo adds no second copy
    await page.evaluate(() => kitUndoClear());
    await toSelection();
    await remove(3);
    ok((await cart()) === [B, C, D].join(), "undo: (the piece from the list is taken out on the page)", await cart());
    await toList();
    await tick(E);
    await undo();
    u = await bar();
    ok((await cart()) === [B, C, D, E].join() && (await kept()) === [B, C, D, E].join() && u && u.text === "Undone.", "undo: a piece already back in the selection is not added twice", { cart: await cart(), u });
    ok(await count(page, ".cards .pick[aria-pressed='true']") === 1, "undo: the card's tick shows it once", await count(page, ".cards .pick[aria-pressed='true']"));

    // the list got shorter in the meantime: the old place is kept within the list; the ticks on the cards have no bar
    await seed([A, E, F, B]);
    await remove(3);
    await bar();
    await page.evaluate(() => { window.__bar1 = document.querySelector(".kit-undo"); });
    await toList();
    await tick(E);
    ok((await toastNow()) === "Removed from the selection." && await page.evaluate(() => window.__bar1.isConnected && document.querySelectorAll(".kit-undo").length === 1),
      "undo: a tick taken off on a card is a plain switch: its toast, and no undo bar of its own", await toastNow());
    await tick(F);
    ok((await cart()) === A, "undo: (two ticks taken off on the list)", await cart());
    await undo();
    ok((await cart()) === [A, B].join() && (await kept()) === [A, B].join(), "undo: the old place is kept within the shorter list", await cart());
    // from the start screen and from a model page: the redraw is safe on any route
    await seed([A, B, C]);
    await remove(1);
    await page.evaluate(() => { location.hash = "#/"; }); await page.waitForSelector(".entry a");
    await undo();
    ok((await cart()) === [A, B, C].join() && await count(page, ".entry a") === 4 && (await page.textContent(".entry-sel .n")).includes("3"), "undo: from the start screen the piece is back and the screen is redrawn", await cart());
    await toSelection();
    await remove(0);
    await page.evaluate((id) => { location.hash = "#/model/" + encodeURIComponent(id); }, A); await page.waitForSelector(".mp-top");
    ok((await page.textContent("header.kit-head .sel-btn .sel-badge")) === "2", "undo: (on a model page the header counts two)");
    await undo();
    ok((await cart()) === [A, B, C].join() && await count(page, ".mp-top") === 1 && (await page.textContent("header.kit-head .sel-btn .sel-badge")) === "3", "undo: from a model page the piece is back, the page stays and the header counts three", await cart());

    // Clear, then Undo: every line and every discount is back
    await seed([A, B, C, D]);
    await page.fill("#sel-list .sel-row >> nth=0 >> .sel-disc input", "10");
    await page.fill("#sel-list .sel-row >> nth=2 >> .sel-disc input", "5");
    const disc1 = await discs(), rows1 = await rows();
    await page.click(".sel-actions .linkbtn:has-text('Clear the selection')"); await settle(page);
    u = await bar();
    ok(await count(page, ".sel-empty") === 1 && (await cart()) === "" && (await page.evaluate(() => localStorage.getItem("cat_cart"))) === null && (await discs()) === "[]" && await count(page, "header.kit-head .sel-btn .sel-badge") === 0,
      "undo: Clear empties the selection at once", { cart: await cart() });
    ok(u && u.n === 1 && u.text === "Selection cleared." && u.btn === "Undo" && u.secs === "15 s" && u.toast === "" && (await page.textContent("#toast")) === "", "undo: Clear shows the undo bar, and the old 'cleared' toast is gone", u);
    await undo();
    u = await bar();
    ok((await cart()) === [A, B, C, D].join() && (await kept()) === [A, B, C, D].join() && (await rows()) === rows1 && (await discs()) === disc1 && await count(page, "#sel-list .sel-price s") === 2 && u.text === "Undone.",
      "undo: Undo of Clear puts back every line in its order, with the discounts", { cart: await cart(), d: await discs(), disc1 });
    // pieces added since stay, after the old lines; one of the old ones put back by hand is not doubled
    await page.click(".sel-actions .linkbtn:has-text('Clear the selection')"); await settle(page);
    await toList();
    await tick(E);
    await undo();
    ok((await cart()) === [A, B, C, D, E].join() && (await kept()) === [A, B, C, D, E].join() && (await discs()) === disc1, "undo: after Clear, a piece added since stays, after the old lines", await cart());
    await seed([A, E, B]);
    await page.fill("#sel-list .sel-row >> nth=1 >> .sel-disc input", "10");
    await page.click(".sel-actions .linkbtn:has-text('Clear the selection')"); await settle(page);
    await toList();
    await tick(E); await tick(F);
    await undo();
    ok((await cart()) === [A, E, B, F].join() && (await discs()) === "[]", "undo: after Clear, an old line put back by hand is not doubled and keeps what it has now (no discount)", { cart: await cart(), d: await discs() });

    // the selection is full: Undo of a Remove says so in the bar and adds nothing; in Russian
    const full = P.slice(0, 24);
    await seed(full);
    await setLangUI(page, "ru"); await settle(page);
    await remove(0);
    u = await bar();
    ok(u && u.text === "Убрано из подборки." && u.btn === "Отменить" && u.secs === "15 с" && u.toast === "", "undo, Russian: «Убрано из подборки.» with «Отменить»", u);
    await undo();
    u = await bar();
    ok(u && u.text === "Отменено." && (await cart()) === full.join(), "undo, Russian: «Отменено.», and the line is back", u);
    await remove(0);
    await toList();
    await tick(E);
    ok((await cart()).split(",").length === 24, "undo: (the selection is filled up again from the list)", (await cart()).split(",").length);
    await undo();
    u = await bar();
    ok(u && u.text === "Подборка заполнена (24). Сначала уберите одно изделие." && u.btn === null && NAVY.includes(u.bg), "undo: with the selection full, Undo says so in the bar (not in red)", u);
    ok((await cart()) === full.slice(1).concat([E]).join() && (await kept()) === (await cart()), "undo: and nothing is added over the maximum", (await cart()).split(",").length);
    // Clear of a full selection, one piece added since: the old 24 come back, the list stays at the maximum
    await seed(full);
    await page.click(".sel-actions .linkbtn"); await settle(page);
    u = await bar();
    ok(u && u.text === "Подборка очищена." && u.btn === "Отменить", "undo, Russian: «Подборка очищена.»", u);
    await toList();
    await tick(E);
    const before = await page.evaluate((id) => { const it = S.cart.find((x) => x.m === id); if (!it) return 0; S.cartDisc[discKey(it)] = 5; return Object.keys(S.cartDisc).length; }, E);
    await undo();
    ok((await cart()) === full.join() && (await kept()) === full.join(), "undo: Clear undone over a full list gives the old 24 lines and no more", (await cart()).split(",").length);
    ok(before >= 1 && (await page.evaluate((id) => !Object.keys(S.cartDisc).some((k) => k.startsWith(id + "~")), E)), "undo: a piece that found no room loses its discount too", await page.evaluate(() => Object.keys(S.cartDisc)));
    // focus was on Undo, which is gone: it lands on the main content, not nowhere
    ok(await page.evaluate(() => { const a = document.activeElement; return !!a && a !== document.body; }), "undo: after Undo the focus is not lost to the page", await page.evaluate(() => document.activeElement && document.activeElement.tagName));
    await page.evaluate(() => kitUndoClear());
    await setLangUI(page, "en"); await settle(page);

    // a sheet's foot buttons sit where the bar does: opening the filters ends the chance
    await seed([A, B, C]); await remove(0); await toList();
    ok((await bar()) !== null, "undo: the bar is up on the list");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    ok(await count(page, ".kit-undo") === 0, "undo: opening the filter sheet ends the bar, so it never covers the sheet's buttons");
    await page.keyboard.press("Escape"); await settle(page);
    // what ends the chance: the lock, the sheet's panel, taking over a colleague's list
    await seed([A, B, C]);
    await remove(0);
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet");
    ok((await bar()) === null && (await cart()) === [B, C].join(), "undo: opening the sheet's panel ends the bar (the sheet is made of the list as it is)");
    await page.click(".sel-sheet header .btn"); await settle(page);
    await remove(0);
    await page.evaluate(([a, b]) => { location.hash = "#/selection?p=" + a + "&p=" + b; }, [A, D]); await page.waitForSelector(".page-sub");
    await page.waitForFunction(() => !document.querySelector(".sel-row .skel"));
    ok(await count(page, ".sel-remove") === 0 && await count(page, ".sel-actions .linkbtn") === 0 && (await bar()) !== null, "undo: a colleague's list has no Remove and no Clear");
    await page.click(".sel-actions .btn:has-text('Keep as my selection')"); await settle(page);
    ok((await bar()) === null && (await cart()) === [A, D].join(), "undo: taking over a colleague's list ends the bar of the old one", await cart());
    // client view offers Remove, with the same bar
    await page.waitForFunction(() => document.querySelector(".sel-row .nm") && !document.querySelector(".sel-row .skel"));
    await page.click(".sel-actions .btn:has-text('Show to a client')"); await settle(page);
    await remove(1);
    u = await bar();
    ok(await count(page, ".client-band") === 1 && u && u.text === "Removed from the selection." && (await cart()) === A, "undo: in client view Remove works the same", u);
    await undo();
    ok((await cart()) === [A, D].join() && await count(page, ".client-band") === 1 && await count(page, "#sel-list .sel-row") === 2, "undo: and Undo too, staying in client view", await cart());
    await page.click(".client-band .btn"); await settle(page);
    await remove(0);
    await page.click("header.kit-head [data-part=lock]"); await handedOver(page);
    ok((await bar()) === null, "undo: Lock ends the bar");
    await unlock(page);
    ok((await cart()) === D && (await bar()) === null, "undo: after the lock the piece stays removed", await cart());
    ok(errors.length === 0, "undo: no script errors", errors);
    await ctx.close();
  }
  // the undo bar's clock (the test moves the page's own clock; the Catalogue has no switch for it)
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const P = MODELS.filter((m) => m.in_stock && m.price_min_uzs != null).slice(0, 3).map((m) => m.model_id);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), P.map((m) => ({ m, v: null })));
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    await page.waitForFunction(() => !document.querySelector(".sel-row .skel"));
    await page.clock.install();
    await page.click("#sel-list .sel-row >> nth=1 >> .sel-remove");
    await page.clock.runFor(300);
    const at0 = await page.evaluate(() => { window.__late = document.querySelector(".kit-undo button"); const b = document.querySelector(".kit-undo"); return b && b.querySelector(".kit-undo-text").textContent + "|" + b.querySelector(".kit-undo-secs").textContent; });
    await page.clock.runFor(10000);
    const at10 = await page.evaluate(() => { const b = document.querySelector(".kit-undo"); return b && b.querySelector(".kit-undo-secs").textContent; });
    await page.clock.runFor(5000);
    const gone = await page.evaluate(() => document.querySelectorAll(".kit-undo").length);
    ok(at0 === "Removed from the selection.|15 s" && at10 === "5 s" && gone === 0, "undo: the bar counts down from 15 seconds and goes", { at0, at10, gone });
    await page.evaluate(() => window.__late.click());
    await page.clock.runFor(300);
    const after = await page.evaluate(() => ({ cart: S.cart.map((x) => x.m).join(), kept: JSON.parse(localStorage.getItem("cat_cart")).map((x) => x.m).join(), rows: document.querySelectorAll("#sel-list .sel-row").length, bars: document.querySelectorAll(".kit-undo").length }));
    ok(after.cart === [P[0], P[2]].join() && after.kept === after.cart && after.rows === 2 && after.bars === 0, "undo: after the time nothing is restored, even by a late tap", after);
    ok(errors.length === 0, "undo clock: no script errors", errors);
    await ctx.close();
  }
  // the undo bar on a phone, in Russian: inside the window, over nothing that is fixed at the bottom
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 780 }, touch: true, mobile: true });
    await unlock(page);
    const P = MODELS.filter((m) => m.in_stock && m.price_min_uzs != null).slice(0, 4).map((m) => m.model_id);
    await page.evaluate((c) => { localStorage.setItem("cat_cart", JSON.stringify(c)); localStorage.setItem("delardi_lang", "ru"); }, P.map((m) => ({ m, v: null })));
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    await page.waitForFunction(() => !document.querySelector(".sel-row .skel"));
    await page.tap("#sel-list .sel-row >> nth=0 >> .sel-remove");
    await page.waitForFunction(() => { const t = document.querySelector(".kit-undo .kit-undo-text"); return t && t.textContent !== ""; });
    const g = await page.evaluate(() => {
      const b = document.querySelector(".kit-undo"), r = b.getBoundingClientRect(), btn = b.querySelector("button").getBoundingClientRect();
      // everything of the page that is fixed or sticky and reaches the window's bottom edge
      const under = [];
      for (const n of document.querySelectorAll("#app *, #layer *")) {
        const s = getComputedStyle(n);
        if ((s.position !== "fixed" && s.position !== "sticky") || s.display === "none" || s.visibility === "hidden" || s.pointerEvents === "none") continue;
        const q = n.getBoundingClientRect();
        if (q.width && q.height && q.bottom > r.top && q.top < r.bottom && q.right > r.left && q.left < r.right && q.top > innerHeight / 2) under.push(n.className || n.tagName);
      }
      const tiny = [...b.querySelectorAll("*")].filter((n) => n.children.length === 0 && n.textContent.trim() && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent);
      return { text: b.querySelector(".kit-undo-text").textContent, box: [r.left, r.top, r.right, r.bottom], btn: [btn.width, btn.height], under, tiny, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
        acts: [...document.querySelectorAll(".sel-actions .btn, .sel-actions .linkbtn")].map((n) => getComputedStyle(n).position).join() };
    });
    ok(g.text === "Убрано из подборки." && g.box[0] >= 0 && g.box[2] <= g.vw + 0.5 && g.box[3] <= g.vh && g.box[1] > g.vh / 2 && g.sw <= g.vw, "390: the undo bar is inside the window, and nothing scrolls sideways", g);
    ok(g.btn[0] >= 44 && g.btn[1] >= 44 && g.tiny.length === 0, "390: Undo is at least 44 × 44, no text under 11 px", g);
    ok(g.under.length === 0 && !/fixed|sticky/.test(g.acts), "390: the bar covers no fixed button of the selection page (its buttons are in the page's flow)", g);
    await page.tap(".kit-undo button"); await page.waitForTimeout(80);
    ok(await page.evaluate((want) => S.cart.map((x) => x.m).join() === want, P.join()) && (await page.textContent(".kit-undo")) === "Отменено.", "390: Undo by a tap puts the piece back", await page.textContent(".kit-undo"));
    ok(errors.length === 0, "390 undo: no script errors", errors);
    await ctx.close();
  }
  // the selection on a phone and an iPad
  for (const [w, h] of [[390, 780], [820, 1180]]) {
    const { ctx, page, errors } = await open(browser, { viewport: { width: w, height: h }, touch: true, mobile: true });
    await unlock(page);
    const some = MODELS.filter((m) => m.in_stock).slice(0, 3).map((m) => ({ m: m.model_id, v: null }));
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), some);
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForSelector(".sel-row .nm");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ": the selection does not scroll sideways");
    const small = await page.$$eval(".sel-actions .btn, .sel-remove, .pick", (xs) => xs.filter((x) => x.getBoundingClientRect().height < 44).map((x) => x.textContent));
    ok(small.length === 0, w + ": the selection's buttons are at least 44 px tall", small);
    const tiny = await page.$$eval("main *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
    ok(tiny.length === 0, w + ": no text under 11 px on the selection", tiny);
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    const pk = await page.$eval(".pick", (b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
    ok(pk[0] >= 44 && pk[1] >= 44, w + ": the pick button on a card is 44 px", pk);
    const tiny2 = await page.$$eval("main *, header.kit-head *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
    ok(tiny2.length === 0, w + ": no text under 11 px on the list", tiny2);
    ok(errors.length === 0, w + ": no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- opened from another tool's page, and links to another tool (ui/back.js)
  {
    const ring = MODELS.find((x) => x.retail_category === "ring" && x.colours && x.in_stock);
    const OTHER = new URL("../crm/", PAGE).href, REG = new URL("../registry/", PAGE).href;
    const { ctx, page, errors } = await open(browser);
    // the other tools are a blank page under the same made-up address (the tab's sessionStorage is shared with it)
    for (const u of [OTHER, REG]) await ctx.route(u + "**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" }));
    await unlock(page);
    // arriving: from the other tool's page, with the mark a click there writes
    const arrive = async (to, thing, lang) => {
      await page.goto(OTHER + "#DLD-0003");
      await page.evaluate(([to, thing, lang]) => {
        localStorage.setItem("delardi_lang", lang);
        if (thing) sessionStorage.setItem("delardi_back", JSON.stringify({ from: thing === "task" ? "tasks" : "crm", thing, steps: 1, to, len: history.length + 1, at: Date.now() }));
        else sessionStorage.removeItem("delardi_back");
        location.assign(to);
      }, [to, thing, lang || "en"]);
      await page.waitForURL(to);
    };
    const MODEL = PAGE + "#/model/" + ring.model_id;
    await arrive(MODEL, "client"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back to client" && await count(page, ".mp-back.xt") === 1, "opened from a client's page: the model's Back says Back to client", await page.textContent(".mp-back"));
    const box = await page.$eval(".mp-back", (b) => b.getBoundingClientRect().height);
    ok(box >= 44, "Back to client is 44 px high", box);
    ok(await page.evaluate(() => sessionStorage.getItem("delardi_back")) === null, "the mark is used up");
    // a refresh keeps it: the page before is still the client's
    await page.reload(); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back to client", "after a refresh the way back is still there");
    // another colour of the same model stays on the same step
    // one step further inside the catalogue: the normal Back; back on the model: Back to client again
    await page.click(".crumbs a >> nth=1"); await page.waitForSelector(".cards .card");
    ok(await count(page, "#xt-back") === 0, "a list opened from the model has no Back to client");
    await page.click(".cards .card >> nth=0"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back" && await count(page, ".mp-back.xt") === 0, "a model opened from that list has the normal Back");
    await page.click(".mp-back"); await page.waitForSelector(".cards .card");
    await page.goBack(); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back to client", "back on the model opened from the client: Back to client again");
    // client view: the client is not taken out of the catalogue
    await page.evaluate(() => setClient(true)); await settle(page);
    ok(await count(page, ".mp-back.xt") === 0, "client view: no Back to client");
    await page.evaluate(() => setClient(false)); await settle(page); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back to client", "client view left: Back to client is back");
    await page.click(".mp-back"); await page.waitForURL(OTHER + "#DLD-0003");
    ok(page.url() === OTHER + "#DLD-0003", "Back to client returns to the client's page", page.url());
    // the second trip: the client's page still has the step ahead of it, so the same link replaces it and the history does not grow
    const len2 = await page.evaluate(() => history.length);
    await page.evaluate(([to, from, thing]) => {
        sessionStorage.setItem("delardi_back", JSON.stringify({ from, thing, steps: 1, to, len: history.length + 1, at: Date.now(), ref: location.href }));
        location.assign(to);
      }, [MODEL, "crm", "client"]);
    await page.waitForURL(MODEL); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back to client" && (await page.evaluate(() => history.length)) <= len2, "the same link a second time (the history no longer): Back to client again", await page.textContent(".mp-back"));
    await page.click(".mp-back"); await page.waitForURL(OTHER + "#DLD-0003");
    ok(page.url() === OTHER + "#DLD-0003", "and the second trip returns to the client's page too", page.url());
    // Russian, and the other things
    await arrive(MODEL, "piece", "ru"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Назад к изделию", "Russian: «Назад к изделию»", await page.textContent(".mp-back"));
    // the list a task opens: it has no Back of its own, so it gets one
    const LIST = PAGE + "#/list?q=" + encodeURIComponent(ring.article);
    await arrive(LIST, "task", "ru"); await page.waitForSelector(".listbar");
    ok((await page.textContent("#xt-back")).trim() === "Назад к задаче", "a list opened from a task: «Назад к задаче»", await count(page, "#xt-back"));
    await page.click("#xt-back"); await page.waitForURL(OTHER + "#DLD-0003");
    ok(page.url() === OTHER + "#DLD-0003", "it returns to the page left");
    // no mark: a link, a bookmark, a typed address
    await arrive(MODEL, null); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back" && await count(page, ".mp-back.xt") === 0, "opened with no mark: the normal Back");
    await page.click(".mp-back"); await page.waitForSelector(".cards .card");
    ok(page.url().startsWith(PAGE + "#/list"), "the normal Back goes to the list", page.url());
    // a mark that does not fit this address is thrown away
    await page.goto(OTHER + "#DLD-0003");
    await page.evaluate(([to, wrong]) => { sessionStorage.setItem("delardi_back", JSON.stringify({ from: "crm", thing: "client", steps: 1, to: wrong, len: history.length + 1, at: Date.now() })); location.assign(to); }, [MODEL, PAGE + "#/model/zz-other"]);
    await page.waitForURL(MODEL); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Back" && await page.evaluate(() => sessionStorage.getItem("delardi_back")) === null, "a mark for another address: the normal Back, and the mark is gone");
    // leaving: a buyer's client and ticket write the mark for the page they open
    await page.waitForSelector(".buyers .buyer");
    const len = await page.evaluate(() => history.length);
    await page.click(".buyer >> nth=1 >> a.b-client"); await page.waitForURL(OTHER + "#CL-TEST-1");
    let mark = await page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back")));
    ok(mark && mark.from === "catalogue" && mark.thing === "model" && mark.to === OTHER + "#CL-TEST-1" && mark.len === len + 1, "the client's link leaves in the same tab and writes the mark", mark);
    await page.goBack(); await page.waitForSelector(".buyers .buyer");
    await page.click(".buyer >> nth=1 >> a.b-ticket"); await page.waitForURL(REG + "#/ticket/00000000-0000-4000-8000-000000000001");
    mark = await page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back")));
    ok(mark && mark.from === "catalogue" && mark.thing === "model" && mark.to === REG + "#/ticket/00000000-0000-4000-8000-000000000001", "the ticket's link writes the mark", mark);
    ok(errors.length === 0, "cross-tool Back: no script errors", errors);
    await ctx.close();
  }

  // ----------------------------------------------- held pieces (22 Dec 2026)
  // Damaged, reserved, booked out: their own words for staff; "On request" in client view, where the reason is neither
  // asked for, nor kept, nor written anywhere.
  {
    setHeld("new");
    const WHY = /damaged|reserved|booked|повреждено|резерв|выдано/i;
    const HD = ["HD0001", "HD0002", "HD0003", "HD0004", "HD0005", "HD0006"];
    const reads = (log) => log.filter((b) => ["list", "model", "facets"].includes(b.action));
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const hc = (id) => ".card[href='#/model/" + id + "']";
    const word = (id) => page.textContent(hc(id) + " .stock");
    const words = async () => { const o = []; for (const id of HD) o.push(await word(id)); return o.join(); };
    const memory = () => page.evaluate(() => JSON.stringify([S.list, S.recent, S.arrivals, S.model, S.cartData, S.sheetF]));
    const dom = () => page.evaluate(() => document.querySelector("#app").outerHTML + document.querySelector("#layer").innerHTML);

    // the cards
    await page.goto(PAGE + "#/list?avail=all&q=Held"); await page.waitForSelector(hc("HD0001"));
    ok(await words() === "Damaged,Reserved,Booked out,Damaged,In stock,To order", "held: each card says its own word, after In stock, In transit and To order", await words());
    ok(await count(page, ".cards .card.out") === 0, "held: a held design is not dimmed as a sold one");
    ok(JSON.stringify(await page.$$eval(hc("HD0004") + " .dot", (n) => n.map((x) => x.classList.contains("out")))) === "[true,false]", "held: of its colours only the one with nothing is dimmed");
    const hyd = log.filter((b) => b.action === "list" && !b.filter_version).at(-1);
    ok(hyd.held_reasons === true && log.filter((b) => b.action === "list" && b.filter_version === 2).every((b) => !("held_reasons" in b)), "held: staff's page asks why for the cards; the filtered list needs no reason", hyd);
    await setLangUI(page, "ru");
    ok(await words() === "Повреждено,В резерве,Выдано,Повреждено,В наличии,Под заказ", "held: the words in Russian", await words());
    await setLangUI(page, "en");

    // the filter
    await openFilters(page);
    const stockChips = () => page.$$eval(".sheet .grp:has(.lbl) .chip", (ns) => ns.map((n) => n.textContent)).then((x) => x.join("|"));
    const chip = ".sheet .chip:has-text('Held (damaged, reserved, booked out)')";
    ok((await page.textContent(chip + " .cnt")) === "4", "held: the filter offers Held with its count", await stockChips());
    ok(log.filter((b) => b.action === "facets").at(-1).held_reasons === true, "held: the sheet asks for the choice");
    await page.click(chip); await page.waitForTimeout(450); await page.click(".sheet footer .btn.primary"); await page.waitForSelector(hc("HD0001"));
    ok(lastF(log).availability === "held" && page.url().includes("avail=held") && await count(page, ".cards .card") === 4, "held: the choice lists the held designs", [lastF(log), page.url()]);
    ok(await count(page, ".pills .chip:has-text('Held (damaged, reserved, booked out)')") === 1, "held: the choice shows as a pill");
    await page.goto(PAGE + "#/list?avail=held"); await settle(page);
    ok((await page.textContent("h1.page")) === "Held", "held: the list's title", await page.textContent("h1.page"));
    await setLangUI(page, "ru");
    ok((await page.textContent("h1.page")) === "Не в продаже" && (await page.textContent(".pills .chip")).startsWith("Не в продаже (повреждено, в резерве, выдано)"), "held: title and pill in Russian", await page.textContent(".pills"));
    await setLangUI(page, "en");
    await page.goto(PAGE + "#/list?avail=out&q=Held"); await page.waitForSelector(".empty");
    ok(await count(page, ".cards .card") === 0, "held: Sold out lists only what is really gone");

    // the design page
    const mp = async (id, v) => { await page.goto(PAGE + "#/model/" + id + (v ? "?v=" + v : "")); await page.waitForFunction((x) => S.model && S.model.id === x && S.model.data, id); await page.waitForSelector(".mp-stock"); return (await page.$$eval(".mp-stock > *", (n) => n.map((x) => x.textContent))).join("|"); };
    ok(await mp("HD0001") === "Damaged|1 piece|Arrived: 2025", "held: the design page says Damaged and how many", await page.textContent(".mp-stock"));
    ok(await mp("HD0002") === "Reserved|2 pieces|Arrived: 2025", "held: Reserved", await page.textContent(".mp-stock"));
    ok(await mp("HD0003") === "Booked out|1 piece|Arrived: 2025", "held: Booked out", await page.textContent(".mp-stock"));
    ok(await mp("HD0004") === "Damaged|Damaged: 1 · Reserved: 1|Arrived: 2025", "held: two reasons in one colour are told apart; the design opens on the held colour, not on the empty one", await page.textContent(".mp-stock"));
    const chips = () => page.$$eval(".mp-colour", (n) => n.map((x) => x.textContent + (x.classList.contains("out") ? "/out" : "")).join());
    ok(await chips() === "Yellow goldsold out/out,White golddamaged", "held: each colour's chip has its own word", await chips());
    await mp("HD0005");
    ok(await page.textContent(".mp-stock .stock") === "In stock" && await chips() === "White gold,Yellow golddamaged", "held: a colour in stock opens first, the other says Damaged", await chips());
    ok((await mp("HD0005", "HD0005-YG")).startsWith("Damaged|1 piece"), "held: the damaged colour, opened by its address");
    ok((await mp("HD0006")).startsWith("To order"), "held: a design to order with a damaged piece stays To order");
    ok(log.filter((b) => b.action === "model").every((b) => b.held_reasons === true), "held: staff's page asks why for a design");
    await mp("HD0004"); await page.click(".report-btn"); await page.waitForSelector(".sheet.report");
    ok((await page.textContent(".sheet.report .page-sub")).includes("HD0004-WG"), "held: a report is about the colour on screen", await page.textContent(".sheet.report .page-sub"));
    await page.click(".sheet.report header .btn"); await settle(page);

    // the selection: the staff's word on the screen, the client's on what leaves
    await page.evaluate((ids) => { S.cart = ids.map((m) => ({ m, v: null })); cartSave(); }, HD);
    await page.goto(PAGE + "#/selection"); await page.waitForFunction(() => document.querySelectorAll(".sel-row .stock").length === 6);
    const selWords = () => page.$$eval(".sel-row .stock", (n) => n.map((x) => x.textContent).join());
    ok(await selWords() === "Damaged,Reserved,Booked out,Damaged,In stock,To order" && await count(page, ".sel-row.out") === 0, "held: the selection's words", await selWords());
    const message = () => page.evaluate(() => selMessage(S.cart.map(selLine), true));
    let msg = await message();
    ok(!WHY.test(msg) && (msg.match(/ · On request · /g) || []).length === 4 && msg.includes("Ref. HD0006 · To order"), "held: the copied message says On request, never why", msg);
    await page.click(".sel-actions .btn.primary"); await page.waitForFunction(() => S.selSheet && S.selSheet.pdfText);
    let pdf = await page.evaluate(() => [].concat(S.selSheet.pdfText).join("\n"));
    ok(!WHY.test(pdf) && (pdf.match(/ON REQUEST/g) || []).length === 4 && (pdf.match(/TO ORDER/g) || []).length === 1, "held: the PDF says On request, never why", pdf);
    await page.click(".sheet header .btn"); await settle(page);
    await setLangUI(page, "ru"); msg = await message();
    ok(!WHY.test(msg) && (msg.match(/По запросу · /g) || []).length === 4 && (msg.match(/Под заказ · /g) || []).length === 1, "held: the message in Russian", msg);
    await setLangUI(page, "en");

    // client view: what the page keeps loses the reasons at once, and nothing asked in it brings them
    await mp("HD0001");
    ok(/"qty_damaged":1/.test(await memory()), "held: staff's page has the reasons (else the next check proves nothing)");
    await page.evaluate(() => setClient(true)); await settle(page);
    ok(!/qty_damaged|qty_reserved|qty_booked_out/.test(await memory()), "held: client view on: no reason is left in the page's memory");
    ok((await page.$$eval(".mp-stock > *", (n) => n.map((x) => x.textContent))).join("|") === "On request" && !WHY.test(await dom()), "held: the client sees On request alone, and no word or class says why", await page.textContent(".mp-stock"));
    const from = log.length;
    ok(await mp("HD0004") === "On request", "held: a design opened in client view", await page.textContent(".mp-stock"));
    ok(await chips() === "Yellow goldsold out/out,White goldon request", "held: the colours in client view", await chips());
    ok(!WHY.test(await dom()), "held: nothing on the design page says why");
    await page.goto(PAGE + "#/list?avail=all&q=Held"); await page.waitForSelector(hc("HD0001"));
    ok(await words() === "On request,On request,On request,On request,In stock,To order" && !WHY.test(await dom()), "held: the cards in client view", await words());
    await openFilters(page);
    ok(!(await dom()).includes("Held (") && await count(page, ".sheet .chip:has-text('On request')") === 0, "held: client view's filter does not offer the choice");
    await page.click(".sheet header .btn"); await settle(page);
    await page.goto(PAGE + "#/list?avail=held"); await page.waitForSelector(hc("HD0001"));
    ok((await page.textContent("h1.page")) === "On request" && (await page.textContent(".pills .chip")).startsWith("On request") && !WHY.test(await dom()), "held: an address that names the choice reads On request", await page.textContent(".pills"));
    await openFilters(page);
    ok(await count(page, ".sheet .chip[aria-pressed=true]:has-text('On request')") === 1 && !WHY.test(await dom()), "held: and its chip in the sheet");
    await page.click(".sheet header .btn"); await settle(page);
    await page.goto(PAGE + "#/list"); await settle(page);
    ok(lastF(log).availability === "boutique", "held: a staff member's Held does not become the client's list", lastF(log));
    await page.goto(PAGE + "#/selection"); await page.waitForFunction(() => document.querySelectorAll(".sel-row .stock").length === 6);
    ok(await selWords() === "On request,On request,On request,On request,In stock,To order" && !WHY.test(await dom()), "held: the selection in client view", await selWords());
    const asked = reads(log.slice(from));
    ok(asked.length > 6 && asked.every((b) => !("held_reasons" in b)) && !/qty_damaged|qty_reserved|qty_booked_out/.test(await memory()), "held: nothing asked in client view asks why, and no answer brought it", asked.filter((b) => "held_reasons" in b));
    await page.evaluate(() => setLang("ru"));
    ok(await selWords() === "По запросу,По запросу,По запросу,По запросу,В наличии,Под заказ" && !WHY.test(await dom()), "held: client view in Russian", await selWords());
    await page.evaluate(() => setLang("en"));

    // client view left: the reasons come back by themselves, on this page and on the ones kept
    await page.evaluate(() => setClient(false));
    await page.waitForFunction(() => [...document.querySelectorAll(".sel-row .stock")].some((n) => n.textContent === "Damaged"));
    ok(await selWords() === "Damaged,Reserved,Booked out,Damaged,In stock,To order", "held: client view left: the words are back", await selWords());
    await page.goto(PAGE + "#/list?avail=all&q=Held"); await page.waitForSelector(hc("HD0001"));
    await page.evaluate(() => setClient(true)); await settle(page);
    // an answer asked for before client view came on is stripped when it lands in it; one asked in it is asked again after it
    const late = await page.evaluate(async () => {
      S.client = false; const a = call("model", { model_id: "HD0001" }); S.client = true; const inClient = await a;
      const b = call("model", { model_id: "HD0001" }); S.client = false; const after = await b; S.client = true;
      return ["qty_damaged" in inClient.model, inClient.model.held, after.model.qty_damaged];
    });
    ok(JSON.stringify(late) === "[false,true,1]", "held: an answer on its way when the view changes follows the view it lands in", late);
    // the neutral word, when the reasons do not come
    await page.route(API, (r) => r.abort());
    await page.evaluate(() => setClient(false)); await settle(page);
    ok(await word("HD0001") === "Held" && await count(page, hc("HD0001") + " .stock.held") === 1, "held: no answer: the neutral word for staff", await word("HD0001"));
    ok(errors.length === 0, "held: no script errors", errors);
    await ctx.close();

    // a service from before says nothing of held pieces: today's words, and it is never asked what it does not know
    setHeld("old");
    const o = await open(browser);
    await unlock(o.page);
    await o.page.goto(PAGE + "#/list?avail=all&q=Held"); await o.page.waitForSelector(hc("HD0001"));
    ok((await o.page.textContent(hc("HD0001") + " .stock")) === "Sold out" && await count(o.page, hc("HD0001") + ".out") === 1, "held, old service: Sold out as before");
    await openFilters(o.page);
    ok(!(await o.page.textContent(".sheet")).includes("Held (") && await o.page.getAttribute(".sheet footer .btn.primary", "data-state") === "ready", "held, old service: the filter works and does not offer Held");
    await o.page.click(".sheet header .btn"); await settle(o.page);
    await o.page.goto(PAGE + "#/list?avail=held"); await o.page.waitForSelector(".cards .card");
    ok(lastF(o.log).availability === "boutique", "held, old service: an address with avail=held opens the default list", lastF(o.log));
    await o.page.goto(PAGE + "#/model/HD0001"); await o.page.waitForSelector(".mp-stock");
    ok((await o.page.textContent(".mp-stock .stock")) === "Sold out", "held, old service: the design page as before");
    ok(o.log.every((b) => !("held_reasons" in b)), "held, old service: it is never sent the question");
    ok(o.errors.length === 0, "held, old service: no script errors", o.errors);
    await o.ctx.close();
    setHeld(false);
  }

  await browser.close();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
