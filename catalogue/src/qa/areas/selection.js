// The selection: the page, discounts, a list by link, undo, a phone.
//   node qa/test.js selection
const { openMenu, ok, open, unlock, handedOver, gated, count, settle, setLangUI, PAGE, API, total, shipped, setHeld, MODELS, menuSwitch, selCount, clientBar, leaveClient } = require("../page");

module.exports = async (browser) => {
  // ------------------------------------------------------------ the selection
  {
    const { ctx, page, log, errors } = await open(browser);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await unlock(page);
    await page.goto(PAGE + "#/selection"); await settle(page);
    ok((await page.textContent(".sel-empty")).includes("empty") && await selCount(page) === null, "an empty selection says so, and the menu shows no count");
    await page.goto(PAGE + "#/list?brand=Aurelle&avail=boutique"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".cards .card-wrap > .pick") === await count(page, ".cards .card") && await count(page, ".cards a.card .pick") === 0, "every card has a pick button beside its link, not inside it");
    const ids = await page.$$eval(".cards a.card", (as) => as.slice(0, 3).map((a) => decodeURIComponent(a.getAttribute("href").split("/").pop())));
    await page.click(".cards .card-wrap >> nth=0 >> .pick"); await page.click(".cards .card-wrap >> nth=1 >> .pick");
    ok(page.url().includes("#/list"), "picking a piece stays on the list");
    ok((await selCount(page)) === "2" && await count(page, ".cards .pick[aria-pressed='true']") === 2, "the menu counts the picks and the cards show them");
    const kept = await page.evaluate(() => localStorage.getItem("cat_cart"));
    ok(kept === JSON.stringify([{ m: ids[0], v: null }, { m: ids[1], v: null }]), "the device keeps references only", kept);
    await page.click(".cards .card-wrap >> nth=1 >> .pick");
    ok((await selCount(page)) === "1", "a second tap takes the piece out");
    // from a model page: the colour on screen
    const multi = MODELS.find((m) => m.in_stock && m.colours && m.colours.length > 1 && m.model_id !== ids[0]);
    await page.goto(PAGE + "#/model/" + encodeURIComponent(multi.model_id) + "?v=" + encodeURIComponent(multi.colours[1].variant_id)); await page.waitForSelector(".mp-top");
    await page.click(".mp-actions .pick-page");
    ok(await page.getAttribute(".mp-actions .pick-page", "aria-pressed") === "true" && (await page.textContent(".mp-actions .pick-page")).includes("In the selection"), "a model page adds the colour on screen");
    ok(JSON.parse(await page.evaluate(() => localStorage.getItem("cat_cart")))[1].v === multi.colours[1].variant_id, "the colour is kept with the model");
    // the page
    log.length = 0;
    await openMenu(page); await page.click("#kit-menu .sel-btn"); await page.waitForSelector(".sel-row .nm");
    ok(await count(page, ".sel-row") === 2 && log.filter((r) => r.action === "model").length === 2, "the selection lists both pieces, with one request for each", log.filter((r) => r.action === "model").length);
    const first = MODELS.find((m) => m.model_id === ids[0]);
    const rowText = await page.textContent(".sel-row >> nth=0");
    ok(rowText.includes(first.brand) && rowText.includes("Ref. " + first.article) && rowText.includes("so'm"), "a line carries the brand, the reference and the price", rowText);
    ok((await page.textContent(".sel-row >> nth=1")).includes(multi.colours[1].variant_id), "a line added from a model page shows its colour's reference");
    ok(!(await page.textContent("#sel-list")).match(/SN[A-Z0-9-]+\d|TBC|\d+ pieces?\b/), "no serial numbers, TBC marks or stock counts on the selection", await page.textContent("#sel-list"));
    const sum = Number((await page.textContent("#sel-sum")).replace(/[^0-9]/g, ""));
    const lineSum = (await page.$$eval(".sel-row .price", (ns) => ns.map((n) => Number(n.textContent.replace(/[^0-9]/g, ""))))).reduce((a, b) => a + b, 0);
    ok(sum === lineSum && sum > 0, "the total is the sum of the lines", { sum, lineSum });
    // the eye
    await menuSwitch(page, "Hide amounts"); await settle(page);
    ok((await page.textContent("#sel-sum")) === "•••" && (await page.$$eval(".sel-row .price", (ns) => ns.every((n) => n.textContent === "•••"))), "the eye hides the prices on the selection too");
    await menuSwitch(page, "Show amounts"); await settle(page);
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
    ok(printed.text.includes("A client") && printed.text.includes("Prepared by Tester") && printed.text.includes("Bukhara 26") && printed.text.includes(first.brand) && printed.text.includes("so'm"),
      "the sheet names the client, who prepared it, the address, the pieces and the prices", printed.text);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector("#print")).visibility) === "hidden" && await page.evaluate(() => document.querySelector("#print").getBoundingClientRect().right < 0), "the sheet is not on screen");
    await page.emulateMedia({ media: "print" });
    ok(await page.evaluate(() => getComputedStyle(document.querySelector("#print")).visibility === "visible" && getComputedStyle(document.querySelector("#print")).position === "static" && getComputedStyle(document.querySelector("#app")).display === "none"), "on paper the sheet is the only thing");
    await page.emulateMedia({ media: "screen" });
    await page.uncheck("#sheet-prices"); await page.fill("#sheet-who", "   "); await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 2);
    ok(!(await page.evaluate(() => window.__sheet)).includes("so'm"), "prices can be left off the sheet");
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
    ok(await clientBar(page) && await count(page, ".sel-row") === 2, "the selection can be turned to the client");
    await leaveClient(page);
    await page.click(".sel-row >> nth=0 >> .sel-remove"); await settle(page);
    ok(await count(page, ".sel-row") === 1 && (await selCount(page)) === "1", "a piece can be taken out on the page");
    await page.click("header.kit-head [data-part=lock]"); await unlock(page);
    ok((await selCount(page)) === "1", "the selection outlives a lock, like 'opened recently'");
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
    if (msg !== null) ok(msg.includes("Ref. ZZ0001 · To order · 8 000 000 so'm (recommended price)") && msg.includes("Ref. ZZ0002 · To order · Price on request"), "selection: the message says To order on the reference line, with the order price or Price on request", msg);
    if (msg !== null) ok(msg.includes("Sizes to order 50-60") && msg.includes("Items marked To order are made to order and are not in the boutique."), "selection: the message gives the sizes to order and says what To order means", msg);
    if (msg !== null) ok(!msg.includes("Ref. " + gone.article + " · To order"), "selection: a sold-out design is not called To order in the message", msg);
    ok((await page.textContent(row("ZZ0001") + " .sel-specs")).includes("Sizes to order") && (await page.textContent(row("ZZ0001") + " .sel-specs")).includes("50-60"), "selection: the row shows the sizes to order where the size would be", await page.textContent(row("ZZ0001") + " .sel-specs"));
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; window.__sheet = document.querySelector("#print").textContent; }; });
    await page.click(".sel-actions .btn:has-text('PDF for the client')"); await page.waitForSelector(".sel-sheet");
    await page.click("#sheet-print"); await page.waitForFunction(() => window.__printed === 1);
    const sheet = await page.evaluate(() => window.__sheet);
    ok(sheet.includes("8 000 000 so'm") && sheet.includes("Price on request"), "selection: the printed sheet carries the order price and Price on request", sheet);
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
    await leaveClient(page);
    await menuSwitch(page, "Hide amounts"); await settle(page);
    ok(await count(page, ".sel-disc") === 0 && (await page.textContent("#sel-sum")) === "•••" && await count(page, "#sel-off") === 0, "with the eye closed there are no boxes and no figures");
    await menuSwitch(page, "Show amounts"); await settle(page);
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
    ok(u && u.text === "Undone." && u.btn === null && (await selCount(page)) === "4", "undo: the bar says Undone. and the menu counts four again", u);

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
    ok((await cart()) === [B, C, D, E].join() && (await kept()) === [B, C, D, E].join() && page.url().includes("#/list") && (await selCount(page)) === "4",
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
    ok((await selCount(page)) === "2", "undo: (on a model page the menu counts two)");
    await undo();
    ok((await cart()) === [A, B, C].join() && await count(page, ".mp-top") === 1 && (await selCount(page)) === "3", "undo: from a model page the piece is back, the page stays and the menu counts three", await cart());

    // Clear, then Undo: every line and every discount is back
    await seed([A, B, C, D]);
    await page.fill("#sel-list .sel-row >> nth=0 >> .sel-disc input", "10");
    await page.fill("#sel-list .sel-row >> nth=2 >> .sel-disc input", "5");
    const disc1 = await discs(), rows1 = await rows();
    await page.click(".sel-actions .linkbtn:has-text('Clear the selection')"); await settle(page);
    u = await bar();
    ok(await count(page, ".sel-empty") === 1 && (await cart()) === "" && (await page.evaluate(() => localStorage.getItem("cat_cart"))) === null && (await discs()) === "[]" && await selCount(page) === null,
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
    ok(await clientBar(page) && u && u.text === "Removed from the selection." && (await cart()) === A, "undo: in client view Remove works the same", u);
    await undo();
    ok((await cart()) === [A, D].join() && await clientBar(page) && await count(page, "#sel-list .sel-row") === 2, "undo: and Undo too, staying in client view", await cart());
    await leaveClient(page); await settle(page);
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
  // client view of the selection: nothing of the staff's on the client's screen, in every state (the same reading as
  // areas/client.js: the page's text and every attribute but a photo's address); the message and the PDF keep brand and reference
  {
    setHeld("new");
    const { ctx, page, errors } = await open(browser);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock), gone = MODELS.find((m) => /^Q/.test(m.model_id) && !m.in_stock && !m.qty_transit && !m.colours && !m.to_order);
    const cart = [{ m: ring.model_id, v: ring.colours[0].variant_id }, ...[shipped.model_id, "ZZ0001", "ZZ0002", "ZZ0003", gone.model_id, "HD0001", "HD0002", "HD0003", "HD0004", "NOPE-1"].map((m) => ({ m, v: null }))];
    const RULES = {
      brand: new RegExp([...new Set(MODELS.map((m) => m.brand))].join("|"), "i"), reference: /\b(Q-?\d+|ZZ\d{4}|NV\d{4}|HD\d{4}|NOPE-1|SN\w+|TR[A-Z]+\d+)\b/,
      reason: /damaged|reserved|booked out|sold out|повреждено|резерв|выдано|нет в наличии|не в продаже/i,
      internal: /TBC|уточняется|colibri|\bref\b|арт\.|discount, %|скидка, %|passcode|код доступа|copy the link|скопировать ссылку|clear the|очистить|colleague|коллег|yours is|к моей подборке/i,
    };
    const read = () => page.evaluate(() => [...document.querySelectorAll("#app, #app *")].flatMap((n) => [...n.attributes].filter((a) => a.name !== "src" && a.name !== "class").map((a) => a.value)
      .concat([...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data))).concat(document.title, [...document.querySelectorAll("#toast, #layer, #print")].map((n) => n.textContent)).join("\n"));
    const found = (t) => Object.entries(RULES).filter(([, re]) => re.test(t)).map(([k, re]) => k + ": " + t.match(re)[0]);
    const loaded = (n) => page.waitForFunction((x) => document.querySelectorAll(".sel-row").length === x && !document.querySelector(".sel-row .skel"), n);
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), cart);
    await page.goto(PAGE + "#/selection"); await page.reload(); await loaded(cart.length);
    const staff = found(await read()).map((x) => x.split(":")[0]);
    ok(["brand", "reference", "reason", "internal"].every((k) => staff.includes(k)), "client selection: the same reading finds every kind on the staff's page", staff);
    const figures = () => page.evaluate(() => [...document.querySelectorAll(".sel-price, #sel-sums")].map((n) => n.textContent).join("|"));
    await page.fill("#sel-list .sel-row >> nth=0 >> .sel-disc input", "7.5");
    const own = await figures();
    const copied = async () => { await page.click(".sel-actions .btn >> nth=1"); await settle(page); return page.evaluate(() => navigator.clipboard.readText()).catch(() => null); };
    const msg = await copied();
    await menuSwitch(page, "Show to a client"); await loaded(cart.length);
    ok(await figures() === own && own.includes("−7.5%"), "client selection: the prices, the discount and the total are the staff's own", [own, await figures()]);
    if (msg !== null) ok(await copied() === msg && msg.includes(ring.brand) && msg.includes("Ref. " + ring.colours[0].variant_id), "client selection: the message is the same as the staff's, with the brand and the reference", msg);
    await page.click(".sel-actions .btn.primary"); await page.waitForFunction(() => S.selSheet && S.selSheet.pdfText);
    const pdf = await page.evaluate(() => S.selSheet.pdfText.join("|"));
    ok(pdf.includes(ring.brand.toUpperCase()) && pdf.includes("Ref. " + ring.colours[0].variant_id), "client selection: the PDF keeps the brand and the reference", pdf);
    await page.click(".sel-sheet header .btn"); await page.waitForTimeout(3300);   // the toast is gone
    for (const l of ["en", "ru"]) {
      await page.evaluate((x) => setLang(x), l); await loaded(cart.length);
      ok(!found(await read()).length, `client selection, ${l}: no brand, reference, reason or internal word`, found(await read()));
      ok(await count(page, ".sel-list a, .sel-list [href]") === 0 && await count(page, ".sel-remove") === cart.length, `client selection, ${l}: no address on a line; Remove stays`);
      ok(await page.$$eval(".sel-row:not(.gone) .nm", (ns) => ns.every((n) => n.textContent.trim())), `client selection, ${l}: every line has a name`);
      const words = await page.$$eval(".sel-row:not(.gone) .stock", (ns) => ns.map((n) => n.className + "|" + n.textContent)), held = "stock request|" + (l === "ru" ? "По запросу" : "On request");
      ok(await count(page, ".sel-row.out") === 0 && words.length === 10 && words.slice(5).every((x) => x === held), `client selection, ${l}: a sold-out design says On request and looks as the held ones do`, words);
    }
    // a name and a collection that say the brand or a reference lose it, on the page only
    const named = await page.evaluate(([id, ref]) => {
      const d = S.cartData[id].data, v = d.variants.find((x) => x.variant_id === ref);
      v.attributes.model_name = { value: d.model.brand + " — Étoile Йод " + ref, flag: "confirmed" }; d.model.collection = d.model.brand + " One"; render();
      return { title: document.querySelector(".sel-row .nm").textContent, kind: document.querySelector(".sel-row .mat").textContent, own: selLine(S.cart[0]).title };
    }, [ring.model_id, ring.colours[0].variant_id]);
    ok(named.title === "Étoile Йод" && named.kind === "Кольцо" && named.own.startsWith(ring.brand) && !found(await read()).length, "client selection: a name that says the brand loses it on the page, not on the sheet", [named, found(await read())]);
    // a line opens its design; a colleague's list and an empty one say nothing of the staff's either
    await page.click(".sel-row .nm >> nth=1"); await page.waitForSelector(".mp-top");
    ok((await page.evaluate(() => S.model.id)) === shipped.model_id, "client selection: a line opens its design");
    await page.goto(PAGE + "#/selection?p=" + ring.model_id + "&p=NOPE-1"); await page.reload(); await loaded(2);
    ok(!found(await read()).length && await count(page, ".sel-actions .btn") === 2, "client selection: a list that came by link, clean too", found(await read()));
    await page.evaluate(() => { S.cart = []; cartSave(); location.hash = "#/selection"; }); await page.waitForSelector(".sel-empty");
    ok(!found(await read()).length && await count(page, ".sel-empty .btn") === 1, "client selection: an empty one", found(await read()));
    await leaveClient(page);
    ok(errors.length === 0, "client selection: no script errors", errors);
    await ctx.close();
    setHeld(false);
  }
  // the page in the house look, at every width and in both languages
  {
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const gone = MODELS.find((m) => /^Q/.test(m.model_id) && !m.in_stock && !m.qty_transit && !m.to_order && !m.colours);
    await page.route("**/catalogue-photos/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") }));
    const cart = [...MODELS.filter((m) => m.in_stock).slice(0, 2), gone, { model_id: "ZZ0001" }].map((m) => ({ m: m.model_id, v: null }));
    await page.evaluate((c) => localStorage.setItem("cat_cart", JSON.stringify(c)), cart);
    await page.goto(PAGE + "#/selection"); await page.reload(); await page.waitForFunction(() => document.querySelector(".sel-row .nm") && !document.querySelector(".sel-row .skel"));
    await page.evaluate((id) => { S.cartData[id].data.photos = [{ path_thumb: "x/1.webp", path_full: "x/1.webp" }]; render(); }, gone.model_id);   // the sold-out design with a photo
    await page.fill("#sel-list .sel-row >> nth=0 >> .sel-disc input", "7.5");
    for (const l of ["en", "ru"]) {
      await page.evaluate((x) => setLang(x), l); await settle(page);
      for (const w of [360, 390, 768, 1023, 1024, 1280, 1850]) {
        await page.setViewportSize({ width: w, height: 900 }); await settle(page);
        const g = await page.evaluate(() => {
          const seen = [...document.querySelectorAll("main *")].filter((n) => n.getClientRects().length), at = (q) => document.querySelector(q).getBoundingClientRect();
          // a word cut in two: its first and last letter are not on one line
          const cut = [];
          for (const n of seen) for (const c of n.childNodes) if (c.nodeType === 3) for (const m of c.data.matchAll(/[\p{L}\d]{2,}/gu)) {
            const r = document.createRange(); r.setStart(c, m.index); r.setEnd(c, m.index + m[0].length);
            if (new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1) cut.push(m[0]);
          }
          const kids = [...document.querySelector(".sel-body").children].map((n) => n.className.split(" ").pop());
          const list = at("#sel-list"), total = at(".sel-total"), first = at(".sel-row"), out = document.querySelector(".sel-row.out");
          return { sw: document.documentElement.scrollWidth <= innerWidth, cut, kids: kids.join(), beside: total.left >= list.right && Math.abs(total.top - list.top) < 1,
            round: seen.filter((n) => getComputedStyle(n).borderRadius !== "0px" || getComputedStyle(n).boxShadow !== "none").length,
            small: seen.filter((n) => n.matches("a, button, input") && !n.closest(".crumbs, p") && (n.getBoundingClientRect().height < 43.5 || n.getBoundingClientRect().width < 43.5)).map((n) => n.className),
            spill: seen.filter((n) => n.matches(".sel-row *, .sel-total *, .sel-actions *") && n.getBoundingClientRect().right > n.closest(".sel-row, .sel-total, .sel-actions").getBoundingClientRect().right + 0.5).map((n) => n.className || n.tagName),
            // the last button in the page is the last one the eye meets too
            order: seen.filter((n) => n.matches(".sel-actions > *")).map((n) => n.getBoundingClientRect()).every((r, i, a) => !i || r.top > a[i - 1].top - 1),
            faded: [...out.querySelectorAll("*")].filter((n) => getComputedStyle(n).opacity !== "1").map((n) => n.tagName).join(), rowFade: getComputedStyle(out).opacity, top: first.top - list.top };
        });
        const wide = w >= 1024;
        ok(g.sw && !g.cut.length && !g.spill.length && !g.round && !g.small.length, `selection ${w}, ${l}: nothing sideways or spilled, no word cut in two, square, 44 px`, g);
        ok(g.kids === (wide ? "sel-list,sel-total" : "sel-actions,sel-list,sel-total") && g.beside === wide && g.order, `selection ${w}, ${l}: ${wide ? "the total and the buttons beside the list" : "the buttons, the list, the total"}`, g);
        ok(g.rowFade === "1" && g.faded === "IMG", `selection ${w}, ${l}: a sold-out line is at full strength, but its photo`, g);
      }
    }
    ok(await page.inputValue("#sel-list .sel-row >> nth=0 >> .sel-disc input") === "7.5" && (await page.textContent("#sel-off")).includes("−"), "selection: turning the device keeps the discount typed");
    ok(errors.length === 0, "selection look: no script errors", errors);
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

  // turning the iPad across 1024 px while a discount is typed: the field, the cursor and the focus stay
  {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1180, height: 820 } });
    await unlock(page);
    await page.evaluate((c) => { S.cart = c; cartSave(); }, MODELS.filter((m) => m.in_stock).slice(0, 3).map((m) => ({ m: m.model_id, v: null })));
    await page.goto(PAGE + "#/selection"); await page.waitForFunction(() => document.querySelectorAll(".sel-row .nm").length === 3);
    for (const sel of ["#sel-list .sel-disc input", "#sel-disc-all"]) for (const [from, to] of [[1180, 820], [820, 1180]]) {
      await page.setViewportSize({ width: from, height: 900 }); await settle(page);
      await page.click(sel); await page.fill(sel, "15"); await page.evaluate((q) => { const n = document.querySelector(q); n.setSelectionRange(1, 1); window.__f = n; }, sel);
      await page.setViewportSize({ width: to, height: 900 }); await settle(page);
      const kept = await page.evaluate(() => [document.activeElement === window.__f, window.__f.selectionStart].join());
      await page.keyboard.type("2");
      ok(kept === "true,1" && await page.inputValue(sel) === "125", `turning the device ${from} to ${to}: ${sel} keeps the focus and the cursor`, [kept, await page.inputValue(sel)]);
      await page.fill(sel, "");
    }
    await page.focus(".sel-actions .btn >> nth=1"); await page.evaluate(() => { window.__f = document.activeElement; }); await page.setViewportSize({ width: 820, height: 900 }); await settle(page);
    ok(await page.evaluate(() => document.activeElement === window.__f), "turning the device: a button keeps the focus too");
    ok(errors.length === 0, "turning the device: no script errors", errors);
    await ctx.close();
  }
};
