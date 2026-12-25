// The gate, the name, Russian, the layout on small screens, the lock, the session, the idle lock, the kit's confirms. (Run by qa/test.js.)
const { mock, API, BUILT, CF, no, check, setup, login, gates, handedOver, loaded, noHScroll, names, callsOf, toastText, go, barParts, barTitle, openMenu, shot, person, choose, openCard, cell } = require("./lib");

module.exports = async (run, browser) => {
  await run("gate", async () => {
    const out = await setup(browser, { width: 1280, height: 800 }, { login: false });
    check("gate: nothing behind a missing session, and the page hands over to the home page's sign-in", (await out.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(out.page)).join() === "access");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await out.page.$("#gate")) && !(await out.page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await login(out.page, "rep"); await handedOver(out.page);
    check("gate: a login without the access right is handed to the home page, which tells it, and sees nothing", (await out.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(out.page)).join() === "access");
    await out.ctx.close();
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    check("gate: the access manager comes in on People", (await page.textContent(".screen .title")) === "People" && (await page.getAttribute("#tab-people", "aria-current")) === "page");
    check("gate: five tabs for someone with the login log, Devices and Notices beside the others", JSON.stringify(await page.$$eval(".kit-tab", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["People", "Rights", "Devices", "Notices", "Logins"]));
    check("gate: the page talks to its own API only", foreign.length === 0, foreign);
    check("gate: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("name", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("name: the bar, the tab title and the nav say Access Management", (await barTitle(page)) === "Access Management" && await page.title() === "Delardi Access Management" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Access Management");
    check("name: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("name: 1280 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger" && (await page.textContent("header.kit-head [data-part=person]")) === "Zz Tessa Boss", await barParts(page));
    check("name: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    await openMenu(page);
    check("name: the menu lists the registry's tools, Access marked", JSON.stringify(await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()))) === JSON.stringify(["Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Access"])
      && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "Access");
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("menu: this tool's sections are its tabs, People current", (await secs()) === "People=#/people*,Rights=#/rights,Devices=#/devices,Notices=#/notices,Logins=#/logins", await secs());
    await page.click("#kit-menu [data-part=sections] a[href='#/rights']");
    await page.waitForSelector("#screen-rights");
    await openMenu(page);
    check("menu: a section chosen in it is shown, and marked next time", /Rights=#\/rights\*/.test(await secs()) && (await page.getAttribute(".kit-tab[href='#/rights']", "aria-current")) === "page", await secs());
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("menu: lock closes the menu and takes it out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    await login(page, "demo"); await loaded(page);
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("name: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`name: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(150);
    check("name: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Access");
    check("name: a retired or unknown tool label is shown as it is, the old Board by its old name", await page.evaluate(() => loginToolName("board") === "Old Weekly Board" && loginToolName("zz-gone") === "zz-gone" && loginToolName("sales") === "Registry" && loginToolName("perf") === "Performance"));
    check("name: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang: "ru" });
    check("russian: the tabs and the title", JSON.stringify(await page.$$eval(".kit-tab", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Люди", "Права", "Устройства", "Уведомления", "Входы"]) && (await barTitle(page)) === "Управление доступом" && (await page.title()) === "Delardi Управление доступом");
    await openCard(page, "Zz Lena Lead");
    check("russian: a card, and the groups of the list", (await page.inputValue("#p-rep")) === "Zz Lena L." && /Последний вход 2 мар 2031/.test(await page.textContent("#person-panel")) && JSON.stringify(await page.$$eval("#who-groups .group-head", (hs) => hs.map((h) => h.textContent))) === JSON.stringify(["Активные5", "Отключены1", "Тестовые входы1"]));
    check("russian: the service's last-administrator message has its Russian pair", (await page.evaluate(() => tr("This is the last administrator. Give the right to someone else first."))) === "Это последний администратор. Сначала передайте право другому.", await page.evaluate(() => tr("This is the last administrator. Give the right to someone else first.")));
    await go(page, "#/rights"); await choose(page, "Zz Rita Rep"); await page.waitForSelector("#rights-host");
    const left = await page.$$eval("#rights-host .cell", (ts) => ts.flatMap((t) => [...t.querySelectorAll(".row-name, .row-what")].map((n) => n.textContent)).filter((x) => /^[A-Za-z]/.test(x) && !/^(Colibri|CRM|Excel|KPI)/.test(x)));
    check("russian: every right and what it allows is in Russian", left.length === 0, left);
    check("russian: the groups too", JSON.stringify(await page.$$eval("#rights-host .group-head", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Клиенты", "Каталог", "Касса", "Склад", "Панель показателей", "Менеджер задач", "Управление доступом"]));
    await page.click(`.cell[data-person="${person("Zz Rita Rep").person_id}"][data-right="can_view_stock"]`);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: «Видеть склад» включено.");
    await page.waitForFunction(() => { const h = document.querySelector("#history .h-line"); return !!h && /Видеть склад: вкл/.test(h.textContent); });
    check("russian: the history line", /Zz Tessa Boss/.test(await page.textContent("#history .h-line")));
    check("russian: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  for (const [w, h, label] of [[390, 844, "phone 390"], [360, 720, "phone 360"], [820, 1180, "iPad portrait"], [1024, 768, "iPad landscape"]]) {
    await run("layout " + label, async () => {
      const phone = w < 600;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true, lang: w === 360 ? "ru" : "en" });
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((x) => (x.id || x.textContent || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *, #person-panel *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      const cut = () => page.$$eval("#main *", (ns) => ns.filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && !n.closest(".table-wrap"); }).map((n) => (n.className || n.tagName) + " " + n.textContent.trim().slice(0, 16)).slice(0, 4));
      const TAPS = "#app button, #app a.kit-tab, #app select, #app summary, #app input";
      for (const [hash, name, wait] of [["#/people", "People", "#who-list"], ["#/rights/" + person("Zz Lena Lead").person_id, "Rights", "#rights-host > *"], ["#/logins", "Logins", "#usage"]]) {
        await go(page, hash); await page.waitForSelector(wait);
        check(label + ": " + name + " does not scroll sideways, nothing cut off", await noHScroll(page) && (await cut()).length === 0, (await cut()).join(" | "));
        check(label + ": everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        check(label + ": no text under 11 px on " + name, (await tiny()).length === 0, (await tiny()).join());
        await shot(page, "a10-" + name.toLowerCase() + "-" + w);
      }
      if (phone) {
        check(label + ": the header is one slim row with a menu button", (await barParts(page)) === "brand,title,burger" && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
        await openMenu(page);
        check(label + ": the menu is the side panel with the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
          /Zz Tessa Boss/.test(await page.textContent("#kit-menu [data-part=person]")) && !!(await page.$("#kit-menu [data-part=lock]")));
        check(label + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, (await small("#kit-menu button, #kit-menu a")).join());
        await page.click('#kit-menu [data-kit-key="close"]');
        check(label + ": its close button closes it", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
        check(label + ": the usage table stands in blocks, each led by its name", await page.evaluate(() => [...document.querySelectorAll("#usage tbody tr")].every((r) => { const h = r.querySelector("th").getBoundingClientRect(); return getComputedStyle(r).display === "grid" && [...r.querySelectorAll("td")].every((c) => c.getBoundingClientRect().top >= h.bottom - 1); })));
      } else {
        check(label + ": the header holds wordmark, rule, full name, " + (w >= 900 ? "person, " : "") + "Lock and the burger", (await barParts(page)) === (w >= 900 ? "brand,rule,title,person,lock,burger" : "brand,rule,title,lock,burger") &&
          (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
      }
      await go(page, "#/rights/" + person("Zz Lena Lead").person_id); await page.waitForSelector("#rights-host");
      check(label + (w >= 720 ? ": the list stands beside the person's rights, " + (w >= 900 ? 320 : 240) + " px wide" : ": a picker stands over the person's rights, the list is not there"), await page.evaluate((side) => {
        const r = (s) => document.querySelector(s).getBoundingClientRect(), one = r("#rights-host");
        return side ? r(".who-frame").width === side && r(".who-frame").right < one.left && !r("#who").width : !r(".who-frame").width && r("#who").bottom < one.top && Math.abs(r("#who").width - one.width) < 1;
      }, w >= 900 ? 320 : w >= 720 ? 240 : 0));
      await go(page, "#/people");
      await openCard(page, "Zz Rita Rep");
      check(label + ": the person panel fits the screen", await page.evaluate(() => { const n = document.querySelector("#person-panel"); const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1; }));
      check(label + ": everything to tap in the panel is 44 px", (await small("#person-panel button, #person-panel input, #person-panel a.btn")).length === 0, (await small("#person-panel button, #person-panel input, #person-panel a.btn")).join());
      await shot(page, "a11-panel-" + w);
      check(label + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }

  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await loaded(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("access: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=access", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await loaded(page);
    await page.evaluate(() => { history.replaceState(null, "", "#/piece/zz1"); lockDown(); });
    await handedOver(page);
    check("access: the idle lock and a refused session keep the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=access#at=%23%2Fpiece%2Fzz1", await page.evaluate(() => window.__targets));
    await ctx.close();
  });

  await run("session", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Rita Rep"); await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    await page.evaluate(() => lockDown());   // the idle lock strikes with a card open and a passcode on show
    await handedOver(page);
    check("lock: the page hands over to the home page, and nothing is left — no people, no panel, no passcode", (await page.$eval("#app", (a) => a.children.length)) === 0 && !(await page.$("#person-panel")) && !(await page.content()).includes("opal4821") && await page.evaluate(() => S.doc === null && S.panel === null && S.token === null));
    await login(page, "demo"); await loaded(page);
    await page.click("header.kit-head [data-part=lock]"); await handedOver(page);
    check("lock: the Lock button locks", (await page.$eval("#app", (a) => a.children.length)) === 0 && (await toastText(page)) === "Locked.");
    await login(page, "demo"); await loaded(page);
    await page.reload(); await loaded(page);
    check("session: a reload in the same tab stays signed in", !(await gates(page)).length && (await names(page, "#people-on")).length === 5);
    mock.expire();
    await go(page, "#/rights"); await page.reload();
    await handedOver(page);
    check("session: one that is no longer good ends at the home page's sign-in, nothing left behind", (await gates(page)).join() === "access" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    await login(page, "demo"); await loaded(page);
    // the right is taken away while the page is open
    await go(page, "#/rights"); const box = await cell(page, "Zz Rita Rep", "can_view_stock");
    await page.waitForFunction(() => !S.snap.busy);
    mock.people.find((p) => p.name === "Zz Tessa Boss").rights.can_manage_access = false;
    await page.click(box);
    await handedOver(page);
    check("session: access taken away mid-session locks the page and hands over", (await gates(page)).join() === "access" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    check("session: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("idle", async () => {
    const { ctx, page } = await setup(browser, { width: 820, height: 1180 }, { touch: true, now: "2031-03-03T06:00:00Z" });
    await page.clock.setFixedTime(new Date("2031-03-03T06:16:00Z"));
    await page.evaluate(() => idleCheck());
    await handedOver(page);
    check("idle: an iPad left for 15 minutes is locked and handed to the home page's sign-in", (await gates(page)).join() === "access" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    await ctx.close();
  });

  // The same words for the same thing as the other tools; a passing word stands for three seconds.
  await run("the house's words", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { lang: "ru" });
    const said = { "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.", "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
      "Something went wrong on the server.": "Ошибка на сервере.", "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.", "Saving…": "Сохраняем…", "Still saving…": "Ещё сохраняем…", "Loading…": "Загружаем…", "Refreshing…": "Обновляем…", "Person": "Сотрудник", "Choose a person": "Выберите сотрудника" };
    const got = await page.evaluate((ks) => ks.map((k) => tr(k)), Object.keys(said));
    check("ru: session, connection, server, saving, loading and a colleague in the words of the other tools", JSON.stringify(got) === JSON.stringify(Object.values(said)), got);
    check("ru: no other word for them is left in the table", await page.evaluate(() => !Object.values(RU).some((v) => /Сесси|Нет соединения|пошло не так|(Сохраняю|Загружаю|Обновляю|Добавляю|Проверяю)…/.test(v))));
    await page.clock.install(); await page.evaluate(() => toast("Zz passing"));
    const on = () => page.evaluate(() => document.querySelector("#toast").classList.contains("show"));
    await page.clock.runFor(2800); const at28 = await on(); await page.clock.runFor(300);
    check("a passing word goes after three seconds, as in every tool", at28 && !(await on()), at28);
    await ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone; lock while one is open cancels it, nothing is sent.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm("));
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Nina New");
    await page.click("#panel-switch"); await page.waitForSelector(CF);
    const n0 = callsOf("save_person").length + callsOf("switch_off").length;
    await page.evaluate(() => lockDown());
    await page.waitForTimeout(400);
    check("kit confirm: lock while it is open closes it as Cancel, nothing is sent", !(await page.$(CF)) && callsOf("save_person").length + callsOf("switch_off").length === n0 && person("Zz Nina New").active);
    check("kit confirm: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};
