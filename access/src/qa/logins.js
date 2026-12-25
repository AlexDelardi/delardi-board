// Logins; and the newer screens in Russian, on small screens, and read again on entering. (Run by qa/test.js.)
const { mock, CF, no, cfInfo, rowsAre, check, setup, noHScroll, names, callsOf, go, shot, person, choose, cell } = require("./lib");

module.exports = async (run, browser) => {
  await run("logins", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("logins: nothing is asked for before the tab is opened", callsOf("logins").length === 0);
    await go(page, "#/logins"); await page.waitForSelector("#usage");
    check("logins: thirty days first", callsOf("logins").slice(-1)[0].days === 30 && (await page.inputValue("#l-days")) === "30");
    check("logins: a row per person, a column per tool", JSON.stringify(await page.$$eval("#usage thead th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Person", "Last sign-in", "Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Total"])
      && JSON.stringify(await page.$$eval("#usage tbody th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New"]));
    const row = (n) => page.$$eval(`#usage tr[data-who="${n}"] td`, (ts) => ts.map((t) => t.textContent));
    check("logins: counts per tool, the last sign-in with its tool, the total", JSON.stringify(await row("Zz Lena Lead")) === JSON.stringify(["2 Mar 2031 · Inventory", "—", "3", "2", "—", "—", "—", "5"]), await row("Zz Lena Lead"));
    check("logins: someone who never signed in is said so", (await row("Zz Nina New"))[0] === "never" && (await row("Zz Nina New")).slice(-1)[0] === "0");
    check("logins: a tool the person has no right to is greyed", await page.$eval('#usage tr[data-who="Zz Lena Lead"] td[data-tool="performance"]', (t) => t.classList.contains("no-right")) && !(await page.$eval('#usage tr[data-who="Zz Lena Lead"] td[data-tool="inventory"]', (t) => t.classList.contains("no-right")))
      && await page.$$eval("#usage td.no-right", (ts) => ts.length > 5 && ts.every((t) => /gradient/.test(getComputedStyle(t).backgroundImage))));
    check("logins: the latest sign-ins, newest first, with this tool's own", JSON.stringify(await page.$$eval("#recent tbody tr", (rs) => rs.slice(0, 2).map((r) => [...r.children].slice(1).map((c) => c.textContent).join("/")))) === JSON.stringify(["Zz Tessa Boss/Performance", "Zz Tessa Boss/Access"]) && /3 Mar 2031, 10:10/.test(await page.textContent("#recent tbody tr")));
    check("logins: old rows filed under the retired Board, or any tool the page does not know, are listed by name and break nothing", JSON.stringify(await page.$$eval("#recent tbody tr", (rs) => rs.slice(-2).map((r) => r.lastElementChild.textContent))) === JSON.stringify(["Old Weekly Board", "zz-gone"]) && errors.length === 0, errors);
    check("logins: it says since when and that test logins are left out", /The log starts on 20 Feb 2031\. Test logins are left out\./.test(await page.textContent("#screen-logins")));
    await page.selectOption("#l-days", "90"); await page.waitForFunction(() => S.logins && !S.logins.busy && S.logins.days === 90);
    check("logins: another period is asked for", callsOf("logins").slice(-1)[0].days === 90);
    mock.failNext = "logins";
    await page.selectOption("#l-days", "7"); await page.waitForSelector("#logins-err");
    check("logins: a failure is said, with a way to try again", /Something went wrong/.test(await page.textContent("#logins-err")));
    await page.click("#logins-err button"); await page.waitForSelector("#usage");
    check("logins: trying again works", callsOf("logins").slice(-1)[0].days === 7);
    check("logins: no script errors", errors.length === 0, errors);
    await shot(page, "a05-logins");
    await ctx.close();
    // without the right
    const b = await setup(browser, { width: 1280, height: 800 }, { pass: "nolog", hash: "#/logins" });
    await b.page.waitForFunction(() => location.hash === "#/people");
    check("logins: without its right there is no tab, and the address leads back to People", JSON.stringify(await b.page.$$eval(".kit-tab", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["People", "Rights", "Devices", "Notices"]) && callsOf("logins").length === 0);
    await b.ctx.close();
  });

  await run("new screens in Russian and on small screens", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang: "ru", hash: "#/devices" });
    await page.waitForSelector("#devices");
    const eng = (t) => /[A-Za-z]{3,}/.test(t.replace(/Safari|iPad|Chrome|Windows|Mac|Zz Tessa Boss|Zz Rita Rep|Zz Lena Lead|Counter|Back office/g, ""));
    check("russian devices: title, columns, buttons are Russian", (await page.textContent(".screen .title")) === "Устройства" && !eng((await page.$$eval("#devices thead th", (ts) => ts.map((t) => t.textContent))).join(" ") + await page.textContent("#devices .dev-forget")), await page.$$eval("#devices thead th", (ts) => ts.map((t) => t.textContent)));
    check("russian devices: a date", /10 фев 2031/.test(await page.textContent('#devices tr[data-id="11"]')));
    await page.click('#devices tr[data-id="11"] .dev-forget');
    await page.waitForSelector(CF);
    check("russian devices: the forget question", /^Забыть: Counter iPad \(#11\)\?/.test(await page.textContent(".kit-confirm .kit-dlg-title")) && /Следующий вход с него будет считаться новым устройством\./.test(await page.textContent(CF)));
    await no(page);
    await go(page, "#/notices"); await page.waitForSelector("#notices");
    const t = await page.textContent(".screen");
    check("russian notices: kinds and controls are Russian", (await page.textContent(".screen .title")) === "Уведомления" && /Новое устройство/.test(t) && /Устройство забыто/.test(t) && /Отметить эти как прочитанные/.test(t) && !/New device/.test(t.replace(/A new device signed in/, "")));
    await page.click('#notices > li.is-unread .person-open'); await page.waitForTimeout(100);
    await go(page, "#/rights"); await page.waitForSelector("#who-list");
    await page.click(await cell(page, "Zz Lena Lead", "can_void_sales"));
    await page.waitForSelector(CF);
    const rg = await cfInfo(page);
    check("russian guarded: Отмена and the list of changes in Russian", rg.cancel === "Отмена" && rowsAre(rg, [["Отменять продажу", "Выкл", "Вкл"]]), rg);
    check("russian guarded: the question is Russian", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Дать: Zz Lena Lead — право «Отменять продажу»?" && /Дать/.test(await page.textContent(CF + " [data-kit-ok]")), await page.textContent(".kit-confirm .kit-dlg-title"));
    await no(page);
    await page.click(await cell(page, "Zz Tessa Boss", "can_view_performance"));
    await page.waitForSelector(CF);
    check("russian cascade: the question names both rights in Russian", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Забрать право «Видеть показатели»: Zz Tessa Boss? Права «Редактировать показатели» и «KPI руководителей» уйдут тоже." && /Права «Редактировать показатели» и «KPI руководителей» требуют права «Видеть показатели»\./.test(await page.textContent(CF)) && /Забрать все три/.test(await page.textContent(CF)), await page.textContent(CF));
    await no(page);
    check("russian: the new right is in Russian", /Редактировать показатели/.test(await page.textContent('#rights-host .cell[data-right="can_edit_performance"]')) && /Менять цели и отмечать чеки\./.test(await page.textContent('#rights-host .cell[data-right="can_edit_performance"]')));
    check("russian: no script errors", errors.length === 0, errors);
    await ctx.close();
    for (const [w, h, label] of [[390, 844, "phone"], [820, 1180, "iPad"]]) {
      const o = await setup(browser, { width: w, height: h }, { lang: "ru", hash: "#/devices" });
      await o.page.waitForSelector("#devices");
      const a = await noHScroll(o.page);
      await go(o.page, "#/notices"); await o.page.waitForSelector("#notices");
      check("layout " + label + ": Devices and Notices do not scroll the page sideways", a && await noHScroll(o.page));
      await o.ctx.close();
    }
  });

  await run("fix round 1: re-read on entering", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await go(page, "#/devices"); await page.waitForSelector("#devices");
    await go(page, "#/people");
    mock.devices.push({ id: 14, name: "Added later", label: "x", people: [], created_by: null, first_seen_at: "2031-03-01T00:00:00Z", last_used_at: "2031-03-01T00:00:00Z" });
    mock.notices.unshift({ id: 99, created_at: "2031-03-04T00:00:00Z", kind: "new_device", body: "Fresh", ip: null, person: null, read: false });
    await go(page, "#/devices");
    await page.waitForSelector('#devices tr[data-id="14"]');
    await go(page, "#/notices");
    await page.waitForSelector('#notices > li[data-id="99"]');
    check("entering a tab again reads it again", callsOf("devices").length === 2 && callsOf("notices").length === 1);
    const n0 = callsOf("devices").length;
    await page.evaluate(() => { location.hash = "#/people"; location.hash = "#/devices"; location.hash = "#/people"; location.hash = "#/devices"; });
    await page.waitForSelector("#devices"); await page.waitForTimeout(200);
    check("entering twice quickly: the screen ends up right, no script errors", (await page.$$("#devices tbody tr")).length === 4 && callsOf("devices").length >= n0 + 1);
    mock.delay.devices = 300;
    await go(page, "#/people"); await go(page, "#/devices");
    check("entering shows the loading state while it reads", await page.isDisabled("#screen-devices #refresh") && (await page.textContent("#refresh")) === "Refreshing…");
    delete mock.delay.devices;
    await ctx.close();
  });
};
