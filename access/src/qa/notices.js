// Notices: the kinds, read and unread, failures. (Run by qa/test.js.)
const { mock, no, check, setup, callsOf, shot, person } = require("./lib");

module.exports = async (run, browser) => {
  await run("notices", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#tab-notices");
    await page.waitForSelector("#notices");
    check("notices: reached from the tabs, with its own address", (await page.getAttribute("#tab-notices", "aria-current")) === "page" && (await page.evaluate(() => location.hash)) === "#/notices" && (await page.textContent(".screen .title")) === "Notices");
    const ids = await page.$$eval("#notices > li", (ls) => ls.map((l) => Number(l.dataset.id)));
    check("notices: newest first", JSON.stringify(ids) === JSON.stringify(mock.notices.map((n) => n.id)) && ids.length === 6, ids);
    const li = (id) => `#notices > li[data-id="${id}"]`;
    const nid = (kind) => mock.notices.find((n) => n.kind === kind).id;
    check("notices: a row has its time, kind in words, text, person and address", /1 Mar 2031/.test(await page.textContent(li(nid("new_device")))) && /New device/.test(await page.textContent(li(nid("new_device")))) && /A new device signed in: Safari on iPad\./.test(await page.textContent(li(nid("new_device")))) && /Zz Rita Rep/.test(await page.textContent(li(nid("new_device")))) && /198\.51\.100\.4/.test(await page.textContent(li(nid("new_device")))));
    check("notices: kinds read in words, an unknown one shows its raw key", /Administrator recovery/.test(await page.textContent(li(nid("admin_recovery")) + " .tag.line")) && /Sign-in paused \(one address\)/.test(await page.textContent(li(nid("signin_pause_address")) + " .tag.line")) && (await page.textContent(li(nid("future_kind_x")) + " .tag.line")) === "future_kind_x");
    const unread = mock.notices.filter((n) => !n.read).length;
    check("notices: unread rows are marked, read ones are not, and the count is shown", (await page.$$("#notices > li.is-unread")).length === unread && !(await page.$(li(nid("admin_recovery")) + ".is-unread")) && /4/.test(await page.textContent("#notices-unread")) , unread);
    check("notices: the markup in a notice is text", (await page.$$("#notices img, #notices b")).length === 0 && /<b>Pause<\/b> cleared <img src=x/.test(await page.textContent(li(nid("signin_pause_cleared")))) && !(await page.evaluate(() => window.__xss)));
    // opening one marks it read
    const r0 = callsOf("notices_read").length;
    await page.click(li(nid("new_device")) + " .person-open");
    await page.waitForFunction((i) => !document.querySelector('#notices > li[data-id="' + i + '"]').classList.contains("is-unread"), nid("new_device"));
    const rc = callsOf("notices_read").slice(-1)[0];
    check("notices: opening a row marks that one read, by its id", callsOf("notices_read").length === r0 + 1 && JSON.stringify(rc.ids) === JSON.stringify([nid("new_device")]) && mock.notices.find((n) => n.kind === "new_device").read && mock.notices.filter((n) => !n.read).length === unread - 1);
    await page.click(li(nid("new_device")) + " .person-open"); await page.waitForTimeout(120);
    check("notices: opening a read row sends nothing", callsOf("notices_read").length === r0 + 1);
    // filter
    await page.selectOption("#n-kind", "device_forgotten");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 1);
    check("notices: the kind filter asks the service for that kind", callsOf("notices").slice(-1)[0].kind === "device_forgotten" && /Device forgotten/.test(await page.textContent("#notices")));
    check("notices: the filter offers every kind in words", JSON.stringify(await page.$$eval("#n-kind option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["All kinds", "Sign-in paused (one address)", "Sign-in paused (unknown senders)", "Sign-in paused (one device)", "Sign-in paused (one person's new devices)", "New device", "Device forgotten", "Administrator recovery", "Pause cleared", "CRM export", "Discount above 10%"]));
    // a CRM download leaves a notice of its own kind (crm_export_record, wave 3.4): it reads in words, in both languages
    check("notices: a CRM export reads as such, in English and in Russian", await page.evaluate(() => {
      const en = kindLabel("crm_export"); setLang("ru"); const ru = kindLabel("crm_export"); setLang("en");
      return en === "CRM export" && ru === "Выгрузка CRM";
    }));
    // a till sale with a discount above 10% leaves a notice of its own kind (pos_post_sale, wave 4.2a)
    check("notices: a discount above 10% reads as such, in English and in Russian", await page.evaluate(() => {
      const en = kindLabel("discount"); setLang("ru"); const ru = kindLabel("discount"); setLang("en");
      return en === "Discount above 10%" && ru === "Скидка больше 10%";
    }));
    await page.selectOption("#n-kind", "new_device");
    await page.waitForFunction(() => /A new device signed in/.test(document.querySelector("#notices").textContent));
    await page.selectOption("#n-kind", "signin_pause_device");
    await page.waitForSelector("#notices-empty");
    check("notices: a kind with nothing says so", (await page.textContent("#notices-empty")) === "No notices.");
    await page.selectOption("#n-kind", "");
    await page.waitForSelector("#notices");
    // mark all
    const unreadNow = mock.notices.filter((n) => !n.read).length;
    check("notices: Mark all as read is there while some are unread", unreadNow > 0 && await page.isEnabled("#notices-all"));
    const listedUnread = mock.notices.filter((n) => !n.read).map((n) => n.id);
    const nr0 = callsOf("notices_read").length;
    await page.dblclick("#notices-all");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 0);
    await page.waitForTimeout(150);
    check("notices: a double click on Mark these as read sends one request", callsOf("notices_read").length === nr0 + 1);
    const all = callsOf("notices_read").slice(-1)[0];
    check("notices: Mark these as read sends exactly the unread ids that were listed, never a null list, and everything listed is read", Array.isArray(all.ids) && JSON.stringify([...all.ids].sort()) === JSON.stringify(listedUnread.sort()) && mock.notices.every((n) => n.read) && await page.isDisabled("#notices-all") && /Mark these as read/.test(await page.textContent("#notices-all")));
    check("notices: no script errors", errors.length === 0, errors);
    await shot(page, "a05-notices");
    await ctx.close();
  });

  await run("notices failing", async () => {
    mock.reset(); mock.failNext = "notices";
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices-err");
    await page.click("#notices-err button");
    await page.waitForSelector("#notices");
    check("notices: a list that cannot be read says so, and Try again reads it", (await page.$$("#notices > li")).length === 6);
    mock.failNext = "notices_read";
    await page.click('#notices > li.is-unread .person-open');
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 4);
    check("notices: a failed mark says so, and the list read again shows the row unread", mock.notices.filter((n) => !n.read).length === 4);
    await ctx.close();
  });

  await run("fix round 1: notices", async () => {
    mock.reset();
    for (let i = 0; i < 120; i++) mock.notices.push({ id: 1000 + i, created_at: "2031-02-01T06:00:00Z", kind: "new_device", body: "Old notice " + i, ip: null, person: null, read: i % 2 === 0 });
    mock.notices.push({ id: 5000, created_at: "2031-02-02T06:00:00Z", kind: null, body: null, ip: null, person: null, read: true });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await page.waitForSelector("#notices");
    check("notices: 100 rows asked and 100 given → the line and the control appear", (await page.$$("#notices > li")).length === 100 && /^Showing the latest 100\.$/.test(await page.textContent("#notices-more-note")) && !!(await page.$("#notices-older")));
    const unreadAll = mock.notices.filter((n) => !n.read).length;
    const listedIds = await page.$$eval("#notices > li.is-unread", (ls) => ls.map((l) => Number(l.dataset.id)));
    await page.click("#notices-all");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li.is-unread").length === 0);
    const sent = callsOf("notices_read").slice(-1)[0];
    check("notices: Mark these as read sends only the listed unread ids; the unread left stays above zero and is shown", JSON.stringify([...sent.ids].sort()) === JSON.stringify(listedIds.sort()) && sent.ids.length < unreadAll && mock.notices.filter((n) => !n.read).length === unreadAll - listedIds.length && mock.notices.filter((n) => !n.read).length > 0, [sent.ids.length, unreadAll]);
    await page.waitForFunction((n) => new RegExp("Unread: " + n).test(document.querySelector("#notices-unread").textContent), unreadAll - listedIds.length);
    await page.click("#notices-older");
    await page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 127);
    check("notices: Show older asks for 200; with 127 rows there is no line and no control", callsOf("notices").slice(-1)[0].limit === 200 && !(await page.$("#notices-more-note")) && !(await page.$("#notices-older")));
    check("notices: a null body and a null kind show no 'null'", !/null/.test(await page.textContent("#notices")));
    check("notices: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
    for (let i = 0; i < 200; i++) mock.notices.push({ id: 1000 + i, created_at: "2031-02-01T06:00:00Z", kind: "new_device", body: "Old " + i, ip: null, person: null, read: true });
    const o = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await o.page.waitForSelector("#notices");
    await o.page.click("#notices-older");
    await o.page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 200);
    check("notices: at 200 the line says older ones are not shown and there is no control", /^Showing the latest 200\. Older notices are not shown\.$/.test(await o.page.textContent("#notices-more-note")) && !(await o.page.$("#notices-older")));
    await o.ctx.close();
    mock.reset();
    const s6 = await setup(browser, { width: 1280, height: 800 }, { keep: true, hash: "#/notices" });
    await s6.page.waitForSelector("#notices");
    check("notices: 6 rows → no line and no control", !(await s6.page.$("#notices-more-note")) && !(await s6.page.$("#notices-older")));
    await s6.ctx.close();
  });
};
