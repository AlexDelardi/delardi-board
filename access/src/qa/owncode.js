// A new passcode is seen by the person who issued it. One's own ends the session it was asked in: whatever the page asks after that is
// refused, and a refusal locks the page. Nothing of that may take the box away before it was noted. (Run by qa/test.js.)
const { mock, check, setup, yes, no, person, openCard, callsOf, gates, go, cfInfo, toastText, stayText, CF, loaded } = require("./lib");

const D = { width: 1280, height: 800 }, BOSS = "Zz Tessa Boss";
const wait = (p, n) => p.waitForTimeout(n), has = (p, s) => p.$(s).then((x) => !!x);
const issue = async (page) => { await page.click("#pass-new"); await yes(page); };
const away = (page) => page.evaluate(() => { for (const v of ["hidden", "visible"]) { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); } });
// the box stands there with a code for as long as one looks, and its button hands over to the sign-in
async function stays(page, name) {
  await page.waitForSelector("#code-dialog", { timeout: 5000 }).catch(() => {});
  await wait(page, 600);
  const code = await page.$eval("#code-out", (n) => n.textContent).catch(() => "");
  check("own passcode, " + name + ": the box is there and stays", /^[a-z]+\d{4}$/.test(code) && code === mock.codes[person(BOSS).person_id] && !(await gates(page)).length, { code, gates: await gates(page), last: mock.calls.slice(-3).map((c) => c.action) });
  if (!code) return;
  await page.click("#code-ok"); await wait(page, 100);
  check("own passcode, " + name + ": noted, then the sign-in", (await gates(page)).join() === "access" && !(await has(page, "#code-dialog")));
}

