// The filter panel and what it asks the server.
//   node qa/test.js filters
const { ok, open, unlock, count, said, settle, openFilters, pickChip, lastF, setLangUI, PAGE, API, total, inStock, transitN, orderN, orderOnlyN, MODELS, setGone, holdFacets, facetsWaiting, releaseFacets, quiet, leaveClient } = require("../page");

module.exports = async (browser) => {
  // -------------------------------- the panel, the pills, Escape
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    await page.goto(PAGE + "#/list?avail=boutique&sort=price_asc"); await page.waitForSelector(".cards .card");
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
    ok(fr.category === "watch" && fr.genders[0] === "men" && fr.price_min_uzs === 50_000_000, "the filters reach the API (price in full so'm, grouped entry accepted)", fr);
    ok((await page.textContent(".listbar .badge")) === "4", "the filter button counts what is on (In stock too)");
    ok(await count(page, ".pills .chip") === 4, "each filter shows as a pill (and In stock, chosen above)");
    await page.click(".pills .chip:has-text('Men'):not(:has-text('Women'))"); await page.waitForFunction(() => !location.hash.includes("gender") && document.querySelectorAll(".pills .chip").length === 3);
    ok(await count(page, ".pills .chip") === 3, "a pill takes its filter off");
    await page.click(".listbar .btn:has-text('Filters')");
    // the bar behind an open panel is shut: the menu cannot open over it (it could before, and Escape had to tell them apart)
    const at = await page.evaluate(() => { const r = document.querySelector(".kit-burger").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    ok(await page.evaluate(([x, y]) => { document.querySelector(".kit-burger").focus(); return document.querySelector("#app").inert && !document.elementFromPoint(x, y).closest("#app") && !!document.activeElement.closest(".sheet"); }, at), "the page behind the open filters is shut, the menu button too");
    await page.keyboard.press("Escape");
    ok(!(await page.isVisible(".sheet")), "Escape closes the filters");
    quiet(errors, "the filters");
    await ctx.close();
  }

  // ------------------------------------ facets, sizes, the price
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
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

    // --------------------------------------- price range (full so'm)
    await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
    await openFilters(page);
    // reversed from/to, grouped digits — should still narrow correctly
    await page.fill(".sheet .grp:has-text('Price') .range input >> nth=0", "120 000 000");
    await page.fill(".sheet .grp:has-text('Price') .range input >> nth=1", "40000000");
    await page.click(".sheet footer .btn.primary");
    await page.waitForFunction(() => location.hash.includes("pmin") || location.hash.includes("pmax"));
    await page.waitForSelector(".cards .card, .empty");
    const pf = lastF(log);
    ok(pf.price_min_uzs === 40_000_000 && pf.price_max_uzs === 120_000_000, "price is full so'm and a reversed from/to is corrected", pf);
    const inBand = MODELS.filter((m) => m.price_max_uzs >= 40_000_000 && m.price_min_uzs <= 120_000_000).length;
    ok(await count(page, ".cards .card") === Math.min(60, inBand) && inBand < total, "the list narrows to the price band", [inBand, await count(page, ".cards .card")]);
    ok(await count(page, ".pills .chip") === 2, "price shows as from/to pills");
    quiet(errors, "the facets");
    await ctx.close();
  }

  // ------------------------------------------ Back and the panel
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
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
    quiet(errors, "Back and the panel");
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

    // Clear filters during a request
    await fresh(); await openHeld(); releaseFacets(0); await goState("ready");
    await page.fill(pmax, "70000000");
    await page.click(".sheet .grp:has-text('Brands') .chip:has-text('Aurelle')"); await waitHeld(1);
    await page.click(".sheet footer .btn:has-text('Clear filters')");
    g = await go();
    ok(g.off && g.text === "Updating…" && await page.inputValue(pmax) === "", T("Clear filters during a request: off at once, the price fields empty"), g);
    releaseFacets(0, "ok", setTotal(7)); await page.waitForTimeout(150);
    ok((await go()).state === "busy", T("the answer from before Clear filters is ignored"), await go());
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
    ok((await go()).text === "Обновляем…", T("Russian: Обновляем…"), await go());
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
    ok((await page.textContent(".card[href='#/model/ZZ0001'] .stock.order")) === "To order" && (await said(page, ".card[href='#/model/ZZ0001'] .price[data-order-price]")).includes("8 000 000") && (await page.textContent(".card[href='#/model/ZZ0002'] .price")) === "Price on request", "v2: the cards read To order with the order price or Price on request");
    ok(await count(page, ".card[href='#/model/ZZ0003'] .stock") === 0 && (await said(page, ".card[href='#/model/ZZ0003'] .price")).includes("20 000 000") && await count(page, ".card[href='#/model/ZZ0003'] .price[data-order-price]") === 0, "v2: a marked design with a piece shows In stock and the piece price, not the order price");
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

  // ============================================ every panel stands on the kit's controller: the filters, the client's sheet, an error report
  for (const [vw, dev] of [["desk", {}], ["phone", { viewport: { width: 390, height: 844 }, touch: true, mobile: true }]]) {
    const T = (s) => "panels " + vw + ": " + s;
    const { ctx, page, errors } = await open(browser, dev);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    await page.evaluate((m) => localStorage.setItem("cat_cart", JSON.stringify([{ m, v: null }])), ring.model_id);
    const PANELS = [["filters", "#/list?avail=all", ".cards .card", "#scope-filters", "header .btn"], ["sheet", "#/selection", ".sel-actions .btn.primary:not([disabled])", ".sel-actions .btn.primary", vw === "desk" ? "#sheet-who" : "header .btn"],
      ["report", "#/model/" + ring.model_id, ".mp-top", "#report-btn", "#rep-msg"]];
    const gone = () => page.waitForSelector(".sheet", { state: "detached" });
    for (const [name, hash, ready, opener, first] of PANELS) {
      await page.goto(PAGE + "#/"); await page.goto(PAGE + hash); await page.reload(); await page.waitForSelector(ready); await settle(page);
      const show = async () => { await page.click(opener); await page.waitForSelector(".sheet"); if (name === "filters") await page.waitForSelector(".sheet .chip .cnt"); };
      const back = () => page.evaluate((o) => document.activeElement === document.querySelector(o) && !document.querySelector("#app").inert && document.querySelector("#app").getAttribute("aria-hidden") === "false", opener);
      await show();
      const at = await page.evaluate((f) => { const b = document.querySelector(".sheet"), r = b.getBoundingClientRect(); return { focus: document.activeElement === b.querySelector(f), inert: document.querySelector("#app").inert, name: b.getAttribute("role") + b.getAttribute("aria-modal") + !!b.getAttribute("aria-label"),
        box: [r.left, r.top, r.width, r.height].map(Math.round).join(), small: [...b.querySelectorAll("button, input:not([type=checkbox]), select, textarea")].filter((n) => n.getClientRects().length && (n.getBoundingClientRect().height < 43.5 || n.getBoundingClientRect().width < 43.5)).map((n) => n.textContent) }; }, first);
      ok(at.focus && at.inert && at.name === "dialogtruetrue" && !at.small.length, T(name + ": the focus goes in, the page behind is shut, 44 px"), at);
      ok(at.box === (vw === "desk" ? "720,0,560,900" : "0,0,390,844"), T(name + ": 560 px from the right, the whole screen on a phone"), at.box);
      const n = await page.evaluate(() => kitLayerFocusables(document.querySelector(".sheet")).length);
      let out = 0;
      for (const key of ["Tab", "Shift+Tab"]) for (let i = 0; i < Math.min(n + 2, 90); i++) { await page.keyboard.press(key); if (!(await page.evaluate(() => !!document.activeElement.closest(".sheet")))) out++; }
      ok(n > 3 && out === 0, T(name + ": Tab and Shift+Tab go round inside"), [n, out]);
      // a page drawn again behind it
      await page.evaluate(() => { window.__a = document.activeElement; render(); }); await settle(page);
      ok(await page.evaluate(() => document.activeElement === window.__a && document.querySelector("#app").inert), T(name + ": the page drawn again behind it: the focus stays, the page stays shut"));
      await page.keyboard.press("Escape"); await gone(); await settle(page);
      ok(await back(), T(name + ": Escape closes it, the focus is on its button again"), await page.evaluate(() => document.activeElement.className));
      if (vw === "desk") { await show(); await page.mouse.click(200, 500); await gone(); await settle(page); ok(await back(), T(name + ": a tap beside it closes it")); }
      await show(); await page.click(".sheet header .btn"); await gone(); await settle(page);
      ok(await back(), T(name + ": Close closes it"));
      const url = page.url(); await show(); await page.goBack(); await gone(); await settle(page);
      ok(page.url() === url && await page.isVisible(opener) && await back(), T(name + ": Back closes it and stays on the page"));
      await page.goBack(); await settle(page);
      ok(page.url() === PAGE + "#/", T(name + ": and the next Back leaves the page: no step is left behind"), page.url());
      await page.goForward(); await page.waitForSelector(ready); await settle(page);
      await show(); await page.evaluate(() => lockDown());
      ok(await page.evaluate(() => S.locked && !document.querySelector("#layer").children.length && !S.panel && !S.sheet && !S.report && !S.selSheet && !kitLayerOpen() && document.querySelector("#app").getAttribute("aria-hidden") === "true"), T(name + ": a lock closes it"));
      await page.goto(PAGE + "#/"); await unlock(page);
    }
    quiet(errors, T("all three"));
    await ctx.close();
  }

  // ------------------------------------------- the panel at a group; the sort in it; what each option asks for
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await page.waitForTimeout(15); };
    const ready = () => page.waitForFunction(() => { const b = document.querySelector(".sheet footer .btn.primary"); return b && b.dataset.state === "ready"; });
    const goneP = () => page.waitForSelector(".sheet", { state: "detached" });
    const at = () => page.evaluate(() => { const s = document.querySelector(".sheet .scroll"), a = document.activeElement, g = a.closest(".grp"); return { group: g && g.querySelector(".lbl").textContent, on: a.getAttribute("aria-pressed"), top: g && Math.round(g.getBoundingClientRect().top - s.getBoundingClientRect().top), scroll: s.scrollTop }; });
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto(PAGE + "#/list?avail=all&brand=Orsino"); await page.waitForSelector(".cards .card");
    await page.click("#scope-brand"); await ready();
    let a = await at();
    ok(a.group === "Brands" && a.on === "true" && a.top === 0 && a.scroll > 0, "Brand opens the panel at the brands, on the one chosen", a);
    await page.keyboard.press("Escape"); await goneP(); await settle(page);
    ok(await page.evaluate(() => document.activeElement.id) === "scope-brand", "and gives the focus back to Brand");
    await page.click("#scope-category"); await ready(); a = await at();
    ok(a.group === "Category" && a.on === "false" && a.top === 0, "Category opens it at the categories", a);
    await page.keyboard.press("Escape"); await goneP();
    await page.click("#scope-filters"); await ready(); a = await at();
    ok(a.group === null && a.scroll === 0, "Filters opens it at its top", a);
    await page.keyboard.press("Escape"); await goneP();
    // a slow count: what the person began meanwhile is not taken away
    holdFacets(true); await page.click("#scope-brand"); await until(() => facetsWaiting().length === 1);
    await page.click(".sheet .range input >> nth=0"); await page.keyboard.type("70"); await until(() => facetsWaiting().length === 2);
    releaseFacets(1); await ready();
    ok(await page.evaluate(() => document.activeElement.value === "70" && document.activeElement.selectionStart === 2), "the brands come while a price is typed: the cursor stays in the price");
    releaseFacets(0); holdFacets(false); await page.keyboard.press("Escape"); await goneP();

    // the sort, first in the panel at every width, asks for what the pick list beside Filters asked for
    for (const w of [390, 768, 1024, 1280, 1850]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.click("#scope-filters"); await ready();
      const s = await page.evaluate(() => { const g = document.querySelector(".sheet .grp"); return [g.querySelector(".lbl").textContent, g.getClientRects().length, [...g.querySelectorAll("[aria-pressed=true]")].map((n) => n.dataset.sort).join(), document.querySelectorAll("#app select").length, document.documentElement.scrollWidth <= innerWidth]; });
      ok(JSON.stringify(s) === '["Sort",1,"newest",0,true]', "the sort is the panel's first group at " + w, s);
      await page.keyboard.press("Escape"); await goneP();
    }
    for (const k of ["brand", "price_asc", "price_desc", "reference", "completeness", "newest"]) {
      await page.click("#scope-filters"); await ready();
      const asked = log.filter((b) => b.action === "facets").length;
      await page.click(`.sheet [data-sort=${k}]`); await page.waitForTimeout(350);
      ok(log.filter((b) => b.action === "facets").length === asked, "sort " + k + ": no count is asked for: it changes none");
      await page.click(".sheet footer .btn.primary"); await goneP(); await page.waitForSelector(".cards .card");
      const r = log.filter((b) => b.action === "list" && b.filter_version === 2).at(-1);
      ok(JSON.stringify([r.filters, r.sort, r.limit, r.offset]) === JSON.stringify([{ brands: ["Orsino"] }, k, 60, 0]) && page.url().endsWith("#/list?brand=Orsino&avail=all" + (k === "newest" ? "" : "&sort=" + k)), "sort " + k + ": the request and the address", [r, page.url()]);
    }
    await page.waitForFunction(() => document.activeElement.id === "scope-filters").catch(() => {});
    ok(await page.evaluate(() => document.activeElement.id) === "scope-filters", "after Show N the focus is on Filters again");
    // one option of every group: exactly its filter is asked for
    const KEYS = { Category: "category", "Retail category": "types", Size: "sizes", Brands: "brands", Collection: "collections", Metal: "materials", Stones: "stone_presence", "Stone type": "stone_types", Movement: "movements", "Case size, mm": "case_diameters_mm", Gender: "genders", Stock: "availability" };
    const seen = [];
    for (const [label, key] of Object.entries(KEYS)) {
      await page.goto(PAGE + "#/list?avail=all"); await page.waitForSelector(".cards .card");
      await page.click("#scope-filters"); await ready();
      const value = await page.evaluate(([l, k]) => { const f = S.sheetF.facets.find((x) => x.key === k); if (!f || !f.applicable) return null; const op = f.options.filter((x) => x.count > 0 && x.value !== "all" && x.value !== "unspecified").at(-1);
        const g = [...document.querySelectorAll(".sheet .grp")].find((n) => n.querySelector(".lbl") && n.querySelector(".lbl").textContent === l); [...g.querySelectorAll(".chip")].find((n) => n.firstChild.textContent === v2FacetLabel(k, op.value, op.metadata)).click(); return op.value; }, [label, key]);
      await ready(); await page.click(".sheet footer .btn.primary"); await goneP(); await settle(page);
      const single = ["category", "stone_presence", "availability"].includes(key), want = { [key]: single ? value : [value] };
      const got = log.filter((b) => b.action === "list" && b.filter_version === 2).at(-1).filters;
      if (value === null || JSON.stringify(got) !== JSON.stringify(want)) seen.push([label, value, got]);
    }
    ok(!seen.length, "every group: its option asks for exactly its own filter", seen);

    // client view: no Sold out, no numbers on the options, and "Show N" is what the list then has
    await page.evaluate(() => setClient(true));
    for (const q of ["avail=all", "avail=all&brand=Aurelle", "avail=boutique"]) {
      await page.goto(PAGE + "#/list?" + q); await page.waitForSelector(".cards .card");
      await page.waitForFunction(() => /\d/.test(document.querySelector(".count-line span").textContent));
      const n = Number((await page.textContent(".count-line span")).replace(/\D/g, ""));
      await page.click("#scope-filters"); await ready();
      const c = await page.evaluate(() => ({ stock: [...document.querySelectorAll(".sheet .grp")].find((g) => g.querySelector(".lbl").textContent === "Stock").textContent, nums: document.querySelectorAll(".sheet .cnt").length, go: document.querySelector(".sheet footer .btn.primary").textContent }));
      ok(!c.stock.includes("Sold out") && c.stock.includes("In stock") && c.nums === 0 && c.go === "Show " + n, "client view, " + q + ": no Sold out, no numbers, and Show N is the list's own number", [c, n]);
      await page.keyboard.press("Escape"); await goneP(); await settle(page);
    }
    await leaveClient(page); await page.waitForSelector(".cards .card");
    quiet(errors, "the panel at a group");
    await ctx.close();
  }

  // ------------------------------------------- Clear filters takes the search off as well, as in every tool (VIS-26 F2)
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const show = () => page.evaluate(() => document.querySelector(".sheet footer .btn.primary").textContent);
    const search = async () => {
      await page.goto(PAGE + "#/list?q=zzzz&brand=Aurelle"); await page.waitForSelector(".empty");
      await page.click("#scope-filters"); await page.waitForFunction(() => S.sheetState === "ready");
    };
    await search();
    const before = await show();
    await page.click(".sheet footer .btn:has-text('Clear filters')"); await page.waitForTimeout(450); await page.waitForFunction(() => S.sheetState === "ready");
    ok(before === "Show 0" && await show() === "Show " + inStock && log.filter((r) => r.action === "facets").at(-1).filters.availability === "boutique", "Clear filters with a search: the count is of the list without the search", [before, await show()]);
    await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" }); await page.waitForTimeout(400);
    ok(await page.inputValue("#q-list") === "zzzz" && page.url().includes("brand=Aurelle") && await count(page, ".empty") === 1, "Clear filters with a search, then Escape: nothing was applied, the search stays", page.url());
    await search();
    await page.click(".sheet footer .btn:has-text('Clear filters')"); await page.waitForTimeout(450); await page.waitForFunction(() => S.sheetState === "ready");
    await page.click(".sheet footer .btn.primary"); await page.waitForSelector(".sheet", { state: "detached" }); await page.waitForSelector(".cards .card"); await page.waitForTimeout(400);
    ok(await page.inputValue("#q-list") === "" && !page.url().includes("q=") && !lastF(log).q && !(lastF(log).brands || []).length, "Clear filters with a search, then Show: the search box is empty and the list is the usual one", [page.url(), lastF(log)]);
    quiet(errors, "Clear filters with a search");
    await ctx.close();
  }

  // ------------------------------------------- a search still waiting is applied before the panel opens
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    for (const [way, close] of [["Escape", () => page.keyboard.press("Escape")], ["Close", () => page.click(".sheet header .btn")], ["Show N", () => page.click(".sheet footer .btn.primary")]]) {
      await page.goto(PAGE + "#/list?avail=all&type=" + { Escape: "ring", Close: "watch", "Show N": "necklace" }[way]); await page.waitForSelector(".cards .card");
      await page.click("#q-list"); await page.keyboard.type("uno"); await page.click("#scope-filters");
      ok(await page.evaluate(() => !!S.sheet && S.sheet.q === "uno" && location.hash.includes("q=uno")), `a search still waiting, ${way}: the panel opens on it`, await page.evaluate(() => [S.sheet && S.sheet.q, location.hash]));
      await page.waitForFunction(() => S.sheetState === "ready"); await page.waitForTimeout(500);
      ok(await page.evaluate(() => !!document.activeElement.closest(".sheet")), `a search still waiting, ${way}: the focus stays in the panel`);
      await close(); await page.waitForSelector(".sheet", { state: "detached" }); await page.waitForTimeout(500);
      ok(lastF(log).q === "uno" && await page.inputValue("#q-list") === "uno" && page.url().includes("q=uno"), `a search still waiting, ${way}: it stays`, [lastF(log).q, page.url()]);
      ok(await page.evaluate(() => document.activeElement.id) === "scope-filters", `a search still waiting, ${way}: the focus is on Filters`, await page.evaluate(() => document.activeElement.id || document.activeElement.tagName));
    }
    ok(errors.length === 0, "a search still waiting: no script errors", errors);
    await ctx.close();
  }
};
