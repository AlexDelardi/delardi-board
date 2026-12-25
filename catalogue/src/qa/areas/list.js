// The start screen, the tiles, the list and its cards, old addresses.
//   node qa/test.js list
const path = require("path");
const { ok, open, unlock, count, said, settle, openFilters, pickChip, lastF, barTitle, setLangUI, PAGE, API, ROOT, total, inStock, transitN, orderN, orderOnlyN, MODELS, setV2, setGone, quiet, menuSwitch } = require("../page");

// The list with this title is drawn, with its cards. Cards alone say nothing: the start page and the list before have them too.
const listed = async (page, title) => { await page.waitForSelector(`h1.page:text-is("${title}")`); await page.waitForSelector(".cards .card"); };
const sorts = (page) => page.$$eval(".sheet [data-sort]", (ns) => ns.map((n) => n.dataset.sort));

module.exports = async (browser) => {
  // ---- start, brands, categories, collections, search, the full list
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // --------------------------------------------------------------- start
    ok(await count(page, ".entry a") === 5 && await count(page, ".entry a[href='#/types']") === 0 && await count(page, ".entry a[href='#/selection']") === 1,
      "the start screen offers brands, category, collections, what can be ordered and the selection; Retail category is gone");
    await page.waitForSelector(".cards .card");
    ok(await count(page, ".cards .card") === 8, "eight new arrivals");
    ok((await page.textContent(".hero p")).includes(String(inStock)), "the start screen counts the pieces in stock");
    ok(await count(page, ".foot-note") === 0 && !/Data as of|23 October 2026/.test(await page.textContent("#app")), "no date of the last load on the start screen: stock and sales are live");

    // 25 Dec 2026: "To order" opens the list of everything that can be ordered, and leaves the lists after it on what is in stock
    {
      const makers = MODELS.filter((m) => m.to_order), names = [...new Set(makers.map((m) => m.brand))];
      const says = await page.$eval(".entry-order", (n) => [n.querySelector(".n").textContent, n.querySelector(".c").textContent]);
      ok(says[0] === `${makers.length} models` && names.slice(0, 4).some((b) => says[1].includes(b)), "the To order card counts the designs and names the brands", says);
      await page.click(".entry-order"); await listed(page, "To order");
      ok(lastF(log).availability === "order" && !lastF(log).brands && (await page.textContent("h1")).trim() === "To order", "the To order card opens the list of every brand's designs to order", lastF(log));
      await page.goto(PAGE + "#/list?brand=Aurelle"); await listed(page, "Aurelle");
      ok(lastF(log).availability === "boutique", "the next list is on In stock again", lastF(log));
      await page.goto(PAGE + "#/"); await page.waitForSelector(".entry-order"); await page.waitForSelector(".cards .card");
      await page.evaluate(() => { S.ref.brands.forEach((b) => { b.was = b.to_order; b.to_order = 0; }); render(); });
      ok(await count(page, ".entry a") === 4 && await count(page, ".entry-order") === 0, "nothing to order: no card");
      await page.evaluate(() => { S.ref.brands.forEach((b) => { b.to_order = b.was; }); render(); });
    }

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

    await openFilters(page); await page.click(".sheet .chip[data-sort=price_asc]"); await page.click(".sheet footer .btn.primary"); await page.waitForFunction(() => location.hash.includes("sort=price_asc"));
    await settle(page);
    const prices = await page.$$eval(".card .price", (ns) => ns.map((n) => Number(n.textContent.replace(/[^0-9]/g, ""))));
    ok(prices.every((p, i) => i === 0 || p >= prices[i - 1]), "price low to high is in order");
    quiet(errors, "the lists");
    await ctx.close();
  }

  // -------------------------- categories by kind and by movement
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // ----------------------------------------- sub-category drill-down (1)
    await page.goto(PAGE + "#/categories"); await settle(page);
    ok(await count(page, ".tile img, .tile svg") === 0 && /^Jewellery\d+ in stock · \d+ models$/.test(await page.textContent(".tile:has-text('Jewellery')")), "category tiles are the word and the number of designs, no drawing", await page.textContent(".tile:has-text('Jewellery')"));
    await page.click(".tile .name:text-is('Jewellery')"); await settle(page);
    ok((await page.evaluate(() => location.hash)) === "#/cat/jewellery", "a category with several kinds opens a sub-page", await page.evaluate(() => location.hash));
    ok(await count(page, ".tile img, .tile svg") === 0 && !require("fs").existsSync(path.join(ROOT, "cat-tiles")), "kind tiles likewise, and the drawings are gone from the folder");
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
    quiet(errors, "the kinds");
    await ctx.close();
  }

  // ----------------------- in transit and to order, on the cards
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list?avail=transit"); await listed(page, "In transit");
    ok(lastF(log).availability === "transit" && await count(page, ".cards .card") === transitN, "the In transit filter lists only them", lastF(log));

    // v19: To order
    await page.goto(PAGE + "#/list?avail=order"); await listed(page, "To order");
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
    ok(/^Recommended price .*8 000 000/.test(await said(page, zc("ZZ0001") + " .price[data-order-price]")), "its card shows the order price as a recommended price", await page.textContent(zc("ZZ0001") + " .price"));
    ok((await page.textContent(zc("ZZ0002") + " .price[data-order-price]")) === "Price on request", "without an order price the card says Price on request", await page.textContent(zc("ZZ0002") + " .price"));
    ok(await count(page, zc("ZZ0003") + " .stock") === 0 && (await said(page, zc("ZZ0003") + " .price")).includes("20 000 000") && await count(page, zc("ZZ0003") + " .stock.order") === 0 && await count(page, zc("ZZ0003") + " .price[data-order-price]") === 0, "a marked design with a piece in stock shows no stock word, and the piece price");
    await menuSwitch(page, "Hide amounts");
    ok((await page.textContent(zc("ZZ0001") + " .price")) === "•••" && (await page.textContent(zc("ZZ0002") + " .price")) === "•••", "the eye hides the order price and Price on request");
    await menuSwitch(page, "Show amounts");
    await setLangUI(page, "ru"); await settle(page);
    ok((await page.textContent(zc("ZZ0001") + " .stock.order")) === "Под заказ" && (await page.textContent(zc("ZZ0002") + " .price")) === "Цена по запросу", "the card in Russian", await page.textContent(zc("ZZ0002") + " .price"));
    await page.click(".listbar .btn:has-text('Фильтры')"); await page.waitForSelector(".sheet .grp .chip .cnt");
    ok(await count(page, ".sheet .grp .chip:has-text('Под заказ')") === 1, "the To order chip in Russian");
    await page.click(".sheet header .btn >> nth=0"); await setLangUI(page, "en"); await settle(page);
    quiet(errors, "in transit, to order");
    await ctx.close();
  }

  // ---------------------------- back and scroll, opened recently
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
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

    await page.goto(PAGE + "#/model/NOPE"); await page.waitForSelector(".empty");   // an unknown model is not remembered
    const firstId = MODELS.find((m) => m.brand === "Montvert" && m.in_stock).model_id;

    await page.goto(PAGE + "#/model/" + firstId); await page.waitForSelector(".mp-top");   // the list keeps the last twelve opened, and the To order checks opened several
    await page.goto(PAGE + "#/"); await page.waitForSelector(".section-h h2:has-text('Opened recently')");
    const recent = await page.evaluate(() => JSON.parse(localStorage.getItem("cat_recent")));
    ok(recent.includes(firstId) && recent.every((x) => typeof x === "string") && !recent.includes("NOPE"), "only references of models opened are kept", recent);
    ok(await page.isVisible(".section-h h2:has-text('Opened recently')"), "the start screen shows what was opened");
    quiet(errors, "back");
    await ctx.close();
  }

  // ---------------------------------------- brand logos, Russian
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    // v9: brand logos
    const logos = await page.evaluate(() => BRAND_LOGOS.map((b) => brandLogo(b)));
    const fs = require("fs");
    ok(logos.length === 17 && logos.every((l) => l && fs.existsSync(path.join(ROOT, l))), "every brand logo named in the page is in catalogue/brands", logos.filter((l) => !fs.existsSync(path.join(ROOT, l))));
    ok(await page.evaluate(() => brandLogo("Aurelle") === null && brandLogo("Fabio Collection") === "brands/fabio-collection.png"), "a brand without a logo keeps its name");
    // ------------------------------------------------------------ russian
    await setLangUI(page, "ru"); await settle(page);
    ok((await barTitle(page)) === "Каталог", "the page follows the language switch");
    ok((await page.textContent(".entry a >> nth=0")).includes("Бренды"), "the start screen is in Russian");
    await page.goto(PAGE + "#/cat/jewellery"); await settle(page);
    ok(await page.isVisible(".tile:has-text('Кольца')"), "types are named in Russian");
    await page.goto(PAGE + "#/list?type=ring&avail=out"); await page.waitForSelector(".cards .card");
    ok((await page.textContent(".card .stock")) === "Нет в наличии", "the stock word is in Russian");
    await setLangUI(page, "en");
    quiet(errors, "the lists in Russian");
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
  // F10, through addresses and the sheet's Clear filters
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
    await page.click(".sheet footer .btn:has-text('Clear filters')"); await page.waitForTimeout(450);
    ok(await page.getAttribute(".sheet .grp:has-text('Stock') .chip:has-text('In stock')", "aria-pressed") === "true"
       && log.filter((r) => r.action === "facets").at(-1).filters.availability === "boutique", "F10 v2: Clear filters counts what the list will open on (in the boutique)", log.filter((r) => r.action === "facets").at(-1));
    await page.click(".sheet footer .btn.primary"); await page.waitForSelector(".cards .card"); await page.waitForTimeout(300);
    ok(v2l().filters.availability === "boutique" && !(v2l().filters.brands || []).length, "F10 v2: after Clear filters the list is the default one", v2l());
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
      await page.goto(PAGE + "#/"); await settle(page);   // the start page first: the list before it has cards of its own
      await page.goto(PAGE + "#/list?type=ring&size=54&stock=all"); await page.waitForSelector(".cards .card");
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
      ok(await count(page, ".entry a") === 5 && await count(page, ".section-h h2:has-text('New arrivals')") === 0, "version 1: the start screen opens, without the head of the list");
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

  // ------------------------------------------- client view: sold-out designs are not in the grid (guideline v4)
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const goneN = MODELS.filter((m) => !m.in_stock && !(m.qty_transit > 0) && !m.to_order).length, kept = total - goneN;
    const line = () => page.evaluate(() => (document.querySelector(".count-line > span") || {}).textContent);
    const counted = (n) => page.waitForFunction((x) => (document.querySelector(".count-line > span") || {}).textContent === x + " models", n);
    const client = (on) => page.evaluate((v) => setClient(v), on);
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    ok(goneN > 5 && kept > 60 && (await line()) === total + " models", "client grid: the staff's list counts the sold-out designs", [goneN, kept, await line()]);
    await client(true); await counted(kept);
    ok(await count(page, ".cards .card") === 60 && await count(page, ".card.out") === 0, "client grid: a first page of 60, no sold-out design in it", await count(page, ".cards .card"));
    ok((await page.textContent(".more .count-line")) === `Showing 60 of ${kept}`, "client grid: Show more promises what can be shown", await page.textContent(".more .count-line"));
    await page.click(".more .btn"); await page.waitForFunction((n) => document.querySelectorAll(".cards .card").length === n, kept);
    ok(await count(page, ".more") === 0 && await count(page, ".card.out") === 0 && (await line()) === kept + " models", "client grid: and gives exactly that, then stops");
    await client(false); await settle(page);
    ok(await count(page, ".card.out") === goneN && (await line()) === total + " models", "client grid: left, the staff's list is whole again", [await count(page, ".card.out"), await line()]);
    // sold-out designs mixed in with the rest (by brand): the first page is filled all the same
    await client(true);
    await page.goto(PAGE + "#/list?avail=all&sort=brand"); await counted(kept);
    ok(await count(page, ".cards .card") >= 60 && await count(page, ".card.out") === 0, "client grid by brand: a full first page", await count(page, ".cards .card"));
    const seen = new Set(await page.$$eval(".cards .card", (n) => n.map((x) => x.of)));   // a client's card is a button: whose it is stands beside it
    ok(seen.size === await count(page, ".cards .card"), "client grid by brand: no design twice");
    // the number of sold-out designs does not come: said, and asked again
    const noOut = async (route) => (route.request().postData() || "").includes('"availability":"out"') ? route.fulfill({ status: 500, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "Busy." }) }) : route.fallback();
    await page.route(API, noOut);
    await page.goto(PAGE + "#/list?avail=all&sort=price_asc"); await page.waitForSelector(".err-panel");
    ok((await line()) === "…" && await count(page, ".more") === 0 && await count(page, ".card.out") === 0, "client grid: with no answer no number is promised", await line());
    await page.unroute(API, noOut); await page.click(".err-panel .btn"); await counted(kept);
    ok(await count(page, ".err-panel") === 0, "client grid: Try again asks again");
    // a search that finds only sold-out designs
    const sold = MODELS.find((m) => !m.in_stock && !(m.qty_transit > 0) && !m.to_order);
    await page.goto(PAGE + "#/list?q=" + sold.model_id); await page.waitForSelector(".empty");
    ok((await line()) === "0 models", "client grid: a search that finds only a sold-out design finds nothing", await line());
    await client(false); await page.waitForSelector(".cards .card");
    ok(await count(page, ".card.out") === 1, "client grid: and staff see it");
    // the staff's Sold out list does not become the client's, by its address or by the session's choice
    await page.goto(PAGE + "#/list?avail=out"); await page.waitForSelector(".card.out");
    await client(true); await page.waitForFunction(() => document.querySelectorAll(".cards .card").length > 0 && !document.querySelector(".card.out"));
    ok(lastF(log).availability === "boutique" && !(await page.textContent("main")).includes("Sold out"), "client grid: over Sold out the client sees what is in the boutique", [lastF(log), await page.textContent("h1.page")]);
    await client(false); await page.waitForSelector(".card.out");
    ok(lastF(log).availability === "out" && (await page.textContent(".pills")).includes("Sold out"), "client grid: left, Sold out is back", lastF(log));
    // opened recently
    await page.goto(PAGE + "#/model/" + sold.model_id); await page.waitForSelector(".mp-top");
    await page.goto(PAGE + "#/"); await page.waitForSelector(`.card[href='#/model/${sold.model_id}']`);
    await client(true); await settle(page);
    ok(await page.$$eval(".cards .card", (ns, id) => ns.length > 0 && !ns.some((n) => n.of === id), sold.model_id), "client start: a sold-out design opened before is not shown");
    ok(errors.length === 0, "client grid: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- the grid and the row above it, by width and language (guideline v4)
  {
    const { ctx, page, errors } = await open(browser);
    // photos of every shape: square, wide, tall
    let nth = 0;
    await ctx.route("**/catalogue-photos/**", (r) => { const [w, h] = [[250, 500], [400, 400], [600, 250]][nth++ % 3];
      return r.fulfill({ status: 200, contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#8FA8CC"/></svg>` }); });
    await unlock(page);
    await page.evaluate((ids) => { S.cart = ids.map((m) => ({ m, v: null })); cartSave(); }, MODELS.slice(0, 2).map((m) => m.model_id));
    const grid = () => page.evaluate(() => {
      const cards = [...document.querySelectorAll(".cards .card")].map((n) => n.getBoundingClientRect()), top = cards[0].top;
      const boxes = [...document.querySelectorAll(".card .ph")].map((n) => { const r = n.getBoundingClientRect(); return [r.height, r.width / r.height]; });
      const hs = boxes.map((x) => x[0]), even = Math.max(...hs) - Math.min(...hs) < 1 && boxes.every((x) => Math.abs(x[1] - 4 / 3) < 0.01);   // the columns share a fraction of a pixel
      const bar = document.querySelector(".listbar"), parts = [...bar.querySelectorAll("h1, input, button, a")].filter((n) => n.getClientRects().length), rs = parts.map((n) => n.getBoundingClientRect());
      const mid = (r) => (r.top + r.bottom) / 2;
      let eye = true;
      rs.forEach((r, i) => { if (!i) return; const p = rs[i - 1]; if (Math.abs(mid(r) - mid(p)) < 20 ? r.left < p.left : r.top < p.top) eye = false; });
      return { cols: cards.filter((r) => Math.abs(r.top - top) < 4).length, even, tall: [...document.querySelectorAll(".card .ph img")].filter((n) => n.complete && n.naturalHeight > n.naturalWidth).length, rows: new Set(rs.map((r) => Math.round(mid(r) / 20))).size, eye,
        order: getComputedStyle(bar).order + [...bar.querySelectorAll("*")].map((n) => getComputedStyle(n).order).join(""),
        small: parts.filter((n) => n.tagName !== "H1" && (n.offsetWidth < 44 || n.offsetHeight < 44)).map((n) => n.className), keys: parts.filter((n) => n.matches(".scope-key")).length,
        cut: parts.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className || n.id), sw: document.documentElement.scrollWidth <= innerWidth, first: parts.slice(0, 3).map((n) => n.id || n.className).join() };
    });
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), lang);
      await page.goto(PAGE + "#/list?avail=boutique&type=ring"); await page.waitForSelector(".cards .card");
      await page.waitForFunction(() => [...document.querySelectorAll(".card .ph img")].some((n) => n.complete && n.naturalHeight > n.naturalWidth));
      for (const [w, cols, rows] of [[340, 1], [360, 2, 3], [390, 2, 3], [599, 2, 3], [600, 2, 2], [768, 2, 2], [999, 2], [1000, 3], [1024, 3, 1], [1099, 3, 1], [1100, 4, 1], [1280, 4, 1], [1499, 4, 1], [1500, 5, 1], [1849, 5, 1], [1850, 6, 1]]) {
        await page.setViewportSize({ width: w, height: 900 }); await settle(page);
        const g = await grid();
        ok(g.cols === cols && g.even && g.tall > 0 && g.sw, `grid ${lang} ${w}: ${cols} columns, every photo box 4:3 and equal`, g);
        ok((!rows || g.rows === rows) && g.eye && !/[^0]/.test(g.order) && !g.small.length && !g.cut.length && g.keys === (w >= 1280 ? 2 : 0) && g.first.startsWith(w < 600 ? "page,scope-filters,q-list" : "page,q-list,"), `row above the grid ${lang} ${w}: in the order it is read, 44 px, nothing cut` + (rows ? ", lines: " + rows : ""), g);
      }
      for (const [w, h] of [[360, 568], [768, 1024], [1280, 800]]) {
        await page.setViewportSize({ width: w, height: h }); await settle(page); await page.evaluate(() => scrollTo(0, 900)); await settle(page);
        const pinned = await page.evaluate(() => Math.max(...[...document.querySelectorAll("#app *")].filter((n) => ["sticky", "fixed"].includes(getComputedStyle(n).position)).map((n) => n.getBoundingClientRect().bottom)));
        ok(pinned === 56, `pinned ${lang} ${w}: the bar alone, 56 px`, pinned);
        await page.evaluate(() => scrollTo(0, 0));
      }
    }
    await page.evaluate(() => setLang("en"));
    // turning the device while typing: the words and the cursor stay
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page);
    await page.click("#q-list"); await page.keyboard.type("gla");
    await page.setViewportSize({ width: 844, height: 390 });
    const q = await page.evaluate(() => new Promise((r) => setTimeout(() => { const n = document.querySelector("#q-list"); r([n.value, document.activeElement === n]); }, 50)));
    ok(q[0] === "gla" && q[1], "the device turned while typing in the search: the letters and the cursor stay", q);
    await page.waitForFunction(() => location.hash.includes("q=gla")); await page.waitForTimeout(400);
    // the shortcuts and the count
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    ok((await page.$$eval(".listbar .scope-key", (n) => n.map((x) => x.textContent).join())) === "Brand,Category" && (await page.textContent(".scope-sel")) === "2 selected" && (await page.getAttribute(".scope-sel", "href")) === "#/selection", "from 1280: Brand and Category; how many are selected leads to the selection");
    await page.click(".scope-key:has-text('Brand')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    ok(true, "Brand opens the filter panel");
    await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" }); await settle(page);
    // the card
    await page.goto(PAGE + "#/list?avail=out"); await page.waitForSelector(".card.out .ph img");
    const id = await page.$eval(".card.out:has(.ph img)", (n) => n.getAttribute("href").split("/").pop());
    const c = await page.evaluate((x) => { const n = document.querySelector(`.card[href='#/model/${x}']`), cs = (s) => getComputedStyle(n.querySelector(s));
      return { text: [...n.querySelector(".b").children].map((k) => k.className).join(), nm: cs(".nm").fontSize + cs(".nm").color, price: cs(".price").fontSize + cs(".price").color, word: n.querySelector(".stock").textContent, img: cs(".ph img").opacity,
        faded: [...n.querySelectorAll(".b, .b *")].concat(n).some((k) => getComputedStyle(k).opacity !== "1" && !k.matches(".dot")), border: getComputedStyle(n).borderTopWidth, align: getComputedStyle(n).textAlign }; }, id);
    ok(c.text.startsWith("cmeta,nm") && c.nm === "21pxrgb(0, 26, 74)" && c.price === "15pxrgb(91, 100, 120)" && c.word === "Sold out" && c.img === "0.55" && !c.faded && c.border === "0px" && c.align === "center", "a sold-out card: the photo alone is faded, the words are at full strength", c);
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForFunction(() => document.querySelectorAll(".cards .card:not(.out)").length > 10);
    ok((await page.$$eval(".card .stock", (n) => n.map((x) => x.textContent))).every((t) => t !== "In stock"), "no card says In stock");
    ok(await page.$$eval(".card-wrap", (ns) => ns.length > 10 && ns.every((n) => { const c = getComputedStyle(n), ph = getComputedStyle(n.querySelector(".ph"));
      return ["Top", "Right", "Bottom", "Left"].every((k) => c["border" + k + "Width"] === "1px" && c["border" + k + "Color"] === "rgb(143, 168, 204)") && c.backgroundColor === "rgb(238, 241, 247)" && ph.backgroundColor === "rgb(255, 255, 255)"; })),
      "every card is a framed tile: a sky line on four sides, the photo on white, the words on the pale fill");
    ok(await page.$$eval(".card-wrap", (ns) => { const rs = ns.map((n) => n.getBoundingClientRect()); return rs.every((a, i) => rs.every((b, j) => i === j || a.right + 11 < b.left || b.right + 11 < a.left || a.bottom + 11 < b.top || b.bottom + 11 < a.top)); }),
      "the tiles stand apart: at least 12 px between any two");
    const b = await page.evaluate(() => { const p = [...document.querySelectorAll(".pick")], look = (n) => { const r = n.getBoundingClientRect(), c2 = n.parentElement.getBoundingClientRect(); return [r.width, r.height, Math.round(c2.right - r.right), getComputedStyle(n.querySelector("svg")).fill]; }; return [look(p.find((n) => n.matches(".on"))), look(p.find((n) => !n.matches(".on")))]; });
    ok(JSON.stringify(b) === '[[44,44,5,"rgb(8, 41, 102)"],[44,44,5,"rgb(255, 255, 255)"]]', "the bookmark: 44 px in the tile's right corner, filled when picked", b);
    // client view: a card shows no brand, no reference, no internal word
    await page.evaluate(() => setClient(true)); await settle(page);
    const brands = [...new Set(MODELS.map((m) => m.brand))], refs = MODELS.map((m) => m.article);
    for (const where of ["#/list?avail=all", "#/"]) {
      await page.goto(PAGE + where); await page.waitForSelector(".cards .card"); await page.waitForTimeout(400);
      // all that is written on a card or said by it; its address needs the design's key
      const said = await page.evaluate(() => [...document.querySelectorAll(".card-wrap")].flatMap((n) => [n.textContent, ...[...n.querySelectorAll("*")].concat(n).flatMap((x) => [...x.attributes].filter((a) => !["href", "src"].includes(a.name)).map((a) => a.value))]).join("\n"));
      ok(said.length > 500 && !brands.some((x) => said.includes(x)) && !refs.some((x) => said.replace(/Zed \w+/g, "").includes(x)) && !/Ref\.|TBC|Sold out|incomplete/.test(said), "client view " + where + ": no brand, reference or internal word on a card");
    }
    await page.goto(PAGE + "#/categories"); await settle(page);
    ok(!/\d/.test(await page.textContent(".tiles")), "client view: no numbers on the category tiles", await page.textContent(".tiles"));
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".listbar"); await page.click(".crumbs a"); await page.waitForSelector("#q-start");
    ok(true, "client view: the list leads back to the start");
    ok(errors.length === 0, "the grid: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- the list's search: what is typed while an answer is on its way stays
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    const slow = async (route) => { await new Promise((r) => setTimeout(r, 700)); return route.fallback(); };
    await page.route(API, slow);
    await page.click("#q-list"); await page.keyboard.type("glacier ");
    await page.waitForTimeout(500);                                   // asked; the answer is on its way
    await page.keyboard.type("uno");
    await page.waitForFunction(() => location.hash.includes("glacier+uno")); await page.waitForTimeout(1800);
    const q = await page.evaluate(() => { const n = document.querySelector("#q-list"); return [n.value, document.activeElement === n, n.selectionStart]; });
    ok(q[0] === "glacier uno" && q[1] && q[2] === 11 && lastF(log).q === "glacier uno", "search in the list: letters typed during an answer, and the space before them, stay, with the cursor", [q, lastF(log).q]);
    await page.unroute(API, slow);
    ok(errors.length === 0, "search in the list: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- owner-only tools, and tiles with nothing in stock
  {
    const { ctx, page } = await open(browser);
    await unlock(page, "5678");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    ok((await sorts(page)).length === 5 && !(await sorts(page)).includes("completeness"), "a floor login has no 'least complete first' sort", await sorts(page));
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
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    ok((await sorts(page)).includes("completeness"), "the catalogue owner keeps the 'least complete first' sort", await sorts(page));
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

  // ------------------------------------------- the fix round (22 Dec 2026): counts, the sort in words, the focus, the money
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const client = (on) => page.evaluate((v) => setClient(v), on);
    const line = () => page.evaluate(() => (document.querySelector(".count-line > span") || {}).textContent);
    const outs = MODELS.filter((m) => !m.in_stock && !(m.qty_transit > 0) && !m.to_order), kept = total - outs.length, first = [...MODELS].sort((a, b) => a.brand.localeCompare(b.brand) || a.model_id.localeCompare(b.model_id)).slice(0, 60);
    const focus = () => page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName);
    // a design that left the Catalogue while the filter still counts it: sold out, it is in both numbers and taken off once
    const goneOut = first.find((m) => outs.includes(m)), goneIn = first.find((m) => m.in_stock);
    // (300 more designs, so that the page still has some to ask for when the number shows)
    const more = Array.from({ length: 300 }, (_, i) => ({ ...goneIn, model_id: "YY" + String(i).padStart(4, "0"), article: "YY-" + i, brand: "Zz More", colours: null, image_key: null })); MODELS.push(...more);
    await client(true);
    for (const [name, ids, want] of [["a sold-out one", [goneOut], kept + 300], ["one in stock", [goneIn], kept + 299], ["one of each", [goneOut, goneIn], kept + 299]]) {
      setGone(ids.map((m) => m.model_id));
      await page.goto(PAGE + "#/"); await page.waitForSelector(".entry"); await page.evaluate(() => { S.list = null; });
      await page.goto(PAGE + "#/list?avail=all&sort=brand"); await page.waitForFunction(() => /^\d+ models/.test((document.querySelector(".count-line > span") || {}).textContent || "") && document.querySelector(".cards .card"));
      ok((await line()) === want + " models" && await count(page, ".more") === 1, `client count: ${name} gone meanwhile is taken off once`, [await line(), want]);
      while (await count(page, ".more")) { const n = await count(page, ".cards .card"); await page.click(".more .btn"); await page.waitForFunction((x) => document.querySelectorAll(".cards .card").length > x || !document.querySelector(".more"), n); }
      ok(await count(page, ".cards .card") === want && (await line()) === want + " models", `client count: ${name} gone meanwhile: Show more ends at that number`, [await count(page, ".cards .card"), await line()]);
    }
    setGone([]); MODELS.splice(MODELS.length - 300, 300);

    // the focus: on All when the number comes, on Show more, then on the first design it brought
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card"); await page.evaluate(() => { S.list = null; route(); }); await page.waitForSelector(".cards .card");
    let free; const gate = new Promise((r) => { free = r; });
    const slow = async (route) => { if ((route.request().postData() || "").includes('"availability":"out"')) await gate; return route.fallback(); };
    await page.route(API, slow);
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForFunction(() => S.list && S.list.rows && document.querySelector(".count-line > span").textContent === "…");
    await page.focus(".seg button >> nth=1"); free();
    await page.waitForFunction(() => /^\d+ models/.test(document.querySelector(".count-line > span").textContent)); await settle(page);
    ok(await page.evaluate(() => document.activeElement.matches(".seg button") && document.activeElement.textContent === "All"), "client All: the number comes, the focus stays on All", await focus());
    await page.unroute(API, slow);
    for (const who of ["client", "staff"]) {
      await client(who === "client"); await page.waitForSelector(".more .btn"); await settle(page);
      let n = await count(page, ".cards .card"), steps = 0;
      while (await count(page, ".more")) {
        n = await count(page, ".cards .card"); await page.focus(".more .btn"); await page.keyboard.press("Enter");
        await page.waitForFunction((x) => document.querySelectorAll(".cards .card").length > x, n); await settle(page); steps++;
        const at = await page.evaluate((x) => (document.activeElement.matches(".more .btn") ? "more" : [...document.querySelectorAll(".cards .card")].indexOf(document.activeElement) === x ? "first new" : "lost"), n);
        ok(at === (await count(page, ".more") ? "more" : "first new"), `${who}: Show more by the keyboard keeps the focus (${steps})`, at);
      }
      if (who === "client") { await page.goto(PAGE + "#/list?avail=all&sort=brand"); await client(false); await page.waitForSelector(".more .btn"); }
    }
    // the search field left while its answer is on the way does not take the focus back; not left, it keeps it
    for (const leave of [true, false]) {
      await page.goto(PAGE + "#/list?avail=all&type=" + (leave ? "ring" : "watch")); await page.waitForSelector(".cards .card");
      let go; const g = new Promise((r) => { go = r; });
      const hold = async (route) => { if ((route.request().postData() || "").includes('"q":"duo"')) await g; return route.fallback(); };
      await page.route(API, hold);
      await page.click("#q-list"); await page.keyboard.type("duo"); await page.waitForFunction(() => location.hash.includes("q=duo"));
      ok(await focus() === "q-list", "search: the cursor stays in the field when the search starts");
      if (leave) await page.evaluate(() => document.activeElement.blur());
      go(); await page.waitForSelector(".cards .card"); await settle(page);
      ok(await focus() === (leave ? "BODY" : "q-list"), leave ? "search: a field that was left does not take the focus back" : "search: the field keeps the focus when the answer comes", await focus());
      await page.unroute(API, hold);
    }
    // left before the search even starts
    await page.goto(PAGE + "#/list?avail=all&type=necklace"); await page.waitForSelector(".cards .card");
    await page.click("#q-list"); await page.keyboard.type("duo"); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(700);
    ok(lastF(log).q === "duo" && await focus() === "BODY", "search: a field left at once is searched for, without the focus", [lastF(log).q, await focus()]);

    // the sort that is on, in words beside the count, when it is not the usual one
    const sorted = () => page.evaluate(() => { const n = document.querySelector(".count-line .sorted"); return n && n.textContent; });
    for (const [l, words] of [["en", { newest: null, brand: "Brand A–Z", price_asc: "Price, low to high", price_desc: "Price, high to low", reference: "Reference", completeness: "Least complete first" }], ["ru", { newest: null, brand: "Бренд А–Я", price_asc: "Цена, по возрастанию", price_desc: "Цена, по убыванию", reference: "Артикул", completeness: "Сначала неполные" }]]) {
      await page.evaluate((x) => setLang(x), l);
      for (const [k, w] of Object.entries(words)) { await page.goto(PAGE + "#/list?sort=" + k); await page.waitForSelector(".cards .card"); ok(await sorted() === w, `the sort in words, ${l}: ${k}`, await sorted()); }
      await page.goto(PAGE + "#/list?sort=price_asc"); await client(true); await page.waitForSelector(".cards .card");
      ok(await sorted() === words.price_asc && await page.$eval(".count-line .sorted", (n) => { const s = getComputedStyle(n); return s.color === "rgb(91, 100, 120)" && s.fontSize === "13px"; }), `the sort in words, ${l}: in client view too, small and slate`, await sorted());
      await client(false);
    }
    // one collection is not "1 collections"
    const heads = async (l) => { await page.evaluate((x) => setLang(x), l); await page.goto(PAGE + "#/collections"); await settle(page); return page.$$eval(".group-h .c", (ns) => ns.map((n) => n.textContent).join()); };
    const per = ["Aurelle", "Castellane", "Montvert", "Nordvik", "Orsino", "Valmont & Fils"].map((b) => new Set(MODELS.filter((m) => m.brand === b && m.in_stock && m.collection).map((m) => m.collection)).size).filter(Boolean);
    ok(per.includes(1) && (await heads("ru")).split(",").sort().join() === per.map((n) => "Коллекций: " + n).sort().join(), "collections, Russian: the number after the word fits any number", await heads("ru"));
    ok((await heads("en")).split(",").sort().join() === per.map((n) => n + (n === 1 ? " collection" : " collections")).sort().join(), "collections: 1 collection, 2 collections", await heads("en"));

    // a price is never broken before so'm or inside its number
    for (const l of ["en", "ru"]) {
      await page.evaluate((x) => setLang(x), l);
      const u = l === "ru" ? "сум" : "so'm", bad = () => page.evaluate((w) => { const t = document.querySelector("#main").textContent; return (t.match(new RegExp("\\d[^\\S\\u00a0]+(?:\\d{3}|" + w + ")", "g")) || []).concat(t.includes("\u00a0" + w) ? [] : ["no price"]); }, u);
      await page.goto(PAGE + "#/list?pmin=6000000&pmax=90000000"); await page.waitForSelector(".cards .card"); ok(!(await bad()).length && (await page.textContent(".pills")).includes("6\u00a0000\u00a0000\u00a0" + u), `no price is broken in two, ${l}: the list and its pills`, await bad());
      await page.goto(PAGE + "#/model/ZZ0001"); await page.waitForSelector(".mp-top"); ok(!(await bad()).length, `no price is broken in two, ${l}: a design`, await bad());
      await page.evaluate(() => { S.cart = [{ m: "ZZ0001", v: null }, { m: "ZZ0003", v: null }]; S.cartDisc = { "ZZ0003~": 10 }; }); await page.goto(PAGE + "#/selection"); await page.waitForSelector(".sel-price s"); ok(!(await bad()).length, `no price is broken in two, ${l}: the selection`, await bad());
    }
    ok(errors.length === 0, "list, the fix round: no script errors", errors);
    await ctx.close();
  }
};
