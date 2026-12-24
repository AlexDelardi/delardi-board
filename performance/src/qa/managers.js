// The checks of the Managers tab: the managers' cards. Run through qa/test.js: node qa/test.js managers
"use strict";
const { path, mock, SHOTS, check, setup, gates, handedOver, loaded, noHScroll, callsOf, openMenu, closeMenu, chooseLang, confirmInfo, confirmOk, confirmCancel, shot, myLoaded, tabsOf, myText } = require("./lib");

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
      && !(await page.$("#month-select")) && !(await page.$(".kit-cur")), await myText(page, "#mgr-title"));
    check("managers: the picker runs from the first month with tickets to one month ahead", (await page.$$eval("#mgr-month-select option", (os) => os[0].value + ".." + os[os.length - 1].value)) === "2031-11..2030-10");
    check("managers: one card per manager, by name", (await page.$$eval(".mgr-card > h2", (hs) => hs.map((h) => h.textContent).join())) === "Boss Zz,Zz Manager Dee");
    check("card: per line the rule, target, actual, result, the line's share of the bonus and the estimate", JSON.stringify(await mgrRows(page, 31)) === JSON.stringify([
      "Store target completion Net retail sales against the store plan, whole month | from 80%: pays 50% from 100%: pays 100% | 105% of plan 210 000 000 of 200 000 000 so'm | Reached 100%: pays 100% | USD 400 40% of the bonus | USD 400",
      "Discount ratio The month's retail discount, whole month | up to 6.5% | 5.25% | Met | USD 250 25% of the bonus | USD 250",
      "Zz clients back Clients back after more than 250 days · 12 Oct 2031 – 31 Oct 2031 | 2 | 1 | Not met | USD 200 20% of the bonus | USD 0",
      "Zz visits Typed by hand | 3 | — | Not typed yet | USD 150 15% of the bonus | USD 0"]), JSON.stringify(await mgrRows(page, 31)));
    check("card: subtotal, the days counted, the estimate so far, the full bonus prorated, paid and difference, in the card's currency", JSON.stringify(await mgrSums(page, 31)) === JSON.stringify(["Subtotal: USD 650", "Counted from 12 Oct 2031: 20 of 31 days",
      "Estimate so far: USD 419", "If every line is met: USD 645", "Paid: USD 300", "Difference: USD −119"]), JSON.stringify(await mgrSums(page, 31)));
    check("card: a result that pays is marked, one that does not is plain", (await page.$$eval("#mgr-card-31 .mgr-lines .tag", (ts) => ts.map((t) => t.classList.contains("act")).join())) === "true,true,false,false");
    check("placeholder: a card with no lines says so, with Edit and no table", (await myText(page, "#mgr-card-32 .mgr-none")) === "KPIs not yet confirmed." && !(await page.$("#mgr-card-32 table")) && !(await page.$("#mgr-card-32 .mgr-sum")) && !!(await page.$("#mgr-edit-32")));
    check("managers: Add a card offers only people without a card", (await page.$$eval("#mgr-add-person option", (os) => os.map((o) => o.textContent).join())) === "Choose a person,Zz Manager Eff");
    check("managers: nothing scrolls sideways at 1280 px", await noHScroll(page));
    await shot(page, "managers-1280", true);

    // ---- edit a card: the form, Escape, what cannot be read, the weights, the confirm, the payload
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    check("edit: the form takes the screen, under the person's name", (await myText(page, "#mgr-title")) === "Edit card: Zz Manager Dee · October 2031" && !(await page.$(".mgr-card")) && !(await page.$("#mgr-add")));
    const formVals = () => page.$$eval("#mgr-form input, #mgr-form select", (ns) => ns.map((n) => n.id.replace("mgr-", "") + "=" + n.value).join(" "));
    check("edit: the form opens with the card as it is on file: the bonus, each line's rule, weight and own boxes", (await formVals()) === "f-currency=USD f-bonus=1000 f-paid=300 f-start=2031-10-12 f-end= f-note= "
      + "l0-kind=store_target l0-weight=40 l0-label= l0-label-ru= l0-s0-from=80 l0-s0-pays=50 l0-s1-from=100 l0-s1-pays=100 "
      + "l1-kind=discount l1-weight=25 l1-label= l1-label-ru= l1-max=6.5 l2-kind=recaptured l2-weight=20 l2-label=Zz clients back l2-label-ru=Зз клиенты вернулись l2-target=2 l2-from=2031-10-12 l2-to= "
      + "l3-kind=manual l3-weight=15 l3-label=Zz visits l3-label-ru= l3-target=3 l3-actual=", await formVals());
    check("edit: the rule list is the fixed one", (await page.$$eval("#mgr-l0-kind option", (os) => os.map((o) => o.value + "=" + o.textContent).join())) === "store_target=Store target completion,discount=Discount ratio,recaptured=Recaptured clients,new_clients=New buying clients,manual=Manual KPI");
    check("edit: the weights add up to 100%, Save is on", (await myText(page, "#mgr-wsum")) === "Weights add up to 100%." && !(await page.$eval("#mgr-wsum", (n) => n.classList.contains("off"))) && !(await page.$eval("#mgr-save", (b) => b.disabled)) && (await page.$eval("#mgr-save-why", (n) => n.hidden)));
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
    check("unsaved: another tab asks too; Stay keeps the tab", (await page.evaluate(() => location.hash)) === "#/managers" && !!(await page.$("#mgr-form")));
    await page.selectOption("#mgr-month-select", "2031-09");
    check("unsaved: another month asks too, and the picker stays on the month", (await leaveQ()) === "Leave without saving?|Leave|Stay" && (await page.inputValue("#mgr-month-select")) === "2031-10");
    await confirmCancel(page);
    check("unsaved: still on the form, nothing reloaded", !!(await page.$("#mgr-form")) && callsOf("managers").length === 1 && (await page.evaluate(() => location.hash)) === "#/managers");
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
      && JSON.stringify(q.rows) === JSON.stringify(["Bonus: USD 1 000 → USD 1 200", "First day counted: 12 Oct 2031 → 19 Oct 2031",
        "Line 1: Store target completion · 40% of the bonus: from 80%: pays 50%; from 100%: pays 100% → Store target completion · 40% of the bonus: from 80%: pays 50%; from 100%: pays 80%; from 112.5%: pays 100%",
        "Line 2: Discount ratio · 25% of the bonus: pays at 6.5% or under → Discount ratio · 25% of the bonus: pays at 5% or under",
        "Line 3: Zz clients back / Зз клиенты вернулись · 20% of the bonus: target 2 · 12 Oct 2031 – end of the month → Zz clients back / Зз клиенты вернулись · 20% of the bonus: target 1 · 12 Oct 2031 – 28 Oct 2031",
        "Line 4: Zz visits · 15% of the bonus: target 3 → Zz visits · 15% of the bonus: target 3 · result typed: 4",
        "Paid: USD 300 → USD 265", "Note: — → Zz agreed"]), JSON.stringify(q));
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
    check("save: the cards are drawn from the answer; the focus is back on the card", JSON.stringify(await mgrSums(page, 31)) === JSON.stringify(["Subtotal: USD 804", "Counted from 19 Oct 2031: 13 of 31 days",
        "Estimate so far: USD 337", "If every line is met: USD 503", "Paid: USD 265", "Difference: USD −72"])
      && (await mgrRows(page, 31))[0].endsWith("| Reached 100%: pays 80% | USD 480 40% of the bonus | USD 384")
      && (await mgrRows(page, 31))[3] === "Zz visits Typed by hand | 3 | 4 | Met | USD 180 15% of the bonus | USD 180" && (await page.evaluate(() => document.activeElement.id)) === "mgr-edit-31" && (await unloadPrevented()) === false
      && (await myText(page, "#mgr-card-31 .mgr-note")) === "Note: Zz agreed", JSON.stringify([await mgrSums(page, 31), await mgrRows(page, 31)]));
    // a refusal (the card changed behind the page) is shown in the form; the typing stays
    await page.click("#mgr-edit-31"); await page.waitForSelector("#mgr-form");
    await page.fill("#mgr-l0-s0-pays", "60");
    mock.mgrCards.find((c) => c.card_id === 31).card_id = 33;
    await page.click("#mgr-save"); await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector("#mgr-err").hidden);
    check("save: a refusal from the service is shown in the form, and the typing stays", (await myText(page, "#mgr-err")) === "This card has changed since the page was opened. Open the month again." && (await page.inputValue("#mgr-l0-s0-pays")) === "60" && !(await page.$("#mgr-save[disabled]")));
    mock.mgrCards.find((c) => c.card_id === 33).card_id = 31;
    // removing a line keeps the weights typed (they were saved), so Save goes off until they add up again; Leave drops the typing
    await page.click("#mgr-l1-remove");
    check("edit: Remove line takes the line away and the rest moves up; the weights typed stay, Save is off", (await page.$$eval("#mgr-form .mgr-line", (ls) => ls.length)) === 3 && (await page.inputValue("#mgr-l1-kind")) === "recaptured"
      && (await page.evaluate(() => document.activeElement.id)) === "mgr-line-add" && (await myText(page, "#mgr-wsum")) === "Weights add up to 75%." && (await page.$eval("#mgr-save", (b) => b.disabled)));
    await page.click("#mgr-cancel"); await leaveQ(); await confirmOk(page); await page.waitForSelector("#mgr-form", { state: "detached" });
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
      && (await mgrRows(page, 32))[1] === "Discount ratio The month's retail discount, whole month | up to 7.25% | 5.25% | Met | eur 536 40% of the bonus | eur 536" && (await mgrSums(page, 32))[1] === "The whole month is counted."
      && (await mgrSums(page, 32))[3] === "If every line is met: eur 1 340", JSON.stringify([sent.card, await mgrRows(page, 32), await mgrSums(page, 32)]));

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
      && (await page.$$eval(".mgr-card > h2", (hs) => hs.map((h) => h.textContent).join())) === "Boss Zz,Zz Manager Dee,Zz Manager Eff" && (await page.$$eval(".mgr-none", (ns) => ns.length)) === 1
      && (await page.$eval("#mgr-add", (b) => b.disabled)) && /Everyone has a card this month/.test(await myText(page, "#mgr-add-form")), JSON.stringify(sent.card));

    // ---- delete a card: asked first, the verb on the button
    const effId = mock.mgrCards.find((c) => c.person_id === EFF).card_id;
    await page.click("#mgr-delete-" + effId);
    q = await confirmInfo(page);
    check("delete: the confirm names the person and the month, with the verb", q.title === "Delete the card of Zz Manager Eff for October 2031?" && q.ok === "Delete card" && q.body === "The card and its lines are removed."
      && (await page.$eval(".kit-confirm [data-kit-ok]", (b) => b.classList.contains("danger"))), JSON.stringify(q));
    await confirmCancel(page);
    check("delete: Cancel deletes nothing", callsOf("delete_manager_card").length === 0 && !!(await page.$("#mgr-card-" + effId)));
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
      && (await mgrRows(page, 21))[0] === "Zz store goal Net retail sales against the store plan, whole month | from 75%: pays 50% from 95%: pays 100% | 75% of plan 90 000 000 of 120 000 000 so'm | Reached 75%: pays 50% | EUR 420 70% of the bonus | EUR 210"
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
      && (await mgrSums(page, newId))[4] === "Paid: —" && (await mgrSums(page, newId))[5] === "Difference: —", JSON.stringify(await mgrRows(page, newId)));
    await shot(page, "managers-v2-card-1280-en", true);
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-form");
    await shot(page, "managers-v2-form-1280-en", true);
    await page.click("#mgr-cancel"); await page.waitForSelector("#mgr-form", { state: "detached" });

    // ---- Russian
    await chooseLang(page, "ru"); await mgrLoaded(page);
    check("russian: the tab, the title, the table and the sums", (await tabsOf(page)).includes("Руководители*") && (await myText(page, "#mgr-title")) === "Руководители · Октябрь 2031"
      && (await page.$$eval("#mgr-card-" + newId + " thead th", (hs) => hs.map((h) => h.textContent).join())) === "Показатель,Цель,Факт,Результат,Доля бонуса,Оценка"
      && (await mgrRows(page, newId))[0] === "Zz store goal Чистые розничные продажи к плану магазина, за весь месяц | от 75%: выплата 50% от 95%: выплата 100% | 105% от плана 210 000 000 из 200 000 000 сум | Достигнуто 95%: выплата 100% | EUR 420 70% бонуса | EUR 420"
      && JSON.stringify(await mgrSums(page, newId)) === JSON.stringify(["Сумма по строкам: EUR 420", "Засчитан весь месяц.", "Оценка на сегодня: EUR 420", "Если всё выполнено: EUR 600", "Выплачено: —", "Разница: —"]), JSON.stringify([await mgrRows(page, newId), await mgrSums(page, newId)]));
    check("russian: a line's Russian name is shown, and the rule's own name is translated", (await mgrRows(page, 32))[0].startsWith("Зз план Чистые розничные продажи") && (await mgrRows(page, 32))[1].startsWith("Доля скидки Розничная скидка за месяц") && (await myText(page, "#mgr-add")) === "Добавить карточку");
    await page.click("#mgr-edit-" + newId); await page.waitForSelector("#mgr-form");
    check("russian: the form", (await myText(page, "#mgr-title")) === "Карточка: Zz Manager Dee · Октябрь 2031" && (await myText(page, "label[for=mgr-f-start] .lbl")) === "Первый засчитанный день" && (await myText(page, "#mgr-save")) === "Сохранить карточку"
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
          && (await page.$eval("#mgr-card-31 .mgr-lines tbody td", (t) => getComputedStyle(t, "::before").content)) === '"Target"' && (await page.$eval("#mgr-month-select", (x) => !!x.closest("#period-bar"))));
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
};
