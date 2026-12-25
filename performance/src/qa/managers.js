// The checks of the Managers tab: the managers' cards. Run through qa/test.js: node qa/test.js managers
"use strict";
const { path, mock, SHOTS, check, setup, gates, handedOver, loaded, noHScroll, callsOf, addrOf, openMenu, closeMenu, chooseLang, confirmInfo, confirmOk, confirmCancel, shot, myLoaded, tabsOf, myText } = require("./lib");

module.exports = async (run, browser) => {
  // The Managers tab: the managers' scorecards, only for a holder of the managers' right. The mock's cards are in
  // October 2031 (Zz Manager Dee: three lines, counted from the 12th; Boss Zz: no lines) and September 2031.
  const MGR_NOW = "2031-10-20T08:00:00Z";
  const mgrLoaded = (page) => page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.mgr && S.mgr.doc && !S.mgr.busy && document.querySelector("#screen-managers"));
  const mgrOpenTab = async (page) => { await page.click("#tab-managers"); await mgrLoaded(page); };
  const mgrRows = (page, card) => page.$$eval("#mgr-card-" + card + " .mgr-lines tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => {
    const k = c.cloneNode(true); k.querySelectorAll(".mgr-sub, .mgr-bandline").forEach((x) => x.before(" "));      // a block under another reads as a new line
    return k.textContent.replace(/[\s  ]+/g, " ").trim(); }).join(" | ")));
  const mgrSums = (page, card) => page.$$eval("#mgr-card-" + card + " .mgr-sum > *", (rs) => rs.map((r) => [...(r.children.length ? r.children : [r])].map((c) => c.textContent.replace(/[\s  ]+/g, " ").trim()).join(": ")));
  const mgrCounted = (page, card) => myText(page, "#mgr-card-" + card + " .mgr-counted");      // the whole month: a line beside the sums, not one of them
  const mgrTargets = (page) => page.evaluate(() => [...document.querySelectorAll("#screen-managers button, #screen-managers select, #screen-managers input:not([type=checkbox]), #screen-managers .mgr-tick, .kit-tabs .kit-tab, .month-picker .btn")]
    .filter((n) => n.getClientRects().length).every((n) => n.getBoundingClientRect().height >= 44));
  const DEE = mock.MGR_PEOPLE[0].person_id, EFF = mock.MGR_PEOPLE[2].person_id;
  await run("managers", async () => {
    // ---- without the right: no tab, no menu entry, the address falls back, and nothing is asked for
    for (const [pass, tabs, first] of [["demo", "Month*,Year,Brands,Incentive,Inputs", loaded], ["viewmy", "Month*,Year,Brands,Incentive,Inputs,My performance", loaded], ["ann", "My performance*", myLoaded]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass, hash: "#/managers", wait: first, now: MGR_NOW });
      check("managers, " + pass + ": no Managers tab, and the address #/managers shows the person's own first screen", (await tabsOf(page)) === tabs && !(await page.$("#tab-managers")) && !(await page.$("#screen-managers")), await tabsOf(page));
      await openMenu(page);
      check("managers, " + pass + ": the menu has no Managers entry", !(await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + n.getAttribute("href")).join())).match(/Managers|managers/));
      await closeMenu(page);
      await page.evaluate(() => { location.hash = "#/managers"; }); await page.waitForTimeout(150);
      check("managers, " + pass + ": going to the address again changes nothing, and no managers request was made", !(await page.$("#screen-managers")) && mock.calls.every((c) => !/manager/.test(c.action)) && (await page.evaluate(() => S.mgr)) === null, mock.calls.map((c) => c.action).join());
      check("managers, " + pass + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // the mock refuses them too (the service's own refusal is tested in qa/api-session.cjs, the database's in perf_t5)
    mock.reset();
    check("managers: the service refuses a holder of See and Edit Performance without the right (403)", JSON.stringify(mock.handle({ action: "managers", token: mock.signIn("demo").token, month: "2031-10" })) === JSON.stringify([403, { error: "This account does not have access to the managers' KPIs." }]));

    // ---- with the right: the tab, the cards
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "boss", now: MGR_NOW });
    check("managers: the tab sits before My performance; nothing is asked for until it is opened", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,Managers,My performance" && callsOf("managers").length === 0, await tabsOf(page));
    await openMenu(page);
    check("managers: the menu lists it as a section", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href")).join())).includes("Managers=#/managers"));
    await closeMenu(page);
    await mgrOpenTab(page);
    check("managers: opening the tab asks for the current month", callsOf("managers").length === 1 && callsOf("managers")[0].month === "2031-10" && JSON.stringify(Object.keys(callsOf("managers")[0]).sort()) === JSON.stringify(["action", "month", "token"]), JSON.stringify(callsOf("managers")));
    check("managers: the title, the month picker, no currency switch", (await myText(page, "#mgr-title")) === "Managers · October 2031" && (await page.$eval("#mgr-month-select", (x) => x.options[x.selectedIndex].textContent)) === "October 2031"
      && !(await page.$("#month-select")) && !(await page.$("[data-cur]")), await myText(page, "#mgr-title"));
    check("managers: the picker runs from the first month with tickets to one month ahead", (await page.$$eval("#mgr-month-select option", (os) => os[0].value + ".." + os[os.length - 1].value)) === "2031-11..2030-10");
    check("managers: one card per manager, by name", (await page.$$eval(".mgr-card .phead h2", (hs) => hs.map((h) => h.textContent).join())) === "Zz Manager Dee,Boss Zz");
    check("card: per line the rule, target, actual, result, the line's share of the bonus and the estimate", JSON.stringify(await mgrRows(page, 31)) === JSON.stringify([
      "Store target completion Net retail sales against the store plan, whole month | from 80%: pays 50% from 100%: pays 100% | 105.0% of plan 210 000 000 of 200 000 000 so'm | Reached 100%: pays 100% | $400 40% of the bonus | $400",
      "Discount ratio The month's retail discount, whole month | up to 6.5% | 5.25% | Met | $250 25% of the bonus | $250",
      "Zz clients back Clients back after more than 250 days · 12 Oct 2031 – 31 Oct 2031 | 2 | 1 | Not met | $200 20% of the bonus | $0",
      "Zz visits Typed by hand | 3 | — | Not typed yet | $150 15% of the bonus | $0"]), JSON.stringify(await mgrRows(page, 31)));
    check("card: subtotal, the days counted, the estimate so far, the full bonus prorated, paid and difference, in the card's currency", JSON.stringify(await mgrSums(page, 31)) === JSON.stringify(["Subtotal: $650", "Counted from 12 Oct 2031: 20 of 31 days",
      "Estimate so far: $419", "If every line is met: $645", "Paid: $300", "Difference: −$119"]), JSON.stringify(await mgrSums(page, 31)));
    check("card: a result that pays is marked, one that does not is plain", (await page.$$eval("#mgr-card-31 .mgr-lines .tag", (ts) => ts.map((t) => t.classList.contains("act")).join())) === "true,true,false,false");
    check("placeholder: a card with no lines says so, with Edit and no table", (await myText(page, "#mgr-card-32 .mgr-none")) === "KPIs not yet confirmed." && !(await page.$("#mgr-card-32 table")) && !(await page.$("#mgr-card-32 .mgr-sum")) && !!(await page.$("#mgr-edit-32")));
    check("managers: Add a card offers only people without a card", (await page.$$eval("#mgr-add-person option", (os) => os.map((o) => o.textContent).join())) === "Choose a person,Zz Manager Eff");
    check("managers: nothing scrolls sideways at 1280 px", await noHScroll(page));
    await shot(page, "managers-1280", true);

    // ---- edit a card: the form, Escape, what cannot be read, the weights, the confirm, the payload
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    check("edit: the form takes the screen, under the person's name", (await myText(page, "#mgr-title")) === "Edit card: Zz Manager Dee · October 2031" && !(await page.$(".mgr-card")) && !(await page.$("#mgr-add")));
    const formVals = () => page.$$eval("#mgr-form :is(input, select, textarea)", (ns) => ns.map((n) => n.id.replace("mgr-", "") + "=" + n.value).join(" "));
    check("edit: the form opens with the card as it is on file: the bonus, each line's rule, weight and own boxes", (await formVals()) === "f-currency=USD f-bonus=1 000 f-paid=300 f-start=2031-10-12 f-end= f-note= "
      + "l0-kind=store_target l0-weight=40 l0-label= l0-label-ru= l0-s0-from=80 l0-s0-pays=50 l0-s1-from=100 l0-s1-pays=100 "
      + "l1-kind=discount l1-weight=25 l1-label= l1-label-ru= l1-max=6.5 l2-kind=recaptured l2-weight=20 l2-label=Zz clients back l2-label-ru=Зз клиенты вернулись l2-target=2 l2-from=2031-10-12 l2-to= "
      + "l3-kind=manual l3-weight=15 l3-label=Zz visits l3-label-ru= l3-target=3 l3-actual=", await formVals());
    check("edit: the rule list is the fixed one", (await page.$$eval("#mgr-l0-kind option", (os) => os.map((o) => o.value + "=" + o.textContent).join())) === "store_target=Store target completion,discount=Discount ratio,recaptured=Recaptured clients,new_clients=New buying clients,manual=Manual KPI");
    check("edit: the weights add up to 100%, Save is on", (await myText(page, "#mgr-wsum")) === "Weights add up to 100%." && !(await page.$eval("#mgr-wsum", (n) => n.classList.contains("off"))) && !(await page.$eval("#mgr-save", (b) => b.disabled)) && (await page.$eval("#mgr-save-why", (n) => n.hidden)));
    // the browser writes a day in its own order (05/11 can be read two ways): under each day stands which one it is
    const inDays = (id) => page.$eval("#" + id + "-words", (n) => (n.getClientRects().length ? n.textContent : "")).catch(() => "none");
    check("edit: under a day that is typed stands the day in words, under an empty one nothing", (await inDays("mgr-f-start")) === "Sunday, 12 Oct 2031" && (await inDays("mgr-f-end")) === "" && (await inDays("mgr-l2-from")) === "Sunday, 12 Oct 2031",
      [await inDays("mgr-f-start"), await inDays("mgr-f-end"), await inDays("mgr-l2-from")].join(" | "));
    await page.fill("#mgr-f-end", "2031-10-30"); const typed = await inDays("mgr-f-end"); await page.fill("#mgr-f-end", "");
    check("edit: the words follow the day that is typed and go with it; they are read out with the box", typed === "Thursday, 30 Oct 2031" && (await inDays("mgr-f-end")) === "" && (await page.getAttribute("#mgr-f-end", "aria-describedby")).split(" ").includes("mgr-f-end-words"), typed);
    await page.evaluate(() => setLang("ru")); const ru = await inDays("mgr-f-start"); await page.evaluate(() => setLang("en"));
    check("edit, RU: the day in words", ru === "Воскресенье, 12 окт 2031", ru);
    check("edit: the day boxes are held to the month; one store, so no store ticks", (await page.$eval("#mgr-f-start", (n) => n.type + n.min + n.max)) === "date2031-10-012031-10-31" && !(await page.$("#mgr-f-stores")));
    check("edit: every box has its label, and a hint is tied to its box", await page.evaluate(() => [...document.querySelectorAll("#mgr-form input, #mgr-form select")].every((n) => n.labels && n.labels.length === 1)
      && document.getElementById(document.getElementById("mgr-l1-max").getAttribute("aria-describedby")).textContent === "Pays this line in full at this discount or under it. Nothing above."
      && document.getElementById(document.getElementById("mgr-f-bonus").getAttribute("aria-describedby")).textContent === "The full amount if every KPI is met."));
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    check("edit: nothing typed, nothing unsaved", (await unloadPrevented()) === false);
    await page.keyboard.press("Escape"); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("edit: Escape with nothing typed closes the form, back on the card's Edit button", !!(await page.$("#mgr-card-31")) && (await page.evaluate(() => document.activeElement.id)) === "mgr-edit-31");
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    await page.click("#mgr-save");
    await page.waitForFunction(() => /Nothing has changed/.test(document.querySelector("#toast").textContent));
    check("edit: Save with nothing changed asks nothing and sends nothing", !(await page.$(".kit-confirm")) && callsOf("save_manager_card").length === 0 && !!(await page.$("#mgr-form")));
    // the weights: a total other than 100% turns Save off and says why, at once, as the target split on Inputs does
    await page.fill("#mgr-l3-weight", "10");
    check("weights: 95% is said and Save is off until they add up to 100%", (await myText(page, "#mgr-wsum")) === "Weights add up to 95%." && (await page.$eval("#mgr-wsum", (n) => n.classList.contains("off")))
      && (await page.$eval("#mgr-save", (b) => b.disabled)) && (await myText(page, "#mgr-save-why")) === "Save is off until the weights add up to exactly 100%." && (await page.evaluate(() => document.activeElement.id)) === "mgr-l3-weight");
    await page.fill("#mgr-l3-weight", "15,5");
    check("weights: 100.5% is over, Save stays off", (await myText(page, "#mgr-wsum")) === "Weights add up to 100.5%." && (await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.fill("#mgr-l3-weight", "15");
    check("weights: back to 100%, Save is on again", (await myText(page, "#mgr-wsum")) === "Weights add up to 100%." && !(await page.$eval("#mgr-save", (b) => b.disabled)) && (await page.$eval("#mgr-save-why", (n) => n.hidden)));
    // what cannot be read is marked (a bracket not above the one before, one paying less than the one under it, the bonus
    // left empty on a card with lines, a manual KPI with no name); nothing is sent
    await page.fill("#mgr-l1-max", "six"); await page.fill("#mgr-l0-s1-from", "60"); await page.fill("#mgr-l0-s1-pays", "40"); await page.fill("#mgr-l3-label", " "); await page.fill("#mgr-l2-target", "0");
    await page.fill("#mgr-f-paid", "-5"); await page.fill("#mgr-f-bonus", "");
    check("unsaved: typing in the form is unsaved typing", (await unloadPrevented()) === true);
    await page.click("#mgr-save"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("edit: boxes that cannot be read are marked, the first has the focus, nothing is asked or sent", (await myText(page, "#mgr-err")) === "Check the fields marked."
      && (await page.$$eval("#mgr-form [aria-invalid=true]", (ns) => ns.map((n) => n.id).join())) === "mgr-f-bonus,mgr-f-paid,mgr-l0-s1-from,mgr-l0-s1-pays,mgr-l1-max,mgr-l2-target,mgr-l3-label"
      && (await page.evaluate(() => document.activeElement.id)) === "mgr-f-bonus" && !(await page.$(".kit-confirm")) && callsOf("save_manager_card").length === 0, await page.$$eval("#mgr-form [aria-invalid=true]", (ns) => ns.map((n) => n.id).join()));
    // Escape and a tab with typing: the unsaved question
    const CF = ".kit-confirm";
    const leaveQ = async () => { await page.waitForSelector(CF); return page.evaluate(() => { const d = document.querySelector(".kit-confirm"); return d.querySelector(".kit-dlg-title").textContent + "|" + d.querySelector("[data-kit-ok]").textContent + "|" + d.querySelector("[data-kit-cancel]").textContent; }); };
    await page.focus("#mgr-f-note"); await page.keyboard.press("Escape");
    check("unsaved: Escape with typing asks before leaving", (await leaveQ()) === "Leave without saving?|Leave|Stay");
    await confirmCancel(page);
    check("unsaved: Stay keeps the form and what was typed", (await page.inputValue("#mgr-l1-max")) === "six" && !!(await page.$("#mgr-form")));
    await page.click("#tab-month"); await leaveQ(); await confirmCancel(page);
    check("unsaved: another tab asks too; Stay keeps the tab", (await addrOf(page)) === "#/managers" && !!(await page.$("#mgr-form")));
    await page.selectOption("#mgr-month-select", "2031-09");
    check("unsaved: another month asks too, and the picker stays on the month", (await leaveQ()) === "Leave without saving?|Leave|Stay" && (await page.inputValue("#mgr-month-select")) === "2031-10");
    await confirmCancel(page);
    check("unsaved: still on the form, nothing reloaded", !!(await page.$("#mgr-form")) && callsOf("managers").length === 1 && (await addrOf(page)) === "#/managers");
    // put right, a bracket added, a result typed by hand, a first day and a note
    await page.fill("#mgr-l1-max", "5"); await page.fill("#mgr-l0-s1-from", "100"); await page.fill("#mgr-l0-s1-pays", "80"); await page.fill("#mgr-l3-label", "Zz visits"); await page.fill("#mgr-l2-target", "1");
    await page.fill("#mgr-f-paid", "265"); await page.fill("#mgr-f-bonus", "1 200");
    await page.click("#mgr-l0-step-add");
    check("edit: Add a bracket adds a row and moves the focus into it; three is the most", (await page.$$eval("#mgr-form [data-line='0'] .mgr-band", (bs) => bs.length)) === 3 && (await page.evaluate(() => document.activeElement.id)) === "mgr-l0-s2-from" && (await page.$eval("#mgr-l0-step-add", (b) => b.disabled)));
    await page.fill("#mgr-l0-s2-from", "112,5"); await page.fill("#mgr-l0-s2-pays", "100");
    await page.fill("#mgr-l3-actual", "4"); await page.fill("#mgr-l2-to", "2031-10-28");
    await page.fill("#mgr-f-start", "2031-10-19"); await page.fill("#mgr-f-note", " Zz agreed ");
    await page.click("#mgr-save");
    let q = await confirmInfo(page);
    check("save: the confirm names the person, carries the verb and lists what changes", q.title === "Save the card of Zz Manager Dee?" && q.ok === "Save card" && q.body === "The payout is worked out again at once."
      && JSON.stringify(q.rows) === JSON.stringify(["Bonus: $1 000 → $1 200", "First day counted: 12 Oct 2031 → 19 Oct 2031",
        "Line 1: Store target completion · 40% of the bonus: from 80%: pays 50%; from 100%: pays 100% → Store target completion · 40% of the bonus: from 80%: pays 50%; from 100%: pays 80%; from 112.5%: pays 100%",
        "Line 2: Discount ratio · 25% of the bonus: pays at 6.5% or under → Discount ratio · 25% of the bonus: pays at 5% or under",
        "Line 3: Zz clients back / Зз клиенты вернулись · 20% of the bonus: target 2 · 12 Oct 2031 – end of the month → Zz clients back / Зз клиенты вернулись · 20% of the bonus: target 1 · 12 Oct 2031 – 28 Oct 2031",
        "Line 4: Zz visits · 15% of the bonus: target 3 → Zz visits · 15% of the bonus: target 3 · result typed: 4",
        "Paid: $300 → $265", "Note: — → Zz agreed"]), JSON.stringify(q));
    await confirmCancel(page);
    check("save: Cancel sends nothing and keeps the form", callsOf("save_manager_card").length === 0 && (await page.inputValue("#mgr-l1-max")) === "5");
    await page.click("#mgr-save"); await confirmOk(page);
    await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    let sent = callsOf("save_manager_card").pop();
    check("save: the card is sent whole: the bonus, each line's rule, weight and only its own settings, as numbers", callsOf("save_manager_card").length === 1 && JSON.stringify(sent.card) === JSON.stringify({ month: "2031-10", person_id: DEE, currency: "USD", start_date: "2031-10-19", end_date: null,
      stores: [1], note: "Zz agreed", bonus: 1200, paid: 265, lines: [
        { kind: "store_target", label: null, label_ru: null, weight_pct: 40, config: { steps: [{ from_pct: 80, pays_pct: 50 }, { from_pct: 100, pays_pct: 80 }, { from_pct: 112.5, pays_pct: 100 }] } },
        { kind: "discount", label: null, label_ru: null, weight_pct: 25, config: { max_pct: 5 } },
        { kind: "recaptured", label: "Zz clients back", label_ru: "Зз клиенты вернулись", weight_pct: 20, config: { target: 1, from: "2031-10-12", to: "2031-10-28" } },
        { kind: "manual", label: "Zz visits", label_ru: null, weight_pct: 15, config: { target: 3, actual_manual: 4 } }], card_id: 31 }), JSON.stringify(sent.card));
    check("save: the cards are drawn from the answer; the focus is back on the card", JSON.stringify(await mgrSums(page, 31)) === JSON.stringify(["Subtotal: $804", "Counted from 19 Oct 2031: 13 of 31 days",
        "Estimate so far: $337", "If every line is met: $503", "Paid: $265", "Difference: −$72"])
      && (await mgrRows(page, 31))[0].endsWith("| Reached 100%: pays 80% | $480 40% of the bonus | $384")
      && (await mgrRows(page, 31))[3] === "Zz visits Typed by hand | 3 | 4 | Met | $180 15% of the bonus | $180" && (await page.evaluate(() => document.activeElement.id)) === "mgr-edit-31" && (await unloadPrevented()) === false
      && (await myText(page, "#mgr-card-31 .mgr-note")) === "Note: Zz agreed", JSON.stringify([await mgrSums(page, 31), await mgrRows(page, 31)]));
    // a refusal (the card changed behind the page) is shown in the form; the typing stays, now on the card that is there
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    await page.fill("#mgr-l0-s0-pays", "60");
    await page.click("#mgr-save"); await page.waitForSelector(".kit-confirm"); mock.mgrCards.find((c) => c.card_id === 31).card_id = 33;      // while the question is open: before it, the page finds the card itself (qa/lost.js)
    await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("save: a refusal from the service is shown in the form, and the typing stays", (await myText(page, "#mgr-err")) === "This card has been changed meanwhile. What you typed is still here. Save lists what it changes on that card, Cancel leaves the card as it is."
      && (await page.inputValue("#mgr-l0-s0-pays")) === "60" && !(await page.$("#mgr-save[disabled]")) && (await page.evaluate(() => S.mgr.form.card_id)) === 33 && (await unloadPrevented()) === true, await myText(page, "#mgr-err"));
    mock.mgrCards.find((c) => c.card_id === 33).card_id = 31;
    // removing a line keeps the weights typed (they were saved), so Save goes off until they add up again; Leave drops the typing
    await page.click("#mgr-l1-remove");
    check("edit: Remove line takes the line away and the rest moves up; the weights typed stay, Save is off", (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 3 && (await page.inputValue("#mgr-l1-kind")) === "recaptured"
      && (await page.evaluate(() => document.activeElement.id)) === "mgr-line-add" && (await myText(page, "#mgr-wsum")) === "Weights add up to 75%." && (await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.click("#mgr-cancel"); await leaveQ(); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    await page.click("#mgr-month-prev"); await mgrLoaded(page); await page.click("#mgr-month-next"); await mgrLoaded(page);
    check("unsaved: Cancel then Leave closes the form and drops the typing", (await mgrRows(page, 31)).length === 4 && callsOf("save_manager_card").length === 2 && (await unloadPrevented()) === false);

    // ---- a placeholder gets its first lines: equal weights until one is typed; the bonus is needed once there are lines
    await page.click("#mgr-edit-32"); await page.waitForSelector("#mgr-form");
    check("placeholder: the form opens with no lines and says what that means; no weight total", (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 0 && (await myText(page, "#mgr-lines-how")) === 'A card saved with no lines shows "KPIs not yet confirmed".'
      && (await page.$eval("#mgr-wsum", (n) => n.hidden)) && !(await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.click("#mgr-line-add");
    check("edit: the first line added is the store target, one bracket 100% / 100%, weight 100, the rule box focused", (await page.inputValue("#mgr-l0-kind")) === "store_target" && (await page.inputValue("#mgr-l0-weight")) === "100"
      && (await page.inputValue("#mgr-l0-s0-from")) === "100" && (await page.inputValue("#mgr-l0-s0-pays")) === "100" && (await page.$$eval("#mgr-form .mgr-band", (bs) => bs.length)) === 1
      && (await page.evaluate(() => document.activeElement.id)) === "mgr-l0-kind" && (await page.$eval("#mgr-form .mgr-band-remove", (b) => b.disabled)));
    await page.click("#mgr-line-add"); await page.click("#mgr-line-add");
    const weights = () => page.$$eval("#mgr-form [id$=-weight]", (ns) => ns.map((n) => n.value).join());
    check("edit: new lines take the next rule and equal weights, the last line taking the rounding", (await page.inputValue("#mgr-l1-kind")) === "discount" && (await page.inputValue("#mgr-l2-kind")) === "recaptured"
      && (await weights()) === "33.33,33.33,33.34" && (await myText(page, "#mgr-wsum")) === "Weights add up to 100%.", await weights());
    await page.click("#mgr-l2-remove");
    check("edit: removing a line spreads the weights again while none was typed", (await weights()) === "50,50", await weights());
    await page.fill("#mgr-l1-max", "7,25"); await page.fill("#mgr-l0-label-ru", "Зз план"); await page.fill("#mgr-f-currency", "eur ");
    await page.click("#mgr-save"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("edit: a card with lines needs the bonus", (await page.$$eval("#mgr-form [aria-invalid=true]", (ns) => ns.map((n) => n.id).join())) === "mgr-f-bonus" && !(await page.$(".kit-confirm")));
    await page.fill("#mgr-f-bonus", "1 340"); await page.fill("#mgr-l0-weight", "60");
    check("weights: once one is typed, the total is said", (await myText(page, "#mgr-wsum")) === "Weights add up to 110%." && (await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.fill("#mgr-l1-weight", "40");
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("placeholder: the bonus and the lines are listed as new", JSON.stringify(q.rows) === JSON.stringify(["Currency of the amounts: USD → eur", "Bonus: — → eur 1 340",
      "Line 1: Store target completion · 60% of the bonus: from 100%: pays 100%", "Line 2: Discount ratio · 40% of the bonus: pays at 7.25% or under"]), JSON.stringify(q.rows));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    sent = callsOf("save_manager_card").pop();
    check("placeholder: saved as a real card", JSON.stringify(sent.card.lines) === JSON.stringify([{ kind: "store_target", label: null, label_ru: "Зз план", weight_pct: 60, config: { steps: [{ from_pct: 100, pays_pct: 100 }] } },
        { kind: "discount", label: null, label_ru: null, weight_pct: 40, config: { max_pct: 7.25 } }]) && sent.card.card_id === 32 && sent.card.currency === "eur" && sent.card.bonus === 1340
      && (await mgrRows(page, 32))[1] === "Discount ratio The month's retail discount, whole month | up to 7.25% | 5.25% | Met | eur 536 40% of the bonus | eur 536" && (await mgrCounted(page, 32)) === "The whole month is counted."
      && (await mgrSums(page, 32))[2] === "If every line is met: eur 1 340", JSON.stringify([sent.card, await mgrRows(page, 32), await mgrSums(page, 32)]));

    // ---- add a card: a person from the list; with no lines it is a placeholder
    await page.click("#mgr-add");
    check("add: without a person chosen the list is marked and nothing opens", (await page.getAttribute("#mgr-add-person", "aria-invalid")) === "true" && !(await page.$("#mgr-form")));
    await page.selectOption("#mgr-add-person", EFF); await page.click("#mgr-add"); await page.waitForSelector("#mgr-form");
    check("add: a new card's form, empty, in USD", (await myText(page, "#mgr-title")) === "New card: Zz Manager Eff · October 2031" && (await formVals()) === "f-currency=USD f-bonus= f-paid= f-start= f-end= f-note=" && (await unloadPrevented()) === false, await formVals());
    await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("copy last month: a person with no card last month is told so", (await myText(page, "#mgr-err")) === "Zz Manager Eff has no card last month." && callsOf("managers").pop().month === "2031-09" && (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 0);
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("add: saving with no lines says what the card will show", q.title === "Add a card for Zz Manager Eff?" && JSON.stringify(q.rows) === JSON.stringify(["Card: KPIs not yet confirmed."]) && q.ok === "Save card", JSON.stringify(q));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    sent = callsOf("save_manager_card").pop();
    check("add: the new card is sent without a card reference and comes back as a placeholder", !("card_id" in sent.card) && sent.card.person_id === EFF && sent.card.lines.length === 0 && sent.card.paid === null && sent.card.bonus === null
      && (await page.$$eval(".mgr-card .phead h2", (hs) => hs.map((h) => h.textContent).join())) === "Boss Zz,Zz Manager Dee,Zz Manager Eff" && (await page.$$eval(".mgr-none", (ns) => ns.length)) === 1
      && (await page.$eval("#mgr-add", (b) => b.disabled)) && /Everyone has a card this month/.test(await myText(page, "#mgr-add-form")), JSON.stringify(sent.card));

    // ---- delete a card: asked first, the verb on the button
    const effId = mock.mgrCards.find((c) => c.person_id === EFF).card_id;
    await page.click("#mgr-delete-" + effId);
    q = await confirmInfo(page);
    check("delete: the confirm names the person and the month, with the verb", q.title === "Delete the card of Zz Manager Eff for October 2031?" && q.ok === "Delete card" && q.body === "The card and its lines are removed."
      && (await page.$eval(".kit-confirm [data-kit-ok]", (b) => b.classList.contains("danger"))), JSON.stringify(q));
    await confirmCancel(page);
    check("delete: Cancel deletes nothing", callsOf("delete_manager_card").length === 0 && !!(await page.$("#mgr-card-" + effId)));
    // a card with what was paid on it: the sum is named, and that only its record goes
    const boss = mock.mgrCards.find((c) => c.month === "2031-10" && c.person_id !== EFF), bossId = boss.card_id, paidWas = boss.paid;
    boss.paid = 1300;                              // written down by somebody else since this page was read
    await page.click("#mgr-delete-" + bossId); q = await confirmInfo(page); const said = () => page.$$eval(".kit-confirm .kit-calm", (n) => n.map((x) => x.textContent.replace(/\s+/g, " ").trim()).join(" "));
    check("delete: what was paid is named, and that only the record of it goes", (await said()) === "The card and its lines are removed, with the record that $1 300 was paid. Only the record goes: the payment itself is not reversed.", await said());
    await confirmCancel(page); await page.evaluate(() => setLang("ru")); await page.click("#mgr-delete-" + bossId); await page.waitForSelector(".kit-confirm");
    check("delete, RU: the same", (await said()) === "Карточка и её строки будут удалены вместе с записью о выплате: $1 300. Удаляется только запись, сама выплата не отменяется.", await said());
    await confirmCancel(page); await page.evaluate(() => setLang("en")); boss.paid = paidWas;
    await page.click("#mgr-delete-" + effId); await confirmOk(page);
    await page.waitForSelector("#mgr-card-" + effId, { state: "detached" });
    check("delete: the card's reference is sent and the card goes", JSON.stringify(callsOf("delete_manager_card").map((c) => c.card_id)) === JSON.stringify([effId]) && (await page.$$eval(".mgr-card", (cs) => cs.length)) === 2
      && (await page.$$eval("#mgr-add-person option", (os) => os.map((o) => o.textContent).join())) === "Choose a person,Zz Manager Eff");

    // ---- other months; copy last month
    await page.click("#mgr-month-next"); await mgrLoaded(page);
    check("month: the next month has no cards yet and says the month is running", (await myText(page, "#mgr-title")) === "Managers · November 2031" && (await myText(page, "#mgr-empty")) === "No cards for this month yet." && !!(await page.$("#mgr-running")) && (await page.$eval("#mgr-month-next", (b) => b.disabled)));
    await page.selectOption("#mgr-month-select", "2031-10"); await mgrLoaded(page);
    check("month: a month that is not over says the figures are so far; one that is over does not", !!(await page.$("#mgr-running")));
    await page.click("#mgr-month-prev"); await mgrLoaded(page);
    check("month: September's card, in its own currency, with its note; a month over says Total", !(await page.$("#mgr-running"))
      && (await mgrRows(page, 21))[0] === "Zz store goal Net retail sales against the store plan, whole month | from 75%: pays 50% from 95%: pays 100% | 75.0% of plan 90 000 000 of 120 000 000 so'm | Reached 75%: pays 50% | EUR 420 70% of the bonus | EUR 210"
      && JSON.stringify(await mgrSums(page, 21)) === JSON.stringify(["Subtotal: EUR 390", "Counted from 10 Sep 2031: 21 of 30 days", "Total: EUR 273", "If every line is met: EUR 420", "Paid: EUR 430", "Difference: EUR +157"]), JSON.stringify([await mgrRows(page, 21), await mgrSums(page, 21)]));
    await page.selectOption("#mgr-month-select", "2031-10"); await mgrLoaded(page);
    mock.mgrCards.splice(mock.mgrCards.findIndex((c) => c.card_id === 31), 1);          // October's card is taken away behind the page, so the person can be added again
    await page.click("#mgr-month-next"); await mgrLoaded(page); await page.click("#mgr-month-prev"); await mgrLoaded(page);
    await page.selectOption("#mgr-add-person", DEE); await page.click("#mgr-add"); await page.waitForSelector("#mgr-form");
    await page.fill("#mgr-f-paid", "77"); await page.fill("#mgr-f-start", "2031-10-05");
    await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-said").hidden);
    check("copy last month: the bonus, the lines with their weights and the currency are carried; a result typed by hand, the days counted and Paid are not", (await formVals())
      === "f-currency=EUR f-bonus=600 f-paid= f-start= f-end= f-note= l0-kind=store_target l0-weight=70 l0-label=Zz store goal l0-label-ru= l0-s0-from=75 l0-s0-pays=50 l0-s1-from=95 l0-s1-pays=100 "
        + "l1-kind=manual l1-weight=30 l1-label=Zz visits l1-label-ru=Зз визиты l1-target=3 l1-actual="
      && (await myText(page, "#mgr-said")) === "Copied from September 2031. Check the dates, then save." && callsOf("managers").pop().month === "2031-09" && (await unloadPrevented()) === true, await formVals());
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("copy last month: nothing is saved until the confirm, which lists the copied lines", callsOf("save_manager_card").length === 4 && JSON.stringify(q.rows) === JSON.stringify(["Card: October 2031", "Currency of the amounts: EUR", "Bonus: EUR 600",
      "Line 1: Zz store goal · 70% of the bonus: from 75%: pays 50%; from 95%: pays 100%", "Line 2: Zz visits / Зз визиты · 30% of the bonus: target 3"]), JSON.stringify(q.rows));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    sent = callsOf("save_manager_card").pop();
    check("copy last month: the saved card", JSON.stringify(sent.card) === JSON.stringify({ month: "2031-10", person_id: DEE, currency: "EUR", start_date: null, end_date: null, stores: [1], note: null, bonus: 600, paid: null,
      lines: [{ kind: "store_target", label: "Zz store goal", label_ru: null, weight_pct: 70, config: { steps: [{ from_pct: 75, pays_pct: 50 }, { from_pct: 95, pays_pct: 100 }] } },
        { kind: "manual", label: "Zz visits", label_ru: "Зз визиты", weight_pct: 30, config: { target: 3, actual_manual: null } }] }), JSON.stringify(sent.card));
    const newId = mock.mgrCards.find((c) => c.person_id === DEE && c.month === "2031-10").card_id;
    check("copy last month: a manual KPI not typed yet is pending and pays nothing", (await mgrRows(page, newId))[1] === "Zz visits Typed by hand | 3 | — | Not typed yet | EUR 180 30% of the bonus | EUR 0"
      && (await mgrSums(page, newId))[3] === "Paid: —" && (await mgrSums(page, newId))[4] === "Difference: —", JSON.stringify(await mgrRows(page, newId)));
    await shot(page, "managers-v2-card-1280-en", true);
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-form");
    await shot(page, "managers-v2-form-1280-en", true);
    await page.click("#mgr-cancel"); await page.waitForSelector("#mgr-form", { state: "detached" });

    // ---- Russian
    await chooseLang(page, "ru"); await mgrLoaded(page);
    check("russian: the tab, the title, the table and the sums", (await tabsOf(page)).includes("Руководители*") && (await myText(page, "#mgr-title")) === "Руководители · октябрь 2031"
      && (await page.$$eval("#mgr-card-" + newId + " thead th", (hs) => hs.map((h) => h.textContent).join())) === "Показатель,Цель,Факт,Результат,Доля бонуса,Оценка"
      && (await mgrRows(page, newId))[0] === "Zz store goal Чистые розничные продажи к плану магазина, за весь месяц | от 75%: выплата 50% от 95%: выплата 100% | 105,0% от плана 210 000 000 из 200 000 000 сум | Достигнуто 95%: выплата 100% | EUR 420 70% бонуса | EUR 420"
      && JSON.stringify(await mgrSums(page, newId)) === JSON.stringify(["Сумма по строкам: EUR 420", "Оценка на сегодня: EUR 420", "Если всё выполнено: EUR 600", "Выплачено: —", "Разница: —"]) && (await mgrCounted(page, newId)) === "Засчитан весь месяц.", JSON.stringify([await mgrRows(page, newId), await mgrSums(page, newId)]));
    check("russian: a line's Russian name is shown, and the rule's own name is translated", (await mgrRows(page, 32))[0].startsWith("Зз план Чистые розничные продажи") && (await mgrRows(page, 32))[1].startsWith("Доля скидки Розничная скидка за месяц") && (await myText(page, "#mgr-add")) === "Добавить карточку");
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-form");
    check("russian: the form", (await myText(page, "#mgr-title")) === "Карточка: Zz Manager Dee · октябрь 2031" && (await myText(page, "label[for=mgr-f-start] .lbl")) === "Первый засчитанный день" && (await myText(page, "#mgr-save")) === "Сохранить карточку"
      && (await page.$$eval("#mgr-l0-kind option", (os) => os.map((o) => o.textContent).join())) === "Выполнение плана магазина,Доля скидки,Возвращённые клиенты,Новые покупатели,KPI вручную"
      && (await myText(page, "label[for=mgr-f-bonus] .lbl")) === "Бонус" && (await myText(page, "label[for=mgr-l0-weight] .lbl")) === "Вес, % бонуса" && (await myText(page, "#mgr-l0-step-add")) === "Добавить ступень"
      && (await myText(page, "#mgr-wsum")) === "Веса в сумме дают 100%." && (await myText(page, "#mgr-copy")) === "Скопировать прошлый месяц");
    await page.fill("#mgr-l1-weight", "29,5");
    check("russian: the weight total, with a comma, and why Save is off", (await myText(page, "#mgr-wsum")) === "Веса в сумме дают 99,5%." && (await myText(page, "#mgr-save-why")) === "Сохранить нельзя, пока веса не дадут ровно 100%.");
    await page.fill("#mgr-l1-weight", "30");
    await shot(page, "managers-v2-form-1280-ru", true);
    await page.fill("#mgr-f-end", "2031-10-24"); await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("russian: the confirm", q.title === "Сохранить карточку: Zz Manager Dee?" && q.ok === "Сохранить карточку" && JSON.stringify(q.rows) === JSON.stringify(["Последний засчитанный день: конец месяца → 24 окт 2031"]), JSON.stringify(q));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    check("russian: counted to a last day", (await mgrSums(page, newId))[1] === "Засчитано по 24 окт 2031: 24 из 31 дн.", (await mgrSums(page, newId))[1]);
    await chooseLang(page, "en"); await mgrLoaded(page);
    // ---- two stores: the form shows which stores the card is measured on
    mock.addStore();
    await page.click("#mgr-month-prev"); await mgrLoaded(page); await page.click("#mgr-month-next"); await mgrLoaded(page);
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-f-stores");
    check("stores: with a second store the form has a tick per store, the card's own ticked", (await page.$$eval("#mgr-f-stores label", (ls) => ls.map((l) => l.textContent.trim() + ":" + l.querySelector("input").checked).join())) === "Zz Boutique:true,Zz Second Store:false");
    await page.check("#mgr-f-stores input[value='2']"); await page.uncheck("#mgr-f-stores input[value='1']");
    await page.click("#mgr-save");
    q = await confirmInfo(page);
    check("stores: the confirm names the stores", JSON.stringify(q.rows) === JSON.stringify(["Stores measured: Zz Boutique → Zz Second Store"]), JSON.stringify(q.rows));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" }); await mgrLoaded(page);
    check("stores: sent as chosen", JSON.stringify(callsOf("save_manager_card").pop().card.stores) === JSON.stringify([2]));
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-f-stores");
    await page.click("#mgr-f-stores input[value='2']");
    check("stores: the last store cannot be unticked", (await page.$eval("#mgr-f-stores input[value='2']", (n) => n.checked)) === true);
    await page.click("#mgr-cancel"); await page.waitForSelector("#mgr-form", { state: "detached" });

    // ---- a failed load can be tried again; leaving the tab and coming back asks again
    mock.failNext = "managers";
    await page.click("#mgr-month-prev"); await page.waitForSelector("#mgr-load-err");
    check("load: a failure is said, with Try again", /Something went wrong on the server/.test(await myText(page, "#mgr-load-err")) && !(await page.$(".mgr-card")));
    await page.click("#mgr-retry"); await mgrLoaded(page);
    check("load: Try again loads the month", !!(await page.$("#mgr-card-21")));
    let n = callsOf("managers").length;
    await page.click("#tab-month"); await page.waitForSelector("#month-select");
    await mgrOpenTab(page);
    check("managers: coming back to the tab asks again, for the month that was on screen", callsOf("managers").length === n + 1 && callsOf("managers").pop().month === "2031-09");

    // ---- the right is taken away while the tab is open: the tab goes, the month is shown, the page stays open
    mock.revokeManagers();
    await page.click("#mgr-month-next");
    await page.waitForFunction(() => !document.querySelector("#tab-managers") && !!document.querySelector("#month-select"));
    check("right taken away: the tab and the cards go, the page falls back to the month and is not locked", (await tabsOf(page)) === "Month*,Year,Brands,Incentive,Inputs,My performance" && !(await page.$("#screen-managers")) && (await page.evaluate(() => S.mgr)) === null
      && (await gates(page)).length === 0, await tabsOf(page));
    check("managers: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // ---- a deep link opens the tab for a holder
    mock.reset();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "boss", hash: "#/managers", now: MGR_NOW, wait: mgrLoaded }));
    check("deep link: #/managers opens the tab for a holder", (await tabsOf(page)).includes("Managers*") && !!(await page.$("#mgr-card-31")) && callsOf("managers").length === 1, await tabsOf(page));
    // a lock drops the cards
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form"); await page.fill("#mgr-f-note", "Zz typed");
    mock.expire();
    await page.evaluate(() => api("managers", { month: "2031-10" }).catch(() => {})); await handedOver(page);
    check("lock: a lost session drops the cards and the form", (await page.evaluate(() => S.mgr === null && S.locked && !document.querySelector("#mgr-form"))));
    await ctx.close();

    // ---- the five widths, both languages, the cards and the form: nothing scrolls sideways, 44 px targets
    for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
      mock.reset();
      ({ ctx, page, errors } = await setup(browser, { width: w, height: h }, { pass: "boss", hash: "#/managers", now: MGR_NOW, wait: mgrLoaded }));
      const okCards = (await noHScroll(page)) && (await mgrTargets(page));
      if (w === 360) {
        check("phone: each line is a block, every figure beside its name", (await page.$eval("#mgr-card-31 .mgr-lines thead", (t) => getComputedStyle(t).display)) === "none"
          && (await page.$eval("#mgr-card-31 .mgr-lines tbody td", (t) => getComputedStyle(t, "::before").content)) === '"Target"' && (await page.$eval("#mgr-month-select", (x) => !!x.closest(".page-tools"))));
        await shot(page, "managers-360", true);
      }
      await chooseLang(page, "ru"); await mgrLoaded(page);
      const okCardsRu = (await noHScroll(page)) && (await mgrTargets(page));
      if (w === 390) await shot(page, "managers-v2-card-390-ru", true);
      await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
      const okFormRu = (await noHScroll(page)) && (await mgrTargets(page));
      if (w === 390) await shot(page, "managers-v2-form-390-ru", true);
      if (SHOTS && (w === 360 || w === 1280)) await page.screenshot({ path: path.join(SHOTS, "managers-form-" + w + "-ru.png"), fullPage: true });
      await chooseLang(page, "en"); await page.waitForSelector("#mgr-form");
      const okForm = (await noHScroll(page)) && (await mgrTargets(page));
      check("managers at " + w + " px: nothing scrolls sideways and every control is a 44 px target; cards and form, English and Russian", okCards && okCardsRu && okFormRu && okForm && errors.length === 0, [okCards, okCardsRu, okFormRu, okForm, errors.join(" | ")].join());
      if (SHOTS && w === 1280) await page.screenshot({ path: path.join(SHOTS, "managers-form-1280.png"), fullPage: true });
      await ctx.close();
    }
  });

  // ---- what was wrong on this tab until wave 6 (study perf_behaviour.md) and what the new look adds
  const W = { width: 1280, height: 800 };
  const openAt = (opts) => setup(browser, W, Object.assign({ pass: "boss", hash: "#/managers", now: MGR_NOW, wait: mgrLoaded }, opts));
  const addFor = async (page, person) => { await page.selectOption("#mgr-add-person", person); await page.click("#mgr-add"); await page.waitForSelector("#mgr-form"); };
  const toastIs = (page, re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector("#toast").textContent) && document.querySelector("#toast").classList.contains("show"), re);
  const undoBar = async (page) => { await page.waitForSelector(".kit-undo"); await page.waitForTimeout(180); return page.$eval(".kit-undo-text", (n) => n.textContent); };
  const undo = async (page) => { await page.click(".kit-undo-btn"); await page.waitForFunction(() => /Undone|Отменено/.test((document.querySelector(".kit-undo-text") || {}).textContent)); };

  // P19: an answer that was lost, or somebody who was quicker, is no dead end
  await run("managers: an answer that was lost", async () => {
    let { ctx, page, errors, net } = await openAt();
    await addFor(page, EFF);
    await page.click("#mgr-line-add"); await page.fill("#mgr-f-bonus", "700"); net.save_manager_card = ["lost"];
    await page.click("#mgr-save"); await confirmOk(page); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("a new card whose answer was lost: the reason, and the typing stays", /No connection/.test(await myText(page, "#mgr-err")) && (await page.inputValue("#mgr-f-bonus")) === "700" && mock.mgrCards.some((c) => c.person_id === EFF));
    await page.click("#mgr-save");                 // the month is read before the question, and there is nothing left to ask
    await page.waitForSelector("#mgr-form", { state: "detached" });
    const eff = mock.mgrCards.find((c) => c.person_id === EFF).card_id;
    check("Save again: the month is read again, the card is there as typed, and that is said", !!(await page.$("#mgr-card-" + eff)) && (await page.$eval("#toast", (n) => n.textContent)) === "Saved." && (await page.evaluate(() => document.activeElement.id)) === "mgr-edit-" + eff
      && mock.mgrCards.filter((c) => c.person_id === EFF).length === 1 && !(await page.$("#toast-stay")));
    // somebody else adds a card for the person while the question is open, another one: the typing stays and stands on that card
    const asked = async () => { await page.click("#mgr-save"); await page.waitForSelector(".kit-confirm"); };
    mock.mgrCards.splice(mock.mgrCards.findIndex((c) => c.person_id === EFF), 1);
    await page.click("#mgr-month-prev"); await mgrLoaded(page); await page.click("#mgr-month-next"); await mgrLoaded(page);
    await addFor(page, EFF); await page.fill("#mgr-f-note", "Zz mine");
    await asked(); mock.mgrCards.push({ card_id: 77, person_id: EFF, month: "2031-10", currency: "USD", bonus: 900, start_date: null, end_date: null, stores: [1], note: "Zz theirs", paid: null, lines: [] });
    await confirmOk(page); await page.waitForFunction(() => /What you typed/.test(document.querySelector("#mgr-err").textContent));
    check("another card is there meanwhile: said, the typing stays, and the form is that card's now", (await myText(page, "#mgr-err")) === "This person already has a card for this month. What you typed is still here. Save lists what it changes on that card, Cancel leaves the card as it is."
      && (await page.inputValue("#mgr-f-note")) === "Zz mine" && /^Edit card: Zz Manager Eff/.test(await myText(page, "#mgr-title")), await myText(page, "#mgr-err"));
    await page.click("#mgr-save");
    const q = await confirmInfo(page);
    check("Save then lists what the typing changes on it", q.title === "Save the card of Zz Manager Eff?" && JSON.stringify(q.rows) === JSON.stringify(["Bonus: $900 → —", "Note: Zz theirs → Zz mine"]), JSON.stringify(q));
    await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("and is saved on that card", callsOf("save_manager_card").pop().card.card_id === 77 && (await myText(page, "#mgr-card-77 .mgr-note")) === "Note: Zz mine");
    // deleted meanwhile
    await page.click("#mgr-edit-77"); await page.fill("#mgr-f-note", "Zz again");
    await asked(); mock.mgrCards.splice(mock.mgrCards.findIndex((c) => c.card_id === 77), 1);
    await confirmOk(page); await page.waitForFunction(() => /What you typed/.test(document.querySelector("#mgr-err").textContent));
    check("a card deleted meanwhile: said, and Save adds it as a new one", (await myText(page, "#mgr-err")) === "This card has been deleted meanwhile. What you typed is still here. Save adds it as a new card." && /^New card: Zz Manager Eff/.test(await myText(page, "#mgr-title")), await myText(page, "#mgr-err"));
    await page.click("#mgr-save"); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("and is added", !("card_id" in callsOf("save_manager_card").pop().card) && mock.mgrCards.some((c) => c.person_id === EFF && c.note === "Zz again"));
    // the month cannot be read again: the service's sentence, the typing, and Save can be pressed again
    await page.click("#mgr-edit-31"); await page.fill("#mgr-f-note", "Zz third"); await asked(); mock.mgrCards.find((c) => c.card_id === 31).card_id = 33; net.managers = ["abort"];
    await confirmOk(page); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden && !document.querySelector("#mgr-save").disabled);
    check("the month cannot be read again: the sentence and the typing are there, Save is on", /^This card has changed/.test(await myText(page, "#mgr-err")) && (await page.inputValue("#mgr-f-note")) === "Zz third", await myText(page, "#mgr-err"));
    await page.click("#mgr-cancel"); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("answers lost: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // the same for Delete
    ({ ctx, page, errors, net } = await openAt());
    net.delete_manager_card = ["lost"];
    await page.click("#mgr-delete-32"); await confirmOk(page); await page.waitForSelector("#mgr-card-32", { state: "detached" });
    check("a delete whose answer was lost: the month is read again, the card is gone, no refusal is said", (await page.$eval("#toast", (n) => n.textContent)) === "Card deleted." && !(await page.$("#toast-stay")));
    net.delete_manager_card = ["abort"];
    await page.click("#mgr-delete-31"); await confirmOk(page); await page.waitForSelector("#toast-stay p");
    check("a delete that did not reach the service: the card stays and that is said", !!(await page.$("#mgr-card-31")) && (await page.$eval("#toast-stay p", (n) => n.textContent)) === "The card of Zz Manager Dee is not deleted. No connection. Check the Wi-Fi and try again.");
    await page.click("#toast-stay button");
    // the month is read before the question: it cannot be, and it can but another month is chosen meanwhile
    net.managers = ["abort"]; await page.click("#mgr-delete-31"); await page.waitForSelector("#toast-stay p");
    check("delete: the month cannot be read: said, nothing asked, nothing sent", (await page.$eval("#toast-stay p", (n) => n.textContent)) === "The card of Zz Manager Dee is not deleted. No connection. Check the Wi-Fi and try again." && !(await page.$(".kit-confirm")) && callsOf("delete_manager_card").length === 1 && !!(await page.$("#mgr-card-31")) && await page.isEnabled("#mgr-delete-31") && (await page.evaluate(() => document.activeElement.id)) !== "", JSON.stringify(callsOf("delete_manager_card")));
    await page.click("#toast-stay button");
    net.managers = [300]; await page.click("#mgr-delete-31"); await page.waitForTimeout(60); const offs = await page.isDisabled("#mgr-delete-31"); await page.click("#mgr-month-prev").catch(() => {}); await page.waitForTimeout(500); if (await page.$(".kit-confirm")) await confirmCancel(page); await mgrLoaded(page);
    check("delete: while the month is read the button is off, and the page is in use again after it", offs && !(await page.evaluate(() => S.mgr.busy)), String(offs));
    if (await page.evaluate(() => S.mgr.month !== "2031-10")) { await page.click("#mgr-month-next"); await mgrLoaded(page); }
    // gone to another screen while it is read: no question over it, nothing is sent, and it is said
    net.managers = [400]; await page.click("#mgr-delete-31"); await page.click("#tab-inputs"); await page.waitForSelector("#in-visits"); await page.click("#in-visits"); await page.keyboard.type("12"); await page.waitForTimeout(600); await page.keyboard.type("34");
    check("delete: gone to another screen meanwhile: no question there, the typing goes on, and it is said", !(await page.$(".kit-confirm")) && (await page.inputValue("#in-visits")).replace(/\s/g, "").endsWith("1234") && (await page.$eval("#toast", (n) => n.textContent)) === "The card of Zz Manager Dee is not deleted.", (await page.inputValue("#in-visits")) + " " + (await page.$eval("#toast", (n) => n.textContent)));
    await page.evaluate(() => dropTyping()); await page.click("#tab-managers"); await mgrLoaded(page);
    // a failed refresh before: the reading for the question brings fresh figures, so its sentence goes
    net.managers = ["abort"]; await page.evaluate(() => mgrLoad()); await page.waitForSelector("#mgr-retry"); await page.click("#mgr-delete-31"); await page.waitForSelector(".kit-confirm"); await confirmCancel(page);
    check("delete: fresh figures: nothing is said of an earlier failed reading", !(await page.$("#mgr-retry")));
    // deleted by somebody else before the button is pressed: no question; while the question stands there: said after it
    const dee = mock.mgrCards.find((c) => c.card_id === 31), gone31 = () => mock.mgrCards.splice(mock.mgrCards.findIndex((c) => c.card_id === 31), 1), no = callsOf("delete_manager_card").length;
    gone31(); await page.click("#mgr-delete-31"); await page.waitForSelector("#mgr-card-31", { state: "detached" });
    check("a card somebody else has deleted before: said without a question, and nothing is sent", (await page.$eval("#toast", (n) => n.textContent)) === "This card was already deleted." && !(await page.$(".kit-confirm")) && callsOf("delete_manager_card").length === no);
    mock.mgrCards.push(dee); await page.click("#mgr-month-prev"); await mgrLoaded(page); await page.click("#mgr-month-next"); await mgrLoaded(page);
    await page.click("#mgr-delete-31"); await page.waitForSelector(".kit-confirm"); gone31(); await confirmOk(page); await page.waitForSelector("#mgr-card-31", { state: "detached" });
    check("a card somebody else has deleted goes, and that is said", (await page.$eval("#toast", (n) => n.textContent)) === "This card was already deleted." && !(await page.$("#toast-stay")) && !!(await page.$("#mgr-empty")));
    await ctx.close();
    ({ ctx, page, errors, net } = await openAt());
    net.delete_manager_card = ["lost"]; net.managers = [0, "abort"];
    await page.click("#mgr-delete-32"); await confirmOk(page); await page.waitForSelector("#toast-stay p");
    check("neither answer comes: it is said that it is not certain, and the month can be read again", (await page.$eval("#toast-stay p", (n) => n.textContent)) === "No answer came. It is not certain that the card of Boss Zz is deleted." && !!(await page.$("#mgr-retry")));
    check("delete, answers lost: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // P7: what is long has room: a note grows, the Russian name of a rule is read whole, a result stands on two lines at most
  await run("managers: room for long words", async () => {
    const { ctx, page, errors } = await openAt();
    const note = "Zz long words of a note ".repeat(14).trim(), whole = () => page.$eval("#mgr-f-note", (n) => n.scrollHeight <= n.clientHeight + 1 && n.scrollWidth <= n.clientWidth + 1 && n.clientHeight > 60);
    await page.click("#mgr-edit-31"); await page.fill("#mgr-f-note", note + "\nand a second line");
    check("note: a long one is read whole, in one line of text", (await whole()) && (await page.inputValue("#mgr-f-note")) === note + " and a second line", await page.inputValue("#mgr-f-note"));
    await page.setViewportSize({ width: 360, height: 740 }); await page.waitForTimeout(60); check("note: on a phone too", await whole());
    await page.focus("#mgr-f-note"); await page.keyboard.press("Enter"); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("note: Enter saves, as in the other boxes", callsOf("save_manager_card").pop().card.note === note + " and a second line");
    await page.evaluate(() => setLang("ru"));
    const cut = [], tall = [];
    for (const w of [360, 390, 480, 540, 600, 768, 1024, 1100, 1200, 1280, 1440]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(40);
      tall.push(...await page.$$eval(".mgr-lines .tag", (ns, w) => ns.map((n) => { const c = getComputedStyle(n), lines = Math.round((n.getBoundingClientRect().height - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom) - 2 * parseFloat(c.borderTopWidth)) / parseFloat(c.lineHeight)); return lines > 2 ? w + ": " + n.textContent + " " + lines : null; }).filter(Boolean), w));
      await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-l0-kind");
      // every choice of the list, as it would stand in the closed box
      cut.push(...await page.$$eval('#mgr-form select[id$="-kind"]', (ns, w) => ns.flatMap((n) => { const c = getComputedStyle(n), room = n.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - 20, pen = document.createElement("canvas").getContext("2d"); pen.font = c.font; pen.letterSpacing = c.letterSpacing;
        return [...n.options].filter((o) => pen.measureText(o.textContent).width > room).map((o) => w + ": " + o.textContent + " " + Math.round(pen.measureText(o.textContent).width) + " in " + Math.round(room)); }), w));
      await page.click("#mgr-cancel");
    }
    check("RU: the name of every rule is read whole in its box, 360 to 1440", cut.length === 0, [...new Set(cut)].join(" | "));
    check("RU: a result stands on two lines at most, 360 to 1440", tall.length === 0, tall.join(" | "));
    check("room for long words: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // P11: what a button takes away can be brought back
  await run("managers: undo in the form", async () => {
    const { ctx, page, errors } = await openAt();
    const vals = () => page.$$eval("#mgr-form :is(input, select, textarea)", (ns) => ns.map((n) => n.id.replace("mgr-", "") + "=" + n.value).join(" "));
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    await page.fill("#mgr-f-paid", "265"); await page.fill("#mgr-l3-actual", "4"); await page.fill("#mgr-f-end", "2031-10-30");
    const typed = await vals();
    await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-said").hidden);
    check("Copy last month over a filled card offers Undo", (await undoBar(page)) === "Copied from September 2031." && (await vals()) !== typed && (await page.inputValue("#mgr-f-paid")) === "");
    await undo(page);
    check("Undo puts back every box as it was typed", (await vals()) === typed && (await page.$eval("#mgr-said", (n) => n.hidden)), await vals());
    await page.click("#mgr-l1-remove");
    check("Remove line offers Undo", (await undoBar(page)) === "Line 2 is removed: Discount ratio." && (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 3 && (await myText(page, "#mgr-wsum")) === "Weights add up to 75%.");
    await page.fill("#mgr-f-note", "Zz since");
    await undo(page);
    check("Undo puts the line back in its place with its figures; what was typed since stays", (await page.inputValue("#mgr-l1-kind")) === "discount" && (await page.inputValue("#mgr-l1-max")) === "6.5" && (await page.inputValue("#mgr-l1-weight")) === "25" && (await myText(page, "#mgr-wsum")) === "Weights add up to 100%." && (await page.inputValue("#mgr-f-note")) === "Zz since");
    // the chance ends with the form
    await page.click("#mgr-l1-remove"); await undoBar(page);
    await page.click("#mgr-cancel"); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("the form is closed: the bar goes with it", !(await page.$(".kit-undo")));
    // equal weights nobody typed are spread again; nothing to lose: no bar
    await addFor(page, EFF);
    await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    await page.click("#mgr-line-add"); await page.click("#mgr-line-add"); await page.click("#mgr-l0-remove"); await undoBar(page);
    const one = await page.inputValue("#mgr-l0-weight"); await undo(page);
    check("weights nobody typed are spread again after Undo", one === "100" && (await page.$$eval("#mgr-form [id$=-weight]", (ns) => ns.map((n) => n.value).join())) === "50,50");
    await page.click("#mgr-cancel"); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    await page.click("#mgr-delete-31"); await confirmOk(page); await page.waitForSelector("#mgr-card-31", { state: "detached" });
    await addFor(page, DEE); await page.waitForTimeout(100);
    await page.evaluate(() => kitUndoClear());
    await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-said").hidden); await page.waitForTimeout(200);
    check("Copy last month on an empty form takes nothing away: no Undo", !(await page.$(".kit-undo")) && (await page.inputValue("#mgr-f-bonus")) === "600");
    check("undo: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("managers: what the cards say", async () => {
    // P28: Paid typed on a card without lines is shown. P10: a percentage of the target is cut to one decimal, never rounded up
    const near = (d) => { d.cards.forEach((c) => c.lines.forEach((l) => { if (l.kind === "store_target" && l.target) { l.actual = 199999000; l.attainment = .9999; l.result = "step"; l.step = { n: 1, from_pct: 80, pays_pct: 50 }; } })); return d; };
    let { ctx, page, errors } = await openAt({ patch: { managers: near, save_manager_card: near } });
    check("1 000 so'm short of the plan is not 100% of it", /\| 99\.9% of plan 199 999 000 of 200 000 000 so'm \|/.test((await mgrRows(page, 31))[0]), (await mgrRows(page, 31))[0]);
    await page.click("#mgr-edit-32"); await page.fill("#mgr-f-paid", "250"); await page.click("#mgr-save"); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    check("a card without lines shows what was paid", (await myText(page, "#mgr-card-32 .mgr-paid")) === "Paid: $250", await myText(page, "#mgr-card-32"));
    // P30: Escape closes the form from wherever the focus is; with the menu open it closes the menu only
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form"); await page.evaluate(() => document.activeElement.blur());
    await openMenu(page); await page.keyboard.press("Escape"); await page.waitForSelector("#kit-menu", { state: "detached" });
    check("Escape with the menu open closes the menu, not the form", !!(await page.$("#mgr-form")));
    await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press("Escape");
    check("Escape with the focus outside the form closes it", !!(await page.$("#mgr-card-31")) && !(await page.$("#mgr-form")));
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form"); await page.fill("#mgr-f-note", "Zz typed"); await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press("Escape");
    check("and asks first when something is typed", (await confirmInfo(page)).title === "Leave without saving?"); await confirmCancel(page);
    check("Stay keeps it", (await page.inputValue("#mgr-f-note")) === "Zz typed");
    // sums in the form are grouped once they are left; the same sum typed another way is no change
    await page.fill("#mgr-f-note", ""); await page.fill("#mgr-f-bonus", "1000"); await page.focus("#mgr-f-note");
    check("a sum is grouped when its box is left", (await page.inputValue("#mgr-f-bonus")) === "1 000" && (await page.evaluate(() => mgrDirty())) === false, await page.inputValue("#mgr-f-bonus"));
    await page.fill("#mgr-f-bonus", "12500000"); await page.focus("#mgr-f-note");
    check("a long one too", (await page.inputValue("#mgr-f-bonus")) === "12 500 000" && (await page.evaluate(() => mgrDirty())) === true);
    await page.click("#mgr-cancel"); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
    // the look: the estimate is the bold line of the sums box; cards with lines first, the others beside Add a card
    const look = await page.evaluate(() => { const w = (s) => getComputedStyle(document.querySelector(s)).fontWeight, r = (s) => document.querySelector(s).getBoundingClientRect(), a = r("#mgr-card-31"), b = r("#mgr-card-32"), c = r("#mgr-add-form").top;
      return { bold: w("#mgr-card-31 .sums .main dd") + w("#mgr-card-31 .sums .main dt"), others: [...document.querySelectorAll("#mgr-card-31 .sums > div:not(.main) dd")].map((n) => getComputedStyle(n).fontWeight).join(), order: a.top < b.top && c > b.top && c < b.bottom && r("#mgr-add-form").left > b.right,
        boxes: [...document.querySelectorAll("#screen-managers :is(table, dl, form)")].every((n) => n.closest(".frame")), bonus: document.querySelector("#mgr-card-31 .phead .aside").textContent }; });
    check("the estimate stands in bold in the sums box, the other sums do not", look.bold === "700700" && /^(400,)+400$/.test(look.others), JSON.stringify(look));
    check("the card with lines first, the one without beside Add a card; everything in a frame, the bonus in the head", look.order && look.boxes && /^Bonus \$1[\s ]000$/.test(look.bonus), JSON.stringify(look));
    check("what the cards say: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // a month that has not begun: nothing is "not met" in it, and no estimate of zero
    const next = (d) => (d.month === "2031-11-01" ? Object.assign(d, { cards: [Object.assign(JSON.parse(JSON.stringify(october)), { month: "2031-11-01", paid: null, difference: null })] }) : d);
    let october = null;
    ({ ctx, page, errors } = await openAt({ patch: { managers: (d) => { if (d.month === "2031-10-01") { october = d.cards.find((c) => c.card_id === 31); return d; } const x = next(d); x.cards[0].lines.forEach((l) => { l.payout = 0; if (l.kind !== "manual") { l.result = l.kind === "discount" ? "no_data" : "not"; l.actual = l.kind === "discount" ? null : 0; l.attainment = 0; l.step = null; } }); x.cards[0].subtotal = x.cards[0].total = 0; return x; } } }));
    await page.click("#mgr-month-next"); await mgrLoaded(page);
    const rows = await mgrRows(page, 31), sums = await mgrSums(page, 31);
    check("a month that has not begun says so", (await myText(page, "#mgr-running")) === "This month has not begun yet.", await myText(page, "#mgr-running"));
    check("and no line in it is judged", rows.slice(0, 3).every((r) => /\| — \| Not begun yet \|/.test(r) && / \| —$/.test(r)) && sums.includes("Subtotal: —") && sums.includes("Estimate so far: —") && sums.includes("If every line is met: $645"), JSON.stringify([rows, sums]));
    // Russian: the month in small letters inside a title, one full stop after a name
    await chooseLang(page, "ru"); await mgrLoaded(page);
    check("Russian: the month in small letters after the title's name", (await myText(page, "#mgr-title")) === "Руководители · ноябрь 2031" && (await myText(page, "#mgr-running")) === "Месяц ещё не начался.", await myText(page, "#mgr-title"));
    await ctx.close();
    const named = (d) => { d.cards.forEach((c) => { c.name = "Zz Dee K."; }); d.people.forEach((p) => { p.name += " K."; }); return d; };
    let net;
    ({ ctx, page, errors, net } = await openAt({ patch: { managers: named } }));
    await chooseLang(page, "ru"); await mgrLoaded(page);
    net.delete_manager_card = ["500"];
    await page.click("#mgr-delete-31");
    check("Russian: the question names the month in small letters", (await confirmInfo(page)).title === "Удалить карточку: Zz Dee K., октябрь 2031?", (await confirmInfo(page)).title);
    await confirmOk(page); await page.waitForSelector("#toast-stay p");
    check("Russian: a name with a full stop at its end: one stop, not two", (await page.$eval("#toast-stay p", (n) => n.textContent)) === "Карточка не удалена: Zz Dee K. Ошибка на сервере.", await page.$eval("#toast-stay p", (n) => n.textContent));
    await addFor(page, EFF); await page.click("#mgr-copy"); await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("Russian: the same in the form", (await myText(page, "#mgr-err")) === "В прошлом месяце карточки не было: Zz Manager Eff K.", await myText(page, "#mgr-err"));
    await ctx.close();
  });

  // where the lines are a table and where they are blocks: the frame's inner width decides, 900 px
  await run("managers: the lines, table and blocks", async () => {
    const sums = (d) => { d.cards.forEach((c) => { c.lines.forEach((l) => { if (l.kind === "store_target") { l.actual = 12345678900; l.target = 98765432100; l.attainment = .125; } l.share = 123456789; l.payout = 123456789; }); c.bonus = 12345678900; c.subtotal = c.total = c.max_total = 12345678900; c.paid = 11111111111; c.difference = -1234567789; }); return d; };
    const seen = [];
    for (const [w, table] of [[360, false], [768, false], [990, false], [991, true], [1280, true]]) for (const lang of ["en", "ru"]) {
      const { ctx, page } = await setup(browser, { width: w, height: 800 }, { pass: "boss", hash: "#/managers", now: MGR_NOW, wait: mgrLoaded, patch: { managers: sums } });
      if (lang === "ru") { await page.evaluate(() => setLang("ru")); await mgrLoaded(page); }
      const g = await page.evaluate(() => { const c = document.querySelector("#mgr-card-31"), f = c.getBoundingClientRect(), cs = getComputedStyle(c), out = [];
        const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) for (const m of n.textContent.matchAll(/\d[\d ]*\d/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push(m[0]); }
        return { inner: f.width - parseFloat(cs.paddingLeft) * 2 - 2, table: getComputedStyle(c.querySelector("thead")).display !== "none", broken: out, out: [...c.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().right > f.right - 1).length, side: document.documentElement.scrollWidth <= innerWidth }; });
      seen.push([w, lang, g.inner, g.table].join());
      // a name of two lines beside one of one line: the figures of a row begin at one height all the same
      const off = [];
      for (const v of w === 768 ? [w, 680, 600, 520, 430, 390] : w === 360 ? [w] : []) { await page.setViewportSize({ width: v, height: 800 }); await page.waitForTimeout(60);
        const r = await page.evaluate(() => { const out = [];
          for (const tr of document.querySelectorAll("#mgr-card-31 .mgr-lines tbody tr")) { const rows = {};
            for (const td of tr.querySelectorAll("td")) { const b = document.createRange(); b.selectNodeContents(td); const y = b.getClientRects()[0]; if (!y || !td.getClientRects().length) continue; const k = Math.round(td.getBoundingClientRect().top); (rows[k] = rows[k] || []).push([td.dataset.label, Math.round(y.top)]); }
            for (const l of Object.values(rows)) if (Math.max(...l.map((x) => x[1])) - Math.min(...l.map((x) => x[1])) > 4) out.push(JSON.stringify(l)); }
          return out; }); r.forEach((x) => off.push(v + " " + x)); }
      if (w < 990) check("managers at " + w + " px, " + lang + ": the figures of a row begin at one height, whatever the names above them take", off.length === 0, off.slice(0, 4).join(" | "));
      check("managers at " + w + " px, " + lang + ", sums of eleven digits: " + (table ? "a table" : "blocks") + ", nothing cut, broken or outside its frame", g.table === table && !g.broken.length && !g.out && g.side, JSON.stringify(g));
      await ctx.close();
    }
  });
};
