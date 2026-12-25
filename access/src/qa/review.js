// What the review of the whole found: words that stay, a name that is not lost, "these" notices, where the keyboard goes on. (Run by qa/test.js.)
const { mock, check, setup, yes, person, openCard, callsOf, stayText, cell, go } = require("./lib");

const D = { width: 1280, height: 800 }, wait = (p, n) => p.waitForTimeout(n);
const at = (page) => page.evaluate(() => { const a = document.activeElement, r = a.closest("[data-right], [data-id]"); return (a.id || a.className || a.localName) + (r ? "|" + (r.dataset.right || r.dataset.id) : ""); });

module.exports = async (run, browser) => {
  await run("what was refused stays said", async () => {
    const { page, ctx, errors } = await setup(browser, D, { hash: "#/rights" });
    const stock = await cell(page, "Zz Rita Rep", "can_view_stock"), n = () => page.$$eval("#toast-stay > div", (l) => l.length);
    mock.failNext = "set_right"; await page.click(stock); await page.waitForSelector("#toast-stay"); await wait(page, 4600);
    check("a refused right: still said after four seconds", /Something went wrong/.test(await stayText(page)));
    mock.failNext = "set_right"; await page.click(stock); await wait(page, 200);
    check("the same again: one line", (await n()) === 1);
    mock.failNext = "set_right"; await page.click(await cell(page, "Zz Rita Rep", "can_view_catalogue")); await wait(page, 200);
    check("another right: a line of its own, with its name", (await n()) === 2);
    await page.click('.cell[data-right="can_view_catalogue"]'); await wait(page, 300);
    check("it went through now: its line goes, the other stays", (await n()) === 1 && /See stock/.test(await stayText(page)) && person("Zz Rita Rep").rights.can_view_catalogue !== undefined);
    mock.failNext = "set_right"; await page.click(stock); await page.waitForSelector("#toast-stay"); await page.focus("#toast-stay button"); await page.keyboard.press("Enter");
    check("closed by hand: gone, and the keyboard is on the page", !(await page.$("#toast-stay")) && !["body", "main"].includes(await at(page)), await at(page));
    mock.failNext = "set_right"; await page.click(stock); await page.waitForSelector("#toast-stay"); await page.evaluate(() => lockDown());
    check("a lock takes it", !(await page.$("#toast-stay")));
    check("what was refused: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("messages on a phone", async () => {
    const { page, ctx } = await setup(browser, { width: 390, height: 844 }, { hash: "#/rights", touch: true });
    await cell(page, "Zz Rita Rep", "can_view_stock"); mock.failNext = "set_right"; await page.click('.cell[data-right="can_view_stock"]'); await page.waitForSelector("#toast-stay");
    const b = await page.$eval("#toast-stay", (n) => { const r = n.getBoundingClientRect(), x = n.querySelector("button").getBoundingClientRect(); return { left: r.left, right: innerWidth - r.right, x: Math.min(x.width, x.height) }; });
    check("a message on a phone uses the width, its × is 44 px", b.left <= 60 && b.right <= 60 && b.left >= 15 && b.x >= 44, b);
    await ctx.close();
  });
  await run("still saving", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, "Zz Nina New"); mock.delay.save_person = 5000; await page.fill("#p-role", "Zz Slow"); await page.click("#panel-save"); await wait(page, 50);
    await page.click("#tab-devices"); await wait(page, 4500);
    check("a way out that waits says so for as long as it waits", (await page.textContent("#toast.show").catch(() => "")) === "Still saving…");
    await page.waitForSelector("#devices"); check("and no longer", (await page.textContent("#toast")) !== "Still saving…" || !(await page.$("#toast.show")));
    await ctx.close();
  });
  await run("a device's name that is not saved", async () => {
    const { page, ctx, errors } = await setup(browser, D, { hash: "#/devices" }), row = (id) => `#devices tr[data-id="${id}"]`;
    await page.waitForSelector("#devices");
    const name = async (id, v) => { await page.click(row(id) + " .dev-edit"); await page.fill("#dev-input", v); await page.keyboard.press("Enter"); };
    mock.failNext = "device_rename"; await name(12, "Zz Desk"); await page.waitForSelector("#dev-err"); await wait(page, 200);
    check("refused: the field is open with what was typed, the reason under it, the keyboard in it", (await page.inputValue("#dev-input")) === "Zz Desk" && /Something went wrong/.test(await page.textContent("#dev-err")) && (await at(page)) === "dev-input|12", await at(page));
    await page.keyboard.press("Enter"); await page.waitForFunction(() => /Zz Desk/.test(document.querySelector('#devices tr[data-id="12"] .dev-name')?.textContent));
    check("saved at the second try, the reason is gone", mock.devices.find((d) => d.id === 12).name === "Zz Desk" && !(await page.$("#dev-err")));
    mock.failNext = "device_rename"; await name(12, "Zz Other"); await page.waitForSelector("#dev-err"); await page.keyboard.press("Escape");
    check("Cancel: the name on file", (await page.textContent(row(12) + " .dev-name")) === "Zz Desk" && !(await page.$("#dev-err")));
    mock.lost.device_rename = mock.lost.devices = "drop"; await name(12, "Zz Third"); await page.waitForSelector(row(12) + " .again");
    const said = await page.textContent(row(12));
    check("not known: whose row it is and what it was to be named", /Zz Desk → Zz Third/.test(said) && /It is not known whether this was saved/.test(said) && /again/.test(await at(page)), [said, await at(page)]);
    await page.click(row(12) + " .again"); await page.waitForFunction(() => /Zz Third/.test(document.querySelector('#devices tr[data-id="12"] .dev-name')?.textContent));
    check("Check again: it was saved, the keyboard goes on at Edit", /dev-edit\|12/.test(await at(page)), await at(page));
    await page.click(row(12) + " .dev-forget"); await yes(page); await page.waitForSelector(row(12), { state: "detached" });
    check("forgotten: the keyboard goes on at the next one", /dev-edit\|13/.test(await at(page)), await at(page));
    // another row was opened meanwhile: the keyboard stays there
    mock.delay.device_rename = 500; mock.failNext = "device_rename"; await name(13, "Zz For Thirteen"); await page.click(row(11) + " .dev-edit"); await wait(page, 900);
    const eleven = mock.devices.find((d) => d.id === 11).name;
    check("another row opened before the refusal, nothing typed there yet: it stays open, the name that was not saved is said", (await at(page)) === "dev-input|11" && /Back office.*Zz For Thirteen/.test(await stayText(page)), [await at(page), await stayText(page)]);
    await page.keyboard.press("Escape"); mock.delay.device_rename = 0;
    check("and nobody else got that name", mock.devices.find((d) => d.id === 11).name === eleven && !(await page.$("#dev-input")));
    // gone from the list meanwhile
    mock.devices.splice(mock.devices.findIndex((d) => d.id === 13), 1); await name(13, "Zz Late"); await page.waitForSelector(row(13), { state: "detached" }); await wait(page, 100);
    check("the row itself is gone: the reason is said all the same", /#13/.test(await stayText(page)) && /not on the list/.test(await stayText(page)) && await page.evaluate(() => S.devices.editing === null), await stayText(page));
    check("a device's name: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("these notices", async () => {
    const { page, ctx } = await setup(browser, D, { hash: "#/notices" });
    await page.waitForSelector("#notices"); const unread = () => mock.notices.filter((n) => !n.read).length, was = unread();
    mock.delay.notices = 900; await page.selectOption("#n-kind", "new_device"); await wait(page, 100);
    check("another kind is chosen and not there yet: nothing can be marked", await page.isDisabled("#notices-all"));
    await page.evaluate(() => markListed()); await wait(page, 100); check("nor by a press that was on its way", unread() === was && callsOf("notices_read").length === 0);
    await page.waitForFunction(() => !document.querySelector(".is-old")); mock.delay.notices = 0;
    check("the number is that of all kinds, and says so", (await page.textContent("#notices-unread")) === "Unread, all kinds: " + was);
    await page.click("#notices-all"); await wait(page, 300);
    check("only that kind was marked", mock.notices.filter((n) => n.kind === "new_device").every((n) => n.read) && mock.notices.some((n) => !n.read && n.kind !== "new_device"));
    await ctx.close();
  });
  await run("where the keyboard goes on", async () => {
    const { page, ctx } = await setup(browser, D, { hash: "#/rights" });
    const cost = await cell(page, "Zz Rita Rep", "can_view_cost"); await page.focus(cost); await page.keyboard.press("Enter"); await yes(page); await wait(page, 400);
    check("a right that asks first: at that right again", /\|can_view_cost$/.test(await at(page)) && person("Zz Rita Rep").rights.can_view_cost, await at(page));
    await ctx.close();
    // far down a long list
    mock.reset(); const pat = person("Zz Nina New");
    for (let i = 0; i < 30; i++) mock.people.push({ ...pat, person_id: "00000000-0000-4000-8000-0000000009" + String(10 + i), name: "Zz Row " + i, rights: { ...pat.rights } });
    const far = await setup(browser, D, { keep: true, hash: "#/people/" + mock.people[mock.people.length - 1].person_id });
    await far.page.waitForSelector("#person-panel"); await far.page.evaluate(() => window.scrollTo(0, 0)); await far.page.focus("#panel-title"); await far.page.keyboard.press("Escape"); await wait(far.page, 100);
    const seen = await far.page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return document.activeElement.matches(".person-open") && r.top > 100 && r.bottom <= innerHeight; });
    check("Escape on a card far down the list: on its row, in sight", seen, await at(far.page));
    await far.ctx.close();
  });
  await run("the day on paper", async () => {
    const { page, ctx } = await setup(browser, D, { hash: "#/devices" }); await page.waitForSelector("#devices");
    const shown = () => page.$eval(".as-of-day", (n) => (n.getClientRects().length ? n.textContent : ""));
    check("on the screen the time alone", (await shown()) === ""); await page.emulateMedia({ media: "print" });
    check("on paper the day with it", /^\d{1,2} \w{3} \d{4}$/.test(await shown()), await shown());
    await go(page, "#/rights"); await ctx.close();
  });
};
