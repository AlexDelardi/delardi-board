// The checks of the lock and its hand-over, the bar, the menu, the languages, the currency, the season. Run through qa/test.js: node qa/test.js base
"use strict";
const { mock, check, BUILT, norm, setup, login, gates, handedOver, loaded, noHScroll, cells, callsOf, barParts, barTitle, openMenu, closeMenu, chooseLang, setCurrency, shot } = require("./lib");

module.exports = async (run, browser) => {
  await run("the house's words, sums and dates", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { pass: "boss" });
    const first = await page.evaluate(() => Object.entries(RU).filter(([, v]) => /(Загружаю|Обновляю|Сохраняю|Добавляю|Проверяю|Отправляю|Удаляю|Загрузка)(?![мт])|(Отправка|Проверка|Обновление|Сохранение)…/i.test([].concat(v).join(" "))).map(([k, v]) => k + ": " + v));
    check("words: what is under way is said as the other tools say it (Загружаем…, Сохраняем…)", first.length === 0, first.join(" | "));
    // a sum never breaks over two lines: the space in it does not break, and the so'm keeps to it
    const sums = await page.evaluate(() => [fmtUZS(1234567), fmtMoney(1234567), fmtOther(1234567), signedMoney(-1234567), myMoney(1234567), soms(1234567)]);
    check("sums: the space that does not break", sums.join("|") === "1_234_567|1_234_567_so'm|$103|−1_234_567_so'm|1_234_567_so'm|1_234_567_so'm".replace(/_/g, "\u00a0"), JSON.stringify(sums));
    for (const [hash, there] of [["month/2031-10", "#hl-net"], ["year/2031", "#yr-net"], ["brands/2031-10", "#br-table"], ["incentive/2031-10", "#inc-net"], ["managers", ".mgr-card"], ["inputs/2031-10", "#in-split"]]) {
      await page.evaluate((h) => { location.hash = "#/" + h; }, hash); await page.waitForSelector(there);
      const loose = await page.evaluate(() => { const w = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT), out = []; for (let n = w.nextNode(); n; n = w.nextNode()) if (/\d \d{3}(?!\d)|\d so'm/.test(n.data)) out.push(n.data.trim()); return out; });
      check("sums on " + hash + ": none can break", loose.length === 0, [...new Set(loose)].slice(0, 5).join(" | "));
      const usd = await page.evaluate(() => { const w = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT), out = []; for (let n = w.nextNode(); n; n = w.nextNode()) if (/USD\s?[−\d]|\d\s?USD/.test(n.data)) out.push(n.data.trim()); return out; });
      check("dollars on " + hash + ": $ stands before the figure", usd.length === 0, usd.slice(0, 5).join(" | "));
    }
    const box = await page.inputValue("#in-plan");
    check("sums: a box where a figure is typed keeps the plain space", box === "200 000 000", JSON.stringify(box));
    check("dates: a comma between the day and the time", norm(await page.textContent("#inputs-saved")) === "Last saved by Demo Director, 1 Nov 2031, 11:00" && await page.evaluate(() => savedBy({ updated_by: "Zz", updated_at: "2031-11-01T06:00:00Z" })) === "This month was saved meanwhile by Zz, 1 Nov 2031, 11:00.",
      norm(await page.textContent("#inputs-saved")));
    check("words and sums: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await loaded(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("performance: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=performance", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await loaded(page);
    await page.evaluate(() => { history.replaceState(null, "", "#/piece/zz1"); lockDown(); });
    await handedOver(page);
    check("performance: the idle lock and a refused session keep the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=performance#at=%23%2Fpiece%2Fzz1", await page.evaluate(() => window.__targets));
    await ctx.close();
  });

  // Every file adds its words to one table: the last one would win over the others without anybody seeing it.
  await run("one Russian word for one English", async () => {
    const fs = require("fs"), path = require("path"), dir = path.join(__dirname, ".."), known = {}, twice = [];
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      for (let at = /(?:Object\.assign\(RU, |const RU = )(?=\{)/g, m; (m = at.exec(text));) {
        const from = m.index + m[0].length; let to = from, words = null;
        while (!words) { to = text.indexOf("}", to) + 1; if (!to) break; try { words = new Function("return " + text.slice(from, to))(); } catch (e) { /* a brace inside the words */ } }
        for (const [en, ru] of Object.entries(words)) { if (known[en] && known[en][0] !== ru) twice.push(en + ": " + known[en].join(" in ") + ", " + ru + " in " + f); known[en] = known[en] || [ru, f]; }
      }
    }
    check("words: no English sentence has two Russian ones", Object.keys(known).length > 500 && twice.length === 0, Object.keys(known).length + " words; " + twice.join("; "));
    // a dash stands between two dates, months or numbers, or alone for an empty figure; inside a sentence a comma, a colon or a full stop does it
    const said = Object.entries(known).flatMap(([en, [ru]]) => [en, ru]), dashed = said.filter((x) => x.trim() !== "—" && (/—|(^|\s)-(\s|$)/.test(x) || /–/.test(x.replace(/([\d}]|январь) ?– ?(?=[\d{])/g, "$1"))));
    check("words: no sentence is held together by a dash, in English or in Russian", dashed.length === 0, dashed.join(" | "));
    check("words: pieces are «Изделия» on Month and on Brands", known.Units[0] === "Изделия");
    // every word is said somewhere: in the page beside its own table, or by the service, whose sentences are translated here
    const all = (d) => fs.readdirSync(d, { withFileTypes: true }).map((f) => (f.isDirectory() ? all(path.join(d, f.name)) : /\.(js|ts|sql)$/.test(f.name) ? fs.readFileSync(path.join(d, f.name), "utf8") : "")).join("\n");
    const page = fs.readdirSync(dir).filter((x) => x.endsWith(".js")).map((x) => fs.readFileSync(path.join(dir, x), "utf8")).join("\n"), service = all(path.join(dir, "api")) + all(path.join(dir, "../../db/functions")).replace(/%%/g, "%");
    const idle = Object.keys(known).filter((en) => page.split(JSON.stringify(en)).length < 3 && !(/ /.test(en) && en.split(/\{\w+\}/).every((t) => service.includes(t))));
    check("words: every Russian word is of use", idle.length === 0, idle.join(" | "));
  });

  await run("gate", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("page: translate=no and the notranslate meta", await page.evaluate(() => document.documentElement.getAttribute("translate") === "no" && !!document.querySelector('meta[name="google"][content="notranslate"]')));
    check("gate: nothing behind a missing session and no data asked for, and the page hands over to the home page's sign-in", await page.evaluate(() => document.querySelector("#app").children.length === 0) && mock.calls.length === 0 && (await gates(page)).join() === "performance");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await page.$("#gate")) && !(await page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await login(page, "floor");
    await handedOver(page);
    check("gate: someone without the right is handed to the home page, which tells it, and nothing is drawn", await page.evaluate(() => document.querySelector("#app").children.length === 0) && (await gates(page)).join() === "performance");
    mock.calls.length = 0;                           // from here on, only what the page asks as it starts with a good session
    await login(page, "demo");
    await loaded(page);
    check("gate: opens on the last month with tickets", (await page.textContent("#screen-month .title")).trim() === "October 2031" && callsOf("month").pop().month === "2031-10");
    check("gate: asks span then the month, nothing else", mock.calls.map((c) => c.action).join() === "ping,span,month", mock.calls.map((c) => c.action).join());
    check("header: tool name, tabs, picker, who is in", (await barTitle(page)) === "Performance Dashboard" && (await page.$$eval(".kit-tab", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Month|Year|Brands|Incentive|Inputs"
      && norm(await page.textContent("header.kit-head [data-part=person]")) === "Demo Director" && !!(await page.$("#month-select")));
    check("header: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("header: 1024 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("header: no currency in the bar, in the tab row or on the page: it is in the menu", !(await page.$("header.kit-head [data-cur], .kit-tabs [data-cur], main [data-cur]")));
    check("header: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head > .kit-lang")));
    check("name: the top bar and the tab say Performance Dashboard, the nav is named by it", (await barTitle(page)) === "Performance Dashboard" && await page.title() === "Delardi Performance Dashboard" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Performance Dashboard");
    await openMenu(page);
    check("name: the menu lists the registry's tools, this one marked", JSON.stringify(await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()))) === JSON.stringify(["Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Labels", "Access"])
      && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Performance");
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("menu: this tool's sections are its tabs, Month current", (await secs()) === "Month=#/month*,Year=#/year,Brands=#/brands,Incentive=#/incentive,Inputs=#/inputs", await secs());
    check("menu: the currency is in it at every width, so'm and dollars, the one in use pressed", (await page.isVisible("#kit-menu [data-part=switches]")) && (await page.$$eval("#kit-menu [data-part=switches] [data-cur]", (ns) => ns.map((n) => n.textContent.trim() + "=" + n.getAttribute("aria-label") + ":" + n.getAttribute("aria-pressed")).join())) === "so'm=so'm:true,$=US dollars:false",
      await page.$eval("#kit-menu [data-part=switches]", (n) => n.innerHTML).catch(() => "none"));
    await page.click("#kit-menu [data-part=sections] a[href='#/year']");
    await page.waitForSelector("#yr-net");
    await openMenu(page);
    check("menu: a section chosen in it is shown, and marked next time", /Year=#\/year\*/.test(await secs()) && (await page.getAttribute("#tab-year", "aria-current")) === "page", await secs());
    await closeMenu(page);
    await page.click("#tab-month"); await page.waitForSelector("#hl-net");
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("header: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(150);
    check("header: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Performance");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`header: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(150);
    await page.evaluate(() => setLang("ru"));
    check("name: Russian, Панель показателей in the bar and the tab", (await barTitle(page)) === "Панель показателей" && await page.title() === "Delardi Панель показателей", await page.title());
    await page.evaluate(() => setLang("en"));
    check("gate: no foreign request, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
    await ctx.close();
  });

  await run("russian, portrait, lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Октябрь 2031/.test(document.querySelector("#screen-month .title").textContent));
    const t = norm(await page.textContent("#screen-month"));
    check("RU: the month screen is in Russian", /Чистые продажи/.test(t) && /К плану/.test(t) && /4 чека/.test(t) && /Разбор отклонения к прошлому году/.test(t) && /Не входит в розничную базу/.test(t) && /Учредитель/.test(t) && /Возвращённые/.test(t), t.slice(0, 200));
    check("RU: percentages use a comma", /\+10,5%/.test(await page.textContent("#hl-ly")));
    check("RU: tabs and picker", (await page.$$eval(".kit-tab", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "Месяц|Год|Бренды|Мотивация|Вводные" && (await page.$eval("#month-select option", (o) => o.textContent)) === "Октябрь 2031");
    check("RU 768 month: no sideways scroll", await noHScroll(page));
    // long real names and the longest Russian labels together must still fit
    await page.evaluate(() => { S.doc.tickets.forEach((x, i) => { x.client = ["Zz Абдусаттаров Рустамбек", "Zz Сайфутдинова Амина", "Zz Мирджалалов Шахзод"][i % 3]; x.seller = "Zz Sayfutdinova"; if (i % 2) { x.basis = "founder"; } }); renderAll(); });
    check("RU 768 month: long client names wrap instead of pushing the table wide", await noHScroll(page));
    check("portrait: every control is a 44 px target", await page.evaluate(() => [...document.querySelectorAll(".month-picker .btn, #month-select, .kit-tab, .kit-hbtn")].every((n) => n.getBoundingClientRect().height >= 44)));
    await shot(page, "p04-month-ru-portrait", true);
    await page.click("#tab-incentive");
    await page.waitForSelector("#inc-sellers");
    check("RU 768 incentive: Russian programme names, no sideways scroll", /Фокус на часы/.test(await page.textContent("#screen-incentive")) && (await noHScroll(page)));
    await page.click("#tab-inputs");
    await page.waitForSelector("#in-plan");
    check("RU 768 inputs: no sideways scroll", await noHScroll(page));
    // lock: nothing left behind, on screen or in memory; a lost session locks too
    await page.click("#tab-month");
    await page.waitForSelector("#tickets");
    await page.hover('#trend-chart g.bar[data-key="2031-10"]');
    check("RU: a mark's values are in Russian", /Октябрь 2031.*Чистые продажи.*210 000 000 сум/.test(norm(await page.textContent(".chart-tip"))), await page.textContent(".chart-tip"));
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
    await handedOver(page);
    check("lock: the page hands over to the home page, nothing left, no tooltip, nothing in memory", await page.evaluate(() => document.querySelector("#app").children.length === 0 && !document.querySelector(".chart-tip") && S.doc === null && S.span === null && S.form === null));
    await login(page, "demo");
    await loaded(page);
    check("lock: unlocking comes back to the same month", await page.evaluate(() => S.month === "2031-10" && !!document.querySelector("#hl-net")));
    mock.expire();
    await page.click("#month-prev");
    await handedOver(page);
    check("lost session: the page locks and hands over to the home page", (await gates(page)).join() === "performance" && await page.evaluate(() => document.querySelector("#app").children.length === 0));
    check("RU and lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("currency", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const pressed = async () => { await openMenu(page); const p = await page.$$eval("#kit-menu [data-cur]", (bs) => bs.map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-pressed")).join("|")); await closeMenu(page); return p; };
    check("currency: the switch starts on so'm", (await pressed()) === "so'm:true|$:false", await pressed());
    await setCurrency(page, "usd");
    await page.waitForFunction(() => /\$17\s500/.test(document.querySelector("#hl-net").textContent));
    check("currency: USD pressed", (await pressed()) === "so'm:false|$:true");
    check("currency: headline in dollars at 12 000, so'm underneath", norm(await page.textContent("#hl-net")) === "Net sales against plan$17 500gap +$833105.0% of plan $16 667210 000 000 so'm", norm(await page.textContent("#hl-net")));
    check("currency: plan and gap in dollars", norm(await page.textContent("#hl-plan")) === "gap +$833105.0% of plan $16 667", norm(await page.textContent("#hl-plan")));
    const kpi = await cells(page, "#kpi tbody tr"); const rowOf = (k) => kpi.find((r) => r[0] === k);
    check("currency: money rows are converted, counts and ratios are not", rowOf("Net sales")[1] === "17 500" && rowOf("Average ticket (NSPT)")[1] === "4 375" && rowOf("Large tickets, value")[1] === "10 833"
      && rowOf("Tickets")[1] === "4" && rowOf("Units per ticket (UPT)")[1] === "1.00" && rowOf("Visits")[1] === "16" && rowOf("Net sales")[3] === "+1 667 +10.5%", JSON.stringify([rowOf("Net sales"), rowOf("Tickets")]));
    check("currency: lifecycle, trend and ticket amounts in dollars", (await cells(page, "#life tbody tr"))[0].join("|") === "New|1|2 000|11.4%"
      && (await cells(page, "#trend tbody tr"))[0].slice(0, 5).join("|") === "Oct 2031|17 500|16 667|4|4 375" && (await cells(page, "#tickets tbody tr"))[0][6] === "4 167");
    const br = (await cells(page, "#bridge-ly .br-row")).map((r) => r[2]);
    check("currency: each line of the bridge is its own sum in dollars; one off, it says so", br.join("|") === "15 833|+15 833|−9 167|−5 000|17 500" && norm(await page.textContent("#bridge-ly .rounded")) === "Rounded, so sums can differ by 1.", br.join("|"));
    check("currency: the chart says its unit", norm(await page.textContent("#trend-chart-frame .h2")) === "Net sales by month · thousand $" && norm(await page.getAttribute("#trend-chart", "aria-label")) === "Net sales by month · thousand $", await page.textContent("#trend-chart-frame .h2"));
    await page.hover('#trend-chart g.bar[data-key="2031-10"]');
    check("currency: the tooltip is in dollars", /Net sales\$17 500/.test(norm(await page.textContent(".chart-tip"))), await page.textContent(".chart-tip"));
    await page.mouse.move(5, 5);
    await page.click("#tab-incentive"); await page.waitForSelector("#inc-sellers");
    check("currency: incentive in dollars", (await cells(page, "#inc-sellers tbody tr"))[0].join("|") === "Zz Ann|13 333|12 500|106.6%|0.70%|93|18|112|117|+5", (await cells(page, "#inc-sellers tbody tr"))[0].join("|"));
    check("currency: programme counts stay counts, pay is converted", (await cells(page, '.inc-prog[data-seller="Zz Bee"] tbody tr'))[1].join("|") === "Watch focus|1||3|53|53", (await cells(page, '.inc-prog[data-seller="Zz Bee"] tbody tr'))[1].join("|"));
    await page.click("#tab-inputs"); await page.waitForSelector("#in-plan");
    check("currency: inputs stay in so'm, say so, and carry no currency switch", /Inputs are always typed in so'm/.test(await page.textContent("#screen-inputs")) && (await pressed()) === "");
    await page.click("#tab-year"); await page.waitForSelector("#yr-net");
    check("currency: the year in dollars", norm(await page.textContent("#yr-net")).startsWith("Net sales, year to date$19 167") && (await cells(page, "#yr-months tbody tr"))[9][1] === "17 500", norm(await page.textContent("#yr-net")));
    await page.click("#tab-brands"); await page.waitForSelector("#br-table");
    check("currency: brands in dollars, arrival values stay in USD as loaded", (await cells(page, "#br-table tbody tr"))[0].slice(0, 2).join("|") === "Zz Other|12 500" && (await cells(page, "#arr-table tbody tr"))[0][2] === "120 000");
    await page.reload(); await loaded(page);
    check("currency: the choice survives a reload", (await pressed()) === "so'm:false|$:true");
    await chooseLang(page, "ru"); await page.click("#tab-month"); await page.waitForSelector("#hl-net");
    await setCurrency(page, "uzs");
    await page.waitForFunction(() => /210\s000\s000\sсум/.test(document.querySelector("#hl-net").textContent));
    check("currency: back to so'm, dollars underneath", norm(await page.textContent("#hl-net")).startsWith("Чистые продажи к плану210 000 000 сум") && /\$17 500$/.test(norm(await page.textContent("#hl-net"))) && (await noHScroll(page)), norm(await page.textContent("#hl-net")));
    check("currency: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("season", async () => {
    // off unless it is the season or the preview is asked for
    let { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2026-11-10T09:00:00" });
    check("season: nothing is added outside the season", !(await page.$(".season-mark")));
    check("season: out of season the page carries no band", await page.evaluate(() => !document.documentElement.classList.contains("season-christmas") && !document.querySelector("style[data-season]") && Math.round(document.querySelector(".top").getBoundingClientRect().top) === 0),
      await page.evaluate(() => JSON.stringify([document.documentElement.className, !!document.querySelector("style[data-season]"), document.querySelector(".top").getBoundingClientRect().top, new Date().toString().slice(0, 15), location.search])));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2026-12-10T09:00:00" }));
    check("season: in December it is on by itself", (await page.$$(".season-mark img")).length === 1 && errors.length === 0, errors.join(" | "));
    check("season: 20 November to 14 January", await page.evaluate(() => seasonFor(new Date(2026, 10, 20)) === "christmas" && seasonFor(new Date(2027, 0, 14)) === "christmas"
      && seasonFor(new Date(2027, 0, 15)) === null && seasonFor(new Date(2026, 10, 19)) === null && seasonFor(new Date(2026, 11, 31)) === "christmas"));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "?season=christmas" }));
    const marks = () => page.$$eval(".season-mark img", (is) => is.map((i) => { const r = i.getBoundingClientRect(); return { k: i.dataset.k, alt: i.getAttribute("alt"), w: Math.round(r.width), h: Math.round(r.height), pe: getComputedStyle(i).pointerEvents }; }));
    // the decoration touches no text, control or figure
    const clear = () => page.evaluate(() => { const m = document.querySelector(".season-mark"); if (!m) return true; const a = m.getBoundingClientRect();
      const hit = (b) => !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom);
      const rng = document.createRange(); rng.selectNodeContents(document.querySelector("main .title"));
      return !hit(rng.getBoundingClientRect()) && [...document.querySelectorAll("main button, main select, main input, main table, main .head-card, main .chart, main p, .top")].every((n) => !hit(n.getBoundingClientRect())); });
    let m = await marks();
    check("season month: one fir sprig at its display size, decorative only", m.length === 1 && m[0].k === "sprig" && m[0].w === 128 && m[0].h === 56 && m[0].alt === "" && m[0].pe === "none"
      && (await page.getAttribute(".season-mark", "aria-hidden")) === "true", JSON.stringify(m));
    check("season month: clear of the title, controls and figures", await clear());
    const band = await page.evaluate(() => { const b = getComputedStyle(document.body, "::before"); return { h: b.height, img: /^url\("data:image\/png/.test(b.backgroundImage), pe: b.pointerEvents, top: document.querySelector(".top").getBoundingClientRect().top }; });
    check("season: a band of snowflakes across the top of the page, above the header", band.h === "36px" && band.img && band.pe === "none" && Math.round(band.top) === 37, JSON.stringify(band));
    await shot(page, "p12-month-season");
    for (const r of ["year", "brands", "incentive"]) {
      await page.click("#tab-" + r); await page.waitForSelector("#screen-" + r); await page.waitForTimeout(150);
      m = await marks();
      check("season " + r + ": one small snowflake accent, clear of everything", m.length === 2 && m[0].k === "flake" && m[0].w === 20 && m[1].k === "mini" && m[1].w === 14 && (await clear()), JSON.stringify(m));
    }
    await shot(page, "p13-brands-season");
    await page.click("#tab-inputs"); await page.waitForSelector("#screen-inputs");
    check("season inputs: a working form carries no decoration", !(await page.$(".season-mark")));
    // a phone: the sprig steps aside for the small accent
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(100);
    await page.click("#tab-month"); await page.waitForSelector("#screen-month"); await page.waitForTimeout(150);
    m = await marks();
    check("season phone: the small accent only, and the page still fits", m.length === 2 && m[0].k === "flake" && (await clear()) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), JSON.stringify(m));
    await shot(page, "p14-month-season-phone");
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "?season=off" }));
    check("season: can be switched off by the address", !(await page.$(".season-mark")) && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
