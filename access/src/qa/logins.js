// Logins: the matrix, the period, the layout, paper; and the newer screens in Russian, on small screens, and read again on entering. (Run by qa/test.js.)
const { mock, CF, no, cfInfo, rowsAre, check, setup, noHScroll, names, callsOf, go, shot, person, choose, cell } = require("./lib");

module.exports = async (run, browser) => {
  await run("logins", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    check("logins: nothing is asked for before the tab is opened", callsOf("logins").length === 0);
    await go(page, "#/logins"); await page.waitForSelector("#usage");
    check("logins: thirty days first", callsOf("logins").slice(-1)[0].days === 30 && (await page.inputValue("#l-days")) === "30");
    check("logins: a row per person, a column per tool", JSON.stringify(await page.$$eval("#usage thead th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Person", "Last sign-in", "Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Labels", "Access", "Total"])
      && JSON.stringify(await page.$$eval("#usage tbody th", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New"]));
    const row = (n) => page.$$eval(`#usage tr[data-who="${n}"] td`, (ts) => ts.map((t) => (t.matches(".nr") ? "no right" : t.textContent)));
    check("logins: counts per tool, the last sign-in with its tool, the total", JSON.stringify(await row("Zz Lena Lead")) === JSON.stringify(["2 Mar 2031 · Inventory", "no right", "3", "2", "no right", "no right", "no right", "no right", "no right", "5"]), await row("Zz Lena Lead"));
    check("logins: someone who never signed in is said so", (await row("Zz Nina New"))[0] === "never" && (await row("Zz Nina New")).slice(-1)[0] === "0");
    check("logins: no right to the tool: hatched and blank, with one name for a screen reader; the right but no sign-in: a dash", await page.$$eval("#usage td.nr", (ts) => ts.length > 5 && ts.every((t) => /gradient/.test(getComputedStyle(t).backgroundImage) && t.querySelectorAll(".sr-only").length === 1 && t.querySelector(".sr-only").textContent === "No right" && [...t.children].every((c) => c.matches(".sr-only") || (c.getAttribute("aria-hidden") === "true" && !c.getClientRects().length)) && !/—/.test(t.textContent)))
      && !(await page.$('#usage tr[data-who="Zz Lena Lead"] td.nr[data-tool="inventory"]')) && (await page.textContent('#usage tr[data-who="Zz Tessa Boss"] td[data-tool="crm"]')) === "—");
    check("logins: the key under the table draws both signs and says what they mean", (await page.textContent(".tbl-key")) === "No right to that tool— Has the right, no sign-in in the period" && await page.$eval(".tbl-key .nr", (n) => n.getClientRects().length === 1 && /gradient/.test(getComputedStyle(n).backgroundImage)));
    check("logins: the line under the title says which period", (await page.textContent("#logins-period")) === "From 2 Feb 2031 to 3 Mar 2031: the last 30 days.");
    check("logins: the latest sign-ins, newest first, with this tool's own", JSON.stringify(await page.$$eval("#recent tbody tr", (rs) => rs.slice(0, 2).map((r) => [...r.children].slice(1).map((c) => c.textContent).join("/")))) === JSON.stringify(["Zz Tessa Boss/Performance", "Zz Tessa Boss/Access"]) && /3 Mar 2031, 10:10/.test(await page.textContent("#recent tbody tr")));
    check("logins: old rows filed under the retired Board, or any tool the page does not know, are listed by name and break nothing", JSON.stringify(await page.$$eval("#recent tbody tr", (rs) => rs.slice(-2).map((r) => r.lastElementChild.textContent))) === JSON.stringify(["Old Weekly Board", "zz-gone"]) && errors.length === 0, errors);
    check("logins: it says since when and that test logins are left out", /The log starts on 20 Feb 2031\. Test logins are left out\./.test(await page.textContent("#screen-logins")));
    await page.selectOption("#l-days", "90"); await page.waitForFunction(() => S.logins && !S.logins.busy && S.logins.days === 90 && /90/.test(document.querySelector("#logins-period").textContent));
    check("logins: another period is asked for", callsOf("logins").slice(-1)[0].days === 90);
    mock.failNext = "logins";
    await page.selectOption("#l-days", "7"); await page.waitForSelector("#logins-err");
    check("logins: a failure is said, with a way to try again", /Something went wrong/.test(await page.textContent("#logins-err")));
    await page.click("#logins-err button"); await page.waitForFunction(() => S.logins && !S.logins.busy);   // the old table stands meanwhile
    check("logins: trying again works", callsOf("logins").slice(-1)[0].days === 7 && (await page.textContent("#logins-period")) === "From 25 Feb 2031 to 3 Mar 2031: the last 7 days.");
    check("logins: no script errors", errors.length === 0, errors);
    await shot(page, "a05-logins");
    await ctx.close();
    // without the right
    const b = await setup(browser, { width: 1280, height: 800 }, { pass: "nolog", hash: "#/logins" });
    await b.page.waitForFunction(() => location.hash === "#/people");
    check("logins: without its right there is no tab, and the address leads back to People", JSON.stringify(await b.page.$$eval(".kit-tab", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["People", "Rights", "Devices", "Notices"]) && callsOf("logins").length === 0);
    await b.ctx.close();
  });

  // The figures keep to the period, whatever the service sends: the one from before gave the latest hundred of all time (A20).
  await run("logins: the period", async () => {
    mock.reset(); mock.old = true;
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/logins" });
    await page.waitForSelector("#usage"); await page.selectOption("#l-days", "7"); await page.waitForFunction(() => !S.logins.busy && S.logins.data.days === 7);
    // a sign-in just before the period and one just in it, by the boutique's day
    const two = await page.evaluate(() => { S.logins.data.recent = [{ at: "2031-02-24T19:30:00Z", who: "Zz In", tool: "crm" }, { at: "2031-02-24T18:30:00Z", who: "Zz Out", tool: "crm" }]; renderAll(); return document.querySelector("#recent").textContent; });
    check("logins: the latest sign-ins begin with the period, at midnight in Tashkent, whatever the service gave", /Zz In/.test(two) && !/Zz Out/.test(two), two);
    await page.evaluate(() => { S.logins.data.recent = []; renderAll(); });
    check("logins: none in the period is said", (await page.textContent("#recent-empty")) === "No sign-ins in this period." && !(await page.$("#recent")));
    // a right that is gone: what was signed in before still counts
    await page.evaluate(() => { S.logins.data.people[1].tools.crm = { allowed: false, logins: 2 }; renderAll(); });
    check("logins: signed in while the right was there: the figure and the hatch", await page.$eval('#usage tr[data-who="Zz Lena Lead"] td[data-tool="crm"]', (t) => t.matches(".nr") && t.firstChild.textContent === "2"));
    check("logins, the period: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("logins layout", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { lang, hash: "#/logins" }), bad = [], seen = {};
      await page.waitForSelector("#usage");
      await page.evaluate(() => { const d = S.logins.data; d.people.push({ ...d.people[1], name: "Zz Очень Длинное Имя Двойная-Фамилия", logins_n: 12345 }); d.people.forEach((p, i) => { p.tools.access = { allowed: !i, logins: i ? 0 : 1234 }; }); d.recent.push({ ...d.recent[0], who: "Zz Очень Длинное Имя Двойная-Фамилия" }); renderAll(); });
      for (const w of [360, 390, 600, 720, 820, 989, 990, 991, 992, 1024, 1100, 1180, 1280, 1440, 1799, 1800, 1850]) {
        await page.setViewportSize({ width: w, height: 900 });
        const g = await page.evaluate(() => {
          const out = [], box = (n) => n.getBoundingClientRect(), fold = (t) => getComputedStyle(t.querySelector("tbody tr")).display === "grid", inner = (t) => { const f = t.closest(".frame"), c = getComputedStyle(f); return f.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); };
          if (document.documentElement.scrollWidth > innerWidth) out.push("page slides");
          const u = document.querySelector("#usage"), r = document.querySelector("#recent");
          for (const [t, px] of [[u, 900], [r, 520]]) {
            const fr = box(t.closest(".frame"));
            if (box(t).right > fr.right - 1) out.push(t.id + " wider than its frame");
            if (fold(t) !== (inner(t) <= px)) out.push(t.id + " folded " + fold(t) + " at " + inner(t));
            for (const c of t.querySelectorAll("th, td")) if (box(c).width > 1 && c.scrollWidth > c.clientWidth + 1) { out.push("cut: " + c.textContent.slice(0, 20)); break; }
            const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), range = document.createRange();
            for (let n; (n = walk.nextNode());) { if (!box(n.parentElement).width || n.parentElement.closest(".sr-only")) continue; for (const m of n.data.matchAll(/[^\s-]+/g)) { range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); if (new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push("cut word: " + m[0]); } }
          }
          const words = [...u.querySelectorAll("td.nr .w")].filter((n) => n.getClientRects().length).length;
          if (words !== (fold(u) ? u.querySelectorAll("td.nr").length : 0)) out.push("No right in words: " + words);
          const a = box(u.closest(".frame")), b = box(r.closest(".frame")), beside = b.left > a.right && Math.abs(a.top - b.top) < 1;
          return { out: [...new Set(out)], fold: fold(u), beside };
        });
        seen[w] = [g.fold, g.beside];
        if (g.beside !== (w >= 1800)) g.out.push("beside: " + g.beside);
        if (g.out.length) bad.push(w + " " + g.out.join("; "));
      }
      check(lang + " logins layout: 360 to 1850 px: nothing sideways, whole words, blocks from 900 and 520 px of frame down, the latest beside the matrix from 1800", bad.length === 0, bad);
      check(lang + " logins layout: a table on an iPad on its side, blocks upright", !seen[1024][0] && seen[820][0], seen);
      await page.setViewportSize({ width: 390, height: 900 });
      check(lang + " logins layout: in a block the name leads, then the last sign-in and the total, then the tools", await page.evaluate(() => { const r = document.querySelector("#usage tbody tr"), y = (s) => r.querySelector(s).getBoundingClientRect(); return y("th").bottom <= y(".lst").top + 1 && y(".lst").bottom <= y(".b").bottom + 60 && y(".b").top <= y("[data-tool=registry]").bottom && y(".b").top >= y(".lst").top; }));
      check(lang + " logins layout: no script errors", errors.length === 0, errors);
      // paper
      await page.setViewportSize({ width: 718, height: 1000 }); await page.emulateMedia({ media: "print" });
      check(lang + " paper: Logins: both tables stay tables and fit a sheet, with the period and the key", await page.evaluate(() => ["#usage", "#recent"].every((s) => { const t = document.querySelector(s); return t.getBoundingClientRect().right <= innerWidth + 1 && getComputedStyle(t.querySelector("tbody tr")).display === "table-row" && [...t.querySelectorAll("th, td")].every((c) => c.scrollWidth <= c.clientWidth + 1); }) && ["#logins-period", ".tbl-key"].every((s) => document.querySelector(s).getClientRects().length) && !document.querySelector("#l-days").getClientRects().length));
      await ctx.close();
    }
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
    check("russian notices: kinds and controls are Russian", (await page.textContent(".screen .title")) === "Уведомления" && /Новое устройство/.test(t) && /Устройство забыто/.test(t) && /Отметить эти как прочитанные/.test(t) && !/New device|Signed in on/.test(t));
    await page.click('#notices > li.is-unread .person-open'); await page.waitForTimeout(100);
    await go(page, "#/rights"); await page.waitForSelector("#who-list");
    await page.click(await cell(page, "Zz Lena Lead", "can_void_sales"));
    await page.waitForSelector(CF);
    const rg = await cfInfo(page);
    check("russian guarded: Отмена and the list of changes in Russian", rg.cancel === "Отмена" && rowsAre(rg, [["Отменять продажу", "Выкл", "Вкл"]]), rg);
    check("russian guarded: the question is Russian", (await page.textContent(".kit-confirm .kit-dlg-title")) === "Дать право «Отменять продажу»: Zz Lena Lead?" && /Дать/.test(await page.textContent(CF + " [data-kit-ok]")), await page.textContent(".kit-confirm .kit-dlg-title"));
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
