// The checks of My performance: one person's own tab. Run through qa/test.js: node qa/test.js my
"use strict";
const { path, mock, SHOTS, check, setup, gates, handedOver, noHScroll, callsOf, openMenu, closeMenu, chooseLang, myLoaded, tabsOf, myText } = require("./lib");

module.exports = async (run, browser) => {
  // "My performance": one person's own tab. The mock's current month is October 2031; June 2031 is a month the person also worked, with no target.
  // Ann below her target: the store's target 300 m, hers 250 m (the mock's own sales: 160 m of the store's 210 m)
  const progRows = (page) => page.$$eval("#my-progs .my-prog", (rs) => rs.map((r) => [...r.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()).join("|")));
  const annBelow = () => { mock.inputs["2031-10"].plan_uzs = 300000000; mock.inputs["2031-10"].sellers[0].plan_uzs = 250000000; };
  await run("my performance", async () => {
    // ---- a person with only "My performance": one tab, their own figures, and nothing else is asked for
    let { ctx, page, errors, foreign } = await setup(browser, { width: 390, height: 844 }, { pass: "ann", wait: myLoaded, touch: true });
    check("my only: the tool opens on My performance, the one tab there is", (await tabsOf(page)) === "My performance*" && !!(await page.$("#my-screen")) && !(await page.$("#month-select")), await tabsOf(page));
    check("my only: the page asked for ping and my, and for nothing else", JSON.stringify([...new Set(mock.calls.map((c) => c.action))].sort()) === JSON.stringify(["my", "ping"]), mock.calls.map((c) => c.action).join());
    check("my only: the request names no person and no seller", callsOf("my").every((c) => JSON.stringify(Object.keys(c).sort()) === JSON.stringify(["action", "token"])), JSON.stringify(callsOf("my")));
    await openMenu(page);
    check("my only: the menu's sections hold that one tab", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href")).join())) === "My performance=#/my");
    await closeMenu(page);
    check("my only: no currency switch, no View as", !(await page.$("[data-cur]")) && !(await page.$("#my-as")) && !(await page.$("#my-preview")));
    // the figures (the scenario: target 150 m, sold 160 m, the store at 105%)
    check("figures: the person's name and the month", (await myText(page, "#my-name")) === "Zz Ann" && (await page.$eval("#my-month", (s) => s.options[s.selectedIndex].textContent)) === "October 2031");
    check("figures: the month list holds only the months she worked", (await page.$$eval("#my-month option", (os) => os.map((o) => o.textContent).join())) === "October 2031,June 2031");
    check("figures: target reached, the bar full, 106.6% done", (await myText(page, "#my-togo")) === "Target reached" && (await page.getAttribute("#my-bar", "aria-valuenow")) === "100" && (await myText(page, "#my-done")) === "106.6% of the target done"
      && !(await page.$("#my-togo-usd")), await myText(page, "#my-done"));
    check("figures: sold so far and target, in so'm with the dollars under", (await myText(page, "#my-sold")) === "Sold so far160 000 000 so'm$13 333" && (await myText(page, "#my-target")) === "Personal target150 000 000 so'm$12 500", (await myText(page, "#my-sold")) + " | " + (await myText(page, "#my-target")));
    check("figures: the next commission step", (await myText(page, "#my-next")) === "27 500 000 so'm more reaches 125% of your target: the next commission step.", await myText(page, "#my-next"));
    check("figures: the store as a percentage only, and the days left", (await myText(page, "#my-store")) === "Store: 105.0% of target" && (await myText(page, "#my-days")) === "12 days left in the month", (await myText(page, "#my-store")) + " | " + (await myText(page, "#my-days")));
    check("figures: one row per programme, counted of the cap, with what it earned", JSON.stringify(await progRows(page))
      === JSON.stringify(["Two-piece ticket 0 of 2|0 so'm", "Watch focus 0 of 3|0 so'm", "Client recaptured 0 of 2|0 so'm", "New client 1 of 2|220 000 so'm", "Total|220 000 so'm"]), JSON.stringify(await progRows(page)));
    check("figures: the per-person maximum and the estimate line", (await myText(page, "#my-cap")) === "Maximum per person: 1 100 000 so'm" && (await myText(page, "#my-foot")) === "An estimate from the tickets. Final figures after the month is checked.");
    const whole = await myText(page, "#app");
    check("figures: nothing of anybody else, of the store's amounts, of clients, tickets or what was paid", !/Zz Bee|Zztest|PF-A|210 000 000|200 000 000|(?<!\d)50 000 000|1 400 000|Paid|Commission:|Demo Director/.test(whole), whole);
    check("my only (phone): nothing scrolls sideways; every control is a 44 px target", (await noHScroll(page)) && await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button, .kit-tabs .kit-tab")].every((n) => n.getBoundingClientRect().height >= 44)));
    // Refresh asks again
    let n = callsOf("my").length;
    mock.delay.my = 150;
    await page.click("#my-refresh");
    check("refresh: the button says so and cannot be pressed twice", (await myText(page, "#my-refresh")) === "Refreshing…" && await page.isDisabled("#my-refresh") && !!(await page.$("#my-togo")));
    await myLoaded(page); delete mock.delay.my;
    check("refresh: one more request, the figures stay", callsOf("my").length === n + 1 && (await myText(page, "#my-refresh")) === "Refresh" && (await myText(page, "#my-togo")) === "Target reached");
    // every other address falls back to the tab; the other screens' data is never asked for
    for (const h of ["#/month", "#/inputs", "#/incentive", "#/year", "#/brands", "#/nowhere"]) {
      await page.evaluate((x) => { location.hash = x; }, h);
      await page.waitForTimeout(60);
      await myLoaded(page);
    }
    check("my only: a deep link to another screen shows My performance, and still nothing else was asked for", (await tabsOf(page)) === "My performance*" && !!(await page.$("#my-screen")) && !(await page.$("#in-plan")) && !(await page.$("#tickets"))
      && JSON.stringify([...new Set(mock.calls.map((c) => c.action))].sort()) === JSON.stringify(["my", "ping"]), mock.calls.map((c) => c.action).join());
    // a month with no target: one plain line
    await page.selectOption("#my-month", "2031-06");
    await page.waitForSelector("#my-none");
    check("no target: one plain line, no figures, the month sent", (await myText(page, "#my-none")) === "No target is set for you this month." && !(await page.$("#my-togo")) && !(await page.$("#my-progs")) && !(await page.$("#my-foot"))
      && callsOf("my").pop().month === "2031-06" && !("as" in callsOf("my").pop()), JSON.stringify(callsOf("my").pop()));
    check("no target: the month list is still there to go back", (await page.$eval("#my-month", (s) => s.value)) === "2031-06" && (await page.$$("#my-month option")).length === 2);
    await page.selectOption("#my-month", "2031-10"); await page.waitForSelector("#my-togo");
    // the right taken away while the page is open: the answer is shown, and nothing of the tab's figures stays reachable by another request
    mock.revokeMy();
    await page.click("#my-refresh");
    await handedOver(page);
    check("right taken away, my only: nothing is left to show, so the page locks and hands over to the home page (which says why)",
      (await gates(page)).join() === "performance" && await page.evaluate(() => S.locked && !S.token && !S.my && document.querySelector("#app").children.length === 0 && !sessionStorage.getItem("perf_session"))
      && callsOf("ping").length === 2, mock.calls.map((c) => c.action).join());
    check("my only: no script errors, nothing asked of another site", errors.length === 0 && foreign.length === 0, errors.concat(foreign).join(" | "));
    await ctx.close();

    // opened straight on a deep link to another screen
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "ann", wait: myLoaded, hash: "#/inputs" }));
    check("my only: opened on #/inputs, the tab shown is My performance and Inputs was never asked for", (await tabsOf(page)) === "My performance*" && !(await page.$("#in-plan")) && !mock.calls.some((c) => c.action !== "ping" && c.action !== "my"), mock.calls.map((c) => c.action).join());
    await ctx.close();

    // ---- below the target: the big figure, the bar, the first commission step
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 360, height: 740 }, { pass: "ann", wait: async (p) => { annBelow(); await p.reload(); await myLoaded(p); } }));
    check("to go: the figure in so'm with the dollars under it, the bar at 64%", (await myText(page, "#my-togo")) === "90 000 000 so'm" && (await myText(page, "#my-togo-usd")) === "$7 500" && (await page.getAttribute("#my-bar", "aria-valuenow")) === "64"
      && (await page.$eval("#my-bar .my-fill", (n) => n.style.width)) === "64%" && (await myText(page, "#my-done")) === "64.0% of the target done", [await myText(page, "#my-togo"), await myText(page, "#my-togo-usd"), await page.getAttribute("#my-bar", "aria-valuenow"), await page.$eval("#my-bar .my-fill", (n) => n.style.width), await myText(page, "#my-done")].join(" | "));
    check("to go: the first commission step and the store", (await myText(page, "#my-next")) === "52 500 000 so'm more reaches 85% of your target: the next commission step." && (await myText(page, "#my-store")) === "Store: 70.0% of target", (await myText(page, "#my-next")) + " | " + (await myText(page, "#my-store")));
    check("to go: the bar is square, in the blue scale, with no shadow", await page.evaluate(() => { const b = getComputedStyle(document.querySelector("#my-bar")), f = getComputedStyle(document.querySelector("#my-bar .my-fill"));
      return b.borderRadius === "0px" && f.borderRadius === "0px" && f.backgroundColor === "rgb(8, 41, 102)" && b.backgroundColor === "rgb(211, 220, 233)" && b.boxShadow === "none" && f.boxShadow === "none"; }));
    check("360 px: nothing scrolls sideways, the big figure fits its box", (await noHScroll(page)) && await page.evaluate(() => { const b = document.querySelector("#my-togo"), h = document.querySelector(".my-hero"); return b.getBoundingClientRect().right <= h.getBoundingClientRect().right + 1 && b.scrollWidth <= b.clientWidth + 1; }));
    check("360 px: every control is a 44 px target", await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button")].every((n) => n.getBoundingClientRect().height >= 44 && n.getBoundingClientRect().width >= 44)));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "my-360-en.png"), fullPage: true });
    // Russian, same phone
    await chooseLang(page, "ru");
    await myLoaded(page);
    check("russian: the tab, the figures and the lines", (await tabsOf(page)) === "Мои результаты*" && (await myText(page, ".my-hero .lbl")) === "Осталось продать" && (await myText(page, "#my-togo")) === "90 000 000 сум"
      && (await myText(page, "#my-done")) === "Выполнено 64,0% плана" && (await myText(page, "#my-next")) === "Ещё 52 500 000 сум — и будет 85% плана: следующая ступень комиссии."
      && (await myText(page, "#my-store")) === "Магазин: 70,0% от плана" && (await myText(page, "#my-days")) === "До конца месяца: 12 дней", [await myText(page, "#my-done"), await myText(page, "#my-next"), await myText(page, "#my-store"), await myText(page, "#my-days")].join(" | "));
    check("russian: the programmes carry their Russian names; the month and the foot line too", (await progRows(page))[0] === "Чек из двух изделий 0 из 2|0 сум" && (await progRows(page))[4] === "Итого|220 000 сум"
      && (await myText(page, "#my-cap")) === "Максимум на человека: 1 100 000 сум" && (await page.$eval("#my-month", (s) => s.options[s.selectedIndex].textContent)) === "Октябрь 2031"
      && (await myText(page, "#my-foot")) === "Оценка по чекам. Итоговые цифры — после проверки месяца." && (await myText(page, "#my-refresh")) === "Обновить", (await myText(page, "#my-progs .my-prog")) + " | " + (await myText(page, "#my-total")));
    const left = await page.$$eval("#my-screen *", (ns) => ns.filter((n) => n.children.length === 0 && /[A-Za-z]{3,}/.test(n.textContent) && !/^Zz /.test(n.textContent)).map((n) => n.textContent));
    check("russian: no English left on the tab", left.length === 0, left.join(" | "));
    check("russian 360 px: nothing scrolls sideways", await noHScroll(page));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "my-360-ru.png"), fullPage: true });
    check("to go: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- not eligible for the programmes, and no commission tick
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "bee", wait: async (p) => { mock.inputs["2031-10"].sellers[1].eligible = false; await p.reload(); await myLoaded(p); } }));
    check("not eligible: one line, and no programme rows, total or maximum", (await myText(page, "#my-noelig")) === "You are not in the motivation programmes this month." && !(await page.$("#my-progs")) && !(await page.$("#my-total")) && !(await page.$("#my-cap")));
    check("no commission tick: no commission line; the rest is there", !(await page.$("#my-next")) && (await myText(page, "#my-name")) === "Zz Bee" && (await myText(page, "#my-target")) === "Personal target50 000 000 so'm$4 167" && !!(await page.$("#my-store")) && !!(await page.$("#my-foot")));
    check("not eligible: nothing of Ann", !/Zz Ann|160 000 000|150 000 000/.test(await myText(page, "#app")));
    await ctx.close();

    // ---- a person with the right and no sales-rep name: one plain line
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "plain", wait: myLoaded }));
    check("no target: a person who is not a salesperson gets the one line, under their own name", (await myText(page, "#my-name")) === "Zz Plain" && (await myText(page, "#my-none")) === "No target is set for you this month." && !/\bnull\b|\bundefined\b/.test(await page.textContent("#my-screen")) && !(await page.$("#my-as")) && !(await page.$("#my-hint")) && !(await page.$("#my-togo")));
    await ctx.close();

    // ---- someone who sees Performance and has "My performance" but cannot edit: the tab, no View as
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewmy" }));
    check("view + my: the tab is the last one", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,My performance", await tabsOf(page));
    await page.click("#tab-my"); await myLoaded(page);
    check("view + my, no edit right: no View as", !(await page.$("#my-as")) && (await myText(page, "#my-none")) === "No target is set for you this month.");
    // "My performance" is taken away while its tab is open: the tab goes and the month is shown; the page stays open
    mock.revokeMy();
    await page.click("#my-refresh");
    await page.waitForSelector("#screen-month");
    check("view + my, My performance taken away: the tab goes and the month is shown, nothing handed over", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs" && !(await page.$("#my-screen")) && (await gates(page)).length === 0, await tabsOf(page));
    // then Performance itself is taken away: nothing is left, so the page locks and the home page takes over
    mock.revokeView();
    await page.click("#tab-year");
    await handedOver(page);
    check("Performance taken away while the page is open: the page locks and hands over to the home page", (await gates(page)).join() === "performance" && await page.evaluate(() => S.locked && document.querySelector("#app").children.length === 0));
    check("rights taken away: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // without the right: no tab, and its address falls back to the month
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "demo", hash: "#/my" }));
    check("no My performance right: no tab, #/my shows the month, and my is never asked for", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs" && !(await page.$("#my-screen")) && callsOf("my").length === 0, await tabsOf(page));
    await ctx.close();

    // ---- an editor: "View as", marked as a preview
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "boss" }));
    check("editor: every tab, My performance last, opening on the month as before", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,Managers,My performance" && callsOf("my").length === 0, await tabsOf(page));
    await openMenu(page);
    check("editor: the menu's sections list it too", /My performance=#\/my$/.test(await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((x) => x.textContent + "=" + x.getAttribute("href")).join())));
    await closeMenu(page);
    await page.click("#tab-my"); await myLoaded(page);
    check("editor: opening the tab asks for the figures (refresh on open)", callsOf("my").length === 1 && (await tabsOf(page)) === "Month,Year,Brands,Incentive,Inputs,Managers,My performance*");
    check("editor: no month picker of the other screens and no currency switch on this tab", !(await page.$("#month-select")) && !(await page.isVisible(".kit-cur").catch(() => false)));
    check("editor who is not a salesperson: the plain line, the View as list and a hint", (await myText(page, "#my-none")) === "No target is set for you this month." && (await myText(page, "#my-hint")) === "Choose a person under View as to see their tab."
      && (await page.$$eval("#my-as option", (os) => os.map((o) => o.textContent).join())) === "Myself,Zz Ann,Zz Bee,Zz Cee" && !(await page.$("#my-preview")));
    await page.selectOption("#my-as", mock.PEOPLE[0].person_id);
    await page.waitForSelector("#my-preview");
    await myLoaded(page);
    check("view as: the request carries the person's id, never a name", callsOf("my").pop().as === mock.PEOPLE[0].person_id && !JSON.stringify(callsOf("my").pop()).includes("Zz Ann"), JSON.stringify(callsOf("my").pop()));
    check("view as: clearly marked as a preview, naming the person", (await myText(page, "#my-preview")) === "Preview This is what Zz Ann sees." && (await page.$eval(".my-as", (n) => n.classList.contains("on"))) && (await myText(page, "#my-name")) === "Zz Ann", await myText(page, "#my-preview"));
    check("view as: the person's own figures", (await myText(page, "#my-target")) === "Personal target150 000 000 so'm$12 500" && (await progRows(page))[4] === "Total|220 000 so'm");
    check("view as: the column stays narrow on a desktop, nothing scrolls sideways", (await noHScroll(page)) && await page.evaluate(() => document.querySelector("#my-screen").getBoundingClientRect().width <= 560));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "my-1280-viewas.png"), fullPage: true });
    // a month of that person with no target; then a person not eligible
    await page.selectOption("#my-month", "2031-06"); await page.waitForSelector("#my-none");
    check("view as: no target says whose, and no stray word under it", (await myText(page, "#my-none")) === "No target is set for Zz Ann this month." && !/\bnull\b|\bundefined\b/.test(await page.textContent("#my-screen")) && callsOf("my").pop().as === mock.PEOPLE[0].person_id && callsOf("my").pop().month === "2031-06");
    mock.inputs["2031-10"].sellers[1].eligible = false;
    await page.selectOption("#my-as", mock.PEOPLE[1].person_id); await page.waitForSelector("#my-noelig");
    check("view as: another person starts on the current month; not eligible says whose", (await myText(page, "#my-noelig")) === "Zz Bee is not in the motivation programmes this month." && !("month" in callsOf("my").pop()) && (await page.$eval("#my-month", (s) => s.value)) === "2031-10");
    // a person who left the list while the page was open: the refusal is shown and the tab goes back to one's own
    mock.dropPerson(mock.PEOPLE[2].person_id);
    await page.selectOption("#my-as", mock.PEOPLE[2].person_id);
    await page.waitForSelector("#my-err");
    check("view as: a person no longer on the list: the service's sentence, and View as is off again", /not on the list of salespeople/.test(await myText(page, "#my-err")) && (await page.evaluate(() => S.my.as)) === "");
    await page.click("#my-retry"); await myLoaded(page);
    check("view as: Try again shows one's own tab, the list without that person", (await page.$$eval("#my-as option", (os) => os.map((o) => o.textContent).join())) === "Myself,Zz Ann,Zz Bee" && !(await page.$("#my-preview")));
    // back to Myself
    await page.selectOption("#my-as", mock.PEOPLE[0].person_id); await page.waitForSelector("#my-preview");
    await page.selectOption("#my-as", ""); await page.waitForSelector("#my-preview", { state: "detached" }); await myLoaded(page);
    check("view as: Myself sends no person and takes the preview mark away", !("as" in callsOf("my").pop()) && !(await page.$eval(".my-as", (n) => n.classList.contains("on"))));
    // leaving and coming back refreshes
    n = callsOf("my").length;
    await page.click("#tab-month"); await page.waitForSelector("#month-select");
    await page.click("#tab-my"); await myLoaded(page);
    check("editor: coming back to the tab asks again", callsOf("my").length === n + 1);
    check("editor: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- the five widths, both languages, for a seller below target: nothing scrolls sideways, 44 px targets
    for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
      mock.reset();
      ({ ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "ann", wait: async (p) => { annBelow(); await p.reload(); await myLoaded(p); } }));
      const okEn = (await noHScroll(page)) && await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button, .kit-tabs .kit-tab")].every((x) => x.getBoundingClientRect().height >= 44));
      await chooseLang(page, "ru"); await myLoaded(page);
      const okRu = (await noHScroll(page)) && await page.evaluate(() => [...document.querySelectorAll("#my-screen select, #my-screen button, .kit-tabs .kit-tab")].every((x) => x.getBoundingClientRect().height >= 44));
      check("my performance at " + w + " px: nothing scrolls sideways and every control is a 44 px target, English and Russian", okEn && okRu && errors.length === 0, [okEn, okRu, errors.join(" | ")].join());
      if (SHOTS && w !== 360) await page.screenshot({ path: path.join(SHOTS, "my-" + w + "-ru.png"), fullPage: true });
      await ctx.close();
    }
  });
};
