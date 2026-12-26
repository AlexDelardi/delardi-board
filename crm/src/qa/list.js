// The CRM's checks, the list: the filter bar, folded and open, on a computer and an iPad.
// Run by qa/test.js: node qa/test.js list
const { setColumnFilter, openPanel, check, setup, settled, noHScroll, measure } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------- the filter bar, folded (v14)
  await run("list 1: the filter bar, folded", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 1000 });
    await settled(page);
    const onScreen = (sel) => page.$$eval(sel, (ns) => ns.filter((n) => n.getBoundingClientRect().width > 0).length);
    check("bar: one row, not nine selects", await onScreen(".toolbar select") === 0);
    check("bar: search, Filters and the two actions are what is on it",
      await page.isVisible(".toolbar input[type=search]") && await page.isVisible(".filters-toggle")
      && await page.isVisible('.toolbar [data-act="add-client"]') && await page.isVisible('.toolbar [data-act="export"]'));
    check("bar: nothing on, nothing counted", (await page.textContent(".filters-toggle")).trim() === "Filters");
    check("bar: and no pills", (await page.$$("#fpills .fpill")).length === 0);

    // two filters, set the way the page sets them
    await setColumnFilter(page, "abc", ["A", "B"]);
    await settled(page);
    await page.evaluate(() => setFilter({ status: "lead" }));
    await settled(page);
    check("bar: the button counts what is on", (await page.textContent(".filters-toggle")).includes("(2)"),
      await page.textContent(".filters-toggle"));
    const pills = await page.$$eval("#fpills .fpill", (ns) => ns.map((n) => n.textContent.replace(/×$/, "").trim()));
    check("bar: a pill for each, saying what it is", pills.length === 2
      && pills.some((p) => /^Status\s*Telegram leads$/.test(p)) && pills.some((p) => /^ABC\s*A, B$/.test(p)), pills.join(" | "));
    const count = await page.textContent(".listbar"), counted = /of\s+(\d+)/.exec(count), narrowed = counted ? Number(counted[1]) : /No records match/.test(count) ? 0 : 99;
    check("bar: and the list is actually narrowed", narrowed < 48, String(narrowed));
    check("bar: the list bar no longer repeats them on a desktop", !(await page.$(".listbar .scope")));

    // a pill takes itself off
    await page.click("#fpills .fpill:has-text('ABC') .x");
    await settled(page);
    check("bar: removing a pill removes that filter",
      (await page.$$("#fpills .fpill")).length === 1 && (await page.textContent(".filters-toggle")).includes("(1)"));
    check("bar: Clear all shows only when there is more than one", !(await page.$("#fpills .clear-all")));
    await page.evaluate(() => setFilter({ status: "", lifecycle_status: "Active" })); await settled(page);      // two that some clients meet: an empty list has the button itself (qa/ends.js)
    await setColumnFilter(page, "abc", ["A"]);
    await settled(page);
    check("bar: Clear all is back with two", !!(await page.$("#fpills .clear-all")));
    await page.click("#fpills .clear-all");
    await settled(page);
    check("bar: Clear all clears them", (await page.$$("#fpills .fpill")).length === 0
      && (await page.textContent(".listbar")).includes("of 48"));

    // the panel
    await openPanel(page);
    // the fields on screen: since 23 Dec 2026 (slice 6.5a) the panel also holds ABC and Lifecycle for the widths where their
    // columns are folded away (qa/seen.js), hidden while the column is there
    const inPanel = await page.$$eval("#filters .field > span", (ns) => ns.filter((n) => n.getClientRects().length).map((n) => n.textContent.trim()));
    check("bar: the panel holds what has no column of its own",
      ["Status", "Owner", "Records", "Not contacted", "Sort"].every((x) => inPanel.includes(x)), inPanel.join("|"));
    check("bar: ABC and Lifecycle are not duplicated there",
      !inPanel.includes("ABC") && !inPanel.includes("Lifecycle"), inPanel.join("|"));
    check("bar: and Clear filters is in it, the word of every tool", (await page.isVisible("#filters .reset button")) && (await page.textContent("#filters .reset button")) === "Clear filters");
    await page.keyboard.press("Escape");
    check("bar: Escape closes the panel", !(await page.$(".toolbar.open")));

    // the figures
    const tiles = await page.$$eval(".scoreboard .stat", (ts) => ts.map((t) => t.querySelector(".label").textContent.trim()));
    check("tiles: three reference figures, and none of the clean-up ones", tiles.length === 3 && tiles[0] === "Retail clients" && tiles[2] === "Related parties"
      && !(await page.$(".tiles-more")) && !/Needs a decision|Needs confirming|Done|Set aside/.test(tiles.join("|")), tiles.join("|"));
    check("tiles: the clean-up progress bar is gone", !(await page.isVisible("#progress")));
    check("list: no clean-up status or source on a row", !/differ|to confirm|Colibri only|Questionnaire only|Colibri \+ questionnaire/.test(await page.textContent("#list-host")));
    check("views: no Data tab", !(await page.$('.kit-tab[data-view="data"]')));

    // the clients opened recently, in the search box
    for (const id of ["DLD-0003", "DLD-0007"]) {
      await page.evaluate((x) => { location.hash = "#" + x; }, id);
      await page.waitForTimeout(150);
    }
    await page.evaluate(() => closeCard());   // the page is left by Back: straight to the list
    await settled(page);
    check("recent: no band of its own on a desktop", !(await page.$(".quick .recent")));
    await page.click(".toolbar input[type=search]");
    await page.waitForSelector(".recent-drop");
    check("recent: it is under the search box, with the clients just opened",
      (await page.textContent(".recent-drop")).includes("DLD-0007"));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    check("recent: Escape closes it", !(await page.$(".recent-drop")));

    // what stays put while 48 clients scroll
    const room = await page.evaluate(() => {
      const rows = [...document.querySelectorAll("table.clients tbody tr")];
      const h = rows[1].getBoundingClientRect().height;
      return { h: Math.round(h), fit: Math.floor((window.innerHeight - rows[0].getBoundingClientRect().top) / h) };
    });
    // eight since 24 Dec 2026 (slice 6.5b), nine before: over the rows now stand the title, three framed figures and controls of 44 px (Guideline v4)
    check("density: a screen holds eight clients or more", room.fit >= 8, JSON.stringify(room));
    await page.evaluate(() => window.scrollTo(0, 1200));
    await page.waitForTimeout(300);
    const stuck = await page.evaluate(() => {
      const top = document.querySelector(".kit-top").getBoundingClientRect();
      const bar = document.querySelector(".toolbar").getBoundingClientRect();
      const th = document.querySelector("table.clients thead th").getBoundingClientRect();
      return { gap1: Math.round(bar.top - top.bottom), gap2: Math.round(th.top - bar.bottom), scrolled: window.scrollY };
    });
    check("sticky: the filter bar stays under the header", Math.abs(stuck.gap1) <= 2, JSON.stringify(stuck));
    check("sticky: the column headings stay under the bar", Math.abs(stuck.gap2) <= 2, JSON.stringify(stuck));
    check("bar: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------- the same bar on an iPad
  await run("list 2: the same bar on an iPad", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
    await settled(page);
    check("ipad: the bar is one row", await page.$eval(".toolbar", (n) => n.getBoundingClientRect().height < 70),
      String(await page.$eval(".toolbar", (n) => Math.round(n.getBoundingClientRect().height))));
    check("ipad: no sideways scroll", await noHScroll(page));
    await page.evaluate(() => setFilter({ status: "lead" }));
    await settled(page);
    check("ipad: the pill is there and can be taken off", !!(await page.$("#fpills .fpill .x")));
    await openPanel(page);
    const m = await measure(page, ".toolbar");
    check("ipad: every control on the bar is at least 44 px", m.small.length === 0, m.small.join(", "));
    check("ipad: no text under 12 px", m.tiny.length === 0, [...new Set(m.tiny)].join(", "));
    await page.keyboard.press("Escape");
    check("ipad: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("list 3: part", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 }, { touch: true });
    await settled(page);
    check("ipad portrait: no sideways scroll", await noHScroll(page));
    check("ipad portrait: the filters button is reachable", await page.isVisible(".filters-toggle"));
    check("ipad portrait: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
