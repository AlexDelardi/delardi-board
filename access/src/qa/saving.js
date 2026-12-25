// The saving rule (saving.js of the page): an answer that is lost, late or cannot be read, for every change; what is held while a
// save runs; the ways out. (Run by qa/test.js.)
const { mock, yes, check, setup, callsOf, toastText, go, person, choose, openCard, cell } = require("./lib");

const toastHas = (page, re) => page.waitForFunction((s) => [...document.querySelectorAll("#toast, #toast-stay p")].some((n) => new RegExp(s).test(n.textContent)), re.source);
const drop = (...actions) => actions.forEach((a) => { mock.lost[a] = "drop"; });
const settled = (page) => page.waitForFunction(() => !saveNow && !Object.keys(S.saves).length);
const onScreen = (page, sel) => page.$eval(sel, (n) => ({ pressed: n.getAttribute("aria-pressed"), text: n.textContent }));

module.exports = async (run, browser) => {
  await run("a right, the answer lost", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/rights/" });
    const box = await cell(page, "Zz Rita Rep", "can_view_stock");
    // the change was made, the answer never came, or cannot be read
    let on = false;
    for (const how of ["drop", "garble", "504"]) {
      on = !on; mock.lost.set_right = how;
      const n = callsOf("set_right").length;
      await page.click(box); await toastHas(page, /^It was saved\./); await settled(page);
      check(`lost answer (${how}): the page reads again and shows what is on file`, person("Zz Rita Rep").rights.can_view_stock === on && (await onScreen(page, box)).pressed === String(on) && callsOf("set_right").length === n + 1, await onScreen(page, box));
    }
    // the service broke before the change: it was not saved
    mock.failNext = "set_right";
    await page.click(box); await toastHas(page, /It was not saved\. Try again\.$/); await settled(page);
    check("not saved: said, and the right stands as it is on file", person("Zz Rita Rep").rights.can_view_stock && (await onScreen(page, box)).pressed === "true");
    // neither the answer nor the reading: never shown as on or off
    drop("set_right", "snapshot");
    await page.click(box);
    await page.waitForSelector(box + " .again");
    const u = await onScreen(page, box);
    check("not known: neither On nor Off, with Check again, and it cannot be pressed", u.pressed === null && /Not known/.test(u.text) && !/\b(On|Off)$/.test(u.text) && await page.$eval(box, (n) => n.localName !== "button"), u);
    check("not known: the other rights of the person stand and work", await page.isEnabled(await cell(page, "Zz Rita Rep", "can_view_catalogue")));
    drop("snapshot"); await page.click(box + " .again"); await page.waitForFunction(() => !S.snap.busy);
    check("not known: a second reading that fails leaves it not known", (await onScreen(page, box)).pressed === null);
    await page.click(box + " .again"); await page.waitForSelector(box + "[aria-pressed]");
    check("not known: Check again shows what is on file, and says it", (await onScreen(page, box)).pressed === "false" && !person("Zz Rita Rep").rights.can_view_stock && /^It was saved\./.test(await toastText(page)));
    // it goes away with any later reading, not only by Check again
    drop("set_right", "snapshot"); await page.click(box); await page.waitForSelector(box + " .again");
    await page.click("#refresh"); await page.waitForSelector(box + '[aria-pressed="true"]');
    check("not known: Refresh settles it too", person("Zz Rita Rep").rights.can_view_stock);
    check("lost answers: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("older answers", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/rights/" });
    const a = await cell(page, "Zz Rita Rep", "can_view_stock"), b = await cell(page, "Zz Rita Rep", "can_view_catalogue"), had = person("Zz Rita Rep").rights.can_view_catalogue;
    mock.delay.set_right = 300;
    await page.click(a); await page.click(b); await page.waitForTimeout(120);
    check("two changes: the second is sent when the first is answered, both are held", callsOf("set_right").length === 1 && await page.isDisabled(a) && await page.isDisabled(b));
    await settled(page); await page.waitForTimeout(100); delete mock.delay.set_right;
    check("two changes: both stand at the end", callsOf("set_right").length === 2 && (await onScreen(page, a)).pressed === "true" && (await onScreen(page, b)).pressed === String(!had));
    // a reading that started before the change answers after it, with the right as it was
    await page.waitForFunction(() => !S.snap.busy);
    mock.delay.snapshot = 500;
    await page.click("#refresh"); await page.waitForFunction(() => S.snap.busy); await page.waitForTimeout(80);
    await page.click(a); await toastHas(page, /See stock is off/);
    const seen = await page.evaluate(async (sel) => { const s = new Set(); for (let i = 0; i < 40; i++) { s.add(document.querySelector(sel).getAttribute("aria-pressed")); await new Promise((r) => setTimeout(r, 50)); } return [...s]; }, a);
    check("a reading older than the change never paints over it", seen.join() === "false" && !person("Zz Rita Rep").rights.can_view_stock, seen);
    // the same with a second change waiting behind the first: no reading may slip in between them
    await page.waitForFunction(() => !S.snap.busy); const catWas = person("Zz Rita Rep").rights.can_view_catalogue;
    mock.delay.set_right = 350;
    await page.click("#refresh"); await page.waitForFunction(() => S.snap.busy); await page.waitForTimeout(80);
    await page.click(a); await page.click(b); await toastHas(page, /See stock is on/);
    const two = await page.evaluate(async (sel) => { const s = new Set(); for (let i = 0; i < 30; i++) { s.add(document.querySelector(sel).getAttribute("aria-pressed")); await new Promise((r) => setTimeout(r, 50)); } return [...s]; }, a);
    await settled(page); await page.waitForFunction(() => !S.snap.busy);
    check("nor between two changes that wait for each other", two.join() === "true" && (await onScreen(page, a)).pressed === "true" && (await onScreen(page, b)).pressed === String(!catWas), two);
    await page.click(a); await settled(page); await page.waitForFunction(() => !S.snap.busy);
    delete mock.delay.snapshot;
    // the other way round: a slow save, and Refresh pressed meanwhile: the reading waits for it
    mock.delay.set_right = 300;
    await page.waitForFunction(() => !S.snap.busy);
    await page.click(a); await page.click("#refresh"); await settled(page); await page.waitForFunction(() => !S.snap.busy);
    check("Refresh while a save runs shows the right as saved", (await onScreen(page, a)).pressed === "true");
    check("older answers: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("the card, the answer lost", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const held = () => page.$$eval("#p-role, #p-rep, #p-sells, #panel-save, #panel-switch", (ns) => ns.map((n) => n.disabled));
    await openCard(page, "Zz Nina New");
    mock.delay.save_person = 400;
    await page.fill("#p-role", "Zz one"); await page.click("#panel-save");
    check("while the card is saved its boxes are held", (await held()).length === 5 && (await held()).every(Boolean) && (await page.textContent("#panel-save")) === "Saving…");
    await settled(page); delete mock.delay.save_person;
    check("saved: the boxes are free again, Save waits", (await held()).join() === "false,false,false,true,false" && person("Zz Nina New").role === "Zz one");
    drop("save_person"); await page.fill("#p-role", "Zz two"); await page.click("#panel-save"); await toastHas(page, /^It was saved\.$/); await settled(page);
    check("card: a lost answer is looked up: saved", (await page.inputValue("#p-role")) === "Zz two" && person("Zz Nina New").role === "Zz two" && await page.isDisabled("#panel-save") && await page.isHidden("#panel-err"));
    mock.failNext = "save_person"; await page.fill("#p-role", "Zz three"); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])");
    check("card: not saved: said, what was typed stays, Save can be pressed", /It was not saved\. Try again\./.test(await page.textContent("#panel-err")) && (await page.inputValue("#p-role")) === "Zz three" && await page.isEnabled("#panel-save"));
    drop("save_person", "snapshot"); await page.click("#panel-save"); await page.waitForSelector("#panel-unsure");
    check("card: not known: said, with Check again; the boxes stay held", (await held()).every(Boolean) && /not known whether this was saved/.test(await page.textContent("#panel-unsure")) && !!(await page.$("#person-form #panel-unsure")));
    await page.click("#panel-unsure .again"); await page.waitForSelector("#panel-unsure", { state: "detached" });
    check("card: Check again shows what is on file", (await page.inputValue("#p-role")) === "Zz three" && person("Zz Nina New").role === "Zz three" && (await held()).join() === "false,false,false,true,false");
    // switching off and on, handing over
    drop("switch_off", "snapshot"); await page.click("#panel-switch"); await yes(page); await page.waitForSelector("#panel-unsure");
    check("switch off not known: neither active nor switched off, in the card and in the list", (await page.textContent("#p-state")) === "Not known" && await page.isDisabled("#panel-switch") && /Not known/.test(await page.textContent('.person:has(.person-name:text-is("Zz Nina New"))')));
    await page.click("#panel-unsure .again"); await toastHas(page, /^It was saved\. Zz Nina New is switched off\.$/); await settled(page);
    check("switch off: found on file", !person("Zz Nina New").active && !!(await page.$('#people-off .person:has(.person-name:text-is("Zz Nina New"))')));
    await openCard(page, "Zz Nina New"); drop("save_person"); await page.click("#panel-switch"); await yes(page); await toastHas(page, /^It was saved\. Zz Nina New is switched on\.$/); await settled(page);
    check("switch on: a lost answer is looked up", person("Zz Nina New").active && !!(await page.$('#people-on .person:has(.person-name:text-is("Zz Nina New"))')));
    await openCard(page, "Zz Nina New"); mock.failNext = "switch_off"; await page.click("#panel-switch"); await yes(page); await toastHas(page, /It was not saved\. Try again\.$/); await settled(page);
    check("switch off that did not happen: said, she stays active and the button is back", person("Zz Nina New").active && (await page.textContent("#p-state")) === "Active" && await page.isEnabled("#panel-switch"));
    check("card: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("Add, the answer lost", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const fill = async (n) => { await page.click("#add-person"); await page.waitForSelector("#p-name"); await page.fill("#p-name", n); await page.click("#panel-save"); };
    drop("save_person"); await fill("Zz Omar Fresh");
    await page.waitForSelector("#pass-unseen"); await settled(page);
    const id = person("Zz Omar Fresh").person_id, code = mock.codes[id];
    check("lost Add: the person was added once, their card opens", callsOf("save_person").length === 1 && (await page.textContent("#panel-title")) === "Zz Omar Fresh" && (await page.evaluate(() => location.hash)) === "#/people/" + id && !!(await page.$("#people-on .person.is-chosen")));
    check("lost Add: it says that nobody has seen the passcode and that a new one is needed", /nobody has seen the passcode\. Issue a new one\./.test(await page.textContent("#pass-unseen")) && /nobody has seen the passcode/.test(await toastText(page)) && !(await page.$("#code-dialog")));
    check("lost Add: the passcode is nowhere on the page", !!code && !(await page.content()).includes(code) && !(await page.evaluate((c) => JSON.stringify([S.snap, S.panel, S.saves, S.unseen]).includes(c), code)));
    await openCard(page, "Zz Rita Rep"); await openCard(page, "Zz Omar Fresh");
    check("lost Add: the card still says it when opened again", !!(await page.$("#pass-unseen")));
    await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); await page.click("#code-ok"); await page.waitForFunction(() => !S.unseen[route().id]);
    await openCard(page, "Zz Rita Rep"); await openCard(page, "Zz Omar Fresh");
    check("lost Add: with a new passcode issued the line is gone", !(await page.$("#pass-unseen")));
    // not made at all
    mock.failNext = "save_person"; await fill("Zz Vera Void"); await page.waitForSelector("#panel-err:not([hidden])");
    check("Add that did not happen: said, the name stays to try again", /It was not saved\. Try again\./.test(await page.textContent("#panel-err")) && (await page.inputValue("#p-name")) === "Zz Vera Void" && !person("Zz Vera Void") && await page.isEnabled("#panel-save"));
    // not known, then looked up
    drop("save_person", "snapshot"); await page.click("#panel-save"); await page.waitForSelector("#panel-unsure");
    check("Add not known: said, and a second press cannot add a second person", /not known whether Zz Vera Void was added/.test(await page.textContent("#panel-err")) && await page.isDisabled("#panel-save") && await page.isDisabled("#p-name"));
    await page.click("#panel-unsure .again"); await page.waitForSelector("#pass-unseen");
    check("Add not known: Check again finds the person", mock.people.filter((p) => p.name === "Zz Vera Void").length === 1 && (await page.textContent("#panel-title")) === "Zz Vera Void");
    check("Add: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("devices and notices, the answer lost", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/devices" });
    await page.waitForSelector("#devices");
    const row = (id) => `#devices tr[data-id="${id}"]`, d = (id) => mock.devices.find((x) => x.id === id);
    const rename = async (id, v) => { await page.click(row(id) + " .dev-name"); await page.fill("#dev-input", v); await page.press("#dev-input", "Enter"); };
    drop("device_rename"); await rename(12, "Zz  Desk "); await toastHas(page, /^It was saved\./); await settled(page);
    check("rename: a lost answer is looked up: saved", (await page.textContent(row(12) + " .dev-name")).replace(/\s+/g, " ").trim() === "Zz Desk", d(12));
    const was = d(12).name;
    mock.failNext = "device_rename"; await rename(12, "Zz Other"); await page.waitForSelector("#dev-err"); await settled(page);
    check("rename that did not happen: what was typed is still there to try again, with the reason", (await page.inputValue("#dev-input")) === "Zz Other" && /It was not saved\. Try again\.$/.test(await page.textContent("#dev-err")));
    await page.click(row(12) + " .dev-cancel"); check("and after Cancel the name on file", (await page.textContent(row(12) + " .dev-name")) === was);
    drop("device_rename", "devices"); await rename(12, "Zz Third"); await page.waitForSelector(row(12) + " .again");
    check("rename not known: neither the old name nor the new one is shown as its name, and it cannot be forgotten meanwhile", /Zz Desk → Zz Third.*Not known/.test(await page.textContent(row(12))) && !(await page.$(row(12) + " .dev-name")) && await page.isDisabled(row(12) + " .dev-forget"));
    await page.click(row(12) + " .again"); await page.waitForSelector(row(12) + " .dev-name");
    check("rename not known: Check again shows the name on file", (await page.textContent(row(12) + " .dev-name")) === "Zz Third" && d(12).name === "Zz Third");
    drop("device_forget", "devices"); await page.click(row(11) + " .dev-forget"); await yes(page); await page.waitForSelector(row(11) + " .again");
    check("forget not known: the row stays and says so", /Not known/.test(await page.textContent(row(11))));
    await page.click(row(11) + " .again"); await page.waitForSelector(row(11), { state: "detached" });
    check("forget not known: Check again: it is gone", !d(11) && /^It was saved\./.test(await toastText(page)));
    // notices
    await go(page, "#/notices"); await page.waitForSelector("#notices");
    const li = (id) => `#notices > li[data-id="${id}"]`, un = () => mock.notices.filter((n) => !n.read).map((n) => n.id), first = un()[0], left = un().length;
    drop("notices_read", "notices"); await page.click(li(first) + " .person-open"); await page.waitForSelector("#notices-unsure");
    check("a notice not known to be read: said so, not as read and not as unread", /Not known/.test(await page.textContent(li(first))) && !/Unread/.test(await page.textContent(li(first))) && await page.$eval(li(first), (n) => !n.classList.contains("is-off")));
    await page.click("#notices-unsure .again"); await page.waitForSelector("#notices-unsure", { state: "detached" });
    check("a notice: Check again: read on file", !/Not known|Unread/.test(await page.textContent(li(first))) && un().length === left - 1 && (await page.textContent("#notices-unread")) === "Unread: " + (left - 1));
    mock.failNext = "notices_read"; await page.click("#notices-all"); await toastHas(page, /It was not saved\. Try again\.$/); await settled(page);
    check("notices that were not marked stay unread", (await page.$$("#notices > li.is-unread")).length === left - 1 && await page.isEnabled("#notices-all"));
    drop("notices_read"); await page.click("#notices-all"); await toastHas(page, /^It was saved\.$/); await settled(page);
    check("all of them, the answer lost: read on file", un().length === 0 && (await page.$$("#notices > li.is-unread")).length === 0);
    check("devices and notices: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("leaving while a save runs", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const at = () => page.evaluate(() => location.hash);
    await openCard(page, "Zz Nina New"); const card = await at();
    mock.delay.save_person = 500;
    await page.fill("#p-role", "Zz one"); await page.click("#panel-save"); await page.click("#tab-rights"); await page.waitForTimeout(100);
    check("a tab waits for the save, and says so", (await at()) === card && (await toastText(page)) === "Still saving…");
    check("the browser asks before the page is closed while a save runs", await page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }));
    await page.waitForFunction(() => location.hash === "#/rights"); 
    check("saved: it goes on, and says that it was saved", person("Zz Nina New").role === "Zz one" && (await toastText(page)) === "Saved.");
    await openCardOn(page, "Zz Nina New");
    mock.failNext = "save_person"; await page.fill("#p-role", "Zz two"); await page.click("#panel-save"); await page.click("#tab-rights"); await page.waitForSelector("#panel-err:not([hidden])"); await page.waitForTimeout(100);
    check("not saved: the person stays, with the reason and the typing", (await at()) === card && /It was not saved\. Try again\./.test(await page.textContent("#panel-err")) && (await page.inputValue("#p-role")) === "Zz two");
    // Back, while a save runs
    await page.click("#panel-save"); await page.goBack().catch(() => {}); await page.waitForTimeout(150);
    check("Back waits for the save too", (await at()) === card && !!(await page.$("#person-panel")));
    await page.waitForFunction((c) => location.hash !== c, card);
    check("Back goes on when it is saved", person("Zz Nina New").role === "Zz two");
    delete mock.delay.save_person;
    // Lock is a way out like the others: the change is not left hanging
    await openCardOn(page, "Zz Nina New"); mock.delay.save_person = 400;
    await page.fill("#p-role", "Zz three"); await page.click("#panel-save"); await page.click("header.kit-head [data-part=lock]"); await page.waitForTimeout(100);
    check("Lock waits for the save", !(await page.evaluate(() => S.locked)));
    await page.waitForFunction(() => S.locked);
    check("and locks then, with nothing left behind", person("Zz Nina New").role === "Zz three" && (await page.$eval("#app", (a) => a.children.length)) === 0);
    check("leaving: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Lock is not a question of whether the save went well: at most two seconds, then it locks.
  await run("Lock always locks", async () => {
    const press = (page) => page.click("header.kit-head [data-part=lock]");
    const lockedIn = async (page, ms) => { const t = Date.now(); await page.waitForFunction(() => S.locked, null, { timeout: ms }).catch(() => {}); return (await page.evaluate(() => S.locked)) ? Date.now() - t : null; };
    for (const [name, how] of [["a save that fails", () => { mock.delay.save_person = 300; mock.failNext = "save_person"; }], ["a save that is refused", () => { mock.delay.save_person = 300; }], ["a save that hangs", () => { mock.delay.save_person = 7000; }]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
      await openCard(page, "Zz Nina New"); how();
      await page.fill("#p-role", "Zz one"); if (name.includes("refused")) await page.fill("#p-rep", "Zz Rita R.");
      await page.click("#panel-save"); await press(page);
      const ms = await lockedIn(page, 3500);
      check("Lock during " + name + ": it locks, within two seconds or so", ms !== null && ms < 2800, ms);
      check("Lock during " + name + ": nothing is asked, nothing of the people is left", !(await page.$(".kit-confirm")) && (await page.$eval("#app", (a) => a.children.length)) === 0 && await page.evaluate(() => !S.snap.data && !S.panel));
      await page.waitForTimeout(400);
      check("Lock during " + name + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Leave was said about a second typing while the first is on its way: no question in between
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/devices" });
    await page.waitForSelector("#devices"); await page.evaluate(() => { saveRun({ key: "zz", kind: "snap", send: () => new Promise((ok, no) => setTimeout(() => no(Object.assign(new Error("Zz"), { status: 409 })), 400)), stands: () => false, took() {}, failed() {}, unsure() {} }); S.devices.editing = 12; S.devices.typed = "Zz desk"; });
    await press(page); await yes(page); const ms = await lockedIn(page, 3500);
    check("Leave was said: Lock locks, whatever became of the save, and asks nothing more", ms !== null && !(await page.$(".kit-confirm")), ms);
    check("Leave and Lock: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Back while a question is open: the question goes, nothing is done; and no question about one person acts on another.
  await run("Back closes a question", async () => {
    const at = () => page.evaluate(() => location.hash);
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const rita = "#/people/" + person("Zz Rita Rep").person_id;
    for (const [name, who, sel] of [["switch off", "Zz Lena Lead", "#panel-switch"], ["switch on", "Zz Gone Gary", "#panel-switch"], ["hand over", "Zz Gone Gary", "#panel-handover"], ["a new passcode", "Zz Lena Lead", "#pass-new"], ["one's own new passcode", "Zz Tessa Boss", "#pass-new"]]) {
      await go(page, "#/people"); await openCard(page, "Zz Rita Rep"); await openCard(page, who);
      const n = mock.calls.length, asked = () => mock.calls.slice(n).filter((c) => ["switch_off", "save_person", "new_passcode"].includes(c.action)).length;
      await page.click(sel); await page.waitForSelector(".kit-confirm"); await page.waitForTimeout(350);
      await page.goBack().catch(() => {}); await page.waitForFunction((h) => location.hash === h, rita); await page.waitForTimeout(60);
      check("Back over the question, " + name + ": it is gone and nothing was done", !(await page.$(".kit-confirm")) && asked() === 0 && (await page.textContent("#panel-title")) === "Zz Rita Rep", await at());
      check("Back over the question, " + name + ": the page can be used, its buttons are free", await page.evaluate(() => !document.querySelector("#app").inert && !document.querySelector("#panel-switch").disabled && !document.querySelector("#pass-new").disabled));
    }
    // the card goes by itself under an open question (its switching off is answered): the question goes with it
    await openCard(page, "Zz Nina New"); mock.delay.switch_off = 600;
    await page.click("#panel-switch"); await yes(page); await page.waitForTimeout(80); await page.click("#pass-new"); await page.waitForSelector(".kit-confirm");
    await toastHas(page, /Zz Nina New is switched off/); await page.waitForTimeout(80);
    check("the card closed by an answer: the question about it is closed too", !(await page.$(".kit-confirm")) && !callsOf("new_passcode").length);
    delete mock.delay.switch_off;
    check("Back over a question: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Add, and the answer that was lost was a refusal: somebody of that name was there. They are never taken for the new person.
  await run("Add, a refusal lost", async () => {
    const other = (name) => mock.handle({ action: "save_person", token: mock.signIn("nolog").token, person: { name } });
    for (const [name, prep, re] of [
      ["added by somebody else since the list was read", () => other("Zz Omar Fresh"), /^There is already a person with that name\. Zz Peter Peek added them\.$/],
      ["there, and nothing says who added them", () => { other("Zz Omar Fresh"); mock.history.splice(0, mock.history.length); }, /^There is a person with that name now\. It is not known whether you added them or somebody else did\. Look at their card\.$/],
      ["in the list all the time", null, /^There is already a person with that name\.$/]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }), who = prep ? "Zz Omar Fresh" : "Zz Lena Lead";
      await page.click("#add-person"); await page.waitForSelector("#p-name"); if (prep) prep();
      drop("save_person"); await page.fill("#p-name", who); await page.click("#panel-save"); await page.waitForSelector("#panel-err:not([hidden])"); await settled(page);
      check("a name " + name + ": not told as added", !/was added|is added|добавлен/.test(await toastText(page)) && !(await page.$("#pass-unseen")) && (await page.textContent("#panel-title")) === "Add a person" && !(await page.evaluate(() => Object.keys(S.unseen).length)), await toastText(page));
      check("a name " + name + ": it says what is known", re.test(await page.textContent("#panel-err")) && (await page.inputValue("#p-name")) === who && mock.people.filter((p) => p.name === who).length === 1, await page.textContent("#panel-err"));
      check("a name " + name + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("Add, then Lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await page.evaluate(() => { window.__codes = 0; new MutationObserver(() => { if (document.querySelector(".code, #code-dialog")) window.__codes++; }).observe(document.body, { childList: true, subtree: true }); });
    await page.click("#add-person"); await page.waitForSelector("#p-name"); await page.fill("#p-name", "Zz Omar Fresh");
    mock.delay.save_person = 500; await page.click("#panel-save"); await page.click("header.kit-head [data-part=lock]");
    await page.waitForFunction(() => S.locked); await page.waitForTimeout(100); delete mock.delay.save_person;
    check("Add, then Lock: the passcode never comes on screen, not for a moment", !!person("Zz Omar Fresh") && (await page.evaluate(() => window.__codes)) === 0);
    check("Add, then Lock: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("Back during a save", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const at = () => page.evaluate(() => location.hash), of = (n) => "#/people/" + person(n).person_id;
    await go(page, "#/rights"); await go(page, "#/people"); await openCard(page, "Zz Lena Lead"); await openCard(page, "Zz Nina New");
    mock.delay.save_person = 400; await page.fill("#p-role", "Zz one"); await page.click("#panel-save");
    await page.goBack().catch(() => {}); await page.waitForTimeout(80);
    check("Back during a save: the card waits for the answer", (await at()) === of("Zz Nina New"));
    await page.waitForFunction((h) => location.hash === h, of("Zz Lena Lead")); await page.waitForTimeout(80); delete mock.delay.save_person;
    check("then it is the person before", (await page.textContent("#panel-title")) === "Zz Lena Lead" && person("Zz Nina New").role === "Zz one");
    await page.goBack().catch(() => {}); await page.waitForTimeout(120);
    check("and the next Back goes one further, not round again", (await at()) === "#/people", await at());
    // the change closes the card itself
    await openCard(page, "Zz Lena Lead"); await openCard(page, "Zz Nina New"); mock.delay.switch_off = 500;
    await page.click("#panel-switch"); await yes(page); await page.waitForTimeout(80); await page.goBack().catch(() => {});
    await toastHas(page, /Zz Nina New is switched off/); await page.waitForTimeout(200); delete mock.delay.switch_off;
    check("Back during a switching off: said, and the person before stands there", (await at()) === of("Zz Lena Lead") && (await page.textContent("#panel-title")) === "Zz Lena Lead", await at());
    check("Back during a save: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("not known, of what", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const row = () => page.textContent('.person:has(.person-name:text-is("Zz Nina New"))');
    await openCard(page, "Zz Nina New"); drop("save_person", "snapshot"); await page.fill("#p-role", "Zz one"); await page.click("#panel-save"); await page.waitForSelector("#panel-unsure");
    check("only the role is not known: it is said at the form; the person stays active, in the card and in the list", !!(await page.$("#person-form #panel-unsure")) && (await page.textContent("#p-state")) === "Active" && !/Not known/.test(await row()));
    await page.click("#panel-unsure .again"); await page.waitForSelector("#panel-unsure", { state: "detached" }); await settled(page);
    drop("switch_off", "snapshot"); await page.click("#panel-switch"); await yes(page); await page.waitForSelector("#panel-unsure");
    check("the switching off is not known: said at the switch and of the person, not at the form", !!(await page.$(".switch-box #panel-unsure")) && !(await page.$("#person-form #panel-unsure")) && (await page.textContent("#p-state")) === "Not known" && /Not known/.test(await row()));
    check("not known, of what: no script errors", errors.length === 0, errors);
    await ctx.close();
  });
};
async function openCardOn(page, n) { await go(page, "#/people"); await page.waitForSelector("#who-list"); await openCard(page, n); }
