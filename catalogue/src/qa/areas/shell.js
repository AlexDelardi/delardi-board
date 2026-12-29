// The frame: the sign-in handed over, Lock, the idle lock, no connection, the bar and the menu, the page's own look.
//   node qa/test.js shell
const { ok, open, unlock, gates, handedOver, gated, count, settle, openFilters, barParts, barTitle, barRow, barLook, openMenu, BUILT, PAGE, API, MODELS, handle, quiet, clientBar, leaveClient } = require("../page");

module.exports = async (browser) => {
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

    // ------------------------------------------------------------ the wordmark goes to the tools home, as in the other tools
    ok((await page.getAttribute("header.kit-head a[data-part=brand]", "href")) === "../", "the wordmark in the header links to the tools home (../)", await page.$$eval("header.kit-head a", (ns) => ns.map((n) => n.getAttribute("href"))));
    ok((await page.getAttribute("header.kit-head [data-part=brand] img", "alt")) === "Delardi — All tools", "the wordmark says where it goes", await page.getAttribute("header.kit-head [data-part=brand] img", "alt"));
    ok((await page.getAttribute("header.kit-head a[data-part=title]", "href")) === "#/", "the name beside it still opens the catalogue's start screen");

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

  // -------------------------------------- the tools and the menu
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // the tools, in the kit's menu, as in every tool
    await openMenu(page);
    const toolItems = await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()).join("|"));
    ok(toolItems === "Registry|Inventory|CRM|Catalogue|Tasks|Performance|Labels|Access" && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Catalogue"
      && (await page.getAttribute('#kit-menu a[href="../crm/"]', "href")) === "../crm/", "the menu lists every tool, this one marked: " + toolItems);
    await page.keyboard.press("Escape");
    ok(!(await page.$("#kit-menu")), "Escape closes the menu");
    ok(await page.title() === "Delardi Catalogue" && (await barTitle(page)) === "Catalogue", "the tab title and the top bar name the tool from the registry");
    await page.evaluate(() => setLang("ru"));
    ok(await page.title() === "Delardi Каталог" && (await barTitle(page)) === "Каталог", "Russian: the tab title and the top bar follow the language");
    await page.evaluate(() => setLang("en"));

    // manifest
    ok(await page.$eval("link[rel=manifest]", (l) => l.getAttribute("href")) === "app/manifest.webmanifest", "the page names its home-screen manifest");
    quiet(errors, "the menu");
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
    await page.reload(); await page.waitForSelector("#start-err");
    ok(!(await gated(page)), "no connection does not ask for the passcode");
    ok(await page.textContent("#start-err p") === "No connection. Check the Wi-Fi and try again." && !(await page.isVisible(".netbar")), "no connection says so at the top, once");
    await page.unroute(API);
    await page.route(API, async (route) => { const [st, j] = handle(JSON.parse(route.request().postData() || "{}"), []); await route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(j) }); });
    await page.click("#start-err .btn"); await page.waitForSelector(".entry a");
    ok(await page.isVisible(".entry a"), "the catalogue opens when the connection is back");
    ok(!(await page.isVisible("#start-err, .netbar")), "and the line goes");
    // lost in the open catalogue: the banner over the page, until the line is back
    await page.unroute(API); await page.route(API, (route) => route.abort("internetdisconnected"));
    await page.evaluate(() => { go("#/list"); }); await page.waitForSelector(".netbar");
    ok(await page.isVisible(".netbar") && !(await page.$("#start-err")), "no connection in the open catalogue: the banner at the top");
    await page.unroute(API);
    await page.route(API, async (route) => { const [st, j] = handle(JSON.parse(route.request().postData() || "{}"), []); await route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(j) }); });
    await page.click("#main .err-panel .btn"); await page.waitForSelector(".cards .card");
    ok(!(await page.isVisible(".netbar")), "and the banner goes when the line is back");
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
    ok(cols === 2, name + ": cards per row", cols);
    const small = await page.$$eval("header button, header a, .listbar button, .listbar select, .listbar input", (ns) => ns.filter((n) => n.offsetParent).filter((n) => n.getBoundingClientRect().height < 44).map((n) => n.className + ":" + Math.round(n.getBoundingClientRect().height)));
    ok(small.length === 0, name + ": tap targets at least 44px high", small);
    await openFilters(page);
    const sheet = await page.$eval(".sheet", (s) => s.getBoundingClientRect());
    ok(name === "phone" ? sheet.width >= 389 : sheet.width === 560, name + ": the filters sheet fits", sheet);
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
    ok(bg === "rgb(255, 255, 255)", "light page background", bg);
    ok(await count(page, "header.kit-head [aria-label='Switch between light and dark']") === 0, "no theme switch in the header");
    await ctx.close();
  }

  // ------------------------------------------------- the house look (guideline v4)
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1850, height: 1000 } });
    await unlock(page); await page.waitForSelector(".cards .card");
    ok(!/UZS\b/.test(BUILT.replace(/\bfmtUZS\b/g, "")), "money is so'm or сум: UZS is nowhere in the built page");
    // every box and button on screen: no round corner, no shadow, and no colour outside the house's own
    // (a colour's dot shows the metal itself)
    const off = () => page.evaluate(() => {
      const known = ["0, 0, 0", "255, 255, 255", "8, 41, 102", "0, 26, 74", "91, 100, 120", "143, 168, 204", "211, 220, 233", "238, 241, 247", "140, 47, 47"];
      const bad = new Set();
      for (const n of document.querySelectorAll("body *")) {
        if (!n.getClientRects().length || n.closest("svg, #print, .dot")) continue;
        const c = getComputedStyle(n), who = n.tagName.toLowerCase() + "." + n.className;
        if (parseFloat(c.borderTopLeftRadius) || parseFloat(c.borderBottomRightRadius)) bad.add(who + " round");
        if (c.boxShadow !== "none") bad.add(who + " shadow");
        for (const k of ["color", "backgroundColor", "borderTopColor"]) if ((k !== "borderTopColor" || parseFloat(c.borderTopWidth)) && (k !== "color" || n.textContent.trim()) && !/, 0\)$/.test(c[k]) && !known.some((x) => c[k].startsWith("rgb(" + x) || c[k].startsWith("rgba(" + x))) bad.add(who + " " + k + " " + c[k]);
      }
      return [...bad];
    });
    const m = MODELS.find((x) => x.in_stock);
    for (const [where, sel] of [["#/", ".cards .card"], ["#/brands", ".tile"], ["#/list", ".cards .card"], ["#/model/" + m.model_id, ".mp-top"], ["#/selection?p=" + m.model_id, ".sel-row"], ["#/reports", ".frame.rep, .empty"]]) {
      await page.goto(PAGE + where); await page.waitForSelector(sel); await settle(page);
      const x = await off();
      ok(x.length === 0, "look " + where.split("?")[0] + ": square, flat, the house colours only", x);
      const w = await page.evaluate(() => { const r = document.querySelector("main").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), document.documentElement.clientWidth]; });
      ok(w[0] === 0 && w[1] === w[2], "look " + where.split("?")[0] + ": the page takes the whole width at 1850", w);
    }
    // client view is one tap above the grid at every width; its words show where there is room
    for (const [w, words] of [[390, false], [768, false], [1100, true], [1850, true]]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card"); await settle(page);
      const b = await page.evaluate(() => { const n = document.querySelector(".listbar .client-on"), r = n.getBoundingClientRect(); return { name: n.getAttribute("aria-label"), w: r.width, h: r.height, above: r.bottom <= document.querySelector(".cards").getBoundingClientRect().top }; });
      ok(b.name === "Show to a client" && b.w >= 44 && b.h >= 44 && b.above && (b.w > 60) === words, `client view ${w}: a 44 px button above the grid`, b);
    }
    await page.click(".listbar .client-on"); await settle(page);
    ok(await clientBar(page) && await count(page, ".client-on") === 0, "one tap turns client view on, and the button goes");
    await leaveClient(page); await settle(page);
    // the words of stock: slate (Damaged in the alert red), an icon for Reserved and In transit only
    const words = await page.evaluate(() => Object.keys(STOCK_WORD).map((k) => { const n = stockWord(k); document.querySelector("main").append(n); const r = [k, n.textContent, !!n.querySelector("svg"), getComputedStyle(n).color]; n.remove(); return r; }));
    ok(words.every(([k, t, icon, c]) => t && icon === (k === "reserved" || k === "transit") && c === (k === "damaged" ? "rgb(140, 47, 47)" : "rgb(91, 100, 120)")), "stock words are slate, Damaged in the alert red, with an icon for Reserved and In transit only", words);
    // a notice goes by itself, an error stays until it is closed
    await page.evaluate(() => toast("Done."));
    ok(await page.isVisible("#toast.show") && await count(page, "#toast button") === 0, "a notice shows, with nothing to press");
    await page.waitForSelector("#toast:not(.show)", { state: "attached", timeout: 5000 });
    await page.evaluate(() => toast("It failed.", true));
    await page.waitForTimeout(3600);
    ok(await page.isVisible("#toast.show.err"), "an error is still there after 3.6 seconds");
    await page.evaluate(() => { kitConfirm({ title: "Zz?", ok: "Zz it", lang: "en" }); });
    await page.waitForSelector(".kit-dlg");
    ok(await page.isHidden("#toast .toast-x") && await page.isVisible("#toast.show.err"), "while a question is open an error stays but shows no button to tap");
    await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".kit-dlg"));
    await page.click("#toast .toast-x");
    ok(await count(page, "#toast.show") === 0 && await count(page, "#toast button") === 0, "and goes when it is closed");
    // a list that does not load: what failed, and the same thing asked again
    const down = (route) => (route.request().postData() || "").includes('"reference"') ? route.fallback() : route.fulfill({ status: 500, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "The service is resting." }) });
    await page.route(API, down);
    await page.goto(PAGE + "#/list?q=zzz"); await page.waitForSelector(".err-panel");
    const p = await page.evaluate(() => { const n = document.querySelector(".err-panel"); return { role: n.getAttribute("role"), text: n.textContent, left: getComputedStyle(n).borderLeftColor }; });
    ok(p.role === "alert" && p.text.includes("Could not load this page.") && p.text.includes("The service is resting.") && p.left === "rgb(140, 47, 47)", "a list that fails: the error panel says what failed", p);
    await page.unroute(API, down);
    await page.click(".err-panel .btn"); await page.waitForFunction(() => !document.querySelector(".err-panel") && document.querySelector(".listbar"));
    ok(true, "and Try again asks for the list again");
    ok(errors.length === 0, "look: no script errors", errors);
    await ctx.close();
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
    for (const [w, want] of [[1024, "brand,rule,title,person,lock,burger"], [768, "brand,rule,title,lock,burger"], [390, "brand,title,burger"]]) {
      await page.setViewportSize({ width: w, height: 800 }); await settle(page);
      ok((await barParts(page)) === want, `staff ${w}: the bar holds ` + want, await barParts(page));
      const g = await barRow(page);
      ok(g.h === 56 && g.inside && g.sw, `staff ${w}: one 56 px row, nothing sideways`, g);
      const look = await barLook(page);
      ok(look.length === 0, `staff ${w}: the bar's controls are 44 px and square, and no rule gives them a radius`, look);
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await settle(page);
    ok(!(await page.$("header.kit-head [id]")), "staff: nothing in the bar carries an id (the bar is built again with every page)");
    ok(await page.textContent("header.kit-head [data-part=person]") === "Tester", "staff 1024: the person is in the bar");
    ok((await page.getAttribute("header.kit-head a[data-part=title]", "href")) === "#/" && (await page.getAttribute("header.kit-head a[data-part=brand]", "href")) === "../", "staff: the wordmark goes to the tools home, the name to the catalogue's start");
    // the menu: the catalogue's sections
    await openMenu(page);
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    ok((await secs()) === "Home*,Brands,Category,Collections,To order,Error reports", "menu: this tool's sections, the start current", await secs());
    const sw = await page.$$eval("#kit-menu [data-part=switches] .kit-hbtn", (ns) => ns.map((n) => n.tagName + ":" + (n.getAttribute("aria-label") || "") + ":" + (n.getAttribute("href") || "") + ":" + n.textContent.trim()));
    ok(sw.join("|") === "A:Selection:#/selection:Selection|BUTTON:Show to a client::Show to a client|BUTTON:Hide amounts::Hide amounts", "menu 1024: the selection, client view and hide amounts are here, spelled out", sw);
    ok(await count(page, "#kit-menu [data-part=switches]") === 1, "menu 1024: once, under one heading");
    ok((await barLook(page)).length === 0, "menu 1024: 44 px, square", await barLook(page));
    await page.click("#kit-menu [data-part=sections] a >> text=Brands"); await settle(page);
    ok(!(await page.$("#kit-menu")) && (await page.evaluate(() => location.hash)) === "#/brands" && await count(page, ".tile") > 0, "menu: a section chosen opens it, and the menu closes");
    await openMenu(page);
    ok((await secs()) === "Home,Brands*,Category,Collections,To order,Error reports", "menu: the section shown is marked", await secs());
    await page.keyboard.press("Escape");
    // a phone: the same menu
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page);
    await openMenu(page);
    const msw = await page.$$eval("#kit-menu [data-part=switches] .kit-hbtn", (ns) => ns.filter((n) => n.getClientRects().length).map((n) => n.textContent.trim()));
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
    ok(await page.evaluate(() => !S.client) && !(await clientBar(page)) && await count(page, "header.kit-head .kit-burger") === 1, "client: one tap on the leave button leaves client view");
    ok(errors.length === 0, "bar: no script errors", errors);
    await ctx.close();
  }
};
