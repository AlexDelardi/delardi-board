// The history of changes: under Rights and in the card (history.js of the page). (Run by qa/test.js.)
const { mock, yes, check, setup, callsOf, toastText, go, person, choose, cell } = require("./lib");
const { rich } = require("./states_rights");

const lines = (page, sel = "#history") => page.$$eval(sel + " .h-line", (ls) => ls.map((l) => ({ id: Number(l.dataset.id), who: l.querySelector(".h-who").textContent, whom: l.querySelector(".h-person") ? l.querySelector(".h-person").textContent : null, what: l.querySelector(".h-what").textContent, when: l.querySelector(".h-when").textContent })));
const count = (page) => page.textContent("#history-n");
const inOrder = (ls) => ls.every((l, i) => !i || l.id < ls[i - 1].id);
const still = (page) => page.waitForFunction(() => !S.snap.busy && !Object.values(S.snap.hist || {}).some((x) => x.busy));
const of = (name) => mock.history.filter((h) => h.person === name);

module.exports = async (run, browser) => {
  await run("history, everybody", async () => {
    mock.reset(); rich(mock);
    const all = mock.history.length;
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/rights", keep: true });
    let ls = await lines(page);
    check("history: who, whom, what, when, in this order, under their names", (await page.$$eval("#rights-history .h-head span", (ns) => ns.map((n) => n.textContent).join())) === "Who,Whom,What,When"
      && await page.$eval("#history .h-line", (l) => [".h-who", ".h-person", ".h-what", ".h-when"].map((s) => l.querySelector(s).getBoundingClientRect().left).every((x, i, a) => !i || x > a[i - 1])));
    check("history: the latest 200 lines and how many there are in all", ls.length === 200 && inOrder(ls) && (await count(page)) === `The latest 200 of ${all} changes.` && callsOf("history").length === 0, await count(page));
    check("history: in words: rights, a right that is gone, roles, Sells, on and off, passcodes", ["Void a sale: on", "See cost and margin: off", "a right that is no longer used (refund sales): off", "Sells: on", "switched off", "new passcode", "passcode looked up", "added"].every((w) => ls.some((l) => l.what === w)) && ls.some((l) => /^Role: empty → Zz /.test(l.what)) && !ls.some((l) => /can_|passcode_view/.test(l.what)), [...new Set(ls.map((l) => l.what))]);
    check("history: names in full, date and time", ls.some((l) => l.who === "Zz Александра-Екатерина Константинопольская-Преображенская") && ls.every((l) => /^\d{1,2} \w{3} 2031, \d\d:\d\d$/.test(l.when)));
    await page.click("#history-older"); await page.waitForFunction(() => document.querySelectorAll("#history .h-line").length === 300);
    ls = await lines(page);
    check("history: Show older brings the next hundred, each line once", callsOf("history").length === 1 && callsOf("history")[0].before === mock.history[199].log_id && !callsOf("history")[0].person_id && inOrder(ls) && (await count(page)) === `The latest 300 of ${all} changes.`, callsOf("history"));
    // a change meanwhile stands on top, what was asked for stays
    const c = await cell(page, "Zz Nina New", "can_view_crm"); await page.click(c); await page.waitForSelector(c + '[aria-pressed="true"]'); await still(page);
    await page.click("#history-all");
    ls = await lines(page);
    check("history: a new change stands on top and the older lines stay, none missing, none twice", ls[0].what === "See clients: on" && ls[0].whom === "Zz Nina New" && ls.length === 301 && ls.map((l) => l.id).join() === mock.history.slice(0, 301).map((h) => h.log_id).join() && (await count(page)) === `The latest 301 of ${all + 1} changes.`, [ls.length, await count(page)]);
    // no answer: said, the lines stay, and it can be tried again
    mock.lost.history = "drop"; await page.click("#history-older"); await page.waitForSelector("#history-err");
    check("history: older lines that do not come: said, what stands there stays, Try again", (await lines(page)).length === 301 && (await page.textContent("#history-older")) === "Try again");
    await page.click("#history-older"); await page.waitForFunction(() => document.querySelectorAll("#history .h-line").length > 301); await still(page);
    while (await page.$("#history-older")) { await page.click("#history-older"); await still(page); }
    check("history: the button goes with the last line", (await lines(page)).length === all + 1 && (await count(page)) === `${all + 1} changes`, await count(page));
    // so many changes meanwhile that lines would be missing between the snapshot and the older ones: those are let go
    const top = mock.history[0].log_id;
    for (let i = 1; i <= 230; i++) mock.history.unshift({ ...mock.history[0], log_id: top + i, at: new Date(Date.now() + i * 1000).toISOString() });
    await page.click("#refresh"); await still(page);
    ls = await lines(page);
    check("history: never a gap: after 230 changes by somebody else it starts again from the latest 200", ls.length === 200 && ls.map((l) => l.id).join() === mock.history.slice(0, 200).map((h) => h.log_id).join() && !!(await page.$("#history-older")), ls.length);
    check("history: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("history, one person", async () => {
    mock.reset(); rich(mock);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/rights", keep: true }), rita = of("Zz Rita Rep").length;
    await choose(page, "Zz Rita Rep"); await page.waitForSelector("#rights-host"); await still(page);
    let ls = await lines(page);
    check("history of one: theirs first, with the count of all of theirs", ls.length === 100 && ls.every((l) => l.whom === "Zz Rita Rep") && (await count(page)) === `The latest 100 of ${rita} changes.` && callsOf("history").length === 1 && callsOf("history")[0].person_id === person("Zz Rita Rep").person_id, [ls.length, await count(page)]);
    await page.click("#history-older"); await still(page);
    check("history of one: Show older to the end", (await lines(page)).length === rita && (await count(page)) === rita + " changes" && !(await page.$("#history-older")), await count(page));
    const c = await cell(page, "Zz Rita Rep", "can_view_stock"); await page.click(c); await page.waitForSelector(c + '[aria-pressed="true"]'); await still(page);
    ls = await lines(page);
    check("history of one: a change is on top and counted", ls[0].what === "See stock: on" && ls.length === rita + 1 && (await count(page)) === (rita + 1) + " changes", await count(page));
    await page.click("#history-all"); await page.waitForTimeout(40);
    check("history of one: the switch to Everybody", (await page.getAttribute("#history-all", "aria-pressed")) === "true" && new Set((await lines(page)).map((l) => l.whom)).size > 1);
    await choose(page, "Zz Lena Lead"); await page.waitForFunction(() => /Lena/.test(document.querySelector("#history-title").textContent)); await still(page);
    check("history of one: with another person theirs come first again", (await page.getAttribute("#history-one", "aria-pressed")) === "true" && (await lines(page)).every((l) => l.whom === "Zz Lena Lead"));
    mock.lost.history = "drop"; await choose(page, "Zz Nina New"); await page.waitForSelector("#history-err");
    check("history of one: the count is not claimed while it is not known", (await count(page)) === "" && callsOf("history").length === 4, [await count(page), callsOf("history").length]);
    await page.click("#history-older"); await still(page);
    check("history of one: Try again brings it", !(await page.$("#history-err")) && (await count(page)) !== "");
    await page.evaluate(() => lockDown());
    check("history: a lock leaves nothing of it behind", await page.evaluate(() => !S.snap.hist && !document.querySelector(".h-line, .h-table")));
    check("history of one: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("history, the service from before", async () => {
    mock.reset(); rich(mock); mock.old = true;
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { hash: "#/rights", keep: true, touch: true });
    check("old service: the latest 200 as before, no total claimed, no Show older", (await lines(page)).length === 200 && (await count(page)) === "The latest 200 changes." && !(await page.$("#history-older")));
    await choose(page, "Zz Rita Rep"); await page.waitForSelector("#rights-host"); await page.waitForTimeout(100);
    const ls = await lines(page);
    check("old service: one person's lines out of those, said so, and nothing is asked that it does not know", ls.length > 0 && ls.every((l) => l.whom === "Zz Rita Rep") && (await count(page)) === "Those among the latest 200 changes." && !(await page.$("#history-older")) && callsOf("history").length === 0, await count(page));
    const c = await cell(page, "Zz Rita Rep", "can_view_stock"); await page.click(c); await page.waitForSelector(c + '[aria-pressed="true"]');
    check("old service: a right is switched as before", person("Zz Rita Rep").rights.can_view_stock && /See stock is on/.test(await toastText(page)));
    check("old service: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // historyBox(personId), the part for the card: put into a frame of the page here, whatever the card does with it
  await run("history, the box for the card", async () => {
    mock.reset(); rich(mock);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/devices", keep: true }), rita = person("Zz Rita Rep").person_id, n = of("Zz Rita Rep").length;
    await page.waitForFunction(() => !!document.querySelector("main .screen"));
    const put1 = (id) => page.evaluate((id) => { document.querySelectorAll(".zz-test").forEach((x) => x.remove()); const b = historyBox(id); if (b) { const f = document.createElement("div"); f.className = "frame zz-test"; f.append(b); document.querySelector("main").append(f); } return !!b; }, id);
    await put1(rita);
    let ls = await lines(page, ".h-one");
    check("the card's box: the ten newest of this person, without the name", ls.length === 10 && ls.every((l) => l.whom === null) && ls.map((l) => l.id).join() === of("Zz Rita Rep").slice(0, 10).map((h) => h.log_id).join() && !(await page.$("#card-history-older")) && callsOf("history").length === 0);
    await page.click("#card-history-all"); await still(page);
    check("the card's box: Show all loads more, and says how many there are", (await lines(page, ".h-one")).length === 100 && new RegExp(`The latest 100 of ${n} changes\\.`).test(await page.textContent(".h-one")) && callsOf("history").length === 1);
    await page.click("#card-history-older"); await still(page);
    check("the card's box: to the last one", (await lines(page, ".h-one")).length === n && !(await page.$(".h-one .h-older")), (await lines(page, ".h-one")).length);
    check("the card's box: nothing for somebody nobody has", (await put1("00000000-0000-4000-8000-999999999999")) === false);
    check("the card's box: no script errors", errors.length === 0, errors);
    await ctx.close();
    mock.reset();
    const few = await setup(browser, { width: 390, height: 844 }, { hash: "#/rights", keep: true });
    check("the card's box: few lines, no button; none at all, no box", await few.page.evaluate(([a, b]) => { const x = historyBox(a); return !!x && x.querySelectorAll(".h-line").length === 1 && !x.querySelector("button") && historyBox(b) === null; }, [person("Zz Rita Rep").person_id, person("Zz Peter Peek").person_id]));
    await few.ctx.close();
  });
};
