// The checks of a save that did not go as it should: the answer lost on the way, a refusal, the right taken away, and somebody
// else at the same figures. What stands on the page is what is on file, what was typed is never dropped without a word, and the
// keyboard is where the person has to look. Run through qa/test.js: node qa/test.js lost
"use strict";
const { mock, check, norm, setup, chooseLang, confirmInfo, confirmOk, confirmCancel, callsOf, asks, toastOn, stayed, cells, focusOn } = require("./lib");

const W = { width: 1280, height: 850 };
const text = async (page, sel) => { const n = await page.$(sel); return n ? norm(await n.innerText()) : null; };
const open = async (browser, hash, sel, opts) => { const o = await setup(browser, W, Object.assign({ hash, wait: (p) => p.waitForSelector(sel) }, opts)); return Object.assign(o, { ok: (name) => check(name + ": no script errors", o.errors.length === 0, o.errors.join(" | ")) }); };
const BEE = '.inc-person[data-seller="Zz Bee"] ', ANN = '.inc-person[data-seller="Zz Ann"] ';
const oct = (s) => mock.inputs["2031-10"].sellers.find((x) => x.seller === s);
const tkOpen = async (page, n) => { await page.click(`#tickets tr[data-id$="${n}"] .tk-correct`); await page.waitForSelector("#tk-form"); };
const errOn = (page, sel) => page.waitForFunction((s) => { const n = document.querySelector(s); return n && !n.hidden && n.textContent; }, sel);
const drawn = (page) => page.waitForTimeout(120);

