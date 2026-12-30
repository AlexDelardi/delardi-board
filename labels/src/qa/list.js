// The Labels checks: the filters, the search, the list and what it says of each piece, what is chosen, the layout, and the
// named states of qa/states.js. (node qa/test.js list)
const { mock, check, setup, loaded, still, gates, rowsOf, column, words, callsOf, lastFilter, noHScroll, shot } = require("./lib");
const STATES = require("./states");

const wide = { width: 1280, height: 800 };
const optionsOf = (page, sel) => page.$$eval(sel + " option", (os) => os.map((o) => o.textContent));
const whichOf = (page) => page.$$eval("#which button", (bs) => bs.map((b) => [b.getAttribute("data-which"), b.textContent.replace(/\s+/g, " ").trim(), b.getAttribute("aria-pressed")].join(":")).join(" | "));
const which = async (page, w) => { await page.click(`#which [data-which="${w}"]`); await still(page); };
const choose = async (page, sel, value) => { await page.selectOption(sel, value); await still(page); };
const search = async (page, text) => { await page.fill("#q", text); await still(page); };
const tick = (page, serial) => page.click(`#pieces tbody tr:has(.c-serial:text-is("${serial}")) .c-pick label`);
const rowOf = async (page, serial) => (await rowsOf(page)).find((r) => r.serial === serial);
const picked = async (page) => (await rowsOf(page)).filter((r) => r.picked).map((r) => r.serial);
const bar = (page) => page.evaluate(() => ({ count: document.querySelector("#chosen-count").textContent, clear: !document.querySelector("#chosen-clear").hidden, print: !document.querySelector("#to-print").disabled,
  all: document.querySelector("#pick-all").checked, some: document.querySelector("#pick-all").indeterminate, n: S.chosen.size }));
const CODE_20 = mock.tagCode(9000000020);                             // the code of ZZ.LBL.0020

