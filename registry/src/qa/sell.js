// "Sell this" in the Catalogue opens the till with the piece on the sale (sell.js).
const { check, setup, login, addLine, scan, chooseLang, norm, yes, no, gates, mock, smallButtons, noHScroll, shot, PAGE_URL } = require("./lib");
const V = { width: 1180, height: 820 };
const at = (serial) => "#/sell/" + encodeURIComponent(serial);
const serials = (page) => page.evaluate(() => S.sale.lines.map((l) => l.serial).join());
const toast = async (page) => norm(await page.textContent("#toast"));
const hash = (page) => page.evaluate(() => location.hash);
const settled = (page) => page.waitForFunction(() => location.hash !== "" && !location.hash.startsWith("#/sell"));
const said = (page, words) => page.waitForFunction((w) => document.querySelector("#toast.show") && document.querySelector("#toast").textContent.includes(w), words);
// A design page of the Catalogue, as far as the till can tell: the mark of its link (ui/back.js) and the address.
async function fromCatalogue(page, serial) {
  await page.evaluate(() => { history.replaceState(null, "", "#/tickets"); });
  await page.evaluate((h) => { const to = location.pathname + "?" + Date.now() + h; kitBackMark("catalogue", "model", new URL(to, location.href).href); location.assign(to); }, at(serial));
  await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref && !location.hash.startsWith("#/sell") && location.search);
}