module.exports = async (run, browser) => {
  // ---------------------------------------------------------------- the answer is lost
  await run("lost: a corrected ticket", async () => {
    for (const how of ["lost", "500"]) {
      const { page, net, ctx, ok } = await open(browser, "#/month", "#kpi"), n = callsOf("month").length;
      // "500": the service did the work and failed on the way back (qa/lib.js answers the error; the stand-in is told of the mark here)
      net.mark_ticket = [how === "lost" ? "lost" : { ms: 1, then: "500" }];
      await tkOpen(page, "06"); await page.selectOption("#tk-basis", "trade"); await page.fill("#tk-note", "Zz why"); await page.click("#tk-save"); await page.waitForSelector("#tk-dialog", { state: "detached", timeout: 3000 }).catch(() => {});
      check(`ticket, ${how}, and it is on file: the month is read again, the correction shows, and that is said`, !(await page.$("#tk-dialog")) && callsOf("month").length === n + 1 && /PF-A6 is corrected/.test(await toastOn(page)) && /Zz why/.test(await text(page, '#tickets tr[data-id$="06"]')) && /^\$|194 000 000/.test(await text(page, "#hl-net .keynum")), [callsOf("month").length - n, await toastOn(page), await text(page, "#tk-err")].join(" | "));
      ok(`ticket, ${how}`); await ctx.close();
    }
    // not on file: the reason stays, and the page behind shows what somebody else has done meanwhile
    const { page, net, ctx, ok } = await open(browser, "#/month", "#kpi");
    await tkOpen(page, "06"); await page.selectOption("#tk-basis", "trade"); mock.marks["10000000-0000-4000-8000-000000000003"] = { basis: "staff", seller: null, client_id: null, note: "Zz theirs" }; net.mark_ticket = ["abort"];
    await page.click("#tk-save"); await errOn(page, "#tk-err"); await drawn(page);
    check("ticket, never arrived: the box stays with the choice and the reason", /No connection/.test(await text(page, "#tk-err")) && (await page.inputValue("#tk-basis")) === "trade" && Object.keys(mock.marks).length === 1);
    check("ticket, never arrived: the page behind shows what is on file", /Zz theirs/.test(await page.$eval('#tickets tr[data-id$="03"]', (r) => r.textContent)));
    check("ticket, never arrived: the keyboard is on the reason", (await focusOn(page)) === "#tk-err", await focusOn(page));
    await page.click("#tk-save"); await page.waitForSelector("#tk-dialog", { state: "detached" });
    check("ticket, never arrived: Save again saves it", mock.marks["10000000-0000-4000-8000-000000000006"].basis === "trade");
    // somebody corrected this very ticket meanwhile, and nothing is chosen in the box: it is a marked ticket now
    await tkOpen(page, "01"); await page.selectOption("#tk-basis", "trade"); mock.marks["10000000-0000-4000-8000-000000000001"] = { basis: "staff", seller: null, client_id: null, note: null }; net.mark_ticket = ["abort"]; await page.click("#tk-save"); await errOn(page, "#tk-err");
    await page.selectOption("#tk-basis", ""); await page.click("#tk-save"); await page.waitForSelector("#tk-dialog", { state: "detached", timeout: 2000 }).catch(() => {});
    check("ticket, never arrived: the box knows the correction that came meanwhile, so it can be taken back", !mock.marks["10000000-0000-4000-8000-000000000001"] && /by the rules again/.test(await toastOn(page)), await text(page, "#tk-err"));
    ok("ticket, never arrived"); await ctx.close();
  });

  await run("lost: a payout", async () => {
    let { page, net, ctx, ok } = await open(browser, "#/incentive", ".inc-paid");
    net.save_payout = ["lost"]; await page.fill(BEE + ".inc-paid", "111000"); await page.fill(BEE + '.inc-count[data-key="newc"]', "2"); await page.click(BEE + ".inc-save"); await confirmOk(page); await page.waitForFunction(() => /Saved/.test(document.querySelector("#toast").textContent), null, { timeout: 3000 }).catch(() => {});
    check("payout, answer lost and it is on file: said to be saved, the sums follow", /^Saved\.$/.test(await toastOn(page)) && oct("Zz Bee").paid_uzs === 111000 && (await cells(page, '#inc-sellers tr[data-seller="Zz Bee"]'))[0][8] === "111 000" && !(await text(page, BEE + ".inc-err")), await text(page, BEE + ".inc-err"));
    // not on file, and somebody else has typed Paid for the other person
    oct("Zz Ann").paid_uzs = 777000; net.save_payout = ["abort"]; await page.fill(BEE + ".inc-paid", "222000"); await page.click(BEE + ".inc-save"); await confirmOk(page); await errOn(page, BEE + ".inc-err"); await drawn(page);
    check("payout, never arrived: the reason, the typing, and the page shows what is on file", /No connection/.test(await text(page, BEE + ".inc-err")) && (await page.inputValue(BEE + ".inc-paid")) === "222 000" && (await cells(page, '#inc-sellers tr[data-seller="Zz Ann"]'))[0][8] === "777 000" && (await page.inputValue(ANN + ".inc-paid")) === "777 000", (await cells(page, '#inc-sellers tr[data-seller="Zz Ann"]'))[0].join("|"));
    check("payout, never arrived: the keyboard is on the reason", await page.evaluate(() => document.activeElement.matches('.inc-person[data-seller="Zz Bee"] .inc-err')), await focusOn(page));
    // the reading fails too: the typing and the reason stay, and the figures are read when the screen is opened again
    net.save_payout = ["abort"]; net.month = ["abort"]; await page.click(BEE + ".inc-save"); await confirmOk(page); await drawn(page); await errOn(page, BEE + ".inc-err"); const n = callsOf("month").length;
    check("payout, nothing gets through: the reason and the typing", /No connection/.test(await text(page, BEE + ".inc-err")) && (await page.inputValue(BEE + ".inc-paid")) === "222 000");
    await page.fill(BEE + ".inc-paid", "111000"); await page.click("#tab-year"); await page.waitForSelector("#yr-months"); await page.click("#tab-incentive"); await page.waitForSelector(".inc-paid"); await drawn(page);
    check("payout, nothing got through: the month is asked for again when the screen is opened", callsOf("month").length === n + 1, String(callsOf("month").length - n));
    ok("payout"); await ctx.close();
  });

  await run("lost: the inputs", async () => {
    const { page, net, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-visits"), mine = () => mock.inputs["2031-10"];
    net.save_month = ["lost"]; await page.fill("#in-visits", "20"); await page.fill("#in-note", " typed "); await page.click("#in-save"); await page.waitForFunction(() => /Saved/.test((document.querySelector("#in-saved-note") || {}).textContent), null, { timeout: 3000 }).catch(() => {});
    check("inputs, answer lost and they are on file: said to be saved", /Saved\./.test(await text(page, "#in-saved-note")) && mine().visits === 20 && !(await text(page, "#in-err")), await text(page, "#in-err"));
    // not on file, and somebody else has typed the appointments and the target meanwhile
    mine().visits_appointment = 7; mine().plan_uzs = 240000000; mine().updated_by = "Zz Other"; net.save_month = ["abort"];
    await page.fill("#in-visits", "33"); await page.click("#in-save"); await errOn(page, "#in-err"); await drawn(page);
    check("inputs, never arrived: the reason and what was typed", /No connection/.test(await text(page, "#in-err")) && (await page.inputValue("#in-visits")) === "33");
    check("inputs, never arrived: what nobody typed over shows what is on file", (await page.inputValue("#in-appt")) === "7" && (await page.inputValue("#in-plan")) === "240 000 000" && /Zz Other/.test(await text(page, "#inputs-saved")), [await page.inputValue("#in-appt"), await page.inputValue("#in-plan")].join());
    check("inputs, never arrived: the keyboard is on the reason", (await focusOn(page)) === "#in-err", await focusOn(page));
    await page.click("#in-save"); await page.waitForFunction(() => /Saved/.test(document.querySelector("#in-saved-note").textContent), null, { timeout: 3000 }).catch(() => {});
    check("inputs, never arrived: Save again takes nothing back from the other person", mine().visits === 33 && mine().visits_appointment === 7 && mine().plan_uzs === 240000000 && (await asks(page)) === 0, JSON.stringify([mine().visits, mine().visits_appointment, mine().plan_uzs]));
    ok("inputs"); await ctx.close();
  });

  await run("lost: a way out is waiting", async () => {
    const { page, net, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-visits");
    net.save_month = [{ ms: 300, then: "abort" }]; await page.fill("#in-visits", "20"); await page.click("#in-save"); await page.click("#tab-month"); await page.waitForSelector("#kpi");
    check("a way out waits, the answer is lost and it is on file: it goes on, and Saved is said there", mock.inputs["2031-10"].visits === 20 && /^Saved\./.test(await toastOn(page)) && callsOf("save_month").length === 1, await toastOn(page));
    await page.click("#tab-inputs"); await page.waitForSelector("#in-visits"); net.save_month = [{ ms: 300, then: "never" }]; net.month = [{ ms: 200, then: "refused" }];
    await page.fill("#in-visits", "30"); await page.click("#in-save"); await page.click("#tab-month"); await errOn(page, "#in-err");
    check("a way out waits, and nothing gets through: the person stays, with the typing and the reason", (await page.inputValue("#in-visits")) === "30" && /No connection/.test(await text(page, "#in-err")) && (await page.evaluate(() => S.screen)) === "inputs" && mock.inputs["2031-10"].visits === 20, await text(page, "#in-err"));
    ok("a way out is waiting"); await ctx.close();
  });

  // ---------------------------------------------------------------- somebody else at the same figures
  await run("lost: a colleague at the same payout", async () => {
    const { page, ctx, ok } = await open(browser, "#/incentive", ".inc-paid");
    oct("Zz Bee").programme_counts = { focus: 2 };                      // typed by somebody else since the page was opened
    await page.fill(BEE + ".inc-paid", "500000"); await page.click(BEE + ".inc-save"); await confirmOk(page); await page.waitForFunction(() => /Saved/.test(document.querySelector("#toast").textContent));
    const one = callsOf("save_payout").pop();
    check("payout: only Paid was typed, so only Paid is sent, and the counts of a colleague stay", one.paid_uzs === 500000 && !("programme_counts" in one) && JSON.stringify(oct("Zz Bee").programme_counts) === '{"focus":2}', JSON.stringify(one));
    oct("Zz Bee").paid_uzs = 640000;
    await page.fill(BEE + '.inc-count[data-key="newc"]', "1"); await page.click(BEE + ".inc-save"); await confirmOk(page); await page.waitForFunction(() => S.pay && !S.pay.rows["Zz Bee"].busy && S.doc.incentive.sellers.find((s) => s.seller === "Zz Bee").paid === 640000, null, { timeout: 3000 }).catch(() => {});
    const two = callsOf("save_payout").pop();
    check("payout: only a count was typed, so Paid is not sent, and a colleague's stays and shows", !("paid_uzs" in two) && two.programme_counts.newc === 1 && oct("Zz Bee").paid_uzs === 640000 && (await page.inputValue(BEE + ".inc-paid")) === "640 000", JSON.stringify(two));
    // Paid emptied is a change like any other
    await page.fill(BEE + ".inc-paid", ""); await page.click(BEE + ".inc-save"); await confirmOk(page); await drawn(page);
    check("payout: Paid emptied is sent as nothing and is cleared", callsOf("save_payout").pop().paid_uzs === null && oct("Zz Bee").paid_uzs === null, JSON.stringify(callsOf("save_payout").pop()));
    // new figures under a row that is being typed: what nobody typed in it follows the file
    await page.fill(BEE + '.inc-count[data-key="newc"]', "2"); oct("Zz Bee").paid_uzs = 90000; await page.click("#refresh"); await page.waitForFunction(() => !S.busy); await drawn(page);
    check("payout: read again with a count typed: the count stays, Paid shows what is on file", (await page.inputValue(BEE + '.inc-count[data-key="newc"]')) === "2" && (await page.inputValue(BEE + ".inc-paid")) === "90 000", await page.inputValue(BEE + ".inc-paid"));
    ok("a colleague at a payout"); await ctx.close();
  });

  await run("lost: a colleague at the same card", async () => {
    const card = () => mock.mgrCards.find((c) => c.card_id === 31), edit = async (page) => { await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form"); };
    const { page, net, ctx, ok } = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" });
    await edit(page); await page.fill("#mgr-f-note", "Zz mine"); card().paid = 410; card().lines[1].config.max_pct = 7;
    const n = callsOf("managers").length; await page.click("#mgr-save"); let q = await confirmInfo(page);
    const was = await page.$$eval(".kit-confirm .mgr-since .kit-change", (r) => r.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    check("card: the month is read again before the question", callsOf("managers").length === n + 1 && callsOf("save_manager_card").length === 0);
    check("card: what a colleague has changed meanwhile is said and listed", /changed since you opened it/.test(await text(page, ".kit-confirm")) && was.length === 2 && /USD 300→USD 410$/.test(was.join("|")) && /6\.5%.*→.*7%/.test(was[0]), was.join(" | "));
    check("card: the question lists the one thing Save changes on the card as it is now", q.rows.filter((r) => /^Note/.test(r)).length === 1 && (await page.$$eval(".kit-confirm .kit-change", (r) => r.filter((x) => !x.closest(".mgr-since")).length)) === 1, JSON.stringify(q.rows));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("card: saved, and the colleague's figures stay", card().paid === 410 && card().note === "Zz mine" && card().lines[1].config.max_pct === 7, JSON.stringify([card().paid, card().note]));
    // both have typed the same field: the question names the colleague's figure
    await edit(page); await page.fill("#mgr-f-paid", "500"); card().paid = 450; await page.click("#mgr-save"); q = await confirmInfo(page);
    check("card: the same field typed by both: the question goes from the colleague's figure to mine", q.rows.includes("Paid: USD 450 → USD 500"), JSON.stringify(q.rows)); await confirmCancel(page);
    check("card: Cancel leaves the form as typed", (await page.inputValue("#mgr-f-paid")) === "500" && callsOf("save_manager_card").length === 1 && (await page.isEnabled("#mgr-save")));
    await page.click("#mgr-save"); q = await confirmInfo(page);
    check("card: asked again, nothing new has happened: only what Save changes", !(await page.$(".mgr-since")) && q.rows.join() === "Paid: USD 450 → USD 500", JSON.stringify(q.rows)); await confirmCancel(page);
    // the month cannot be read: nothing is asked and nothing is sent
    net.managers = ["abort"]; await page.click("#mgr-save"); await errOn(page, "#mgr-err");
    check("card: the month cannot be read: the reason, the typing, no question", /No connection/.test(await text(page, "#mgr-err")) && (await asks(page)) === 0 && (await page.inputValue("#mgr-f-paid")) === "500" && callsOf("save_manager_card").length === 1 && (await focusOn(page)) === "#mgr-err", await text(page, "#mgr-err") + await focusOn(page));
    // gone meanwhile, added meanwhile: said before the question
    mock.mgrCards.splice(mock.mgrCards.indexOf(card()), 1); await page.click("#mgr-save"); await errOn(page, "#mgr-err"); await drawn(page);
    check("card: deleted meanwhile: said before anything is asked, and Save adds it", /has been deleted meanwhile/.test(await text(page, "#mgr-err")) && (await asks(page)) === 0 && /^New card/.test(await text(page, "#mgr-title")), await text(page, "#mgr-err"));
    // a person who had none has one now: the form stands on that card, and the next Save lists what it changes on it
    mock.mgrCards.push(Object.assign({ card_id: 77, month: "2031-10", currency: "USD", bonus: 900, start_date: null, end_date: null, stores: [1], note: "Zz theirs", paid: null, lines: [] }, { person_id: await page.evaluate(() => S.mgr.form.person_id) }));
    await page.click("#mgr-save"); await errOn(page, "#mgr-err"); await page.waitForFunction(() => /already has/.test(document.querySelector("#mgr-err").textContent));
    check("card: added meanwhile by somebody else: said before anything is asked, the typing stays", (await asks(page)) === 0 && callsOf("save_manager_card").length === 1 && (await page.inputValue("#mgr-f-note")) === "Zz mine" && /^Edit card/.test(await text(page, "#mgr-title")), await text(page, "#mgr-err"));
    // leaving while the month is read: no question comes up on another screen
    net.managers = [600]; await page.click("#mgr-save"); await page.waitForTimeout(60); await page.click("#tab-month"); await confirmOk(page); await page.waitForSelector("#kpi"); await page.waitForTimeout(800);
    check("card: the screen is left while the month is read: nothing is asked any more", (await asks(page)) === 0 && callsOf("save_manager_card").length === 1);
    ok("a colleague at a card"); await ctx.close();
  });
  await run("lost: a card under another number", async () => {
    // deleted and added again as it was: nothing of anybody's is lost, so it is saved on the card that is there, with no refusal
    const { page, ctx, ok } = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" });
    await page.click("#mgr-edit-31"); await page.fill("#mgr-f-paid", "500"); mock.mgrCards.find((c) => c.card_id === 31).card_id = 35; await page.click("#mgr-save"); const q = await confirmInfo(page); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("card: it has another number by now: saved on the one that is there", q.rows.join() === "Paid: USD 300 → USD 500" && callsOf("save_manager_card").length === 1 && callsOf("save_manager_card")[0].card.card_id === 35 && mock.mgrCards.find((c) => c.card_id === 35).paid === 500, JSON.stringify(q.rows));
    ok("a card under another number"); await ctx.close();
  });

  await run("lost: the managers' figures after ten minutes", async () => {
    const { page, net, ctx, ok } = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" }), n = () => callsOf("managers").length, seen = async () => { await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await drawn(page); };
    const at = (min) => page.clock.setFixedTime(new Date(Date.UTC(2031, 9, 17, 8, min)));
    let k = n(); await at(9); await seen(); check("managers: back in sight after nine minutes: nothing is asked", n() === k, String(n() - k));
    await at(11); mock.mgrCards.find((c) => c.card_id === 31).paid = 410; await seen(); check("managers: back in sight after eleven: the cards are read again", n() === k + 1 && /Paid ?USD 410/.test(await text(page, "#mgr-card-31")), String(n() - k));
    await at(25); await page.click("#mgr-edit-31"); await page.fill("#mgr-f-note", "Zz typed"); k = n(); await seen();
    check("managers: not while a card is being typed", n() === k && (await page.inputValue("#mgr-f-note")) === "Zz typed"); await page.click("#mgr-cancel"); await confirmOk(page);
    net.managers = ["abort"]; await seen();
    check("managers: they do not come: the reason with Try again, and the cards stay with their time", /No connection/.test(await text(page, "#mgr-load-err")) && /from 13:11/.test(await text(page, "#mgr-load-err")) && !!(await page.$("#mgr-card-31")), await text(page, "#screen-managers"));
    await page.click("#mgr-retry"); await page.waitForSelector("#mgr-load-err", { state: "detached" });
    ok("managers after ten minutes"); await ctx.close();
  });

  // ---------------------------------------------------------------- what is said
  await run("lost: a card the service refuses", async () => {
    const { page, net, ctx, ok } = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" });
    const say = { "Line 2: the target must be 1 or more.": "Строка 2: цель должна быть не меньше 1.", "The weights must add up to 100%. Now they add up to 90%.": "Веса должны в сумме давать 100%. Сейчас получается 90%.", "That store was not found.": "Этот магазин не найден.", "The days counted must be inside the month.": "Засчитанные дни должны быть внутри месяца." };
    await page.click("#mgr-edit-31"); await page.fill("#mgr-f-note", "Zz"); const n = callsOf("managers").length;
    for (const [en, ru] of Object.entries(say)) {
      net.save_manager_card = [{ say: [409, en] }]; await page.click("#mgr-save"); await confirmOk(page); await errOn(page, "#mgr-err"); await drawn(page);
      check("refused: the service's own sentence, not that somebody was quicker: " + en, (await text(page, "#mgr-err")) === en && (await page.inputValue("#mgr-f-note")) === "Zz" && (await focusOn(page)) === "#mgr-err", await text(page, "#mgr-err") + " " + await focusOn(page));
      await page.evaluate(() => setLang("ru")); check("refused, in Russian: " + en, (await text(page, "#mgr-err")) === ru, await text(page, "#mgr-err")); await page.evaluate(() => setLang("en"));
    }
    check("refused: the month is read once for each question, not once more for the refusal", callsOf("managers").length === n + 4, String(callsOf("managers").length - n));
    ok("a refused card"); await ctx.close();
  });

  await run("lost: the right goes during a save", async () => {
    const NO = "This account can no longer edit Performance, so nothing was saved.", RU = "У этой учётной записи больше нет права изменять показатели, поэтому ничего не сохранено.";
    let o = await open(browser, "#/inputs/2031-10", "#in-visits"); mock.revokeEdit(); await o.page.fill("#in-visits", "44"); await o.page.click("#in-save"); await o.page.waitForSelector("#inputs-values"); await drawn(o.page);
    check("the right goes, inputs: said that nothing was saved", (await text(o.page, "#in-err")) === NO && (await focusOn(o.page)) === "#in-err", await text(o.page, "#in-err") + await focusOn(o.page));
    await chooseLang(o.page, "ru"); check("the right goes, inputs, in Russian", (await text(o.page, "#in-err")) === RU, await text(o.page, "#in-err")); await o.ctx.close();
    o = await open(browser, "#/incentive", ".inc-paid"); mock.revokeEdit(); await o.page.fill(BEE + ".inc-paid", "111000"); await o.page.click(BEE + ".inc-save"); await confirmOk(o.page); await o.page.waitForFunction(() => S.canEdit === false && !document.querySelector(".inc-paid"));
    check("the right goes, payout: said that nothing was saved, and the keyboard is on it", (await stayed(o.page)).join() === NO && await o.page.evaluate(() => !!document.activeElement.closest("#toast-stay")), (await stayed(o.page)).join() + await focusOn(o.page)); await o.ctx.close();
    o = await open(browser, "#/month", "#kpi"); mock.revokeEdit(); await tkOpen(o.page, "06"); await o.page.selectOption("#tk-basis", "trade"); await o.page.click("#tk-save"); await o.page.waitForFunction(() => S.canEdit === false);
    check("the right goes, ticket: said that nothing was saved", (await text(o.page, "#tk-err")) === NO && (await focusOn(o.page)) === "#tk-err", await text(o.page, "#tk-err")); await o.ctx.close();
    o = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" }); await o.page.click("#mgr-edit-31"); await o.page.fill("#mgr-f-note", "Zz"); await o.page.click("#mgr-save"); await o.page.waitForSelector(".kit-confirm"); mock.revokeManagers(); await confirmOk(o.page); await o.page.waitForFunction(() => !document.querySelector("#tab-managers"));
    check("the right goes, card: said that nothing was saved", (await stayed(o.page)).join() === "This account no longer has access to the managers' KPIs, so nothing was saved.", (await stayed(o.page)).join()); await o.ctx.close();
    // gone before the question: the same words, and no question
    o = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" }); await o.page.click("#mgr-edit-31"); await o.page.fill("#mgr-f-note", "Zz"); mock.revokeManagers(); await o.page.click("#mgr-save"); await o.page.waitForFunction(() => !document.querySelector("#tab-managers"));
    check("the right went before the question: the same words", (await stayed(o.page)).join() === "This account no longer has access to the managers' KPIs, so nothing was saved." && (await asks(o.page)) === 0, (await stayed(o.page)).join()); await o.ctx.close();
  });

  await run("lost: the keyboard after a refusal", async () => {
    let o = await open(browser, "#/month", "#kpi"); await tkOpen(o.page, "06"); await o.page.fill("#tk-client", "nope"); await o.page.click("#tk-save"); await errOn(o.page, "#tk-err");
    check("refused, ticket: the box the service speaks of is marked and has the keyboard", (await focusOn(o.page)) === "#tk-client" && (await o.page.getAttribute("#tk-client", "aria-invalid")) === "true", await focusOn(o.page));
    await o.page.fill("#tk-client", "DLD-9104"); check("refused, ticket: typed again, the mark goes", (await o.page.getAttribute("#tk-client", "aria-invalid")) === null); await o.ctx.close();
    o = await open(browser, "#/rules", "#ws-form"); await o.page.selectOption("#ws-kind", "client"); await o.page.fill("#ws-pattern", "DLD-9102"); await o.page.selectOption("#ws-basis", "trade"); o.net.rule_add = ["refused"]; await o.page.click("#ws-add"); await confirmOk(o.page); await errOn(o.page, "#ws-err");
    check("refused, rule: with no box at fault the keyboard is on the reason", (await focusOn(o.page)) === "#ws-err", await focusOn(o.page)); await o.ctx.close();
    o = await open(browser, "#/inputs/2031-10", "#in-visits"); o.net.save_month = ["refused"]; await o.page.fill("#in-visits", "20"); await o.page.click("#in-save"); await errOn(o.page, "#in-err"); await drawn(o.page);
    check("refused, inputs: the keyboard is on the reason, and it is in sight", (await focusOn(o.page)) === "#in-err" && await o.page.$eval("#in-err", (n) => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), await focusOn(o.page)); await o.ctx.close();
    // a late refusal does not pull the keyboard out of another person's box
    o = await open(browser, "#/incentive", ".inc-paid"); o.net.save_payout = [{ ms: 500, then: "refused" }]; await o.page.fill(BEE + ".inc-paid", "111000"); await o.page.click(BEE + ".inc-save"); await confirmOk(o.page); await o.page.focus(ANN + ".inc-paid"); await o.page.keyboard.press("Home"); await o.page.keyboard.type("5"); await errOn(o.page, BEE + ".inc-err"); await drawn(o.page); await o.page.keyboard.type("6");
    check("refused late, payout: who is typing for somebody else goes on typing", /^56/.test(await o.page.inputValue(ANN + ".inc-paid")), await o.page.inputValue(ANN + ".inc-paid")); await o.ctx.close();
  });

  await run("lost: a reason with no correction", async () => {
    const { page, ctx, ok } = await open(browser, "#/month", "#kpi"), id = "10000000-0000-4000-8000-000000000006";
    mock.marks[id] = { basis: "trade", seller: null, client_id: null, note: "Zz old reason" }; await page.click("#refresh"); await page.waitForFunction(() => !S.busy); await drawn(page);
    await tkOpen(page, "06"); check("a corrected ticket: nothing is said while a correction is chosen", !(await page.isVisible("#tk-back").catch(() => true)));
    await page.selectOption("#tk-basis", "");
    check("a corrected ticket, all choices taken away: it says what Save will do", (await text(page, "#tk-back")) === "Save counts this ticket by the rules again. The reason goes with the correction.", await text(page, "#tk-back"));
    await page.fill("#tk-note", "Zz new reason"); await page.click("#tk-save"); await drawn(page);
    check("and a new reason typed: not saved, and why", callsOf("mark_ticket").length === 0 && (await text(page, "#tk-err")) === "A reason is kept only with a correction. Choose what to correct, or empty the reason: Save then counts the ticket by the rules again." && (await page.inputValue("#tk-note")) === "Zz new reason" && mock.marks[id].note === "Zz old reason" && !(await page.isVisible("#tk-back")), await text(page, "#tk-err"));
    await page.fill("#tk-note", ""); check("the reason emptied: the sentence goes", !(await page.isVisible("#tk-err")));
    await page.click("#tk-save"); await page.waitForSelector("#tk-dialog", { state: "detached" }); check("and Save counts it by the rules again", !mock.marks[id] && /by the rules again/.test(await toastOn(page)));
    ok("a reason with no correction"); await ctx.close();
  });

  await run("lost: the undo bar goes with the screen", async () => {
    const bar = (page) => page.$(".kit-undo");
    let o = await open(browser, "#/inputs/2031-10", "#in-split"); await o.page.locator(".in-p-remove").first().click(); await o.page.waitForSelector(".kit-undo"); await o.page.click("#tab-year"); await confirmOk(o.page); await o.page.waitForSelector("#yr-months");
    check("undo, inputs: another screen: the bar is gone", !(await bar(o.page))); await o.ctx.close();
    o = await open(browser, "#/inputs/2031-10", "#in-split"); await o.page.locator(".in-p-remove").first().click(); await o.page.waitForSelector(".kit-undo"); await o.page.click("#in-month-prev"); await confirmOk(o.page); await o.page.waitForFunction(() => S.inMonth === "2031-09");
    check("undo, inputs: another month: the bar is gone", !(await bar(o.page))); await o.ctx.close();
    for (const [name, go] of [["another month", async (p) => { await p.click("#mgr-month-prev"); }], ["another screen", async (p) => { await p.click("#tab-month"); }]]) {
      o = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" }); await o.page.click("#mgr-edit-31"); await o.page.click("#mgr-copy"); await o.page.waitForSelector(".kit-undo"); await go(o.page); await confirmOk(o.page); await o.page.waitForFunction(() => !document.querySelector("#mgr-form")); await drawn(o.page);
      check("undo, managers: " + name + ": the bar is gone", !(await bar(o.page))); await o.ctx.close();
    }
  });
};