module.exports = async (run, browser) => {
  await run("filters", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    check("which: three buttons, each with how many pieces it holds, \"No tag yet\" pressed", (await whichOf(page)) === "no_tag:No tag yet 23:true | price_changed:Price changed 2:false | all:All in store 31:false", await whichOf(page));
    check("which: the start sends {which: no_tag} and nothing else, and draws its 23 pieces", lastFilter() === '{"which":"no_tag"}' && (await rowsOf(page)).length === 23 && (await words(page, "#found")) === "23 pieces", [lastFilter(), await words(page, "#found")]);
    await which(page, "price_changed");
    check("which: \"Price changed\" sends {which: price_changed} and draws the two", lastFilter() === '{"which":"price_changed"}' && (await column(page, "serial")).join() === "ZZ.LBL.0022,ZZ.LBL.0027" && (await column(page, "tag")).every((t) => t === "Price changed")
      && (await words(page, "#found")) === "2 pieces", [lastFilter(), await column(page, "serial")]);
    check("which: the pressed button is the one chosen", (await whichOf(page)) === "no_tag:No tag yet 23:false | price_changed:Price changed 2:true | all:All in store 31:false", await whichOf(page));
    await which(page, "all");
    const all = await rowsOf(page);
    check("which: \"All in store\" sends {which: all} and draws the 31 in store, not the one sold nor the one on its way", lastFilter() === '{"which":"all"}' && all.length === 31 && !all.some((r) => /SOLD|WAY/.test(r.serial)), [lastFilter(), all.length]);
    check("list: in the order the database gives: brand, the newest arrival first and no date last, article", all.map((r) => r.brand).join() === Array(23).fill("Zz Brand").concat(Array(5).fill("Zz Other"), Array(3).fill("Zz Third")).join()
      && all[0].serial === "ZZ.LBL.0001" && all[18].serial === mock.SERIAL_28 && all[19].serial === "ZZ.LBL.0020" && all[30].serial === "ZZ.LBL.0031", all.map((r) => r.serial));
    // brand
    check("brand: the list offers every brand in store by its name", (await optionsOf(page, "#brand")).join("|") === "All brands|Zz Brand|Zz Other|Zz Third", await optionsOf(page, "#brand"));
    await choose(page, "#brand", "Zz Other");
    check("brand: a brand sends {brand} beside which, and draws that brand's pieces", lastFilter() === '{"which":"all","brand":"Zz Other"}' && (await column(page, "brand")).join() === Array(5).fill("Zz Other").join(), [lastFilter(), await column(page, "brand")]);
    await choose(page, "#brand", "");
    check("brand: \"All brands\" sends no brand at all (never null, never an empty text)", lastFilter() === '{"which":"all"}' && (await rowsOf(page)).length === 31, lastFilter());
    // arrival
    const arrivals = await optionsOf(page, "#arrival");
    check("arrival: the list reads brand and date, newest first, with how many pieces and how many without a tag", arrivals.join("|") === ["All arrivals", "Zz Brand, 24 Dec 2026 · 19 pieces, 19 without a tag", "Zz Other, 16 Nov 2026 · 5 pieces, 1 without a tag",
      "Zz Brand, 5 Oct 2026 · 4 pieces, 1 without a tag", "Zz Third, no date · 3 pieces, 2 without a tag"].join("|"), arrivals);
    check("arrival: the pieces without a date sit under \"No arrival date\", at the end", (await page.$$eval("#arrival optgroup", (gs) => gs.map((g) => g.label + ":" + [...g.children].map((o) => o.value).join()).join("|"))) === "No arrival date:Zz Third|"
      && (await page.$eval("#arrival", (s) => s.lastElementChild.localName)) === "optgroup");
    await choose(page, "#arrival", "Zz Brand|2026-12-24");
    check("arrival: an arrival sends its key (brand|date), and draws its 19 pieces", lastFilter() === '{"which":"all","arrival":"Zz Brand|2026-12-24"}' && (await rowsOf(page)).length === 19 && (await column(page, "arrived")).every((d) => d === "24 Dec 2026"), [lastFilter(), (await rowsOf(page)).length]);
    await choose(page, "#arrival", "Zz Third|");
    check("arrival: the one without a date sends the brand and the bar (Zz Third|), and its pieces read no date", lastFilter() === '{"which":"all","arrival":"Zz Third|"}' && (await column(page, "arrived")).join() === "—,—,—" && (await column(page, "brand")).join() === "Zz Third,Zz Third,Zz Third", [lastFilter(), await column(page, "arrived")]);
    // a brand narrows the arrivals to its own; an arrival of another brand is taken off
    await choose(page, "#brand", "Zz Brand");
    check("arrival: with a brand chosen only that brand's arrivals are offered, and an arrival of another brand is taken off", (await optionsOf(page, "#arrival")).join("|") === "All arrivals|Zz Brand, 24 Dec 2026 · 19 pieces, 19 without a tag|Zz Brand, 5 Oct 2026 · 4 pieces, 1 without a tag"
      && (await page.inputValue("#arrival")) === "" && lastFilter() === '{"which":"all","brand":"Zz Brand"}' && (await rowsOf(page)).length === 23, [await optionsOf(page, "#arrival"), lastFilter()]);
    await choose(page, "#arrival", "Zz Brand|2026-10-05");
    check("arrival: brand and arrival together", lastFilter() === '{"which":"all","brand":"Zz Brand","arrival":"Zz Brand|2026-10-05"}' && (await column(page, "serial")).join() === "ZZ.LBL.0020,ZZ.LBL.0021,ZZ.LBL.0022,ZZ.LBL.0023", lastFilter());
    await which(page, "no_tag");
    check("filters: the three together: what has no tag in that arrival", lastFilter() === '{"which":"no_tag","brand":"Zz Brand","arrival":"Zz Brand|2026-10-05"}' && (await column(page, "serial")).join() === "ZZ.LBL.0023", lastFilter());
    await choose(page, "#brand", "");
    check("arrival: back to all brands, the chosen arrival stays and all arrivals are offered again", lastFilter() === '{"which":"no_tag","arrival":"Zz Brand|2026-10-05"}' && (await optionsOf(page, "#arrival")).length === 5 && (await page.inputValue("#arrival")) === "Zz Brand|2026-10-05", lastFilter());
    check("filters: every request named which and no key was null or empty", callsOf("list").every((c) => ["no_tag", "price_changed", "all"].includes(c.filter.which) && Object.values(c.filter).every((v) => typeof v === "string" && v !== "")));
    check("filters: each has its name over it", (await page.$$eval(".filters .lbl", (ls) => ls.map((l) => l.textContent).join("|"))) === "Show|Brand|Arrival|Search", await page.$$eval(".filters .lbl", (ls) => ls.map((l) => l.textContent).join("|")));
    check("filters: no script errors", errors.length === 0, errors);
    await ctx.close();
    // in Russian
    const ru = await setup(browser, wide, { lang: "ru" });
    check("ru: the buttons", (await whichOf(ru.page)) === "no_tag:Без бирки 23:true | price_changed:Цена изменилась 2:false | all:Все в магазине 31:false", await whichOf(ru.page));
    const ra = await optionsOf(ru.page, "#arrival");
    check("ru: the arrivals, with the Russian forms of the number", ra.join("|") === ["Все поступления", "Zz Brand, 24 дек 2026 · 19 изделий, 19 без бирки", "Zz Other, 16 ноя 2026 · 5 изделий, 1 без бирки", "Zz Brand, 5 окт 2026 · 4 изделия, 1 без бирки",
      "Zz Third, без даты · 3 изделия, 2 без бирки"].join("|") && (await ru.page.$eval("#arrival optgroup", (g) => g.label)) === "Без даты поступления", ra);
    check("ru: how many were found", (await words(ru.page, "#found")) === "23 изделия", await words(ru.page, "#found"));
    await ru.ctx.close();
  });

  await run("search", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await which(page, "all");
    const q = async (text) => { await search(page, text); return lastFilter(); };
    check("search: part of a serial, in any case, sends {q} and draws what holds it", (await q("zz.lbl.o")) === '{"which":"all","q":"zz.lbl.o"}' && (await column(page, "serial")).join() === "ZZ.LBL.O-1,ZZ.LBL.O-2,ZZ.LBL.O-3", [lastFilter(), await column(page, "serial")]);
    check("search: part of an article", (await q("ZZ-A-002")) === '{"which":"all","q":"ZZ-A-002"}' && (await rowsOf(page)).length === 10, [lastFilter(), (await rowsOf(page)).length]);
    check("search: a whole Colibri barcode", (await q("6000000000022")) === '{"which":"all","q":"6000000000022"}' && (await column(page, "serial")).join() === "ZZ.LBL.0022", [lastFilter(), await column(page, "serial")]);
    check("search: blanks at the ends are left out of what is sent", (await q("   zz.lbl.o  ")) === '{"which":"all","q":"zz.lbl.o"}' && (await rowsOf(page)).length === 3, lastFilter());
    check("search: nothing but blanks sends no q", (await q("    ")) === '{"which":"all"}' && (await rowsOf(page)).length === 31, lastFilter());
    // the 12-digit code of a tag, however it is spaced: the 12 digits alone are sent
    check("search: a tag code sends its 12 digits", (await q(CODE_20)) === `{"which":"all","q":"${CODE_20}"}` && (await column(page, "serial")).join() === "ZZ.LBL.0020", [lastFilter(), await column(page, "serial")]);
    const g = [CODE_20.slice(0, 4), CODE_20.slice(4, 8), CODE_20.slice(8)];
    for (const [name, typed] of [["groups of four with spaces", g.join(" ")], ["no-break spaces (U+00A0)", g.join("\u00a0")], ["narrow no-break spaces (U+202F)", g.join("\u202f")], ["figure spaces (U+2007)", g.join("\u2007")],
      ["a tab, blanks at the ends and a mix of them", "\t " + g[0] + "\u00a0 " + g[1] + "\u202f" + g[2] + " \u2007"]]) {
      await search(page, "");
      check(`search: a tag code typed with ${name} is sent as its 12 digits alone, and finds its piece`, (await q(typed)) === `{"which":"all","q":"${CODE_20}"}` && (await column(page, "serial")).join() === "ZZ.LBL.0020" && (await page.inputValue("#q")) === typed, lastFilter());
    }
    check("search: 13 digits with a space, or 12 digits and a letter, are not a code: sent as typed", (await q("6000 000000022")) === '{"which":"all","q":"6000 000000022"}' && (await q(CODE_20 + "a")) === `{"which":"all","q":"${CODE_20}a"}`, lastFilter());
    check("search: the box takes 80 characters, as the service does", (await page.getAttribute("#q", "maxlength")) === "80" && (await page.getAttribute("#q", "type")) === "search");
    await search(page, "");
    // the search works with the other filters
    await choose(page, "#brand", "Zz Other");
    check("search: together with a brand", (await q("0027")) === '{"which":"all","brand":"Zz Other","q":"0027"}' && (await column(page, "serial")).join() === "ZZ.LBL.0027", lastFilter());
    check("search: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The search waits 300 ms after the last key. The browser's clock is held, so the 300 ms are counted exactly.
  await run("search waits", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 60000));
    const asked = () => callsOf("list").length;
    await page.focus("#q");
    await page.keyboard.type("zz");
    await page.clock.runFor(200);
    await page.keyboard.type(".lbl");
    await page.clock.runFor(299);
    check("search: 299 ms after the last key nothing has been asked, whatever was typed before", asked() === 1 && (await page.evaluate(() => !!qTimer)), asked());
    await page.clock.runFor(1);
    await page.waitForFunction(() => !qTimer && !S.loading);
    check("search: at 300 ms it asks, once, for what the box holds by then", asked() === 2 && lastFilter() === '{"which":"no_tag","q":"zz.lbl"}', [asked(), lastFilter()]);
    await page.keyboard.type(".0001");
    await page.clock.runFor(150);
    await page.keyboard.press("Backspace");
    await page.clock.runFor(299);
    check("search: a key within the 300 ms starts them again", asked() === 2, asked());
    await page.clock.runFor(1);
    await page.waitForFunction(() => !qTimer && !S.loading);
    check("search: and then one request", asked() === 3 && lastFilter() === '{"which":"no_tag","q":"zz.lbl.000"}', [asked(), lastFilter()]);
    // a button does not wait, and a search that waits is not sent a second time after it
    await page.keyboard.type("1");
    await page.click('#which [data-which="all"]');
    await page.waitForFunction(() => !S.loading);
    check("search: a filter chosen while the search waits asks at once, with what is typed", asked() === 4 && lastFilter() === '{"which":"all","q":"zz.lbl.0001"}' && (await page.evaluate(() => !qTimer)), [asked(), lastFilter()]);
    await page.clock.runFor(400);
    check("search: and the search that waited is not sent again", asked() === 4, asked());
    // Enter does not wait (a scanner ends a code with it); with nothing waiting it asks nothing
    await page.focus("#q");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !qTimer && !S.loading);
    check("search: Enter asks at once, without the 300 ms", asked() === 5 && lastFilter() === '{"which":"all","q":"zz.lbl.000"}', [asked(), lastFilter()]);
    await page.keyboard.press("Enter");
    await page.clock.runFor(400);
    check("search: Enter with nothing new typed asks nothing", asked() === 5, asked());
    check("search waits: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("late answers", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide);
    net.list = [700, 0];
    await page.click('#which [data-which="all"]');
    await page.click('#which [data-which="price_changed"]');
    await page.waitForFunction(() => !S.loading);
    check("late: the newer request's answer is drawn", (await column(page, "serial")).join() === "ZZ.LBL.0022,ZZ.LBL.0027" && callsOf("list").length === 3, await column(page, "serial"));
    await page.waitForTimeout(1000);
    check("late: the older answer, which came after it, is dropped: the list, its count and the pressed button stay", (await column(page, "serial")).join() === "ZZ.LBL.0022,ZZ.LBL.0027" && (await words(page, "#found")) === "2 pieces"
      && (await page.evaluate(() => S.list.total === 2 && S.filter.which === "price_changed" && S.loading === false)), await column(page, "serial"));
    // the older one fails late: no error over the newer list
    net.list = [{ ms: 600, then: "refused" }, 0];
    await page.click('#which [data-which="all"]');
    await page.click('#which [data-which="no_tag"]');
    await page.waitForFunction(() => !S.loading);
    await page.waitForTimeout(900);
    check("late: an older request that fails late says nothing over the newer list", (await rowsOf(page)).length === 23 && !(await page.$("#list-err")) && (await page.evaluate(() => S.listErr === null)));
    // while the list is on its way the table says so, and what was there stays readable
    net.list = [500];
    await page.click('#which [data-which="all"]');
    check("late: while a list is on its way the table is marked busy, and the pieces of before stay", (await page.getAttribute("#pieces", "aria-busy")) === "true" && (await rowsOf(page)).length === 23 && (await page.evaluate(() => S.loading === true)));
    await still(page);
    check("late: once it is there the mark is gone", (await page.getAttribute("#pieces", "aria-busy")) === null && (await rowsOf(page)).length === 31);
    check("late: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The pieces of before stay while a newer list is on its way: the page says so, and nothing can be ticked in them. The
  // answer is held in the browser until the check lets it go, so what is read is read while it is on its way.
  await run("on its way", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide);
    await page.evaluate(() => { const ask = window.fetch; window.fetch = async (...a) => { const r = await ask(...a); await window.__held; return r; }; });
    const hold = () => page.evaluate(() => { window.__held = new Promise((r) => { window.__letGo = r; }); });
    const letGo = async () => { await page.evaluate(() => window.__letGo()); await still(page); };
    const under = () => page.evaluate(() => S.loading === true);
    // dim: how strongly the table is drawn, once its fade is over
    const look = async () => { await page.waitForTimeout(200); return page.evaluate(() => { const t = document.querySelector("#pieces"), rows = [...t.querySelectorAll("tbody tr[data-id] input")];
      return { line: document.querySelector("#found-line").textContent, dim: t.classList.contains("loading-list") && Number(getComputedStyle(t).opacity) < 0.7, rows: rows.length, off: rows.filter((b) => b.disabled).length, all: document.querySelector("#pick-all").disabled }; }); };
    // a press at the middle of a thing, whether it takes one or not
    const press = async (sel) => { const r = await page.$eval(sel, (n) => { const b = n.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await page.mouse.click(r[0], r[1]); };
    const row = (n) => `#pieces tr[data-id="${mock.id(n)}"]`;
    const said = async () => { const b = await bar(page); return [b.n, b.count, (await picked(page)).join()].join(" / "); };
    const focusOn = () => page.evaluate(() => { const n = document.activeElement; return n.id || (n.closest("tr[data-id]") ? n.closest("tr[data-id]").getAttribute("data-id") : n.localName); });
    check("on its way: the line over the table is announced when it changes", (await page.getAttribute("#found-line", "role")) === "status");
    let now = await look();
    check("on its way: before, the rows are live and not dimmed", now.line === "23 pieces" && !now.dim && now.rows === 23 && now.off === 0 && !now.all, now);
    await tick(page, "ZZ.LBL.0002");
    await hold();
    await page.click('#which [data-which="price_changed"]');
    now = await look();
    check("on its way: the line says \"Loading…\" and the old count is gone", now.line === "Loading…" && (await under()), now);
    check("on its way: the rows of before stay, dimmed", now.rows === 23 && now.dim, now);
    check("on its way: every row's tick box and the head's are disabled", now.off === 23 && now.all, now);
    await press("#pieces thead .c-pick input");
    check("on its way: a press on the head's tick box chooses nothing", (await said()) === "1 / 1 chosen / ZZ.LBL.0002", await said());
    await press(row(1) + " .c-pick input"); await press(row(3) + " .c-pick label"); await press(row(4) + " .c-name");
    check("on its way: a press on a row's tick box or on the row chooses nothing", (await said()) === "1 / 1 chosen / ZZ.LBL.0002", await said());
    await press(row(2) + " .c-pick input");
    check("on its way: and takes nothing off", (await said()) === "1 / 1 chosen / ZZ.LBL.0002" && (await under()), await said());
    await page.evaluate(() => setLang("ru"));
    now = await look();
    check("on its way: in Russian, and a change of language leaves the rows dimmed and disabled", now.line === "Загружаем…" && now.dim && now.off === 23 && now.all && (await under()), now);
    await page.evaluate(() => setLang("en"));
    await letGo();
    now = await look();
    check("on its way: the answer brings its own rows, live and not dimmed, and their number", now.line === "2 pieces" && !now.dim && now.rows === 2 && now.off === 0 && !now.all && (await column(page, "serial")).join() === "ZZ.LBL.0022,ZZ.LBL.0027", now);
    check("on its way: what was chosen before is still chosen, and nothing else", (await said()) === "1 / 1 chosen / " && (await page.evaluate(() => chosenList().map((p) => p.serial).join())) === "ZZ.LBL.0002", await said());
    await page.click("#pieces thead .c-pick label");
    check("on its way: and then the head's tick box takes the two", (await said()) === "3 / 3 chosen / ZZ.LBL.0022,ZZ.LBL.0027", await said());
    // Clear works meanwhile, and gives nothing back to tick
    await hold();
    await page.click('#which [data-which="all"]');
    await page.click("#chosen-clear");
    now = await look();
    check("on its way: Clear works, and the tick boxes stay disabled after it", (await said()) === "0 / Nothing chosen / " && now.off === 2 && now.all && now.line === "Loading…" && (await under()), [await said(), now]);
    // a newer request takes the place of the one on its way
    await page.click('#which [data-which="no_tag"]');
    now = await look();
    check("on its way: another filter meanwhile is asked for, and the page still says so", callsOf("list").length === 4 && now.line === "Loading…" && now.off === 2, [callsOf("list").length, now]);
    await letGo();
    now = await look();
    check("on its way: the newer list, live", now.line === "23 pieces" && !now.dim && now.off === 0 && !now.all && now.rows === 23, now);
    // the search keeps the keyboard and the place in what is typed
    await hold();
    await page.focus("#q");
    await page.keyboard.type("zz.l.0001");
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => S.loading);
    await page.keyboard.type("b");
    const caret = () => page.$eval("#q", (q) => (document.activeElement === q ? "" : "not in #q: ") + q.value + " @ " + q.selectionStart);
    check("on its way: typing goes on in the search box", (await caret()) === "zz.lb.0001 @ 5" && (await under()), await caret());
    await page.keyboard.type("l");
    await page.waitForFunction(() => !qTimer);
    now = await look();
    check("on its way: and the page says so meanwhile", now.line === "Loading…" && now.dim && now.off === 23 && (await under()), now);
    await letGo();
    check("on its way: after the answer the keyboard and its place are where they were", (await caret()) === "zz.lbl.0001 @ 6" && (await column(page, "serial")).join() === "ZZ.LBL.0001", await caret());
    await search(page, "");
    // a tick box that held the keyboard has it again when the answer is there
    for (const [name, sel, at] of [["the head's tick box", "#pick-all", "pick-all"], ["a row's tick box", row(3) + " .c-pick input", mock.id(3)]]) {
      await hold();
      await page.evaluate((s) => { document.querySelector(s).focus(); loadList(); }, sel);
      await page.waitForTimeout(100);
      await page.keyboard.press("Space");
      const during = await said();
      await letGo();
      check(`on its way: ${name} that held the keyboard: Space chooses nothing meanwhile, and the keyboard is on it again after`, during === "0 / Nothing chosen / " && (await said()) === during && (await focusOn()) === at, [during, await said(), await focusOn()]);
    }
    // nothing found, and then on its way: no "No pieces found." that reads as the answer
    await search(page, "zzzz");
    await hold();
    await page.click('#which [data-which="all"]');
    now = await look();
    check("on its way: after a list that found nothing too", now.line === "Loading…" && now.dim && now.all, now);
    await letGo();
    check("on its way: nothing found again: the line is empty and the words are not dimmed", (await look()).line === "" && !(await look()).dim && !!(await page.$("#list-empty")), await look());
    await search(page, "");
    // it fails
    await hold(); net.list = ["refused"];
    await page.click('#which [data-which="no_tag"]');
    await letGo();
    now = await look();
    check("on its way: a list that fails is not dimmed and not \"Loading…\"", now.line === "" && !now.dim && !!(await page.$("#list-err")), now);
    // Try again: no rows, so "Loading…" stands in their place, once and undimmed, as at the first load
    await hold();
    await page.click("#list-err .btn");
    now = await look();
    check("on its way: with no rows to keep, \"Loading…\" stands in their place, once and not dimmed", (await words(page, "#list-loading")) === "Loading…" && now.line === "" && !now.dim && now.all, now);
    await letGo();
    check("on its way: no script errors", errors.length === 0, errors);
    await ctx.close();
    // over the cap: the sentence of the 500 gives way too
    mock.reset(); mock.upTo(612);
    const many = await setup(browser, wide, { keep: true, net: {} });
    many.net.list = [1500];
    await many.page.click('#which [data-which="price_changed"]');
    check("on its way: \"Showing the first 500 of …\" gives way to \"Loading…\"", (await words(many.page, "#found-line")) === "Loading…" && (await many.page.evaluate(() => S.loading)), await words(many.page, "#found-line"));
    await still(many.page);
    check("on its way: and the new number follows", (await words(many.page, "#found-line")) === "2 pieces" && many.errors.length === 0, [await words(many.page, "#found-line"), many.errors]);
    await many.ctx.close();
    mock.reset();
  });

  await run("rows", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await which(page, "all");
    check("rows: the head names the columns", (await page.$$eval("#pieces thead th", (ths) => ths.map((t) => (t.querySelector("input") ? "[" + t.querySelector("input").getAttribute("aria-label") + "]" : t.textContent.trim())).join("|")))
      === "[All shown]|Brand|Article|Serial|Name|Price, so'm|Arrived|State|Tag", await page.$$eval("#pieces thead th", (ths) => ths.map((t) => t.textContent.trim()).join("|")));
    const first = await rowOf(page, "ZZ.LBL.0001");
    check("rows: a piece reads its brand, article, serial, the Catalogue's Russian name, price, arrival and state", JSON.stringify(first) === JSON.stringify({ id: mock.id(1), picked: false, brand: "Zz Brand", article: "ZZ-A-0001", serial: "ZZ.LBL.0001",
      name: "Серьги Zz Brand Aurelle, белое золото, бриллианты", price: "115 171 875", arrived: "24 Dec 2026", state: "In stock", tag: "No tag yet" }), first);
    check("rows: the price reads with a space between thousands, on one line", first.price === "115 171 875" && (await rowOf(page, "ZZ.LBL.0006")).price === "1 250 000 000" && (await rowOf(page, "ZZ.LBL.0029")).price === "850 000"
      && (await page.$eval('#pieces tr[data-id="' + mock.id(6) + '"] .c-price', (td) => getComputedStyle(td).whiteSpace === "nowrap" && td.getClientRects().length === 1)));
    check("rows: a piece without a price says so", (await rowOf(page, "ZZ.LBL.0005")).price === "No price yet");
    check("rows: a piece without an arrival date reads a dash", (await rowOf(page, "ZZ.LBL.0031")).arrived === "—");
    // the tag's state
    check("tag: no recorded print reads \"No tag yet\"", (await rowOf(page, "ZZ.LBL.0023")).tag === "No tag yet");
    check("tag: a recorded print at today's price reads \"Printed\" and the day of the newest one", (await rowOf(page, "ZZ.LBL.0020")).tag === "Printed 12 Dec 2026" && (await rowOf(page, "ZZ.LBL.0021")).tag === "Printed 2 Nov 2026"
      && (await rowOf(page, "ZZ-STRAP-000000000000000030")).tag === "Printed 12 Dec 2026", [(await rowOf(page, "ZZ.LBL.0020")).tag, (await rowOf(page, "ZZ-STRAP-000000000000000030")).tag]);
    check("tag: a price that is not the printed one reads \"Price changed\"", (await rowOf(page, "ZZ.LBL.0022")).tag === "Price changed" && (await rowOf(page, "ZZ.LBL.0027")).tag === "Price changed");
    check("tag: each is the kit's chip (never the drawn tag's class)", await page.evaluate(() => { const of = (id) => document.querySelector('#pieces tr[data-id$="' + id + '"] .c-tag .tag');
      return of("0023").className === "tag line" && of("0020").className === "tag done" && of("0022").className === "tag act" && !document.querySelector("#app .lbl-tag"); }));
    check("tag: the day is the boutique's (Tashkent), whatever the device says", await page.evaluate(() => fmtDate("2026-12-12T20:30:00Z") === "13 Dec 2026" && fmtDate("2026-12-24") === "24 Dec 2026"));
    // the piece's state: a word, as in Inventory
    check("state: the four states a piece in store can have, in words", (await rowOf(page, "ZZ.LBL.0007")).state === "Reserved" && (await rowOf(page, "ZZ.LBL.0023")).state === "Marketing" && (await rowOf(page, "ZZ.LBL.0028")).state === "Damaged" && first.state === "In stock");
    check("state: a word and never a box; Reserved with its lock, Damaged in the alert colour", await page.evaluate(() => { const of = (id) => document.querySelector('#pieces tr[data-id$="' + id + '"] .c-state .state');
      return [of("0001"), of("0007"), of("0028")].every((n) => n && getComputedStyle(n).borderTopWidth === "0px" && getComputedStyle(n).backgroundColor === "rgba(0, 0, 0, 0)")
        && !!of("0007").querySelector("svg") && getComputedStyle(of("0028")).color === "rgb(140, 47, 47)" && getComputedStyle(of("0001")).color === "rgb(91, 100, 120)"; }));
    // long texts stay in their cells
    check("rows: a serial of 28 characters, a name of 110 and a price above a billion stay inside the frame", await page.evaluate(() => { const f = document.querySelector("#screen-labels").getBoundingClientRect();
      return [...document.querySelectorAll("#pieces td")].every((td) => { const r = td.getBoundingClientRect(); return r.right <= f.right + 0.5 && r.left >= f.left - 0.5 && td.scrollWidth <= td.clientWidth + 1; }); }) && (await noHScroll(page)));
    check("rows: at least 48 px high", await page.$$eval("#pieces tbody tr", (trs) => trs.every((tr) => tr.getBoundingClientRect().height >= 48)));
    await shot(page, "l02-all-1280", true);
    check("rows: no script errors", errors.length === 0, errors);
    await ctx.close();
    // in Russian
    const ru = await setup(browser, wide, { lang: "ru" });
    await which(ru.page, "all");
    const r1 = await rowOf(ru.page, "ZZ.LBL.0001");
    check("ru: a piece", r1.price === "115 171 875" && r1.arrived === "24 дек 2026" && r1.state === "В наличии" && r1.tag === "Без бирки", r1);
    check("ru: the tag's states and the piece's", (await rowOf(ru.page, "ZZ.LBL.0020")).tag === "Напечатана 12 дек 2026" && (await rowOf(ru.page, "ZZ.LBL.0022")).tag === "Цена изменилась" && (await rowOf(ru.page, "ZZ.LBL.0005")).price === "Цены нет"
      && (await rowOf(ru.page, "ZZ.LBL.0007")).state === "В резерве" && (await rowOf(ru.page, "ZZ.LBL.0023")).state === "Маркетинг" && (await rowOf(ru.page, "ZZ.LBL.0028")).state === "Повреждено", await rowOf(ru.page, "ZZ.LBL.0020"));
    check("ru: the head", (await ru.page.$$eval("#pieces thead th", (ths) => ths.slice(1).map((t) => t.textContent.trim()).join("|"))) === "Бренд|Артикул|Серийный №|Название|Цена, сум|Поступило|Статус|Бирка", await ru.page.$$eval("#pieces thead th", (ths) => ths.map((t) => t.textContent.trim()).join("|")));
    await ru.ctx.close();
  });

  await run("more than 500", async () => {
    mock.reset(); mock.upTo(612);
    const { ctx, page, errors } = await setup(browser, wide, { keep: true });
    check("cap: the first 500 are drawn, and the page says how many there are and what to do", (await rowsOf(page)).length === 500 && (await words(page, "#list-cap")) === "Showing the first 500 of 612. Choose a brand or an arrival, or search.", await words(page, "#list-cap"));
    check("cap: the button counts them all", /^no_tag:No tag yet 612:true/.test(await whichOf(page)), await whichOf(page));
    await page.click("#pieces thead .c-pick label");
    check("cap: the head's tick box ticks the 500 that are shown", (await bar(page)).count === "500 chosen" && (await picked(page)).length === 500, await bar(page));
    await choose(page, "#arrival", "Zz Brand|2026-12-24");
    check("cap: an arrival that fits has no such line, and reads its number", !(await page.$("#list-cap")) && (await words(page, "#found")) === "19 pieces");
    await page.evaluate(() => setLang("ru"));
    await choose(page, "#arrival", "");
    check("cap: in Russian", (await words(page, "#list-cap")) === "Показаны первые 500 из 612. Выберите бренд или поступление либо воспользуйтесь поиском.", await words(page, "#list-cap"));
    check("cap: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("nothing found", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await search(page, "zzzz");
    check("empty: nothing found says so, with the filter named", (await words(page, "#list-empty p:first-child")) === "No pieces found." && (await words(page, "#list-empty p:nth-child(2)")) === "No tag yet · Search: zzzz"
      && (await rowsOf(page)).length === 0 && !(await page.$("#found")), await words(page, "#list-empty"));
    await which(page, "price_changed"); await choose(page, "#brand", "Zz Third");
    check("empty: with a brand", (await words(page, "#list-empty p:nth-child(2)")) === "Price changed · Brand: Zz Third · Search: zzzz", await words(page, "#list-empty"));
    await search(page, ""); await choose(page, "#arrival", "Zz Third|");
    check("empty: with an arrival, said as its list says it", (await words(page, "#list-empty p:nth-child(2)")) === "Price changed · Brand: Zz Third · Arrival: Zz Third, no date", await words(page, "#list-empty"));
    await choose(page, "#brand", ""); await choose(page, "#arrival", "Zz Brand|2026-12-24");
    check("empty: a dated arrival", (await words(page, "#list-empty p:nth-child(2)")) === "Price changed · Arrival: Zz Brand, 24 Dec 2026", await words(page, "#list-empty"));
    check("empty: the head's tick box has nothing to tick", await page.$eval("#pick-all", (b) => b.disabled && !b.checked));
    await page.evaluate(() => setLang("ru"));
    check("empty: in Russian", (await words(page, "#list-empty p:first-child")) === "Изделия не найдены." && (await words(page, "#list-empty p:nth-child(2)")) === "Цена изменилась · Поступление: Zz Brand, 24 дек 2026", await words(page, "#list-empty"));
    check("empty: no script errors", errors.length === 0, errors);
    await ctx.close();
    // nothing in store at all
    mock.reset(); mock.pieces.length = 0;
    const none = await setup(browser, wide, { keep: true });
    check("empty: nothing in store: the page opens, counts nought and says that nothing was found", (await whichOf(none.page)) === "no_tag:No tag yet 0:true | price_changed:Price changed 0:false | all:All in store 0:false" && (await words(none.page, "#list-empty p:first-child")) === "No pieces found."
      && (await optionsOf(none.page, "#brand")).join() === "All brands" && (await optionsOf(none.page, "#arrival")).join() === "All arrivals" && none.errors.length === 0, [await whichOf(none.page), none.errors]);
    await none.ctx.close();
  });

  await run("a list that failed", async () => {
    const { ctx, page, errors, net } = await setup(browser, wide);
    await tick(page, "ZZ.LBL.0002");
    mock.failNext = "list";
    await which(page, "all");
    check("error: a list that did not load says so in the kit's error panel, with what the service said and Try again", (await words(page, "#list-err p:first-child")) === "Could not load the list." && (await words(page, "#list-err p:nth-child(2)")) === "Something went wrong on the server."
      && (await words(page, "#list-err .btn")) === "Try again" && (await page.$eval("#list-err", (n) => n.classList.contains("err-box") && n.getAttribute("role") === "alert" && getComputedStyle(n).borderLeftColor === "rgb(140, 47, 47)" && getComputedStyle(n).borderLeftWidth === "2px")), await words(page, "#list-err"));
    check("error: no piece of the list before stands under it, and nothing is counted", (await rowsOf(page)).length === 0 && !(await page.$("#found, #list-cap, #list-empty")) && (await page.evaluate(() => S.list === null && typeof S.listErr.say === "function")));
    check("error: what was chosen stays chosen, and the person stays signed in", (await bar(page)).count === "1 chosen" && (await gates(page)).length === 0, await bar(page));
    await page.evaluate(() => setLang("ru"));
    check("error: in Russian after the language is changed", (await words(page, "#list-err p:first-child")) === "Не удалось загрузить список." && (await words(page, "#list-err p:nth-child(2)")) === "Ошибка на сервере." && (await words(page, "#list-err .btn")) === "Повторить", await words(page, "#list-err"));
    await page.evaluate(() => setLang("en"));
    await page.click("#list-err .btn"); await still(page);
    check("error: Try again asks for the same filter and draws the list", lastFilter() === '{"which":"all"}' && (await rowsOf(page)).length === 31 && !(await page.$("#list-err")) && (await picked(page)).join() === "ZZ.LBL.0002", lastFilter());
    // no connection; Try again that fails again; a refusal of the database; an answer that is not the service's
    net.list = ["abort", "abort"];
    await which(page, "no_tag");
    check("error: no connection", (await words(page, "#list-err p:nth-child(2)")) === "No connection. Check the Wi-Fi and try again.", await words(page, "#list-err"));
    await page.click("#list-err .btn"); await still(page);
    check("error: Try again that fails again says so again", (await words(page, "#list-err p:nth-child(2)")) === "No connection. Check the Wi-Fi and try again." && (await rowsOf(page)).length === 0);
    net.list = [{ say: [409, "A piece in this batch is not on file with that code. Load the list again."] }];
    await page.click("#list-err .btn"); await still(page);
    check("error: what the database refuses with is shown as it is said", (await words(page, "#list-err p:nth-child(2)")) === "A piece in this batch is not on file with that code. Load the list again.", await words(page, "#list-err"));
    net.list = [{ foreign: "<!doctype html><title>Wi-Fi</title>" }, { foreign: '{"total":3}' }];
    await page.click("#list-err .btn"); await still(page);
    check("error: a page that is not the service's answer counts as no answer", (await words(page, "#list-err p:nth-child(2)")) === "The server did not answer. Try again.", await words(page, "#list-err"));
    await page.click("#list-err .btn"); await still(page);
    check("error: so does half an answer", (await words(page, "#list-err p:nth-child(2)")) === "The server did not answer. Try again." && (await gates(page)).length === 0, await words(page, "#list-err"));
    await page.click("#list-err .btn"); await still(page);
    check("error: and then the list", (await rowsOf(page)).length === 23);
    // a request that hangs is cut
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 400; });
    net.list = [3000];
    await which(page, "all");
    check("error: a request that hangs is cut, and says that the server did not answer", (await words(page, "#list-err p:nth-child(2)")) === "The server did not answer. Try again.", await words(page, "#list-err"));
    check("error: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("choosing", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    check("choose: nothing chosen at the start: the line says so, there is nothing to clear, and \"Preview and print\" is disabled", JSON.stringify(await bar(page)) === JSON.stringify({ count: "Nothing chosen", clear: false, print: false, all: false, some: false, n: 0 }), await bar(page));
    check("choose: the button is named \"Preview and print\"", (await page.getAttribute("#to-print", "aria-label")) === "Preview and print" && /Preview/.test(await page.textContent("#to-print")));
    await tick(page, "ZZ.LBL.0002");
    check("choose: a tick chooses its piece: the count, Clear and the button follow", JSON.stringify(await bar(page)) === JSON.stringify({ count: "1 chosen", clear: true, print: true, all: false, some: true, n: 1 }) && (await picked(page)).join() === "ZZ.LBL.0002", await bar(page));
    check("choose: the piece is kept whole, as the list gave it", await page.evaluate((id) => { const p = S.chosen.get(id); return !!p && p.serial === "ZZ.LBL.0002" && p.tag_code.length === 12 && p.price_uzs === 20500000 && Array.isArray(p.metal_keys); }, mock.id(2)));
    await tick(page, "ZZ.LBL.0002");
    check("choose: a second press takes the tick off", (await bar(page)).count === "Nothing chosen" && (await picked(page)).length === 0);
    // the head's tick box
    await page.click("#pieces thead .c-pick label");
    check("choose: the head's tick box ticks all rows shown", JSON.stringify(await bar(page)) === JSON.stringify({ count: "23 chosen", clear: true, print: true, all: true, some: false, n: 23 }) && (await picked(page)).length === 23, await bar(page));
    await page.click("#pieces thead .c-pick label");
    check("choose: pressed again it unticks them", JSON.stringify(await bar(page)) === JSON.stringify({ count: "Nothing chosen", clear: false, print: false, all: false, some: false, n: 0 }) && (await picked(page)).length === 0, await bar(page));
    // ticks survive a change of filter
    await tick(page, "ZZ.LBL.0029"); await tick(page, "ZZ.LBL.0002");
    await which(page, "price_changed");
    check("choose: what is ticked stays chosen when the filter shows other pieces", JSON.stringify(await bar(page)) === JSON.stringify({ count: "2 chosen", clear: true, print: true, all: false, some: false, n: 2 }) && (await picked(page)).length === 0, await bar(page));
    await tick(page, "ZZ.LBL.0027");
    check("choose: and more can be added there", (await bar(page)).count === "3 chosen" && (await bar(page)).some === true);
    await page.click("#pieces thead .c-pick label");
    check("choose: the head's box ticks the rest of what is shown, and keeps what is chosen elsewhere", (await bar(page)).count === "4 chosen" && (await bar(page)).all === true && (await picked(page)).join() === "ZZ.LBL.0022,ZZ.LBL.0027", await bar(page));
    await page.click("#pieces thead .c-pick label");
    check("choose: unticking all shown leaves what is chosen elsewhere", (await bar(page)).count === "2 chosen" && (await picked(page)).length === 0, await bar(page));
    await tick(page, "ZZ.LBL.0027");
    await which(page, "all");
    check("choose: back on a list that holds them, they are ticked", (await picked(page)).join() === "ZZ.LBL.0002,ZZ.LBL.0027,ZZ.LBL.0029" && (await bar(page)).some === true, await picked(page));
    await search(page, "zzzz");
    check("choose: a search that finds nothing takes no tick away", (await bar(page)).count === "3 chosen" && (await bar(page)).print === true);
    await search(page, "");
    // chosenList: in the list's order, whatever was ticked first
    check("choose: chosenList() gives the chosen pieces in the list's order (brand, newest arrival, article), whatever was ticked first", (await page.evaluate(() => chosenList().map((p) => p.serial).join())) === "ZZ.LBL.0002,ZZ.LBL.0027,ZZ.LBL.0029", await page.evaluate(() => chosenList().map((p) => p.serial).join()));
    // a newer list brings a chosen piece as it now stands
    mock.pieces[1].price_uzs = 99000000;
    await which(page, "no_tag");
    check("choose: a chosen piece that comes again in a newer list is kept as it now stands", await page.evaluate((id) => S.chosen.get(id).price_uzs === 99000000 && chosenList()[0].price_uzs === 99000000, mock.id(2)));
    // the language
    await page.evaluate(() => setLang("ru"));
    check("choose: in Russian, and a change of language takes no tick away", (await bar(page)).count === "Выбрано: 3" && (await words(page, "#chosen-clear")) === "Сбросить" && (await page.getAttribute("#to-print", "aria-label")) === "Просмотр и печать" && (await picked(page)).join() === "ZZ.LBL.0002,ZZ.LBL.0029", await bar(page));
    await page.evaluate(() => setLang("en"));
    // "Preview and print" opens the tags of what is chosen (qa/printing.js has its checks); closed, the ticks are as before
    await page.click("#to-print"); await page.waitForSelector("#print-view");
    const shown = await page.$$eval("#print-view .lbl-tag", (ts) => ts.length);
    await page.keyboard.press("Escape"); await page.waitForSelector("#print-view", { state: "detached" });
    check("choose: \"Preview and print\" opens a tag for each chosen piece, and the ticks are as before once it is closed", shown === 3 && !(await page.$(".kit-dlg-wrap, .lbl-tag")) && (await bar(page)).count === "3 chosen" && (await picked(page)).join() === "ZZ.LBL.0002,ZZ.LBL.0029", [shown, await bar(page)]);
    // Clear
    await page.click("#chosen-clear");
    check("choose: Clear takes every tick off, also of the pieces not shown", JSON.stringify(await bar(page)) === JSON.stringify({ count: "Nothing chosen", clear: false, print: false, all: false, some: false, n: 0 }) && (await picked(page)).length === 0, await bar(page));
    check("choose: after Clear the keyboard is not left on a button that is gone", await page.evaluate(() => document.activeElement !== document.body && !!document.activeElement.closest("#pieces, #pick-bar")));
    // each tick box has a name, and its target is 44 px
    check("choose: every tick box says which piece it chooses, and is a 44 px target", await page.$$eval("#pieces tbody .c-pick", (tds) => tds.every((td) => { const l = td.querySelector("label").getBoundingClientRect(), i = td.querySelector("input");
      return l.width >= 44 && l.height >= 44 && /ZZ/.test(i.getAttribute("aria-label")); })) && (await page.getAttribute('#pieces tr[data-id="' + mock.id(1) + '"] .c-pick input', "aria-label")) === "Choose Zz Brand, ZZ-A-0001, ZZ.LBL.0001");
    // with the keyboard
    await page.focus('#pieces tr[data-id="' + mock.id(3) + '"] .c-pick input');
    await page.keyboard.press("Space");
    check("choose: Space on a tick box chooses, and the keyboard stays on that box", (await bar(page)).count === "1 chosen" && (await page.evaluate((id) => document.activeElement === document.querySelector('#pieces tr[data-id="' + id + '"] .c-pick input'), mock.id(3))));
    check("choose: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("layout", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    const lay = () => page.$$eval("#layout button", (bs) => bs.map((b) => [b.getAttribute("data-layout"), b.textContent, b.getAttribute("aria-pressed")].join(":")).join(" | "));
    check("layout: the two layouts by their names, the 58 × 31 tag chosen at the start", (await lay()) === "tag_58x31:Tag 58 × 31 mm:true | dumbbell_56x13:Dumbbell 56 × 13 mm:false" && (await page.evaluate(() => S.layout)) === "tag_58x31", await lay());
    check("layout: it has its name beside it", (await words(page, ".page-tools .lbl")) === "Layout" && (await page.getAttribute("#layout", "role")) === "group" && (await page.getAttribute("#layout", "aria-label")) === "Layout");
    await page.click('#layout [data-layout="dumbbell_56x13"]');
    check("layout: a press chooses, and the choice is kept in localStorage", (await lay()) === "tag_58x31:Tag 58 × 31 mm:false | dumbbell_56x13:Dumbbell 56 × 13 mm:true" && (await page.evaluate(() => S.layout + " " + localStorage.getItem("labels_layout"))) === "dumbbell_56x13 dumbbell_56x13", await lay());
    check("layout: a choice asks the service nothing", callsOf("list").length === 1 && callsOf("start").length === 1);
    await page.reload(); await loaded(page);
    check("layout: it is there after a reload", (await lay()) === "tag_58x31:Tag 58 × 31 mm:false | dumbbell_56x13:Dumbbell 56 × 13 mm:true" && (await page.evaluate(() => S.layout)) === "dumbbell_56x13", await lay());
    await page.evaluate(() => lockDown());
    check("layout: a lock leaves it: it belongs to the device, not to the person", (await page.evaluate(() => localStorage.getItem("labels_layout"))) === "dumbbell_56x13");
    await page.evaluate(() => localStorage.setItem("labels_layout", "zz_9x9"));
    await require("./lib").login(page); await loaded(page);
    check("layout: a kept value that is no layout falls back to the first", (await page.evaluate(() => S.layout)) === "tag_58x31" && /tag_58x31:[^|]*:true/.test(await lay()), await lay());
    await page.evaluate(() => setLang("ru"));
    check("layout: in Russian", (await lay()) === "tag_58x31:Бирка 58 × 31 мм:true | dumbbell_56x13:Гантель 56 × 13 мм:false" && (await words(page, ".page-tools .lbl")) === "Макет", await lay());
    check("layout: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Whatever comes from the data is set as text: a brand, an article, a serial or a name that reads as markup is shown as it is written.
  await run("data as text", async () => {
    const BRAND = '<img src=x onerror="window.__x=1">';
    mock.reset();
    mock.mk({ brand: BRAND, arrived: "2026-12-26", article: "<b>ZZ-B</b>", serial: "<i>ZZ.I</i>", name_ru: '<script>window.__x=2</script><svg onload="window.__x=3">' });
    mock.mk({ brand: BRAND, arrived: null, serial: "ZZ.LBL.\"><img src=x onerror=window.__x=4>" });
    const { ctx, page, errors, foreign } = await setup(browser, wide, { keep: true });
    const marked = () => page.evaluate(() => ({ x: window.__x, made: document.querySelectorAll("main img, main script, main b, main i, main svg[onload], #pick-bar img").length }));
    const first = (await rowsOf(page))[0];
    check("text: a brand of <img src=x onerror=...> is shown as text in its row", first.brand === BRAND && first.article === "<b>ZZ-B</b>" && first.serial === "<i>ZZ.I</i>" && first.name === '<script>window.__x=2</script><svg onload="window.__x=3">', first);
    check("text: and in the brand list and the arrival list", (await optionsOf(page, "#brand"))[1] === BRAND && (await optionsOf(page, "#arrival"))[1] === BRAND + ", 26 Dec 2026 · 1 piece, 1 without a tag" && (await page.$$eval("#arrival optgroup option", (os) => os.map((o) => o.textContent))).includes(BRAND + ", no date · 1 piece, 1 without a tag"), await optionsOf(page, "#arrival"));
    await choose(page, "#brand", BRAND); await which(page, "price_changed");
    check("text: and where the page names the filter", (await words(page, "#list-empty p:nth-child(2)")) === "Price changed · Brand: " + BRAND, await words(page, "#list-empty"));
    await which(page, "no_tag"); await page.click("#pieces thead .c-pick label");
    check("text: and in the name of a tick box", (await page.getAttribute("#pieces tbody .c-pick input", "aria-label")) === "Choose " + BRAND + ", <b>ZZ-B</b>, <i>ZZ.I</i>");
    check("text: nothing of it became markup, nothing ran, nothing was asked of another site", JSON.stringify(await marked()) === '{"made":0}' && foreign.length === 0, [await marked(), foreign]);
    check("text: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
  });

  // The stand-in itself (qa/mock.js), asked as the page asks it: the rules of the service and the database that the page's
  // checks lean on, and the ones the print and its record will (the real ones are checked by qa/api.test.cjs and db/tests).
  await run("stand-in", async () => {
    mock.reset();
    const token = mock.signIn("demo").token, ask = (b) => mock.handle(Object.assign({ token }, b));
    const one = (p, price) => ({ piece_id: p.piece_id, tag_code: p.tag_code, price_uzs: price === undefined ? p.price_uzs : price });
    const p1 = mock.pieces[0], p20 = mock.pieces[19], sold = mock.pieces.find((x) => x.serial === "ZZ.LBL.SOLD"), B1 = mock.id(501), B2 = mock.id(502), B3 = mock.id(503);
    const first = { action: "record", batch: B1, layout: "tag_58x31", pieces: [one(p1), one(p20)] };
    let [st, d] = ask(first);
    check("stand-in: record writes one row a piece and answers with the pieces as they now stand, in the list's order", st === 200 && d.recorded === 2 && d.pieces.map((x) => x.serial).join() === "ZZ.LBL.0001,ZZ.LBL.0020"
      && d.pieces.every((x) => x.tag === "ok" && x.last.by === "Zz Tessa Boss" && x.last.layout === "tag_58x31") && d.pieces[0].prints === 1 && d.pieces[1].prints === 2, [st, d]);
    check("stand-in: a print of a piece that has a row of another batch is a reprint", mock.prints.filter((r) => r.batch_id === B1).map((r) => r.reprint).join() === "false,true");
    [st, d] = ask(first);
    check("stand-in: the same batch sent again writes nothing, and answers the same pieces", st === 200 && d.recorded === 0 && d.pieces.length === 2 && mock.prints.filter((r) => r.batch_id === B1).length === 2, [st, d]);
    [st, d] = ask({ action: "record", batch: B2, layout: "dumbbell_56x13", pieces: [one(p1, 1), one(sold)] });
    check("stand-in: a tag printed at another price than today's reads price_changed; a piece sold since is recorded and left out of the answer", st === 200 && d.recorded === 2 && d.pieces.length === 1 && d.pieces[0].tag === "price_changed"
      && d.pieces[0].last.price_uzs === 1 && d.pieces[0].last.layout === "dumbbell_56x13" && d.pieces[0].prints === 2, [st, d]);
    const before = mock.prints.length;
    [st, d] = ask({ action: "record", batch: B3, layout: "tag_58x31", pieces: [one(p20), { piece_id: p1.piece_id, tag_code: p20.tag_code, price_uzs: 1 }] });
    check("stand-in: a code that is not that piece's stops the whole batch (409) and nothing is written", st === 409 && d.error === "A piece in this batch is not on file with that code. Load the list again." && mock.prints.length === before, [st, d]);
    const start = ask({ action: "start" })[1];
    check("stand-in: the start counts what is on record by now", start.counts.in_store === 31 && start.counts.no_tag === 22 && start.counts.price_changed === 3 && start.me.name === "Zz Tessa Boss", start.counts);
    // a wrong shape is a 400 and nothing is asked of the database; null is a wrong shape
    const refused = [
      [{ action: "list" }, "filter must be an object."], [{ action: "list", filter: null }, "filter must be an object."], [{ action: "list", filter: { which: "some" } }, "which must be no_tag, price_changed or all."],
      [{ action: "list", filter: { q: null } }, "q must be text of at most 80 characters."], [{ action: "list", filter: { q: "z".repeat(81) } }, "q must be text of at most 80 characters."],
      [{ action: "list", filter: { brand: null } }, "brand must be text of at most 120 characters."], [{ action: "list", filter: { arrival: 5 } }, "arrival must be text of at most 120 characters."],
      [{ action: "record", batch: "zz", layout: "tag_58x31", pieces: [one(p1)] }, "That is not a valid batch reference."], [{ action: "record", batch: B3, layout: "zz", pieces: [one(p1)] }, "That is not a tag layout."],
      [{ action: "record", batch: B3, layout: "tag_58x31", pieces: [] }, "A batch takes 1 to 500 tags."], [{ action: "record", batch: B3, layout: "tag_58x31", pieces: Array(501).fill(one(p1)) }, "A batch takes 1 to 500 tags."],
      [{ action: "record", batch: B3, layout: "tag_58x31", pieces: [{ piece_id: p1.piece_id, tag_code: p1.tag_code }] }, "Each piece needs price_uzs: a whole number from 0, or null when it has no price."],
      [{ action: "record", batch: B3, layout: "tag_58x31", pieces: [{ piece_id: p1.piece_id, tag_code: "12345", price_uzs: 1 }] }, "A tag code is 12 digits."],
      [{ action: "zz" }, "Unknown action: zz"],
    ].map(([b, said]) => { const [s2, d2] = ask(b); return s2 === 400 && d2.error === said ? null : JSON.stringify(b).slice(0, 60) + " → " + s2 + " " + d2.error; }).filter(Boolean);
    check("stand-in: a wrong shape is refused with 400 in the service's own words", refused.length === 0 && mock.prints.length === before, refused);
    check("stand-in: q is cleared of the blanks at its ends, and 12 digits with plain spaces between are a code", ask({ action: "list", filter: { which: "all", q: "  zz.lbl.o " } })[1].total === 3
      && ask({ action: "list", filter: { which: "all", q: " " + CODE_20.slice(0, 6) + " " + CODE_20.slice(6) } })[1].pieces[0].serial === "ZZ.LBL.0020" && ask({ action: "list", filter: { which: "all", q: CODE_20.slice(0, 6) + "\u00a0" + CODE_20.slice(6) } })[1].total === 0);
    const named = (pieces, over) => ask({ action: "list", filter: Object.assign({ pieces }, over) }), o1 = mock.pieces.find((x) => x.serial === "ZZ.LBL.O-1");
    [st, d] = named([o1.piece_id, p20.piece_id.toUpperCase(), sold.piece_id, p1.piece_id, mock.id(777)], { which: "no_tag", brand: "Zz Third", arrival: "Zz Third|", q: "zz-none" });
    check("stand-in: pieces gives those of the named pieces that are in store, in the list's order, and the other keys are not looked at", st === 200 && d.total === 3 && d.pieces.map((x) => x.serial).join() === "ZZ.LBL.0001,ZZ.LBL.0020,ZZ.LBL.O-1", [st, d]);
    check("stand-in: pieces that names only a sold piece gives none", JSON.stringify(named([sold.piece_id])) === JSON.stringify([200, { total: 0, pieces: [] }]), named([sold.piece_id]));
    check("stand-in: pieces that is no array, is empty or longer than 500, or holds what is no reference: 400 in the service's own words",
      [null, p1.piece_id, [], Array(501).fill(p1.piece_id)].every((v) => JSON.stringify(named(v)) === JSON.stringify([400, { error: "A read takes 1 to 500 pieces." }]))
      && [7, null, "zz", [p1.piece_id]].every((v) => JSON.stringify(named([p1.piece_id, v])) === JSON.stringify([400, { error: "That is not a valid piece reference." }])) && named(Array(500).fill(p1.piece_id))[0] === 200);
    check("stand-in: an unknown session is 401 and a person without the right 403, from every action", ["start", "list", "record"].every((a) => mock.handle(Object.assign({ token: "tok-00000000000000000000000000" }, first, { action: a, filter: {} }))[0] === 401
      && mock.handle(Object.assign({}, first, { action: a, filter: {}, token: mock.signIn("none").token }))[0] === 403) && mock.prints.length === before);
    mock.reset();
  });

  // The named states of qa/states.js (the shared suites of Task 8 open them): each one opens and draws what it says it does.
  await run("states", async () => {
    const mine = STATES.filter((s) => s.kind !== "panel");           // what opens over the page (the preview, the question) is opened by qa/printing.js
    check("states: the seven of the list that the shared suites ask for, by name", mine.map((s) => s.name).join() === "list,list-all,list-price-changed,list-empty,list-many,list-error,menu" && STATES.state("list-many") === STATES[4], STATES.map((s) => s.name));
    for (const st of mine) {
      mock.reset();
      if (st.prep) st.prep(mock);
      const { ctx, page, errors } = await setup(browser, wide, { keep: true, wait: false });
      await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && !!document.querySelector("main") && !document.querySelector("main [aria-busy=true]"));
      if (st.act) await st.act(page, mock);
      for (const sel of st.here) await page.waitForSelector(sel, { timeout: 3000 }).catch(() => {});
      const there = await page.evaluate((sels) => sels.filter((s) => !document.querySelector(s)), st.here.concat(st.scope || []));
      check(`states: ${st.name} opens and draws ${st.here.join(", ")}`, there.length === 0 && (st.errs || errors.length === 0) && ["page", "menu"].includes(st.kind), [there, errors]);
      await ctx.close();
    }
    mock.reset();
  });
};
