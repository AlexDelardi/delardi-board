// The design page: facts, colours, photos, who bought it, to order, the way back.
//   node qa/test.js design
const { ok, open, unlock, count, said, settle, lastF, setLangUI, PAGE, API, shipped, MODELS, quiet, menuSwitch } = require("../page");

module.exports = async (browser) => {
  // ------------------------------------ amounts, the design page
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // --------------------------------------------------- amounts, model
    await page.goto(PAGE + "#/list?brand=Montvert"); await page.waitForSelector(".cards .card");
    await menuSwitch(page, "Hide amounts");
    ok((await page.textContent(".card .price")) === "•••", "the eye hides the prices");
    ok(await page.evaluate(() => localStorage.getItem("cat_hide_amounts") === "1"), "the device remembers hidden amounts");
    await menuSwitch(page, "Show amounts");
    const firstId = await page.$eval(".cards .card", (a) => decodeURIComponent(a.getAttribute("href").split("/").pop()));
    await page.click(".cards .card >> nth=0"); await page.waitForSelector(".mp-top");
    ok(log.at(-1).action === "model" && log.at(-1).model_id === firstId, "a card opens its model", log.at(-1));
    ok(await count(page, ".crumbs") === 0 && await count(page, ".mp-back") === 1 && await page.isVisible(".facts a.fact-link:has-text('Montvert')"), "one way back, no trail; the brand opens its list from the facts");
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
    ok((await count(page, ".facts .fact")) === 8, "eight crucial facts at the top (the brand among them)");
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
    ok(await count(page, ".rels a.rel") > 0 && await count(page, ".rels .stock, .rels .pick") === 0, "matching pieces are listed");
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
    await menuSwitch(page, "Hide amounts");
    ok((await page.textContent(".buyer >> nth=1 >> .b-price")).includes("•••"), "the eye button hides what was paid");
    await menuSwitch(page, "Show amounts");
    ok(!(await page.textContent("main")).includes("SN" + ring.model_id), "serial numbers are not on the page");
    ok(await count(page, ".mp-gallery .g-strip img") === 2, "the colour on screen shows its own photos", await count(page, ".mp-gallery .g-strip img"));
    ok(await count(page, ".g-thumb") === 2, "one thumbnail per photo");
    ok((await page.getAttribute(".g-strip img >> nth=0", "src")).startsWith("https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/"), "photos come from the catalogue's storage");
    await page.click(".g-thumb >> nth=1"); await page.waitForTimeout(600);
    ok(await page.getAttribute(".g-thumb >> nth=1", "aria-current") === "true", "a thumbnail moves the gallery");
    // one photo in a fixed frame: nothing in the page scrolls sideways; the arrows and a swipe change it, a scroll down the page or a pinch does not
    const seen = () => page.$$eval(".g-strip img", (n) => n.map((x) => getComputedStyle(x).visibility === "visible"));
    ok(JSON.stringify(await seen()) === "[false,true]" && await page.$eval(".g-strip", (n) => n.scrollWidth === n.clientWidth && getComputedStyle(n).overflowX === "visible"), "gallery: one photo is seen, in a frame that does not scroll", await seen());
    await page.focus(".g-strip"); await page.keyboard.press("ArrowLeft"); ok((await seen())[0], "gallery: the left arrow goes back a photo");
    await page.keyboard.press("ArrowLeft"); ok((await seen())[0], "gallery: and stops at the first");
    const swipe = (x0, y0, x1, y1, fingers = 1) => page.$eval(".g-strip", (n, [x0, y0, x1, y1, fingers]) => {
      const t = (x, y, id) => ({ identifier: id, clientX: x, clientY: y }), ev = (type, o) => n.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), o));
      ev("touchstart", { touches: Array.from({ length: fingers }, (_, i) => t(x0 + i * 50, y0, i)) }); ev("touchend", { changedTouches: [t(x1, y1, 0)], touches: [] });
    }, [x0, y0, x1, y1, fingers]);
    await swipe(300, 200, 100, 200, 2); await swipe(300, 200, 240, 500); await swipe(300, 200, 280, 200);
    ok((await seen())[0], "gallery: two fingers, a scroll and a touch change nothing");
    await page.evaluate(() => { window.__vv = Object.getOwnPropertyDescriptor(window, "visualViewport"); Object.defineProperty(window, "visualViewport", { configurable: true, value: { scale: 2.5 } }); });
    await swipe(300, 200, 100, 200); ok((await seen())[0], "gallery: on a zoomed page a finger moves the photo, not to the next one");
    await page.evaluate(() => Object.defineProperty(window, "visualViewport", window.__vv));
    await swipe(300, 200, 200, 210); ok((await seen())[1] && await page.getAttribute(".g-thumb >> nth=1", "aria-current") === "true", "gallery: a swipe to the left shows the next photo");
    await swipe(200, 200, 300, 210); ok((await seen())[0], "gallery: a swipe to the right goes back");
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
    const names = await page.evaluate(() => ["none", "No stones", "Без камней", "", "tourmaline"].map((x) => namesStone(x)));
    ok(names.join() === "false,false,false,false,true", "only a real stone's name undoes the single line", names);
    // v13: a spec row that does not apply to the kind of piece is dropped when empty
    const earr = MODELS.find((m) => m.retail_category === "earrings" && m.in_stock);
    await page.goto(PAGE + "#/model/" + earr.model_id); await page.waitForSelector(".mp-top");
    ok(!(await page.textContent(".spec-grid")).includes("Ring size"), "ring size is not shown on earrings");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".spec-grid")).includes("Ring size"), "ring size is shown on a ring");
    // v8: in transit
    await page.goto(PAGE + "#/model/" + shipped.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.transit"), "a model on its way says In transit");
    ok((await page.textContent(".mp-stock")).includes("2 in transit") && (await page.textContent(".mp-stock")).includes("Shipped 14.10.2026"), "the model page counts the pieces on their way and the shipping date", await page.textContent(".mp-stock"));
    ok(!(await page.textContent(".mp-stock")).includes("Sold out"), "in transit is not sold out");
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".mp-stock")).includes("В пути"), "in transit in Russian");
    await setLangUI(page, "en"); await settle(page);
    quiet(errors, "the design page");
    await ctx.close();
  }

  // -------------------------------- the price among the colours, the marks, the layout
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const text = (sel) => page.textContent(sel).then((t) => t.replace(/\u00a0/g, " ").trim());
    const go = async (h) => { await page.goto(PAGE + "#/model/" + h); await page.waitForSelector(".mp-top"); };
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock), low = ring.price_min_uzs / 1e6;
    await go(ring.model_id);
    ok(await text(".mp-price") === `from ${low} 000 000 so'm`, "colours in stock at two prices: from the lower one", await text(".mp-price"));
    await page.click(".mp-colour >> nth=1"); await settle(page);
    ok(await text(".mp-price") === `${low + 1} 000 000 so'm`, "the colour chosen shows its own price", await text(".mp-price"));
    ok(await page.evaluate(() => document.activeElement.matches(".mp-colour[aria-pressed=true]")), "the focus stays on the colour chosen");
    await page.click(".mp-colour >> nth=0"); await settle(page);
    ok(await text(".mp-price") === `${low} 000 000 so'm`, "back on the first colour: its own price, no from", await text(".mp-price"));
    await page.click(".mp-colour >> nth=2"); await settle(page);
    ok(await text(".mp-price") === `${low + 2} 000 000 so'm`, "a colour sold out shows its own price too", await text(".mp-price"));
    await go(ring.model_id); await setLangUI(page, "ru"); await settle(page);
    ok(await text(".mp-price") === `от ${low} 000 000 сум`, "from, in Russian", await text(".mp-price"));
    await setLangUI(page, "en"); await settle(page);
    await menuSwitch(page, "Hide amounts");
    ok(await text(".mp-price") === "•••", "the eye hides a from price whole");
    await menuSwitch(page, "Show amounts");
    await go("ZZ0004");
    ok(await text(".mp-price") === "Recommended price 12 000 000 so'm", "one colour to order, the other sold out: no from", await text(".mp-price"));
    // a colour that cannot be had as the one shown can does not lower the price
    const z = MODELS.find((m) => m.model_id === "ZZ0003"), keep = { colours: z.colours, variant_count: z.variant_count };
    Object.assign(z, { variant_count: 2, colours: [{ variant_id: "ZZ0003-WG", colour_code: "WG", in_stock: true }, { variant_id: "ZZ0003-YG", colour_code: "YG", in_stock: false, to_order: true, order_price_uzs: 9_000_000 }] });
    await go("ZZ0003"); await page.reload(); await page.waitForSelector(".mp-top");
    ok(await text(".mp-price") === "20 000 000 so'm", "an order price of another colour is not a from price", await text(".mp-price"));
    Object.assign(z, keep);

    // the marks: a word, and why on a tap
    await go(ring.model_id);
    const marks = await page.$$eval(".spec .unv", (ns) => ns.map((n) => n.textContent + "|" + n.getAttribute("aria-label")));
    ok(marks.join("; ") === "Check|Check: The brand's page and Colibri differ — check the piece; TBC|TBC: Not yet confirmed", "a mark is a word", marks);
    await page.click(".spec .unv.conflict");
    ok(await page.isVisible("#toast.show") && (await text("#toast")).startsWith("The brand's page and Colibri differ"), "a tap on the mark says why");

    // the layout: two columns from 900 px; no frame at the photo; everything 44 px to tap; nothing sideways
    const look = () => page.evaluate(() => {
      const cols = (s) => getComputedStyle(document.querySelector(s)).gridTemplateColumns.split(" ").length, edge = (n) => parseFloat(getComputedStyle(n).borderLeftWidth);
      return { top: cols(".mp-top"), body: cols(".mp-body"), rels: cols(".rels"), edges: [...document.querySelectorAll(".mp-photo, .g-strip")].map(edge).join(),
        flat: [...document.querySelectorAll(".mp-body > .col")].every((c) => [...c.children].every((n) => n.matches(".frame"))),
        order: [...document.querySelectorAll(".mp-body .col:first-child h2")].map((n) => n.textContent).join(), folded: !document.querySelector("details.owner").open,
        small: [...document.querySelectorAll("main a, main button, main summary")].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.width < 43.5 || b.height < 43.5); }).map((n) => n.className + ":" + n.textContent),
        side: document.documentElement.scrollWidth - innerWidth };
    });
    for (const [w, top, body, rels] of [[360, 1, 1, 2], [390, 1, 1, 2], [768, 1, 1, 2], [900, 2, 1, 3], [1024, 2, 1, 3], [1280, 2, 2, 4], [1850, 2, 2, 4]]) for (const l of ["en", "ru"]) for (const id of [ring.model_id, "ZZ0001"]) {
      await page.setViewportSize({ width: w, height: 900 }); await go(id); await page.evaluate((x) => setLang(x), l);
      const g = await look();
      ok(g.top === top && g.body === body && g.rels === rels && /^0(,0)*$/.test(g.edges) && g.flat && g.folded && !g.small.length && g.side <= 0, `the design page at ${w} ${l} ${id}`, g);
      ok(g.order === (l === "ru" ? "Для консультанта,Описание" : "For the advisor,Description"), `the description under the advisor's block at ${w} ${l}`, g.order);
    }
    quiet(errors, "the price, the marks, the layout");
    await ctx.close();
  }

  // -------------------------------- to order, on the design page
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // the design page
    await page.goto(PAGE + "#/model/ZZ0001"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-stock .stock.order")) === "To order" && await count(page, ".mp-stock .stock.out") === 0, "a marked colour without pieces says To order");
    ok((await page.textContent(".mp-order")).includes("Sizes to order: 50-60"), "the sizes to order", await page.textContent(".mp-order"));
    // facts that exist only once a piece is made: no empty row for them on a colour to order, and the ring size is chosen with the order
    const empty = await page.$$eval(".spec", (ns) => ns.filter((n) => n.querySelector(".tbc")).map((n) => n.querySelector("dt").textContent));
    ok(empty.length > 0 && !empty.some((t) => ["Certificate", "Ring size", "Total weight", "Colour / clarity"].includes(t)), "to order: no empty rows for what exists only once the piece is made", empty);
    ok((await page.textContent(".facts")).includes("Chosen when ordering"), "to order: the ring size is chosen when ordering", await page.textContent(".facts"));
    ok(/^Recommended price .*8 000 000/.test(await said(page, ".mp-price")), "its order price, as a recommended price", await page.textContent(".mp-price"));
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".mp-stock .stock.order")) === "Под заказ" && (await page.textContent(".mp-order")).includes("Размеры под заказ: 50-60"), "to order and its sizes in Russian", await page.textContent(".mp-order"));
    await setLangUI(page, "en"); await settle(page);
    await page.goto(PAGE + "#/model/ZZ0002"); await page.waitForSelector(".mp-top");
    ok(await count(page, ".mp-order") === 0, "no sizes line without sizes", await page.textContent(".mp-top"));
    ok((await page.textContent(".mp-price")) === "Price on request", "no order price reads Price on request", await page.textContent(".mp-price"));
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(".mp-price")) === "Цена по запросу", "Price on request in Russian");
    await setLangUI(page, "en"); await settle(page);
    await menuSwitch(page, "Hide amounts");
    ok((await page.textContent(".mp-price")) === "•••", "the eye hides Price on request on the design page");
    await menuSwitch(page, "Show amounts");
    await page.goto(PAGE + "#/model/ZZ0003"); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.in") && await count(page, ".mp-stock .stock.order") === 0 && (await said(page, ".mp-price")).includes("20 000 000"), "a marked colour with a piece keeps today's view and the piece price");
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
    ok((await page.textContent(".mp-order")).includes("14-18") && (await said(page, ".mp-price")).includes("12 000 000"), "the marked colour's own sizes and price");
    await page.click(".mp-colour >> nth=1"); await settle(page);
    ok(await count(page, ".mp-order") === 0 && await page.isVisible(".mp-stock .stock.out"), "the other colour is simply sold out");
    await setLangUI(page, "ru"); await settle(page);
    await page.click(".mp-colour >> nth=0"); await settle(page);
    ok((await page.textContent(".mp-colour >> nth=0")).includes("под заказ"), "the colour chip in Russian", await page.textContent(".mp-colour >> nth=0"));
    await setLangUI(page, "en"); await settle(page);
    await page.goto(PAGE + "#/model/NOPE"); await page.waitForSelector(".empty");
    ok((await page.textContent(".empty")).includes("not in the catalogue"), "an unknown model says so");
    quiet(errors, "to order");
    await ctx.close();
  }

  // ----------------------------------------------- a late answer
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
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
    quiet(errors, "a late answer");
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
    await page.click(".facts a.fact-link:has-text('" + ring.brand + "')"); await page.waitForSelector(".cards .card");
    ok(await count(page, "#xt-back") === 0, "a list opened from the model has no Back to client");
    await page.click(".cards .card >> nth=0"); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Catalogue" && await count(page, ".mp-back.xt") === 0, "a model opened from that list has the normal Back");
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
    ok((await page.textContent(".mp-back")).trim() === "Catalogue" && await count(page, ".mp-back.xt") === 0, "opened with no mark: the normal Back");
    await page.click(".mp-back"); await page.waitForSelector(".cards .card");
    ok(page.url().startsWith(PAGE + "#/list"), "the normal Back goes to the list", page.url());
    // a mark that does not fit this address is thrown away
    await page.goto(OTHER + "#DLD-0003");
    await page.evaluate(([to, wrong]) => { sessionStorage.setItem("delardi_back", JSON.stringify({ from: "crm", thing: "client", steps: 1, to: wrong, len: history.length + 1, at: Date.now() })); location.assign(to); }, [MODEL, PAGE + "#/model/zz-other"]);
    await page.waitForURL(MODEL); await page.waitForSelector(".mp-top");
    ok((await page.textContent(".mp-back")).trim() === "Catalogue" && await page.evaluate(() => sessionStorage.getItem("delardi_back")) === null, "a mark for another address: the normal Back, and the mark is gone");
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

  // -------------------------------- the colour on screen without a price of its own keeps its own words
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    const IN = (...p) => ({ in: 1, p }), T = (vp) => ({ t: 1, vp }), O = (op) => ({ o: 1, op }), OUT = (vp) => ({ vp });
    // name, the colours, the price before a colour is chosen, then with each chosen
    const CASES = [
      ["both priced", [IN(31500000), IN(20000000)], ["from 20 000 000 so'm", "31 500 000 so'm", "20 000 000 so'm"]],
      ["in stock, white without a price", [IN(null), IN(20000000)], ["", "", "20 000 000 so'm"]],
      ["in transit, white without a price", [T(), T(20000000)], ["Price when it arrives", "Price when it arrives", "20 000 000 so'm"]],
      ["to order, white without a price", [O(), O(12000000)], ["Price on request", "Price on request", "Recommended price 12 000 000 so'm"]],
      ["to order, white with a price", [O(12000000), O()], ["Recommended price 12 000 000 so'm", "Recommended price 12 000 000 so'm", "Price on request"]],
      ["sold out, two prices", [OUT(20000000), OUT(10000000)], ["from 10 000 000 so'm", "20 000 000 so'm", "10 000 000 so'm"]],
      ["one of its sizes without a price", [IN(20000000, null)], ["20 000 000 so'm", "20 000 000 so'm"]],
    ];
    for (const [name, vs, want] of CASES) {
      const got = await page.evaluate((list) => {
        const d = S.model.data, base = window.__v || (window.__v = JSON.stringify(d.variants)), o = JSON.parse(base), id = d.model.model_id;
        d.variants = list.map((x, i) => ({ ...o[i], in_stock: !!x.in, qty_transit: x.t || 0, transit: x.t ? [{ serial: "T", size: null, shipped_on: null }] : [], to_order: !!x.o, order_price_uzs: x.op || null, price_uzs: x.vp || null, pieces: (x.p || []).map((p, k) => ({ serial: "s" + k, size: String(50 + k), price_uzs: p })) }));
        const at = (v) => { history.replaceState(history.state, "", "#/model/" + id + (v ? "?v=" + v : "")); render(); const p = document.querySelector(".mp-price"); return p ? p.textContent.replace(/\u00a0/g, " ") : ""; };
        return [at(null), ...d.variants.map((v) => at(v.variant_id))];
      }, vs);
      ok(got.join("|") === want.join("|"), "price of the colour on screen: " + name, got);
    }
    ok(errors.length === 0, "price of the colour on screen: no script errors", errors);
    await ctx.close();
  }
};
