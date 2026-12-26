// "Sell this" in the Catalogue opens the till with the piece on the sale (sell.js).
const { check, setup, login, addLine, scan, chooseLang, norm, yes, no, gates, mock, smallButtons, noHScroll, shot, PAGE_URL, toPay, addPay, post } = require("./lib");
const V = { width: 1180, height: 820 };
const at = (serial) => "#/sell/" + encodeURIComponent(serial);
const serials = (page) => page.evaluate(() => S.sale.lines.map((l) => l.serial).join());
const toast = async (page) => norm(await page.textContent("#toast"));
const hash = (page) => page.evaluate(() => location.hash);
const settle = (page) => page.waitForTimeout(150);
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
    await page.evaluate(() => { S.sale.trip = undefined; });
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

  await run("sell: the trip outlives a reload and a sign-in", async () => {
    const { ctx, page, errors } = await setup(browser, V, { hash: "#/tickets" });
    await fromCatalogue(page, "ZZ.00.30001"); await page.waitForSelector("#lines .line");
    for (const n of [1, 2, 3]) { await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref); check("sell: reload " + n + ": the sale and the way back are there", await serials(page) === "ZZ.00.30001" && !!await page.$("#sell-back"), await serials(page)); }
    await page.evaluate(() => lockDown()); await login(page); await page.waitForSelector("#lines .line");
    check("sell: after a lock and a sign-in too", await serials(page) === "ZZ.00.30001" && !!await page.$("#sell-back"));
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForSelector("#screen-tickets");
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#sell-back");
    await toPay(page); await page.click(".kit-tabs a[href='#/sale']"); await page.waitForSelector("#sell-back");
    const steps = await page.evaluate(() => sellSteps());
    await page.click("#sell-back"); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref && !location.search);
    check("sell: after Tickets and Payment the way back is still offered and goes to the design", steps === 5 && await hash(page) === "#/tickets", steps + " " + await hash(page));
    check("sell: the sale with its seller came along", await serials(page) === "ZZ.00.30001" && await page.evaluate(() => !!S.sale.seller && S.sale.walk_in));
    check("sell: no script errors", !errors.length, errors.join()); await ctx.close();
  });

  await run("sell: what the person does before the answer", async () => {
    // the search answers only when it is let go
    const slow = async (action) => {
      const x = await setup(browser, V); let go; const gate = new Promise((r) => { go = r; }); let seen; const asked = new Promise((r) => { seen = r; });
      await addLine(x.page, "ZZ.00.80001");
      await x.page.route("**/functions/v1/sales-api", async (r) => { const b = JSON.parse(r.request().postData() || "{}"); if (b.action === action) { seen(); await gate; } return r.fallback(); });
      return { ...x, go, asked };
    };
    let x = await slow("search");
    await x.page.evaluate((h) => { location.hash = h; }, at("ZZ.00.30001")); await x.asked;
    check("sell: the till says that it is looking the piece up", norm(await x.page.textContent("#sell-wait")) === "Looking up ZZ.00.30001…");
    await x.page.evaluate(() => { location.hash = "#/pay"; }); await x.page.waitForSelector("#screen-pay"); x.go(); await said(x.page, "was not added");
    check("sell: on Payment nothing is added under the person's hands, and it is said", await serials(x.page) === "ZZ.00.80001" && await hash(x.page) === "#/pay" && /The sale went on/.test(await toast(x.page)), await toast(x.page));
    await x.ctx.close();
    x = await slow("search");
    await x.page.evaluate((h) => { location.hash = h; }, at("ZZ.00.30001")); await x.asked;
    await x.page.evaluate((h) => { location.hash = h; }, at("ZZ.00.40001")); await settle(x.page); x.go();
    await x.page.waitForFunction(() => S.sale.lines.length === 3);
    check("sell: a second piece asked for meanwhile is added too", await serials(x.page) === "ZZ.00.80001,ZZ.00.30001,ZZ.00.40001" && await hash(x.page) === "#/sale" && !await x.page.$("#sell-wait"));
    await x.ctx.close();
    x = await slow("suspend");
    await x.page.click("#suspend"); await x.asked;
    await x.page.evaluate((h) => { location.hash = h; }, at("ZZ.00.30001")); await settle(x.page);
    check("sell: nothing joins a sale that is being suspended", await serials(x.page) === "ZZ.00.80001"); x.go();
    await x.page.waitForFunction(() => S.sale.lines.length === 1 && S.sale.lines[0].serial === "ZZ.00.30001");
    check("sell: the piece begins the next sale", await x.page.evaluate(() => S.sale.draft_id === null) && mock.state.drafts.some((d) => d.lines.length === 1));
    await x.ctx.close();
  });

  await run("sell: left after a suspend, a post, or while suspending", async () => {
    const { ctx, page } = await setup(browser, V, { hash: at("ZZ.00.30001") });
    const kept = () => page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent("pagehide")); return JSON.parse(sessionStorage.getItem("sales_kept_sale")); });
    await page.waitForSelector("#lines .line");
    await page.click("#lines .l-x"); await page.click("#walk-in"); await page.evaluate(() => { useClient("DLD-9001", "Zz"); });
    check("sell: a sale with its client and no piece is kept", (await kept()).sale.client_id === "DLD-9001");
    await page.evaluate(() => sessionStorage.removeItem("sales_kept_sale"));
    await addLine(page, "ZZ.00.30001"); await page.click("#suspend"); await page.waitForFunction(() => !S.sale.lines.length);
    check("sell: a suspended sale is not kept as well", await kept() === null);
    await addLine(page, "ZZ.00.80001"); await toPay(page); await addPay(page, "transfer", "99000000"); await post(page); await page.waitForFunction(() => S.lastPosted);
    check("sell: nor is a posted one", await kept() === null);
    // the page was left before the answer to Suspend: the server has the sale, and so has the tab
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#screen-sale");
    await addLine(page, "ZZ.00.40001");
    await page.evaluate(async () => { const s = S.sale; s.suspend_asked = true; keepSale(); await api("suspend", { sale: suspendBody(s), expect_mode: S.mode }); S.sale = newSale(); keptOf = null; });
    const was = await page.evaluate(() => sessionStorage.getItem("sales_kept_sale")); check("sell: the copy says that it was being suspended", JSON.parse(was).sale.suspend_asked === true);
    await page.reload(); await said(page, "Sale suspended as #");
    check("sell: found among the suspended ones, it is not on screen as well", !await serials(page));
    await ctx.close();
  });

  await run("sell: a page from the browser's cache", async () => {
    const { ctx, page } = await setup(browser, V); const back = () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await addLine(page, "ZZ.00.30001"); await page.evaluate(() => keepSale());
    // another page of the till took the copy and added a piece
    await page.evaluate(() => { const k = JSON.parse(sessionStorage.getItem("sales_kept_sale")); k.sale.trip = true; k.sale.lines.push({ ...k.sale.lines[0], piece_id: "zz", serial: "ZZ-2" }); sessionStorage.setItem("sales_kept_sale", JSON.stringify(k)); });
    await back(); check("sell: it takes the newer sale", await serials(page) === "ZZ.00.30001,ZZ-2" && await page.evaluate(() => sessionStorage.getItem("sales_kept_sale") === null), await serials(page));
    await page.evaluate(() => { S.sale.trip = undefined; keepSale(); });
    await back(); check("sell: an ordinary sale set aside for a trip stays as the page has it", await serials(page) === "ZZ.00.30001,ZZ-2" && await page.evaluate(() => sessionStorage.getItem("sales_kept_sale") === null));
    await page.evaluate(() => { keepSale(); sessionStorage.removeItem("sales_kept_sale"); });
    await back(); check("sell: without a copy in the tab too", await serials(page) === "ZZ.00.30001,ZZ-2", await serials(page));
    await ctx.close();
  });

  await run("sell: a notice of the start stays, a damaged address opens the till", async () => {
    const { ctx, page, errors } = await setup(browser, V);
    await page.evaluate((h) => { history.replaceState(null, "", h); return sellFromAddress("Zz another sale is kept."); }, at("ZZ-NOWHERE"));
    check("sell: a refusal says the start's notice too", /was not added\..*Zz another sale is kept\.$/.test(await toast(page)), await toast(page));
    await page.goto(PAGE_URL + "?y=1#/sell/%E0%A4%A"); await said(page, "was not found");
    check("sell: a damaged address leaves a working till", !!await page.$("#q") && await hash(page) === "#/sale" && !errors.length, errors.join());
    await ctx.close();
  });

  await run("sell: the trip ends with its sale", async () => {
    const { ctx, page } = await setup(browser, V, { hash: at("ZZ.00.30001") });
    const hide = () => page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent("pagehide")); return sessionStorage.getItem("sales_kept_sale"); });
    await page.waitForSelector("#lines .line"); await page.evaluate(() => keepSale());
    await page.click("#suspend"); await page.waitForFunction(() => !S.sale.lines.length);
    await page.evaluate(() => { useClient("DLD-9001", "Zz"); });
    check("sell: the next sale's client is not kept, nor the copy of the one that is over", await hide() === null);
    await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    check("sell: a reload clears it, as before", await page.evaluate(() => !S.sale.client_id));
    // a trip's sale emptied of its pieces, left by the menu
    await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.80001")); await page.waitForSelector("#lines .line");
    await page.click("#lines .l-x"); await page.evaluate(() => { useClient("DLD-9001", "Zz"); }); await page.evaluate(() => beforeLeave("../crm/"));
    check("sell: left by the menu without a piece, its client is not kept", await hide() === null);
    await ctx.close();
  });

  await run("sell: a sale begun by a scan on the trip", async () => {
    const { ctx, page } = await setup(browser, V, { hash: "#/tickets" });
    await fromCatalogue(page, "ZZ.00.99999"); await page.waitForSelector("#sell-back");
    await scan(page, "ZZ.00.30001"); await page.waitForSelector("#lines .line");
    await page.evaluate(() => history.back()); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref && !sellAt);
    await fromCatalogue(page, "ZZ.00.40001"); await page.waitForFunction(() => S.sale.lines.length === 2);
    check("sell: left by the browser's Back it is kept, and the next piece joins it", await serials(page) === "ZZ.00.30001,ZZ.00.40001", await serials(page));
    // a person who may not post has no list of suspended sales: the question stays open
    check("sell: without the list the mark of a Suspend stays", await page.evaluate(async () => { S.sale.suspend_asked = true; S.rights.post = false; await keptSuspending(); return S.sale.suspend_asked === true; }));
    await ctx.close();
  });

  await run("sell: a typed total on the trip", async () => {
    // the steps back to the design, against the entries really there
    const { ctx, page } = await setup(browser, V, { hash: "#/tickets" });
    await fromCatalogue(page, "ZZ.00.30001"); await page.waitForSelector("#sell-back");
    const from = await page.evaluate(() => history.length - sellSteps());
    const right = () => page.evaluate((f) => sellSteps() === history.length - f, from);
    const tickets = async () => { await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForSelector("#screen-tickets"); await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#sell-back"); };
    const typed = async () => { await page.click("#set-total"); await page.fill("#set-total-in", "1000"); await page.waitForFunction(() => history.state && history.state.kitUnsavedGuard); };
    const cancel = async () => { await page.click("#set-total-box button:text-is('Cancel')"); await page.waitForFunction(() => !document.querySelector("#set-total-box")); await settle(page); };
    await typed(); await cancel(); await tickets();
    check("sell: a total typed on the first screen and left is counted in the way back", await right());
    await typed(); await cancel(); await tickets();
    check("sell: and on a later one", await right());
    await typed(); await page.evaluate(() => history.back()); await settle(page); await no(page); await settle(page);
    check("sell: a Back that was answered with Stay adds nothing", await right());
    await cancel(); await page.evaluate(() => { window.zzOld = 1; }); await page.click("#sell-back"); await page.waitForFunction(() => !window.zzOld && typeof S !== "undefined" && S.ref);
    check("sell: the button leads to the page before the till", !(await page.evaluate(() => location.search)) && await hash(page) === "#/tickets", page.url());
    await ctx.close();
  });

  await run("sell: Suspend without an answer", async () => {
    const { ctx, page } = await setup(browser, V, { hash: at("ZZ.00.30001") }); await page.waitForSelector("#lines .line");
    let how = "lost";
    await page.route("**/functions/v1/sales-api", async (r) => { const b = JSON.parse(r.request().postData() || "{}");
      if (b.action === "suspend" && how === "lost") { mock.handle(b); return r.abort(); }
      if (b.action === "drafts" && how !== "read") return r.abort(); return r.fallback(); });
    await page.click("#suspend"); await said(page, "not known whether the sale was suspended");
    await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.40001")); await said(page, "ZZ.00.40001 was not added");
    check("sell: while that is not known no piece joins the sale", await serials(page) === "ZZ.00.30001" && /not known whether the sale was suspended/.test(await toast(page)), await toast(page));
    await page.reload(); await page.waitForSelector("#lines .line");
    check("sell: a reload does not forget it", await page.evaluate(() => S.sale.suspend_asked === true));
    how = "read"; await page.evaluate((h) => { location.hash = h; }, at("ZZ.00.40001")); await page.waitForFunction(() => S.sale.lines.length === 1 && S.sale.lines[0].serial === "ZZ.00.40001");
    check("sell: once the list is read the sale is where it is, and the piece begins the next", await page.evaluate(() => !S.sale.suspend_asked));
    await ctx.close();
  });

  await run("sell: the lock on a later step, and an old address", async () => {
    const { ctx, page } = await setup(browser, V, { hash: "#/tickets" });
    await fromCatalogue(page, "ZZ.00.30001"); await page.waitForSelector("#sell-back");
    await page.evaluate(() => { location.hash = "#/tickets"; }); await page.waitForSelector("#screen-tickets");
    await page.evaluate(() => { location.hash = "#/sale"; }); await page.waitForSelector("#sell-back");
    await page.evaluate(() => { lockDown(); history.replaceState(null, "", location.href); }); await login(page); await page.waitForSelector("#lines .line");
    check("sell: the way back is there after the sign-in, with its steps", !!await page.$("#sell-back") && await page.evaluate(() => sellSteps()) === 3);
    await page.evaluate((h) => { history.pushState({ sellAsked: true }, "", h); history.pushState(null, "", "#/pay"); history.back(); }, at("ZZ.00.40001"));
    await page.waitForFunction(() => location.hash === "#/sale"); await settle(page);
    check("sell: Back to an address already answered adds nothing", await serials(page) === "ZZ.00.30001", await serials(page));
    await ctx.close();
  });
};