module.exports = async (run, browser) => {
  /* while the box is on show */
  for (const [name, view] of [["computer", D], ["phone", { width: 390, height: 800 }]]) await run("own passcode, Back (" + name + ")", async () => {
    const { page, ctx, errors } = await setup(browser, view);
    await openCard(page, "Zz Gone Gary"); await wait(page, 150); await openCard(page, BOSS);
    await issue(page); await page.waitForSelector("#code-dialog"); await wait(page, 200);
    await page.evaluate(() => history.back());
    await stays(page, "Back to somebody switched off (" + name + ")");
    check("own passcode, Back (" + name + "): no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("own passcode, Back to a screen not read yet", async () => {
    const { page, ctx } = await setup(browser, D, { hash: "#/devices" });
    await wait(page, 150); await go(page, "#/people"); await page.reload(); await loaded(page);
    await openCard(page, BOSS); await issue(page); await page.waitForSelector("#code-dialog"); await wait(page, 200);
    await page.evaluate(() => history.go(-2));
    await stays(page, "Back to Devices");
    await ctx.close();
  });
  /* while its answer is on the way */
  for (const [name, meanwhile] of [["a tab pressed", (p) => p.click("#tab-devices")], ["Refresh pressed", (p) => p.click("#refresh")], ["the window left and come back to", away],
    ["another address typed", (p) => go(p, "#/rights/" + person("Zz Rita Rep").person_id)]]) await run("own passcode, " + name, async () => {
    const { page, ctx, errors } = await setup(browser, D);
    await openCard(page, BOSS); mock.delay.new_passcode = 1300;
    await issue(page); await wait(page, 100); await meanwhile(page);
    await stays(page, name + " meanwhile");
    check("own passcode, " + name + ": nothing was sent after it", mock.calls[mock.calls.length - 1].action === "new_passcode", mock.calls.slice(-3).map((c) => c.action));
    check("own passcode, " + name + ": no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("own passcode, a reading asked before it", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, BOSS); await page.click("#pass-new"); await page.waitForSelector(CF + " [data-kit-ok]"); await wait(page, 350);
    await page.evaluate(() => { load("snap"); }); await page.click(CF + " [data-kit-ok]");
    await stays(page, "a reading on its way");
    await ctx.close();
  });
  await run("own passcode, one's own role still being saved", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, BOSS); mock.delay.save_person = 900;
    await page.fill("#p-role", "Zz Director"); await page.click("#panel-save"); await issue(page);
    await stays(page, "after a slow save");
    check("own passcode, after a slow save: the save is on file too", person(BOSS).role === "Zz Director");
    await ctx.close();
  });
  await run("own passcode refused", async () => {
    const { page, ctx, errors } = await setup(browser, D);
    await openCard(page, BOSS); mock.keyReady = false; mock.delay.new_passcode = 500;
    await issue(page); await wait(page, 100); await page.click("#refresh"); await wait(page, 900);
    check("own passcode refused: said, the session stands, the reading that waited has come", !!(await stayText(page)) && !(await gates(page)).length && (await page.textContent("#refresh")) === "Refresh" && !(await has(page, "#code-dialog")), [await stayText(page), await page.textContent("#refresh")]);
    check("own passcode refused: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  /* the ways out */
  await run("own passcode, Lock pressed meanwhile", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, BOSS); mock.delay.new_passcode = 2600;
    await issue(page); await wait(page, 100); await page.click('header.kit-head [data-part="lock"]');
    await wait(page, 200); check("own passcode, Lock: it says what it waits for", /passcode/i.test(await toastText(page)), await toastText(page));
    await stays(page, "Lock pressed (it waits for the box)");
    await ctx.close();
  });
  for (const who of [BOSS, "Zz Peter Peek"]) await run("a way out waits for the passcode of " + who, async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, who); mock.delay.new_passcode = 600;
    await issue(page); await wait(page, 50);
    const left = await page.evaluate(async () => { const warn = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(warn); return { warned: warn.defaultPrevented, went: await kitLeave("../tasks/") }; });
    check("another tool while a passcode of " + who + " is on its way: it waits, and stays with the box", left.went === false && await has(page, "#code-dialog"), left);
    check("closing the browser's tab then: warned", left.warned);
    if (who === BOSS) check("and while one's own is on show", await page.evaluate(() => { const warn = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(warn); return warn.defaultPrevented; }));
    await ctx.close();
  });
  await run("Add, then another tool", async () => {
    const { page, ctx } = await setup(browser, D);
    await page.click("#add-person"); await page.fill("#p-name", "Zz Omar Fresh"); mock.delay.save_person = 500; await page.click("#panel-save"); await wait(page, 50);
    const went = await page.evaluate(() => kitLeave("../tasks/"));
    check("Add, then another tool: it stays with the passcode of the new person", went === false && await has(page, "#code-dialog"), went);
    await page.click("#code-ok");
    check("closed, the way out is free", await page.evaluate(() => kitLeave("../tasks/")) === true);
    await ctx.close();
  });
  /* somebody else's, and the answer is lost: the card says how it stands */
  for (const [name, who, how, say] of [["another administrator", "Zz Peter Peek", "drop", /nobody has seen it\. Issue a new one/], ["a seller", "Zz Rita Rep", "garble", /nobody has seen it\. You can look it up here/]]) await run("lost answer, " + name, async () => {
    const { page, ctx, errors } = await setup(browser, D);
    if (who === "Zz Peter Peek") { person(who).rights.can_manage_access = true; await page.reload(); await loaded(page); }
    await openCard(page, who); mock.lost.new_passcode = how; await issue(page); await page.waitForSelector("#pass-unseen");
    check("lost answer, " + name + ": it was issued, and the card says that nobody has seen it", say.test(await page.textContent("#pass-unseen")), await page.textContent("#pass-unseen"));
    await wait(page, 4400); check("lost answer, " + name + ": it still says so later", await has(page, "#pass-unseen"));
    if (who === "Zz Rita Rep") { await page.click("#pass-show"); await page.waitForSelector("#pass-out"); check("looked up: the line goes", !(await has(page, "#pass-unseen"))); }
    else { await issue(page); await page.waitForSelector("#code-dialog"); await page.click("#code-ok"); check("a new one issued: the line goes", !(await has(page, "#pass-unseen"))); }
    check("lost answer, " + name + ": no script errors", errors.length === 0, errors);
    await ctx.close();
  });
  await run("lost on the way there", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, "Zz Rita Rep"); const was = mock.codes[person("Zz Rita Rep").person_id];
    mock.failNext = "new_passcode"; await issue(page); await wait(page, 500);
    check("a server error, nothing issued: said, the old passcode stands", /It was not saved\. Try again\./.test(await stayText(page)) && mock.codes[person("Zz Rita Rep").person_id] === was && !(await has(page, "#pass-unseen")), await stayText(page));
    await ctx.close();
  });
  /* switching off with something in the form */
  await run("switch off with something typed", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, "Zz Nina New"); await page.fill("#p-role", "Zz Typed Role"); await page.click("#panel-switch");
    check("switch off with something typed: the question says that it goes", /What you typed in the card is not saved/.test((await cfInfo(page)).text), (await cfInfo(page)).text);
    await no(page); check("Cancel: it is still there", (await page.inputValue("#p-role")) === "Zz Typed Role");
    await page.click("#panel-cancel"); await page.click("#panel-switch");
    check("nothing typed: nothing of it is said", !/typed/.test((await cfInfo(page)).text)); await no(page);
    await ctx.close();
  });
  await run("switch off while the form is being saved", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, "Zz Nina New"); mock.delay.tasks_of = 400; mock.delay.save_person = 1500;
    await page.click("#panel-switch"); await page.fill("#p-role", "Zz Typed"); await page.click("#panel-save");
    await yes(page); await wait(page, 1900);
    check("switch off confirmed while a save runs: it is done after it", callsOf("switch_off").length === 1 && person("Zz Nina New").active === false && person("Zz Nina New").role === "Zz Typed", [callsOf("switch_off").length, person("Zz Nina New").role]);
    await ctx.close();
  });
  await run("switch off while the save is not known", async () => {
    const { page, ctx } = await setup(browser, D);
    await openCard(page, "Zz Nina New"); mock.delay.tasks_of = 400; mock.delay.save_person = 700; mock.lost.save_person = mock.lost.snapshot = "drop";
    await page.click("#panel-switch"); await page.fill("#p-role", "Zz Typed"); await page.click("#panel-save");
    await yes(page); await wait(page, 1200);
    check("switch off confirmed, the save before it not known: said, nobody is switched off", callsOf("switch_off").length === 0 && /Nothing was switched/.test(await stayText(page)), [callsOf("switch_off").length, await stayText(page)]);
    await ctx.close();
  });
};
