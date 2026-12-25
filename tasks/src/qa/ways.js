// The Task tracker's checks: the links to other tools and the way back. (node qa/test.js ways)
const { PAGE_URL, no, cfInfo, check, setup, edit } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------- links from a task to another tool's page (ui/back.js)
  await run("cross-tool", async () => {
    const ROOT = new URL("../", PAGE_URL).href, CAT = ROOT + "catalogue/", CRM = ROOT + "crm/";
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    // the other tools are a blank page under the same made-up address (the tab's sessionStorage is shared with it)
    for (const u of [CAT, CRM]) await page.route(u + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" }));
    const markNow = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    await page.click(".task:has-text('Send the watch quote') .task-open"); await page.waitForSelector("#t-piece-link");
    const id = await page.evaluate(() => S.panel.id);
    const len = await page.evaluate(() => history.length);
    const to = await page.$eval("#t-piece-link", (a) => a.href);
    await page.click("#t-piece-link"); await page.waitForURL(to);
    const mark = await markNow();
    check("cross-tool: Open in the Catalogue leaves in the same tab and writes the mark (a task)", to === CAT + "#/list?q=ZZ-REF-9" && !!mark && mark.from === "tasks" && mark.thing === "task" && mark.to === to && mark.len === len + 1, JSON.stringify(mark));
    // Back: the task opens again
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.panel && S.panel.form);
    await page.waitForSelector("#task-read");
    check("cross-tool: Back from the Catalogue opens the same task again", (await page.evaluate(() => S.panel.id)) === id && (await page.textContent("#task-name")) === "Send the watch quote", await page.evaluate(() => S.panel && S.panel.id));
    // the same link again: the step ahead is replaced, the history is no longer, and the mark still fits what the other page will see
    await page.click("#t-piece-link"); await page.waitForURL(to);
    const mark2 = await markNow();
    const there = await page.evaluate(() => [history.length, document.referrer]);
    check("cross-tool: the same link a second time: the mark fits the page it opens (history no longer than it says, the page left named)", !!mark2 && mark2.to === to && there[0] === len + 1 && there[0] <= mark2.len
      && typeof mark2.ref === "string" && (!there[1] || there[1] === mark2.ref.split("#")[0]), JSON.stringify([mark2, there]));
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.panel && S.panel.form);
    await page.waitForSelector("#task-read");
    // what was put aside is used once; a refresh opens the task its address names, and once it is closed none
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.panel && S.panel.form);
    check("cross-tool: a refresh opens the task of the address, nothing is left aside", (await page.evaluate(() => S.panel.id)) === id && (await page.evaluate(() => sessionStorage.getItem("delardi_back_left"))) === null);
    await page.click("#panel-close"); await page.waitForFunction(() => location.hash === "#/my");
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.doc);
    await page.waitForTimeout(200);
    check("cross-tool: a refresh of the list opens no task by itself", !(await page.$("#task-panel")));
    // typing in the task: the question first
    await page.click(".task:has-text('Send the watch quote') .task-open"); await page.waitForSelector("#t-piece-link");
    await page.evaluate(() => sessionStorage.removeItem("delardi_back"));
    await edit(page); await page.fill("#t-title", "Zz typed over");
    await page.click("#t-piece-link");
    const q = await cfInfo(page);
    check("cross-tool: typing in the task: the link asks the kit's question", q.title === "Leave without saving?", JSON.stringify(q));
    await no(page);
    check("cross-tool: Stay keeps the task and the typing, with no mark", (await page.inputValue("#t-title")) === "Zz typed over" && (await markNow()) === null);
    check("cross-tool: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};
