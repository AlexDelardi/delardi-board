// One card per design: the card, the buttons for its versions, the client's view of it, the switch.
//   node qa/test.js folds
const { ok, quiet, open, unlock, count, settle, said, openFilters, setLangUI, menuSwitch, PAGE, API, setHeld, setFolds, FOLD_OF, MODELS } = require("../page");

module.exports = async (browser) => {
  setHeld("new"); setFolds("on");
  const list = (q) => PAGE + "#/list?avail=all&q=" + (q || "Fold");
  const card = (id) => ".card[href='#/model/" + encodeURIComponent(id) + "']";
  const texts = (page, sel) => page.$$eval(sel, (n) => n.map((x) => x.textContent.replace(/\u00a0/g, " ")));
  const W = (i) => "FA901#." + String(i).padStart(2, "0") + ".3W";
  const shows = (page, id) => page.waitForFunction((x) => S.model && S.model.id === x && S.model.data && !document.querySelector(".mp-versions[aria-busy]"), id);
  const model = async (page, id) => { await page.goto(PAGE + "#/model/" + encodeURIComponent(id)); await shows(page, id); };

  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // ------------------------------------------------ the list and its cards
    await page.goto(list()); await page.waitForSelector(".card");
    const ids = await page.$$eval(".cards .card", (n) => n.map((x) => x.of));
    ok(ids.length === 4 && await said(page, ".count-line > span") === "4 models", "folds: a card per design, and the count says so", [ids, await said(page, ".count-line")]);
    const f2 = log.filter((b) => b.action === "list" && b.filter_version === 2).at(-1), hyd = log.filter((b) => b.action === "list" && !b.filter_version).at(-1);
    ok(f2.folds === true && !("offered" in f2) && hyd.folds === true, "folds: staff's page asks for designs, sold out with the rest", [f2, hyd]);
    ok(await said(page, card(W(0)) + " .versions") === "0.10 to 2.00 ct, 2 golds", "folds: the line under the name", await said(page, card(W(0)) + " .versions"));
    ok((await said(page, card(W(0)) + " .price")) === "from 10 000 000 so'm", "folds: from the lowest price in stock", await said(page, card(W(0)) + " .price"));
    ok(await said(page, card(W(0)) + " .ref") === W(0), "folds: a search names the reference", await said(page, card(W(0)) + " .ref"));
    const eb = ids.find((x) => x.startsWith("FB902")), st = ids.find((x) => x.startsWith("FC903")), gone = ids.find((x) => x.startsWith("FD904"));
    ok(await said(page, card(eb) + " .versions") === "2 golds" && await said(page, card(eb) + " .price") === "from 14 000 000 so'm", "folds: a sold-out gold is neither counted nor priced", await texts(page, card(eb) + " .b > *"));
    ok(await said(page, card(st) + " .versions") === "3 strap colours", "folds: straps", await said(page, card(st) + " .versions"));
    ok(await page.$eval(card(gone), (n) => n.classList.contains("out")) && await count(page, card(gone) + " .versions") === 0, "folds: a design with nothing left is sold out and offers no choice");
    await page.goto(PAGE + "#/list?avail=all&brand=Castellane&metal=yellow_gold"); await page.waitForSelector(".card[href*='FA901']");
    ok(await said(page, ".card[href*='FA901'] .price") === "from 44 000 000 so'm" && await said(page, ".card[href*='FA901'] .ref") === "FA901", "folds: a filter opens the version it fits, with its price; the card names the design", await texts(page, ".card[href*='FA901'] .b > *"));
    await page.goto(PAGE + "#/list?avail=out&q=Fold"); await page.waitForSelector(".card");
    ok(await count(page, ".cards .card") === 1, "folds: under Sold out only what is gone altogether");
    // the panel's counts are of designs
    await page.goto(list()); await page.waitForSelector(".card"); await openFilters(page);
    ok(await said(page, ".sheet footer .btn.primary") === "Show 4" && log.filter((b) => b.action === "facets").at(-1).folds === true, "folds: the panel counts designs", await said(page, ".sheet footer .btn.primary"));
    await page.keyboard.press("Escape");

    // ------------------------------------------------ the buttons
    await model(page, W(0));
    ok((await texts(page, ".mp-axis .lbl")).join() === "Gold,Carat", "folds: a row for each difference", await texts(page, ".mp-axis .lbl"));
    ok((await texts(page, "#fold-gold .chip")).join() === "White gold,Yellow gold", "folds: the golds", await texts(page, "#fold-gold .chip"));
    const opts = await texts(page, "#fold-carat option");
    ok(opts.length === 11 && opts[0] === "0.10 ct" && opts.includes("0.20 ct · to order") && opts.includes("0.30 ct · in transit") && opts.includes("0.70 ct · reserved") && opts.includes("0.50 ct, VS") && opts.includes("0.60 ct · yellow gold") && !opts.some((x) => x.startsWith("1.00")),
      "folds: many carats are a list; each says what it is; the sold-out one is not in it", opts);
    ok(await said(page, ".mp-price") === "10 000 000 so'm", "folds: the version's own price", await said(page, ".mp-price"));
    await page.selectOption("#fold-carat", { label: "0.50 ct" }); await shows(page, W(6));
    ok(page.url().includes(encodeURIComponent(W(6))) && await said(page, ".mp-price") === "70 000 000 so'm" && (await said(page, ".mp-sub")).includes(W(6)), "folds: another carat: its address, price and reference", [page.url(), await said(page, ".mp-price")]);
    ok(await page.evaluate(() => document.activeElement.id) === "fold-carat", "folds: the focus stays on the list");
    await page.click("#fold-gold .chip:has-text('Yellow gold')"); await shows(page, "FA901#.21.3Y");
    ok(await page.$eval("#fold-carat", (n) => n.selectedOptions[0].textContent) === "0.50 ct" && await page.evaluate(() => document.activeElement.textContent) === "Yellow gold", "folds: another gold keeps the carat", await page.$eval("#fold-carat", (n) => n.selectedOptions[0].textContent));
    await page.selectOption("#fold-carat", { label: "2.00 ct · white gold" }); await shows(page, W(9));
    ok(await page.$eval("#fold-gold [aria-pressed=true]", (n) => n.textContent) === "White gold", "folds: a carat there is in one gold only opens in it");
    const asked = log.filter((b) => b.action === "model").length;
    await page.selectOption("#fold-carat", { label: "0.10 ct" }); await shows(page, W(0));
    ok(log.filter((b) => b.action === "model").length === asked, "folds: a version seen already is not asked for again");
    // borrowed: the setting, never the carat
    ok((await texts(page, ".spec")).some((x) => x.startsWith("Setting") && x.includes("Lent setting")) && (await texts(page, ".spec")).some((x) => x.startsWith("Total carat weight") && x.includes("0.1")), "folds: the setting comes from a sister, the carat is its own", await texts(page, ".spec"));
    // who bought it
    ok((await texts(page, "#buyers-which button")).join() === "This version (1),All versions (2)" && await count(page, ".buyer") === 1, "folds: this version's buyers first", await texts(page, "#buyers-which button"));
    await page.click("#buyers-which button:has-text('All versions')");
    ok(await count(page, ".buyer") === 2 && (await said(page, ".buyer")).includes("Zz Other Version Buyer") && (await said(page, ".buyer")).includes("White gold, 0.50 ct"), "folds: then those of every version, with which one", await texts(page, ".buyer"));
    ok(!(await texts(page, ".rel .nm")).includes("Fold FA901"), "folds: a sister is not a matching piece");
    // a sold-out version opened by its reference is there while it is open
    await model(page, W(8));
    ok((await texts(page, "#fold-carat option")).includes("1.00 ct · sold out"), "folds: a sold-out version has its place while it is open");
    // straps: two with one name are told apart, the shared word is left out
    await model(page, "FC903#100.00");
    ok((await texts(page, "#fold-strap .chip")).join() === "Black,Ice blue,White 1,White 2", "folds: strap colours", await texts(page, "#fold-strap .chip"));
    await setLangUI(page, "ru");
    ok((await texts(page, "#fold-strap .chip")).join() === "Белый 1,Белый 2,Голубой,Чёрный" && await said(page, ".mp-axis .lbl") === "Цвет ремешка", "folds: in Russian", await texts(page, "#fold-strap .chip"));
    await page.goto(list()); await page.waitForSelector(".card");
    ok(await said(page, card(W(0)) + " .versions") === "0.10–2.00 кт, Цветов золота: 2", "folds: the card's line in Russian", await said(page, card(W(0)) + " .versions"));
    await setLangUI(page, "en");
    // opened recently: one card for a design, however many versions were looked at
    await page.goto(PAGE + "#/"); await page.waitForFunction(() => S.recent && S.recent.rows);
    ok((await page.evaluate(() => S.recent.rows.map((m) => m.model_id.slice(0, 5)))).join() === "FC903,FA901", "folds: a design stands once under Opened recently", await page.evaluate(() => S.recent.rows.map((m) => m.model_id)));

    // ------------------------------------------------ slow answers, and none
    await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked);   // nothing kept from before
    await model(page, W(0));
    const held = {}; let broken = null;
    await page.route(API, async (route) => {
      const b = JSON.parse(route.request().postData() || "{}");
      if (b.action === "model" && b.model_id === broken) return route.abort("internetdisconnected");
      if (b.action === "model" && b.model_id in held) await new Promise((go) => { held[b.model_id] = go; });
      return route.fallback();
    });
    held[W(1)] = null; held[W(3)] = null;
    const asking = (id) => page.waitForRequest((r) => r.url() === API && (r.postData() || "").includes(JSON.stringify(id)));
    let sent = asking(W(1)); await page.selectOption("#fold-carat", { label: "0.15 ct" }); await sent;
    ok(await page.getAttribute(".mp-versions", "aria-busy") === "true" && await said(page, ".mp-price") === "10 000 000 so'm", "folds: the page stays as it is while a version loads");
    sent = asking(W(3)); await page.selectOption("#fold-carat", { label: "0.25 ct" }); await sent; await settle(page);
    held[W(3)](); await shows(page, W(3));
    held[W(1)](); await settle(page);
    ok(await page.evaluate(() => S.model.id) === W(3) && await said(page, ".mp-price") === "40 000 000 so'm", "folds: a late answer does not take the page from the version pressed last", await said(page, ".mp-price"));
    delete held[W(1)]; delete held[W(3)];
    broken = W(5);
    await page.selectOption("#fold-carat", { label: "0.40 ct" }); await page.waitForSelector(".mp-versions:not([aria-busy])"); await settle(page);
    ok(await page.evaluate(() => S.model.id) === W(3) && await page.$eval("#fold-carat", (n) => n.selectedOptions[0].textContent) === "0.25 ct" && await said(page, ".mp-price") === "40 000 000 so'm",
      "folds: no answer: the page and its list say the version that is shown", await page.$eval("#fold-carat", (n) => n.selectedOptions[0].textContent));
    broken = null;
    // left for the list while a version loads: the list stays
    held[W(6)] = null; sent = asking(W(6)); await page.selectOption("#fold-carat", { label: "0.50 ct" }); await sent;
    await page.evaluate(() => { location.hash = "#/list?avail=all&q=Fold"; }); await page.waitForSelector(".cards .card");
    held[W(6)](); await settle(page);
    ok(page.url().includes("#/list") && await count(page, ".cards .card") === 4, "folds: a version that comes after the page was left changes nothing", page.url());
    // left, and the same design opened again before the old answer comes
    delete held[W(6)]; held[W(7)] = null;
    await model(page, W(0)); sent = asking(W(7)); await page.selectOption("#fold-carat", { label: "0.70 ct · reserved" }); await sent;
    await page.evaluate(() => { location.hash = "#/list?avail=all&q=Fold"; }); await page.waitForSelector(".cards .card");
    await page.goto(PAGE + "#/model/" + encodeURIComponent(W(0))); await page.waitForSelector(".mp-versions");
    held[W(7)](); await settle(page);
    ok(await page.evaluate(() => S.model.id) === W(0), "folds: a version pressed before the page was left does not come back to it", await page.evaluate(() => S.model.id));
    delete held[W(7)];
    // an error report opened while a version loads: it stays about the version on screen
    held[W(4)] = null; sent = asking(W(4)); await page.selectOption("#fold-carat", { label: "0.30 ct · in transit" }); await sent;
    await page.click("button:has-text('Report an error')"); await page.waitForSelector("#layer [role=dialog]");
    held[W(4)](); await settle(page);
    ok(await page.evaluate(() => S.model.id) === W(0) && await page.$eval("#fold-carat", (n) => n.selectedOptions[0].textContent) === "0.10 ct" && await page.getAttribute(".mp-versions", "aria-busy") === null, "folds: a report open: the version under it does not change", await page.evaluate(() => S.model.id));
    await page.keyboard.press("Escape"); await settle(page); delete held[W(4)];
    // the bookmark of a design: any version of it in the selection
    await model(page, W(6)); await page.click(".pick-page"); await page.goto(list()); await page.waitForSelector(".card");
    const pick = ".cards > :has(.card[href*='FA901']) .pick, .card[href*='FA901'] .pick";
    ok(await page.getAttribute(pick, "aria-pressed") === "true", "folds: the design's card is marked for a version in the selection");
    await page.evaluate((id) => { S.cartDisc[id + "~" + id] = 10; }, W(6));
    await page.click(pick);
    ok(await page.evaluate(() => S.cart.length + Object.keys(S.cartDisc).length) === 0 && await page.getAttribute(pick, "aria-pressed") === "false", "folds: and a press takes it out, with its discount");
    // helpers: the version a matching piece shows; the price of a card whose own version has none
    const w = await page.evaluate(() => {
      const f = (id) => ({ fold_id: 1, design_no: "Z", versions: [{ model_id: "A", in_stock: true, price_min_uzs: null, price_max_uzs: null }, { model_id: "B", in_stock: true, price_min_uzs: 10000000, price_max_uzs: 10000000 }] });
      return { rel: onePerDesign([{ model_id: "O", fold: f() }, { model_id: "I", in_stock: true, fold: f() }], true).map((m) => m.model_id).join(), rec: onePerDesign([{ model_id: "O", fold: f() }, { model_id: "I", in_stock: true, fold: f() }]).map((m) => m.model_id).join(),
        price: cardPrice({ model_id: "A", in_stock: true, fold: f() }) };
    });
    ok(w.rel === "I" && w.rec === "O" && /^from 10/.test(w.price), "folds: a matching piece is the version that can be had; a sister's price says from", w);
    quiet(errors, "folds, staff");
    await ctx.close();
  }

  // ------------------------------------------------ the client's view
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page); await model(page, W(0));
    await menuSwitch(page, "Show to a client"); await page.waitForSelector("header.kit-client"); await shows(page, W(0));
    ok(await count(page, "#fold-gold .chip") === 2 && await count(page, "#fold-carat") === 1, "folds: a client can choose a version");
    ok(!(await texts(page, "#fold-carat option")).some((x) => /reserved|sold/i.test(x)), "folds: a client is not told what is reserved or sold", await texts(page, "#fold-carat option"));
    const seen = await page.evaluate(() => document.querySelector("main").innerText);
    ok(!seen.includes("FA901") && !seen.includes("Zz ") && !seen.includes("All versions"), "folds: no reference and no buyer in the client's view");
    await page.selectOption("#fold-carat", { label: "0.50 ct" }); await shows(page, W(6));
    ok(!(await page.evaluate(() => document.querySelector("main").innerText)).includes("FA901"), "folds: nor on the version opened there");
    await page.goto(list()); await page.waitForSelector(".card");
    const b = log.filter((x) => x.action === "list" && x.filter_version === 2).at(-1);
    ok(b.folds === true && b.offered === true && await count(page, ".cards .card") === 3, "folds: a client's list leaves out what cannot be had", [b, await count(page, ".cards .card")]);
    ok(!(await texts(page, ".cards")).join().match(/F[A-D]90\d#/), "folds: no reference on a client's card");
    // a strap's text that names the brand; a carat nobody wrote down
    const strap = MODELS.find((m) => m.model_id === "FC903#100.03"), f = FOLD_OF[strap.model_id].label, was = f.strap; f.strap = "Castellane ice blue rubber";
    await page.evaluate(() => { S.model = null; }); await model(page, "FC903#100.00");
    ok((await texts(page, "#fold-strap .chip")).join() === "Black,Colour 4,White 1,White 2", "folds: a client's strap button does not name the brand", await texts(page, "#fold-strap .chip"));
    f.strap = was;
    const g = FOLD_OF[W(1)].label, ct = g.carat; delete g.carat; await model(page, W(0));
    const o = await texts(page, "#fold-carat option"); g.carat = ct;
    ok(o.includes("Carat on request") && !o.some((x) => /on file/.test(x)), "folds: nor does it talk of files", o);
    // left while a held design is open: the reasons asked for again do not put another version on the page
    await model(page, W(0)); let free;
    await page.route(API, async (route) => { const q = JSON.parse(route.request().postData() || "{}"); if (q.action === "model" && q.model_id === W(0) && !free) await new Promise((go) => { free = go; }); return route.fallback(); });
    await page.click("header.kit-head [data-part=leave]"); await page.waitForFunction(() => !S.client); await settle(page);
    await page.selectOption("#fold-carat", { label: "0.50 ct" }); await shows(page, W(6)); free(); await settle(page);
    ok(await page.evaluate(() => S.model.data.model.model_id) === W(6) && await said(page, ".mp-price") === "70 000 000 so'm", "folds: client view left: a late answer does not change the version", await said(page, ".mp-price"));
    quiet(errors, "folds, client");
    await ctx.close();
  }

  // ------------------------------------------------ a floor login: the count, no names
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page, "5678"); await model(page, W(0));
    ok(!(await page.evaluate(() => document.body.innerText)).includes("Zz "), "folds: a floor login sees no buyer's name");
    quiet(errors, "folds, floor");
    await ctx.close();
  }

  // ------------------------------------------------ on a phone
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 844 }, touch: true, mobile: true });
    await unlock(page);
    for (const id of [W(0), "FB902#W", "FC903#100.00"]) {
      await model(page, id);
      const r = await page.evaluate(() => ({ side: document.documentElement.scrollWidth <= innerWidth, small: [...document.querySelectorAll(".mp-versions select, .mp-versions button")].filter((n) => n.getBoundingClientRect().height < 43.5).length,
        font: [...document.querySelectorAll(".mp-versions select")].map((n) => parseFloat(getComputedStyle(n).fontSize)) }));
      ok(r.side && r.small === 0 && r.font.every((x) => x >= 16), "folds: on a phone nothing sideways, every target 44 px, no zoom on the list: " + id, r);
    }
    await page.goto(list()); await page.waitForSelector(".card");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "folds: nor the cards");
    quiet(errors, "folds, phone");
    await ctx.close();
  }

  // ------------------------------------------------ switched off, and a service from before
  for (const mode of ["off", false]) {
    setFolds(mode);
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    await page.goto(mode ? list() : PAGE + "#/list?avail=all"); await page.waitForSelector(".card");
    ok(log.every((b) => b.folds === undefined && b.offered === undefined), "folds " + mode + ": nothing about folds is asked");
    ok(await count(page, ".card .versions") === 0, "folds " + mode + ": no line on a card");
    if (mode) {
      ok((await page.$$eval(".cards .card", (n) => n.length)) > 4, "folds off: a card per reference, as before");
      await model(page, W(0));
      ok(await count(page, ".mp-versions") === 0, "folds off: no version buttons");
    }
    quiet(errors, "folds " + mode);
    await ctx.close();
  }
  // switched off while a page is open: its next answers have no folds, and it stands
  {
    setFolds("on");
    const { ctx, page, errors } = await open(browser);
    await unlock(page); await model(page, W(0));
    setFolds("off");
    await page.selectOption("#fold-carat", { label: "0.50 ct" });
    await page.waitForFunction((x) => S.model.id === x && !document.querySelector(".mp-versions"), W(6));
    ok(await said(page, ".mp-price") === "70 000 000 so'm", "folds: switched off meanwhile: the version opens as a card of its own");
    quiet(errors, "folds, switched off");
    await ctx.close();
  }
  setFolds(false); setHeld(false);
};