module.exports = async (run, browser) => {
  await run("sell: a new sale", async () => {
    const { ctx, page, errors } = await setup(browser, V, { hash: at("ZZ.00.30001") });
    await page.waitForSelector("#lines .line");
    check("sell: the piece is on a new sale, with Inventory's price", await serials(page) === "ZZ.00.30001" && await page.evaluate(() => S.sale.lines[0].price_uzs > 0 && S.sale.lines[0].discount_pct === 0));
    check("sell: nobody is chosen as the seller or the client, nothing is posted or suspended", await page.evaluate(() => !S.sale.seller && !S.sale.client_id && !S.sale.walk_in) && !mock.state.calls.some((c) => /^(post|suspend)/.test(c.action)));
    check("sell: the address is the sale's", await hash(page) === "#/sale", await hash(page));
    check("sell: opened by a plain link there is no way back to offer", !await page.$("#sell-back"));
    await page.reload(); await page.waitForSelector("#lines .line"); await page.waitForTimeout(200);
    check("sell: a reload keeps the piece, once", await serials(page) === "ZZ.00.30001", await serials(page));
    await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.40001"));
    await page.waitForFunction(() => S.sale.lines.length === 2);
    check("sell: a changed address on the open till adds to the sale and says so", await toast(page) === "Added to the sale in progress: 2 pieces." && await hash(page) === "#/sale", await toast(page));
    await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.40001")); await said(page, "Already in this sale");
    check("sell: the same piece is not on it twice", await serials(page) === "ZZ.00.30001,ZZ.00.40001" && await hash(page) === "#/sale");
    check("sell: no script errors", !errors.length, errors.join());
    await ctx.close();
  });

  await run("sell: a barcode shared by several copies", async () => {
    const { ctx, page } = await setup(browser, V, { hash: at("ZZ.00.20002") });
    await page.waitForSelector("#lines .line");
    check("sell: the very copy that was chosen", await serials(page) === "ZZ.00.20002", await serials(page));
    await ctx.close();
  });

  await run("sell: a piece that cannot be sold", async () => {
    for (const [state, why] of [["sold", "Sold"], ["reserved", "Reserved"], ["booked_out", "Marketing"], ["damaged", "Damaged"]]) {
      const { ctx, page } = await setup(browser, V);
      mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").state = state;
      await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.30001")); await said(page, "was not added");
      check("sell: " + state + " is not added and says why", await toast(page) === "ZZ.00.30001 was not added. It cannot be sold: " + why + "." && !await serials(page) && await hash(page) === "#/sale", await toast(page));
      await ctx.close();
    }
    const { ctx, page } = await setup(browser, V);
    await addLine(page, "ZZ.00.30001"); await page.click("#suspend"); await page.waitForFunction(() => !S.sale.lines.length);
    await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.30001")); await said(page, "in suspended sale");
    check("sell: a piece in a suspended sale is not added and names the sale", /It cannot be sold: in suspended sale #\d+\.$/.test(await toast(page)) && !await serials(page), await toast(page));
    for (const bad of ["#/sell/ZZ-NOWHERE", "#/sell/%E0%A4%A", "#/sell/Messika"]) {
      await page.evaluate((h) => { document.querySelector("#toast").classList.remove("show"); location.hash = h; }, bad); await said(page, "was not found");
      check("sell: " + bad + " adds nothing", !await serials(page) && await hash(page) === "#/sale", await toast(page));
    }
    await ctx.close();
  });

  await run("sell: there and back", async () => {
    const { ctx, page, errors } = await setup(browser, V, { hash: "#/tickets" });
    await fromCatalogue(page, "ZZ.00.30001"); await page.waitForSelector("#lines .line");
    check("sell: the sale offers the way back to the design", norm(await page.textContent("#sell-back")) === "← Back to model");
    check("sell: the page fits and its buttons can be tapped", await noHScroll(page) && !(await smallButtons(page)).length, (await smallButtons(page)).join());
    await shot(page, "sell-1180-en");
    await page.setViewportSize({ width: 390, height: 844 }); await chooseLang(page, "ru");
    check("sell: the same on a phone, in Russian", norm(await page.textContent("#sell-back")) === "← Назад к модели" && await noHScroll(page) && !(await smallButtons(page)).length, (await smallButtons(page)).join());
    await shot(page, "sell-390-ru");
    await chooseLang(page, "en"); await page.setViewportSize(V);
    await page.click("#sell-back"); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && location.hash === "#/tickets");
    check("sell: back without a question", true);
    // the design page of the test is the till itself: what it took back from the tab is put aside again, as the Catalogue would leave it
    const kept = await page.evaluate(() => { keepSale(); return JSON.parse(sessionStorage.getItem("sales_kept_sale")); });
    check("sell: the sale was kept on the way back, with whose it is", kept && kept.sale.lines.length === 1 && !!kept.by, JSON.stringify(kept && kept.by));
    await page.evaluate(() => { S.sellTrip = false; });
    await fromCatalogue(page, "ZZ.00.40001"); await page.waitForFunction(() => S.sale.lines.length === 2);
    check("sell: the second piece joins the sale and the till says so", await serials(page) === "ZZ.00.30001,ZZ.00.40001" && /Added to the sale in progress: 2 pieces\./.test(await toast(page)), await toast(page));
    check("sell: no script errors on the trip", !errors.length, errors.join());
    // leaving by the menu asks, and Leave drops the sale
    await page.click("header.kit-head a"); await yes(page);
    await page.waitForFunction(() => typeof S === "undefined" || !document.querySelector("#sell-back"));
    await page.goto(PAGE_URL + "?x=1"); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    check("sell: left behind with Leave, the sale does not come back", !await serials(page), await serials(page));
    await ctx.close();
  });

  await run("sell: another person's sale", async () => {
    const { ctx, page } = await setup(browser, V);
    await addLine(page, "ZZ.00.30001"); await page.evaluate(() => lockDown());
    await page.evaluate((h) => { history.replaceState(null, "", h); }, at("ZZ.00.40001"));
    await login(page, "rep"); await said(page, "was not added");
    check("sell: nothing goes on it, and the till says whose it is", await serials(page) === "ZZ.00.30001" && /The sale on screen was begun by .+\. Post it, suspend it/.test(await toast(page)), await toast(page));
    await page.click("#lines .l-x"); await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.40001")); await page.waitForSelector("#lines .line");
    check("sell: once its pieces are off, a sale of one's own begins", await serials(page) === "ZZ.00.40001" && await page.evaluate(() => S.sale.made_by === S.name));
    await ctx.close();
  });

  await run("sell: locked before the answer", async () => {
    const { ctx, page } = await setup(browser, V);
    await page.evaluate((h) => { S.token = "zz-gone"; location.hash = h; }, at("ZZ.00.30001"));
    await page.waitForFunction(() => S.locked);
    check("sell: the address waits for the sign-in", (await gates(page)).length > 0 && (await hash(page)) === at("ZZ.00.30001"), await hash(page));
    await login(page); await page.waitForSelector("#lines .line");
    check("sell: after it the piece is on the sale, once", await serials(page) === "ZZ.00.30001" && await hash(page) === "#/sale");
    await ctx.close();
  });

  await run("sell: a sale with unknown status, and no right to sell", async () => {
    const a = await setup(browser, V);
    await a.page.evaluate((h) => { S.attempt = { id: "zz", account: S.name, mode: S.mode, state: "unknown", at: new Date().toISOString(), sale: newSale() }; window.__h = h; return sellFromAddress(); }, "");
    await a.page.evaluate((h) => { history.replaceState(null, "", h); return sellFromAddress(); }, at("ZZ.00.30001"));
    check("sell: that sale comes first, nothing is added", !await serials(a.page) && /First settle the sale whose status is unknown\./.test(await toast(a.page)), await toast(a.page));
    await a.ctx.close();
    const b = await setup(browser, V, { login: false });
    await b.page.evaluate((h) => history.replaceState(null, "", h), at("ZZ.00.30001")); await login(b.page, "keeper"); await settled(b.page);
    check("sell: without the right to make sales nothing is added", !await serials(b.page) && /cannot make sales/.test(await b.page.textContent("#main")));
    await b.ctx.close();
  });
};
