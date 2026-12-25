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
    // the reading after it fails too (the one before the question came): the typing and the reason stay, and the figures are read when the screen is opened again
    net.save_payout = ["abort"]; net.month = [null, "abort"]; await page.click(BEE + ".inc-save"); await confirmOk(page); await drawn(page); await errOn(page, BEE + ".inc-err"); const n = callsOf("month").length;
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
    await page.click("#tab-inputs"); await page.waitForSelector("#in-visits"); net.save_month = [{ ms: 300, then: "never" }]; net.month = [null, { ms: 200, then: "refused" }];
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

  // the block of the question that says what somebody else has changed too: its words, and its rows (theirs → mine)
  const since = (page) => page.evaluate(() => { const b = document.querySelector(".kit-confirm .since:not(.kept)"), t = (n) => n.textContent.replace(/\s+/g, " ").trim(); return b ? { text: t(b.querySelector("p")), rows: [...b.querySelectorAll(".kit-change")].map((r) => t(r.querySelector("dt")) + ": " + t(r.querySelector("dd"))) } : { text: "", rows: [] }; });
  // the last part of it: what a colleague has changed and this save keeps
  const kept = (page) => page.$$eval(".kit-confirm .kept", (n) => n.map((x) => x.querySelector("p").textContent.replace(/\s+/g, " ").trim() + " " + [...x.querySelectorAll(".kit-change")].map((r) => (r.querySelector("dt").textContent + ": " + r.querySelector("dd").textContent).replace(/\s+/g, " ").trim()).join(" | ")).join());
  // the question from top to bottom: its sentences, and the names of its rows
  const order = (page) => page.$$eval(".kit-confirm :is(.kit-calm, dt)", (n) => n.map((x) => x.textContent.replace(/\s+/g, " ").trim().replace(/^This month was saved meanwhile by .*? \d\d:\d\d\./, "WHO")).join(" / "));
  const own = (page) => page.$$eval(".kit-confirm .kit-change", (n) => n.filter((x) => !x.closest(".since, .inc-after")).map((r) => (r.querySelector("dt").textContent + ": " + r.querySelector("dd").textContent).replace(/\s+/g, " ").trim()));
  const savedNote = (page) => page.waitForFunction(() => /Saved/.test((document.querySelector("#in-saved-note") || {}).textContent), null, { timeout: 3000 }).catch(() => {});
  const sends = (page) => callsOf("save_month").length;
  // what the service does with every save of the month (perf_save_month): the personal targets follow the store target and the shares
  const spread = () => { const i = mock.inputs["2031-10"]; let left = i.plan_uzs; i.sellers.forEach((r, k) => { r.plan_uzs = k < i.sellers.length - 1 ? Math.round(i.plan_uzs * r.share_pct / 100) : left; left -= r.plan_uzs; }); };

  await run("lost: a colleague at the same month, figures", async () => {
    const { page, net, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-visits"), mine = () => mock.inputs["2031-10"];
    const other = (x) => Object.assign(mine(), { updated_by: "Zz Other", updated_at: "2031-10-17T07:45:00Z" }, x), seen = () => page.$eval("#in-saved-note", (n) => n.textContent.trim());
    // typed by one of the two only: nothing is asked, and nobody's figure is lost
    other({ visits: 77, visits_appointment: 9 }); let n = callsOf("month").length;
    await page.fill("#in-note", "Zz mine"); await page.click("#in-save"); await savedNote(page);
    let sent = callsOf("save_month").pop();
    check("month: a colleague's figures are read before the save and sent as they are", callsOf("month").length === n + 1 && !!sent && sent.inputs.visits === 77 && sent.inputs.visits_appointment === 9 && sent.inputs.note === "Zz mine" && mine().visits === 77 && (await page.inputValue("#in-visits")) === "77" && (await asks(page)) === 0, JSON.stringify(sent && sent.inputs.visits) + " " + (callsOf("month").length - n));
    // typed by both: listed, with the name and the time
    n = sends(page); other({ visits: 88 }); await page.fill("#in-visits", "16"); await page.click("#in-save"); await page.waitForSelector(".kit-confirm", { timeout: 2000 }).catch(() => {});
    let q = (await asks(page)) ? await confirmInfo(page) : { title: "" }, s = await since(page);
    check("month: a figure both have changed is asked about: theirs, mine, who and when", q.title === "Save the inputs for October 2031?" && /Zz Other, 17 Oct 2031 12:45/.test(s.text) && /Another value was saved for this\. If you save, yours replaces it:$/.test(s.text) && s.rows.join() === "Visits to the boutique: 88→16" && (await own(page)).length === 0 && (await kept(page)) === "" && sends(page) === n, JSON.stringify([q.title, s]));
    if (await asks(page)) await confirmCancel(page);
    check("month: Cancel sends nothing, the typing stays, and the page says who saved last", sends(page) === n && (await page.inputValue("#in-visits")) === "16" && /Zz Other/.test(await text(page, "#inputs-saved")) && (await page.isEnabled("#in-save")) && (await focusOn(page)) === "#in-save", await focusOn(page));
    await page.evaluate(() => setLang("ru")); await page.click("#in-save"); await page.waitForSelector(".kit-confirm", { timeout: 2000 }).catch(() => {}); s = await since(page);
    check("month, RU: Save again still says so, in Russian", /Zz Other, 17 окт 2031 12:45\. Для этой строки сохранили другое значение\. Если сохранить, ваше его заменит:$/.test(s.text) && !/[A-Za-z]{4}/.test(s.text.replace("Zz Other", "")) && !/—/.test(s.text) && s.rows.join() === "Визиты в бутик: 88→16", JSON.stringify(s));
    if (await asks(page)) await confirmOk(page); await page.waitForFunction(() => /Сохранено/.test(document.querySelector("#in-saved-note").textContent), null, { timeout: 3000 }).catch(() => {}); await page.evaluate(() => setLang("en"));
    check("month: Save puts mine in place, and leaves the rest of theirs", mine().visits === 16 && mine().visits_appointment === 9 && mine().note === "Zz mine");
    // all kinds of figures in one question; the target stands in it once, with its currency
    other({ plan_uzs: 240000000, fx: 12500, note: "Zz theirs", plan_tickets: 7 }); await page.fill("#in-plan", "230000000"); await page.fill("#in-fx", "12600"); await page.fill("#in-note", "Zz again"); await page.click("#in-save"); await page.waitForSelector(".kit-confirm"); s = await since(page);
    check("month: target, rate and note, each changed by both", (await confirmInfo(page)).title === "Save the targets for October 2031?" && /Other values were saved for these\. If you save, yours replace them:$/.test(s.text) && s.rows.join(" | ") === "Store target: 240 000 000 so'm→230 000 000 so'm | USD rate for the month: 12 500→12 600 | Note: Zz theirs→Zz again" && (await own(page)).length === 0, JSON.stringify([s, await own(page)]));
    check("month: what only the colleague has changed is named too, and that it is kept", (await kept(page)) === "This was saved meanwhile too, and stays: Planned tickets: 5→7" && s.rows.length === 3, JSON.stringify([await kept(page), s.rows]));
    await confirmCancel(page); other({ plan_tickets: 8, visits_appointment: 3 }); await page.evaluate(() => setLang("ru")); await page.click("#in-save"); await page.waitForSelector(".kit-confirm");
    check("month, RU: two such changes", (await kept(page)) === "Это тоже сохранено за это время и останется: Плановое число чеков: 5→8 | из них по записи: 9→3", await kept(page)); await confirmCancel(page); await page.evaluate(() => setLang("en"));
    await page.fill("#in-plan", "240000000"); await page.fill("#in-fx", "12500"); await page.fill("#in-note", "Zz theirs");
    // the same as the colleague's by now: nothing of one's own is left
    n = sends(page); const m = callsOf("month").length; await page.click("#in-save"); await drawn(page);
    check("month: typed back to what is on file: said, nothing asked, nothing sent", (await seen()) === "Nothing has changed." && sends(page) === n && callsOf("month").length === m && (await asks(page)) === 0, await seen());
    other({ visits: 20 }); await page.fill("#in-visits", "20"); await page.click("#in-save"); await page.waitForFunction(() => /file/.test(document.querySelector("#in-saved-note").textContent), null, { timeout: 2000 }).catch(() => {});
    check("month: a colleague has saved the very same: said, and nothing is sent", (await seen()) === "This is already on file. Nothing was sent." && sends(page) === n && (await asks(page)) === 0 && !(await page.evaluate(() => inputsDirty())), await seen());
    await page.evaluate(() => setLang("ru")); check("month, RU: the same", (await seen()) === "Это уже сохранено. Ничего не отправлено.", await seen()); await page.evaluate(() => setLang("en"));
    // the second reading fails: said, nothing sent, nothing lost
    net.month = ["abort"]; await page.fill("#in-visits", "21"); await page.click("#in-save"); await errOn(page, "#in-err");
    check("month: it cannot be read again: said that nothing was saved, the typing stays, the keyboard is on the reason", (await text(page, "#in-err")) === "No connection. Check the Wi-Fi and try again. Nothing was saved." && sends(page) === n && (await page.inputValue("#in-visits")) === "21" && (await focusOn(page)) === "#in-err" && (await page.isEnabled("#in-save")), await text(page, "#in-err"));
    await page.evaluate(() => setLang("ru")); check("month, RU: it cannot be read again", (await text(page, "#in-err")) === "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз. Ничего не сохранено.", await text(page, "#in-err")); await page.evaluate(() => setLang("en"));
    await page.click("#in-save"); await savedNote(page); check("month: Save again saves it", mine().visits === 21 && mine().fx === 12500 && mine().note === "Zz theirs");
    // the answer is lost and somebody else was there first: the next Save says so too
    other({ visits: 21 }); net.save_month = [{ ms: 150, then: "never" }]; await page.fill("#in-visits", "30"); await page.click("#in-save"); await page.waitForTimeout(100); other({ visits: 55 }); await errOn(page, "#in-err"); await page.click("#in-save"); await page.waitForSelector(".kit-confirm", { timeout: 2000 }).catch(() => {});
    check("month: not saved, and changed by somebody else meanwhile: the next Save asks", (await since(page)).rows.join() === "Visits to the boutique: 55→30", JSON.stringify(await since(page))); if (await asks(page)) await confirmCancel(page);
    ok("a colleague at a month"); await ctx.close();
  });

  await run("lost: a colleague at the same month, the split", async () => {
    const mine = () => mock.inputs["2031-10"], row = (s) => mine().sellers.find((x) => x.seller === s), R = (k) => "#in-split tbody tr:nth-child(" + k + ") ", split = () => mine().sellers.map((x) => [x.seller, x.share_pct, x.commission, x.eligible].join()).join(" | ");
    let { page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split");
    // mine: the shares; theirs: the target and a tick
    mine().plan_uzs = 240000000; spread(); row("Zz Bee").eligible = false; await page.fill(R(1) + ".in-p-share", "70"); await page.fill(R(2) + ".in-p-share", "30"); await page.click("#in-save"); await page.waitForSelector(".kit-confirm");
    check("split: the colleague's tick is named, and the store target is in the sentence, not said twice", (await kept(page)) === "This was saved meanwhile too, and stays: Eligible for programmes: Zz Bee: yes→no", await kept(page));
    check("split: only mine is listed, against what is on file now", (await own(page)).join(" | ") === "Target split: Zz Ann: 75%, 180 000 000 so'm→70%, 168 000 000 so'm | Target split: Zz Bee: 25%, 60 000 000 so'm→30%, 72 000 000 so'm", (await own(page)).join(" | "));
    await confirmOk(page); await savedNote(page); check("split: my shares are saved with the colleague's target and tick", mine().plan_uzs === 240000000 && split() === "Zz Ann,70,true,true | Zz Bee,30,false,false", split() + mine().plan_uzs);
    // mine: a tick; theirs: the shares, and a person more
    row("Zz Ann").share_pct = 50; mine().sellers.push({ seller: "Zz Cee", person_id: mock.PEOPLE[2].person_id, share_pct: 20, plan_uzs: 48000000, commission: true, eligible: true, programme_counts: {}, paid_uzs: null });
    await page.click(R(1) + ".in-p-elig"); await page.click("#in-save"); await page.waitForSelector(".kit-confirm");
    check("split: a tick of mine goes with the colleague's shares and people", (await own(page)).join() === "Eligible for programmes: Zz Ann: yes→no", (await own(page)).join());
    await confirmOk(page); await savedNote(page); check("split: and so it is saved", split() === "Zz Ann,50,true,false | Zz Bee,30,false,false | Zz Cee,20,true,true", split());
    // both: the shares
    row("Zz Ann").share_pct = 45; row("Zz Bee").share_pct = 35; spread(); mine().updated_by = "Zz Other"; await page.fill(R(1) + ".in-p-share", "60"); await page.fill(R(3) + ".in-p-share", "10"); await page.click("#in-save"); await page.waitForSelector(".kit-confirm"); let s = await since(page);
    check("split: shares both have changed are named, the others stand below", /Zz Other/.test(s.text) && s.rows.join(" | ") === "Target split: Zz Ann: 45%, 108 000 000 so'm→60%, 144 000 000 so'm | Target split: Zz Bee: 35%, 84 000 000 so'm→30%, 72 000 000 so'm" && (await own(page)).join() === "Target split: Zz Cee: 20%, 48 000 000 so'm→10%, 24 000 000 so'm", JSON.stringify([s.rows, await own(page)])); await confirmCancel(page);
    // theirs: the target emptied, so my split has nothing to stand on: said before anything is asked
    const n = callsOf("save_month").length; mine().plan_uzs = null; mine().sellers = []; await page.click("#in-save"); await errOn(page, "#in-err");
    check("split: it no longer goes with what is on file: said, nothing asked, nothing sent", /^Set the store target before/.test(await text(page, "#in-err")) && (await asks(page)) === 0 && callsOf("save_month").length === n && (await focusOn(page)) === "#in-plan" && (await page.isEnabled("#in-save")), await text(page, "#in-err") + await focusOn(page));
    ok("a colleague at a split"); await ctx.close();
    // a tick for a person who is no longer in the split on file: mine is not dropped without a word
    ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split")); await page.click(R(2) + ".in-p-comm"); mine().sellers = [Object.assign(row("Zz Ann"), { share_pct: 100 })]; spread(); await page.click("#in-save"); await page.waitForSelector(".kit-confirm", { timeout: 2000 }).catch(() => {});
    check("split: a person I ticked has gone from the split meanwhile: asked", (await since(page)).rows.join(" | ") === "Target split: Zz Ann: 100%, 200 000 000 so'm→75%, 150 000 000 so'm | Target split: Zz Bee: 25%, 50 000 000 so'm", JSON.stringify([await since(page), await own(page)])); if (await asks(page)) await confirmCancel(page);
    ok("a person gone from the split"); await ctx.close();
    // a month with typed targets, given a split by somebody else while only a figure was typed here
    mock.seedLegacy("2031-10"); ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-visits", { keepMock: true })); await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); }); mock.seedLegacy("2031-10"); await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); }); await page.waitForSelector("#in-convert");
    mine().sellers = [{ seller: "Zz Ann", person_id: mock.PEOPLE[0].person_id, share_pct: 100, plan_uzs: 100000000, commission: true, eligible: true, programme_counts: {}, paid_uzs: null }]; await page.fill("#in-visits", "12"); await page.click("#in-save"); await savedNote(page);
    check("split: made by somebody else on a month of typed targets: it stays", split() === "Zz Ann,100,true,true" && mine().visits === 12, split()); ok("typed targets"); await ctx.close(); mock.reset();
  });

  // A personal target stands on the store target and on the shares, and somebody else may have saved either while it was typed here:
  // the question then says what was taken over and whose target comes out as another sum than the one on the screen.
  await run("lost: a colleague moves the personal targets", async () => {
    const mine = () => mock.inputs["2031-10"], R = (k) => "#in-split tbody tr:nth-child(" + k + ") ", at = (page, k) => page.inputValue(R(k) + ".in-p-target");
    const other = (x) => { Object.assign(mine(), { updated_by: "Zz Other", updated_at: "2031-10-17T07:45:00Z" }, x); spread(); }, share = (...p) => mine().sellers.map((s, k) => Object.assign({}, s, { share_pct: p[k] }));
    const saved = () => mine().sellers.map((x) => [x.seller, x.share_pct, x.plan_uzs].join()).join(" | "), ask = async (page) => { await page.click("#in-save"); await page.waitForSelector(".kit-confirm", { timeout: 2000 }).catch(() => {}); return { s: await since(page), all: await page.$$eval(".kit-confirm .since:not(.kept) p", (n) => n.map((x) => x.textContent.replace(/\s+/g, " ").trim()).join(" ")), own: await own(page) }; };
    // mine: two personal targets; theirs: the store target
    let { page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split");
    await page.fill(R(1) + ".in-p-target", "140000000"); await page.fill(R(2) + ".in-p-target", "60000000"); await page.press(R(2) + ".in-p-target", "Tab"); other({ plan_uzs: 300000000 }); let q = await ask(page);
    check("personal targets: the changed shares are listed with their sums, before and after", q.own.join(" | ") === "Target split: Zz Ann: 75%, 225 000 000 so'm→70%, 210 000 000 so'm | Target split: Zz Bee: 25%, 75 000 000 so'm→30%, 90 000 000 so'm", q.own.join(" | "));
    check("personal targets: the store target was taken from the file: said, with who and when", /Zz Other, 17 Oct 2031 12:45\. The store target is now 300 000 000 so'm, not 200 000 000 so'm\. That changes these personal targets:$/.test(q.all) && !/both changed/.test(q.all), q.all);
    check("personal targets: each person's, on the screen and as it will be saved", q.s.rows.join(" | ") === "Zz Ann: on your screen 140 000 000 so'm→will be saved 210 000 000 so'm | Zz Bee: on your screen 60 000 000 so'm→will be saved 90 000 000 so'm", JSON.stringify(q.s.rows));
    await confirmCancel(page); await page.evaluate(() => setLang("ru")); mine().plan_uzs = 250000000; spread(); q = await ask(page);
    check("personal targets, RU: the same in Russian, from what the screen shows by then", /План магазина теперь 250 000 000 сум, а не 300 000 000 сум\. От этого меняются личные планы:$/.test(q.all) && q.s.rows.join(" | ") === "Zz Ann: на вашем экране 210 000 000 сум→будет сохранено 175 000 000 сум | Zz Bee: на вашем экране 90 000 000 сум→будет сохранено 75 000 000 сум" && !/[A-Za-z]{4}/.test(q.all.replace("Zz Other", "")) && !/—/.test(q.all), JSON.stringify([q.all, q.s.rows]));
    // on the narrowest phone: nothing sticks out, and no sum is broken over two lines
    for (const w of [360, 390]) { await page.setViewportSize({ width: w, height: 740 }); const bad = await page.evaluate(() => { const d = document.querySelector(".kit-confirm"), b = d.querySelector(".kit-dlg-body"), out = []; if (b.scrollWidth > b.clientWidth) out.push("wide");
      for (const n of d.querySelectorAll(".kit-change-was, .kit-change-new, .since p")) { const t = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); while (t.nextNode()) for (const m of t.currentNode.data.matchAll(/\d[\d\s]*\d(\s(so'm|сум))?/g)) { const g = document.createRange(); g.setStart(t.currentNode, m.index); g.setEnd(t.currentNode, m.index + m[0].length); if (new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push(m[0]); } } return out; });
      check(`personal targets ${w}: the question fits, and a sum stands on one line`, bad.length === 0, bad.join(" | ")); }
    await page.setViewportSize(W); await confirmOk(page); await page.waitForFunction(() => /Сохранено/.test(document.querySelector("#in-saved-note").textContent)); check("personal targets: saved as the question says", saved() === "Zz Ann,70,175000000 | Zz Bee,30,75000000", saved());
    ok("personal targets, the store target"); await ctx.close();
    // after Cancel the screen shows them already, so the sentence about the personal targets has nothing to say: they are named as kept
    ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split")); await page.fill("#in-plan", "300000000"); mine().sellers[1].commission = true; other({ sellers: share(60, 40) }); mine().sellers[1].commission = false; q = await ask(page);
    check("kept: the shares are in the sentence about the personal targets, and so not said twice", /The shares are now Zz Ann 60%, Zz Bee 40%/.test(q.all) && !/Target split/.test(await kept(page)) && (await order(page)).includes("The personal targets and the incentive estimate follow at once. Your changes: / Store target"), JSON.stringify([q.all, await kept(page), await order(page)]));
    await confirmCancel(page); q = await ask(page);
    check("kept: after Cancel the shares saved by somebody else are named still", q.all === "" && (await kept(page)).endsWith("This stays as saved: Target split: Zz Ann: 75%→60% | Target split: Zz Bee: 25%→40%"), JSON.stringify([q.all, await kept(page)]));
    // the store target theirs, then after Cancel the shares: both are said
    await confirmCancel(page); await page.fill("#in-plan", String(mine().plan_uzs)); await page.click(R(1) + ".in-p-comm"); other({ plan_uzs: 260000000 }); q = await ask(page); await confirmCancel(page); other({ sellers: share(50, 50) }); q = await ask(page);
    check("kept: a store target taken over earlier is named beside shares taken over now", /The shares are now Zz Ann 50%, Zz Bee 50%/.test(q.all) && !/store target is now/.test(q.all) && /Store target: 200 000 000 so'm→260 000 000 so'm/.test(await kept(page)), JSON.stringify([q.all, await kept(page)]));
    await confirmCancel(page); await ctx.close();
    // a person they have added, with both ticks off: said, for nothing on the screen had it
    ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split")); await page.fill("#in-visits", "21"); other({ visits: 30 }); mine().sellers = share(60, 20).concat({ seller: "Zz Cee", person_id: mock.PEOPLE[2].person_id, share_pct: 20, plan_uzs: 0, commission: false, eligible: false, programme_counts: {}, paid_uzs: null }); mine().sellers[1].commission = true; mine().sellers[1].eligible = true; spread(); await ask(page);
    check("kept: a person added by somebody else: the ticks that are off are named", /Commission applies: Zz Cee: no \| Eligible for programmes: Zz Cee: no$/.test(await kept(page)), await kept(page)); await confirmCancel(page); await ctx.close();
    // a tick of theirs for a person I take out of the split: it is not kept
    ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split")); await page.fill("#in-plan", "300000000"); other({ visits_appointment: 9 }); mine().sellers[1].eligible = false; mine().sellers[0].commission = false; q = await ask(page);
    check("kept: ticks of theirs, each with the person", /Commission applies: Zz Ann: yes→no \| Eligible for programmes: Zz Bee: yes→no$/.test(await kept(page)), await kept(page));
    await confirmCancel(page); await page.click(R(2) + ".in-p-remove"); await page.fill(R(1) + ".in-p-share", "100"); q = await ask(page);
    check("kept: not said of a person who is taken out here", /Commission applies: Zz Ann/.test(await kept(page)) && !/Zz Bee/.test(await kept(page)) && /Target split: Zz Bee: .*removed from the split/.test(q.own.join(" | ")), JSON.stringify([await kept(page), q.own])); await confirmCancel(page); await ctx.close();
    // the other way round: mine the store target, theirs the shares
    ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split")); await page.fill("#in-plan", "300000000"); other({ sellers: share(50, 50) }); q = await ask(page);
    check("personal targets: the shares were taken from the file: said, with the shares", /The shares are now Zz Ann 50%, Zz Bee 50%\. That changes these personal targets:$/.test(q.all) && !/store target is now/.test(q.all) && q.own.join() === "Store target: 200 000 000 so'm→300 000 000 so'm"
      && q.s.rows.join(" | ") === "Zz Ann: on your screen 225 000 000 so'm→will be saved 150 000 000 so'm | Zz Bee: on your screen 75 000 000 so'm→will be saved 150 000 000 so'm", JSON.stringify([q.all, q.s.rows, q.own]));
    await confirmOk(page); await savedNote(page); check("personal targets: and so it is saved", saved() === "Zz Ann,50,150000000 | Zz Bee,50,150000000" && mine().plan_uzs === 300000000, saved());
    // both have typed the store target, theirs are other people too
    await page.fill("#in-plan", "400000000"); other({ plan_uzs: 320000000, sellers: [share(60)[0], Object.assign({}, mine().sellers[1], { seller: "Zz Cee", person_id: mock.PEOPLE[2].person_id, share_pct: 40 })] }); q = await ask(page);
    check("personal targets: somebody came into the split and somebody left it", q.s.rows.join(" | ") === "Store target: 320 000 000 so'm→400 000 000 so'm | Zz Ann: on your screen 200 000 000 so'm→will be saved 240 000 000 so'm | Zz Cee: not on your screen→will be saved 160 000 000 so'm | Zz Bee: on your screen 200 000 000 so'm→removed from the split" && q.own.length === 0
      && /Another value was saved for this\. If you save, yours replaces it:.*The shares are now Zz Ann 60%, Zz Cee 40%\. That changes these personal targets:$/.test(q.all), JSON.stringify([q.all, q.s.rows, q.own]));
    ok("personal targets, the shares"); await ctx.close();
    // only the store target is another one, the shares are nobody's change: no list of people
    ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split")); await page.fill("#in-plan", "300000000"); q = await ask(page);
    check("personal targets: my store target alone: its row, as before", q.own.join() === "Store target: 200 000 000 so'm→300 000 000 so'm" && !(await page.$(".since")), JSON.stringify(q)); await confirmCancel(page); await page.fill("#in-plan", "200000000");
    await page.click(R(1) + ".in-p-elig"); other({ plan_uzs: 260000000 }); q = await ask(page);
    check("personal targets: their store target alone, a tick of mine: said in a sentence, without the list", /The store target is now 260 000 000 so'm, not 200 000 000 so'm\. The personal targets follow it\.$/.test(q.all) && q.s.rows.length === 0 && q.own.join() === "Eligible for programmes: Zz Ann: yes→no", JSON.stringify(q)); await confirmCancel(page); await page.click(R(1) + ".in-p-elig");
    await page.fill("#in-visits", "21"); other({ plan_uzs: 280000000 }); await page.click("#in-save"); await savedNote(page); check("personal targets: nothing of mine is in the targets: nothing is asked", mine().visits === 21 && mine().plan_uzs === 280000000 && (await asks(page)) === 0);
    // the very shares I have typed are on file by now, under another store target: my sums come out otherwise, so it is asked
    await page.fill(R(1) + ".in-p-target", "140000000"); await page.fill(R(2) + ".in-p-target", "140000000"); await page.fill("#in-visits", "22"); other({ plan_uzs: 300000000, sellers: share(50, 50) }); q = await ask(page);
    check("personal targets: the same shares under another store target: asked", q.s.rows.join(" | ") === "Zz Ann: on your screen 140 000 000 so'm→will be saved 150 000 000 so'm | Zz Bee: on your screen 140 000 000 so'm→will be saved 150 000 000 so'm" && q.own.length === 0, JSON.stringify(q)); if (await asks(page)) await confirmCancel(page);
    // both have typed the very same store target, theirs with other shares: the sums on my screen are not those on file
    await page.evaluate(() => { S.form = null; renderAll(); }); await page.fill("#in-plan", "360000000"); await page.fill("#in-visits", "23"); other({ plan_uzs: 360000000, sellers: share(70, 30) }); q = await ask(page);
    check("personal targets: the same store target with other shares: asked", /The shares are now Zz Ann 70%, Zz Bee 30%\. That changes these personal targets:$/.test(q.all) && q.s.rows.length === 2 && q.own.length === 0, JSON.stringify(q)); if (await asks(page)) await confirmCancel(page);
    ok("personal targets, the store target alone"); await ctx.close();
    // not saved, and somebody else's target is on file by then: the reason says what the screen shows from here on
    let net; ({ page, net, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split")); await page.fill(R(1) + ".in-p-target", "140000000"); await page.fill(R(2) + ".in-p-target", "60000000"); await ask(page);
    net.save_month = ["abort"]; other({ plan_uzs: 300000000 }); await confirmOk(page); await errOn(page, "#in-err"); const why = await text(page, "#in-err");
    check("personal targets: not saved, and moved by somebody else meanwhile: said with the reason", /^No connection\..* The store target is now 300 000 000 so'm, not 200 000 000 so'm\. That changes these personal targets: Zz Ann: now 210 000 000 so'm\. Zz Bee: now 90 000 000 so'm\.$/.test(why) && (await at(page, 1)) === "210 000 000", why);
    await page.evaluate(() => setLang("ru")); check("personal targets, RU: the same", /План магазина теперь 300 000 000 сум, а не 200 000 000 сум\. От этого меняются личные планы: Zz Ann: теперь 210 000 000 сум\. Zz Bee: теперь 90 000 000 сум\.$/.test(await text(page, "#in-err")), await text(page, "#in-err"));
    ok("personal targets, not saved"); await ctx.close();
    // a month of typed targets: my store target alone leaves them; split by shares by somebody else meanwhile, they follow it
    ({ page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-visits")); mock.seedLegacy("2031-10"); mine().sellers[1] = Object.assign(mine().sellers[1], { seller: "Zz Bee", commission: true }); await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); }); await page.waitForSelector("#in-convert"); await page.fill("#in-plan", "300000000");
    other({ sellers: [0, 1].map((k) => ({ seller: ["Zz Ann", "Zz Bee"][k], person_id: mock.PEOPLE[k].person_id, share_pct: [60, 40][k], commission: true, eligible: true, programme_counts: {}, paid_uzs: null })) }); q = await ask(page);
    check("personal targets: typed ones, turned into shares by somebody else: said, and listed", /The month is now split by shares: Zz Ann 60%, Zz Bee 40%\. That changes these personal targets:$/.test(q.all) && q.s.rows.join(" | ") === "Zz Ann: on your screen 60 000 000 so'm→will be saved 180 000 000 so'm | Zz Bee: on your screen 40 000 000 so'm→will be saved 120 000 000 so'm", JSON.stringify(q));
    await confirmOk(page); await savedNote(page); check("personal targets: and so they are saved", saved() === "Zz Ann,60,180000000 | Zz Bee,40,120000000", saved()); ok("personal targets, typed ones"); await ctx.close(); mock.reset();
  });

  // The box that is wrong is held in the form with the reason, not on the page: drawn again, both are there.
  await run("lost: a wrong box stays marked", async () => {
    const R = (k) => "#in-split tbody tr:nth-child(" + k + ") ", bad = (page) => page.$$eval('main [aria-invalid="true"]', (n) => n.map((x) => x.id || x.className.split(" ").pop() + (x.closest("tr") ? "@" + [...x.closest("tbody").children].indexOf(x.closest("tr")) : "")).join());
    const why = async (page, sel) => (await page.$eval(sel, (n) => (n.hidden ? "" : n.textContent))), turned = async (page) => { await page.setViewportSize({ width: 390, height: 844 }); await drawn(page); const a = await bad(page); await page.setViewportSize(W); await drawn(page); return [a, await bad(page)].join(" / "); };
    let { page, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-split");
    mock.inputs["2031-09"] = JSON.parse(JSON.stringify(mock.inputs["2031-10"])); await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); }); await page.waitForSelector("#in-copy");
    const TEXT = "Check the figures marked.";
    await page.fill("#in-visits", "abc"); await page.fill("#in-fx", "12"); await page.click("#in-save");
    check("marks, Inputs: the wrong boxes and the reason", (await bad(page)) === "in-visits,in-fx" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.evaluate(() => setLang("ru")); check("marks, Inputs: another language takes nothing", (await bad(page)) === "in-visits,in-fx" && (await why(page, "#in-err")) === "Проверьте отмеченные значения.", await bad(page)); await page.evaluate(() => setLang("en"));
    check("marks, Inputs: turned to a phone's width and back", (await turned(page)) === "in-visits,in-fx / in-visits,in-fx");
    await page.click(R(2) + ".in-p-remove"); check("marks, Inputs: Remove on a person leaves them", (await bad(page)) === "in-visits,in-fx" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.click("#in-copy"); check("marks, Inputs: so does Copy last month", (await bad(page)) === "in-visits,in-fx" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.fill("#in-visits", "20"); check("marks, Inputs: typed in, the mark goes, the reason stays for the other", (await bad(page)) === "in-fx" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.fill("#in-fx", "12500"); check("marks, Inputs: the last one typed in, the reason goes too", (await bad(page)) === "" && (await why(page, "#in-err")) === "", await why(page, "#in-err"));
    await page.evaluate(() => renderAll()); check("marks, Inputs: and nothing of them comes back", (await bad(page)) === "" && (await why(page, "#in-err")) === "");
    // in the split the mark goes with the row, not with its number
    await page.fill(R(1) + ".in-p-share", "40"); await page.fill(R(2) + ".in-p-share", "60"); await page.click("#in-add"); await page.fill(R(3) + ".in-p-share", "0,001"); await page.click("#in-save");
    check("marks, split: the share that cannot be read and the row with no person", (await bad(page)) === "in-p-person@2,in-p-share@2" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.click(R(1) + ".in-p-remove"); check("marks, split: a row over it removed, they go up with theirs", (await bad(page)) === "in-p-person@1,in-p-share@1" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.selectOption(R(2) + ".in-p-person", mock.PEOPLE[2].person_id); check("marks, split: a person chosen, that mark goes", (await bad(page)) === "in-p-share@1" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.click(R(2) + ".in-p-remove"); check("marks, split: the marked row removed, the reason goes with it", (await bad(page)) === "" && (await why(page, "#in-err")) === "", await why(page, "#in-err"));
    await page.click(".kit-undo .kit-undo-btn"); await page.waitForFunction(() => document.querySelectorAll("#in-split tbody tr").length === 2); check("marks, split: Undo brings the row back as it was, marked", (await bad(page)) === "in-p-share@1" && (await why(page, "#in-err")) === TEXT, await bad(page));
    await page.fill(R(2) + ".in-p-target", "80000000"); check("marks, split: a personal target typed gives the share: right again, the mark goes", (await bad(page)) === "" && (await why(page, "#in-err")) === "", await bad(page) + await page.inputValue(R(2) + ".in-p-share"));
    // refused by the service for one figure
    await page.evaluate(() => { S.form = null; renderAll(); }); await page.fill("#in-appt", "90"); await page.click("#in-save"); await errOn(page, "#in-err"); await page.evaluate(() => setLang("ru")); check("marks, Inputs: what the service refuses a figure for stays marked too", (await bad(page)) === "in-appt" && (await why(page, "#in-err")) === "Визитов по записи не может быть больше, чем визитов всего.", await bad(page));
    // a figure typed with dots is written anew when its box is left: it is the same figure, so it stays marked
    await page.evaluate(() => { setLang("en"); S.form = null; renderAll(); }); await page.fill("#in-plan-large-uzs", "900.000.000"); await page.press("#in-plan-large-uzs", "Enter"); await errOn(page, "#in-err"); await page.focus("#in-note"); await page.evaluate(() => setLang("ru"));
    check("marks, Inputs: a figure written anew by its box stays marked", (await page.inputValue("#in-plan-large-uzs")) === "900 000 000" && (await bad(page)) === "in-plan-large-uzs" && (await why(page, "#in-err")) !== "", await page.inputValue("#in-plan-large-uzs") + " " + await bad(page));
    ok("marks, Inputs"); await ctx.close();
    // a payout: Refresh, a phone turned, another person's row left alone
    ({ page, ctx, ok } = await open(browser, "#/incentive/2031-10", ".inc-paid")); await page.fill(BEE + '.inc-count[data-key="focus"]', "x"); await page.fill(BEE + ".inc-paid", "y"); await page.click(BEE + ".inc-save");
    const two = await bad(page), said = TEXT; check("marks, payout: the count and Paid", two.split(",").length === 2 && (await why(page, BEE + ".inc-err")) === said, two);
    await page.click("#refresh"); await page.waitForFunction(() => /^Refresh$/.test(document.querySelector("#refresh").textContent)); await drawn(page); check("marks, payout: Refresh leaves them", (await bad(page)) === two && (await why(page, BEE + ".inc-err")) === said, await bad(page));
    check("marks, payout: turned to a phone's width and back", (await turned(page)) === two + " / " + two);
    await page.fill(BEE + '.inc-count[data-key="focus"]', "1"); await page.fill(BEE + ".inc-paid", "100000"); check("marks, payout: typed in, they go, and the reason with the last", (await bad(page)) === "" && (await why(page, BEE + ".inc-err")) === "", await why(page, BEE + ".inc-err"));
    ok("marks, payout"); await ctx.close();
    // a manager's card: lines come and go under the marks
    ({ page, ctx, ok } = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" })); await page.click("#mgr-edit-31"); await page.fill("#mgr-f-bonus", "abc"); await page.fill("#mgr-l1-max", "z"); await page.click("#mgr-save");
    const M = "Check the fields marked."; check("marks, card: the wrong boxes and the reason", (await bad(page)) === "mgr-f-bonus,mgr-l1-max" && (await why(page, "#mgr-err")) === M, await bad(page));
    check("marks, card: turned to a phone's width and back", (await turned(page)) === "mgr-f-bonus,mgr-l1-max / mgr-f-bonus,mgr-l1-max");
    await page.click("#mgr-line-add"); check("marks, card: Add a line leaves both", (await bad(page)) === "mgr-f-bonus,mgr-l1-max" && (await why(page, "#mgr-err")) === M, await bad(page) + await why(page, "#mgr-err"));
    await page.click("#mgr-l0-remove"); check("marks, card: a line over it removed, the mark goes up with its line", (await bad(page)) === "mgr-f-bonus,mgr-l0-max" && (await why(page, "#mgr-err")) === M, await bad(page));
    await page.fill("#mgr-f-bonus", "500"); check("marks, card: typed in, the mark goes, the reason stays for the other", (await bad(page)) === "mgr-l0-max" && (await why(page, "#mgr-err")) === M, await bad(page));
    await page.selectOption("#mgr-l0-kind", "new_clients"); check("marks, card: another rule has no such box: the reason goes", (await bad(page)) === "" && (await why(page, "#mgr-err")) === "", await bad(page) + await why(page, "#mgr-err"));
    ok("marks, card"); await ctx.close();
    // a rule
    ({ page, ctx, ok } = await open(browser, "#/rules", "#ws-form")); await page.selectOption("#ws-kind", "note"); await page.fill("#ws-pattern", "zz"); await page.click("#ws-add"); await page.evaluate(() => setLang("ru"));
    check("marks, rule: another language takes nothing", (await bad(page)) === "ws-pattern" && /3/.test(await why(page, "#ws-err")), await bad(page) + await why(page, "#ws-err")); await page.fill("#ws-pattern", "zzword"); check("marks, rule: typed in, mark and reason go", (await bad(page)) === "" && (await why(page, "#ws-err")) === "", await why(page, "#ws-err"));
    ok("marks, rule"); await ctx.close();
  });

  await run("lost: a way out while the month is read", async () => {
    const { page, net, ctx, ok } = await open(browser, "#/inputs/2031-10", "#in-visits"), mine = () => mock.inputs["2031-10"];
    net.month = [400]; await page.fill("#in-visits", "20"); await page.click("#in-save"); await page.waitForTimeout(60); check("while it is read: the button says so and the boxes are off", /Checking/.test(await text(page, "#in-save")) && await page.isDisabled("#in-visits"), await text(page, "#in-save"));
    await page.click("#tab-year"); await page.waitForSelector("#yr-months"); check("a way out waits for the reading and the save, without a question", mine().visits === 20 && (await asks(page)) === 0);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-visits"); net.month = [400]; mine().visits = 60; await page.fill("#in-visits", "25"); await page.click("#in-save"); await page.waitForTimeout(60); await page.click("#tab-year"); await page.waitForSelector(".kit-confirm"); await confirmCancel(page); await drawn(page);
    check("a way out waits, a question comes, Cancel: the person stays with the typing", (await page.evaluate(() => S.screen)) === "inputs" && (await page.inputValue("#in-visits")) === "25" && mine().visits === 60, await page.evaluate(() => S.screen));
    net.month = [400]; await page.click("#in-save"); await page.waitForTimeout(60); await page.click("#tab-year"); await page.waitForSelector(".kit-confirm"); await confirmOk(page); await page.waitForSelector("#yr-months"); check("a way out waits, a question comes, Save: saved, and it goes on", mine().visits === 25);
    // the tool locks while it is read, or while the question stands there: nothing is sent and nothing comes up
    for (const at of ["reading", "question"]) { const o = await open(browser, "#/inputs/2031-10", "#in-visits"), k = callsOf("save_month").length; mock.inputs["2031-10"].visits = 61; if (at === "reading") o.net.month = [300];
      await o.page.fill("#in-visits", "26"); await o.page.click("#in-save"); if (at === "question") await o.page.waitForSelector(".kit-confirm"); else await o.page.waitForTimeout(60); await o.page.evaluate(() => lockNow()); await o.page.waitForTimeout(500);
      check(`locked, ${at}: nothing is sent, nothing comes up`, callsOf("save_month").length === k && (await asks(o.page)) === 0 && (await o.page.evaluate(() => S.locked)) === true && o.errors.length === 0, o.errors.join()); await o.ctx.close(); }
    ok("a way out while it is read"); await ctx.close();
  });

  await run("lost: a colleague's counts", async () => {
    const { page, net, ctx, ok } = await open(browser, "#/incentive", ".inc-paid"), cnt = (k) => BEE + `.inc-count[data-key="${k}"]`, n = () => callsOf("save_payout").length, m = () => callsOf("month").length;
    const saved = () => page.waitForFunction(() => /Saved|file/.test(document.querySelector("#toast").textContent) && S.pay && !(S.pay.rows["Zz Bee"] || {}).busy, null, { timeout: 3000 }).catch(() => {});
    oct("Zz Bee").programme_counts = { focus: 2 }; await page.fill(cnt("newc"), "1"); let k = m(); await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: the month is read before the question, which lists mine", m() === k + 1 && (await own(page)).join() === "Counted: New client: 0 (from tickets)→1 (typed in)", (await own(page)).join());
    check("counts: a colleague's count that is kept is named", (await since(page)).text === "" && (await kept(page)) === "Other figures were saved here meanwhile. This stays as saved: Counted: Watch focus: 1 (from tickets)→2 (typed in)", JSON.stringify([await since(page), await kept(page)]));
    check("counts: my change stands first, what comes out after it, and the one that is kept last, under its own words", (await order(page)) === "Counted: New client / After saving: / Incentive estimate / Other figures were saved here meanwhile. This stays as saved: / Counted: Watch focus", await order(page));
    await confirmOk(page); await saved(); check("counts: a colleague's count for another programme is kept", JSON.stringify(oct("Zz Bee").programme_counts) === '{"focus":2,"newc":1}' || JSON.stringify(oct("Zz Bee").programme_counts) === '{"newc":1,"focus":2}', JSON.stringify(oct("Zz Bee").programme_counts));
    // the same count typed by both
    oct("Zz Bee").programme_counts = { focus: 2, newc: 2 }; oct("Zz Bee").paid_uzs = 300000; await page.fill(cnt("newc"), "0"); await page.fill(BEE + ".inc-paid", "400000"); await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm"); let s = await since(page);
    check("counts: what both have typed is named", /Other values were saved for these\./.test(s.text) && s.rows.join(" | ") === "Counted: New client: 2 (typed in)→0 (typed in) | Paid: 300 000 so'm→400 000 so'm" && (await own(page)).length === 0 && (await kept(page)) === "", JSON.stringify([s, await own(page)]));
    await confirmCancel(page); await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm"); check("counts: after Cancel it is named again", (await since(page)).rows.length === 2); await confirmCancel(page);
    // refreshed with it typed: still known at Save
    k = n(); oct("Zz Bee").paid_uzs = 400000; oct("Zz Bee").programme_counts = { focus: 2, newc: 0 }; await page.click(BEE + ".inc-save"); await saved(); await drawn(page);
    check("counts: a colleague has saved the very same: said, nothing asked, nothing sent", (await toastOn(page)) === "This is already on file. Nothing was sent." && n() === k && (await asks(page)) === 0 && !(await page.evaluate(() => payDirty())), await toastOn(page));
    await page.fill(cnt("newc"), "2"); oct("Zz Bee").programme_counts = { focus: 2, newc: 1 }; await page.click("#refresh"); await page.waitForFunction(() => !S.busy); await drawn(page); await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: Refresh brought it while mine was typed: Save still names it", (await since(page)).rows.join() === "Counted: New client: 1 (typed in)→2 (typed in)", JSON.stringify(await since(page))); await confirmCancel(page);
    net.month = ["abort"]; await page.click(BEE + ".inc-save"); await errOn(page, BEE + ".inc-err");
    check("counts: the month cannot be read: said that nothing was saved, nothing asked, the typing stays", (await text(page, BEE + ".inc-err")) === "No connection. Check the Wi-Fi and try again. Nothing was saved." && (await asks(page)) === 0 && n() === k && (await page.inputValue(cnt("newc"))) === "2" && await page.evaluate(() => document.activeElement.matches(".inc-err")), await text(page, BEE + ".inc-err"));
    // Paid typed by both, a count by me alone, another by them alone: each under its own words
    await page.evaluate(() => dropTyping()); oct("Zz Bee").programme_counts = {}; oct("Zz Bee").paid_uzs = null; await page.reload(); await page.waitForSelector(BEE + ".inc-paid");
    await page.fill(cnt("newc"), "1"); await page.fill(BEE + ".inc-paid", "500000"); oct("Zz Bee").programme_counts = { focus: 2 }; oct("Zz Bee").paid_uzs = 300000; await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: what both changed, my other change, what comes out, what is kept: none reads as part of another", (await order(page)) === "Other figures were saved here meanwhile. Another value was saved for this. If you save, yours replaces it: / Paid / Your other changes: / Counted: New client / After saving: / Incentive estimate / Paid minus the estimate / This was saved meanwhile too, and stays: / Counted: Watch focus", await order(page));
    // taken back by them: nothing is kept any more, and Paid is mine alone
    await confirmCancel(page); oct("Zz Bee").programme_counts = {}; oct("Zz Bee").paid_uzs = 300000; await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: taken back by the one who had changed it: not said to be kept", (await kept(page)) === "", await kept(page)); await confirmCancel(page);
    // the same with Paid theirs and a count mine
    await page.evaluate(() => dropTyping()); await page.reload(); await page.waitForSelector(BEE + ".inc-paid"); await page.fill(cnt("newc"), "1"); oct("Zz Bee").paid_uzs = 450000; await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: Paid of theirs is named as kept, and the difference is worked out with it", (await kept(page)) === "Other figures were saved here meanwhile. This stays as saved: Paid: 300 000 so'm→450 000 so'm" && (await confirmInfo(page)).after.pop() === "Paid minus the estimate: −650 000 so'm", JSON.stringify([await kept(page), (await confirmInfo(page)).after])); await confirmCancel(page);
    // no longer eligible since: that is why the estimate falls
    oct("Zz Bee").paid_uzs = null; await page.evaluate(() => dropTyping()); await page.reload(); await page.waitForSelector(BEE + ".inc-paid"); await page.fill(BEE + ".inc-paid", "70000"); oct("Zz Bee").eligible = false; await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: no longer eligible since: the reason stands beside the estimate that falls", (await kept(page)) === "Other figures were saved here meanwhile. This stays as saved: Eligible for programmes: Zz Bee: yes→no" && (await confirmInfo(page)).after[0] === "Incentive estimate: 1 100 000 so'm → 0 so'm", JSON.stringify([await kept(page), (await confirmInfo(page)).after])); await confirmCancel(page); oct("Zz Bee").eligible = true;
    // the commission has changed since (the store target was): it has a row of its own
    { const ANN = '.inc-person[data-seller="Zz Ann"] ', plan = oct("Zz Ann").plan_uzs; await page.evaluate(() => dropTyping()); await page.reload(); await page.waitForSelector(ANN + ".inc-paid"); await page.fill(ANN + ".inc-paid", "70000"); const c = () => page.evaluate(() => S.doc.incentive.sellers.find((x) => x.seller === "Zz Ann").commission), a = await c(); oct("Zz Ann").plan_uzs = plan * 3; await page.click(ANN + ".inc-save"); const z = (await confirmInfo(page)).after, b = await c(), g3 = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
      check("counts: another commission by now: named before the estimate it moves", a !== b && z.length === 3 && z[0] === `Commission: ${g3(a)} so'm → ${g3(b)} so'm`, JSON.stringify([a, b, z])); await confirmCancel(page); oct("Zz Ann").plan_uzs = plan; }
    // the tickets make another count by now, with nothing typed over them
    await page.evaluate(() => { dropTyping(); }); await page.reload(); await page.waitForSelector(BEE + ".inc-paid"); await page.fill(BEE + ".inc-paid", "70000"); await page.evaluate(() => { const p = S.doc.incentive.sellers.find((x) => x.seller === "Zz Bee").programmes.find((x) => x.key === "focus"); p.auto = p.count = 0; }); await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: another count from the tickets by now is named, as what it is", (await kept(page)) === "The tickets have changed since: Counted: Watch focus: 0→1", await kept(page)); await confirmCancel(page);
    // a colleague's count moves the estimate while only Paid is typed here: the question shows from what to what
    await page.evaluate(() => dropTyping()); oct("Zz Bee").programme_counts = { focus: 0, newc: 0 }; oct("Zz Bee").paid_uzs = null; await page.reload(); await page.waitForSelector(BEE + ".inc-paid"); const est = () => page.evaluate(() => S.doc.incentive.sellers.find((x) => x.seller === "Zz Bee").total), one = await est();
    oct("Zz Bee").programme_counts = { focus: 0, newc: 1 }; await page.fill(BEE + ".inc-paid", "500000"); await page.click(BEE + ".inc-save"); let q = await confirmInfo(page); const g = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " "), two = await est();
    check("counts: the estimate that stood on the screen and the one it is now, with the colleague's count named", two === one + 220000 && q.after.join(" / ") === `Incentive estimate: ${g(one)} so'm → ${g(two)} so'm / Paid minus the estimate: ${two > 500000 ? "−" : "+"}${g(Math.abs(500000 - two))} so'm` && (await kept(page)) === "Other figures were saved here meanwhile. This stays as saved: Counted: New client: 0 (typed in)→1 (typed in)", JSON.stringify([one, two, q.after, await kept(page)]));
    await confirmCancel(page); await page.click(BEE + ".inc-save"); q = await confirmInfo(page);
    check("counts: after Cancel the colleague's count is named again, the estimate stands as the screen shows it by now", q.after[0] === `Incentive estimate: ${g(two)} so'm` && /stays as saved: Counted: New client: 0 .*→1 /.test(await kept(page)), JSON.stringify([q.after, await kept(page)]));
    await confirmCancel(page); await page.fill(cnt("newc"), "2"); await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    check("counts: typed over the colleague's count: it is mine now, not one that is kept", (await kept(page)) === "" && (await own(page)).join(" | ") === "Counted: New client: 1 (typed in)→2 (typed in) | Paid: —→500 000 so'm", JSON.stringify([await kept(page), await own(page)]));
    await confirmCancel(page);
    // out of the split meanwhile: said beside the person before anything is asked, and the typing stays
    mock.inputs["2031-10"].sellers = mock.inputs["2031-10"].sellers.filter((x) => x.seller !== "Zz Bee"); await page.click(BEE + ".inc-save"); await page.waitForFunction((s) => /target split/.test(document.querySelector(s).textContent), BEE + ".inc-err");
    check("counts: the person has left the split meanwhile: said, nothing asked, nothing sent, the typing stays", n() === k && (await asks(page)) === 0 && (await page.inputValue(cnt("newc"))) === "2" && await page.isEnabled(BEE + ".inc-save") && await page.evaluate(() => document.activeElement.matches(".inc-err")), await text(page, BEE + ".inc-err"));
    ok("a colleague's counts"); await ctx.close();
  });

  await run("lost: the keyboard after a save", async () => {
    for (const [w, h] of [[1280, 850], [390, 800]]) for (const [name, hash, box, value, btn, enter] of [["inputs, a figure", "#/inputs/2031-10", "#in-visits", "20", "#in-save"], ["inputs, with a question", "#/inputs/2031-10", "#in-plan", "210000000", "#in-save"], ["inputs, a question from the keyboard", "#/inputs/2031-10", "#in-plan", "210000000", "#in-save", 1], ["payout", "#/incentive", BEE + ".inc-paid", "50000", BEE + ".inc-save"], ["payout, from the keyboard", "#/incentive", BEE + ".inc-paid", "50000", BEE + ".inc-save", 1]]) {
      const { page, ctx } = await setup(browser, { width: w, height: h }, { hash, wait: (p) => p.waitForSelector(box) }), top = () => page.$eval(btn, (n) => Math.round(n.getBoundingClientRect().top));
      await page.fill(box, value); await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), enter ? box : btn); const y = await top();
      if (enter) await page.press(box, "Enter"); else await page.click(btn);
      if (name !== "inputs, a figure") await confirmOk(page); await page.waitForFunction(() => /Saved/.test((document.querySelector("#in-saved-note") || {}).textContent) || /Saved/.test(document.querySelector("#toast").textContent)); await drawn(page);
      const on = await page.evaluate((s) => document.activeElement === document.querySelector(s), btn);
      check(`saved, ${name}, ${w}: the keyboard is on the Save button, and it stands where it stood`, on && Math.abs((await top()) - y) <= 1, (await focusOn(page)) + " " + y + " to " + (await top())); await ctx.close();
    }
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
  await run("lost: a colleague at the same card, nothing left", async () => {
    const card = () => mock.mgrCards.find((c) => c.card_id === 31), { page, ctx, ok } = await open(browser, "#/managers", "#mgr-edit-31", { pass: "boss" });
    // both have typed the same, and the colleague something more
    await page.click("#mgr-edit-31"); await page.fill("#mgr-f-paid", "410"); card().paid = 410; card().note = "Zz theirs"; await page.click("#mgr-save"); await page.waitForSelector("#mgr-form", { state: "detached", timeout: 2500 }).catch(() => {});
    check("card: nothing of mine is left to change: said, no empty question, nothing sent", (await asks(page)) === 0 && !(await page.$("#mgr-form")) && (await toastOn(page)) === "This is already on file. Nothing was sent." && callsOf("save_manager_card").length === 0 && /Zz theirs/.test(await text(page, "#mgr-card-31")), await toastOn(page) + " " + await asks(page));
    if (await asks(page)) { await confirmCancel(page); await page.click("#mgr-cancel"); await confirmOk(page); }
    // opened in English, saved in Russian: "6.5" and "6,5" are one figure, so an untouched line follows the file
    await page.evaluate(() => setLang("en")); await page.click("#mgr-edit-31"); await page.fill("#mgr-f-note", "Zz mine"); await page.evaluate(() => setLang("ru")); card().lines[1].config.max_pct = 7; await page.click("#mgr-save"); await page.waitForSelector(".kit-confirm");
    check("card: the language changed under the form: the colleague's line is not put back", (await page.$$eval(".kit-confirm .kit-change", (r) => r.filter((x) => !x.closest(".mgr-since")).map((x) => x.querySelector("dt").textContent).join())) === "Примечание", await page.$$eval(".kit-confirm .kit-change", (r) => r.filter((x) => !x.closest(".mgr-since")).map((x) => x.textContent).join(" | ")));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); check("card: and it is saved so", card().lines[1].config.max_pct === 7 && card().note === "Zz mine", JSON.stringify(card().lines[1]));
    // the same figure written another way is no change
    await page.click("#mgr-edit-31"); await page.fill("#mgr-l1-max", "7.0"); await page.fill("#mgr-l0-weight", "40,0"); check("card: 7.0 for 7 is nothing typed", await page.evaluate(() => !mgrDirty())); await page.fill("#mgr-l1-max", "7,5"); check("card: 7,5 is", await page.evaluate(() => mgrDirty()));
    ok("nothing left on a card"); await ctx.close();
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
