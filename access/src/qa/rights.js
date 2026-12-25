// Rights: the switches, narrow screens, the guarded ones. (Run by qa/test.js.)
const { mock, BUILT, CF, yes, no, cfInfo, rowsAre, check, setup, answer, names, callsOf, toastText, go, shot, person, choose, openCard, cell } = require("./lib");

// The box of a right as it is drawn: "tick", "empty", with "dashed" when it cannot be had now.
const box = (page, sel) => page.$eval(sel + " .r-box", (b) => { const c = getComputedStyle(b), r = b.getBoundingClientRect(); return (getComputedStyle(b.firstElementChild).visibility === "visible" ? "tick" : "empty") + (c.borderTopStyle === "dashed" ? " dashed" : "") + (Math.round(r.width) === 22 && Math.round(r.height) === 22 ? "" : " " + r.width + "x" + r.height); });

module.exports = async (run, browser) => {
  await run("rights", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 });
    await go(page, "#/rights"); await page.waitForSelector("#who-list");
    check("rights: nobody is chosen for the reader: the page says to choose, and no right is on show", !!(await page.$("#one-none")) && (await page.$$(".cell[data-right]")).length === 0);
    const active = await names(page, "#people-on");
    await choose(page, "Zz Lena Lead"); await page.waitForSelector("#rights-host");
    check("rights: every active person in the list, a row per right, grouped by tool", JSON.stringify(active) === JSON.stringify(["Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New", "Zz Peter Peek"])
      && (await page.$$("#rights-host .cell[data-right]")).length === 25 && JSON.stringify(await page.$$eval("#rights-host .r-group .group-head", (ts) => ts.map((t) => t.textContent))) === JSON.stringify(["CRM", "Catalogue", "Cash Registry", "Inventory Management", "Performance Dashboard", "Task Manager", "Access Management"]));
    check("rights: each row says what the right allows", /Open the CRM: client list, client cards, phone numbers\./.test(await page.textContent('#rights-host .cell[data-right="can_view_crm"]')));
    check("rights: the cells show what each person has", (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_manage_stock"), "aria-pressed")) === "true" && (await page.getAttribute(await cell(page, "Zz Rita Rep", "can_view_stock"), "aria-pressed")) === "false"
      && (await page.getAttribute(await cell(page, "Zz Rita Rep", "can_view_stock"), "aria-label")) === "Zz Rita Rep: See stock");
    check("rights: the retired Board has no row, and someone who still holds it in the database shows normally", !/can_view_board|retired Board/.test(BUILT) && !(await page.$('#rights-host [data-right="can_view_board"]')) && !/Old Weekly Board|retired Board/.test(await page.textContent("#rights-host")) && (await names(page, "#people-on")).length === 5 && (await page.getAttribute(await cell(page, "Zz Rita Rep", "can_view_crm"), "aria-pressed")) === "true" && errors.length === 0, errors);
    check("rights: Suggestions inbox (the Tasks inbox is gone) has no row though the snapshot still sends the key and people still hold it; it is not counted",
      mock.RIGHTS.includes("can_view_email_suggestions") && person("Zz Tessa Boss").rights.can_view_email_suggestions === true && !(await page.$('[data-right="can_view_email_suggestions"]'))
      && !/Suggestions inbox|Task suggestions drafted/.test(await page.textContent("#rights-host")), await page.textContent("#rights-host"));
    check("rights: every cell is a 44 px target", await page.$$eval("#rights-host .cell", (cs) => cs.length === 25 && cs.every((c) => { const r = c.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })));
    await choose(page, "Zz Lena Lead"); await page.waitForSelector(await cell(page, "Zz Lena Lead", "can_edit_stock"));
    check("rights: the Stock group has the Edit stock records row, after Manage stock", /Editor mode on the piece sheet/.test(await page.textContent('#rights-host .cell[data-right="can_edit_stock"]')) && JSON.stringify(await page.$$eval('#rights-host .cell[data-right]', (rs) => rs.map((r) => r.dataset.right).filter((k) => /_stock$/.test(k)))) === JSON.stringify(["can_view_stock", "can_manage_stock", "can_edit_stock"]) && /Edit stock records/.test(await page.getAttribute(await cell(page, "Zz Rita Rep", "can_edit_stock"), "aria-label")));
    check("rights: Edit stock records is disabled while Manage stock is off, with the hint", await page.isDisabled(await cell(page, "Zz Rita Rep", "can_edit_stock")) && (await page.getAttribute(await cell(page, "Zz Rita Rep", "can_edit_stock"), "title")) === 'Needs "Manage stock".' && await page.isEnabled(await cell(page, "Zz Lena Lead", "can_edit_stock")));
    const editCalls = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Rita Rep", "can_edit_stock"), { force: true, timeout: 1500 }).catch(() => {});
    check("rights: a tap on the disabled box sends nothing", callsOf("set_right").length === editCalls && !person("Zz Rita Rep").rights.can_edit_stock);
    await page.click(await cell(page, "Zz Lena Lead", "can_edit_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: Edit stock records is on.");
    check("rights: toggling Edit stock records sends can_edit_stock", callsOf("set_right").slice(-1)[0].right === "can_edit_stock" && person("Zz Lena Lead").rights.can_edit_stock === true);
    // it takes "Edit stock records" with it: asked first, both named, as in Performance
    const offCalls = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Lena Lead", "can_manage_stock"));
    const ms = await cfInfo(page);
    check("rights: Manage stock off with Edit stock records on asks first and names both", ms.title === 'Take "Manage stock" from Zz Lena Lead? "Edit stock records" goes too.' && /"Edit stock records" needs "Manage stock"\./.test(ms.text) && ms.ok === "Take both away" && ms.danger && ms.focus
      && rowsAre(ms, [["Manage stock", "On", "Off"], ["Edit stock records", "On", "Off"]]) && callsOf("set_right").length === offCalls, ms);
    await no(page);
    check("rights: Cancel sends nothing, both stay on", callsOf("set_right").length === offCalls && person("Zz Lena Lead").rights.can_manage_stock && person("Zz Lena Lead").rights.can_edit_stock && (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_edit_stock"), "aria-pressed")) === "true");
    await page.click(await cell(page, "Zz Lena Lead", "can_manage_stock")); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: Manage stock is off.");
    check("rights: Manage stock off shows both boxes off, from the server's answer, and the edit box is disabled", (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_manage_stock"), "aria-pressed")) === "false" && (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_edit_stock"), "aria-pressed")) === "false" && await page.isDisabled(await cell(page, "Zz Lena Lead", "can_edit_stock")) && !person("Zz Lena Lead").rights.can_edit_stock);
    await page.waitForFunction(() => /Edit stock records: off/.test(document.querySelector("#history").textContent));
    await page.click(await cell(page, "Zz Lena Lead", "can_manage_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: Manage stock is on.");
    check("rights: Manage stock back on leaves Edit stock records off", (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_edit_stock"), "aria-pressed")) === "false" && await page.isEnabled(await cell(page, "Zz Lena Lead", "can_edit_stock")));
    await page.click(await cell(page, "Zz Rita Rep", "can_view_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: See stock is on.");
    const sent = callsOf("set_right").slice(-1)[0];
    check("rights: a tap switches it on at once", sent.right === "can_view_stock" && sent.on === true && sent.person_id === person("Zz Rita Rep").person_id && person("Zz Rita Rep").rights.can_view_stock && (await page.getAttribute(await cell(page, "Zz Rita Rep", "can_view_stock"), "aria-pressed")) === "true");
    await page.waitForFunction(() => { const h = document.querySelector("#history"); return !!h && /See stock: on/.test(h.textContent); });
    check("rights: the change is at the top of the history", /Zz Tessa Boss/.test(await page.textContent("#history .h-line")) && /Zz Rita Rep/.test(await page.textContent("#history .h-line")) && /See stock: on/.test(await page.textContent("#history .h-line")));
    await page.click(await cell(page, "Zz Rita Rep", "can_view_stock"));
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: See stock is off.");
    check("rights: a second tap switches it off", !person("Zz Rita Rep").rights.can_view_stock);
    check("rights: my own access to this tool cannot be tapped away", await page.isDisabled(await cell(page, "Zz Tessa Boss", "can_manage_access")) && /cannot remove your own access/.test(await page.getAttribute(await cell(page, "Zz Tessa Boss", "can_manage_access"), "title")) && await page.isEnabled(await cell(page, "Zz Peter Peek", "can_manage_access")) && await page.isEnabled(await cell(page, "Zz Tessa Boss", "can_view_logins")));
    mock.failNext = "set_right";
    await page.click(await cell(page, "Zz Nina New", "can_view_crm"));
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
    check("rights: a failed switch says so and the cell stays as it was", (await page.getAttribute(await cell(page, "Zz Nina New", "can_view_crm"), "aria-pressed")) === "false" && !person("Zz Nina New").rights.can_view_crm && await page.isEnabled(await cell(page, "Zz Nina New", "can_view_crm")));
    mock.delay.set_right = 400;
    await page.click(await cell(page, "Zz Nina New", "can_view_crm"));
    check("rights: while one switch is being saved it cannot be tapped again", await page.isDisabled(await cell(page, "Zz Nina New", "can_view_crm")) && await page.isEnabled(await cell(page, "Zz Nina New", "can_edit_crm")));
    await page.waitForFunction(() => /is on\./.test(document.querySelector("#toast").textContent));
    delete mock.delay.set_right;
    check("rights: switched-off people stand in a group of their own, not among the active", !(await names(page, "#people-on")).includes("Zz Gone Gary") && (await names(page, "#people-off")).includes("Zz Gone Gary"));
    await choose(page, "Zz Gone Gary"); await page.waitForSelector("#rights-off");
    check("rights: somebody switched off shows the rights they have, and that these come back", /come back when the person is switched on/.test(await page.textContent("#rights-off")) && (await page.$$('#rights-host .cell[aria-pressed="true"]')).length === mock.RIGHTS.filter((k) => person("Zz Gone Gary").rights[k] && k !== "can_view_email_suggestions").length);
    check("rights: the history is that of the person who stands there: nothing yet for this one", /History of Zz Gone Gary/.test(await page.textContent("#rights-history")) && /No changes yet\./.test(await page.textContent("#rights-history")) && !(await page.$("#history .h-line")));
    await page.click("#history-all"); await page.waitForSelector("#history .h-line");
    const hist = await page.$$eval("#history .h-line", (ls) => ls.map((l) => l.textContent));
    check("rights: the history reads in words — rights, roles, passcodes", hist.some((t) => /Manage stock: on/.test(t)) && hist.some((t) => /Role: empty → Sales Rep/.test(t)) && hist.some((t) => /new passcode/.test(t)) && hist.every((t) => /\d{1,2} Mar 2031, \d\d:\d\d/.test(t)), hist.slice(0, 4));
    // from a person's card
    await go(page, "#/people"); await openCard(page, "Zz Peter Peek"); await page.click("#panel-rights");
    await page.waitForSelector("#rights-host");
    check("rights: the card's link lands on Rights, on this person", (await page.getAttribute("#tab-rights", "aria-current")) === "page" && !(await page.$("#person-panel")) && (await page.textContent("#rights-of")) === "Rights of Zz Peter Peek");
    check("rights: no script errors", errors.length === 0, errors);
    await shot(page, "a03-rights");
    await ctx.close();
  });

  await run("rights narrow", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await go(page, "#/rights"); await page.waitForSelector("#who");
    check("rights (phone): one person at a time, chosen from a list", !(await page.isVisible(".who-frame")) && JSON.stringify(await page.$$eval("#who option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Choose a person", "Zz Tessa Boss · Retail Director", "Zz Lena Lead · Head of Sales", "Zz Rita Rep · Sales Rep", "Zz Nina New · Sales Rep", "Zz Peter Peek · Managing Partner", "Zz Gone Gary · Junior Consultant · switched off", "Claude QA · switched off, test login"]));
    await page.selectOption("#who", { label: "Zz Rita Rep · Sales Rep" });
    check("rights (phone): every right is a row with its words and a box, ticked when it is on", (await page.$$("#rights-host .cell.row .r-box")).length === 25 && /See clients/.test(await page.textContent('.cell.row[data-right="can_view_crm"]')) && (await box(page, '.cell.row[data-right="can_view_crm"]')) === "tick" && (await box(page, '.cell.row[data-right="can_view_stock"]')) === "empty");
    await page.click('.cell.row[data-right="can_view_stock"]');
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Rita Rep: See stock is on.");
    check("rights (phone): a tap switches it, and the person stays chosen", person("Zz Rita Rep").rights.can_view_stock && (await page.$eval("#who", (s) => s.options[s.selectedIndex].textContent)) === "Zz Rita Rep · Sales Rep" && (await box(page, '.cell.row[data-right="can_view_stock"]')) === "tick");
    await page.selectOption("#who", { label: "Zz Tessa Boss · Retail Director" });
    check("rights (phone): my own access row cannot be tapped", await page.isDisabled('.cell.row[data-right="can_manage_access"]'));
    check("rights (phone): no script errors", errors.length === 0, errors);
    await shot(page, "a04-rights-phone");
    await ctx.close();
  });

  await run("guarded rights", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 }, { hash: "#/rights" });
    await page.waitForSelector("#who-list"); await choose(page, "Zz Lena Lead"); await page.waitForSelector("#rights-host");
    check("rights: Refund a sale is gone", !(await page.$('#rights-host [data-right="can_refund_sales"]')) && !/Refund a sale/.test(await page.textContent("#rights-host")));
    check("rights: Edit Performance is directly under See Performance, with its hint", JSON.stringify(await page.$$eval('#rights-host .cell[data-right]', (rs) => rs.map((r) => r.dataset.right).filter((k) => /performance|kpis/.test(k)))) === JSON.stringify(["can_view_performance", "can_edit_performance", "can_view_manager_kpis", "can_view_my_performance"]) && /Edit Performance/.test(await page.textContent('#rights-host .cell[data-right="can_edit_performance"]')) && /Change targets and mark tickets\./.test(await page.textContent('#rights-host .cell[data-right="can_edit_performance"]'))
      && (await page.$eval('#rights-host .cell[data-right="can_view_performance"]', (r) => r.nextElementSibling.dataset.right)) === "can_edit_performance");
    // the five ask first
    const guarded = [["can_view_cost", "See cost and margin"], ["can_export_crm", "Export to Excel"], ["can_void_sales", "Void a sale"], ["can_manage_access", "Manage access"], ["can_edit_performance", "Edit Performance"],
      ["can_view_manager_kpis", "Managers' KPIs"], ["can_view_my_performance", "My performance"]];
    // give: Zz Peter Peek has can_view_performance already, Zz Lena Lead does not -> use Zz Peter Peek for edit performance
    let n = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Lena Lead", "can_view_cost"));
    const gv = await cfInfo(page);
    check("guarded: the kit's confirm, Give the right on a primary button, Cancel focused, the right Off → On", gv.ok === "Give the right" && gv.primary && !gv.danger && gv.focus &&
      rowsAre(gv, [["See cost and margin", "Off", "On"]]), gv);
    check("guarded: giving a sensitive right asks first, naming the person and the right", (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Give Zz Lena Lead the right "See cost and margin"?' && callsOf("set_right").length === n);
    await no(page);
    check("guarded: Cancel sends nothing and the switch stays off", callsOf("set_right").length === n && (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_view_cost"), "aria-pressed")) === "false" && !person("Zz Lena Lead").rights.can_view_cost && !(await page.$(CF)));
    await page.click(await cell(page, "Zz Lena Lead", "can_view_cost")); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: See cost and margin is on.");
    check("guarded: Yes gives it", person("Zz Lena Lead").rights.can_view_cost === true && callsOf("set_right").length === n + 1 && (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_view_cost"), "aria-pressed")) === "true");
    await page.click(await cell(page, "Zz Lena Lead", "can_view_cost"));
    const tk = await cfInfo(page);
    check("guarded: taking away, Take the right away on a danger button, the right On → Off", tk.ok === "Take the right away" && tk.danger && tk.focus && rowsAre(tk, [["See cost and margin", "On", "Off"]]), tk);
    check("guarded: taking one away asks first, in its own words", (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take the right "See cost and margin" from Zz Lena Lead?');
    await no(page);
    check("guarded: Cancel keeps it on", person("Zz Lena Lead").rights.can_view_cost === true && (await page.getAttribute(await cell(page, "Zz Lena Lead", "can_view_cost"), "aria-pressed")) === "true");
    await page.click(await cell(page, "Zz Lena Lead", "can_view_cost")); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Zz Lena Lead: See cost and margin is off.");
    check("guarded: Yes takes it away", person("Zz Lena Lead").rights.can_view_cost === false);
    // the others: nothing asked
    n = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Nina New", "can_view_crm"));
    await page.waitForFunction(() => /Zz Nina New: See clients is on/.test(document.querySelector("#toast").textContent));
    check("guarded: an ordinary right is switched at once, no question", !(await page.$(CF)) && callsOf("set_right").length === n + 1 && person("Zz Nina New").rights.can_view_crm);
    // each of the five asks
    const asked = [];
    for (const [k, l] of guarded) {
      const who = k === "can_manage_access" ? "Zz Nina New" : k === "can_edit_performance" || k === "can_view_manager_kpis" ? "Zz Peter Peek" : "Zz Rita Rep";
      if (person(who).rights[k]) continue;
      await page.click(await cell(page, who, k));
      await page.waitForSelector(CF);
      asked.push((await page.textContent(".kit-confirm .kit-dlg-title")) === `Give ${who} the right "${l}"?`);
      await no(page);
    }
    check("guarded: all seven sensitive rights ask first, the two new Performance rights among them", asked.length === 7 && asked.every(Boolean), asked);
    // without See Performance the two that need it cannot be pressed, and say why
    const c1 = callsOf("set_right").length;
    for (const k of ["can_edit_performance", "can_view_manager_kpis"]) {
      const sel = await cell(page, "Zz Lena Lead", k);
      await page.click(sel, { force: true, timeout: 1500 }).catch(() => {});
      check("guarded: " + k + " without See Performance cannot be pressed, and says what it needs", await page.isDisabled(sel) && /Needs "See Performance"\./.test(await page.textContent(sel)) && !(await page.$(CF)) && callsOf("set_right").length === c1);
    }
    // a database refusal: See Performance was taken away meanwhile, and the page does not know it yet
    const refused = async (k) => {
      const see = await cell(page, "Zz Peter Peek", "can_view_performance"), sel = await cell(page, "Zz Peter Peek", k);
      person("Zz Peter Peek").rights.can_view_performance = false;
      await page.click(sel); await yes(page);
      await page.waitForFunction(() => document.querySelector("#toast").classList.contains("err"));
      const said = await toastText(page);
      await page.waitForSelector(see + '[aria-pressed="false"]');
      return said === "Give the right to see Performance first." && (await page.getAttribute(sel, "aria-pressed")) === "false" && !person("Zz Peter Peek").rights[k];
    };
    const wasRefused = await refused("can_edit_performance");
    person("Zz Peter Peek").rights.can_view_performance = true;
    await page.click("#refresh"); await page.waitForSelector((await cell(page, "Zz Peter Peek", "can_view_performance")) + '[aria-pressed="true"]');
    check("guarded: a refusal from the database is shown as it is said, and the switch is back as it was", wasRefused && await page.isEnabled(await cell(page, "Zz Peter Peek", "can_edit_performance")));
    // my own access: still not tappable
    check("guarded: my own access to this tool is still not tappable", await page.isDisabled(await cell(page, "Zz Tessa Boss", "can_manage_access")));
    // switching See Performance off for someone who has Edit Performance asks first, naming both; Cancel changes nothing
    await page.click(await cell(page, "Zz Peter Peek", "can_edit_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: Edit Performance is on/.test(document.querySelector("#toast").textContent));
    let c0 = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance"));
    const cs = await cfInfo(page);
    check("cascade: the kit's confirm, Take both away on a danger button, both rights On → Off", cs.ok === "Take both away" && cs.danger && cs.focus &&
      rowsAre(cs, [["See Performance", "On", "Off"], ["Edit Performance", "On", "Off"]]), cs);
    check("cascade: See Performance off for a person with Edit asks first, naming both rights",
      (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take "See Performance" from Zz Peter Peek? "Edit Performance" goes too.' && /"Edit Performance" needs "See Performance"\./.test(await page.textContent(CF)) && callsOf("set_right").length === c0, await page.textContent(CF));
    await no(page);
    check("cascade: Cancel sends nothing; both stay on", callsOf("set_right").length === c0 && person("Zz Peter Peek").rights.can_view_performance && person("Zz Peter Peek").rights.can_edit_performance && (await page.getAttribute(await cell(page, "Zz Peter Peek", "can_view_performance"), "aria-pressed")) === "true");
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is off/.test(document.querySelector("#toast").textContent));
    check("cascade: Yes switches See off, and Edit goes with it", callsOf("set_right").length === c0 + 1 && !person("Zz Peter Peek").rights.can_view_performance && !person("Zz Peter Peek").rights.can_edit_performance
      && (await page.getAttribute(await cell(page, "Zz Peter Peek", "can_edit_performance"), "aria-pressed")) === "false");
    // without Edit, See Performance is an ordinary switch: no question
    c0 = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance"));
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is on/.test(document.querySelector("#toast").textContent));
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance"));
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is off/.test(document.querySelector("#toast").textContent));
    check("cascade: without Edit, See Performance switches at once both ways", !(await page.$(CF)) && callsOf("set_right").length === c0 + 2);
    // the two new Performance rights: their words; "Managers' KPIs" needs See Performance and goes off with it; "My performance" stands alone
    check("rights: Managers' KPIs and My performance follow, each with its hint", /Managers' KPIs/.test(await page.textContent('#rights-host .cell[data-right="can_view_manager_kpis"]')) && /See and edit the managers' scorecards\./.test(await page.textContent('#rights-host .cell[data-right="can_view_manager_kpis"]'))
      && /My performance/.test(await page.textContent('#rights-host .cell[data-right="can_view_my_performance"]')) && /See own target, sales and programmes\./.test(await page.textContent('#rights-host .cell[data-right="can_view_my_performance"]')));
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance"));
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is on/.test(document.querySelector("#toast").textContent));
    check("managers: refused without See Performance, in the database's words, and the switch stays off", await refused("can_view_manager_kpis"));
    await page.click(await cell(page, "Zz Peter Peek", "can_view_my_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: My performance is on/.test(document.querySelector("#toast").textContent));
    check("my performance: given without See Performance", person("Zz Peter Peek").rights.can_view_my_performance && !person("Zz Peter Peek").rights.can_view_performance);
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance"));
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is on/.test(document.querySelector("#toast").textContent));
    await page.click(await cell(page, "Zz Peter Peek", "can_view_manager_kpis")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: Managers' KPIs is on/.test(document.querySelector("#toast").textContent));
    c0 = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance"));
    const cm = await cfInfo(page);
    check("cascade (managers): See Performance off asks first, naming Managers' KPIs", cm.ok === "Take both away" && cm.danger && rowsAre(cm, [["See Performance", "On", "Off"], ["Managers' KPIs", "On", "Off"]])
      && (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take "See Performance" from Zz Peter Peek? "Managers\' KPIs" goes too.' && callsOf("set_right").length === c0, cm);
    await no(page);
    await page.click(await cell(page, "Zz Peter Peek", "can_edit_performance")); await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: Edit Performance is on/.test(document.querySelector("#toast").textContent));
    c0 = callsOf("set_right").length;
    await page.click(await cell(page, "Zz Peter Peek", "can_view_performance"));
    const c3 = await cfInfo(page);
    check("cascade (all three): the question names both rights that go, and lists the three changes", c3.ok === "Take all three away" && c3.danger && c3.focus
      && rowsAre(c3, [["See Performance", "On", "Off"], ["Edit Performance", "On", "Off"], ["Managers' KPIs", "On", "Off"]])
      && (await page.textContent(".kit-confirm .kit-dlg-title")) === 'Take "See Performance" from Zz Peter Peek? "Edit Performance" and "Managers\' KPIs" go too.'
      && /"Edit Performance" and "Managers' KPIs" need "See Performance"\./.test(await page.textContent(CF)), c3);
    await yes(page);
    await page.waitForFunction(() => /Zz Peter Peek: See Performance is off/.test(document.querySelector("#toast").textContent));
    check("cascade (all three): one request; Edit and Managers' KPIs go, My performance stays", callsOf("set_right").length === c0 + 1 && !person("Zz Peter Peek").rights.can_view_performance && !person("Zz Peter Peek").rights.can_edit_performance
      && !person("Zz Peter Peek").rights.can_view_manager_kpis && person("Zz Peter Peek").rights.can_view_my_performance
      && (await page.getAttribute(await cell(page, "Zz Peter Peek", "can_view_manager_kpis"), "aria-pressed")) === "false" && (await page.getAttribute(await cell(page, "Zz Peter Peek", "can_view_my_performance"), "aria-pressed")) === "true");
    // narrow: the list asks too
    check("guarded: no script errors", errors.length === 0, errors);
    await ctx.close();
    const ph = await setup(browser, { width: 390, height: 844 }, { hash: "#/rights", touch: true });
    await ph.page.waitForSelector("#who");
    await ph.page.selectOption("#who", person("Zz Rita Rep").person_id);
    const m0 = callsOf("set_right").length;
    await ph.page.click('.cell.row[data-right="can_void_sales"]');
    await ph.page.waitForSelector(CF);
    check("guarded (phone): the list asks too, and Cancel sends nothing", /^Give Zz Rita Rep the right "Void a sale"\?$/.test(await ph.page.textContent(".kit-confirm .kit-dlg-title")) && (await no(ph.page), callsOf("set_right").length === m0) && (await box(ph.page, '.cell.row[data-right="can_void_sales"]')) === "empty");
    await ph.ctx.close();
  });

  // A right that goes with another one: what is not known, or on its way, of one of them holds the others too.
  await run("linked rights, not known", async () => {
    const drop = (...actions) => actions.forEach((a) => { mock.lost[a] = "drop"; });
    const settled = (page) => page.waitForFunction(() => !saveNow && !Object.keys(S.saves).length && !S.snap.busy);
    const PERF = ["can_view_performance", "can_edit_performance", "can_view_manager_kpis"], STOCK = ["can_manage_stock", "can_edit_stock"];
    // what stands on the screen of these rights: "on", "off", or "?" for not known; with "!" when it can be pressed
    const seen = (page, keys) => page.evaluate((keys) => keys.map((k) => { const n = document.querySelector(`#rights-host [data-right="${k}"]`), p = n.getAttribute("aria-pressed");
      return (p === null ? (/Not known/.test(n.textContent) ? "?" : "nothing") : p === "true" ? "on" : "off") + (n.localName === "button" && !n.disabled ? "!" : ""); }).join(" "), keys);
    // the counts: beside the name, and in the list
    const numbers = (page) => page.evaluate(() => [document.querySelector("#rights-n").textContent, document.querySelector(".person.is-chosen .person-end .num").textContent, document.querySelector(".person.is-chosen .person-end .num").getAttribute("aria-label")]);
    for (const [who, keys] of [["Zz Peter Peek", PERF], ["Zz Lena Lead", STOCK]]) {
      mock.reset();
      for (const k of keys) person(who).rights[k] = true;
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/rights", keep: true }), had = mock.RIGHTS.filter((k) => person(who).rights[k]).length;
      const first = await cell(page, who, keys[0]), name = keys[0];
      check(name + " and what goes with it: on, and the count is a number", (await seen(page, keys)) === keys.map(() => "on!").join(" ") && (await numbers(page)).join("|") === `${had} of 25 rights|${had} / 25|${had} of 25 rights`, await numbers(page));
      // off, and neither the answer nor the reading comes
      drop("set_right", "snapshot"); await page.click(first); await yes(page); await page.waitForSelector(first + " .again");
      check(name + " off, the answer lost: every right that goes with it is not known, and none can be pressed", (await seen(page, keys)) === keys.map(() => "?").join(" "), await seen(page, keys));
      check(name + " off, the answer lost: no count claims a number", (await numbers(page)).every((t) => !/\d+ (of|\/)/.test(t) && /\?/.test(t)), await numbers(page));
      check(name + " off, the answer lost: the other rights stand and work", (await seen(page, ["can_view_crm"])) === "on!");
      await page.click(first + " .again"); await settled(page);
      check(name + " off, read again: all are off, the ones that need it cannot be pressed, the count is a number again", (await seen(page, keys)) === ["off!"].concat(keys.slice(1).map(() => "off")).join(" ") && (await numbers(page))[0] === `${had - keys.length} of 25 rights`, [await seen(page, keys), await numbers(page)]);
      // on again, lost the same way
      drop("set_right", "snapshot"); await page.click(first); await page.waitForSelector(first + " .again");
      check(name + " on, the answer lost: what needs it is not known either, and cannot be pressed", (await seen(page, keys)) === keys.map(() => "?").join(" "), await seen(page, keys));
      check(name + " on, the answer lost: no count claims a number", (await numbers(page)).every((t) => !/\d+ (of|\/)/.test(t)), await numbers(page));
      await page.click(first + " .again"); await settled(page);
      check(name + " on, read again: on, and what needs it can be pressed", (await seen(page, keys)) === ["on!"].concat(keys.slice(1).map(() => "off!")).join(" "), await seen(page, keys));
      // on its way: what needs it waits, and says for what
      await page.click(first); await settled(page);
      mock.delay.set_right = 600; await page.click(first); await page.waitForTimeout(80);
      check(name + " on its way: what needs it cannot be pressed, and says why", (await seen(page, keys)) === keys.map(() => "off").join(" ") && await page.$$eval("#rights-host .cell", (ns, keys) => ns.filter((n) => keys.includes(n.dataset.right)).every((n) => /Waits for "(See Performance|Manage stock)"\./.test(n.textContent)), keys.slice(1)), await seen(page, keys));
      await settled(page);
      // the other way round: while one that needs it is on its way or not known, it stays, or it could go off without the question that names both
      await page.click(await cell(page, who, keys[1])); if (keys === PERF) await yes(page);
      await page.waitForTimeout(80);
      check(keys[1] + " on its way: " + name + " waits for it", !/!/.test((await seen(page, keys)).split(" ").slice(0, 2).join()), await seen(page, keys));
      await settled(page); delete mock.delay.set_right;
      check(keys[1] + " answered: both are on and can be pressed", (await seen(page, keys.slice(0, 2))) === "on! on!", await seen(page, keys));
      drop("set_right", "snapshot"); await page.click(await cell(page, who, keys[1])); if (keys === PERF) await yes(page); await page.waitForSelector((await cell(page, who, keys[1])) + " .again");
      check(keys[1] + " not known: " + name + " stands as on and waits", (await seen(page, keys.slice(0, 2))) === "on ?" && (await numbers(page)).every((t) => !/\d+ (of|\/)/.test(t)), [await seen(page, keys), await numbers(page)]);
      check(name + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });
};
